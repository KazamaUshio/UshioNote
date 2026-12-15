//! 配置层：知识库根目录解析（env > config.json > 默认非系统盘）+ 应用级 config.json。
//!
//! 本文件采用 TDD：先写测试（下方 `mod tests`）再实现。红阶段见
//! `.omo/evidence/personal-kb-v2/task-3-red.txt`。
//!
//! 解析顺序固化（v1 已验证）：
//! 1. `PERSONAL_KB_ROOT` 环境变量
//! 2. `%APPDATA%/ushionote/config.json` 的 `knowledge_base_path`（缺失时回退读取旧目录 `personal-kb`）
//! 3. 默认：首个非系统盘固定盘 `{盘符}:\个人知识库`（GetDriveTypeW 过滤 DRIVE_FIXED），
//!    无非 C 盘时回退 `<Documents>/个人知识库`
//!
//! config.json 仅存应用级配置（kb_root/主题）；**API key 明文存 providers 表（db.rs），
//! 绝不落 config.json**。

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

/// 知识库目录名（恒为「个人知识库」）。
pub const KB_DIR_NAME: &str = "个人知识库";
/// %APPDATA% 下的应用配置目录名。
pub const APP_DIR_NAME: &str = "ushionote";
/// 旧品牌 personal-kb 的配置目录名（只读回退，避免改名后丢失知识库位置配置）。
const LEGACY_APP_DIR_NAME: &str = "personal-kb";
/// 配置文件文件名。
pub const CONFIG_FILE_NAME: &str = "config.json";
/// kb_root 环境变量名。
pub const KB_ROOT_ENV_VAR: &str = "PERSONAL_KB_ROOT";

/// 应用级配置。仅含 kb_root/主题；API key 明文存 providers 表，不存 config.json。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    pub knowledge_base_path: Option<PathBuf>,
    pub theme: Option<String>,
}

/// 测试用配置目录 override（静态不能 cfg(test)：生产路径 app_config_dir() 也要读它，
/// 只有 set/clear 两个入口是 cfg(test)）。
static CONFIG_DIR_OVERRIDE: Mutex<Option<PathBuf>> = Mutex::new(None);

/// 重扫标记：set_kb_location 成功后置位，供启动流程/T5 watcher 接线消费（一次性）。
static RESCAN_REQUESTED: AtomicBool = AtomicBool::new(false);

/// 应用配置目录：`%APPDATA%/ushionote`（Windows 上 dirs::config_dir 即 %APPDATA%）。
pub fn app_config_dir() -> PathBuf {
    if let Ok(guard) = CONFIG_DIR_OVERRIDE.lock() {
        if let Some(dir) = guard.as_ref() {
            return dir.clone();
        }
    }
    dirs::config_dir()
        .map(|d| d.join(APP_DIR_NAME))
        .unwrap_or_else(|| PathBuf::from(APP_DIR_NAME))
}

/// config.json 完整路径。
pub fn config_file_path() -> PathBuf {
    app_config_dir().join(CONFIG_FILE_NAME)
}

/// 读取旧品牌配置（personal-kb 目录）；测试 override 配置目录时不回落真实目录。
fn read_legacy_config() -> Option<String> {
    if CONFIG_DIR_OVERRIDE
        .lock()
        .ok()
        .is_some_and(|guard| guard.is_some())
    {
        return None;
    }
    let legacy = dirs::config_dir()?
        .join(LEGACY_APP_DIR_NAME)
        .join(CONFIG_FILE_NAME);
    std::fs::read_to_string(legacy).ok()
}

