//! AI 客户端集成测试（wiremock 0.6.5）：
//! SSE 多事件完整体 → on_token 拼接正确；请求体含 stream:true/model/messages；
//! 系统提示词随 summarize 下发；非流式兜底（bytes_stream）解析；
//! 401/429/500 错误映射；连接拒绝分类；test_provider_connection 命令；
//! 空表 seed 2 预置。
//!
//! 每个测试使用独立临时目录，不触碰真实知识库。

use personal_kb_lib::ai::{self, AiClient, ChatMessage};
use personal_kb_lib::db::Db;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

fn temp_kb(tag: &str) -> PathBuf {
    std::env::temp_dir().join(format!("pkbv2-ai-{tag}-{}", uuid::Uuid::new_v4()))
}

fn cleanup(root: &Path) {
    let _ = std::fs::remove_dir_all(root);
}

/// 完整 SSE 响应体（wiremock 不支持分块流式，一次下发全部事件；
/// 含 role delta、多 content delta、空行分隔、[DONE] 结尾）。
const SSE_BODY: &str = r###"data: {"choices":[{"delta":{"role":"assistant","content":"你好，"}}]}

data: {"choices":[{"delta":{"content":"世界"}}]}

data: {"choices":[{"delta":{"content":"！"}}]}

data: [DONE]
"###;

const MODEL: &str = "test-model";

/// 验收：SSE 多事件完整体 → on_token 拼接正确 + 请求体含 stream:true/model/messages 结构。
#[tokio::test]
async fn streaming_sse_concatenates_tokens_and_requests_stream_true() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/chat/completions"))
        .respond_with(ResponseTemplate::new(200).set_body_string(SSE_BODY))
        .mount(&server)
        .await;

    let client = AiClient::new(server.uri(), "test-key", MODEL).expect("build client");
    let mut tokens = Vec::new();
    let messages = [ChatMessage {
        role: "user",
        content: "原始记录",
    }];
    let full = client
        .chat_stream(&messages, |t| tokens.push(t.to_string()))
        .await
        .expect("stream ok");
    assert_eq!(full, "你好，世界！", "on_token 拼接应与完整内容一致");
    assert_eq!(tokens, vec!["你好，", "世界", "！"], "每个 delta.content 单独回调");

    // 请求体结构断言
    let reqs = server.received_requests().await.unwrap_or_default();
    let req = reqs
        .iter()
        .find(|r| r.url.path() == "/chat/completions")
        .expect("应收到 /chat/completions 请求");
    let body: serde_json::Value = serde_json::from_slice(&req.body).expect("body 是 JSON");
    assert_eq!(body["stream"], true, "必须请求流式");
    assert_eq!(body["model"], MODEL);
    assert_eq!(body["messages"][0]["role"], "user");
    assert_eq!(body["messages"][0]["content"], "原始记录");
    // API key 走 Bearer 头
    let auth = req
        .headers
        .get("authorization")
        .expect("authorization 头")
        .to_str()
        .unwrap();
    assert_eq!(auth, "Bearer test-key");
}

