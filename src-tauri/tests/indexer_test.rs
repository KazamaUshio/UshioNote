//! Markdown 索引器集成测试：5 类夹具（中文名 / 嵌套子目录 / 三形态 tags /
//! 无 frontmatter / 损坏 frontmatter）→ 标题优先级、tags、created 归一化 →
//! FTS trigram 命中 → 删除重扫清索引（FTS 残留 0）→ checksum 幂等
//! （updated_at 不变）→ 损坏 frontmatter 不 panic。
//!
//! 每个测试使用独立随机临时目录，不触碰真实知识库。

use personal_kb_lib::db::Db;
use personal_kb_lib::indexer::{index_all, index_file};
use std::path::{Path, PathBuf};

/// 独立的临时知识库根（预创建目录——夹具 md 直接写进去）。
fn temp_kb(tag: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("pkbv2-t4-{tag}-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&root).expect("create temp kb root");
    root
}

fn cleanup(root: &Path) {
    let _ = std::fs::remove_dir_all(root);
}

/// 写夹具文件（自动建父目录）。
fn write(root: &Path, rel: &str, content: &str) {
    let full = root.join(rel);
    if let Some(parent) = full.parent() {
        std::fs::create_dir_all(parent).expect("create fixture parent dirs");
    }
    std::fs::write(&full, content).expect("write fixture");
}

/// 5 类夹具（三形态 tags = 3 个文件，共 7 个 md）：
/// 1. 中文名 + 完整 frontmatter（fm title ≠ H1 ≠ 文件名）→ 标题优先级 + created 归一化
/// 2. 嵌套子目录 + tags 列表形态 → H1 回退 + 相对路径正斜杠
/// 3. tags 三形态：数组 `[a, b]` / 逗号 `a, b` / 多行 `- a` 列表
/// 4. 无 frontmatter → title 回退 H1
/// 5. 损坏 frontmatter（`---` 无闭合）→ 不 panic、按无 frontmatter 处理
///    另加 .hidden.md 与 .kb/x.md → 必须被跳过
fn write_fixture_tree(root: &Path) {
    write(
        root,
        "中文笔记.md",
        "---\ntitle: 中文标题甲\ntags: [标签一, \"标签二\"]\ncreated: 2026-01-15\n---\n# 会面标题乙\n\n正文独有关键词：深度学习三原则\n",
    );
    write(
        root,
        "子目录/嵌套笔记.md",
        "---\ntags:\n  - 深藏\n---\n# 嵌套大标题\n\n嵌套目录内的量子纠缠测量方法\n",
    );
    write(
        root,
        "标签数组.md",
        "---\ntags: [甲, 乙]\n---\n# 数组标题\n\n数组形态的关键词\n",
    );
    write(
        root,
        "标签逗号.md",
        "---\ntags: 丙, 丁\n---\n# 逗号标题\n\n逗号形态的关键词\n",
    );
    write(
        root,
        "标签列表.md",
        "---\ntags:\n  - 戊\n  - 己\ncreated: 2026-02-03\n---\n# 列表标题\n\n列表形态的关键词\n",
    );
    write(
        root,
        "无frontmatter.md",
        "# 无元数据标题\n\n没有 frontmatter 的普通笔记正文\n",
    );
    write(
        root,
        "损坏frontmatter.md",
        "---\ntitle: 破损标题\ntags: [坏]\n# 破格式大标题\n\n破损 frontmatter 的正文独有关键词\n",
    );
    // 应被跳过的文件
    write(root, ".hidden.md", "# 隐藏文件\n\n不应被索引\n");
    write(root, ".kb/x.md", "# 库内索引文件\n\n不应被索引\n");
}

/// 按 path 读取 notes 行。
struct NoteRow {
    id: i64,
    title: String,
    tags: String,
    created_at: String,
    updated_at: String,
    checksum: String,
    content: String,
}

fn get_note(db: &Db, path: &str) -> NoteRow {
    db.with_db(|conn| {
        Ok(conn
            .query_row(
                "SELECT id, title, tags, created_at, updated_at, checksum, content
                 FROM notes WHERE path = ?1",
                [path],
                |r| {
                    Ok(NoteRow {
                        id: r.get(0)?,
                        title: r.get(1)?,
                        tags: r.get(2)?,
                        created_at: r.get(3)?,
                        updated_at: r.get(4)?,
                        checksum: r.get(5)?,
                        content: r.get(6)?,
                    })
                },
            )
            .expect("note row"))
    })
    .expect("with_db")
}

fn note_count(db: &Db) -> i64 {
    db.with_db(|conn| Ok(conn.query_row("SELECT count(*) FROM notes", [], |r| r.get(0))?))
        .expect("note count")
}

fn note_tags_for(db: &Db, note_id: i64) -> Vec<String> {
    db.with_db(|conn| {
        let mut stmt = conn
            .prepare("SELECT tag FROM note_tags WHERE note_id = ?1 ORDER BY tag")
            .expect("prepare note_tags");
        let rows = stmt
            .query_map([note_id], |r| r.get::<_, String>(0))
            .expect("query note_tags");
        Ok(rows.collect::<Result<Vec<_>, _>>().expect("collect note_tags"))
    })
    .expect("with_db")
}

/// FTS trigram MATCH 命中的 rowid 集合。
fn fts_matches(db: &Db, query: &str) -> Vec<i64> {
    db.with_db(|conn| {
        let mut stmt = conn
            .prepare("SELECT rowid FROM notes_fts WHERE notes_fts MATCH ?1")
            .expect("prepare fts match");
        let rows = stmt.query_map([query], |r| r.get::<_, i64>(0)).expect("query fts");
        Ok(rows.collect::<Result<Vec<_>, _>>().expect("collect fts"))
    })
    .expect("with_db")
}

/// 验收 1：全量扫描索引全部夹具，标题优先级 / tags 三形态 / created 归一化 / 隐藏文件跳过。
#[test]
fn index_all_builds_notes_with_title_priority_tags_and_created() {
    let root = temp_kb("all");
    write_fixture_tree(&root);
    let db = Db::open(&root).expect("open db");
    let summary = index_all(&db, &root).expect("index_all");

    // 7 个 md 被索引；.hidden.md 与 .kb/x.md 被跳过（.kb 自身也不进索引）
    assert_eq!(summary.total, 7, "应索引 7 个 md（隐藏文件跳过）");
    assert_eq!(note_count(&db), 7, "notes 表应有 7 行");

    // 1. 中文名：fm title 优先于 H1 与文件名；数组 tags 去引号；created 归一化
    let n = get_note(&db, "中文笔记.md");
    assert_eq!(n.title, "中文标题甲", "frontmatter.title 应优先于 H1 与文件名");
    assert_eq!(n.tags, r#"["标签一","标签二"]"#, "tags 应为 JSON 数组字符串");
    assert_eq!(n.created_at, "2026-01-15T00:00:00Z", "created YYYY-MM-DD 应归一化");

    // 2. 嵌套子目录：H1 回退（fm 无 title）；路径正斜杠；列表 tags
    let n = get_note(&db, "子目录/嵌套笔记.md");
    assert_eq!(n.title, "嵌套大标题", "首个 H1 应回退为标题");
    assert_eq!(n.tags, r#"["深藏"]"#, "多行 - 列表 tags 应解析");
    assert!(n.created_at.ends_with('Z'), "created 缺省应回退 mtime（RFC3339 Z）");

    // 3. 三形态 tags
    assert_eq!(get_note(&db, "标签数组.md").tags, r#"["甲","乙"]"#, "数组形态");
    assert_eq!(get_note(&db, "标签逗号.md").tags, r#"["丙","丁"]"#, "逗号形态");
    let list = get_note(&db, "标签列表.md");
    assert_eq!(list.tags, r#"["戊","己"]"#, "列表形态");
    assert_eq!(list.created_at, "2026-02-03T00:00:00Z", "created 归一化复验");

    // 4. 无 frontmatter：H1 回退、tags 空
    let n = get_note(&db, "无frontmatter.md");
    assert_eq!(n.title, "无元数据标题", "无 frontmatter 时应回退 H1");
    assert_eq!(n.tags, "[]", "无 frontmatter 时 tags 应为空数组");

    // 5. 损坏 frontmatter：不 panic、按无 frontmatter 处理
    let n = get_note(&db, "损坏frontmatter.md");
    assert_eq!(n.title, "破格式大标题", "损坏 frontmatter 的 title 应回退 H1（不取破损字段）");
    assert_eq!(n.tags, "[]", "损坏 frontmatter 的 tags 应为空");
    assert!(
        n.content.starts_with("---\ntitle: 破损标题"),
        "损坏 frontmatter 整文应作为正文存储"
    );

    cleanup(&root);
}

/// 验收 2：note_tags 派生索引 + FTS trigram 中文命中（标题与正文、≥3 字）。
#[test]
fn fts_trigram_hits_and_note_tags_derived() {
    let root = temp_kb("fts");
    write_fixture_tree(&root);
    let db = Db::open(&root).expect("open db");
    index_all(&db, &root).expect("index_all");

    // note_tags：每篇的 frontmatter tags 各一行
    let note = get_note(&db, "中文笔记.md");
    assert_eq!(note_tags_for(&db, note.id), vec!["标签一", "标签二"]);
    let nested = get_note(&db, "子目录/嵌套笔记.md");
    assert_eq!(note_tags_for(&db, nested.id), vec!["深藏"]);
    assert_eq!(note_tags_for(&db, get_note(&db, "无frontmatter.md").id), Vec::<String>::new());

    // FTS trigram：正文关键词（≥3 字）命中对应笔记
    let hits = fts_matches(&db, "\"量子纠缠测量\"");
    assert_eq!(hits, vec![nested.id], "正文中文 trigram 应命中嵌套笔记");
    let hits = fts_matches(&db, "\"深度学习三原则\"");
    assert_eq!(hits, vec![note.id], "正文中文 trigram 应命中中文笔记");
    // 标题也可搜
    assert_eq!(fts_matches(&db, "\"嵌套大标题\""), vec![nested.id], "标题 trigram 应命中");
    // 不存在的关键词不命中
    assert!(fts_matches(&db, "\"不存在的词xyz\"").is_empty(), "不存在的词不应命中");

    cleanup(&root);
}

/// 验收 3：删除文件后重扫 → notes / note_tags 清除、FTS 残留 0。
#[test]
fn rescan_removes_deleted_file_and_fts_entries() {
    let root = temp_kb("delete");
    write_fixture_tree(&root);
    let db = Db::open(&root).expect("open db");
    index_all(&db, &root).expect("index_all");
    let nested = get_note(&db, "子目录/嵌套笔记.md");
    assert_eq!(note_count(&db), 7);

    // 删除嵌套笔记（含其唯一关键词）
    std::fs::remove_file(root.join("子目录/嵌套笔记.md")).expect("remove fixture");
    let summary = index_all(&db, &root).expect("rescan after delete");

    assert_eq!(summary.deleted, 1, "重扫应删除 1 条消失的笔记");
    assert_eq!(summary.total, 6);
    assert_eq!(note_count(&db), 6, "notes 表应少一行");
    // note_tags 一并清除
    assert_eq!(note_tags_for(&db, nested.id), Vec::<String>::new(), "note_tags 应无残留");
    // FTS 由触发器清空——残留 0
    assert!(
        fts_matches(&db, "\"量子纠缠测量\"").is_empty(),
        "删除后 FTS 不应有残留命中"
    );

    cleanup(&root);
}

/// 验收 4：checksum 幂等——重复扫描 updated_at / id 不变；内容变化才更新且 id 稳定。
#[test]
fn rescan_is_checksum_idempotent_and_keeps_id_stable() {
    let root = temp_kb("idem");
    write_fixture_tree(&root);
    let db = Db::open(&root).expect("open db");
    let first = index_all(&db, &root).expect("first scan");
    assert_eq!(first.created, 7);

    let before = get_note(&db, "中文笔记.md");
    let second = index_all(&db, &root).expect("second scan");
    assert_eq!(second.created, 0, "重复扫描不应新建");
    assert_eq!(second.updated, 0, "内容未变不应更新");
    assert_eq!(second.unchanged, 7, "全部应命中 checksum 跳过");
    assert_eq!(second.deleted, 0, "无文件消失");
    let after = get_note(&db, "中文笔记.md");
    assert_eq!(after.id, before.id, "upsert 应保持 id 稳定");
    assert_eq!(after.updated_at, before.updated_at, "checksum 相同 updated_at 不变");
    assert_eq!(after.checksum, before.checksum);

    // 修改内容 → 更新且 id 稳定
    // 注：updated_at 存秒精度 RFC3339——睡眠跨秒边界才能保证 mtime 字符串变化
    std::thread::sleep(std::time::Duration::from_millis(1100));
    let modified = format!("{}\n新增内容关键词：图神经网络\n", before.content);
    write(&root, "中文笔记.md", &modified);
    let third = index_all(&db, &root).expect("third scan");
    assert_eq!(third.updated, 1, "内容变化应更新 1 条");
    assert_eq!(third.created, 0);
    let after_mod = get_note(&db, "中文笔记.md");
    assert_eq!(after_mod.id, before.id, "UPDATE 路径应保持 id 稳定");
    assert_ne!(after_mod.updated_at, before.updated_at, "mtime 变化 updated_at 应更新");
    assert_ne!(after_mod.checksum, before.checksum, "内容变化 checksum 应更新");
    assert_eq!(
        fts_matches(&db, "\"图神经网络\""),
        vec![after_mod.id],
        "更新后新正文应可搜"
    );

    cleanup(&root);
}

/// 验收 5：index_file 单文件——相对/绝对路径均可，文件不存在则删除。
#[test]
fn index_file_handles_single_absolute_and_missing_paths() {
    let root = temp_kb("single");
    write(&root, "单篇.md", "---\ntitle: 单篇标题\ntags: [独]\n---\n# 单篇 H1\n\n单篇正文关键词\n");
    write(&root, "待删.md", "# 待删标题\n\n待删正文关键词\n");
    let db = Db::open(&root).expect("open db");

    // 相对路径
    index_file(&db, &root, Path::new("单篇.md")).expect("index relative");
    let n = get_note(&db, "单篇.md");
    assert_eq!(n.title, "单篇标题");
    assert_eq!(n.tags, r#"["独"]"#);

    // 绝对路径 → strip_prefix 归一化为相对路径
    index_file(&db, &root, &root.join("待删.md")).expect("index absolute");
    assert_eq!(get_note(&db, "待删.md").title, "待删标题");

    // 不存在（相对 + 绝对）→ 删除对应行
    std::fs::remove_file(root.join("待删.md")).expect("remove");
    index_file(&db, &root, Path::new("待删.md")).expect("delete via index_file");
    assert_eq!(note_count(&db), 1, "不存在的文件应被删除");
    index_file(&db, &root, &root.join("单篇.md")).expect("absolute exists");
    index_file(&db, &root, &root.join("不存在.md")).expect("delete via absolute");
    assert_eq!(note_count(&db), 1);

    cleanup(&root);
}

/// 验收 6：损坏 frontmatter 显式回归——无闭合 `---` 不 panic、整文入库、FTS 可搜。
#[test]
fn broken_frontmatter_never_panics() {
    let root = temp_kb("broken");
    write(
        &root,
        "坏.md",
        "---\ntitle: 孤儿标题\ntags: [孤儿]\n\n# 正文大标题\n\n孤儿正文关键词池\n",
    );
    let db = Db::open(&root).expect("open db");
    index_all(&db, &root).expect("index_all with broken frontmatter");

    let n = get_note(&db, "坏.md");
    assert_eq!(n.title, "正文大标题", "无闭合 --- 时 title 应回退首个 H1");
    assert_eq!(n.tags, "[]", "无闭合 --- 时 tags 应为空");
    assert!(
        fts_matches(&db, "\"孤儿正文关键词池\"").contains(&n.id),
        "整文入库后 FTS 应可搜"
    );

    cleanup(&root);
}
