//! 窄栏文件树 + 最近笔记数据（personal-kb-v2 收尾修复）
//!
//! 契约（与前端 CommandPalette 既有 list_tree 用法对齐）：
//! - `TreeNode`：`{ name, path, kind: "folder" | "note", title?, children }`，递归树。
//!   文件树数据源 = notes 表（path 列已含目录信息），文件夹由路径前缀推导。
//!   `name` 恒为文件名（去 `.md`，问题 2 统一显示）；`title` = frontmatter title
//!   （供前端 knownTitles `[[轻链接]]` 匹配，无 title 时缺省）。
//! - `RecentNote`：`{ path, name, title, updated }`，按 `updated_at` 降序（RFC3339
//!   秒精度 Z，词法序 = 时间序），上限可配（前端默认 20）。`name` 恒为文件名，
//!   `title` = frontmatter title（无则回退文件名）。
//!
//! 排序规则：同层文件夹在前、笔记在后，各自按 name 升序（确定性、稳定）。

use crate::db::Db;
use anyhow::Result;
use serde::{Deserialize, Serialize};

/// 窄栏文件树节点（kind 契约 = CommandPalette 的 folder/note 归一化输入）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TreeNode {
    /// 显示名：恒为文件名去 `.md`（问题 2：树/最近统一显示文件名）
    pub name: String,
    pub path: String,
    pub kind: String,
    /// frontmatter title（knownTitles `[[轻链接]]` 匹配用；无 title 时缺省）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub children: Option<Vec<TreeNode>>,
}

/// 最近笔记行（updated = notes.updated_at，RFC3339）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RecentNote {
    pub path: String,
    /// 显示名：恒为文件名去 `.md`（与树一致）
    pub name: String,
    /// frontmatter title（无则回退文件名；当前前端不显示，保留字段）
    pub title: String,
    pub updated: String,
}

/// 建树中间节点（children 可变，最后转 TreeNode）。
#[derive(Debug)]
struct RawNode {
    name: String,
    path: String,
    kind: String,
    title: Option<String>,
    children: Vec<RawNode>,
}

impl RawNode {
    fn into_tree(self) -> TreeNode {
        TreeNode {
            name: self.name,
            path: self.path,
            kind: self.kind,
            title: self.title,
            children: Some(self.children.into_iter().map(RawNode::into_tree).collect()),
        }
    }
}

/// 笔记展示名：恒为文件名去 `.md` 扩展名（问题 2 统一显示；frontmatter title
/// 走 TreeNode.title / RecentNote.title 字段，供 `[[轻链接]]` 匹配）。
pub(crate) fn note_name(path: &str) -> String {
    let stem = path.rsplit('/').next().unwrap_or(path);
    stem.strip_suffix(".md")
        .map(str::to_string)
        .unwrap_or_else(|| stem.to_string())
}

/// 把 (path, title) 行列表插入树（segments 逐段递归，最后一段是笔记）。
fn insert_path(node: &mut RawNode, segs: &[&str], path: &str, title: Option<String>) {
    let Some((first, rest)) = segs.split_first() else {
        return;
    };
    if rest.is_empty() {
        // 叶子 = 笔记
        node.children.push(RawNode {
            name: note_name(path),
            path: path.to_string(),
            kind: "note".to_string(),
            title,
            children: Vec::new(),
        });
        return;
    }
    // 中间段 = 文件夹（复用已存在的同名子节点；先定位索引再借可变引用，避免
    // iter_mut 借用与 push 在同一闭包内冲突——E0500）
    let folder_idx = node
        .children
        .iter()
        .position(|c| c.kind == "folder" && c.name == *first)
        .unwrap_or_else(|| {
            node.children.push(RawNode {
                name: first.to_string(),
                path: first.to_string(),
                kind: "folder".to_string(),
                title: None,
                children: Vec::new(),
            });
            node.children.len() - 1
        });
    let folder = &mut node.children[folder_idx];
    insert_path(folder, rest, path, title);
}

/// 递归排序：同层文件夹在前、笔记在后，各自按 name 升序。
fn sort_node(node: &mut RawNode) {
    for child in &mut node.children {
        sort_node(child);
    }
    node.children.sort_by(|a, b| {
        // folder(0) 排 note(1) 前；kind 相同按 name 升序（确定性）
        let ak = usize::from(a.kind != "folder");
        let bk = usize::from(b.kind != "folder");
        ak.cmp(&bk).then_with(|| a.name.cmp(&b.name))
    });
}