/// 验收：summarize 走 DB 取提供商 + 系统提示词固化（frontmatter + 三小节）。
#[tokio::test]
async fn summarize_applies_system_prompt_and_streams() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/chat/completions"))
        .respond_with(ResponseTemplate::new(200).set_body_string(SSE_BODY))
        .mount(&server)
        .await;

    let root = temp_kb("summarize");
    let db = Db::open(&root).expect("open db");
    let id = db
        .insert_provider("测试提供商", &server.uri(), "key-1", "m-1", false)
        .expect("insert provider");
    let mut tokens = Vec::new();
    let full = ai::summarize(&db, id, "用户粘贴的原始对话", |t| tokens.push(t.to_string()))
        .await
        .expect("summarize ok");
    assert_eq!(full, "你好，世界！");
    assert_eq!(tokens.join(""), full);

    let reqs = server.received_requests().await.unwrap_or_default();
    let req = reqs
        .iter()
        .find(|r| r.url.path() == "/chat/completions")
        .expect("收到请求");
    let body: serde_json::Value = serde_json::from_slice(&req.body).expect("body JSON");
    assert_eq!(body["stream"], true);
    assert_eq!(body["model"], "m-1", "应使用提供商配置的 model");
    let sys = body["messages"][0]["content"].as_str().expect("system 内容");
    assert_eq!(body["messages"][0]["role"], "system");
    // 系统提示词固化：frontmatter 三字段 + 结构化正文三小节 + 仅输出 markdown
    assert!(sys.contains("title") && sys.contains("tags") && sys.contains("YYYY-MM-DD"),
        "系统提示词应含 frontmatter 字段说明，实际: {sys}");
    for section in ["## 核心要点", "## 细节", "## 我的启发与行动"] {
        assert!(sys.contains(section), "系统提示词应含小节 {section}");
    }
    assert_eq!(body["messages"][1]["role"], "user");
    assert_eq!(body["messages"][1]["content"], "用户粘贴的原始对话");
    cleanup(&root);
}

/// 失败场景：提供商未配置 API key → 可读引导错误。
#[tokio::test]
async fn summarize_empty_api_key_gives_guidance() {
    let server = MockServer::start().await;
    let root = temp_kb("nokey");
    let db = Db::open(&root).expect("open db");
    let id = db
        .insert_provider("无key", &server.uri(), "", "m", false)
        .expect("insert provider");
    let err = ai::summarize(&db, id, "x", |_| {})
        .await
        .expect_err("空 key 应报错");
    assert!(err.to_string().contains("API key"), "错误应引导配置 key，实际: {err}");
    cleanup(&root);
}

/// 验收：非流式兜底（stream:false + bytes_stream 逐块读）解析普通 JSON 响应。
#[tokio::test]
async fn non_stream_fallback_parses_json() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/chat/completions"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "choices": [{"message": {"role": "assistant", "content": "非流式内容"}}]
        })))
        .mount(&server)
        .await;
    let client = AiClient::new(server.uri(), "k", MODEL).expect("client");
    let out = client
        .chat_once(&[ChatMessage { role: "user", content: "hi" }], None)
        .await
        .expect("fallback ok");
    assert_eq!(out, "非流式内容");

    let reqs = server.received_requests().await.unwrap_or_default();
    let body: serde_json::Value =
        serde_json::from_slice(&reqs[0].body).expect("body JSON");
    assert_eq!(body["stream"], false, "兜底必须显式 stream:false");
}

/// 验收：401 → "API key 无效"，且携带服务端 message。
#[tokio::test]
async fn status_401_maps_to_api_key_error() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(401).set_body_json(serde_json::json!({
            "error": {"message": "Invalid API key"}
        })))
        .mount(&server)
        .await;
    let client = AiClient::new(server.uri(), "bad-key", MODEL).expect("client");
    let err = client
        .chat_once(&[ChatMessage { role: "user", content: "x" }], None)
        .await
        .expect_err("401 应报错");
    let msg = err.to_string();
    assert!(msg.contains("API key 无效"), "401 映射错误，实际: {msg}");
    assert!(msg.contains("Invalid API key"), "应包含服务端 message，实际: {msg}");
}

/// 验收：429 → "额度不足或限流"。
#[tokio::test]
async fn status_429_maps_to_rate_limit_error() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(429).set_body_json(serde_json::json!({
            "error": {"message": "Rate limit exceeded"}
        })))
        .mount(&server)
        .await;
    let client = AiClient::new(server.uri(), "k", MODEL).expect("client");
    let err = client
        .chat_once(&[ChatMessage { role: "user", content: "x" }], None)
        .await
        .expect_err("429 应报错");
    let msg = err.to_string();
    assert!(msg.contains("额度不足或限流"), "429 映射错误，实际: {msg}");
    assert!(msg.contains("Rate limit exceeded"), "应包含服务端 message，实际: {msg}");
}

