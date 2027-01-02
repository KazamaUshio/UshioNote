//! 关联 .md 文件打开：启动参数解析、待处理文件队列、路径归属解析。
//!
//! 流程：
//! 1. 首次启动：`setup` 从 `std::env::args_os()` 解析 `.md` / `.markdown` 文件 →
//!    存入 `OpenFileState`；前端挂载后调用 `take_pending_md_file` 取走。
//! 2. 已运行实例：`tauri-plugin-single-instance` 捕获第二实例命令行，写入同一队列并
//!    发送 `open-md-file` 事件唤醒前端；前端再次 `take_pending_md_file` 取走。
//! 3. 前端调用 `resolve_md_file` 判断文件是否位于当前知识库内：位于库内 → 直接打开；
//!    位于库外 → 由前端确认是否将该文件所在目录设为知识库后再打开。

use serde::Serialize;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 第二实例请求打开文件时发给前端的 Tauri 事件名。
pub const OPEN_MD_EVENT: &str = "open-md-file";

/// 待处理文件队列（单槽，后到的请求覆盖先到的请求）。
#[derive(Default)]
pub struct OpenFileState {
    pending: Mutex<Option<PathBuf>>,
}

impl OpenFileState {
    pub fn set(&self, path: PathBuf) {
        if let Ok(mut guard) = self.pending.lock() {
            *guard = Some(path);
        }
    }

    pub fn take(&self) -> Option<PathBuf> {
        self.pending.lock().ok().and_then(|mut guard| guard.take())
    }
}

/// 是否 Markdown 文件扩展名（`.md` / `.markdown`，大小写不敏感）。
pub fn is_markdown_path(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.to_ascii_lowercase())
            .as_deref(),
        Some("md") | Some("markdown")
    )
}

/// 从命令行参数（不含 argv[0]）中取出第一个存在的 Markdown 文件参数。
///
/// - 跳过以 `-` 开头的选项参数；
/// - 相对路径按 `cwd` 解析为绝对路径；
/// - 仅接受确实存在的普通文件（避免误判其他字符串参数）。
pub fn find_markdown_arg<I>(args: I, cwd: &Path) -> Option<PathBuf>
where
    I: IntoIterator<Item = OsString>,
{
    for arg in args {
        if arg.to_string_lossy().starts_with('-') {
            continue;
        }
        let raw = PathBuf::from(arg);
        if !is_markdown_path(&raw) {
            continue;
        }
        let abs = if raw.is_absolute() {
            raw
        } else {
            cwd.join(raw)
        };
        let abs = std::path::absolute(&abs).unwrap_or(abs);
        if abs.is_file() {
            return Some(abs);
        }
    }
    None
}

/// 待打开文件与当前知识库的关系（前端据此决定直接打开或询问是否切换知识库）。
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MdFileInfo {
    pub in_kb: bool,
    /// 位于知识库内时的相对路径（正斜杠）；位于库外为 None。
    pub rel_path: Option<String>,
    /// 文件所在目录绝对路径（库外时用于「是否设为知识库」确认）。
    pub parent_dir: String,
    pub file_name: String,
    pub kb_root: String,
}

