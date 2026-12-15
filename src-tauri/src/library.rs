//! 书库（Library）数据 —— 中性灰书库页数据源（设计 D）。
//!
//! 契约（前端 `LibraryNote` 镜像）：
//! - `path` / `name`（文件名去 `.md`）/ `title`（frontmatter title，缺省回退 name）
//! - `updated` / `created`（RFC3339 字符串，直通 notes 表）
//! - `tags`（notes.tags JSON 数组解析；损坏回退空）
//! - `excerpt`（正文纯文本摘要：去 frontmatter 与 markdown 标记，前 ~90 字）
//! - `words`（正文字符数：非空白字符）
//! - `headings`（正文 h2/h3 标题文本，详情面板「目录」用）
//!
//! 排序：`updated_at` 降序（同时间按 path 升序，确定性）。
use crate::db::Db;
use crate::indexer::parse_frontmatter;
use crate::tree::note_name;
use anyhow::Result;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LibraryNote {
    pub path: String,
    pub name: String,
    pub title: String,
    pub updated: String,
    pub created: String,
    pub tags: Vec<String>,
    pub excerpt: String,
    pub words: usize,
    pub headings: Vec<String>,
}

/// notes 表查询行：(path, title, content, tags, created_at, updated_at)。
type NoteRow = (
    String,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
);

/// notes 表 → 书库卡片/详情数据。
pub fn list_library(db: &Db) -> Result<Vec<LibraryNote>> {
    let rows: Vec<NoteRow> = db.with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT path, title, content, tags, created_at, updated_at FROM notes \
             ORDER BY updated_at DESC, path ASC",
        )?;
        let out = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, Option<String>>(4)?,
                    r.get::<_, Option<String>>(5)?,
                ))
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(out)
    })?;

    Ok(rows
        .into_iter()
        .map(|(path, title, content, tags, created, updated)| {
            let name = note_name(&path);
            let title = title
                .filter(|t| !t.trim().is_empty())
                .unwrap_or_else(|| name.clone());
            let content = content.unwrap_or_default();
            let body = parse_frontmatter(&content).1;
            LibraryNote {
                name,
                title,
                updated: updated.unwrap_or_default(),
                created: created.unwrap_or_default(),
                tags: parse_tags_column(tags.as_deref()),
                excerpt: make_excerpt(body),
                words: count_words(body),
                headings: extract_headings(body),
                path,
            }
        })
        .collect())
}

/// notes.tags 列为 JSON 数组字符串（indexer 写入）；损坏或非 JSON 时回退按逗号切分。
fn parse_tags_column(raw: Option<&str>) -> Vec<String> {
    let Some(s) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return Vec::new();
    };
    if let Ok(list) = serde_json::from_str::<Vec<String>>(s) {
        return list
            .into_iter()
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .collect();
    }
    s.trim_matches(['[', ']'])
        .split(',')
        .map(|t| t.trim().trim_matches('"').trim_matches('\'').to_string())
        .filter(|t| !t.is_empty())
        .collect()
}

/// 正文字符数：非空白字符数（中文友好的「字数」）。
fn count_words(body: &str) -> usize {
    body.chars().filter(|c| !c.is_whitespace()).count()
}

/// 解析 markdown 行内链接 `[text](url)`（chars[start] == '['）；返回 (链接文字, 结束下标)。
/// 括号支持嵌套（如 URL 内括号）；不完整/非链接返回 None。
fn parse_inline_link(chars: &[char], start: usize) -> Option<(String, usize)> {
    let mut j = start + 1;
    while j < chars.len() && chars[j] != ']' {
        j += 1;
    }
    if j >= chars.len() || j + 1 >= chars.len() || chars[j + 1] != '(' {
        return None;
    }
    let text: String = chars[start + 1..j].iter().collect();
    let mut k = j + 2;
    let mut depth = 1usize;
    while k < chars.len() {
        match chars[k] {
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth == 0 {
                    return Some((text, k + 1));
                }
            }
            _ => {}
        }
        k += 1;
    }
    None
}

