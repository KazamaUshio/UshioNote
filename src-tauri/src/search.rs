//! 全文搜索：FTS5 trigram（中文子串）+ CJK 路由 + LIKE 兜底 + bm25 标题加权排序。
//!
//! 路由规则（固化）：
//! - 空格分词，连续 CJK 块保持单个 token（无空格分隔的整块 CJK 是一个 token，
//!   保证 ≥3 字符时能走 FTS trigram 子串匹配）。
//! - 全部 token ≥3 字符 → FTS 路径：`MATCH '"t1" AND "t2"'`（短语不加 `*`）。
//! - 含任意 1-2 字符 token → 整体 LIKE AND 兜底（trigram 无法索引 <3 字符子串）。
//!
//! 转义（顺序固化）：
//! - FTS：token 内嵌 `"` 双写（`"`→`""`），再整体包 `"..."`；其余特殊字符
//!   （`*`/`%`/`_`/`\` 等）在 FTS5 引号短语内均为字面量，无需处理。
//! - LIKE：先 `\`→`\\`（先双写，避免后续插入的反斜杠被误转义），再 `%`→`\%`、
//!   `_`→`\_`；每个 LIKE 表达式各自 `ESCAPE '\'`。
//!
//! 排序（双评审 I-1 固化）：`CASE WHEN title LIKE '%token%' THEN 0 ELSE 1 END` 主序 +
//! `bm25(notes_fts, 5.0, 1.0) ASC` 次序。**FTS5 的 bm25() 返回 −1×标准分
//! （smaller=better 是官方约定）、IDF 无 +1 平滑、常见词（trigram 子串匹配使 df>N/2）
//! IDF 为负，因此必须 ASC**（v1 曾误诊为"idf 倒置"并采用 DESC，把标题命中排到最后——
//! 本计划已按双评审修正）。标题 CASE 在任何 SQLite 版本上确定成立，作为主排序；
//! LIKE 兜底路径无 bm25 可用，次序用 id ASC 保持确定性。
//!
//! snippet（v1 learnings:195 规则，两条路径统一）：
//! - FTS 路径用 `snippet(notes_fts, 1, '…', '…', '…', 32)`（1 = content 列）；
//!   若结果不含命中关键词（仅标题命中的行无标记）→ 回退自实现窗口。
//! - LIKE 路径直接自实现截取窗口（含命中关键词判定）。
//!
//! 标签筛选为后端参数（前端不暴露 UI）：`tag IN (…) GROUP BY note_id
//! HAVING count(DISTINCT tag)=N`——AND 语义（须同时具备全部标签），IN 打在 tag 列
//! （v1 learnings:198 踩坑固化）。结果上限 200。

use crate::db::{sql, Db};
use anyhow::{Context, Result};
use rusqlite::{params_from_iter, types::Value, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// 搜索结果行（透传前端）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SearchHit {
    pub id: i64,
    /// 笔记标题。
    pub title: String,
    /// 相对路径（正斜杠）。
    pub path: String,
    /// 含命中关键词的上下文片段。
    pub snippet: String,
}

/// 结果数量上限。
const LIMIT: i64 = 200;

/// LIKE 兜底路径自实现窗口的单侧半径（字符数）；与 FTS snippet 的 32 token 同量级。
const SNIPPET_RADIUS: usize = 32;

/// 空格分词；连续 CJK 块不拆分（整块单 token，保证 ≥3 字时能走 FTS trigram）。
fn tokenize(query: &str) -> Vec<String> {
    query.split_whitespace().map(str::to_string).collect()
}

/// FTS5 MATCH 短语转义：内嵌 `"` 双写（`"`→`""`），再整体包 `"..."`。
/// 其余特殊字符（`*`/`%`/`_`/`\` 等）在引号短语内均为字面量，无需处理。
fn fts_phrase(token: &str) -> String {
    format!("\"{}\"", token.replace('"', "\"\""))
}