/// 读取应用级配置；文件缺失或损坏一律回退默认（不 panic、不阻断启动）。
/// 新目录无配置时回退读取旧品牌 personal-kb 目录的 config.json（改名兼容）。
pub fn load_config() -> Config {
    let raw = match std::fs::read_to_string(config_file_path()) {
        Ok(s) => s,
        Err(_) => match read_legacy_config() {
            Some(s) => s,
            None => return Config::default(),
        },
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

/// 写回应用级配置（自动建目录）。
pub fn save_config(cfg: &Config) -> Result<(), String> {
    let dir = app_config_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建配置目录失败: {e}"))?;
    let json =
        serde_json::to_string_pretty(cfg).map_err(|e| format!("序列化配置失败: {e}"))?;
    std::fs::write(dir.join(CONFIG_FILE_NAME), json)
        .map_err(|e| format!("写入配置文件失败: {e}"))
}

/// 纯函数：从候选盘符 + SystemDrive 推导默认知识库根（可测，零环境依赖）。
///
/// 规则：无条件跳过 C（「默认不落 C 盘」是硬约束）→ 同时跳过 SystemDrive 指定的
/// 系统盘（容错 `C:`/`c`/空 三形态，缺省按 C）→ 取首个剩余候选拼
/// `{盘符}:\个人知识库`；无候选回退 `<Documents>/个人知识库`。
pub fn default_kb_root_with(candidates: &[char], system_drive: Option<&str>) -> PathBuf {
    let sys = match system_drive {
        Some(s) if !s.is_empty() => s
            .trim_end_matches(':')
            .chars()
            .next()
            .map(|c| c.to_ascii_uppercase())
            .unwrap_or('C'),
        _ => 'C',
    };
    for &c in candidates {
        let letter = c.to_ascii_uppercase();
        if letter == 'C' || letter == sys {
            continue;
        }
        return PathBuf::from(format!("{letter}:\\{KB_DIR_NAME}"));
    }
    dirs::document_dir()
        .map(|d| d.join(KB_DIR_NAME))
        .unwrap_or_else(|| PathBuf::from(format!("C:\\{KB_DIR_NAME}")))
}

/// 生产默认知识库根：枚举本机固定盘 + 读 SystemDrive，交纯函数计算。
pub fn default_kb_root() -> PathBuf {
    default_kb_root_with(
        &fixed_drive_candidates(),
        std::env::var("SystemDrive").ok().as_deref(),
    )
}

/// 解析当前知识库根：`PERSONAL_KB_ROOT env > config.json > 默认`。
pub fn kb_root() -> PathBuf {
    if let Ok(root) = std::env::var(KB_ROOT_ENV_VAR) {
        let root = root.trim().to_string();
        if !root.is_empty() {
            return PathBuf::from(root);
        }
    }
    if let Some(p) = load_config().knowledge_base_path {
        if !p.as_os_str().is_empty() {
            return p;
        }
    }
    default_kb_root()
}

/// 切换知识库位置（command 流程，二次确认由前端负责）：
/// 写回 config.json → 旧库 providers 随旧库清除（恢复场景除外，见 T16）→ 置重扫标记。
/// watcher 重启由 T5 就绪后接线（消费方读 `take_rescan_flag`）。
pub fn set_kb_location(new_root: &str) -> Result<(), String> {
    let new_path = PathBuf::from(new_root.trim());
    if !new_path.is_absolute() {
        return Err("知识库路径必须是绝对路径".into());
    }
    let old_root = kb_root();
    if old_root != new_path {
        clear_user_providers(&old_root);
    }
    let mut cfg = load_config();
    cfg.knowledge_base_path = Some(new_path);
    save_config(&cfg)?;
    request_rescan();
    Ok(())
}

/// 清除旧库 providers 中的用户自定义项（is_preset=0，含 API key 明文）。
/// 预置项保留无妨（新库首次打开会自动 seed）；恢复场景（把备份目录设为 kb_root）
/// 需保留备份库 providers —— 由 T16 接线，切换路径不复用此分支。
/// 旧库不存在/不可打开/无 providers 表时静默跳过（尽力而为，不阻断切换）。
fn clear_user_providers(kb_root: &Path) {
    let db_path = kb_root.join(".kb").join("index.db");
    if !db_path.is_file() {
        return;
    }
    let conn = match rusqlite::Connection::open(&db_path) {
        Ok(c) => c,
        Err(_) => return,
    };
    let has_providers = conn
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='providers'")
        .and_then(|mut st| st.exists([]))
        .unwrap_or(false);
    if has_providers {
        let _ = conn.execute("DELETE FROM providers WHERE is_preset = 0", []);
    }
}

/// 请求一次全量重扫（切换知识库后置位）。
pub fn request_rescan() {
    RESCAN_REQUESTED.store(true, Ordering::SeqCst);
}

/// 是否已配置知识库（Onboarding 首次启动判定，命令层薄封装）：
/// - `PERSONAL_KB_ROOT` env 非空 → 已配置（测试/开发注入，绕过引导）；
/// - 否则 config.json 存在 `knowledge_base_path` → 已配置（用户选过库）；
/// - 否则未配置 → 首次启动，走引导页。
///   与 kb_root() 同一解析来源（env > config.json），不会出现"引导页与主界面打架"。
pub fn get_kb_configured() -> bool {
    if let Ok(root) = std::env::var(KB_ROOT_ENV_VAR) {
        if !root.trim().is_empty() {
            return true;
        }
    }
    load_config().knowledge_base_path.is_some()
}

/// 取走重扫标记（一次性；启动流程/索引器/Watcher 接线后消费）。
// 消费者在 T5 watcher / T15 设置页接线后才出现，此处允许暂时未使用。
#[allow(dead_code)]
pub fn take_rescan_flag() -> bool {
    RESCAN_REQUESTED.swap(false, Ordering::SeqCst)
}

/// 枚举本机固定盘盘符（A-Z）。
///
/// Windows：kernel32 `GetDriveTypeW` 手写 FFI（零额外依赖），仅保留 DRIVE_FIXED(3)，
/// 自动过滤光驱(5)/网络盘(4)/可移动盘(2)/不存在盘(1)。`{letter}:\` 以 NUL 结尾
/// UTF-16 编码（str::encode_utf16 是固有方法，无需 OsStrExt）。
#[cfg(windows)]
fn fixed_drive_candidates() -> Vec<char> {
    const DRIVE_FIXED: u32 = 3;

    #[link(name = "kernel32")]
    extern "system" {
        fn GetDriveTypeW(lp_root_path_name: *const u16) -> u32;
    }

    let mut out = Vec::new();
    for letter in 'A'..='Z' {
        let root = format!("{letter}:\\");
        let wide: Vec<u16> = root.encode_utf16().chain(std::iter::once(0)).collect();
        // SAFETY: wide 是 NUL 结尾的合法 UTF-16 缓冲区，指针在调用期间有效。
        let drive_type = unsafe { GetDriveTypeW(wide.as_ptr()) };
        if drive_type == DRIVE_FIXED {
            out.push(letter);
        }
    }
    out
}

/// 非 Windows：无候选 → 自然回退 Documents。
#[cfg(not(windows))]
fn fixed_drive_candidates() -> Vec<char> {
    Vec::new()
}

/// 测试专用：重定向配置目录（cfg(test) 门控，生产不暴露）。
#[cfg(test)]
pub fn set_config_dir_override(dir: PathBuf) {
    *CONFIG_DIR_OVERRIDE
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(dir);
}

/// 测试专用：清除配置目录重定向。
#[cfg(test)]
pub fn clear_config_dir_override() {
    *CONFIG_DIR_OVERRIDE
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = None;
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::sync::Mutex;

    /// 串行锁：PERSONAL_KB_ROOT env 与 config 目录 override 均为进程级全局，
    /// 触碰它们的测试必须串行执行，避免并行线程互相污染。
    static TEST_LOCK: Mutex<()> = Mutex::new(());

    /// 建独立临时目录（按 tag 区分，跨测试互不干扰）。
    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "pk-v2-task3-{tag}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// 在闭包执行期间临时设置/清除环境变量，结束后恢复原值。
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

    // ---------- 纯函数：default_kb_root_with ----------

    #[test]
    fn default_skips_c_and_picks_first_other_fixed_drive() {
        // D 盘存在 → D:\个人知识库（C 无条件跳过）
        assert_eq!(
            default_kb_root_with(&['C', 'D', 'E'], Some("C:")),
            PathBuf::from(r"D:\个人知识库")
        );
    }

    #[test]
    fn default_skips_system_drive_even_when_not_c() {
        // SystemDrive=D 时 C 与 D 都跳过 → 回退 Documents
        let result = default_kb_root_with(&['C', 'D'], Some("D:"));
        assert_eq!(result, docs_fallback());
    }

    #[test]
    fn default_system_drive_tolerates_lowercase_and_bare_letter() {
        // SystemDrive 三形态：C: / c / c: 全部归一化到大写盘符
        assert_eq!(
            default_kb_root_with(&['C', 'D'], Some("c")),
            PathBuf::from(r"D:\个人知识库")
        );
        assert_eq!(
            default_kb_root_with(&['C', 'D'], Some("c:")),
            PathBuf::from(r"D:\个人知识库")
        );
    }

    #[test]
    fn default_empty_system_drive_defaults_to_c() {
        // SystemDrive 缺失/为空 → 按 C 处理（无条件跳过 C 的硬约束不受影响）
        assert_eq!(
            default_kb_root_with(&['C', 'D'], None),
            PathBuf::from(r"D:\个人知识库")
        );
        // 只剩 C 时依然回退 Documents
        assert_eq!(default_kb_root_with(&['C'], None), docs_fallback());
    }

    #[test]
    fn default_c_only_falls_back_to_documents() {
        let result = default_kb_root_with(&['C'], Some("C:"));
        assert_eq!(result, docs_fallback());
        // 目录名恒为「个人知识库」
        assert_eq!(result.file_name().and_then(|n| n.to_str()), Some("个人知识库"));
    }

    #[test]
    fn default_no_candidates_falls_back_to_documents() {
        assert_eq!(default_kb_root_with(&[], Some("C:")), docs_fallback());
    }

    /// 与实现同源计算的 Documents 回退期望值（Windows 上恒为 <文档>/个人知识库）。
    fn docs_fallback() -> PathBuf {
        dirs::document_dir()
            .map(|d| d.join(KB_DIR_NAME))
            .unwrap_or_else(|| PathBuf::from(format!("C:\\{KB_DIR_NAME}")))
    }

    // ---------- kb_root 解析顺序 ----------

    #[test]
    fn kb_root_env_override_wins_over_config() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("env-override");
        set_config_dir_override(dir.clone());
        // config 指向 A，env 指向 B → B 生效
        save_config(&Config {
            knowledge_base_path: Some(PathBuf::from(r"D:\config-root")),
            theme: None,
        })
        .unwrap();
        with_env_var(KB_ROOT_ENV_VAR, Some(r"E:\env-root"), || {
            assert_eq!(kb_root(), PathBuf::from(r"E:\env-root"));
        });
        clear_config_dir_override();
    }

    #[test]
    fn kb_root_empty_env_falls_through_to_config() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("env-empty");
        set_config_dir_override(dir.clone());
        save_config(&Config {
            knowledge_base_path: Some(PathBuf::from(r"D:\config-root")),
            theme: None,
        })
        .unwrap();
        with_env_var(KB_ROOT_ENV_VAR, Some(""), || {
            assert_eq!(kb_root(), PathBuf::from(r"D:\config-root"));
        });
        clear_config_dir_override();
    }

    // ---------- config.json 读写 ----------

    #[test]
    fn config_json_round_trip_and_no_api_key() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("round-trip");
        set_config_dir_override(dir.clone());
        let cfg = Config {
            knowledge_base_path: Some(PathBuf::from(r"D:\个人知识库")),
            theme: Some("dark".into()),
        };
        save_config(&cfg).unwrap();
        assert_eq!(load_config(), cfg);
        // 仅应用级字段：knowledge_base_path/theme，绝不出现 api_key
        let raw = std::fs::read_to_string(dir.join(CONFIG_FILE_NAME)).unwrap();
        assert!(raw.contains("knowledge_base_path"));
        assert!(raw.contains("theme"));
        assert!(!raw.to_lowercase().contains("api_key"));
        clear_config_dir_override();
    }

    #[test]
    fn config_missing_file_returns_default() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("missing");
        set_config_dir_override(dir.clone());
        assert_eq!(load_config(), Config::default());
        clear_config_dir_override();
    }

    #[test]
    fn config_corrupt_json_returns_default_without_panic() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("corrupt");
        set_config_dir_override(dir.clone());
        std::fs::write(dir.join(CONFIG_FILE_NAME), "not-json{{{").unwrap();
        assert_eq!(load_config(), Config::default());
        clear_config_dir_override();
    }

    // ---------- set_kb_location 切换流程 ----------

    #[test]
    fn set_kb_location_writes_config_and_marks_rescan() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("switch");
        set_config_dir_override(dir.clone());
        with_env_var(KB_ROOT_ENV_VAR, Some(r"D:\old-root"), || {
            set_kb_location(r"D:\new-root").unwrap();
        });
        // 写回 config.json
        assert_eq!(
            load_config().knowledge_base_path,
            Some(PathBuf::from(r"D:\new-root"))
        );
        // 置一次性重扫标记（供启动流程/T5 watcher 消费）
        assert!(take_rescan_flag());
        assert!(!take_rescan_flag());
        clear_config_dir_override();
    }

    #[test]
    fn set_kb_location_rejects_relative_path() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("relative");
        set_config_dir_override(dir.clone());
        with_env_var(KB_ROOT_ENV_VAR, Some(r"D:\old-root"), || {
            assert!(set_kb_location(r"some\relative\path").is_err());
        });
        clear_config_dir_override();
    }

    #[test]
    fn set_kb_location_clears_old_user_providers_keeps_presets() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("providers");
        set_config_dir_override(dir.clone());
        let old_root = temp_dir("providers-old");
        // 构造旧库（T2 schema 的 providers 表）：1 用户 + 1 预置
        let kb_dir = old_root.join(".kb");
        std::fs::create_dir_all(&kb_dir).unwrap();
        let conn = rusqlite::Connection::open(kb_dir.join("index.db")).unwrap();
        conn.execute_batch(
            "CREATE TABLE providers (
                id INTEGER PRIMARY KEY,
                name TEXT UNIQUE NOT NULL,
                base_url TEXT NOT NULL,
                api_key TEXT,
                model_id TEXT NOT NULL,
                is_preset INTEGER NOT NULL DEFAULT 0
            );
            INSERT INTO providers (name, base_url, api_key, model_id, is_preset)
                VALUES ('my-provider', 'https://x/v1', 'SECRET-KEY-123', 'm1', 0);
            INSERT INTO providers (name, base_url, api_key, model_id, is_preset)
                VALUES ('deepseek', 'https://api.deepseek.com/v1', 'preset-key', 'deepseek-chat', 1);",
        )
        .unwrap();
        drop(conn);

        with_env_var(KB_ROOT_ENV_VAR, Some(old_root.to_str().unwrap()), || {
            set_kb_location(r"D:\new-root").unwrap();
        });

        // 旧库：用户 provider（含 API key 明文）被清除，预置保留
        let conn = rusqlite::Connection::open(kb_dir.join("index.db")).unwrap();
        let rows: Vec<(String, i64)> = conn
            .prepare("SELECT name, is_preset FROM providers ORDER BY id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .map(|r| r.unwrap())
            .collect();
        assert_eq!(rows, vec![("deepseek".to_string(), 1)]);
        let secret_count: i64 = conn
            .query_row(
                "SELECT count(*) FROM providers WHERE api_key = 'SECRET-KEY-123'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(secret_count, 0);
        clear_config_dir_override();
    }

    #[test]
    fn set_kb_location_same_root_skips_provider_clear() {        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("same-root");
        set_config_dir_override(dir.clone());
        let old_root = temp_dir("same-root-kb");
        let kb_dir = old_root.join(".kb");
        std::fs::create_dir_all(&kb_dir).unwrap();
        let conn = rusqlite::Connection::open(kb_dir.join("index.db")).unwrap();
        conn.execute_batch(
            "CREATE TABLE providers (
                id INTEGER PRIMARY KEY,
                name TEXT UNIQUE NOT NULL,
                base_url TEXT NOT NULL,
                api_key TEXT,
                model_id TEXT NOT NULL,
                is_preset INTEGER NOT NULL DEFAULT 0
            );
            INSERT INTO providers (name, base_url, api_key, model_id, is_preset)
                VALUES ('my-provider', 'https://x/v1', 'KEEP-ME', 'm1', 0);",
        )
        .unwrap();
        drop(conn);

        with_env_var(KB_ROOT_ENV_VAR, Some(old_root.to_str().unwrap()), || {
            // 指向同一根：no-op，不清 providers
            set_kb_location(old_root.to_str().unwrap()).unwrap();
        });
        let conn = rusqlite::Connection::open(kb_dir.join("index.db")).unwrap();
        let count: i64 = conn
            .query_row("SELECT count(*) FROM providers", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 1);
        clear_config_dir_override();
    }

    // ---------- get_kb_configured（Onboarding 首次启动判定） ----------

    #[test]
    fn get_kb_configured_false_when_no_config_and_no_env() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("cfg-false");
        set_config_dir_override(dir.clone());
        with_env_var(KB_ROOT_ENV_VAR, None, || {
            assert!(!get_kb_configured(), "无 config 无 env = 未配置（首次启动走引导）");
        });
        clear_config_dir_override();
    }

    #[test]
    fn get_kb_configured_true_after_set_kb_location() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("cfg-true");
        set_config_dir_override(dir.clone());
        with_env_var(KB_ROOT_ENV_VAR, None, || {
            assert!(!get_kb_configured());
            // 引导选库 = set_kb_location 写 config.json → 变为已配置
            set_kb_location(r"D:\个人知识库").unwrap();
            assert!(get_kb_configured(), "写入 config 后应视为已配置");
        });
        clear_config_dir_override();
    }

    #[test]
    fn get_kb_configured_env_injection_counts_as_configured() {
        let _guard = TEST_LOCK.lock().unwrap();
        let dir = temp_dir("cfg-env");
        set_config_dir_override(dir.clone());
        with_env_var(KB_ROOT_ENV_VAR, Some(r"E:\dev-root"), || {
            assert!(get_kb_configured(), "env 注入（测试/开发）应视为已配置");
        });
        clear_config_dir_override();
    }
}
