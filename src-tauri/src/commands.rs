//! Tauri 命令层：知识库位置查询与切换（config.rs 逻辑的薄封装）、
//! AI 提供商列表、AI 总结流式（Tauri Channel）、AI 入库 create_note。
//!
//! 后续 todo（db/indexer/search/ai/backup...）的命令按模块在此聚合注册。

use crate::ai;
use crate::backup::BackupInfo;
use crate::config;
use crate::db::{Db, Provider};
use crate::fs_watch::FsWatcher;
use crate::search::SearchHit;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::Manager;

/// 返回当前知识库根目录（解析顺序：`PERSONAL_KB_ROOT env > config.json > 默认非系统盘`）。
#[tauri::command]
pub fn get_kb_location() -> Result<String, String> {
    Ok(config::kb_root().to_string_lossy().into_owned())
}

/// 切换知识库位置（设置页/引导页唯一入口，二次确认由前端负责）：
/// 写回 config.json、旧库用户 providers 随旧库清除（恢复场景除外，见 T16）、
/// 置重扫标记，然后**重启 watcher**（以新根重建 Db + FsWatcher 并交换 managed state，
/// 建 `.kb/` + index_all 全量重建——引导页"选库 → 建 .kb + index_all"同一路径）。
#[tauri::command]
pub fn set_kb_location(path: String, app: tauri::AppHandle) -> Result<(), String> {
    config::set_kb_location(&path)?;
    restart_watcher(&app)
}

/// watcher 重启核心（无 tauri 依赖，可单测）：停旧 watcher（若有）→ 以当前
/// `config::kb_root()` 重建 Db + FsWatcher → start（内部 index_all，建 `.kb/`）。
/// `restart_watcher` 只比本函数多一步 manage 交换。
pub fn rebuild_watcher(old: Option<&FsWatcher>) -> Result<(Arc<Db>, FsWatcher), String> {
    if let Some(old) = old {
        old.stop();
    }
    let root = config::kb_root();
    crate::wire_fs_watcher(&root).map_err(|e| format!("重建知识库监听失败：{e}"))
}

/// watcher 重启（pub 供集成测试直接验证，settings_test.rs）：
/// 停旧 watcher → 以新根重建 Db + FsWatcher → `app.manage` 交换 managed state。
///
/// 顺序约定：tauri 2.11 的 `manage` 返回 `bool`（旧值立即 drop）——`try_state`
/// 取得的旧 State 引用只能在 manage 之前使用（本函数内它仅传给 rebuild_watcher，
/// manage 之后不再触碰）；sync command 在主线程串行执行，无并发 State 引用。
pub fn restart_watcher<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    let old = app.try_state::<FsWatcher>();
    let (db, watcher) = rebuild_watcher(old.as_ref().map(|s| s.inner()))?;
    // 交换 managed state：旧值由 manage 内部 drop（上方已 stop 且不再使用引用）
    app.manage(watcher);
    app.manage(db);
    Ok(())
}

/// 保存提供商（新增或更新，设置页 CRUD 唯一写路径）：
/// `id` None = 新增（is_preset=0）；Some = 更新（**预置项可编辑**，is_preset 保持）；
/// **api_key 为空 = 保留原 key**（掩码编辑不回传明文）。返回新 id / 编辑 id。
#[tauri::command]
pub fn save_provider(
    id: Option<i64>,
    name: String,
    base_url: String,
    api_key: String,
    model_id: String,
) -> Result<i64, String> {
    let root = config::kb_root();
    let db = Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))?;
    db.save_provider(id, &name, &base_url, &api_key, &model_id)
        .map_err(|e| format!("保存提供商失败：{e:#}"))
}

/// 删除提供商：**预置项拒绝**（is_preset=1 → 可读错误，设置页据此禁用按钮）；
/// 不存在报错；用户项删除后持久化。
#[tauri::command]
pub fn delete_provider(id: i64) -> Result<(), String> {
    let root = config::kb_root();
    let db = Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))?;
    db.delete_provider(id).map_err(|e| format!("删除提供商失败：{e:#}"))
}

/// 是否已配置知识库（Onboarding 首次启动判定）：
/// env 注入 / config.json 有路径 = 已配置；否则未配置 → 引导页。
#[tauri::command]
pub fn get_kb_configured() -> Result<bool, String> {
    Ok(config::get_kb_configured())
}

/// 列出全部 AI 提供商（供 AI dock / 设置页选择；api_key 由设置页做掩码显示）。
#[tauri::command]
pub fn list_providers() -> Result<Vec<Provider>, String> {
    let root = config::kb_root();
    let db = Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))?;
    db.list_providers().map_err(|e| format!("读取提供商列表失败：{e}"))
}

