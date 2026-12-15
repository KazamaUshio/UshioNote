//! AI 客户端：OpenAI 兼容 `/chat/completions` + SSE 流式 + 超时 + 错误映射。
//!
//! 固化约定（learnings.md v1 已验证）：
//! - 超时拆分：连接 30s（client 级 connect_timeout）+ 每块读取空闲 120s
//!   （`tokio::time::timeout` 包每次 `stream.next()`），**无总时长上限**；
//!   非流式兜底同样走 `bytes_stream()` 逐块读并套同样的每块空闲超时
//!   （`response.text()` 单 future 无上限会无限挂起，禁用）。
//! - 错误分类顺序：先 `is_timeout` 再 `is_connect`
//!   （connect_timeout 触发的错误两者同时为 true）。
//! - SSE 通用解析：按行 `data:`，`choices[0].delta.content`，`[DONE]` 结束，
//!   容忍 `\r\n` + 跨 chunk 半行缓冲 + 忽略 `event:`/`id:`/注释 keepalive 行
//!   （独立 `SseParser`，便于纯函数单测）。
//! - 错误映射：401 → API key 无效；429 → 额度不足或限流；其余含服务端 message。
//! - 系统提示词固化：frontmatter（title/tags/created YYYY-MM-DD）+ 结构化正文
//!   （## 核心要点 / ## 细节 / ## 我的启发与行动）+ 仅输出 markdown。
//! - API key 明文存 providers 表（UI 设置页注明），本模块不落盘。

use crate::db::Db;
use bytes::Bytes;
use futures_util::Stream;
use futures_util::StreamExt;
use serde::Serialize;
use serde_json::Value;
use std::fmt;
use std::time::Duration;

/// 连接超时：建立 TCP/TLS 连接最多等 30s。
pub const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
/// 每块读取空闲超时：两次收到数据间隔最多等 120s（无总时长上限）。
pub const IDLE_READ_TIMEOUT: Duration = Duration::from_secs(120);

/// 系统提示词（固化）：结构化 markdown 笔记输出契约。
pub const SYSTEM_PROMPT: &str = r###"你是一名知识管理助手。请把用户提供的原始记录整理成一篇结构化 markdown 笔记，要求：

1. 以 YAML frontmatter 开头，包含三个字段：
   - title：根据内容拟定的简洁标题
   - tags：3-5 个相关标签，数组写法，如 [标签1, 标签2]
   - created：今天日期，格式 YYYY-MM-DD
2. 正文使用以下三个小节（## 二级标题）：
   - ## 核心要点
   - ## 细节
   - ## 我的启发与行动
3. 只输出 markdown 内容本身，不要任何额外说明，不要用代码块包裹整体。"###;

/// AI 调用错误：分类后中文可读。
#[derive(Debug)]
pub enum AiError {
    /// 连接超时（30s）或读取空闲超时（120s）。
    Timeout(String),
    /// 无法建立连接（网络不通/地址错误/服务未启动）。
    Connect(String),
    /// 401：API key 无效。
    ApiKey(String),
    /// 429：额度不足或限流。
    RateLimit(String),
    /// 其他非 2xx 状态码，含服务端 message。
    Http { status: u16, message: String },
    /// 响应体解析失败（SSE/JSON 结构不符）。
    Stream(String),
    /// 其他错误（本地配置/IO 等）。
    Other(String),
}

impl fmt::Display for AiError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            AiError::Timeout(m) => write!(f, "{m}"),
            AiError::Connect(m) => write!(f, "{m}"),
            AiError::ApiKey(m) => write!(f, "{m}"),
            AiError::RateLimit(m) => write!(f, "{m}"),
            AiError::Http { status, message } => write!(f, "请求失败（{status}）：{message}"),
            AiError::Stream(m) => write!(f, "{m}"),
            AiError::Other(m) => write!(f, "{m}"),
        }
    }
}

impl std::error::Error for AiError {}

/// 对单个请求消息的 chat 消息。
#[derive(Debug, Serialize)]
pub struct ChatMessage<'a> {
    pub role: &'a str,
    pub content: &'a str,
}

/// `/chat/completions` 请求体（OpenAI 兼容）。
#[derive(Serialize)]
struct ChatRequest<'a> {
    model: &'a str,
    stream: bool,
    messages: &'a [ChatMessage<'a>],
    #[serde(skip_serializing_if = "Option::is_none")]
    max_tokens: Option<u32>,
}

