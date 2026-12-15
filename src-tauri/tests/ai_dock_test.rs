//! AI dock 后端验收（todo 12）：
//! - summarize_stream command 端到端：wiremock SSE → Channel 收到 {index,message} 增量 + end 标志，
//!   返回完整文本；空 key 报错但仍发 end（前端以 end 为流结束信号）。
//! - list_providers command：返回 providers 表全量。
//! - create_note command（入库机制固化 R2 NEW-5）：content 携带 frontmatter+完整内容直写；
//!   文件名 = title 清洗（\/:*?"<>| → -）+ 重名 -2/-3 + 长度上限 80 字符截断；
//!   写入 dir（相对 kb_root，空 = 根目录）；`..`/绝对路径拒绝。
//!
//! PERSONAL_KB_ROOT 是进程级全局——本二进制内串行化（ENV_LOCK），与 lib 单测互不干扰。

use personal_kb_lib::commands::{create_note, list_providers, summarize_stream, StreamEvent};
use personal_kb_lib::db::Db;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::ipc::{Channel, InvokeResponseBody};
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

/// 本测试二进制内串行化 PERSONAL_KB_ROOT 访问（跨 await 是有意为之）。
static ENV_LOCK: Mutex<()> = Mutex::new(());

fn temp_kb(tag: &str) -> PathBuf {
    std::env::temp_dir().join(format!("pkbv2-dock-{tag}-{}", uuid::Uuid::new_v4()))
}

fn cleanup(root: &Path) {
    let _ = std::fs::remove_dir_all(root);
}

/// 完整 SSE 响应体（wiremock 不支持分块流式，一次下发；与 ai_test.rs 同一形态）。
const SSE_BODY: &str = r###"data: {"choices":[{"delta":{"role":"assistant","content":"## 核心要点\n"}}]}

data: {"choices":[{"delta":{"content":"- 要点甲"}}]}

data: {"choices":[{"delta":{"content":"\n- 要点乙"}}]}

data: [DONE]
"###;

/// 捕获 Channel 事件：把 send 序列化的 JSON body 反解析为 StreamEvent。
fn capture_channel(events: Arc<Mutex<Vec<StreamEvent>>>) -> Channel<StreamEvent> {
    Channel::new(move |body| {
        if let InvokeResponseBody::Json(s) = body {
            let ev: StreamEvent =
                serde_json::from_str(&s).expect("Channel 载荷应可解析为 StreamEvent");
            events.lock().expect("lock").push(ev);
        }
        Ok(())
    })
}

/// 验收：summarize_stream 端到端——wiremock SSE → Channel 收到逐 token 增量（保序）
/// + 末尾 end 标志；返回值 = 完整文本；请求体含 stream:true/model/用户原文。
#[tokio::test]
#[allow(clippy::await_holding_lock)] // ENV_LOCK 跨 await 保护进程级 env
async fn summarize_stream_channels_tokens_and_returns_full_text() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/chat/completions"))
        .respond_with(ResponseTemplate::new(200).set_body_string(SSE_BODY))
        .mount(&server)
        .await;

    let root = temp_kb("stream");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let db = Db::open(&root).expect("open db");
    let id = db
        .insert_provider("测试提供商", &server.uri(), "key-1", "m-1", false)
        .expect("insert provider");

    let events: Arc<Mutex<Vec<StreamEvent>>> = Arc::new(Mutex::new(Vec::new()));
    let channel = capture_channel(events.clone());

    let full = summarize_stream(id, "用户粘贴的原始对话".to_string(), channel)
        .await
        .expect("summarize_stream 应成功");
    std::env::remove_var("PERSONAL_KB_ROOT");
    let _ = std::fs::remove_dir_all(&root);

    assert_eq!(full, "## 核心要点\n- 要点甲\n- 要点乙");
    let events = events.lock().expect("lock").clone();
    let tokens: Vec<&str> = events
        .iter()
        .filter_map(|e| match e {
            StreamEvent::Token { message, .. } => Some(message.as_str()),
            StreamEvent::End { .. } => None,
        })
        .collect();
    assert_eq!(tokens, vec!["## 核心要点\n", "- 要点甲", "\n- 要点乙"], "token 保序");
    let end = events
        .iter()
        .find_map(|e| match e {
            StreamEvent::End { index, end } if *end => Some(*index),
            _ => None,
        })
        .expect("应以 {index, end:true} 收尾");
    assert_eq!(end, 3, "end 的 index 应为最后一条消息之后的下标");
    assert_eq!(tokens.iter().map(|s| s.len()).sum::<usize>(), full.len());

    // 请求体参数正确（provider/model/用户原文）
    let reqs = server.received_requests().await.unwrap_or_default();
    let req = reqs
        .iter()
        .find(|r| r.url.path() == "/chat/completions")
        .expect("收到 /chat/completions");
    let body: serde_json::Value = serde_json::from_slice(&req.body).expect("body JSON");
    assert_eq!(body["stream"], true);
    assert_eq!(body["model"], "m-1", "应使用提供商配置的 model");
    assert_eq!(body["messages"][1]["content"], "用户粘贴的原始对话");
}