/// Channel 流式事件（Tauri v2 Channel 协议，learnings 固化）：
/// - `{ index, message }`：逐 token 增量，index 保序（JS 侧按 index 排序消费）
/// - `{ index, end: true }`：流结束信号（JS Channel 收到后触发 cleanup 回调注销）
///
/// serde(untagged)：载荷序列化为 `{"index":N,"message":"..."}` / `{"index":N,"end":true}`，
/// 与 @tauri-apps/api Channel 内部 `'end' in rawMessage` 判定兼容。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum StreamEvent {
    /// 增量 token。
    Token { index: u64, message: String },
    /// 流结束标志。
    End { index: u64, end: bool },
}

/// AI 总结流式 command：`ai::summarize` 回调式流式 → Channel 逐 token 下发。
///
/// 协议（固化）：每次回调发 `{ index, message }`（index 从 0 递增保序）；
/// 无论成败最后都发 `{ index, end: true }`——前端以 end 为"流结束"信号
/// （成功与否由本 command 的 Result 传递，错误经 AiError 映射为中文可读文案）。
///
/// db.rs 并发约定：Db 操作用 spawn_blocking 包住再 await（不跨 await 持锁）。
#[tauri::command]
pub async fn summarize_stream(
    provider_id: i64,
    raw_text: String,
    channel: tauri::ipc::Channel<StreamEvent>,
) -> Result<String, String> {
    let root = config::kb_root();
    let db = tokio::task::spawn_blocking(move || {
        Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))
    })
    .await
    .map_err(|e| format!("数据库任务失败：{e}"))??;

    let mut index: u64 = 0;
    let result = ai::summarize(&db, provider_id, &raw_text, |token| {
        let _ = channel.send(StreamEvent::Token {
            index,
            message: token.to_string(),
        });
        index += 1;
    })
    .await;

    // 无论成败都发 end（前端状态机依赖）；错误信息经 Result 传递
    let _ = channel.send(StreamEvent::End { index, end: true });
    result.map_err(|e| e.to_string())
}

/// Windows 文件名非法字符（`\/:*?"<>|`，双评审固化）→ 统一替换为 `-`。
const ILLEGAL_FILENAME_CHARS: &[char] = &['\\', '/', ':', '*', '?', '"', '<', '>', '|'];

/// 文件名长度上限（字符数，非字节）：超长 AI 标题会撑爆 Windows 路径
/// （双评审 minor：80 字符截断，重名后缀在截断之后追加）。
const MAX_TITLE_CHARS: usize = 80;

/// 清洗标题为合法文件名：去首尾空白 → 非法字符/控制字符替换为 `-` →
/// 截断 80 字符 → 去尾随空格与点（Windows 会剥离尾随点/空格，主动去掉避免歧义）。
/// 清洗后为空时回退「未命名笔记」。
fn sanitize_filename(title: &str) -> String {
    let cleaned: String = title
        .trim()
        .chars()
        .map(|c| {
            if ILLEGAL_FILENAME_CHARS.contains(&c) || c.is_control() {
                '-'
            } else {
                c
            }
        })
        .collect();
    let truncated: String = cleaned.chars().take(MAX_TITLE_CHARS).collect();
    let name = truncated.trim_end_matches([' ', '.']).to_string();
    if name.is_empty() {
        "未命名笔记".to_string()
    } else {
        name
    }
}

/// 校验 dir 为 kb_root 相对路径：拒绝绝对路径（`/` 开头）、盘符（含 `:`）、
/// `..`/`.` 路径段（路径穿越防护，与 T9 save_note 同约束）。
fn validate_rel_dir(dir: &str) -> Result<(), String> {
    let dir = dir.replace('\\', "/");
    if dir.starts_with('/') {
        return Err("dir 不能是绝对路径".to_string());
    }
    if dir.contains(':') {
        return Err("dir 不能包含盘符".to_string());
    }
    for comp in dir.split('/') {
        if comp == ".." || comp == "." {
            return Err(format!("dir 不能包含路径段 {comp}"));
        }
    }
    Ok(())
}