/// 解析待打开文件与知识库的关系（`root` 可注入便于单测；命令层传 `config::kb_root()`）。
pub fn resolve_md_info(root: &Path, path: &Path) -> Result<MdFileInfo, String> {
    let abs = std::path::absolute(path).map_err(|e| format!("解析文件路径失败（{e}）"))?;
    if !is_markdown_path(&abs) {
        return Err("只支持打开 Markdown（.md / .markdown）文件".into());
    }
    if !abs.is_file() {
        return Err("文件不存在或不是普通文件".into());
    }
    let file_canon =
        std::fs::canonicalize(&abs).map_err(|e| format!("读取文件路径失败（{e}）"))?;
    let parent_dir = abs
        .parent()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();
    let file_name = abs
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();

    let root_canon = std::fs::canonicalize(root).ok();
    let rel = root_canon
        .as_ref()
        .and_then(|rc| file_canon.strip_prefix(rc).ok())
        .map(|rel| {
            rel.components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/")
        })
        .filter(|rel| !rel.is_empty());

    Ok(MdFileInfo {
        in_kb: rel.is_some(),
        rel_path: rel,
        parent_dir,
        file_name,
        kb_root: root.to_string_lossy().into_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "pk-v2-open-file-{tag}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn markdown_extension_is_case_insensitive() {
        assert!(is_markdown_path(Path::new("note.md")));
        assert!(is_markdown_path(Path::new("NOTE.MD")));
        assert!(is_markdown_path(Path::new("note.Markdown")));
        assert!(!is_markdown_path(Path::new("note.txt")));
        assert!(!is_markdown_path(Path::new("md")));
    }

    #[test]
    fn find_markdown_arg_skips_flags_and_picks_relative_existing_file() {
        let dir = temp_dir("find-relative");
        let file = dir.join("笔记.md");
        fs::write(&file, "# note").unwrap();
        let args = vec![
            OsString::from("--flag"),
            OsString::from("other.txt"),
            OsString::from("missing.md"),
            OsString::from("笔记.md"),
        ];
        let found = find_markdown_arg(args, &dir).unwrap();
        assert_eq!(found, std::path::absolute(&file).unwrap());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn find_markdown_arg_accepts_absolute_uppercase_extension() {
        let dir = temp_dir("find-absolute");
        let file = dir.join("README.MD");
        fs::write(&file, "# readme").unwrap();
        let found = find_markdown_arg(vec![file.clone().into_os_string()], Path::new(".")).unwrap();
        assert_eq!(found, std::path::absolute(&file).unwrap());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn find_markdown_arg_returns_none_without_md_file() {
        let dir = temp_dir("find-none");
        let txt = dir.join("a.txt");
        fs::write(&txt, "x").unwrap();
        assert_eq!(
            find_markdown_arg(
                vec![OsString::from("--help"), txt.into_os_string()],
                &dir
            ),
            None
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn open_file_state_take_drains_slot() {
        let state = OpenFileState::default();
        assert_eq!(state.take(), None);
        state.set(PathBuf::from(r"D:\kb\a.md"));
        assert_eq!(state.take(), Some(PathBuf::from(r"D:\kb\a.md")));
        assert_eq!(state.take(), None);
    }

    #[test]
    fn resolve_inside_kb_returns_relative_slash_path() {
        let dir = temp_dir("inside");
        let root = dir.join("kb");
        let sub = root.join("方法论");
        fs::create_dir_all(&sub).unwrap();
        let file = sub.join("笔记.md");
        fs::write(&file, "# note").unwrap();

        let info = resolve_md_info(&root, &file).unwrap();
        assert!(info.in_kb);
        assert_eq!(info.rel_path.as_deref(), Some("方法论/笔记.md"));
        assert_eq!(info.file_name, "笔记.md");
        assert_eq!(info.parent_dir, std::path::absolute(&sub).unwrap().to_string_lossy());
        assert_eq!(info.kb_root, root.to_string_lossy());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolve_outside_kb_reports_parent_for_switch() {
        let dir = temp_dir("outside");
        let root = dir.join("kb");
        let other = dir.join("桌面");
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&other).unwrap();
        let file = other.join("外部.md");
        fs::write(&file, "# outside").unwrap();

        let info = resolve_md_info(&root, &file).unwrap();
        assert!(!info.in_kb);
        assert_eq!(info.rel_path, None);
        assert_eq!(info.file_name, "外部.md");
        assert_eq!(info.parent_dir, std::path::absolute(&other).unwrap().to_string_lossy());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolve_rejects_missing_or_non_markdown_files() {
        let dir = temp_dir("reject");
        let root = dir.join("kb");
        fs::create_dir_all(&root).unwrap();
        let txt = dir.join("a.txt");
        fs::write(&txt, "x").unwrap();
        assert!(resolve_md_info(&root, &dir.join("missing.md")).is_err());
        assert!(resolve_md_info(&root, &txt).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