/// 失败场景：提供商无 API key → 中文引导错误，且 Channel 仍收到 end（前端状态机依赖）。
#[tokio::test]
#[allow(clippy::await_holding_lock)] // 同上
async fn summarize_stream_empty_key_errors_but_sends_end() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("nokey");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let db = Db::open(&root).expect("open db");
    let id = db
        .insert_provider("无key", "http://127.0.0.1:1", "", "m", false)
        .expect("insert provider");

    let events: Arc<Mutex<Vec<StreamEvent>>> = Arc::new(Mutex::new(Vec::new()));
    let channel = capture_channel(events.clone());
    let err = summarize_stream(id, "x".to_string(), channel)
        .await
        .expect_err("空 key 应报错");
    std::env::remove_var("PERSONAL_KB_ROOT");
    let _ = std::fs::remove_dir_all(&root);

    assert!(err.contains("API key"), "应引导配置 key，实际: {err}");
    let events = events.lock().expect("lock").clone();
    assert!(
        events.iter().any(|e| matches!(e, StreamEvent::End { end: true, .. })),
        "错误路径也必须发 end 信号"
    );
}

/// 验收：list_providers command 返回 providers 表（预置 seed 2 行）。
#[test]
#[allow(clippy::await_holding_lock)] // 同二进制 env 保护
fn list_providers_command_returns_seeded_providers() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("list");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let _db = Db::open(&root).expect("open db");
    let providers = list_providers().expect("list ok");
    std::env::remove_var("PERSONAL_KB_ROOT");
    let _ = std::fs::remove_dir_all(&root);

    assert_eq!(providers.len(), 2, "空表 seed 2 预置");
    assert!(providers.iter().any(|p| p.name == "OpenCode Go"));
    assert!(providers.iter().any(|p| p.name == "DeepSeek"));
}

/// 验收：create_note 根目录写入——content 携带 frontmatter+完整内容时原样落盘。
#[test]
fn create_note_writes_content_to_root() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("cn-root");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let content = "---\ntitle: AI 笔记\ncreated: 2026-08-21\ntags: [AI]\n---\n\n## 核心要点\n正文";
    let rel = create_note(String::new(), "AI 笔记".into(), Some(content.to_string()))
        .expect("create ok");
    std::env::remove_var("PERSONAL_KB_ROOT");

    assert_eq!(rel, "AI 笔记.md");
    let disk = std::fs::read_to_string(root.join("AI 笔记.md")).expect("file exists");
    assert_eq!(disk, content, "content 原样落盘（frontmatter+完整内容）");
    cleanup(&root);
}