/// 创建笔记（入库机制固化 R2 NEW-5，AI dock「保存为笔记」复用）：
/// - `dir`：kb_root 相对文件夹（空 = 根目录；自动建父目录）；`..`/绝对路径拒绝。
/// - 文件名 = title 清洗（非法字符 → `-`）+ 重名 `-2/-3` + 80 字符截断 + `.md`。
/// - `content`：Some = 原样落盘（AI 生成 md 自带 frontmatter，R2 NEW-5 约定
///   content 携带 frontmatter+完整内容）；None = 生成 frontmatter 骨架空笔记（T9 契约）。
/// - 写盘成功后同步索引（失败仅 eprintln 降级，用户内容优先，监听器可修复）。
/// 返回新笔记相对路径（正斜杠）。
#[tauri::command]
pub fn create_note(dir: String, title: String, content: Option<String>) -> Result<String, String> {
    validate_rel_dir(&dir)?;
    let rel_dir = dir.replace('\\', "/").trim().trim_matches('/').to_string();
    let name = sanitize_filename(&title);

    let root = config::kb_root();
    let base = if rel_dir.is_empty() {
        root.clone()
    } else {
        root.join(&rel_dir)
    };
    std::fs::create_dir_all(&base).map_err(|e| format!("创建目录失败（{e}）"))?;

    // 重名探测：候选路径存在（文件或同名目录）→ -2/-3 递增
    let mut n = 2u32;
    let mut file_path = base.join(format!("{name}.md"));
    while file_path.exists() {
        file_path = base.join(format!("{name}-{n}.md"));
        n += 1;
    }

    let final_content = match content {
        Some(c) => c,
        None => {
            let today = chrono::Local::now().format("%Y-%m-%d");
            format!("---\ntitle: {title}\ncreated: {today}\ntags: []\n---\n\n")
        }
    };
    std::fs::write(&file_path, final_content)
        .map_err(|e| format!("写入文件失败（{e}）"))?;

    // 索引同步降级：失败仅告警，不阻断保存（v1 learnings:153 固化）
    if let Ok(rel) = file_path.strip_prefix(&root) {
        if let Ok(db) = Db::open(&root) {
            if let Err(e) = crate::indexer::index_file(&db, &root, rel) {
                eprintln!("create_note 索引同步失败（降级）：{e:#}");
            }
        }
    }

    let rel = file_path
        .strip_prefix(&root)
        .map_err(|e| format!("路径解析失败（{e}"))?
        .to_string_lossy()
        .replace('\\', "/");
    Ok(rel)
}

/// 全文搜索 command（路由/转义/排序/snippet 规则见 search.rs 模块注释）：
/// - `query`：空格分词，连续 CJK 块单 token；全 ≥3 字走 FTS trigram，
///   含任意 1-2 字 token 整体走 LIKE AND 兜底；结果上限 200。
/// - `tag_filter`：后端标签筛选参数（当前前端不暴露 UI，预留供后续使用）——
///   传非空列表 = 返回同时具备全部标签的笔记（AND 语义）。
#[tauri::command]
pub fn search(query: String, tag_filter: Option<Vec<String>>) -> Result<Vec<SearchHit>, String> {
    let root = config::kb_root();
    let db = Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))?;
    crate::search::search(&db, &query, tag_filter.as_deref())
        .map_err(|e| format!("搜索失败：{e}"))
}

/// 窄栏文件树（收尾修复）：notes 表 path（含目录）→ 递归目录/笔记树。
/// 契约：`{ name, path, kind: "folder"|"note", children }`；同层文件夹在前、
/// 笔记在后按 name 升序。CommandPalette（⌘K 文件夹浏览）与窄栏共用。
#[tauri::command]
pub fn list_tree() -> Result<Vec<crate::tree::TreeNode>, String> {
    let root = config::kb_root();
    let db = Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))?;
    crate::tree::list_tree(&db).map_err(|e| format!("读取文件树失败：{e:#}"))
}

/// 窄栏最近笔记（收尾修复）：按 updated_at 降序，上限可配（默认 20）。
#[tauri::command]
pub fn list_notes(limit: Option<usize>) -> Result<Vec<crate::tree::RecentNote>, String> {
    let root = config::kb_root();
    let db = Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))?;
    crate::tree::list_recent_notes(&db, limit.unwrap_or(20))
        .map_err(|e| format!("读取最近笔记失败：{e:#}"))
}

/// 书库数据 command（设计 D 中性灰书库）：notes 表 → LibraryNote 数组
/// （path/name/title/updated/created/tags/excerpt/words/headings）。
#[tauri::command]
pub fn list_library() -> Result<Vec<crate::library::LibraryNote>, String> {
    let root = config::kb_root();
    let db = Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))?;
    crate::library::list_library(&db).map_err(|e| format!("读取书库失败：{e:#}"))
}

// ==========================================================================
// 笔记文件读写（personal-kb-v2 todo 9 编辑器契约）
// ==========================================================================