/// LIKE 模式转义（顺序固化，先 `\` 后 `%`/`_`）：
/// 1. `\` → `\\`（先双写，避免后续插入的反斜杠被误转义）；
/// 2. `%` → `\%`、`_` → `\_`（其反斜杠保持单条，配合每个 LIKE 的 `ESCAPE '\'`）。
fn like_escape(token: &str) -> String {
    let mut out = token.replace('\\', "\\\\");
    out = out.replace('%', "\\%");
    out.replace('_', "\\_")
}

/// LIKE 包含模式：`%escaped%`。
fn like_contains(token: &str) -> String {
    format!("%{}%", like_escape(token))
}

/// 全文搜索入口：路由（全 ≥3 字 FTS / 含短 token 整体 LIKE AND）、转义、排序、
/// snippet、标签筛选规则见模块注释。
/// `tag_filter` 为后端标签筛选（None/空 = 不过滤；非空 = AND 语义，须同时具备全部标签）。
pub fn search(db: &Db, query: &str, tag_filter: Option<&[String]>) -> Result<Vec<SearchHit>> {
    let tokens = tokenize(query);
    if tokens.is_empty() {
        return Ok(Vec::new());
    }
    // 标签去重保序：HAVING count(DISTINCT tag)=N 的 N 必须与去重后一致
    let mut seen = HashSet::new();
    let tags: Vec<String> = tag_filter
        .unwrap_or_default()
        .iter()
        .filter(|t| !t.is_empty() && seen.insert((*t).to_string()))
        .cloned()
        .collect();

    db.with_db(|conn| {
        if tokens.iter().any(|t| t.chars().count() < 3) {
            // 含任意 1-2 字符 token → 整体 LIKE AND 兜底
            search_like(conn, &tokens, &tags)
        } else {
            // 全部 ≥3 字符 → FTS trigram + bm25
            search_fts(conn, &tokens, &tags)
        }
    })
}

/// FTS 路径：`MATCH '"t1" AND "t2"'` + 标题 CASE 主序 + bm25 ASC 次序 + snippet()。
fn search_fts(conn: &Connection, tokens: &[String], tags: &[String]) -> Result<Vec<SearchHit>> {
    let match_expr = tokens
        .iter()
        .map(|t| fts_phrase(t))
        .collect::<Vec<_>>()
        .join(" AND ");

    // 参数布局（顺序即匿名 `?` 占位符顺序，params_from_iter 按序绑定）：
    // ?MATCH、[?tag ×N、?count]、?titlePattern、?LIMIT
    let mut sql = String::from(
        "SELECT n.id, n.title, n.path, n.content, snippet(notes_fts, 1, '…', '…', '…', 32)\n\
         FROM notes_fts JOIN notes n ON notes_fts.rowid = n.id\n\
         WHERE notes_fts MATCH ?",
    );
    if !tags.is_empty() {
        sql.push_str("\n  AND n.id IN (SELECT note_id FROM note_tags WHERE tag IN (");
        sql.push_str(&vec!["?"; tags.len()].join(", "));
        sql.push_str(") GROUP BY note_id HAVING count(DISTINCT tag) = ?)");
    }
    // 排序固化（双评审 I-1）：标题 CASE 主序 + bm25 ASC 次序。
    // FTS5 的 bm25() 返回 −1×标准分（smaller=better 是官方约定）、IDF 无 +1 平滑，
    // 常见词（trigram 子串匹配使 df>N/2）IDF 为负，因此必须 ASC（勿照抄 v1"idf 倒置"误诊）。
    sql.push_str(
        "\nORDER BY CASE WHEN n.title LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END,\n\
         bm25(notes_fts, 5.0, 1.0) ASC\n\
         LIMIT ?",
    );

    let mut params: Vec<Value> = Vec::new();
    params.push(match_expr.into());
    for t in tags {
        params.push(t.clone().into());
    }
    if !tags.is_empty() {
        params.push((tags.len() as i64).into());
    }
    params.push(like_contains(&tokens[0]).into());
    params.push(LIMIT.into());

    let mut stmt = conn
        .prepare(&sql)
        .with_context(|| format!("prepare FTS search: {sql}"))?;
    let rows = stmt.query_map(params_from_iter(params), |r| {
        Ok((
            r.get::<_, i64>(sql::NOTES_ID)?,
            r.get::<_, String>(sql::NOTES_TITLE)?,
            r.get::<_, String>(sql::NOTES_PATH)?,
            r.get::<_, Option<String>>(sql::NOTES_CONTENT)?,
            r.get::<_, Option<String>>(4)?,
        ))
    })?;
    let mut hits = Vec::new();
    for row in rows {
        let (id, title, path, content, snip) = row?;
        let content = content.unwrap_or_default();
        // FTS snippet 含命中关键词（内容命中且有标记）→ 直接采用；否则（仅标题命中的
        // 行无标记）回退自实现窗口（v1 learnings:195 规则）
        let snippet = match snip {
            Some(s) if contains_any_kw(&s, tokens) => s,
            _ => make_snippet(&content, tokens, SNIPPET_RADIUS),
        };
        hits.push(SearchHit { id, title, path, snippet });
    }
    Ok(hits)
}

