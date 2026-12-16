# UshioNote

A local-first Markdown knowledge base desktop application with a calm, neutral-gray document library, single-column editing and reading, AI-assisted summarization, and Chinese-friendly full-text search. Built with **Tauri 2 + React 19 + TypeScript + Vite**.

## Highlights

- **Document Library** — A clean, neutral-gray Notion-style overview with a "Continue writing" row, time and tag filters, sorting, a four-column card grid, and a side-peek note detail panel (summary, outline, copy path). The detail panel collapses automatically on narrow windows.
- **Single-column editor and reader** — Switch instantly between CodeMirror 6 source editing and a blog-style Markdown preview. `Ctrl+S` is the only write path and automatically ensures frontmatter (`title`, `created`, `tags`). The preview includes a right-hand outline (TOC) with click-to-jump and scroll-spy highlighting, `[[wiki links]]` that open the target note, relative note links (including cross-note anchors such as `note.md#section`), external links opened in the system browser, and local images served through the asset protocol.
- **AI summarization** — Paste a conversation or article and stream a structured Markdown summary (`## Core Points`, `## Details`, `## Insights & Actions`), preview the result, then save it as a new note. Open the panel from the top bar or `Ctrl/Cmd+I`; the input box stays pinned at the bottom of the right-hand panel.
- **Full-text search** — `Ctrl/Cmd+K` opens the command palette (also available from the sidebar search box) for searching notes and folders or running actions. Chinese queries use SQLite FTS5 trigram indexes with a short-token `LIKE` fallback and title-hit ranking.
- **Neutral light and dark themes** — Monochrome E-ink chrome with preserved syntax highlighting colors in Markdown content. Bundled offline fonts (Inter + Noto Sans SC) keep typography consistent without network access.
- **File watching and conflict protection** — External edits to `.md` files are indexed automatically. Clean open notes reload silently; dirty notes keep your buffer and show a "needs reload" prompt with an explicit reload action.
- **First-run onboarding** — Choose a knowledge base folder on first launch (suggests a folder on the first non-system fixed drive) and the app creates the local `.kb/` index automatically.
- **Backup and maintenance** — One-click backup of Markdown files plus an online SQLite backup, explicit index rebuild, and knowledge base relocation.
- **AI provider management** — Ships with presets for OpenCode Go and DeepSeek, supports editing presets and adding arbitrary OpenAI-compatible providers, with per-provider connection testing.
- **Custom app icon** — A monochrome stacked-document mark shared across Windows, macOS, Linux, Android, and iOS icon sets.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd+S` | Save the current note (the only write path) |
| `Ctrl/Cmd+K` | Open the command palette and search |
| `Ctrl/Cmd+N` | Create a new note and start editing |
| `Ctrl/Cmd+I` | Toggle the AI summary panel |
| `Esc` | Close the active dialog or panel |
| `Arrow keys` / `Enter` | Navigate and execute in the command palette |

Unsaved edits trigger a confirmation prompt before switching notes, creating a new note, or returning to the library.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Desktop shell | Tauri 2 (Rust), NSIS installer, WebView2 |
| Frontend | React 19 + TypeScript + Vite + Zustand + CodeMirror 6 |
| Rendering | markdown-it + markdown-it-anchor + highlight.js |
| Data | Plain Markdown files + SQLite (bundled rusqlite, FTS5 trigram, WAL) |
| AI | OpenAI-compatible API (SSE streaming) via reqwest + Tauri Channel |

## Data Layout

Every note is a normal Markdown file inside the knowledge base folder. The index is disposable and can be rebuilt at any time.

```text
<knowledge-base>/
├── note.md
└── .kb/
    └── index.db        # SQLite index: notes, notes_fts, note_tags, providers, meta
```

## Requirements

- Windows 10/11 + **WebView2 Runtime** (included in Windows 11; the installer bootstraps it when missing)
- **Node.js ≥ 20** + npm
- **Rust 1.79+** (stable toolchain, MSVC)
- **Microsoft Visual C++ Build Tools** (the MSVC linker is required)
- Optional mirrors on networks with restricted access: npm registry `https://registry.npmmirror.com`, Rust `rsproxy.cn` via `RUSTUP_DIST_SERVER` / `CARGO_HOME`.

## Getting Started

```bash
npm install
npm run tauri dev
```

- On first launch, the onboarding screen asks you to pick a knowledge base folder.
- To bypass onboarding during development, inject the root with the `PERSONAL_KB_ROOT` environment variable (the variable keeps its legacy name for compatibility):

```powershell
$env:PERSONAL_KB_ROOT = "E:\my-kb"
npm run tauri dev
```

## Testing