/// `read_note` 返回结构（双评审 I-5 + R2 NEW-1）：
/// - `content`：文件原文（UTF-8 lossy）
/// - `created`：frontmatter `created`/`date` 归一化（`YYYY-MM-DD → T00:00:00Z`，
///   与索引器 indexer::normalize_created 同源），缺失回退文件 mtime
/// - `updated`：恒为文件 mtime（RFC3339 秒精度 Z）
///
/// 编辑器加载与 MetaPanel（T10）数据来源共用此契约。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct NoteMeta {
    pub content: String,
    pub created: String,
    pub updated: String,
}

/// 相对路径校验（save_note/read_note 共用，路径穿越防护）：
/// 拒绝绝对路径、盘符（`:`）、`..`/`.` 路径段、空路径。
fn validate_rel_path(path: &str) -> Result<(), String> {
    let p = path.replace('\\', "/");
    if p.starts_with('/') {
        return Err("path 不能是绝对路径".to_string());
    }
    if p.contains(':') {
        return Err("path 不能包含盘符".to_string());
    }
    for comp in p.split('/') {
        if comp == ".." || comp == "." {
            return Err(format!("path 不能包含路径段 {comp}"));
        }
    }
    if p.is_empty() {
        return Err("path 不能为空".to_string());
    }
    Ok(())
}

/// 归一化相对路径：正斜杠 + 去首尾 `/`（与 create_note 的 rel_dir 语义一致）。
fn normalize_rel(path: &str) -> String {
    path.replace('\\', "/").trim().trim_matches('/').to_string()
}

/// frontmatter 是否存在：首行 `---` 且有闭合 `---`；无闭合（损坏）视为无
/// （与索引器"损坏 frontmatter 整文当正文"兜底语义一致，避免对损坏文件重复补齐）。
fn has_frontmatter(content: &str) -> bool {
    let mut lines = content.split('\n');
    let Some(first) = lines.next() else {
        return false;
    };
    if first.trim() != "---" {
        return false;
    }
    lines.any(|l| l.trim() == "---")
}

/// frontmatter 补齐（双评审 I-2 固化）：
/// 内容无 frontmatter → 前置 `---\ntitle: {文件名}\ncreated: {今天}\ntags: []\n---\n\n`；
/// 已有 → 原样保留，绝不重复补齐（"二次保存 created 不漂移"靠本函数 + 前端
/// save 后 setContent(最终内容) 同步 buffer 双保险）。
fn ensure_frontmatter(content: &str, rel: &str) -> String {
    if has_frontmatter(content) {
        return content.to_string();
    }
    let title = Path::new(rel)
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| rel.to_string());
    let today = chrono::Local::now().format("%Y-%m-%d");
    format!("---\ntitle: {title}\ncreated: {today}\ntags: []\n---\n\n{content}")
}

/// 保存笔记（纯文件层，root 可注入）：
/// 相对路径根内解析（拒绝 `..`/盘符/绝对路径）→ 自动建父目录 → **目标文件必须
/// 已存在**（问题 5 防御：编辑保存只覆盖已有文件，不存在报错而非静默新建——
/// 新建走 create_note 命令；路径漂移/文件被删/库根变化由此暴露而非复制出新文件）
/// → frontmatter 补齐 → UTF-8 写盘 → 返回**最终写入内容**（前端据此 setContent 同步 buffer）。
pub fn save_note_at(root: &Path, path: &str, content: &str) -> Result<String, String> {
    validate_rel_path(path)?;
    let rel = normalize_rel(path);
    let full = root.join(&rel);
    let parent = full.parent().ok_or_else(|| "路径无父目录".to_string())?;
    std::fs::create_dir_all(parent).map_err(|e| format!("创建目录失败（{e}）"))?;
    if !full.is_file() {
        return Err(format!("文件不存在：{rel}"));
    }
    let final_content = ensure_frontmatter(content, &rel);
    std::fs::write(&full, &final_content).map_err(|e| format!("写入文件失败（{e}）"))?;
    Ok(final_content)
}

/// 保存笔记（带索引同步 + 自写记录，root/db/watcher 可注入，供测试）：
/// save_note_at → 索引同步（失败仅 eprintln 降级，监听器可修复，v1 learnings:153）→
/// `record_last_write`（R2 NEW-4：之后 2s 内 watcher 收到的 Modify 不置"需重载"）。
pub fn save_note_with(
    root: &Path,
    path: &str,
    content: &str,
    db: &Db,
    watcher: &FsWatcher,
) -> Result<String, String> {
    let final_content = save_note_at(root, path, content)?;
    let rel = normalize_rel(path);
    if let Err(e) = crate::indexer::index_file(db, root, Path::new(&rel)) {
        eprintln!("save_note 索引同步失败（降级）：{e:#}");
    }
    watcher.record_last_write(&root.join(&rel));
    Ok(final_content)
}

