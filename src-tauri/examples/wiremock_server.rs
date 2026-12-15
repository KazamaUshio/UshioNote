//! 本地 OpenAI 兼容 wiremock 服务器（personal-kb-v2 todo 17，Momus 必改项 2）。
//!
//! 固定端口 8787（v1 learnings:216 模式：`MockServer::builder().listener(TcpListener)`
//! —— wiremock 0.6 的 `MockServerBuilder::new()` 是 private，固定端口只能走 listener，
//! 且 `start()` 是 async）。供**真实后端 AI 链路**验证（CDP smoke / 手动验证）：
//!
//! ```text
//! cargo run --example wiremock_server        # 启动 http://127.0.0.1:8787
//! ```
//!
//! 启动后在设置页添加提供商：base_url = `http://127.0.0.1:8787/v1`、api_key 任意非空、
//! model 任意——「测试连接」与「AI 总结」都打向本服务器。与 mockIPC 模式互斥
//! （双评审固化：UI/布局/主题走 mockIPC E2E，真实 IPC/Channel/磁盘走 CDP smoke）。
//!
//! 端点：`POST /v1/chat/completions`
//! - 请求体 `stream: true` → `200 text/event-stream`（多 `data:` 事件 + `[DONE]`；
//!   wiremock 不支持分块流式，完整体一次下发，v1 learnings:15）
//! - 非流式 → `200 application/json`（`choices[0].message.content = "pong"`，
//!   供 test_provider_connection 的 `chat_once` 路径）
use std::net::TcpListener;

use serde_json::json;
use wiremock::matchers::{body_partial_json, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const PORT: u16 = 8787;

/// 生成 md 全文（与 ai.rs 系统提示词三段式契约一致：frontmatter + 核心要点/细节）。
fn gen_markdown() -> String {
    [
        "---",
        "title: AI 总结：知识管理三原则",
        "tags: [AI]",
        "created: 2026-08-21",
        "---",
        "",
        "## 核心要点",
        "",
        "- 原则一：知识要复用才有价值",
        "- 原则二：定期回顾整理",
        "- 原则三：用标签与全文搜索找回",
        "",
        "## 细节",
        "",
        "- 系统提示词三段式结构（核心要点 / 细节 / 启发与行动）",
    ]
    .join("\n")
}

/// SSE 完整体（逐行 data 事件 + [DONE]）。
/// **每行 delta 必须自带 `\n`**：真实模型 token 内含换行，AiDock 按 message 原样拼接——
/// 不带换行则流式文本失去换行结构 → extractTitle 解析不出 frontmatter title
/// （实测坑，与 mockIPC E2E harness 同款，见 learnings）。
fn sse_body() -> String {
    let mut out = String::new();
    for line in gen_markdown().split('\n') {
        let event = json!({ "choices": [{ "delta": { "content": format!("{line}\n") } }] });
        out.push_str(&format!("data: {event}\n\n"));
    }
    out.push_str("data: [DONE]\n\n");
    out
}

#[tokio::main]
async fn main() {
    let listener = TcpListener::bind(("127.0.0.1", PORT)).expect("绑定 127.0.0.1:8787 失败");
    let server = MockServer::builder().listener(listener).start().await;

    // 流式（AI 总结）：请求体 stream:true → text/event-stream
    // with_priority(1)：与下方无约束 mock 同命中时流式优先（wiremock 默认 5，同优先级按挂载序）
    Mock::given(method("POST"))
        .and(path("/v1/chat/completions"))
        .and(body_partial_json(json!({ "stream": true })))
        .respond_with(ResponseTemplate::new(200).set_body_raw(sse_body(), "text/event-stream"))
        .with_priority(1)
        .mount(&server)
        .await;

    // 非流式（测试连接：test_provider_connection → chat_once stream:false）
    Mock::given(method("POST"))
        .and(path("/v1/chat/completions"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "choices": [{ "message": { "content": "pong" } }] })),
        )
        .mount(&server)
        .await;

    println!(
        "[wiremock] 127.0.0.1:{PORT} 就绪（POST /v1/chat/completions：stream / 非流式）"
    );
    tokio::signal::ctrl_c().await.expect("等待 Ctrl+C 失败");
}