/// SSE 行解析器：累积字节、按 `\n` 切行、容忍 `\r\n` 与跨 chunk 半行。
///
/// 独立于网络层，可直接喂任意字节分片做单测。
#[derive(Default)]
pub struct SseParser {
    /// 未消费的半行缓冲（跨 chunk 残留）。
    buf: Vec<u8>,
    /// 收到 `data: [DONE]` 后为 true。
    done: bool,
}

impl SseParser {
    pub fn new() -> Self {
        Self::default()
    }

    /// 是否已收到 `[DONE]` 终止事件。
    pub fn is_done(&self) -> bool {
        self.done
    }

    /// 喂入一块字节，返回本块中提取出的全部增量内容（无则空 Vec）。
    pub fn push_bytes(&mut self, bytes: &[u8]) -> Vec<String> {
        let mut out = Vec::new();
        self.buf.extend_from_slice(bytes);
        while let Some(pos) = self.buf.iter().position(|&b| b == b'\n') {
            let mut line: Vec<u8> = self.buf.drain(..=pos).collect();
            line.pop(); // 去掉 \n
            if line.last() == Some(&b'\r') {
                line.pop(); // 容忍 \r\n
            }
            let line = std::str::from_utf8(&line).unwrap_or("");
            if let Some(content) = self.parse_line(line) {
                out.push(content);
            }
        }
        out
    }

    /// 解析单个 SSE 行：仅 `data:` 行产生内容；`[DONE]` 置位结束；
    /// 注释/event:/id: 与空行一律忽略；JSON 异常静默跳过（健壮性）。
    fn parse_line(&mut self, line: &str) -> Option<String> {
        // 注释 keepalive 行（SSE 规范：以 `:` 开头）
        if line.starts_with(':') {
            return None;
        }
        // 事件元数据行：非 data 负载，忽略
        if line.starts_with("event:") || line.starts_with("id:") || line.starts_with("retry:") {
            return None;
        }
        let payload = line.strip_prefix("data:")?;
        // SSE 规范：冒号后若紧跟一个空格则去掉
        let payload = payload.strip_prefix(' ').unwrap_or(payload);
        if payload.is_empty() {
            return None;
        }
        if payload == "[DONE]" {
            self.done = true;
            return None;
        }
        // choices[0].delta.content；缺字段/解析失败一律跳过
        let value: Value = serde_json::from_str(payload).ok()?;
        value
            .get("choices")?
            .as_array()?
            .first()?
            .get("delta")?
            .get("content")?
            .as_str()
            .map(|s| s.to_string())
    }
}

/// OpenAI 兼容 AI 客户端：`{base_url}/chat/completions`。
pub struct AiClient {
    client: reqwest::Client,
    /// 规范化 base_url（无结尾 `/`）。
    base_url: String,
    api_key: String,
    model: String,
}

impl AiClient {
    /// 构造客户端。base_url 以 `/v1` 结尾（预置提供商 OpenCode Go / DeepSeek
    /// 均已满足；`/chat/completions` 拼在其后）。
    pub fn new(
        base_url: impl Into<String>,
        api_key: impl Into<String>,
        model: impl Into<String>,
    ) -> Result<Self, AiError> {
        let client = reqwest::Client::builder()
            .connect_timeout(CONNECT_TIMEOUT)
            .build()
            .map_err(|e| AiError::Other(format!("初始化 HTTP 客户端失败：{e}")))?;
        Ok(Self {
            client,
            base_url: base_url.into(),
            api_key: api_key.into(),
            model: model.into(),
        })
    }