/// 读取笔记（纯文件层，root 可注入）→ `{content, created, updated}`（R2 NEW-1）。
/// created 归一化复用 indexer（同源防漂移）；文件不存在/越界返回错误。
pub fn read_note_at(root: &Path, path: &str) -> Result<NoteMeta, String> {
    validate_rel_path(path)?;
    let rel = normalize_rel(path);
    let full = root.join(&rel);
    let bytes = std::fs::read(&full).map_err(|e| format!("读取文件失败（{e}）"))?;
    let content = String::from_utf8_lossy(&bytes).into_owned();
    let meta = std::fs::metadata(&full).map_err(|e| format!("读取文件元数据失败（{e}）"))?;
    let updated = crate::indexer::mtime_to_rfc3339(&meta);
    let fm = crate::indexer::parse_frontmatter(&content).0;
    let created = fm
        .get("created")
        .or_else(|| fm.get("date"))
        .and_then(|v| crate::indexer::normalize_created(v))
        .unwrap_or_else(|| updated.clone());
    Ok(NoteMeta {
        content,
        created,
        updated,
    })
}

/// 保存笔记 command（编辑器 Ctrl+S 唯一写盘路径）：
/// 返回最终写入内容（含补齐的 frontmatter），前端 setContent 同步 buffer（双评审 I-2）。
/// Db/FsWatcher 来自 lib.rs setup 的 managed state（v1 F4 模式）。
#[tauri::command]
pub fn save_note(
    path: String,
    content: String,
    db: tauri::State<'_, Arc<Db>>,
    watcher: tauri::State<'_, FsWatcher>,
) -> Result<String, String> {
    let root = config::kb_root();
    save_note_with(&root, &path, &content, &db, &watcher)
}

/// 读取笔记 command → `{content, created, updated}`（编辑器加载 + T10 MetaPanel 共用）。
#[tauri::command]
pub fn read_note(path: String) -> Result<NoteMeta, String> {
    read_note_at(&config::kb_root(), &path)
}

// ==========================================================================
// 知识库资源（图片等）asset protocol（fix-ai-title-and-images todo 2 Wave B）
// ==========================================================================

/// 解析知识库内资源绝对路径（read_kb_asset 纯函数层，root 可注入供测试）：
/// `validate_rel_path` 防越界（拒绝 `..`/盘符/绝对路径）→ kb_root 拼接 →
/// 存在性检查（不存在报错，不静默放行）。返回绝对路径供 asset protocol 授权。
fn resolve_kb_asset(root: &Path, path: &str) -> Result<PathBuf, String> {
    validate_rel_path(path)?;
    let abs = root.join(normalize_rel(path));
    if !abs.exists() {
        return Err("资源不存在".into());
    }
    Ok(abs)
}

/// 读取知识库资源（图片等）command → 返回绝对路径（前端 `convertFileSrc` 用）：
/// 解析出 kb_root 内绝对路径后，`asset_protocol_scope().allow_file` 动态授权该文件，
/// 前端即可经 `asset://localhost/<abs>` 协议读取（scope 空数组 + 运行时逐文件授权，
/// 最小权限：仅放行本次请求的文件，不放开整个目录）。
#[tauri::command]
pub fn read_kb_asset(path: String, app: tauri::AppHandle) -> Result<String, String> {
    let abs = resolve_kb_asset(&config::kb_root(), &path)?;
    app.asset_protocol_scope()
        .allow_file(&abs)
        .map_err(|e| format!("资源授权失败（{e}）"))?;
    Ok(abs.to_string_lossy().into_owned())
}

/// 查询路径是否被外部修改（双评审 I-3：watcher 判定；前端轮询消费）。
#[tauri::command]
pub fn note_externally_modified(
    path: String,
    watcher: tauri::State<'_, FsWatcher>,
) -> Result<bool, String> {
    let root = config::kb_root();
    validate_rel_path(&path)?;
    Ok(watcher.note_externally_modified(&root.join(normalize_rel(&path))))
}

