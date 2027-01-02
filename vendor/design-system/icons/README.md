# Calm Technical Icons · icon v1 (v0.15.0; v0.15.5: 47 icons)

Design-system icon asset layer — **not a component**: the component count stays 54 (27 CSS + 25 `<ds-*>` + 2 patterns) and there is no `<ds-icon>` element.

## Source of truth & generated files

| File | Role |
|---|---|
| `icons/icons.json` | **Single source of truth** — 47 icons (38 Lucide 1.98.0 + 9 calm-technical original), grid 24, stroke 1.5, round cap/join, safe area 2..22, sizes 12/16/20/24 |
| `js/icons.mjs` | **Generated** zero-dependency ESM (Node/SSR + browser) — `ICON_NAMES`, `ICON_META`, `ICON_LIBRARY`, `icon()`, `iconSvg()` |
| `icons/icons.svg` | **Generated** inline-sprite catalog (`<symbol id="ds-icon-<name>">`) — inline the sprite and use `<use href="#ds-icon-<name>">`; never link it externally (`<use href="icons.svg#…">` is forbidden by DS-ICON-002) |
| `icons/LICENSE-lucide.txt` | Lucide 1.98.0 ISC license (plus the Feather MIT notice for icons derived from Feather) |

```bash
node scripts/build-icons.mjs            # write js/icons.mjs + icons/icons.svg
node scripts/build-icons.mjs --check    # read-only byte comparison (exit 1 when stale)
node scripts/build-icons.mjs --report   # catalog statistics
```

Never edit `js/icons.mjs` or `icons/icons.svg` by hand. Adding, removing or re-mapping icons (or bumping Lucide) requires an `icon-change` proposal (`ds_propose_change` kind `icon-change`) and a regenerated lock (`design.lock.json` role `icons-js`).

## API (`js/icons.mjs`)

```js
import { icon, iconSvg, ICON_NAMES, ICON_META, ICON_LIBRARY } from './js/icons.mjs';

// Browser DOM — returns a fresh SVGElement (does not insert it):
const node = icon('check', { size: 16, label: 'Saved', className: 'my-icon' });

// SSR / string / static snippets — pure function, runs in Node:
const svg = iconSvg('chevron-down');                    // decorative: aria-hidden="true" focusable="false"
const labelled = iconSvg('circle-alert', { size: 'lg', label: 'Sync failed' }); // role="img" + <title> + aria-label
```

- Sizes: `12 | 16 | 20 | 24` or `'xs' | 'sm' | 'md' | 'lg'` → class `ds-icon ds-icon--xs|sm|md|lg` (default `sm` = 16px). Any other size (including the deprecated 14) throws `RangeError`.
- Unknown icon name throws `Error('Unknown icon: …')`; calling `icon()` without a DOM throws `Error('icon() requires DOM; use iconSvg()')`.
- Decorative (no `label`): `aria-hidden="true" focusable="false"`. Semantic (`label`): `role="img"` + `aria-label` + `<title>` child. `label` / `className` are escaped in `iconSvg()` and set via DOM APIs in `icon()`.
- Fixed root attributes: `viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`.

## Usage rules (DS-ICON-001…005)

- Migrated components/snippets call `iconSvg()` or embed the generated canonical `<svg class="ds-icon ds-icon--…">` snippet. No hand-written bare `<svg>` literals (DS-ICON-001); `js/icons.mjs`, `scripts/build-icons.mjs`, `js/ds-components.iife.js`, `runtime/**` and `icons/**` are allowlisted.
- No `data:image/svg+xml`, no external `.svg` images/sprites, no icon fonts (DS-ICON-002).
- Sizes are only 12/16/20/24 via `--ds-icon-size-xs|sm|md|lg`; 14px is deprecated/forbidden (DS-ICON-003).
- Decorative icons are hidden from assistive tech; semantic icons need an accessible name; icon-only buttons/links need `aria-label`/`.ds-sr-only` text (DS-ICON-004).
- Literal `stroke-width` on markup `<svg>` must be `1.5`. Optical bolding (checkbox 3, copy-check 2) is done with component CSS `stroke-width` overrides — never written into the icon source (DS-ICON-005, warning).
- Rotate icons only with `transform`; no per-icon animations or infinite loops.
- Documented exceptions: CSS border/pseudo-element glyph icons in `css/components.css` (accordion/disclosure chevrons, timeline/steps checks, error `!`, time-picker `✓`) and the character glyphs in `js/behaviors.mjs` (internal controlled exception, v1 keeps `behaviors.mjs` as the unchanged base file).

## License

- Lucide 1.98.0 geometry: ISC — see `icons/LICENSE-lucide.txt` and `THIRD-PARTY-NOTICES.md`. No runtime npm dependency is added; Lucide is only a build-time geometry source for the 38 `source: "lucide"` icons.
- The 9 `source: "calm-technical"` icons (calendar, clock, copy, upload, circle-alert, circle-check, list, message-square, restore) keep the original Calm Technical geometry. v0.15.5 adds `square` (stop generation; Lucide 1.98.0 ISC `rect 18×18 rx 2`), `maximize` (window maximize; Lucide 1.98.0 ISC four corner brackets) and `restore` (window restore; Calm Technical original two overlapping window frames, distinct from `copy` — Lucide 1.98.0 has no `restore` icon, see Lucide issue #3258).
