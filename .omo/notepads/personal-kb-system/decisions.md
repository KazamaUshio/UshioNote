# Decisions — personal-kb-system

Architectural choices and rationales discovered during work on this plan.

_Auto-scaffolded by /start-work. Append new entries below - never overwrite._

---

## [2026-08-19] 启动前已确认决策（访谈 4 轮 + 双评审 3 轮全部 APPROVE）
- 技术栈：Tauri 2 + React + TypeScript + Vite；rusqlite `0.37`（bundled）
- 数据：笔记 = 知识库文件夹下的 .md 文件；索引 = `.kb/index.db`（6 表：notes / notes_fts(trigram) / note_tags / providers / embeddings 预留 / meta）；标签事实来源 = frontmatter `tags:`
- AI：Rust 后端调 OpenAI 兼容 API（CORS/key 安全）；SSE 流式 + 非流式兜底；连接超时 30s + 每块读取空闲 120s，无总时长上限
- AI 总结输出：frontmatter（title/tags/created YYYY-MM-DD）+ 结构化正文（核心要点/细节/启发行动），预览确认后才入库
- 组织：文件夹树 + 标签 + `[[轻链接]]`（按标题匹配、断链灰色、不做图谱）
- 主题：Typora / GitHub 明亮 / Postman 笔记风 / DeepWiki / GitHub 暗黑——CSS 变量 + `data-theme` 切换，app chrome 跟随
- 标题优先级：frontmatter.title > 首个 H1 > 文件名；文件名非法字符替换 `\/:*?"<>|` → `-`，重名 `-2`/`-3`
- 文件监听：notify-debouncer-full 500ms；先注册监听再 index_all；目录重命名子树重扫
- API key 明文存 providers 表（UI 注明）；`%APPDATA%/personal-kb/config.json` 仅存应用级配置
- 备份：先复制 md 后 SQLite 在线备份，不做恢复向导；切换知识库位置需二次确认（providers 随旧库清除或复制）
- 打包：NSIS 安装器；webviewInstallMode `downloadBootstrapper`（离线改 embedBootstrapper）