    /// 流式对话：SSE 增量经 `on_token` 逐段回调，返回拼接后的完整内容。
    pub async fn chat_stream(
        &self,
        messages: &[ChatMessage<'_>],
        on_token: impl FnMut(&str),
    ) -> Result<String, AiError> {
        let resp = self.post(true, messages, None).await?;
        let stream = resp.bytes_stream().boxed();
        consume_sse(stream, IDLE_READ_TIMEOUT, on_token).await
    }

    /// 非流式对话：`stream:false` 兜底。响应经 `bytes_stream()` 逐块读，
    /// 套同样的每块空闲超时（不整体 `text()`，避免无限挂起）。
    pub async fn chat_once(
        &self,
        messages: &[ChatMessage<'_>],
        max_tokens: Option<u32>,
    ) -> Result<String, AiError> {
        let resp = self.post(false, messages, max_tokens).await?;
        let stream = resp.bytes_stream().boxed();
        consume_json(stream, IDLE_READ_TIMEOUT).await
    }

    /// 发请求并分类错误：先 `is_timeout` 再 `is_connect`（顺序固化）。
    async fn post(
        &self,
        stream: bool,
        messages: &[ChatMessage<'_>],
        max_tokens: Option<u32>,
    ) -> Result<reqwest::Response, AiError> {
        let url = format!("{}/chat/completions", self.base_url.trim_end_matches('/'));
        let body = ChatRequest {
            model: &self.model,
            stream,
            messages,
            max_tokens,
        };
        let resp = self
            .client
            .post(&url)
            .bearer_auth(&self.api_key)
            .json(&body)
            .send()
            .await
            .map_err(|e| classify_reqwest(&e))?;
        let status = resp.status();
        if status.is_success() {
            return Ok(resp);
        }
        let server_msg = error_message_from(resp).await;
        Err(match status.as_u16() {
            401 => AiError::ApiKey(msg_with_server(
                "API key 无效（401）",
                &server_msg,
                "请到设置页检查 API key 是否正确",
            )),
            429 => AiError::RateLimit(msg_with_server(
                "额度不足或限流（429）",
                &server_msg,
                "请稍后重试或检查账户额度",
            )),
            code => AiError::Http {
                status: code,
                message: msg_with_server(
                    &format!("请求失败（{code}）"),
                    &server_msg,
                    "服务端返回了错误",
                ),
            },
        })
    }
}

/// 把流式响应消费为完整内容：逐块喂 `SseParser`，`on_token` 逐段回调。
async fn consume_sse<S, F>(
    mut stream: S,
    idle_timeout: Duration,
    mut on_token: F,
) -> Result<String, AiError>
where
    S: Stream<Item = Result<Bytes, reqwest::Error>> + Unpin,
    F: FnMut(&str),
{
    let mut parser = SseParser::new();
    let mut full = String::new();
    while let Some(bytes) = next_chunk(&mut stream, idle_timeout).await? {
        for token in parser.push_bytes(&bytes) {
            on_token(&token);
            full.push_str(&token);
        }
        if parser.is_done() {
            break;
        }
    }
    Ok(full)
}

/// 把非流式响应体（普通 JSON）按块累积后解析 `choices[0].message.content`。
async fn consume_json<S>(mut stream: S, idle_timeout: Duration) -> Result<String, AiError>
where
    S: Stream<Item = Result<Bytes, reqwest::Error>> + Unpin,
{
    let mut buf: Vec<u8> = Vec::new();
    while let Some(bytes) = next_chunk(&mut stream, idle_timeout).await? {
        buf.extend_from_slice(&bytes);
    }
    let value: Value = serde_json::from_slice(&buf)
        .map_err(|e| AiError::Stream(format!("响应解析失败：{e}")))?;
    value
        .get("choices")
        .and_then(|c| c.as_array())
        .and_then(|a| a.first())
        .and_then(|ch| ch.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| AiError::Stream("响应缺少 choices[0].message.content".to_string()))
}

/// 读下一块：`tokio::time::timeout` 包 `stream.next()`——每块空闲超时，
/// 无总时长上限（流式请求可能持续很久，连接保持即可）。
async fn next_chunk<S>(
    stream: &mut S,
    idle_timeout: Duration,
) -> Result<Option<Bytes>, AiError>
where
    S: Stream<Item = Result<Bytes, reqwest::Error>> + Unpin,
{
    match tokio::time::timeout(idle_timeout, stream.next()).await {
        Err(_) => Err(AiError::Timeout(
            "读取超时：120 秒内未收到服务端数据".to_string(),
        )),
        Ok(Some(Ok(bytes))) => Ok(Some(bytes)),
        Ok(Some(Err(e))) => Err(classify_reqwest(&e)),
        Ok(None) => Ok(None),
    }
}

/// reqwest 错误分类。顺序固化：**先 is_timeout 再 is_connect**——
/// connect_timeout 触发的错误两者同时为 true，顺序颠倒会误分类为连接失败。
fn classify_reqwest(err: &reqwest::Error) -> AiError {
    if err.is_timeout() {
        AiError::Timeout(format!("连接超时：30 秒内未建立连接（{err}）"))
    } else if err.is_connect() {
        AiError::Connect(format!("无法连接 AI 服务，请检查网络与服务地址：{err}"))
    } else {
        AiError::Other(format!("AI 请求失败：{err}"))
    }
}

/// 读取非 2xx 响应体并尽力提取 `error.message`（上限 5s，失败返回空串）。
async fn error_message_from(resp: reqwest::Response) -> String {
    let body = match tokio::time::timeout(Duration::from_secs(5), resp.text()).await {
        Ok(Ok(text)) => text,
        _ => return String::new(),
    };
    serde_json::from_str::<Value>(&body)
        .ok()
        .and_then(|v| {
            v.get("error")
                .and_then(|e| e.get("message"))
                .and_then(|m| m.as_str())
                .map(|s| s.to_string())
        })
        .unwrap_or_default()
}

/// 服务端 message 为空时用中文兜底文案。
fn msg_with_server(prefix: &str, server_msg: &str, fallback: &str) -> String {
    if server_msg.is_empty() {
        format!("{prefix}：{fallback}")
    } else {
        format!("{prefix}：{server_msg}")
    }
}

/// AI 总结：取提供商配置 → 系统提示词 + 原始记录 → SSE 流式回调。
///
/// db 查询为同步快查（未跨 await 持锁，符合 db.rs 并发约定）。
pub async fn summarize<F>(
    db: &Db,
    provider_id: i64,
    raw: &str,
    on_token: F,
) -> Result<String, AiError>
where
    F: FnMut(&str),
{
    let provider = db
        .get_provider(provider_id)
        .map_err(|e| AiError::Other(format!("读取提供商配置失败：{e}")))?
        .ok_or_else(|| AiError::Other(format!("提供商不存在（id={provider_id}）")))?;
    if provider.api_key.is_empty() {
        return Err(AiError::Other(
            "该提供商未配置 API key，请到设置页填写".to_string(),
        ));
    }
    let client = AiClient::new(provider.base_url, provider.api_key, provider.model_id)?;
    let messages = [
        ChatMessage {
            role: "system",
            content: SYSTEM_PROMPT,
        },
        ChatMessage {
            role: "user",
            content: raw,
        },
    ];
    client.chat_stream(&messages, on_token).await
}

/// 测试提供商连接（设置页「测试连接」）：最小 chat 请求验证 API key。
#[tauri::command]
pub async fn test_provider_connection(provider_id: i64) -> Result<(), String> {
    // db.rs 并发约定：Db 操作用 spawn_blocking 包住再 await
    let root = crate::config::kb_root();
    let provider = tokio::task::spawn_blocking(move || {
        let db = Db::open(&root).map_err(|e| format!("打开数据库失败：{e}"))?;
        db.get_provider(provider_id)
            .map_err(|e| format!("读取提供商失败：{e}"))
    })
    .await
    .map_err(|e| format!("数据库任务失败：{e}"))??;
    let provider = provider.ok_or_else(|| "提供商不存在".to_string())?;
    if provider.api_key.is_empty() {
        return Err("该提供商未配置 API key，请先在设置页填写".to_string());
    }
    let client =
        AiClient::new(provider.base_url, provider.api_key, provider.model_id)
            .map_err(|e| e.to_string())?;
    let messages = [ChatMessage {
        role: "user",
        content: "ping",
    }];
    client
        .chat_once(&messages, Some(8))
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use futures_util::stream;

    type TestStreamItem = Result<Bytes, reqwest::Error>;

    fn chunk(s: &str) -> TestStreamItem {
        Ok(Bytes::from(s.to_string()))
    }

    fn sse_line(content: &str) -> String {
        format!("data: {{\"choices\":[{{\"delta\":{{\"content\":\"{content}\"}}}}]}}\n")
    }

    #[test]
    fn sse_parser_splits_lines_and_extracts_content() {
        let mut p = SseParser::new();
        let out = p.push_bytes(&sse_line("你好").into_bytes());
        assert_eq!(out, vec!["你好"]);
        assert!(!p.is_done());
    }

    /// 容忍 `\r\n` 行尾 + 空行分隔。
    #[test]
    fn sse_parser_tolerates_crlf() {
        let mut p = SseParser::new();
        let out = p.push_bytes(
            b"data: {\"choices\":[{\"delta\":{\"content\":\"A\"}}]}\r\n\r\ndata: {\"choices\":[{\"delta\":{\"content\":\"B\"}}]}\r\n",
        );
        assert_eq!(out, vec!["A", "B"]);
    }

    /// 忽略注释 keepalive 行 / event: / id: 行（SSE 通用解析）。
    #[test]
    fn sse_parser_ignores_keepalive_and_metadata_lines() {
        let mut p = SseParser::new();
        let mut body = ": keep-alive comment\nevent: ping\nid: 42\n\n".to_string();
        body.push_str(&sse_line("C"));
        let out = p.push_bytes(body.as_bytes());
        assert_eq!(out, vec!["C"], "注释/event:/id: 行不应产生内容");
    }

    /// 跨 chunk 半行缓冲：第一块只给半个 data 行，第二块补全。
    #[test]
    fn sse_parser_buffers_half_lines_across_chunks() {
        let mut p = SseParser::new();
        let full = sse_line("跨块");
        let mid = full.len() / 2;
        let first = p.push_bytes(&full.as_bytes()[..mid]);
        assert!(first.is_empty(), "半行不应产出内容: {first:?}");
        let second = p.push_bytes(&full.as_bytes()[mid..]);
        assert_eq!(second, vec!["跨块"]);
    }

    /// `[DONE]` 置位结束标志。
    #[test]
    fn sse_parser_done_marks_end() {
        let mut p = SseParser::new();
        let out = p.push_bytes(b"data: [DONE]\n\n");
        assert!(out.is_empty());
        assert!(p.is_done());
    }

    /// 无效 JSON / 缺 content / 空 data 行：静默跳过不 panic。
    #[test]
    fn sse_parser_skips_invalid_or_empty_payloads() {
        let mut p = SseParser::new();
        let body = "data: not-json\ndata: {\"choices\":[{\"delta\":{\"role\":\"assistant\"}}]}\ndata:\n\n";
        let out = p.push_bytes(body.as_bytes());
        assert!(out.is_empty());
        assert!(!p.is_done());
    }

    /// `data:` 冒号后无空格（部分实现）也能解析。
    #[test]
    fn sse_parser_accepts_no_space_after_colon() {
        let mut p = SseParser::new();
        let out = p.push_bytes(
            b"data:{\"choices\":[{\"delta\":{\"content\":\"D\"}}]}\n",
        );
        assert_eq!(out, vec!["D"]);
    }

    /// 每块空闲超时（120s 固化在常量）：停滞流在短超时下报可读错误。
    #[tokio::test]
    async fn idle_read_timeout_yields_readable_error() {
        let stalling = stream::iter(vec![chunk(&sse_line("a"))])
            .chain(stream::pending::<TestStreamItem>());
        let err = consume_sse(stalling, Duration::from_millis(100), |_| {})
            .await
            .expect_err("停滞流应超时");
        let msg = err.to_string();
        assert!(msg.contains("读取超时"), "可读超时错误，实际: {msg}");
    }

    /// 非流式兜底：字节流分块喂入 consume_json 也能完整解析。
    #[tokio::test]
    async fn consume_json_parses_chunked_body() {
        let body = r#"{"choices":[{"message":{"role":"assistant","content":"非流式结果"}}]}"#;
        let (a, b) = body.split_at(20);
        let stream = stream::iter(vec![chunk(a), chunk(b)]);
        let out = consume_json(stream, Duration::from_secs(5))
            .await
            .expect("解析成功");
        assert_eq!(out, "非流式结果");
    }

    /// 系统提示词契约：frontmatter 三字段 + 三小节 + 仅输出 markdown。
    #[test]
    fn system_prompt_contract() {
        assert!(SYSTEM_PROMPT.contains("title"));
        assert!(SYSTEM_PROMPT.contains("tags"));
        assert!(SYSTEM_PROMPT.contains("YYYY-MM-DD"));
        for section in ["## 核心要点", "## 细节", "## 我的启发与行动"] {
            assert!(SYSTEM_PROMPT.contains(section), "缺少小节 {section}");
        }
        assert!(SYSTEM_PROMPT.contains("markdown"), "应仅输出 markdown");
    }
}