/// LIKE 兜底路径：每个 token 一组 `(title LIKE ? ESCAPE '\' OR content LIKE ? ESCAPE '\')`
/// 全部 AND（混合查询整体 AND）；标题 CASE 主序 + id 次序（无 bm25 可用）；
/// snippet 自实现截取窗口。
fn search_like(conn: &Connection, tokens: &[String], tags: &[String]) -> Result<Vec<SearchHit>> {
    // 参数布局（顺序即匿名 `?` 占位符顺序）：[?titlePat、?contentPat] ×T、
    // [?tag ×N、?count]、?titlePattern（ORDER BY CASE 复用首个 token 的标题模式）、?LIMIT
    let mut sql = String::from("SELECT n.id, n.title, n.path, n.content FROM notes n\nWHERE ");
    for (i, _t) in tokens.iter().enumerate() {
        if i > 0 {
            sql.push_str("\n  AND ");
        }
        sql.push_str("(n.title LIKE ? ESCAPE '\\' OR n.content LIKE ? ESCAPE '\\')");
    }
    if !tags.is_empty() {
        sql.push_str("\n  AND n.id IN (SELECT note_id FROM note_tags WHERE tag IN (");
        sql.push_str(&vec!["?"; tags.len()].join(", "));
        sql.push_str(") GROUP BY note_id HAVING count(DISTINCT tag) = ?)");
    }
    sql.push_str(
        "\nORDER BY CASE WHEN n.title LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, n.id ASC\nLIMIT ?",
    );

    let mut params: Vec<Value> = Vec::new();
    for t in tokens {
        let pat = like_contains(t);
        params.push(pat.clone().into());
        params.push(pat.into());
    }
    for t in tags {
        params.push(t.clone().into());
    }
    if !tags.is_empty() {
        params.push((tags.len() as i64).into());
    }
    params.push(like_contains(&tokens[0]).into());
    params.push(LIMIT.into());

    let mut stmt = conn
        .prepare(&sql)
        .with_context(|| format!("prepare LIKE search: {sql}"))?;
    let rows = stmt.query_map(params_from_iter(params), |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, Option<String>>(3)?,
        ))
    })?;
    let mut hits = Vec::new();
    for row in rows {
        let (id, title, path, content) = row?;
        let content = content.unwrap_or_default();
        let snippet = make_snippet(&content, tokens, SNIPPET_RADIUS);
        hits.push(SearchHit { id, title, path, snippet });
    }
    Ok(hits)
}

/// 命中判定：snippet 中是否含任一查询 token（ASCII 大小写不敏感，CJK 天然精确）。
fn contains_any_kw(text: &str, tokens: &[String]) -> bool {
    let text_chars: Vec<char> = text.chars().collect();
    tokens.iter().any(|t| {
        let kw: Vec<char> = t.chars().collect();
        find_ci(&text_chars, &kw).is_some()
    })
}