/// 失败场景：其他 5xx → 中文可读 + 服务端 message。
#[tokio::test]
async fn status_500_includes_server_message() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(500).set_body_json(serde_json::json!({
            "error": {"message": "server_error_message"}
        })))
        .mount(&server)
        .await;
    let client = AiClient::new(server.uri(), "k", MODEL).expect("client");
    let err = client
        .chat_once(&[ChatMessage { role: "user", content: "x" }], None)
        .await
        .expect_err("500 应报错");
    let msg = err.to_string();
    assert!(msg.contains("请求失败（500）"), "应含状态码，实际: {msg}");
    assert!(msg.contains("server_error_message"), "应含服务端 message，实际: {msg}");
}

/// 验收：连接失败（is_connect，非超时）→ 可读的"无法连接"错误。
#[tokio::test]
async fn connection_refused_maps_to_connect_error() {
    // 127.0.0.1:1 本地必然拒绝连接（不依赖外部网络）
    let client = AiClient::new("http://127.0.0.1:1", "k", MODEL).expect("client");
    let err = client
        .chat_once(&[ChatMessage { role: "user", content: "x" }], None)
        .await
        .expect_err("拒绝连接应报错");
    let msg = err.to_string();
    assert!(msg.contains("无法连接"), "连接拒绝应映射为可读错误，实际: {msg}");
}

/// PERSONAL_KB_ROOT 是进程级全局——本测试文件内串行化（本二进制独享，不与 lib 测试竞态）。
static ENV_LOCK: Mutex<()> = Mutex::new(());

/// 验收：test_provider_connection command（最小 chat 请求）成功路径。
#[tokio::test]
#[allow(clippy::await_holding_lock)] // ENV_LOCK 跨 await 保护进程级 env，串行化本文件命令测试
async fn test_provider_connection_command_succeeds() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/chat/completions"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "choices": [{"message": {"role": "assistant", "content": "pong"}}]
        })))
        .mount(&server)
        .await;

    let root = temp_kb("cmd");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let db = Db::open(&root).expect("open db");
    let id = db
        .insert_provider("测试", &server.uri(), "k", MODEL, false)
        .expect("insert provider");
    let res = ai::test_provider_connection(id).await;
    std::env::remove_var("PERSONAL_KB_ROOT");
    let _ = std::fs::remove_dir_all(&root);
    res.expect("连接测试应成功");
}

/// 失败场景：提供商不存在 → 可读错误。
#[tokio::test]
#[allow(clippy::await_holding_lock)] // 同上：跨 await 串行化 env 访问
async fn test_provider_connection_missing_provider_errors() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("cmd-missing");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let _db = Db::open(&root).expect("open db");
    let res = ai::test_provider_connection(999).await;
    std::env::remove_var("PERSONAL_KB_ROOT");
    let _ = std::fs::remove_dir_all(&root);
    let err = res.expect_err("不存在的提供商应报错");
    assert!(err.contains("提供商不存在"), "实际: {err}");
}

/// 验收：空表 seed 2 预置（OpenCode Go / DeepSeek，base_url 以 /v1 结尾）。
#[test]
fn seed_presets_two_providers_for_ai() {
    let root = temp_kb("seed");
    let db = Db::open(&root).expect("open db");
    let providers = db.list_providers().expect("list");
    assert_eq!(providers.len(), 2, "空表 seed 应写入 2 个预置");
    let names: Vec<&str> = providers.iter().map(|p| p.name.as_str()).collect();
    assert!(names.contains(&"OpenCode Go"), "实际: {names:?}");
    assert!(names.contains(&"DeepSeek"), "实际: {names:?}");
    assert!(
        providers.iter().all(|p| p.base_url.ends_with("/v1")),
        "预置 base_url 应以 /v1 结尾: {:?}",
        providers.iter().map(|p| &p.base_url).collect::<Vec<_>>()
    );
    assert!(providers.iter().all(|p| p.is_preset), "预置 is_preset=1");
    cleanup(&root);
}