/// 消费"需重载"标记（前端重载/处理后调用，清除 watcher 外部修改标记）。
#[tauri::command]
pub fn ack_external_modified(
    path: String,
    watcher: tauri::State<'_, FsWatcher>,
) -> Result<(), String> {
    let root = config::kb_root();
    validate_rel_path(&path)?;
    watcher.ack_external_modified(&root.join(normalize_rel(&path)));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fs_watch::FsWatcher;
    use std::path::{Path, PathBuf};
    use std::sync::Arc;
    use uuid::Uuid;

    /// 独立临时知识库根（按 tag 区分；每测试自建目录，互不干扰）。
    fn temp_root(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("pkbv2-t9-{tag}-{}", Uuid::new_v4()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).expect("create root");
        root
    }

    fn read_file(root: &Path, rel: &str) -> String {
        std::fs::read_to_string(root.join(rel)).expect("read file")
    }

    /// 触碰 PERSONAL_KB_ROOT 的测试串行锁（config.rs 同款模式，防 env 全局互踩）。
    static ENV_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

    /// 在闭包执行期间临时设置/恢复环境变量。
    fn with_env_var(key: &str, value: Option<&str>, f: impl FnOnce()) {
        let prev = std::env::var(key).ok();
        match value {
            Some(v) => std::env::set_var(key, v),
            None => std::env::remove_var(key),
        }
        f();
        match prev {
            Some(v) => std::env::set_var(key, v),
            None => std::env::remove_var(key),
        }
    }

    // ---------- save_note_at：frontmatter 补齐（双评审 I-2） ----------

    #[test]
    fn save_note_adds_frontmatter_when_missing_and_returns_final() {
        let root = temp_root("fm-add");
        // 契约（问题 5 修复后）：save_note 只覆盖已存在文件——先建文件再保存
        std::fs::write(root.join("笔记.md"), "旧内容").expect("seed");
        let final_content = save_note_at(&root, "笔记.md", "# 我的笔记\n\n正文内容")
            .expect("save should succeed");
        assert_eq!(final_content, read_file(&root, "笔记.md"), "返回内容 == 磁盘内容");
        assert!(final_content.starts_with("---\ntitle: 笔记\ncreated: "), "补齐 frontmatter 头");
        assert!(final_content.contains("\ntags: []\n---\n\n# 我的笔记\n\n正文内容"), "正文原样保留");
        // created 是 YYYY-MM-DD（今天）
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        assert!(final_content.contains(&format!("created: {today}")), "created = 今天");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn save_note_preserves_existing_frontmatter_no_duplication() {
        let root = temp_root("fm-keep");
        std::fs::write(root.join("笔记.md"), "旧内容").expect("seed");
        let original = "---\ntitle: 自定义标题\ntags: [甲]\n---\n\n已有 frontmatter 正文";
        let final_content = save_note_at(&root, "笔记.md", original).expect("save");
        assert_eq!(final_content, original, "已有 frontmatter 原样保留");
        assert_eq!(final_content.matches("---").count(), 2, "不重复补 frontmatter");
        assert!(!final_content.contains("created:"), "已有 frontmatter 不插 created");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn save_note_twice_keeps_created_stable() {
        // 双评审 I-2 回归：无 frontmatter 笔记连续两次保存，created 不漂移
        let root = temp_root("fm-twice");
        std::fs::write(root.join("a.md"), "旧内容").expect("seed");
        let once = save_note_at(&root, "a.md", "第一次内容").expect("first save");
        let twice = save_note_at(&root, "a.md", &once).expect("second save");
        assert_eq!(once, twice, "二次保存内容不变（frontmatter 已补齐不再重复）");
        assert_eq!(once.matches("---").count(), 2);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn save_note_utf8_chinese_and_code_block_roundtrip() {
        let root = temp_root("utf8");
        std::fs::create_dir_all(root.join("子目录")).expect("seed dir");
        std::fs::write(root.join("子目录/中文笔记.md"), "旧内容").expect("seed");
        let src = "## 中文标题\n\n```rust\nfn 中文() -> &'static str { \"代码块\" }\n```\n\n正文 🎉";
        let final_content = save_note_at(&root, "子目录/中文笔记.md", src).expect("save");
        assert_eq!(final_content, read_file(&root, "子目录/中文笔记.md"));
        assert!(final_content.ends_with(src), "正文含代码块原样保留");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn save_note_existing_nested_file_updates_in_place() {
        // 问题 5 契约：save_note 只覆盖已存在文件——嵌套路径先建文件（父目录
        // create_dir_all 对已存在路径是 no-op 保留），保存原地更新不新建。
        let root = temp_root("parents");
        std::fs::create_dir_all(root.join("甲/乙/丙")).expect("seed dirs");
        std::fs::write(root.join("甲/乙/丙/笔记.md"), "旧内容").expect("seed file");
        let final_content = save_note_at(&root, "甲/乙/丙/笔记.md", "正文").expect("save nested");
        assert_eq!(final_content, read_file(&root, "甲/乙/丙/笔记.md"), "原地覆盖旧文件");
        assert!(!final_content.contains("旧内容"), "内容已更新为新正文");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 问题 5 回归：编辑已有笔记保存不得静默新建 md 文档——
    /// 目标文件不存在（路径漂移/文件被删/库根变化）必须报错而非新建
    /// （错误暴露真实路径问题，前端可提示用户而不是悄悄复制出一个新文件）。
    #[test]
    fn save_note_at_missing_file_errors_and_does_not_create() {
        let root = temp_root("missing");
        let err = save_note_at(&root, "不存在.md", "正文").expect_err("文件不存在应报错");
        assert!(err.contains("文件不存在"), "错误应含「文件不存在」：{err}");
        assert!(!root.join("不存在.md").exists(), "不应静默创建新文件");
        // 嵌套路径同样拒绝（父目录即使能建也不写新文件）
        let err2 = save_note_at(&root, "子目录/不存在.md", "正文").expect_err("嵌套文件不存在应报错");
        assert!(err2.contains("文件不存在"), "嵌套错误应含「文件不存在」：{err2}");
        assert!(!root.join("子目录/不存在.md").exists(), "嵌套路径不应静默创建新文件");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn save_note_rejects_path_traversal_and_drives() {
        let root = temp_root("reject");
        for bad in ["../escape.md", "a/../../b.md", "C:/abs.md", "/abs.md", "a/b.md:junk"] {
            let err = save_note_at(&root, bad, "x").expect_err("should reject");
            assert!(!err.is_empty(), "拒绝 {bad}: {err}");
        }
        assert!(!root.join("../escape.md").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    // ---------- read_note_at：{content, created, updated} 三字段（R2 NEW-1） ----------

    #[test]
    fn read_note_returns_content_created_updated_three_fields() {
        let root = temp_root("read3");
        let src = "---\ntitle: 阅读测试\ncreated: 2026-08-15\n---\n\n# 正文\n\n含代码块 ```js\nlet a = 1;\n```";
        // 种子直接写盘（save_note_at 已改为"只覆盖已存在文件"，种文件用 fs::write）
        std::fs::write(root.join("读.md"), src).expect("seed");
        let meta = read_note_at(&root, "读.md").expect("read");
        assert_eq!(meta.content, src, "content 与磁盘一致");
        assert_eq!(meta.created, "2026-08-15T00:00:00Z", "created 归一化为 RFC3339");
        assert!(meta.updated.ends_with('Z'), "updated = 文件 mtime（RFC3339）: {}", meta.updated);
        assert!(meta.created < meta.updated, "updated 不早于 created");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn read_note_created_falls_back_to_mtime_when_missing() {
        let root = temp_root("read-fallback");
        // 直接写盘（不经 save_note_at——它会补 frontmatter created）→ 无任何 frontmatter
        std::fs::write(root.join("无日期.md"), "无 frontmatter created 的正文").expect("seed");
        let meta = read_note_at(&root, "无日期.md").expect("read");
        assert_eq!(meta.created, meta.updated, "缺省 created = mtime");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn read_note_rejects_traversal_and_missing_file() {
        let root = temp_root("read-reject");
        assert!(read_note_at(&root, "../x.md").is_err(), "路径穿越拒绝");
        assert!(read_note_at(&root, "不存在.md").is_err(), "文件不存在报错");
        let _ = std::fs::remove_dir_all(&root);
    }

    // ---------- read_kb_asset：知识库资源绝对路径解析（fix-ai-title-and-images
    // todo 2 Wave B；命令本体是 resolve_kb_asset + allow_file 薄封装，纯逻辑
    // 层在此锁定，与 save_note_at/read_note_at 同款 root 注入测试模式） ----------

    #[test]
    fn read_kb_asset_resolves_in_kb_file_to_absolute_path() {
        let root = temp_root("asset-ok");
        std::fs::create_dir_all(root.join("img")).expect("seed dir");
        std::fs::write(root.join("img/pic.png"), b"png").expect("seed file");
        let abs = resolve_kb_asset(&root, "img/pic.png").expect("resolve");
        assert!(abs.is_absolute(), "返回绝对路径：{abs:?}");
        assert_eq!(abs, root.join("img/pic.png"), "kb_root 内拼接");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn read_kb_asset_rejects_traversal_and_missing_file() {
        let root = temp_root("asset-reject");
        for bad in ["../escape.png", "a/../../b.png", "C:/abs.png", "/abs.png"] {
            let err = resolve_kb_asset(&root, bad).expect_err("越界路径应拒绝");
            assert!(!err.is_empty(), "拒绝 {bad}: {err}");
        }
        let err = resolve_kb_asset(&root, "不存在.png").expect_err("文件不存在应报错");
        assert!(err.contains("资源不存在"), "错误应含「资源不存在」：{err}");
        let _ = std::fs::remove_dir_all(&root);
    }

    // ---------- save_note_with：成功后记录 last_write_at（R2 NEW-4） ----------

    #[test]
    fn save_note_records_last_write_at_on_watcher() {
        let root = temp_root("lastwrite");
        let db = Arc::new(Db::open(&root).expect("open db"));
        let watcher = FsWatcher::new(db.clone());
        std::fs::write(root.join("记录.md"), "旧内容").expect("seed");
        save_note_with(&root, "记录.md", "# 记录", &db, &watcher).expect("save");
        assert!(
            watcher.last_write_at(&root.join("记录.md")).is_some(),
            "save_note 成功后应记录 last_write_at（供 2s 自保存去重）"
        );
        assert!(
            watcher.last_write_at(&root.join("其他.md")).is_none(),
            "未保存路径无记录"
        );
        watcher.stop();
        let _ = std::fs::remove_dir_all(&root);
    }

    // ---------- create_note 文件名清洗/重名（R2 NEW-5 契约；create_note 命令本体
    // 的落盘行为由 T12 ai_dock_test 覆盖，此处只补纯函数回归） ----------

    /// content=None → 生成 frontmatter 骨架空笔记（R2 NEW-5 契约回归）。
    #[test]
    fn create_note_none_generates_frontmatter_skeleton() {
        let _guard = ENV_LOCK.lock().unwrap();
        let root = temp_root("create-none");
        with_env_var(config::KB_ROOT_ENV_VAR, Some(root.to_str().unwrap()), || {
            let rel = create_note(String::new(), "骨架".into(), None).expect("create");
            assert_eq!(rel, "骨架.md");
            let disk = read_file(&root, "骨架.md");
            assert!(disk.starts_with("---\ntitle: 骨架\ncreated: "), "frontmatter 骨架头: {disk}");
            assert!(disk.contains("\ntags: []\n---\n\n"), "tags 空数组 + 闭合分隔线: {disk}");
        });
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn sanitize_filename_replaces_illegal_chars_and_truncates() {
        assert_eq!(sanitize_filename("a/b\\c:d*e?f\"g<h>i|j"), "a-b-c-d-e-f-g-h-i-j");
        assert_eq!(sanitize_filename("  标题  "), "标题");
        assert_eq!(sanitize_filename(""), "未命名笔记");
        assert_eq!(sanitize_filename("...."), "未命名笔记");
        assert_eq!(sanitize_filename("trailing. "), "trailing");
        let long: String = "字".repeat(200);
        assert_eq!(sanitize_filename(&long).chars().count(), 80, "80 字符截断（字符数非字节）");
    }

    #[test]
    fn validate_rel_dir_rejects_traversal() {
        assert!(validate_rel_dir("../x").is_err());
        assert!(validate_rel_dir("a/../../b").is_err());
        assert!(validate_rel_dir("C:/x").is_err());
        assert!(validate_rel_dir("/abs").is_err());
        assert!(validate_rel_dir("正常/子目录").is_ok());
    }
}


/// 备份知识库到 dest（备份顺序固化：md 先、index.db 在线备份后，见 backup.rs
/// 模块注释；目标位于 kb_root 内时拒绝——递归防护 R2 NEW-7）。
/// 返回 backup-info（时间戳/文件数/版本）。
#[tauri::command]
pub async fn backup_kb(dest: String) -> Result<BackupInfo, String> {
    let root = config::kb_root();
    let dest = std::path::PathBuf::from(dest.trim());
    if !dest.is_absolute() {
        return Err("备份目标必须是绝对路径".into());
    }
    // db.rs 并发约定：阻塞 I/O 用 spawn_blocking 包住（不跨 await 持锁）
    tauri::async_runtime::spawn_blocking(move || {
        crate::backup::backup_kb(&root, &dest).map_err(|e| format!("备份失败：{e:#}"))
    })
    .await
    .map_err(|e| format!("备份任务失败：{e}"))?
}

/// 重建索引：清空 notes/note_tags 后全量重扫（meta/providers 保留，FTS 触发器
/// 自动重建）。返回 index_all 统计（created = 重建后笔记数）。
#[tauri::command]
pub async fn rebuild_index() -> Result<crate::indexer::IndexSummary, String> {
    let root = config::kb_root();
    tauri::async_runtime::spawn_blocking(move || {
        let db = Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))?;
        crate::backup::rebuild_index(&db, &root).map_err(|e| format!("重建索引失败：{e:#}"))
    })
    .await
    .map_err(|e| format!("重建索引任务失败：{e}"))?
}