/// 大小写不敏感子串定位（仅 ASCII 折叠；CJK 无大小写），返回字符索引。
fn find_ci(text: &[char], kw: &[char]) -> Option<usize> {
    if kw.is_empty() || kw.len() > text.len() {
        return None;
    }
    text.windows(kw.len()).position(|win| {
        win.iter()
            .zip(kw)
            .all(|(a, b)| a.eq_ignore_ascii_case(b))
    })
}

/// 自实现截取窗口：定位首个命中 token，向前后各取 `radius` 字符，窗口外缘补 `…`；
/// 无命中（仅标题命中的行）时取文本头部窗口（v1 learnings:195 规则，两条路径统一）。
fn make_snippet(text: &str, tokens: &[String], radius: usize) -> String {
    let chars: Vec<char> = text.chars().collect();
    let hit: Option<(usize, usize)> = tokens.iter().find_map(|t| {
        let kw: Vec<char> = t.chars().collect();
        find_ci(&chars, &kw).map(|i| (i, kw.len()))
    });
    let Some((start, kw_len)) = hit else {
        // 无命中：取头部 2×radius 字符
        let take = chars.len().min(radius * 2);
        let head: String = chars[..take].iter().collect();
        return if chars.len() > take {
            format!("{head}…")
        } else {
            head
        };
    };
    let win_start = start.saturating_sub(radius);
    let win_end = (start + kw_len + radius).min(chars.len());
    let mut out = String::new();
    if win_start > 0 {
        out.push('…');
    }
    out.extend(chars[win_start..win_end].iter());
    if win_end < chars.len() {
        out.push('…');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    /// 测试夹具库：临时知识库 + 已打开 Db（直接 SQL 插笔记，触发器自动同步 FTS）。
    struct Fixture {
        _root: PathBuf,
        db: Db,
    }

    impl Fixture {
        fn new() -> Self {
            let root =
                std::env::temp_dir().join(format!("pkbv2-search-{}", uuid::Uuid::new_v4()));
            let db = Db::open(&root).expect("open fixture db");
            Fixture { _root: root, db }
        }

        /// 插入一条笔记（含标签），返回 id。
        fn add(&self, path: &str, title: &str, content: &str, tags: &[&str]) -> i64 {
            self.db
                .with_db(|conn| {
                    conn.execute(
                        "INSERT INTO notes (path, title, content, tags, created_at, updated_at, checksum)
                         VALUES (?1, ?2, ?3, ?4, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 'fix')",
                        rusqlite::params![
                            path,
                            title,
                            content,
                            serde_json::to_string(tags).expect("tags json")
                        ],
                    )?;
                    let id = conn.last_insert_rowid();
                    for tag in tags {
                        conn.execute(
                            "INSERT INTO note_tags (note_id, tag) VALUES (?1, ?2)",
                            rusqlite::params![id, tag],
                        )?;
                    }
                    Ok(id)
                })
                .expect("insert fixture note")
        }

        fn search(&self, query: &str) -> Vec<SearchHit> {
            search(&self.db, query, None).expect("search should not error")
        }

        fn search_tagged(&self, query: &str, tags: &[&str]) -> Vec<SearchHit> {
            let tag_vec: Vec<String> = tags.iter().map(|s| s.to_string()).collect();
            search(&self.db, query, Some(&tag_vec)).expect("search should not error")
        }
    }

    // ---------- 单元测试：分词 / 转义 / snippet 窗口 ----------

    #[test]
    fn tokenize_splits_whitespace_keeps_cjk_runs() {
        assert_eq!(tokenize("深度学习 入门"), vec!["深度学习", "入门"]);
        assert_eq!(tokenize("  深度学习 Rust "), vec!["深度学习", "Rust"]);
        assert_eq!(tokenize("深度"), vec!["深度"], "2 字 CJK 单 token");
        assert_eq!(tokenize(""), Vec::<String>::new());
        assert_eq!(tokenize("   "), Vec::<String>::new());
    }

    #[test]
    fn like_escape_escapes_backslash_first_then_percent_underscore() {
        // 顺序固化：`\`→`\\` 先，再 `%`→`\%`、`_`→`\_`
        assert_eq!(like_escape(r#"C:\temp"#), r#"C:\\temp"#);
        assert_eq!(like_escape("50%"), r#"50\%"#);
        assert_eq!(like_escape("a_b"), r#"a\_b"#);
        assert_eq!(like_escape(r#"\%_"#), r#"\\\%\_"#);
        assert_eq!(like_escape(r#"100%\x"#), r#"100\%\\x"#);
        assert_eq!(like_escape("普通词"), "普通词");
    }

    #[test]
    fn fts_phrase_doubles_embedded_quotes() {
        assert_eq!(fts_phrase("深度学习"), r#""深度学习""#);
        assert_eq!(fts_phrase(r#"a"b"#), r#""a""b""#);
    }

    #[test]
    fn contains_any_kw_is_ascii_case_insensitive() {
        assert!(contains_any_kw("Hello World", &["world".to_string()]));
        assert!(!contains_any_kw("Hello World", &["xyz".to_string()]));
        assert!(contains_any_kw("深度学习入门", &["学习".to_string()]));
    }

    #[test]
    fn make_snippet_windows_around_keyword_and_pads() {
        let long = format!("{}{}{}", "甲".repeat(40), "目标词", "乙".repeat(60));
        let s = make_snippet(&long, &["目标词".to_string()], 32);
        assert!(s.starts_with('…') && s.ends_with('…'), "窗口外缘应补 …: {s}");
        assert!(s.contains("目标词"));
        assert_eq!(s.chars().count(), 1 + 32 + 3 + 32 + 1, "… + 前窗 + 词 + 后窗 + …");

        // 无命中 → 取头部 2×radius 字符
        let s2 = make_snippet(&long, &["不存在".to_string()], 32);
        assert_eq!(s2.chars().count(), 65);
        assert!(s2.ends_with('…'));
        // 短文本无命中 → 原文直出（无省略号）
        assert_eq!(make_snippet("短文本", &["不存在".to_string()], 32), "短文本");
    }

    // ---------- 集成测试：路由 / 命中 / 排序 / 转义 / 标签 / 上限 ----------

    #[test]
    fn chinese_long_word_hits_via_fts() {
        let f = Fixture::new();
        f.add("a.md", "深度学习入门", "这里介绍了深度学习的基本原理和深度学习的应用场景", &[]);
        f.add("b.md", "无关笔记", "这是一篇完全无关的内容", &[]);
        let hits = f.search("深度学习");
        assert_eq!(hits.len(), 1, "中文长词应只命中 a.md: {hits:?}");
        assert_eq!(hits[0].path, "a.md");
        assert!(
            hits[0].snippet.contains("深度学习"),
            "FTS 路径 snippet 应含关键词: {}",
            hits[0].snippet
        );
    }

    #[test]
    fn two_char_token_falls_back_to_like() {
        let f = Fixture::new();
        f.add("a.md", "入门教程", "深度学习的基本原理", &[]);
        f.add("b.md", "无关", "完全无关的正文内容", &[]);
        // 2 字词 → LIKE 兜底
        let hits = f.search("深度");
        assert_eq!(hits.len(), 1, "2 字词 LIKE 兜底应命中 a.md: {hits:?}");
        assert_eq!(hits[0].path, "a.md");
        assert!(hits[0].snippet.contains("深度"), "LIKE 路径 snippet 应含关键词");
        // 1 字词同样走 LIKE
        let hits1 = f.search("学");
        assert_eq!(hits1.len(), 1);
        assert_eq!(hits1[0].path, "a.md");
    }

    #[test]
    fn mixed_query_requires_all_tokens_like_and() {
        let f = Fixture::new();
        f.add("n1.md", "无题一", "深度学习入门指南", &[]);
        f.add("n2.md", "无题二", "深度学习", &[]);
        // "入门" 2 字 → 整体 LIKE AND：n1 双词齐备命中，n2 缺 "入门" 不命中
        let hits = f.search("深度学习 入门");
        assert_eq!(hits.len(), 1, "混合查询整体 LIKE AND: {hits:?}");
        assert_eq!(hits[0].path, "n1.md");
        assert!(hits[0].snippet.contains("深度学习"));
    }

    #[test]
    fn tag_filter_requires_all_tags_backend() {
        let f = Fixture::new();
        f.add("n1.md", "深度学习笔记", "深度学习相关内容", &["工作", "AI"]);
        f.add("n2.md", "深度学习杂记", "深度学习相关内容", &["工作"]);
        // AND 语义：须同时具备全部标签
        let hits = f.search_tagged("深度学习", &["工作", "AI"]);
        assert_eq!(hits.len(), 1, "多标签 AND 应只命中 n1: {hits:?}");
        assert_eq!(hits[0].path, "n1.md");
        // 无此标签 → 空
        assert!(f.search_tagged("深度学习", &["不存在"]).is_empty());
        // 空标签列表 = 不过滤
        assert_eq!(f.search_tagged("深度学习", &[]).len(), 2);
    }

    #[test]
    fn special_chars_escaped_no_error_like_path() {
        let f = Fixture::new();
        f.add("q.md", "引号笔记", r#"这是"引号"内容"#, &[]);
        f.add("s.md", "星号笔记", "星号*测试", &[]);
        f.add("p.md", "百分号笔记", "性能提升50%完成目标", &[]);
        f.add("u.md", "下划线笔记", "下划线_分隔", &[]);
        f.add("b.md", "反斜杠笔记", r#"路径C:\data"#, &[]);
        f.add("plain.md", "普通笔记", "没有特殊符号的正文", &[]);

        assert!(f.search("\"").iter().any(|h| h.path == "q.md"), "查询 \" 不报错且命中");
        assert!(f.search("*").iter().any(|h| h.path == "s.md"), "查询 * 不报错且命中");
        assert!(f.search("%").iter().any(|h| h.path == "p.md"), "查询 % 不报错且命中");
        // _ 转义：只命中含字面下划线的笔记（未转义会匹配一切）
        let us = f.search("_");
        assert!(us.iter().any(|h| h.path == "u.md"));
        assert!(!us.iter().any(|h| h.path == "plain.md"), "\\_ 应只匹配字面下划线: {us:?}");
        assert!(f.search("\\").iter().any(|h| h.path == "b.md"), "查询 \\ 不报错且命中");
        // 混合（短 token 兜底路径）：% 与 完 同时命中 p.md
        assert!(f.search("50% 完").iter().any(|h| h.path == "p.md"));
    }

    #[test]
    fn special_chars_escaped_no_error_fts_path() {
        let f = Fixture::new();
        f.add("p.md", "性能笔记", "性能提升50%完成目标", &[]);
        f.add("q.md", "引用笔记", r#"标记a"b"c在文中"#, &[]);
        // ≥3 字符含特殊字符 → FTS 短语（引号内其余字符为字面量）
        let hits = f.search("50%完成");
        assert_eq!(hits.len(), 1, "FTS 路径 % 字面命中: {hits:?}");
        assert_eq!(hits[0].path, "p.md");
        // 内嵌双引号双写后短语命中
        let hits2 = f.search(r#"a"b"c"#);
        assert_eq!(hits2.len(), 1, "FTS 路径内嵌 \" 双写命中: {hits2:?}");
        assert_eq!(hits2[0].path, "q.md");
    }

    #[test]
    fn title_hit_ranks_first_regression() {
        // 双评审 I-1 回归：标题命中必须排最前（CASE 主序，与 bm25 方向无关）
        let f = Fixture::new();
        f.add("t.md", "深度学习", "无关键词正文内容", &[]);
        f.add("c1.md", "杂记一", "深度学习深度学习深度学习相关内容", &[]);
        f.add("c2.md", "杂记二", "深度学习相关内容", &[]);
        for i in 0..4 {
            f.add(&format!("fill{i}.md"), &format!("填充{i}"), "与查询完全无关的正文", &[]);
        }
        let hits = f.search("深度学习");
        assert_eq!(hits[0].title, "深度学习", "标题命中必须排最前: {hits:?}");
        assert!(hits.len() >= 3);
        assert!(hits.iter().any(|h| h.path == "c1.md") && hits.iter().any(|h| h.path == "c2.md"));
    }

    #[test]
    fn direction_regression_more_occurrences_first_rare_df() {
        // 方向回归（ASC 正确性）：同一 token 出现 2 次的文档排在 1 次之前。
        // 夹具须使 token 稀有（df ≤ N/2）：N=10、df=2 → 负 IDF 域内组内倒序为预期
        //（组内倒序不做断言，标题 CASE 仍主导）；"出现 2 次更靠前"是 ASC 的直接证据。
        let f = Fixture::new();
        let x = f.add("x.md", "笔记甲", "量子纠缠是量子纠缠的核心概念", &[]);
        let y = f.add("y.md", "笔记乙", "量子纠缠的核心概念", &[]);
        for i in 0..8 {
            f.add(&format!("fill{i}.md"), &format!("填充{i}"), "这是一个与主题无关的填充笔记内容", &[]);
        }
        let hits = f.search("量子纠缠");
        assert_eq!(hits.len(), 2, "应只命中 x/y 两篇（df=2 ≤ N/2）: {hits:?}");
        assert_eq!(hits[0].id, x, "出现 2 次的文档必须排在 1 次之前（ASC）: {hits:?}");
        assert_eq!(hits[1].id, y);
        assert!(hits[0].snippet.contains("量子纠缠"));
    }

    #[test]
    fn common_keyword_df_gt_half_title_case_still_dominates() {
        // df>N/2 夹具：噪声文档使关键词常见（IDF 为负），标题 CASE 仍主导
        let f = Fixture::new();
        f.add("t.md", "量子计算导论", "本笔记聚焦量子技术概览", &[]);
        for i in 0..12 {
            f.add(
                &format!("c{i}.md"),
                &format!("内容篇{i}"),
                "量子计算的发展与应用场景",
                &[],
            );
        }
        for i in 0..2 {
            f.add(&format!("fill{i}.md"), &format!("无关填充{i}"), "无关填充内容", &[]);
        }
        let hits = f.search("量子计算");
        assert_eq!(hits.len(), 13, "df=13 > N/2=7.5，全部命中应返回: {hits:?}");
        assert_eq!(hits[0].title, "量子计算导论", "标题 CASE 仍主导（负 IDF 下也不被反超）");
    }

    #[test]
    fn snippet_contains_keyword_like_path() {
        let f = Fixture::new();
        f.add("a.md", "入门教程", "深度学习的基本原理与应用场景介绍", &[]);
        let hits = f.search("深度");
        assert_eq!(hits.len(), 1);
        assert!(
            hits[0].snippet.contains("深度"),
            "LIKE 路径自实现窗口应含关键词: {}",
            hits[0].snippet
        );
    }

    #[test]
    fn empty_or_whitespace_query_returns_empty() {
        let f = Fixture::new();
        f.add("a.md", "深度学习入门", "深度学习内容", &[]);
        assert!(f.search("").is_empty());
        assert!(f.search("   ").is_empty());
    }

    #[test]
    fn limit_caps_results_at_200() {
        let f = Fixture::new();
        for i in 0..210 {
            f.add(
                &format!("n{i}.md"),
                &format!("笔记{i}"),
                "限流关键词填充内容",
                &[],
            );
        }
        let hits = f.search("限流关键词");
        assert_eq!(hits.len(), 200, "结果应被 LIMIT 200 截断");
    }
}