/// 验收：create_note 写入子目录（自动建父目录），dir 为 kb_root 相对路径。
#[test]
fn create_note_writes_to_subdir_and_creates_parents() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("cn-sub");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let rel = create_note("学习/方法论".into(), "周回顾".into(), Some("正文".into()))
        .expect("create ok");
    std::env::remove_var("PERSONAL_KB_ROOT");

    assert_eq!(rel, "学习/方法论/周回顾.md");
    assert!(root.join("学习/方法论/周回顾.md").is_file(), "父目录自动创建");
    cleanup(&root);
}

/// 验收：文件名清洗——非法字符 `\/:*?"<>|` 全部替换为 `-`。
#[test]
fn create_note_sanitizes_illegal_filename_chars() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("cn-san");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let rel = create_note(String::new(), "a/b:c*d?e\"f<g>h|i".into(), Some("x".into()))
        .expect("create ok");
    std::env::remove_var("PERSONAL_KB_ROOT");

    assert_eq!(rel, "a-b-c-d-e-f-g-h-i.md", "非法字符应替换为 -");
    assert!(root.join("a-b-c-d-e-f-g-h-i.md").is_file());
    cleanup(&root);
}

/// 验收：重名 -2/-3（文件与同名目录都算占用）。
#[test]
fn create_note_dedups_with_suffix() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("cn-dup");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    std::fs::create_dir_all(&root).expect("create root");
    std::fs::write(root.join("会议.md"), "旧内容").expect("pre-create");
    let a = create_note(String::new(), "会议".into(), Some("A".into())).expect("first");
    let b = create_note(String::new(), "会议".into(), Some("B".into())).expect("second");
    std::env::remove_var("PERSONAL_KB_ROOT");

    assert_eq!(a, "会议-2.md");
    assert_eq!(b, "会议-3.md");
    assert_eq!(std::fs::read_to_string(root.join("会议-2.md")).unwrap(), "A");
    cleanup(&root);
}

/// 验收：长度上限 80 字符截断（字符数，非字节；中文标题不因 UTF-8 字节被误截）。
#[test]
fn create_note_truncates_title_to_80_chars() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("cn-trunc");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let long = "超".repeat(100);
    let rel = create_note(String::new(), long, Some("x".into())).expect("create ok");
    std::env::remove_var("PERSONAL_KB_ROOT");

    let name = rel.trim_end_matches(".md");
    assert_eq!(name.chars().count(), 80, "文件名截断到 80 字符，实际长度: {}", name.chars().count());
    assert!(root.join(&rel).is_file());
    cleanup(&root);
}

/// 验收：content 为 None 时创建含 frontmatter 的空笔记（title/created 今天/tags 空数组）。
#[test]
fn create_note_without_content_writes_frontmatter_skeleton() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("cn-empty");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let rel = create_note(String::new(), "空笔记".into(), None).expect("create ok");
    std::env::remove_var("PERSONAL_KB_ROOT");

    let disk = std::fs::read_to_string(root.join(&rel)).expect("file");
    assert!(disk.starts_with("---\ntitle: 空笔记\n"), "frontmatter 骨架，实际: {disk}");
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    assert!(disk.contains(&format!("created: {today}")), "created 为今天，实际: {disk}");
    assert!(disk.contains("tags: []"), "tags 空数组，实际: {disk}");
    cleanup(&root);
}

/// 失败场景：路径穿越拒绝——`..` 段与绝对路径（盘符）都报错。
#[test]
fn create_note_rejects_path_traversal() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("cn-trav");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let err_dotdot = create_note("../逃出".into(), "t".into(), Some("x".into()))
        .expect_err(".. 应拒绝");
    let err_abs = create_note("C:/绝对".into(), "t".into(), Some("x".into()))
        .expect_err("绝对路径应拒绝");
    std::env::remove_var("PERSONAL_KB_ROOT");

    assert!(err_dotdot.contains(".."), "实际: {err_dotdot}");
    assert!(err_abs.contains("盘符") || err_abs.contains("绝对"), "实际: {err_abs}");
    assert!(!root.join("../逃出").exists(), "不得越界写文件");
    cleanup(&root);
}