/// 剥行内 markdown：图片 `![alt](url)` 整段去掉（避免摘要出现 `![images/x.jpg]`），
/// 链接 `[text](url)` 保留文字，其余去掉强调/删除线/行内代码标记。
fn strip_inline_markdown(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::new();
    let mut i = 0usize;
    while i < chars.len() {
        if chars[i] == '!' && i + 1 < chars.len() && chars[i + 1] == '[' {
            if let Some((_, next)) = parse_inline_link(&chars, i + 1) {
                i = next;
                continue;
            }
        }
        if chars[i] == '[' {
            if let Some((text, next)) = parse_inline_link(&chars, i) {
                out.push_str(&text);
                i = next;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out.replace("**", "")
        .replace("__", "")
        .replace("~~", "")
        .replace('`', "")
        .trim()
        .to_string()
}

/// 摘要：取正文第一段可读文本，剥常见 markdown 标记（含图片/链接），截断 max_chars（默认 90）。
fn make_excerpt(body: &str) -> String {
    const MAX: usize = 90;
    let mut in_code = false;
    let mut parts: Vec<String> = Vec::new();
    for line in body.lines() {
        let t = line.trim();
        if t.starts_with("```") || t.starts_with("~~~") {
            in_code = !in_code;
            continue;
        }
        if in_code || t.is_empty() {
            continue;
        }
        // 跳过标题、表格分隔、纯分隔线
        if t.starts_with('#') || t.starts_with('|') || t.starts_with("---") {
            continue;
        }
        // 剥引用 / 列表 / 任务列表前缀
        let mut s = t;
        loop {
            let before = s;
            s = s.trim_start_matches('>').trim_start();
            if let Some(rest) = s.strip_prefix("- [ ]") {
                s = rest.trim_start();
            } else if let Some(rest) = s.strip_prefix("- [x]") {
                s = rest.trim_start();
            } else if let Some(rest) = s.strip_prefix("- ") {
                s = rest.trim_start();
            } else if let Some(rest) = s.strip_prefix("* ") {
                s = rest.trim_start();
            } else if s.starts_with(|c: char| c.is_ascii_digit()) {
                // 有序列表 "1. xxx" / "1) xxx"
                let digits = s.len() - s.trim_start_matches(|c: char| c.is_ascii_digit()).len();
                let rest = &s[digits..];
                if let Some(r) = rest.strip_prefix(". ").or_else(|| rest.strip_prefix(") ")) {
                    s = r.trim_start();
                }
            }
            if s == before {
                break;
            }
        }
        let cleaned = strip_inline_markdown(s);
        if !cleaned.is_empty() {
            parts.push(cleaned);
        }
        if parts.join(" ").chars().count() >= MAX {
            break;
        }
    }
    let joined = parts.join(" ");
    let chars: Vec<char> = joined.chars().collect();
    if chars.len() > MAX {
        let mut s: String = chars[..MAX].iter().collect();
        s.push('…');
        s
    } else {
        joined
    }
}

/// 提取 h2/h3 标题文本（跳过代码块内）。
fn extract_headings(body: &str) -> Vec<String> {
    let mut in_code = false;
    let mut out = Vec::new();
    for line in body.lines() {
        let t = line.trim();
        if t.starts_with("```") || t.starts_with("~~~") {
            in_code = !in_code;
            continue;
        }
        if in_code {
            continue;
        }
        for prefix in ["## ", "### "] {
            if let Some(rest) = t.strip_prefix(prefix) {
                let text = rest.trim().trim_end_matches('#').trim();
                if !text.is_empty() {
                    out.push(text.to_string());
                }
                break;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use uuid::Uuid;

    fn temp_root(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("pkbv2-library-{tag}-{}", Uuid::new_v4()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).expect("create root");
        root
    }

    fn insert_note(
        db: &Db,
        path: &str,
        title: &str,
        content: &str,
        tags_json: &str,
        updated_at: &str,
    ) {
        db.with_db(|conn| {
            conn.execute(
                "INSERT INTO notes (path, title, content, tags, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
                rusqlite::params![path, title, content, tags_json, updated_at],
            )
            .map_err(anyhow::Error::from)
        })
        .expect("insert note");
    }

    #[test]
    fn list_library_sorted_and_fields() {
        let root = temp_root("list");
        let db = Db::open(&root).expect("open db");
        insert_note(
            &db,
            "方法论/知识管理.md",
            "知识管理方法论",
            "---\ntitle: 知识管理方法论\ntags: [方法论, 卡片]\n---\n\n## 为什么要做知识管理\n\n信息不是知识，能被调用的才是知识。\n\n### 三个常见误区\n\n- 只收藏不回顾\n\n## 每周复盘流程\n\n| 步骤 | 动作 |\n",
            "[\"方法论\",\"卡片\"]",
            "2026-08-26T21:07:00Z",
        );
        insert_note(
            &db,
            "README.md",
            "",
            "# README\n\n这是你的本地知识库。",
            "[]",
            "2026-08-12T09:15:00Z",
        );
        let list = list_library(&db).expect("list_library");
        assert_eq!(list.len(), 2);
        // updated_at 降序
        assert_eq!(list[0].path, "方法论/知识管理.md");
        assert_eq!(list[0].name, "知识管理");
        assert_eq!(list[0].title, "知识管理方法论");
        assert_eq!(list[0].tags, vec!["方法论", "卡片"]);
        assert_eq!(list[0].updated, "2026-08-26T21:07:00Z");
        assert!(list[0].excerpt.contains("信息不是知识"));
        assert!(!list[0].excerpt.contains('#'));
        assert!(list[0].words > 0);
        assert_eq!(
            list[0].headings,
            vec!["为什么要做知识管理", "三个常见误区", "每周复盘流程"]
        );
        // title 为空 → 回退 name
        assert_eq!(list[1].name, "README");
        assert_eq!(list[1].title, "README");
        assert_eq!(list[1].tags, Vec::<String>::new());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn parse_tags_column_handles_json_and_fallback() {
        assert_eq!(
            parse_tags_column(Some("[\"a\",\"b\"]")),
            vec!["a".to_string(), "b".to_string()]
        );
        assert_eq!(
            parse_tags_column(Some("[a, 'b']")),
            vec!["a".to_string(), "b".to_string()]
        );
        assert!(parse_tags_column(Some("")).is_empty());
        assert!(parse_tags_column(None).is_empty());
    }

    #[test]
    fn make_excerpt_strips_markdown_and_truncates() {
        let body = "## 标题\n\n> 引用一句\n\n- [ ] 待办\n\n正文第一段，包含**加粗**与`代码`。";
        let ex = make_excerpt(body);
        assert!(ex.contains("引用一句"));
        assert!(ex.contains("待办"));
        assert!(ex.contains("加粗"));
        assert!(!ex.contains("**"));
        assert!(!ex.contains('`'));
        let long = "字".repeat(200);
        let ex2 = make_excerpt(&long);
        assert_eq!(ex2.chars().count(), 91, "90 字 + 省略号");
        assert!(ex2.ends_with('…'));
    }

    #[test]
    fn make_excerpt_skips_images_and_keeps_link_text() {
        let body = "![AI 配图](../images/v04.jpg)\n\n来源：[The Verge](https://example.com/a_(b)) · 日期：08-21\n\n正文内容包含 [轻链接](https://x) 与 ~~删除~~。";
        let ex = make_excerpt(body);
        assert!(!ex.contains("!["), "excerpt 不应含图片 markdown: {ex}");
        assert!(!ex.contains("images/"), "excerpt 不应含图片路径: {ex}");
        assert!(!ex.contains("https://"), "excerpt 不应含 URL: {ex}");
        assert!(ex.contains("The Verge"));
        assert!(ex.contains("日期：08-21"));
        assert!(ex.contains("轻链接"));
        assert!(ex.contains("删除"));
        assert!(ex.contains("正文内容"));
    }
}
