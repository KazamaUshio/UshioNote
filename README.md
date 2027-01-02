# UshioNote

A local-first Markdown knowledge base desktop application with a calm, neutral-gray document library, single-column editing and reading, and Chinese-friendly full-text search. Built with **Tauri 2 + React 19 + TypeScript + Vite** and the **Calm Technical** design system (ink palette).

## Highlights

- **Document Library** — A clean, neutral-gray overview with a "Continue writing" row, time and tag filters, sorting, a responsive card grid, and a side-peek note detail panel (summary, outline, copy path). The detail panel collapses automatically on narrow windows, and mobile widths use a left navigation drawer.
- **Single-column editor and reader** — Switch instantly between CodeMirror 6 source editing and a blog-style Markdown preview. `Ctrl+S` is the only write path and automatically ensures frontmatter (`title`, `created`, `tags`). The preview includes a right-hand outline (TOC) with click-to-jump and scroll-spy highlighting, `[[wiki links]]` that open the target note, relative note links (including cross-note anchors such as `note.md#section`), external links opened in the system browser, and local images served through the asset protocol.
- **Markdown note suggestions** — While editing, type `[[` to search notes by title, filename, or path and insert a `[[wiki link]]`; type `[text](` to complete relative `.md` link destinations. Suggestions exclude the current note and stay quiet inside frontmatter and fenced code blocks.
- **Full-text search** — `Ctrl/Cmd+K` opens the command palette (also available from the sidebar search box) for searching notes and folders or running actions. Chinese queries use SQLite FTS5 trigram indexes with a short-token `LIKE` fallback and title-hit ranking.
- **Calm Technical UI (ink palette)** — Vendored Calm Technical v0.18.0 design system in `vendor/design-system/` (locked by `design.lock.json`): monochrome ink accent, light theme by default with optional dark theme, self-hosted offline fonts (Inter, Noto Sans SC, Geist Mono), Calm icon set, responsive layouts down to 390px, and WCAG AA color tokens. Settings is a dedicated view rather than an overlay.
- **File watching and conflict protection** — External edits to `.md` files are indexed automatically. Clean open notes reload silently; dirty notes keep your buffer and show a "needs reload" prompt with an explicit reload action.
- **First-run onboarding** — Choose a knowledge base folder on first launch (suggests a folder on the first non-system fixed drive) and the app creates the local `.kb/` index automatically.
- **Backup and maintenance** — One-click backup of Markdown files plus an online SQLite backup, explicit index rebuild, and knowledge base relocation.
- **Markdown file association** — The Windows installer registers `.md` / `.markdown` files with UshioNote (also listed under "Open with" and Windows Default Apps). Double-clicking a Markdown file opens it in UshioNote: files inside the current knowledge base open directly, files elsewhere ask for confirmation before switching the knowledge base to their folder. A second launch forwards the file to the running window instead of opening a duplicate.
- **Clean in-place upgrades** — Upgrades silently uninstall the previous UshioNote version and reinstall into the existing install folder automatically, without prompting for a directory or leaving stale files behind.
- **Custom app icon** — A monochrome stacked-document mark shared across Windows, macOS, Linux, Android, and iOS icon sets.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd+S` | Save the current note (the only write path) |
| `Ctrl/Cmd+K` | Open the command palette and search |
| `Ctrl/Cmd+N` | Create a new note and start editing |
| `Esc` | Close the active dialog or panel |
| `Arrow keys` / `Enter` | Navigate and execute in the command palette |

In the editor, `[[` opens note suggestions for wiki links and `[text](` opens relative `.md` path suggestions; navigate with `ArrowUp` / `ArrowDown`, confirm with `Enter`, and dismiss with `Esc`.

Unsaved edits trigger a confirmation prompt before switching notes, creating a new note, or returning to the library.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Desktop shell | Tauri 2 (Rust), NSIS installer, WebView2 |
| Frontend | React 19 + TypeScript + Vite + Zustand + CodeMirror 6 |
| Rendering | markdown-it + markdown-it-anchor + highlight.js |
| Design system | Calm Technical v0.18.0 (vendored in `vendor/design-system/`, ink palette) |
| Data | Plain Markdown files + SQLite (bundled rusqlite, FTS5 trigram, WAL) |

## Data Layout

Every note is a normal Markdown file inside the knowledge base folder. The index is disposable and can be rebuilt at any time.

```text
<knowledge-base>/
├── note.md
└── .kb/
    └── index.db        # SQLite index: notes, notes_fts, note_tags, meta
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

## Building a Release

```bash
npm run tauri build
```

This produces an NSIS installer at `src-tauri/target/release/bundle/nsis/UshioNote_<version>_x64-setup.exe` (Windows x64). The installer bootstraps WebView2 when needed and does not ask for an install directory: upgrades silently uninstall the previous UshioNote version and replace it in place (reusing the previous location), and fresh installs go to `%LOCALAPPDATA%\UshioNote`. It also registers `.md` / `.markdown` file associations (`UshioNote.Markdown`), an "Open with" entry, and a Windows Default Apps capability entry. All user data lives inside the chosen knowledge base folder, so uninstalling or reinstalling the app never touches your notes.

## Backup and Restore

- **Backup** — Open Settings, choose **Backup knowledge base**, and select a destination folder. The backup contains:
  - all Markdown notes (excluding `.kb/`)
  - an online SQLite backup of `index.db`
  - `backup-info.json` with timestamp, file count, and version
- **Restore** — There is no separate restore wizard:
  1. Open Settings, choose **Change location**, and pick the backup folder as the new knowledge base (confirm the warning dialog).
  2. Choose **Rebuild index** to rescan all Markdown files and rebuild the search index.
  - The backup folder contains plain Markdown files, so it can also be opened directly as a knowledge base at any time.

## Project Structure

```text
src/                  React frontend (components, state, Markdown rendering, tests)
src-tauri/            Rust backend (commands, indexer, search, backup, watcher, icons)
vendor/design-system/ Vendored Calm Technical design system (tokens, CSS, behaviors, elements)
reviews/              Acceptance screenshots (3 viewports × light/dark) and check-design report
docs/archive/         UI design explorations, legacy prototypes, and app icon source SVG
scripts/              PowerShell helpers for local development on Windows
```

### Configuration and compatibility

- Application config is stored at `%APPDATA%/ushionote/config.json`.
- On upgrade from the legacy `personal-kb` name, UshioNote reads the legacy config directory and theme storage key as a fallback, so existing knowledge base locations and theme preferences are preserved.
- The legacy `PERSONAL_KB_ROOT` environment variable remains supported.

## Troubleshooting

- **The window does not open or WebView2 is missing** — Install the Microsoft Edge WebView2 Runtime; the installer also bootstraps it.
- **`tauri dev` reports port 1420 in use** — Stop any leftover Vite or Node processes from a previous run and retry.
- **A note was changed by an external tool** — UshioNote reloads clean notes automatically and prompts to reload dirty notes. Do not edit `.kb/index.db` by hand.

## Contributing

1. Fork the repository and create a feature branch.
2. Make your change and add tests where appropriate.
3. Run all four checks listed under **Testing**.
4. Open a pull request describing the problem and the fix.

## License

UshioNote is licensed under the **GNU General Public License v3.0 only** (`GPL-3.0-only`). See the [LICENSE](LICENSE) file for the full text.

GPL-3.0 is a strong copyleft license: you are free to use, study, share, and modify this software, but if you distribute modified versions or derivative works, you must license them under GPL-3.0 and make their corresponding source code available.

The vendored Calm Technical design system includes third-party notices in `vendor/design-system/THIRD-PARTY-NOTICES.md`. Its self-hosted fonts (Inter, Noto Sans SC, Geist Mono) are distributed under the SIL Open Font License 1.1; see `vendor/design-system/fonts/LICENSE-*.txt`. Other third-party dependencies remain under their respective licenses.