All four checks are expected to pass before shipping a change:

```bash
# Rust unit and integration tests
cd src-tauri
cargo test

# Rust static analysis (zero warnings)
cargo clippy --all-targets -- -D warnings

# Frontend tests (vitest + jsdom + mocked IPC)
npx vitest run

# TypeScript type checking
npx tsc --noEmit
```

### Local AI mock

Verify streaming, JSON envelopes, and connection testing without using a real API key:

```bash
cd src-tauri
cargo run --example wiremock_server
```

Then add a provider in Settings with Base URL `http://127.0.0.1:8787/v1`, any non-empty API key, and any model ID. Both **Test connection** and **AI summary** will hit the local mock server.

## Building a Release

```bash
npm run tauri build
```

This produces an NSIS installer at `src-tauri/target/release/bundle/nsis/UshioNote_<version>_x64-setup.exe` (Windows x64). The installer bootstraps WebView2 when needed. All user data lives inside the chosen knowledge base folder, so uninstalling or reinstalling the app never touches your notes.

## AI Provider Setup

1. Open **Settings** from the gear icon in the top bar (or the sidebar footer), then choose **AI Providers**.
2. Edit a preset to add its API key, or choose **Add provider** to connect any OpenAI-compatible service (Base URL should end with `/v1`).
3. Built-in presets:
   - **OpenCode Go** — Base URL `https://opencode.ai/zen/go/v1`, model `deepseek-v4-flash`. Keys are available at [opencode.ai](https://opencode.ai).
   - **DeepSeek** — Base URL `https://api.deepseek.com/v1`, model `deepseek-chat`. Keys are available at [platform.deepseek.com](https://platform.deepseek.com).
4. Use **Test connection** to validate the configuration.
5. Click **AI summary** in the top bar or press `Ctrl/Cmd+I`, paste your source text, generate a summary, then choose **Save as note**.

> **Security note:** API keys are stored in plain text in the local index file (`.kb/index.db`). Keep backups and shared folders private. Switching the knowledge base location clears custom providers and their keys from the old knowledge base.

## Backup and Restore

- **Backup** — Open Settings, choose **Backup knowledge base**, and select a destination folder. The backup contains:
  - all Markdown notes (excluding `.kb/`)
  - an online SQLite backup of `index.db`
  - `backup-info.json` with timestamp, file count, and version
- **Restore** — There is no separate restore wizard:
  1. Open Settings, choose **Change location**, and pick the backup folder as the new knowledge base (confirm the warning dialog).
  2. Choose **Rebuild index** to rescan all Markdown files and rebuild the search index.
  - In this restore flow, provider settings stored in the backup are preserved (unlike a normal location switch, which clears providers from the old library).

## Project Structure

```text
src/                  React frontend (components, state, Markdown rendering, themes, tests)
src-tauri/            Rust backend (commands, indexer, search, AI, backup, watcher, icons)
design-demos/         UI design explorations and app icon source SVG
design-preview/       Legacy layout and style prototypes used during early development
scripts/              PowerShell helpers for local development on Windows
```

### Configuration and compatibility

- Application config is stored at `%APPDATA%/ushionote/config.json`.
- On upgrade from the legacy `personal-kb` name, UshioNote reads the legacy config directory and theme storage key as a fallback, so existing knowledge base locations and theme preferences are preserved.
- The legacy `PERSONAL_KB_ROOT` environment variable remains supported.

## Troubleshooting

- **The window does not open or WebView2 is missing** — Install the Microsoft Edge WebView2 Runtime; the installer also bootstraps it.
- **`tauri dev` reports port 1420 in use** — Stop any leftover Vite or Node processes from a previous run and retry.
- **AI reports an invalid API key or rate limit** — Check the key in Settings; for quota or rate-limit errors, inspect your provider account.
- **A note was changed by an external tool** — UshioNote reloads clean notes automatically and prompts to reload dirty notes. Do not edit `.kb/index.db` by hand.

## Contributing

1. Fork the repository and create a feature branch.
2. Make your change and add tests where appropriate.
3. Run all four checks listed under **Testing**.
4. Open a pull request describing the problem and the fix.

## License

UshioNote is licensed under the **GNU General Public License v3.0 only** (`GPL-3.0-only`). See the [LICENSE](LICENSE) file for the full text.

GPL-3.0 is a strong copyleft license: you are free to use, study, share, and modify this software, but if you distribute modified versions or derivative works, you must license them under GPL-3.0 and make their corresponding source code available.

Bundled fonts (Inter and Noto Sans SC) are distributed under the SIL Open Font License 1.1; see the license files in `src/assets/fonts/`. Third-party dependencies remain under their respective licenses.