/// 由 (path, title) 行列表构建递归文件树（纯函数，测试直打）。
pub fn build_tree(rows: &[(String, Option<String>)]) -> Vec<TreeNode> {
    let mut root = RawNode {
        name: String::new(),
        path: String::new(),
        kind: "root".to_string(),
        title: None,
        children: Vec::new(),
    };
    for (path, title) in rows {
        let segs: Vec<&str> = path.split('/').collect();
        insert_path(&mut root, &segs, path, title.clone());
    }
    sort_node(&mut root);
    root.children.into_iter().map(RawNode::into_tree).collect()
}

/// 文件树 command 数据源：notes 表（path 含目录）→ 递归树。
pub fn list_tree(db: &Db) -> Result<Vec<TreeNode>> {
    let rows: Vec<(String, Option<String>)> = db.with_db(|conn| {
        let mut stmt = conn.prepare("SELECT path, title FROM notes ORDER BY path")?;
        let out = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(out)
    })?;
    Ok(build_tree(&rows))
}

/// 最近笔记：updated_at 降序（RFC3339 词法序 = 时间序），上限可配。
pub fn list_recent_notes(db: &Db, limit: usize) -> Result<Vec<RecentNote>> {
    let rows: Vec<(String, Option<String>, String)> = db.with_db(|conn| {
        let mut stmt =
            conn.prepare("SELECT path, title, updated_at FROM notes ORDER BY updated_at DESC, path LIMIT ?1")?;
        let out = stmt
            .query_map(rusqlite::params![limit as i64], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(out)
    })?;
    Ok(rows
        .into_iter()
        .map(|(path, title, updated)| RecentNote {
            name: note_name(&path),
            // DB title 可能为 NULL 或空串（测试直插）→ 统一回退文件名
            title: title
                .filter(|t| !t.is_empty())
                .unwrap_or_else(|| note_name(&path)),
            path,
            updated,
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use uuid::Uuid;

    fn temp_root(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("pkbv2-tree-{tag}-{}", Uuid::new_v4()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).expect("create root");
        root
    }

    /// 直接 SQL 插笔记（触发器自动同步 FTS；search 测试同款夹具，确定性且快）。
    fn insert_note(db: &Db, path: &str, title: &str, updated_at: &str) {
        db.with_db(|conn| {
            conn.execute(
                "INSERT INTO notes (path, title, content, created_at, updated_at)
                 VALUES (?1, ?2, '', ?3, ?3)",
                rusqlite::params![path, title, updated_at],
            )
            .map_err(anyhow::Error::from)
        })
        .expect("insert note");
    }

    fn note_names(nodes: &[TreeNode]) -> Vec<String> {
        nodes.iter().map(|n| n.name.clone()).collect()
    }

    // ---------- build_tree：纯函数（path, title）→ 递归树 ----------

    #[test]
    fn build_tree_empty_rows_returns_empty() {
        assert!(build_tree(&[]).is_empty());
    }

    #[test]
    fn build_tree_nests_folders_and_notes_recursively() {
        let rows = vec![
            ("学习/方法论/卡片笔记.md".to_string(), Some("卡片笔记".to_string())),
            ("学习/方法论/渐进式总结.md".to_string(), Some("渐进式总结".to_string())),
            ("学习/语言/英语.md".to_string(), Some("英语".to_string())),
            ("工作/周报.md".to_string(), Some("周报".to_string())),
            ("根笔记.md".to_string(), Some("根笔记".to_string())),
        ];
        let tree = build_tree(&rows);
        // 根层：文件夹在前（学习/工作），笔记在后（根笔记）
        assert_eq!(note_names(&tree), ["学习", "工作", "根笔记"]);
        assert_eq!(tree[0].kind, "folder");
        assert_eq!(tree[0].path, "学习");
        assert_eq!(tree[0].title, None, "文件夹无 title");
        let kids = tree[0].children.as_ref().expect("学习有子节点");
        assert_eq!(note_names(kids), ["方法论", "语言"]);
        let mf = kids[0].children.as_ref().expect("方法论有子节点");
        assert_eq!(note_names(mf), ["卡片笔记", "渐进式总结"]);
        assert_eq!(mf[0].kind, "note");
        assert_eq!(mf[0].path, "学习/方法论/卡片笔记.md");
        assert_eq!(mf[0].name, "卡片笔记");
        assert_eq!(mf[0].title.as_deref(), Some("卡片笔记"), "title 携带 frontmatter title");
        // 叶子文件夹的 children 存在但为空（前端按 Array.isArray 防御）
        assert_eq!(kids[1].children.as_ref().map(Vec::len), Some(1));
    }

    #[test]
    fn build_tree_sorts_folders_before_notes_at_same_level() {
        let rows = vec![
            ("b笔记.md".to_string(), Some("b笔记".to_string())),
            ("a文件夹/内.md".to_string(), Some("内".to_string())),
            ("a笔记.md".to_string(), Some("a笔记".to_string())),
            ("z文件夹/内.md".to_string(), Some("内".to_string())),
        ];
        let tree = build_tree(&rows);
        assert_eq!(note_names(&tree), ["a文件夹", "z文件夹", "a笔记", "b笔记"]);
    }

    #[test]
    fn build_tree_name_is_filename_not_title() {
        // 问题 2：name 恒为文件名（去 .md），title 与 name 解耦（frontmatter title）
        let tree = build_tree(&[(
            "子/标题笔记.md".to_string(),
            Some("frontmatter 标题".to_string()),
        )]);
        let note = &tree[0].children.as_ref().expect("子有子节点")[0];
        assert_eq!(note.name, "标题笔记", "显示名 = 文件名，非 title");
        assert_eq!(note.title.as_deref(), Some("frontmatter 标题"));
    }

    #[test]
    fn build_tree_title_none_falls_back_to_filename_stem() {
        let tree = build_tree(&[("子/无标题.md".to_string(), None)]);
        let note = &tree[0].children.as_ref().expect("子有子节点")[0];
        assert_eq!(note.name, "无标题");
        assert_eq!(note.title, None);
    }

    // ---------- list_tree / list_recent_notes：真实 Db ----------

    #[test]
    fn list_tree_from_db_builds_full_tree() {
        let root = temp_root("list-tree");
        let db = Db::open(&root).expect("open db");
        insert_note(&db, "学习/方法论/卡片.md", "卡片", "2026-08-01T00:00:00Z");
        insert_note(&db, "根.md", "根", "2026-08-02T00:00:00Z");
        let tree = list_tree(&db).expect("list_tree");
        assert_eq!(note_names(&tree), ["学习", "根"]);
        let study = &tree[0];
        assert_eq!(note_names(study.children.as_ref().expect("children")), ["方法论"]);
        let method = &study.children.as_ref().expect("children")[0];
        assert_eq!(note_names(method.children.as_ref().expect("children")), ["卡片"]);
        let card = &method.children.as_ref().expect("children")[0];
        assert_eq!(card.title.as_deref(), Some("卡片"), "list_tree 携带 DB title");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn list_recent_notes_sorted_by_updated_at_desc() {
        let root = temp_root("recent");
        let db = Db::open(&root).expect("open db");
        insert_note(&db, "旧.md", "旧", "2026-08-01T00:00:00Z");
        insert_note(&db, "新.md", "新", "2026-08-10T00:00:00Z");
        insert_note(&db, "中.md", "中", "2026-08-05T00:00:00Z");
        let recent = list_recent_notes(&db, 20).expect("list_recent");
        let names: Vec<&str> = recent.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, ["新", "中", "旧"], "updated_at 降序（显示名 = 文件名）");
        assert_eq!(recent[0].updated, "2026-08-10T00:00:00Z");
        assert_eq!(recent[0].path, "新.md");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn list_recent_notes_name_is_filename_title_is_frontmatter() {
        let root = temp_root("recent-name");
        let db = Db::open(&root).expect("open db");
        insert_note(&db, "a.md", "A 标题", "2026-08-01T00:00:00Z");
        insert_note(&db, "无标题.md", "", "2026-08-02T00:00:00Z");
        let recent = list_recent_notes(&db, 20).expect("list_recent");
        assert_eq!(recent[0].name, "无标题", "显示名 = 文件名");
        assert_eq!(recent[0].title, "无标题", "无 frontmatter title → 回退文件名");
        assert_eq!(recent[1].name, "a", "显示名 = 文件名（非 frontmatter title）");
        assert_eq!(recent[1].title, "A 标题", "title 保留 frontmatter title");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn list_recent_notes_respects_limit() {
        let root = temp_root("limit");
        let db = Db::open(&root).expect("open db");
        insert_note(&db, "a.md", "a", "2026-08-01T00:00:00Z");
        insert_note(&db, "b.md", "b", "2026-08-02T00:00:00Z");
        insert_note(&db, "c.md", "c", "2026-08-03T00:00:00Z");
        let recent = list_recent_notes(&db, 2).expect("list_recent");
        assert_eq!(recent.len(), 2);
        assert_eq!(recent[0].name, "c");
        assert_eq!(recent[1].name, "b");
        let _ = std::fs::remove_dir_all(&root);
    }
}
