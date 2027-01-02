/* ==========================================================================
 * Calm Technical · js/behaviors.mjs — optional zero-dependency behaviors
 * Shared components work without JS except: modal open/close, toast, tabs.
 * Auto-initializes on DOMContentLoaded when imported in a browser.
 *
 * API:
 *   initBehaviors(root?)            — bind tabs + modal triggers under root
 *   initTabs(root?)                 — bind [data-ds-tabs] tablists
 *   initModals(root?)               — bind [data-ds-modal-open] / [data-ds-modal-close]
 *   showToast(message, options?)    — bottom-right toast ({ tone: 'success'|'danger', timeout, title })
 *                                     success auto-dismisses after 2600ms; danger persists by default
 *                                     (timeout 0) until its close button / dismissToast() is used
 *   dismissToast(el)                — play the leave transition (.is-leaving) and remove the toast
 *   initFocusModality(root?)        — v0.6.0 pointer/keyboard modality on html[data-ds-focus-modality]
 *   initDataTables(root?)           — v0.6.0 DataTable sort / filter / paginate for table[data-ds-table]
 *   initStreamText(el, options?)    — v0.10.0+ streaming assistant text (Pattern ⑦ Streaming): rAF-batched
 *                                     pushDelta(text) queue + finish() / destroy(), built-in safe incremental
 *                                     Markdown v1 renderer (markdown: true | false | fn | { append, finish?, destroy? }),
 *                                     24px scroll-follow threshold with jump-to-bottom button, aria-live block
 *                                     announcements (>= 500ms apart), reduced-motion instant rendering.
 *                                     v0.11.0: time-driven pacing at STREAM_CHARS_PER_SECOND = 220 chars/s
 *                                     (rAF timestamp + fractional carry; ~3.7 chars/frame at 60fps,
 *                                     refresh-rate independent; backlog > 480 enters 8192 chars/frame
 *                                     catch-up, v0.11.1 hysteresis keeps catching up until pending drains);
 *                                     v0.11.1: strict headingBase typeof number integer 1–6, balanced
 *                                     parentheses in Markdown link URLs, exact followThreshold 0 semantics,
 *                                     destroy() restores host-owned status / clears helper-owned nodes;
 *                                     newly appended text fades opacity 0->1 (.ds-stream-fresh
 *                                     via --ds-duration-stream = 500ms, ease-out, new chars only;
 *                                     finish/destroy/reduce do not fade); scroll follow is eased per rAF
 *                                     (exponential approach tau 80ms, <=400ms settle, sub-pixel accumulator,
 *                                     single-flight scroll rAF) with a 400ms ease-out jump-to-bottom tween
 *                                     (reduce = instant). headingBase (default 1) remaps Markdown #..######
 *                                     to h<headingBase>..h6 (clamped; e.g. 2 for embedded replies so a
 *                                     page keeps a single h1). Scroll anchoring is disabled on the scroller
 *                                     via data-ds-stream-scroller + CSS overflow-anchor:none (ref-counted,
 *                                     restored on destroy); content root/host also set it.
 *                                     v0.13.0: built-in Markdown v1 adds GFM pipe tables (header / delimiter /
 *                                     data rows, alignment classes, \| escapes, inline formatting, row-by-row
 *                                     streaming; safe wrapper .ds-table-wrap.ds-stream-table-wrap + .ds-table.ds-stream-table).
 *                                     Not auto-initialized; call it explicitly (vanilla or React 19 ref/effect).
 *   initLabelSwap(el, options?)      — v0.17.0 Motion recipe ⑨ Label swap: Steady debounce (settle 250ms / dwell 500ms,
 *                                     read from --ds-motion-settle / --ds-motion-dwell; urgent bypass) + same-slot crossfade
 *                                     (out 120ms ease-in + in 180ms ease-out with 120ms delay; opacity only; .ds-swap /
 *                                     .ds-swap-layer + .is-leaving / .is-entering; reduced motion = instant).
 *                                     API: set(label, { urgent? }), flush(label?), getState(), destroy().
 *   initOdometer(el, options?)       — v0.17.0 Motion recipe ⑩ Odometer: per-digit vertical roll (translateY ±100% +
 *                                     opacity, 320ms via --ds-duration-slower / --ds-ease-out, zero overshoot, tabular-nums;
 *                                     only changed digits roll; first call / animate:false / length change / reduce = static).
 *                                     el gets .ds-odometer + aria-hidden="true" (pair with .ds-sr-only text or aria-label).
 *                                     API: set(text, { animate?, direction? }), getValue(), destroy().
 *   v0.18.0 motion helpers:
 *   initHighlightList(list, options?) — recipe ⑪ Highlight slide (pointer instant; keyboard Arrow/Home/End 120ms
 *                                     WAAPI translate; .ds-highlight-bar inside active .ds-highlight-item).
 *                                     API: select(indexOrItem, { animate?, focus?, source? }), getIndex(), refresh(), destroy().
 *   initSegmentSlide(el)             — recipe ⑫ Segmented indicator slide (opt-in data-ds-segmented-slide;
 *                                     injects .ds-segmented-thumb, 160ms translate; refresh(), destroy()).
 *   initFlipList(list, options?)     — recipe ⑰ List FLIP: run(mutate, { animate? }) glides existing rows 200ms
 *                                     (translateY) and fades new rows 100ms (opacity); reset/animate:false instant.
 *   initCollapseMotion(body, following, options?) — recipe ㉑ choreography: fade body 100ms -> instant layout
 *                                     (body.hidden) -> following translateY(+H→0) 180ms; expand reverses;
 *                                     no height/margin/scrollTop animation; API collapse/expand/toggle/setOpen/isOpen/destroy.
 *   initTextShimmer(el, options?)    — recipe ㉒ TextShimmer (runtime-only status text; wraps base + inert aria-hidden
 *                                     duplicate, .is-running plays 1500ms mask sweep; reduced hides decorative layer).
 *                                     API: setText(text), setRunning(on), destroy().
 *   showToast/dismissToast (v0.18.0 recipe ⑳) — duplicate tone/title/message pulses existing toast (.is-pulsing 160ms);
 *                                     visible stack depth classes .ds-toast--depth-1/2 (transform only, no height animation).
 *   initStreamText jump button (v0.18.0 recipe ⑲) — .ds-stream-jump toggles .is-visible (enter 180ms / exit 120ms,
 *                                     opacity + 4px translateY; display:none + display allow-discrete keeps it out of
 *                                     flow and focus order, @starting-style drives enter).
 *   initTabs (v0.18.0 recipe ⑬)      — injects .ds-tab-ink into selected tab and slides it 160ms translate.
 *
 * Motion v1 (v0.4.0): modal enter/exit + toast enter/exit are pure CSS transitions
 * (`@starting-style` + `transition-behavior: allow-discrete`, tokens --ds-duration-* /
 * --ds-ease-* / --ds-motion-*). JS only toggles `.is-leaving` and waits for the
 * transition to finish (with a 400ms fallback; prefers-reduced-motion => ~instant).
 *
 * Conventions (no inline styles, no raw colors — classes from css/components.css):
 *   Tabs:  <div class="ds-card" data-ds-tabs> <div class="ds-tabs" role="tablist">…</div>
 *   Modal: <dialog class="ds-modal" id="x">… <button data-ds-modal-close>…</button></dialog>
 *          <button data-ds-modal-open="x">Open</button>
 *   Theme: document.documentElement.dataset.dsTheme = 'light' | 'dark'
 * ========================================================================== */

function qsa(root, selector) {
  return Array.prototype.slice.call(root.querySelectorAll(selector));
}

/* --------------------------------------------------------------------------
 * v0.18.0 shared motion helpers (read tokens from computed style with safe fallbacks;
 * never touch inline styles — geometry choreography uses WAAPI transform / opacity only)
 * -------------------------------------------------------------------------- */
function readCssMs(el, name, fallback) {
  const doc = (el && el.ownerDocument) || (typeof document !== 'undefined' ? document : null);
  const win = (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : null);
  if (el && win && typeof win.getComputedStyle === 'function') {
    let raw = '';
    try {
      const cs = win.getComputedStyle(el);
      raw = cs && typeof cs.getPropertyValue === 'function' ? (cs.getPropertyValue(name) || '') : '';
    } catch (e) { raw = ''; }
    const m = /^(-?\d*\.?\d+)(ms|s)$/.exec(String(raw).trim());
    if (m) {
      const n = parseFloat(m[1]);
      return m[2] === 's' ? n * 1000 : n;
    }
  }
  return fallback;
}
function readCssEasing(el, name, fallback) {
  const doc = (el && el.ownerDocument) || (typeof document !== 'undefined' ? document : null);
  const win = (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : null);
  if (el && win && typeof win.getComputedStyle === 'function') {
    let raw = '';
    try {
      const cs = win.getComputedStyle(el);
      raw = cs && typeof cs.getPropertyValue === 'function' ? (cs.getPropertyValue(name) || '') : '';
    } catch (e) { raw = ''; }
    if (raw && raw.trim()) return raw.trim();
  }
  return fallback;
}
function docReduced(win) {
  try {
    return Boolean(win && typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { return false; }
}
function elementChildren(parent) {
  return Array.prototype.slice.call(parent.childNodes || []).filter((n) => n && n.nodeType === 1);
}

/** Tabs: role=tablist/tab/tabpanel, click + ArrowLeft/ArrowRight/Home/End. Disabled tabs (native disabled or aria-disabled="true") are skipped.
 *  v0.18.0 Motion recipe ⑬: injects .ds-tab-ink into the selected tab and slides it with WAAPI translate
 *  (160ms --ds-duration-tick / --ds-ease-out) on selection; initial render / reduce = instant placement. */
export function initTabs(root = document) {
  qsa(root, '[data-ds-tabs]').forEach((group) => {
    if (group.__dsTabsBound) return;
    const tabs = qsa(group, '[role="tab"]');
    if (!tabs.length) return;
    group.__dsTabsBound = true;
    const doc = group.ownerDocument || document;
    const win = doc.defaultView || (typeof window !== 'undefined' ? window : {});
    const tablist = group.querySelector('[role="tablist"]') || (group.classList && group.classList.contains('ds-tabs') ? group : null);
    let ink = null;
    if (tablist) {
      tablist.classList.add('ds-tabs--slide');
      ink = doc.createElement('span');
      ink.className = 'ds-tab-ink';
      ink.setAttribute('aria-hidden', 'true');
      const initial = tabs.find((t) => t.getAttribute('aria-selected') === 'true') || null;
      if (initial) initial.appendChild(ink);
    }
    const moveInk = (tab, animate) => {
      if (!ink || !tab) return;
      const prev = ink.parentNode;
      if (prev === tab) return;
      const canAnimate = Boolean(animate) && !docReduced(win) && typeof tab.appendChild === 'function' && typeof ink.animate === 'function' && typeof ink.getBoundingClientRect === 'function';
      const first = canAnimate && prev ? ink.getBoundingClientRect() : null;
      // v0.18.0 F-5a: an ink inside a disabled selected tab is hidden (display:none), so its rect is
      // zero — skip the slide and place the underline instantly on the new tab.
      const hadRect = Boolean(first && (first.width > 0 || first.height > 0));
      tab.appendChild(ink);
      if (!canAnimate || !hadRect) return;
      const last = ink.getBoundingClientRect();
      if (!last || (last.width === 0 && last.height === 0)) return;
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      ink.animate(
        [{ transform: 'translate(' + dx + 'px, ' + dy + 'px)' }, { transform: 'translate(0, 0)' }],
        { duration: readCssMs(ink, '--ds-duration-tick', 160), easing: readCssEasing(ink, '--ds-ease-out', 'cubic-bezier(0.16, 1, 0.3, 1)') }
      );
    };
    const off = (t) => t.disabled === true || t.getAttribute('aria-disabled') === 'true';
    const select = (tab, focus) => {
      if (off(tab)) return;
      const changed = tab.getAttribute('aria-selected') !== 'true';
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        const panel = doc.getElementById(t.getAttribute('aria-controls') || '');
        if (panel) panel.hidden = !on;
      });
      if (changed) moveInk(tab, true);
      if (focus) tab.focus();
    };
    const step = (from, dir) => {
      for (let i = 1; i <= tabs.length; i += 1) {
        const cand = tabs[(((from + dir * i) % tabs.length) + tabs.length) % tabs.length];
        if (!off(cand)) return cand;
      }
      return null;
    };
    tabs.forEach((tab, index) => {
      tab.tabIndex = off(tab) ? -1 : tab.hasAttribute('tabindex') ? tab.tabIndex : tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
      tab.addEventListener('click', () => off(tab) || select(tab, false));
      tab.addEventListener('keydown', (e) => {
        const next = e.key === 'ArrowRight' ? step(index, 1) : e.key === 'ArrowLeft' ? step(index, -1) : e.key === 'Home' ? tabs.find((t) => !off(t)) : e.key === 'End' ? tabs.slice().reverse().find((t) => !off(t)) : null;
        if (next) { e.preventDefault(); select(next, true); }
      });
    });
  });
}

function openDialog(id) {
  const dialog = document.getElementById(id);
  if (!dialog || typeof dialog.showModal !== 'function') return;
  if (!dialog.open) dialog.showModal();
}

/** Modals: native <dialog>; open via [data-ds-modal-open="id"], close via [data-ds-modal-close] or backdrop click. */
export function initModals(root = document) {
  qsa(root, '[data-ds-modal-open]').forEach((btn) => {
    btn.addEventListener('click', () => openDialog(btn.getAttribute('data-ds-modal-open')));
  });
  qsa(root, 'dialog.ds-modal').forEach((dialog) => {
    if (dialog.dataset.dsBound === '1') return;
    dialog.dataset.dsBound = '1';
    qsa(dialog, '[data-ds-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (dialog.open) dialog.close();
      });
    });
    dialog.addEventListener('click', (e) => {
      if (e.target !== dialog) return;
      // Only clicks outside the dialog box (on the backdrop) close it; clicks on its own padding do not.
      const r = dialog.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) dialog.close();
    });
  });
}

const toastPulseTimers = new WeakMap();
const toastDismissTimers = new WeakMap();

function scheduleToastDismiss(el, timeout) {
  const prev = toastDismissTimers.get(el);
  if (prev) clearTimeout(prev);
  if (!(timeout > 0)) { toastDismissTimers.delete(el); return; }
  const id = setTimeout(() => {
    toastDismissTimers.delete(el);
    dismissToast(el);
  }, timeout);
  toastDismissTimers.set(el, id);
}

/** v0.18.0 Motion recipe ⑳: sync visual stack depth classes (newest = depth 0, older = 1/2).
 *  Older toasts get .ds-toast--depth-1/2 (translateY + scale, transform only; no height animation). */
function syncToastStack(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const live = Array.prototype.slice.call(root.querySelectorAll('.ds-toast:not(.is-leaving)'));
  live.forEach((el, idx) => {
    const depth = live.length - 1 - idx;
    el.classList.toggle('ds-toast--depth-1', depth === 1);
    el.classList.toggle('ds-toast--depth-2', depth === 2);
  });
}

function pulseToast(el) {
  if (!el || !el.classList) return;
  const prev = toastPulseTimers.get(el);
  if (prev) { clearTimeout(prev); toastPulseTimers.delete(el); }
  el.classList.remove('is-pulsing');
  void el.offsetWidth;
  el.classList.add('is-pulsing');
  const timer = setTimeout(() => {
    toastPulseTimers.delete(el);
    if (el.classList) el.classList.remove('is-pulsing');
  }, 200);
  toastPulseTimers.set(el, timer);
}

/** Toast leave: add .is-leaving (css/components.css runs the 120ms exit), remove after transitionend or 400ms fallback. */
export function dismissToast(el) {
  if (!el || typeof el.remove !== 'function' || !el.isConnected) return;
  if (el.classList.contains('is-leaving')) return;
  const root = el.parentNode;
  const pendingDismiss = toastDismissTimers.get(el);
  if (pendingDismiss) { clearTimeout(pendingDismiss); toastDismissTimers.delete(el); }
  el.classList.add('is-leaving');
  syncToastStack(root);
  let done = false;
  const finish = (e) => {
    // Only the toast's own opacity / transform transition ends the leave; ignore bubbled events
    // from children (e.g. the close button's hover color transition) and unrelated properties.
    if (e && (e.target !== el || (e.propertyName !== 'opacity' && e.propertyName !== 'transform'))) return;
    if (done) return;
    done = true;
    el.remove();
    syncToastStack(root);
  };
  el.addEventListener('transitionend', finish);
  setTimeout(() => finish(), 400);
}

/** Toast: non-blocking feedback; max 3 visible; class-based (no inline styles).
 *  success auto-dismisses after 2600ms; danger stays (timeout 0) until closed / dismissed.
 *  Every toast has a close button (.ds-toast-close, aria-label="关闭通知").
 *  v0.18.0 Motion recipe ⑳: toasts share one grid cell and stack with depth classes (newest on top);
 *  re-triggering an identical tone/title/message toast while it is still visible pulses it (.is-pulsing,
 *  160ms scale 1→1.02→1) instead of adding a duplicate. */
export function showToast(message, options = {}) {
  const tone = options.tone === 'danger' ? 'danger' : 'success';
  const timeout = typeof options.timeout === 'number' ? options.timeout : (tone === 'danger' ? 0 : 2600);
  const plain = String(message == null ? '' : message);
  const titleText = options.title ? String(options.title) : '';
  const toastKey = JSON.stringify([tone, titleText, plain]);
  let root = options.root || document.querySelector('.ds-toast-root');
  if (!root) {
    root = document.createElement('div');
    root.className = 'ds-toast-root';
    root.setAttribute('aria-live', 'polite');
    root.setAttribute('aria-atomic', 'false');
    document.body.appendChild(root);
  }
  const liveToasts = () => Array.prototype.slice.call(root.querySelectorAll('.ds-toast:not(.is-leaving)'));
  const existing = liveToasts().find((n) => n.getAttribute('data-ds-toast-key') === toastKey);
  if (existing) {
    pulseToast(existing);
    scheduleToastDismiss(existing, timeout);
    return existing;
  }
  const el = document.createElement('div');
  el.className = 'ds-toast' + (tone === 'danger' ? ' ds-toast--danger' : '');
  el.setAttribute('role', tone === 'danger' ? 'alert' : 'status');
  el.setAttribute('data-ds-toast-key', toastKey);

  const icon = document.createElement('span');
  icon.className = 'ds-toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = tone === 'danger' ? '!' : '✓';

  const text = document.createElement('div');
  text.className = 'ds-toast-content';
  if (options.title) {
    const title = document.createElement('div');
    title.className = 'ds-toast-title';
    title.textContent = String(options.title);
    text.appendChild(title);
  }
  const msg = document.createElement('div');
  msg.textContent = plain;
  text.appendChild(msg);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'ds-toast-close';
  close.setAttribute('aria-label', '关闭通知');
  const glyph = document.createElement('span');
  glyph.setAttribute('aria-hidden', 'true');
  glyph.textContent = '×';
  close.appendChild(glyph);
  close.addEventListener('click', () => dismissToast(el));

  el.appendChild(icon);
  el.appendChild(text);
  el.appendChild(close);
  root.appendChild(el);
  syncToastStack(root);
  while (liveToasts().length > 3) dismissToast(liveToasts()[0]);
  syncToastStack(root);
  scheduleToastDismiss(el, timeout);
  return el;
}

/* --------------------------------------------------------------------------
 * v0.6.0: focus modality (pointer vs keyboard) + DataTable (sort / filter / paginate)
 * -------------------------------------------------------------------------- */
const _modalityDocs = new WeakSet();

/** Track input modality on <html data-ds-focus-modality="pointer|keyboard">.
 *  Pointer down => pointer (suppress :focus-visible ring in base.css; inputs keep accent border).
 *  Tab / Shift+Tab => keyboard (restore the 2px accent focus ring). No attribute before first interaction
 *  keeps the legacy behavior, so projects without behaviors.mjs are unaffected. */
export function initFocusModality(root = document) {
  const doc = root.ownerDocument || root;
  const html = doc.documentElement;
  if (!html || _modalityDocs.has(doc)) return;
  _modalityDocs.add(doc);
  doc.addEventListener('pointerdown', () => {
    html.dataset.dsFocusModality = 'pointer';
  }, true);
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') html.dataset.dsFocusModality = 'keyboard';
  }, true);
}

/** DataTable: progressive enhancement for <table class="ds-table" data-ds-table data-page-size="10">.
 *  - Sortable headers: <th scope="col" data-sort="text|number|date"> (click cycles asc -> desc -> off; aria-sort updated)
 *  - Optional filter: <input data-ds-table-filter> inside the same [data-ds-table-region] (or .ds-table-wrap parent)
 *  - Optional pagination: data-page-size="N" renders .ds-table-pager (prev / status / next) after the table wrap */
export function initDataTables(root = document) {
  qsa(root, 'table[data-ds-table]').forEach((table) => {
    if (table.dataset.dsTableBound === '1') return;
    const tbody = table.tBodies[0];
    if (!tbody) return;
    table.dataset.dsTableBound = '1';
    const region = table.closest('[data-ds-table-region]') || table.closest('.ds-table-wrap')?.parentElement || table.parentElement;
    const headerRow = table.tHead && table.tHead.rows[0];
    const headers = headerRow ? Array.from(headerRow.cells) : [];
    const rows = Array.from(tbody.rows).filter((r) => !r.classList.contains('ds-table-empty-row'));
    rows.forEach((r, i) => { r.dataset.dsIndex = String(i); });
    const pageSize = Math.max(0, parseInt(table.getAttribute('data-page-size') || '0', 10) || 0);
    const filterInput = region ? region.querySelector('[data-ds-table-filter]') : null;
    let sortIndex = null;
    let sortDir = null;
    let page = 1;

    const emptyRow = document.createElement('tr');
    emptyRow.className = 'ds-table-empty-row';
    const emptyCell = document.createElement('td');
    emptyCell.colSpan = Math.max(1, headers.length);
    emptyRow.appendChild(emptyCell);

    const pager = document.createElement('div');
    pager.className = 'ds-table-pager';
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'ds-btn ds-btn--ghost ds-btn--sm';
    prevBtn.textContent = '上一页';
    prevBtn.setAttribute('data-ds-page', 'prev');
    const info = document.createElement('span');
    info.className = 'ds-table-page-info';
    info.setAttribute('aria-live', 'polite');
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'ds-btn ds-btn--ghost ds-btn--sm';
    nextBtn.textContent = '下一页';
    nextBtn.setAttribute('data-ds-page', 'next');
    pager.append(prevBtn, info, nextBtn);
    if (pageSize > 0 && region) {
      const wrap = table.closest('.ds-table-wrap');
      if (wrap && wrap.parentElement === region) wrap.after(pager); else region.appendChild(pager);
      prevBtn.addEventListener('click', () => { if (page > 1) { page -= 1; render(); } });
      nextBtn.addEventListener('click', () => { page += 1; render(); });
    } else {
      pager.hidden = true;
      if (region) region.appendChild(pager);
    }

    const sortButtons = [];
    headers.forEach((th, index) => {
      const type = th.getAttribute('data-sort');
      if (!type) return;
      const label = th.textContent.trim();
      th.textContent = '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ds-table-sort';
      const text = document.createElement('span');
      text.textContent = label;
      const icon = document.createElement('span');
      icon.className = 'ds-table-sort-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '↕';
      btn.append(text, icon);
      btn.addEventListener('click', () => {
        if (sortIndex !== index) { sortIndex = index; sortDir = 'asc'; }
        else if (sortDir === 'asc') sortDir = 'desc';
        else { sortIndex = null; sortDir = null; }
        page = 1;
        render();
      });
      th.appendChild(btn);
      sortButtons.push({ th, btn, icon, index, type });
    });

    const compare = (a, b, type) => {
      const ta = (a.cells[sortIndex]?.textContent || '').trim();
      const tb = (b.cells[sortIndex]?.textContent || '').trim();
      let d = 0;
      if (type === 'number') d = (parseFloat(ta.replace(/[^0-9.eE+-]/g, '')) || 0) - (parseFloat(tb.replace(/[^0-9.eE+-]/g, '')) || 0);
      else if (type === 'date') d = (Date.parse(ta) || 0) - (Date.parse(tb) || 0);
      else d = ta.localeCompare(tb, 'zh-CN', { numeric: true, sensitivity: 'base' });
      if (d === 0) return Number(a.dataset.dsIndex) - Number(b.dataset.dsIndex);
      return sortDir === 'desc' ? -d : d;
    };

    function render() {
      const active = sortButtons.find((s) => s.index === sortIndex);
      for (const s of sortButtons) {
        const on = s.index === sortIndex && sortDir;
        s.th.setAttribute('aria-sort', on ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
        s.icon.textContent = on ? (sortDir === 'asc' ? '↑' : '↓') : '↕';
        s.btn.classList.toggle('is-sorted', Boolean(on));
      }
      const sorted = sortIndex == null ? rows.slice().sort((a, b) => Number(a.dataset.dsIndex) - Number(b.dataset.dsIndex)) : rows.slice().sort((a, b) => compare(a, b, active ? active.type : 'text'));
      const query = filterInput ? filterInput.value.trim().toLowerCase() : '';
      const matched = sorted.filter((r) => !query || r.textContent.toLowerCase().includes(query));
      const total = matched.length;
      const pages = pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1;
      if (page > pages) page = pages;
      if (page < 1) page = 1;
      const start = pageSize > 0 ? (page - 1) * pageSize : 0;
      const end = pageSize > 0 ? start + pageSize : total;
      sorted.forEach((r) => {
        const i = matched.indexOf(r);
        r.hidden = i < 0 || (pageSize > 0 && (i < start || i >= end));
        tbody.appendChild(r);
      });
      if (total === 0) {
        emptyCell.textContent = query ? '没有匹配的行' : '暂无数据';
        tbody.appendChild(emptyRow);
      } else if (emptyRow.parentNode) {
        emptyRow.remove();
      }
      info.textContent = `第 ${page} / ${pages} 页 · 共 ${total} 条`;
      prevBtn.disabled = page <= 1;
      nextBtn.disabled = page >= pages;
    }

    if (filterInput) filterInput.addEventListener('input', () => { page = 1; render(); });
    render();
  });
}

/* --------------------------------------------------------------------------
 * v0.10.0: streaming content (Pattern ⑦ Streaming) — initStreamText(root, options)
 *
 * Queue / pacing (constants):
 *   - pushDelta(text) only appends to the pending string (O(1) amortized) and schedules one rAF.
 *   - v0.11.0: time-driven pacing at STREAM_CHARS_PER_SECOND (220 chars/s) using the rAF timestamp and a
 *     fractional carry (first frame uses a 16.7ms baseline; ~3.7 chars/frame at 60fps, refresh-rate
 *     independent; at least 1 char per frame while pending). When pending exceeds
 *     STREAM_BACKLOG_CATCHUP_THRESHOLD (480) chars the frame budget jumps to
 *     STREAM_CATCHUP_CHARS_PER_FRAME (8192) chars/frame (catch-up).
 *   - v0.11.1 catch-up hysteresis: once catch-up starts it stays at 8192 chars/frame until pending is
 *     fully drained (so an 8600-char burst finishes in 2 frames instead of a ~1.9s 220cps tail); regular
 *     <=480-char backlogs still use 220 chars/s; reduce / finish unchanged.
 *   - finish() synchronously flushes the remaining queue + finalizes the renderer (no trailing animation).
 *   - prefers-reduced-motion: reduce => every pushDelta renders synchronously (no rAF pacing).
 *   - No per-character timers, no full re-render per chunk: the built-in Markdown renderer keeps closed
 *     block DOM nodes and only updates the currently open block in place.
 *
 * aria-live: a dedicated .ds-sr-only[aria-live=polite] region (outside the aria-busy content root) is
 *   updated only at block boundaries and at most once per STREAM_ANNOUNCE_INTERVAL_MS (500ms); each
 *   update is capped at STREAM_ANNOUNCE_MAX_CHARS (400) chars. finish() announces doneAnnouncement
 *   (default '生成完成'; pass '' to clear silently).
 *
 * Scroll follow (v0.10.1 eased, rAF only — never CSS scroll-behavior:smooth): distance from bottom
 *   <= followThreshold (default 24px) => following (exact; v0.11.1 followThreshold: 0 follows only at
 *   dist 0, internal epsilons never widen the threshold). While following, each rAF approaches the bottom
 *   exponentially (STREAM_SCROLL_FOLLOW_TAU_MS = 80ms time constant, ~19% of the gap per 60fps frame)
 *   and snaps once within STREAM_SCROLL_EPS (0.5px) or after the target stays still for
 *   STREAM_SCROLL_SETTLE_MS (400ms), so growth stops with final distance <= 1px within 400ms.
 *   The fractional position is accumulated across frames because DPR 1 scrollTop is integer-quantized;
 *   a small alpha*gap never snaps the whole remaining gap (it would stall or jump at high refresh).
 *   At most one scroll rAF is pending (single-flight; only the rAF wrapper clears scrollRafId).
 *   Browser scroll anchoring is disabled on the scroller (data-ds-stream-scroller + CSS
 *   overflow-anchor:none, ref-counted and removed/restored on destroy) and on .ds-stream /
 *   .ds-stream-content, so content growth never rewrites scrollTop and is never misread as a user scroll.
 *   User scroll > threshold cancels easing immediately and detaches (never steals scrollTop);
 *   programmatic writes are tracked (STREAM_PROGRAMMATIC_EPS) so they are not misread as user scroll.
 *   Jump button / scrollToBottom() ease to the bottom over STREAM_JUMP_DURATION_MS (400ms) with
 *   cubic-bezier(0.16, 1, 0.3, 1) and restore following on completion; a user scroll cancels the
 *   jump; reduce jumps instantly. finish() snaps when following / jumping, and keeps detached position.
 *
 * Fresh-text fade (v0.11.0): only newly appended text runs are wrapped in <span class="ds-stream-fresh">
 *   (one-shot 500ms opacity-only keyframes ds-stream-in via --ds-duration-stream in css/components.css;
 *   spans are unwrapped on animationend, finish(), destroy()). Old text is never re-faded, closed blocks
 *   keep node identity, textContent / getText() are unchanged, and reduce never creates fresh spans.
 *
 * Custom renderer contract (options.markdown):
 *   - true (default): built-in safe incremental Markdown v1 renderer.
 *   - false: plain text (white-space: pre-wrap; overflow-wrap: anywhere), appended in plain text nodes /
 *     fresh spans (no Markdown parsing).
 *   - object { append(deltaText, ctx), finish?(), destroy?() }: block-level incremental contract. The
 *     helper calls append() only with newly applied text (append-only stream). The renderer owns the
 *     DOM inside root and MUST keep closed block nodes (update only the open block / tail); then node
 *     identity and stable scrolling are preserved.
 *   - function (fullText, root, ctx): full-render callback called once per applied frame/batch (and on
 *     finish) with the complete text so far. This is NOT incremental — the helper does not clear root,
 *     but the callback runs every frame, so node stability / 60fps are up to the callback (prefer the
 *     built-in renderer or the { append } contract).
 *
 * Built-in Markdown v1 subset (headingBase option, strict integer 1–6, default 1; strings / non-numbers /
 *   out-of-range values fall back to 1; e.g. 2 maps # -> h2 and clamps at h6):
 *   paragraphs, headings h1–h6, unordered / ordered lists (basic nesting),
 *   **bold**, *italic*, `inline code`, fenced code blocks (``` / ~~~, optional language label as plain
 *   text, no highlighting), blockquotes, GFM pipe tables (v0.13.0: header row with at least one
 *   unescaped `|` + delimiter row of :?-+:? cells matching the header column count, data rows while a
 *   line contains an unescaped `|` (a line starting with `|` is always a data row; a block-start line such
 *   as heading / list / quote / fence ends the table and is parsed normally); CRLF (\r\n) input is
 *   normalized like LF; cells split on unescaped `|`, trimmed, \| unescaped to literal `|`
 *   including inside inline code; inline bold / italic / code / safe links; fewer cells pad empty <td>,
 *   extra cells ignored; header-only / header+delimiter at EOF supported; tables can interrupt a
 *   paragraph using its last line as the header), links [label](url) with balanced parentheses in URLs
 *   (up to STREAM_LINK_MAX_SCAN chars; only http/https/mailto/relative URLs, safe protocols unchanged).
 *   GFM table DOM: .ds-table-wrap.ds-stream-table-wrap[role=region][aria-label="Markdown 表格"][tabindex=0]
 *   > table.ds-table.ds-stream-table > thead > tr > th[scope=col].ds-stream-align-left|center|right
 *   + tbody > tr > td.ds-stream-align-left|center|right; data rows append row by row (incomplete row
 *   buffered until newline / finish), new cells may wrap .ds-stream-fresh, table text commits to
 *   aria-live at table end.
 *   NOT supported: math, raw HTML (always shown as literal text), images (raw syntax kept as
 *   text), syntax highlighting, tool cards / reasoning blocks. All DOM is built with createElement /
 *   textContent (never innerHTML), so < > & " are escaped / inert. An unclosed fence opens a <pre><code>
 *   block as soon as ``` appears and appends lines stably; unclosed emphasis stays literal text and
 *   updates in place when it closes (same block node, no whole-message rebuild).
 * -------------------------------------------------------------------------- */
const STREAM_FOLLOW_THRESHOLD = 24;
const STREAM_CHARS_PER_SECOND = 220; // time-driven pacing (~3.7 chars/frame at 60fps, refresh-rate independent)
const STREAM_BACKLOG_CATCHUP_THRESHOLD = 480;
const STREAM_CATCHUP_CHARS_PER_FRAME = 8192;
const STREAM_ANNOUNCE_MIN_INTERVAL_MS = 500;
const STREAM_ANNOUNCE_MAX_CHARS = 400;
// v0.10.1 · smooth scroll follow + jump-to-bottom easing (rAF, never CSS scroll-behavior:smooth):
//  - auto-follow approaches the bottom with an exponential ease in a continuous sub-pixel accumulator
//    (time constant 80ms; per 60fps frame ~19% of the remaining gap) and snaps only when within
//    STREAM_SCROLL_EPS or after the target stays still for STREAM_SCROLL_SETTLE_MS (400ms, final dist 0).
//    Under reduce it jumps instantly. User wheel/scroll away > threshold cancels the easing immediately.
//  - scroll anchoring is disabled via [data-ds-stream-scroller] + .ds-stream/.ds-stream-content
//    { overflow-anchor: none }; the attribute is ref-counted and restored on destroy.
//  - jump button / scrollToBottom(): 400ms cubic-bezier(0.16, 1, 0.3, 1) (--ds-ease-out) tween from
//    the current scrollTop to the bottom; a user scroll up cancels it; reduce jumps instantly.
const STREAM_SCROLL_FOLLOW_TAU_MS = 80;
const STREAM_SCROLL_SETTLE_MS = 400;
const STREAM_SCROLL_EPS = 0.5;
const STREAM_JUMP_DURATION_MS = 400;
const STREAM_JUMP_BEZIER = [0.16, 1, 0.3, 1];
const STREAM_PROGRAMMATIC_EPS = 0.75;
const STREAM_SCROLLER_ANCHOR_ATTR = 'data-ds-stream-scroller';
// Multiple stream instances (e.g. replaying one conversation) can share a scroller; keep the
// overflow-anchor suppression attribute reference-counted and restore the author's state on destroy.
const streamScrollerRefs = new WeakMap();
const STREAM_FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const STREAM_FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const STREAM_HEADING_RE = /^(#{1,6})[ \t]+(.*)$/;
const STREAM_LIST_RE = /^([ \t]*)([-*+]|\d+[.)])[ \t]+(.*)$/;
const STREAM_QUOTE_RE = /^ {0,3}>[ \t]?(.*)$/;
// v0.11.1: bound balanced-parentheses URL scanning (balanced () in link URLs, safe linear work).
const STREAM_LINK_MAX_SCAN = 4096;

function streamLangFromInfo(info) {
  const m = /^[A-Za-z0-9_+#.-]{1,24}/.exec(String(info || '').trim());
  return m ? m[0] : '';
}

function streamSafeUrl(raw) {
  const url = String(raw || '').trim();
  if (!url || /[\u0000-\u001f\u007f]/.test(url)) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) return /^(https?:|mailto:)/i.test(url);
  return !url.startsWith('//');
}

/** Find the matching ')' for a Markdown link destination starting after '('. Supports balanced
 *  parentheses (e.g. https://en.wikipedia.org/wiki/Foo_(bar)); rejects whitespace and bounds the scan
 *  to STREAM_LINK_MAX_SCAN chars so adversarial unclosed input stays linear. Returns -1 if not found. */
function streamLinkUrlEnd(text, start) {
  const limit = Math.min(text.length, start + STREAM_LINK_MAX_SCAN);
  let depth = 0;
  for (let k = start; k < limit; k += 1) {
    const ch = text[k];
    if (ch === '(') { depth += 1; continue; }
    if (ch === ')') {
      if (depth === 0) return k;
      depth -= 1;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f') return -1;
  }
  return -1;
}

/** True if text[idx] is a '|' not escaped by an odd number of preceding backslashes. */
function streamPipeUnescapedAt(text, idx) {
  let bs = 0;
  for (let k = idx - 1; k >= 0 && text[k] === '\\'; k -= 1) bs += 1;
  return bs % 2 === 0;
}

/** Split a GFM pipe-table row (header / data) into trimmed cell strings.
 *  Returns null when the line contains no unescaped '|' (ordinary text). Supports optional leading /
 *  trailing pipes and empty cells; `\|` stays inside its cell (unescaped later by streamTableCellText). */
function streamSplitTableRow(line) {
  const raw = [];
  let start = 0;
  let pipes = 0;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '|' && streamPipeUnescapedAt(line, i)) {
      raw.push(line.slice(start, i));
      start = i + 1;
      pipes += 1;
    }
  }
  if (!pipes) return null;
  raw.push(line.slice(start));
  const leadTrim = line.replace(/^[ \t]+/, '');
  const trailTrim = line.replace(/[ \t]+$/, '');
  const leading = leadTrim.startsWith('|');
  const trailing = trailTrim.endsWith('|') && streamPipeUnescapedAt(trailTrim, trailTrim.length - 1);
  let cells = raw;
  if (leading) cells = cells.slice(1);
  if (trailing && cells.length) cells = cells.slice(0, cells.length - 1);
  return cells.map((c) => c.trim());
}

/** Parse a GFM delimiter row (`:?-+:?` cells, optional leading / trailing pipes). Returns an array of
 *  'left' | 'center' | 'right' alignments, or null when the line is not a valid delimiter row. */
function streamParseTableDelimiter(line) {
  if (!/^[ \t|:\-]+$/.test(line)) return null;
  let raw = line.split('|');
  const leadTrim = line.replace(/^[ \t]+/, '');
  const trailTrim = line.replace(/[ \t]+$/, '');
  if (leadTrim.startsWith('|')) raw = raw.slice(1);
  if (trailTrim.endsWith('|') && raw.length) raw = raw.slice(0, raw.length - 1);
  if (!raw.length) return null;
  const aligns = [];
  for (const part of raw) {
    const cell = part.trim();
    if (!/^:?-+:?$/.test(cell)) return null;
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    aligns.push(left && right ? 'center' : right ? 'right' : 'left');
  }
  return aligns;
}

/** Unescape Markdown table cell `\|` to a literal '|' (also inside inline code). */
function streamTableCellText(cell) {
  return String(cell == null ? '' : cell).replace(/\\\|/g, '|');
}

/** CSS cubic-bezier(x1,y1,x2,y2) evaluated at progress x (0..1) — used for the jump-to-bottom tween. */
function streamCubicBezier(x, x1, y1, x2, y2) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  let t = x;
  for (let i = 0; i < 8; i += 1) {
    const err = sampleX(t) - x;
    if (Math.abs(err) < 1e-5) return sampleY(t);
    const d = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  let lo = 0;
  let hi = 1;
  t = x;
  for (let i = 0; i < 24; i += 1) {
    const xt = sampleX(t);
    if (Math.abs(xt - x) < 1e-5) break;
    if (xt < x) lo = t; else hi = t;
    t = (lo + hi) / 2;
  }
  return sampleY(t);
}

/** Length of the longest prefix of `text` whose inline parse cannot change when more chars are appended
 *  (i.e. everything before the earliest still-unclosed `code` / **bold** / *italic* / [link](url) / ![img](url)).
 *  v0.10.1: lets the inline writer keep already-rendered DOM untouched and re-render only the unstable tail. */
function streamInlineStableLength(text) {
  const n = text.length;
  let i = 0;
  while (i < n) {
    const ch = text[i];
    if (ch === '`') {
      const j = text.indexOf('`', i + 1);
      if (j > i + 1) { i = j + 1; continue; }
      return i;
    }
    if (ch === '!' && text[i + 1] === '[') {
      const m = /^!\[([^\]]*)\]\(([^)\s]*)\)/.exec(text.slice(i));
      if (m) { i += m[0].length; continue; }
      return i;
    }
    if (ch === '!' && i === n - 1) return i;
    if (ch === '[') {
      const labelEnd = text.indexOf(']', i + 1);
      if (labelEnd < 0) return i; // '[label' may still become a link when '](url)' arrives
      if (labelEnd === i + 1) { i += 1; continue; } // empty label: never a link
      const after = text[labelEnd + 1];
      if (after === undefined) return i; // '[label]' at end may still get '(url)'
      if (after === '(') {
        const urlEnd = streamLinkUrlEnd(text, labelEnd + 2);
        if (urlEnd < 0) return i; // waiting for matching ')' (balanced parentheses supported)
        if (urlEnd > labelEnd + 2) {
          const url = text.slice(labelEnd + 2, urlEnd).trim();
          if (url && !/\s/.test(url)) { i = urlEnd + 1; continue; }
        }
        i += 1;
        continue;
      }
      i += 1; // ']' is followed by a fixed non-'(' char: literal
      continue;
    }
    if (ch === '*' && text[i + 1] === '*') {
      const j = text.indexOf('**', i + 2);
      if (j > i + 2) { i = j + 2; continue; }
      return i;
    }
    if (ch === '*') {
      let j = -1;
      for (let k = i + 1; k < n; k += 1) {
        if (text[k] !== '*') continue;
        if (text[k + 1] === '*') { k += 1; continue; }
        if (k > i + 1) { j = k; break; }
      }
      if (j > i + 1) { i = j + 1; continue; }
      return i;
    }
    i += 1;
  }
  return n;
}

/** Internal: safe incremental Markdown v1 renderer. Returns { feed(text, fresh), finish() }. */
function createStreamMarkdown(doc, root, getCaret, onBlockCommit, headingBase = 1) {
  const el = (tag, cls) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    return n;
  };
  const mount = (node) => {
    const caret = getCaret();
    if (caret && caret.parentNode === root) root.insertBefore(node, caret);
    else root.appendChild(node);
  };

  let tail = '';
  let block = null;

  // ---------- inline formatting (text nodes only; never innerHTML) ----------
  function parseInline(text, parent, depth) {
    let buf = '';
    const flush = () => { if (buf) { parent.appendChild(doc.createTextNode(buf)); buf = ''; } };
    let i = 0;
    const n = text.length;
    while (i < n) {
      const ch = text[i];
      if (ch === '`') {
        const j = text.indexOf('`', i + 1);
        if (j > i + 1) {
          flush();
          const code = el('code', 'ds-stream-inline-code');
          code.textContent = text.slice(i + 1, j);
          parent.appendChild(code);
          i = j + 1;
          continue;
        }
        buf += ch; i += 1; continue;
      }
      if (ch === '!' && text[i + 1] === '[') {
        // Images are not supported: keep a well-formed ![alt](url) as literal text.
        const m = /^!\[([^\]]*)\]\(([^)\s]*)\)/.exec(text.slice(i));
        if (m) { buf += m[0]; i += m[0].length; continue; }
        buf += ch; i += 1; continue;
      }
      if (ch === '[') {
        const labelEnd = text.indexOf(']', i + 1);
        if (labelEnd > i + 1 && text[labelEnd + 1] === '(') {
          const urlEnd = streamLinkUrlEnd(text, labelEnd + 2);
          if (urlEnd > labelEnd + 2) {
            const label = text.slice(i + 1, labelEnd);
            const url = text.slice(labelEnd + 2, urlEnd).trim();
            if (label && url && !/\s/.test(url)) {
              if (streamSafeUrl(url)) {
                flush();
                const a = el('a', 'ds-stream-link');
                a.setAttribute('href', url);
                a.setAttribute('target', '_blank');
                a.setAttribute('rel', 'noopener noreferrer nofollow');
                if (depth < 4) parseInline(label, a, depth + 1); else a.textContent = label;
                parent.appendChild(a);
                i = urlEnd + 1;
                continue;
              }
              // Unsafe URLs (javascript:, data:, …) stay literal text — never become links.
              buf += text.slice(i, urlEnd + 1);
              i = urlEnd + 1;
              continue;
            }
          }
        }
        buf += ch; i += 1; continue;
      }
      if (ch === '*' && text[i + 1] === '*') {
        const j = text.indexOf('**', i + 2);
        if (j > i + 2) {
          flush();
          const strong = el('strong', 'ds-stream-strong');
          const inner = text.slice(i + 2, j);
          if (depth < 4) parseInline(inner, strong, depth + 1); else strong.textContent = inner;
          parent.appendChild(strong);
          i = j + 2;
          continue;
        }
        // Unclosed ** stays literal until its closing marker arrives.
        buf += ch; i += 1; continue;
      }
      if (ch === '*') {
        let j = -1;
        for (let k = i + 1; k < n; k += 1) {
          if (text[k] !== '*') continue;
          if (text[k + 1] === '*') { k += 1; continue; }
          if (k > i + 1) { j = k; break; }
        }
        if (j > i + 1) {
          flush();
          const em = el('em', 'ds-stream-em');
          const inner = text.slice(i + 1, j);
          if (depth < 4) parseInline(inner, em, depth + 1); else em.textContent = inner;
          parent.appendChild(em);
          i = j + 1;
          continue;
        }
        buf += ch; i += 1; continue;
      }
      buf += ch; i += 1;
    }
    flush();
  }
  // ---------- fresh-text fade support (v0.10.1): only newly appended visible text gets .ds-stream-fresh ----------
  // Wrap the text-node runs marked by `flags` (one boolean per visible char, in document order) inside
  // <span class="ds-stream-fresh">; non-fresh runs stay as plain text nodes. textContent is unchanged.
  function applyFreshToFragment(frag, flags, cursor) {
    const textNodes = [];
    const walk = (node) => {
      const kids = node.childNodes;
      for (let i = 0; i < kids.length; i += 1) {
        const c = kids[i];
        if (c.nodeType === 3) textNodes.push(c);
        else if (c.nodeType === 1) walk(c);
      }
    };
    walk(frag);
    for (const tn of textNodes) {
      const data = tn.data;
      const start = cursor.idx;
      cursor.idx = start + data.length;
      let anyFresh = false;
      for (let k = 0; k < data.length; k += 1) {
        if (flags[start + k]) { anyFresh = true; break; }
      }
      if (!anyFresh) continue;
      const out = doc.createDocumentFragment();
      let runStart = 0;
      for (let k = 1; k <= data.length; k += 1) {
        const prevFresh = flags[start + runStart];
        if (k === data.length || flags[start + k] !== prevFresh) {
          const run = data.slice(runStart, k);
          if (prevFresh) {
            const span = el('span', 'ds-stream-fresh');
            span.textContent = run;
            out.appendChild(span);
          } else {
            out.appendChild(doc.createTextNode(run));
          }
          runStart = k;
        }
      }
      tn.parentNode.replaceChild(out, tn);
    }
  }

  // Append-only inline container writer. Keeps all DOM before the current unstable inline tail
  // (streamInlineStableLength) untouched, re-renders only the tail, and marks as fresh only the visible
  // characters that cannot be matched (in order) in the previous tail's visible text. Plain appends
  // therefore never rebuild or re-animate earlier text; closing **bold** / *italic* / code / links turns
  // the already-visible letters into formatted nodes without replaying their fade; newly arriving letters
  // at the end fade once. With fresh=false (reduce / finish) no fresh spans are produced.
  function createInlineWriter(container) {
    let raw = '';
    let stableLen = 0;
    let stableNodeCount = 0;
    let stableVisible = '';
    function render(text, fresh) {
      const next = String(text == null ? '' : text);
      if (next === raw) return;
      const prevVisible = container.textContent || '';
      const u = streamInlineStableLength(next);
      const fallback = u < stableLen;
      // When the stable prefix shrinks, the whole open block is rebuilt from scratch; every
      // visible character that was already on screen still counts as seen, so only genuinely
      // new characters may fade in (I-4).
      const oldTailVisible = fallback
        ? prevVisible
        : (prevVisible.startsWith(stableVisible) ? prevVisible.slice(stableVisible.length) : prevVisible);
      let base = stableLen;
      if (fallback) {
        while (container.firstChild) container.removeChild(container.firstChild);
        stableNodeCount = 0;
        stableVisible = '';
        base = 0;
      }
      while (container.childNodes.length > stableNodeCount) container.removeChild(container.lastChild);
      const fStable = doc.createDocumentFragment();
      if (u > base) parseInline(next.slice(base, u), fStable, 0);
      const fTail = doc.createDocumentFragment();
      if (next.length > u) parseInline(next.slice(u), fTail, 0);
      const newTailVisible = (fStable.textContent || '') + (fTail.textContent || '');
      if (fresh && newTailVisible) {
        const flags = new Array(newTailVisible.length);
        let p = 0;
        for (let i = 0; i < newTailVisible.length; i += 1) {
          const idx = oldTailVisible.indexOf(newTailVisible[i], p);
          if (idx >= 0) { flags[i] = false; p = idx + 1; } else { flags[i] = true; }
        }
        const cursor = { idx: 0 };
        applyFreshToFragment(fStable, flags, cursor);
        applyFreshToFragment(fTail, flags, cursor);
      }
      container.appendChild(fStable);
      stableNodeCount = container.childNodes.length;
      stableVisible = container.textContent || '';
      container.appendChild(fTail);
      raw = next;
      stableLen = u;
    }
    return { render };
  }

  // ---------- block commit (for throttled aria-live announcements) ----------
  const commit = (text) => {
    const t = String(text == null ? '' : text).trim();
    if (t) onBlockCommit(t);
  };

  // ---------- fence ----------
  function setFenceLang(b) {
    if (b.lang) {
      if (!b.langEl) {
        b.langEl = el('span', 'ds-stream-code-lang');
        b.el.insertBefore(b.langEl, b.pre);
      }
      b.langEl.textContent = b.lang;
    } else if (b.langEl) {
      b.langEl.remove();
      b.langEl = null;
    }
  }
  function appendFenceText(b, text, fresh) {
    if (!text) return;
    let node;
    if (fresh) {
      node = el('span', 'ds-stream-fresh');
      node.textContent = text;
    } else {
      node = doc.createTextNode(text);
    }
    b.code.appendChild(node);
  }
  // Remove `count` characters from the end of the fence's <code> element. Works on plain text
  // nodes and still-animating fresh spans alike, so animationend unwrapping never invalidates
  // partial-line bookkeeping (I-1/I-2).
  function trimFenceEnd(b, count) {
    let remain = count;
    while (remain > 0 && b.code.lastChild) {
      const node = b.code.lastChild;
      const text = node.nodeType === 3 ? node.data : (node.textContent || '');
      if (text.length <= remain) {
        b.code.removeChild(node);
        remain -= text.length;
      } else {
        const keep = text.slice(0, text.length - remain);
        if (node.nodeType === 3) node.data = keep;
        else b.code.replaceChild(doc.createTextNode(keep), node);
        remain = 0;
      }
    }
  }
  function clearFencePartial(b) {
    if (b.partialShown) trimFenceEnd(b, b.partialShown.length);
    b.partialShown = '';
    b.partialRaw = '';
  }
  // A line prefix inside a fence that could still become the closing fence line: 0–3 leading
  // spaces followed only by fence-marker characters and trailing spaces/tabs. Buffer it outside
  // <code> until a newline or a non-marker character resolves whether it is code or closes the fence.
  function isPendingFenceClosePrefix(p) {
    return /^ {0,3}[`~]*[ \t]*$/.test(p);
  }
  function openFence(m, partial) {
    const char = m[1][0];
    const len = m[1].length;
    const lang = streamLangFromInfo(m[2]);
    const wrap = el('div', 'ds-stream-codeblock');
    const pre = el('pre', 'ds-stream-pre');
    const code = el('code', 'ds-stream-code');
    pre.appendChild(code);
    wrap.appendChild(pre);
    mount(wrap);
    block = { type: 'fence', el: wrap, pre, code, char, len, lang, langEl: null, openingPartial: Boolean(partial), codeText: '', partialRaw: '', partialShown: '' };
    setFenceLang(block);
  }
  function finishFence(b) {
    clearFencePartial(b);
    commit(b.codeText);
    block = null;
  }

  // ---------- headings (headingBase offsets Markdown levels; clamped at h6) ----------
  function createHeading(level, text, fresh) {
    const mapped = Math.min(6, Math.max(1, headingBase + level - 1));
    const node = el('h' + mapped, 'ds-stream-h ds-stream-h' + mapped);
    mount(node);
    const writer = createInlineWriter(node);
    writer.render(text, fresh);
    return { node, writer };
  }

  // ---------- paragraphs ----------
  function openParagraphPreview(p, fresh) {
    const pEl = el('p', 'ds-stream-p');
    mount(pEl);
    block = { type: 'paragraph', el: pEl, writer: createInlineWriter(pEl), lines: [], text: '' };
    renderParagraph(block, p, fresh);
  }
  function renderParagraph(b, partial, fresh) {
    let text = b.lines.join('\n');
    if (partial != null && partial !== '') text = text ? text + '\n' + partial : partial;
    b.text = text;
    b.writer.render(text, fresh);
  }
  function finishParagraph(b) {
    commit(b.text);
    block = null;
  }

  // ---------- lists (basic nesting) ----------
  function listMarkerInfo(m) {
    const indent = m[1].replace(/\t/g, '  ').length;
    return { level: Math.min(3, Math.floor(indent / 2)), ordered: /^\d/.test(m[2]), content: m[3] };
  }
  function makeList(ordered) {
    return el(ordered ? 'ol' : 'ul', ordered ? 'ds-stream-list ds-stream-list--ordered' : 'ds-stream-list');
  }
  function openList(lm, partial, fresh) {
    const info = listMarkerInfo(lm);
    const listEl = makeList(info.ordered);
    mount(listEl);
    block = { type: 'list', stack: [{ listEl, level: 0, ordered: info.ordered }], lastItem: null, partialItem: null };
    listAddItem(block, lm, partial, fresh);
  }
  function listAddItem(b, lm, partial, fresh) {
    const info = listMarkerInfo(lm);
    const stack = b.stack;
    let want = b.lastItem ? info.level : 0;
    // one nesting step per item; never deeper than previous level + 1
    if (want > stack[stack.length - 1].level) want = stack[stack.length - 1].level + 1;
    while (want > stack[stack.length - 1].level) {
      const nested = makeList(info.ordered);
      if (b.lastItem) b.lastItem.li.appendChild(nested);
      else stack[stack.length - 1].listEl.appendChild(nested);
      stack.push({ listEl: nested, level: want, ordered: info.ordered });
    }
    while (stack.length > 1 && want < stack[stack.length - 1].level) stack.pop();
    const top = stack[stack.length - 1];
    if (top.ordered !== info.ordered) {
      const replacement = makeList(info.ordered);
      if (top.listEl.parentNode) top.listEl.parentNode.insertBefore(replacement, top.listEl.nextSibling);
      else mount(replacement);
      top.listEl = replacement;
      top.ordered = info.ordered;
    }
    const li = el('li', 'ds-stream-li');
    const inline = el('span', 'ds-stream-li-text');
    li.appendChild(inline);
    top.listEl.appendChild(li);
    const writer = createInlineWriter(inline);
    writer.render(info.content, fresh);
    const item = { li, inline, writer, text: info.content };
    b.lastItem = item;
    if (partial) b.partialItem = item;
    else commit(info.content);
  }
  function finishList(b) {
    block = null;
  }

  // ---------- blockquotes (consecutive lines join the same paragraph) ----------
  function quoteAddPara(b, content, partial, fresh) {
    const p = el('p', 'ds-stream-p');
    b.el.appendChild(p);
    const writer = createInlineWriter(p);
    const para = { el: p, writer, text: content };
    b.paras.push(para);
    writer.render(content, fresh);
    if (partial) b.partialPara = para;
  }
  function openQuote(content, partial, fresh) {
    const q = el('blockquote', 'ds-stream-quote');
    mount(q);
    block = { type: 'quote', el: q, paras: [], partialPara: null, partialContinuation: null, breakNext: true };
    if (String(content).trim() !== '') { quoteAddPara(block, content, partial, fresh); block.breakNext = false; }
  }
  function quoteAppendLine(b, line, fresh) {
    const prev = b.paras[b.paras.length - 1];
    prev.text = prev.text + '\n' + line;
    prev.writer.render(prev.text, fresh);
  }
  function finishQuote(b) {
    commit(b.el.textContent);
    block = null;
  }

  // ---------- GFM pipe tables (v0.13.0; safe DOM, reuses .ds-table styles) ----------
  function openTable(headerCells, aligns) {
    const wrap = el('div', 'ds-table-wrap ds-stream-table-wrap');
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', 'Markdown 表格');
    wrap.setAttribute('tabindex', '0');
    const table = el('table', 'ds-table ds-stream-table');
    const thead = el('thead');
    const headRow = el('tr');
    for (let i = 0; i < headerCells.length; i += 1) {
      const align = aligns[i] || 'left';
      const th = el('th', 'ds-stream-align-' + align);
      th.setAttribute('scope', 'col');
      parseInline(streamTableCellText(headerCells[i]), th, 0);
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    const tbody = el('tbody');
    table.appendChild(thead);
    table.appendChild(tbody);
    wrap.appendChild(table);
    mount(wrap);
    block = { type: 'table', wrap, table, thead, tbody, aligns, colCount: headerCells.length };
  }
  function addTableRow(b, line, fresh) {
    const cells = streamSplitTableRow(line);
    if (!cells) return false;
    const row = el('tr');
    for (let i = 0; i < b.colCount; i += 1) {
      const align = b.aligns[i] || 'left';
      const td = el('td', 'ds-stream-align-' + align);
      const text = streamTableCellText(cells[i] == null ? '' : cells[i]);
      if (text) createInlineWriter(td).render(text, fresh);
      row.appendChild(td);
    }
    b.tbody.appendChild(row);
    return true;
  }
  function finishTable(b) {
    commit(b.wrap.textContent || '');
    block = null;
  }

  // ---------- block start detection ----------
  function isBlockStart(line) {
    return STREAM_FENCE_OPEN_RE.test(line) || STREAM_HEADING_RE.test(line) || STREAM_LIST_RE.test(line) || STREAM_QUOTE_RE.test(line);
  }
  // An unfinished line that so far consists only of a possible block-start marker prefix — e.g.
  // '#', '##', '`', '``', '~', '~~', '-', '*', '+', '12', '12.' (optionally indented for lists).
  // It may still become a block start when the next delta arrives, so it must be buffered (never
  // rendered or committed as paragraph text) until a following delta resolves it either way.
  function isPendingBlockPrefix(p) {
    if (/^[ \t]*$/.test(p)) return true;
    if (/^ {0,3}[`~]{1,2}$/.test(p)) return true;
    if (/^#{1,6}$/.test(p)) return true;
    if (/^[ \t]*(?:[-*+]|\d+[.)]?)$/.test(p)) return true;
    return false;
  }

  // ---------- complete lines ----------
  function completeLine(line, fresh) {
    if (block && block.type === 'fence') {
      const b = block;
      if (b.openingPartial) {
        const fm = STREAM_FENCE_OPEN_RE.exec(line);
        if (fm) {
          b.char = fm[1][0];
          b.len = fm[1].length;
          b.lang = streamLangFromInfo(fm[2]);
          setFenceLang(b);
        }
        b.openingPartial = false;
        return;
      }
      const cm = STREAM_FENCE_CLOSE_RE.exec(line);
      if (cm && cm[1][0] === b.char && cm[1].length >= b.len) {
        clearFencePartial(b);
        finishFence(b);
        return;
      }
      // Append only the part of the completed code line that is not already visible; this keeps
      // an animating fresh span (or its already-unwrapped text node) in place across the newline.
      let shown = b.partialShown;
      if (shown && !line.startsWith(shown)) {
        trimFenceEnd(b, shown.length);
        shown = '';
      }
      const suffix = line.slice(shown.length);
      if (suffix) appendFenceText(b, suffix, fresh);
      b.partialShown = '';
      b.partialRaw = '';
      b.code.appendChild(doc.createTextNode('\n'));
      b.codeText += line + '\n';
      return;
    }
    if (block && block.type === 'table') {
      const b = block;
      if (!/^[ \t]*$/.test(line)) {
        // GFM: a line whose first non-space character is '|' is always a data row; otherwise a block-start
        // line (heading / list / quote / fence) ends the table and is parsed normally below. Any other line
        // with an unescaped '|' appends a data row; otherwise the table ends and the line is parsed normally.
        const startsWithPipe = /^[ \t]*\|/.test(line);
        if (startsWithPipe || !isBlockStart(line)) {
          if (addTableRow(b, line, fresh)) return;
        }
      }
      finishTable(b);
    }
    if (block && block.type === 'heading') {
      const hm = STREAM_HEADING_RE.exec(line);
      if (hm) { block.text = hm[2]; block.writer.render(hm[2], fresh); }
      commit(block.text);
      block = null;
      return;
    }
    if (block && block.type === 'list') {
      const b = block;
      if (b.partialItem) {
        const lm = STREAM_LIST_RE.exec(line);
        const item = b.partialItem;
        b.partialItem = null;
        if (lm) { item.text = lm[3]; item.writer.render(lm[3], fresh); commit(item.text); }
        return;
      }
      const lm = STREAM_LIST_RE.exec(line);
      if (lm) { listAddItem(b, lm, false, fresh); return; }
      if (/^[ \t]*$/.test(line)) { finishList(b); block = null; return; }
      if (/^[ \t]+\S/.test(line) && b.lastItem) {
        b.lastItem.text = b.lastItem.text ? b.lastItem.text + ' ' + line.trim() : line.trim();
        b.lastItem.writer.render(b.lastItem.text, fresh);
        return;
      }
      finishList(b);
      block = null;
    }
    if (block && block.type === 'quote') {
      const b = block;
      const qm = STREAM_QUOTE_RE.exec(line);
      if (qm) {
        const content = qm[1];
        if (b.partialContinuation) {
          const pc = b.partialContinuation;
          b.partialContinuation = null;
          if (content.trim() === '') {
            pc.para.text = pc.base;
            pc.para.writer.render(pc.base, fresh);
            b.breakNext = true;
            return;
          }
          const expected = pc.base + '\n' + content;
          if (pc.para.text !== expected) {
            pc.para.text = expected;
            pc.para.writer.render(expected, fresh);
          }
          b.breakNext = false;
          return;
        }
        if (b.partialPara) {
          const para = b.partialPara;
          b.partialPara = null;
          if (content.trim() === '') { b.paras.pop(); para.el.remove(); b.breakNext = true; return; }
          if (!b.breakNext && b.paras.length >= 2) {
            b.paras.pop();
            para.el.remove();
            quoteAppendLine(b, content, fresh);
          } else {
            para.text = content;
            para.writer.render(content, fresh);
            b.breakNext = false;
          }
          return;
        }
        if (content.trim() === '') { b.breakNext = true; return; }
        if (!b.breakNext && b.paras.length) { quoteAppendLine(b, content, fresh); return; }
        quoteAddPara(b, content, false, fresh);
        b.breakNext = false;
        return;
      }
      finishQuote(b);
      block = null;
    }
    if (block && block.type === 'paragraph') {
      if (/^[ \t]*$/.test(line)) { finishParagraph(block); return; }
      // v0.13.0 GFM pipe table: a completed delimiter row turns the paragraph's last line (table header)
      // into a table. Remaining paragraph lines stay in the original paragraph; a header-only paragraph
      // node is removed.
      const lastLine = block.lines[block.lines.length - 1];
      if (lastLine !== undefined) {
        const headerCells = streamSplitTableRow(lastLine);
        if (headerCells && headerCells.length > 0) {
          const aligns = streamParseTableDelimiter(line);
          if (aligns && aligns.length === headerCells.length) {
            const b = block;
            b.lines.pop();
            if (b.lines.length === 0) {
              b.el.remove();
              block = null;
            } else {
              renderParagraph(b, null, false);
              finishParagraph(b);
            }
            openTable(headerCells, aligns);
            return;
          }
        }
      }
      if (isBlockStart(line)) { finishParagraph(block); }
      else { block.lines.push(line); renderParagraph(block, null, fresh); return; }
    }
    if (/^[ \t]*$/.test(line)) return;
    const fm = STREAM_FENCE_OPEN_RE.exec(line);
    if (fm) { openFence(fm, false); return; }
    const hm = STREAM_HEADING_RE.exec(line);
    if (hm) { createHeading(hm[1].length, hm[2], fresh); commit(hm[2]); return; }
    const lm = STREAM_LIST_RE.exec(line);
    if (lm) { openList(lm, false, fresh); return; }
    const qm = STREAM_QUOTE_RE.exec(line);
    if (qm) { openQuote(qm[1], false, fresh); return; }
    const pEl = el('p', 'ds-stream-p');
    mount(pEl);
    block = { type: 'paragraph', el: pEl, writer: createInlineWriter(pEl), lines: [line], text: line };
    block.writer.render(line, fresh);
  }

  // ---------- trailing incomplete line (live preview of the open block) ----------
  function updatePartial(p, fresh) {
    if (block && block.type === 'fence') {
      const b = block;
      if (b.openingPartial) {
        const fm = STREAM_FENCE_OPEN_RE.exec(p);
        if (fm) {
          // The fence run may still grow before the opening line completes (e.g. ``` -> ````).
          b.char = fm[1][0];
          b.len = fm[1].length;
          b.lang = streamLangFromInfo(fm[2]);
          setFenceLang(b);
        }
        return;
      }
      if (p === b.partialRaw) return;
      b.partialRaw = p;
      if (isPendingFenceClosePrefix(p)) {
        // Could still become the closing fence line: keep it out of <code> until resolved.
        if (b.partialShown) { trimFenceEnd(b, b.partialShown.length); b.partialShown = ''; }
        return;
      }
      let shown = b.partialShown;
      if (shown && !p.startsWith(shown)) {
        trimFenceEnd(b, shown.length);
        shown = '';
      }
      const suffix = p.slice(shown.length);
      if (suffix) appendFenceText(b, suffix, fresh);
      b.partialShown = p;
      return;
    }
    if (block && block.type === 'heading') {
      const hm = STREAM_HEADING_RE.exec(p);
      if (hm) { block.text = hm[2]; block.writer.render(block.text, fresh); }
      return;
    }
    if (block && block.type === 'list') {
      const b = block;
      if (b.partialItem) {
        const lm = STREAM_LIST_RE.exec(p);
        if (lm) { b.partialItem.text = lm[3]; b.partialItem.writer.render(lm[3], fresh); }
        return;
      }
      const lm = STREAM_LIST_RE.exec(p);
      if (lm) { listAddItem(b, lm, true, fresh); return; }
      if (p.trim() === '') return;
      // Buffer unfinished block markers (e.g. an indented '-', '1.', '```' starting a nested list / fence).
      if (isPendingBlockPrefix(p)) return;
      if (/^[ \t]+\S/.test(p) && b.lastItem) {
        const t = b.lastItem.text ? b.lastItem.text + ' ' + p.trim() : p.trim();
        b.lastItem.writer.render(t, fresh);
      }
      return;
    }
    if (block && block.type === 'quote') {
      const b = block;
      const qm = STREAM_QUOTE_RE.exec(p);
      if (qm) {
        const content = qm[1];
        if (b.partialPara) {
          if (content.trim() === '') return;
          b.partialPara.text = content;
          b.partialPara.writer.render(content, fresh);
          return;
        }
        if (content.trim() === '') return;
        if (!b.breakNext && b.paras.length) {
          // Continuation of the previous quoted paragraph: preview it in place so the text nodes
          // created for the second line are kept when the newline confirms the merge (I-3).
          if (!b.partialContinuation) {
            const prev = b.paras[b.paras.length - 1];
            b.partialContinuation = { para: prev, base: prev.text };
          }
          const pc = b.partialContinuation;
          pc.para.text = pc.base + '\n' + content;
          pc.para.writer.render(pc.para.text, fresh);
          return;
        }
        quoteAddPara(b, content, true, fresh);
      }
      return;
    }
    if (block && block.type === 'table') {
      // Current incomplete row / following line is buffered until its newline (or finish()); never render
      // a half row or a half table.
      return;
    }
    if (block && block.type === 'paragraph') {
      if (p.trim() === '') return;
      // A partial delimiter row after a possible table header is buffered (no paragraph preview, no
      // list/heading mis-start such as '- | -') until the newline confirms or rejects the delimiter.
      const lastComplete = block.lines[block.lines.length - 1];
      if (lastComplete !== undefined && streamSplitTableRow(lastComplete) && /^[ \t|:\-]*$/.test(p)) {
        if (block.text !== block.lines.join('\n')) renderParagraph(block, null, fresh);
        return;
      }
      if (isBlockStart(p)) { finishParagraph(block); }
      else if (isPendingBlockPrefix(p)) {
        // The next line may still turn into a block start: strip any partial preview from the open
        // paragraph (never let '#', '##', '-', '12.' … leak into the previous block's text).
        if (block.text !== block.lines.join('\n')) renderParagraph(block, null, fresh);
        return;
      } else { renderParagraph(block, p, fresh); return; }
    }
    if (p === '' || /^[ \t]*$/.test(p)) return;
    const fm = STREAM_FENCE_OPEN_RE.exec(p);
    if (fm) { openFence(fm, true); return; }
    const hm = STREAM_HEADING_RE.exec(p);
    if (hm) {
      const h = createHeading(hm[1].length, hm[2], fresh);
      block = { type: 'heading', el: h.node, writer: h.writer, text: hm[2] };
      return;
    }
    const lm = STREAM_LIST_RE.exec(p);
    if (lm) { openList(lm, true, fresh); return; }
    const qm = STREAM_QUOTE_RE.exec(p);
    if (qm) { openQuote(qm[1], true, fresh); return; }
    // Unfinished block-start prefixes stay buffered (no paragraph preview node is created/committed).
    if (isPendingBlockPrefix(p)) return;
    openParagraphPreview(p, fresh);
  }

  function finalizeOpenBlock(fresh) {
    if (!block) return;
    if (block.type === 'fence') { finishFence(block); return; }
    if (block.type === 'list') { finishList(block); return; }
    if (block.type === 'quote') { finishQuote(block); return; }
    if (block.type === 'table') { finishTable(block); return; }
    if (block.type === 'heading') { commit(block.text); block = null; return; }
    if (block.type === 'paragraph') { finishParagraph(block); }
  }

  function feed(chunk, fresh = true) {
    tail += chunk;
    let idx;
    while ((idx = tail.indexOf('\n')) !== -1) {
      let line = tail.slice(0, idx);
      tail = tail.slice(idx + 1);
      // CRLF: strip the trailing '\r' of a completed line (also when a chunk split \r and \n).
      if (line.endsWith('\r')) line = line.slice(0, -1);
      completeLine(line, fresh);
    }
    // Do not preview a trailing '\r' while waiting for the '\n' of a CRLF pair.
    updatePartial(tail.endsWith('\r') ? tail.slice(0, -1) : tail, fresh);
  }

  function finish() {
    if (tail.length) {
      let line = tail;
      if (line.endsWith('\r')) line = line.slice(0, -1);
      tail = '';
      completeLine(line, false);
    }
    finalizeOpenBlock(false);
    block = null;
    tail = '';
  }

  return { feed, finish };
}

/** Streaming assistant text helper (v0.10.0; v0.10.1 fresh-text fade + eased scroll follow).
 *  @param {Element} root content element (gets class ds-stream-content + aria-busy="true" until finish/destroy)
 *  @param {object} [options]
 *    scroller?: Element|string  scroll container (default: nearest scrollable ancestor, else document)
 *    markdown?: true|false|Function|{append,finish?,destroy?}  built-in Markdown v1 | plain | custom renderer
 *    followThreshold?: number   px from bottom that still follows (default 24)
 *    jumpButton?: Element|string|boolean  element/selector, or true to auto-create .ds-stream-jump in .ds-stream
 *    cursor?: boolean           static caret .ds-stream-caret (no animation; display:none under reduced motion)
 *    status?: Element|string|boolean  status element (default: auto-create .ds-stream-status in .ds-stream)
 *    statusText?: string        default '生成中…'
 *    doneText?: string          default '' (hide the status element on finish); non-empty keeps it with this text
 *    liveRegion?: Element|string  dedicated aria-live region (default: auto-create .ds-sr-only[aria-live=polite])
 *    doneAnnouncement?: string  final aria-live text on finish (default '生成完成'; '' clears silently)
 *    onStateChange?: (state: 'streaming'|'detached'|'done'|'destroyed') => void
 *  @returns {{ pushDelta, finish, destroy, scrollToBottom, getState, getText, getStats, el }} */
export function initStreamText(root, options = {}) {
  if (!root || typeof root.appendChild !== 'function') throw new TypeError('initStreamText: content element is required');
  const doc = root.ownerDocument || document;
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : {});
  const opts = options || {};
  const markdownOpt = opts.markdown === undefined ? true : opts.markdown;
  const headingBaseRaw = opts.headingBase;
  const headingBase = typeof headingBaseRaw === 'number' && Number.isInteger(headingBaseRaw) && headingBaseRaw >= 1 && headingBaseRaw <= 6 ? headingBaseRaw : 1;
  const threshold = Number.isFinite(opts.followThreshold) ? Math.max(0, Number(opts.followThreshold)) : STREAM_FOLLOW_THRESHOLD;
  // v0.11.1: exact semantics — distance <= threshold follows; threshold 0 follows only at exact 0 distance
  // (internal scroll epsilons never widen the threshold).
  const withinFollowThreshold = (dist) => dist <= threshold;

  root.classList.add('ds-stream-content');
  root.setAttribute('aria-busy', 'true');

  const resolveEl = (v) => {
    if (!v) return null;
    if (typeof v === 'string') return doc.querySelector(v);
    return typeof v.appendChild === 'function' ? v : null;
  };
  let host = root.closest ? root.closest('.ds-stream') : null;
  if (!host || host === root) host = root.parentElement || root;

  // ---- scroller (resolved and measured BEFORE any helper-created node is inserted) ----
  const isScrollable = (node) => {
    try {
      const cs = win.getComputedStyle ? win.getComputedStyle(node) : null;
      return Boolean(cs && /(auto|scroll|overlay)/.test(cs.overflowY));
    } catch { return false; }
  };
  let scroller = resolveEl(opts.scroller);
  if (!scroller) {
    let p = root.parentElement;
    while (p && p !== doc.body && p !== doc.documentElement) {
      if (isScrollable(p)) { scroller = p; break; }
      p = p.parentElement;
    }
  }
  if (!scroller) scroller = doc.scrollingElement || doc.documentElement;
  const docScroller = scroller === doc.scrollingElement || scroller === doc.documentElement || scroller === doc.body;
  // F-2: disable browser scroll anchoring on the scroller (CSS [data-ds-stream-scroller]
  // { overflow-anchor: none }). Otherwise Chrome rewrites scrollTop when streamed content above the
  // anchor grows, which looks like a user scroll (detached / backlog jump). Attribute + CSS only, no
  // inline style; ref-counted so shared scrollers stay suppressed until the last instance is destroyed.
  let anchorRef = streamScrollerRefs.get(scroller);
  if (anchorRef) {
    anchorRef.count += 1;
  } else {
    anchorRef = {
      count: 1,
      had: typeof scroller.hasAttribute === 'function' ? scroller.hasAttribute(STREAM_SCROLLER_ANCHOR_ATTR) : false,
      prev: typeof scroller.getAttribute === 'function' ? scroller.getAttribute(STREAM_SCROLLER_ANCHOR_ATTR) : null
    };
    streamScrollerRefs.set(scroller, anchorRef);
    if (!anchorRef.had && typeof scroller.setAttribute === 'function') scroller.setAttribute(STREAM_SCROLLER_ANCHOR_ATTR, '');
  }
  const releaseScrollerAnchor = () => {
    const ref = streamScrollerRefs.get(scroller);
    if (!ref) return;
    ref.count -= 1;
    if (ref.count > 0) return;
    streamScrollerRefs.delete(scroller);
    if (!ref.had && typeof scroller.removeAttribute === 'function') scroller.removeAttribute(STREAM_SCROLLER_ANCHOR_ATTR);
    else if (ref.had && typeof scroller.setAttribute === 'function') scroller.setAttribute(STREAM_SCROLLER_ANCHOR_ATTR, ref.prev == null ? '' : ref.prev);
  };
  const getTop = () => (docScroller ? (win.scrollY || scroller.scrollTop || 0) : scroller.scrollTop);
  const getHeight = () => scroller.scrollHeight;
  const getClient = () => (docScroller ? (win.innerHeight || doc.documentElement.clientHeight) : scroller.clientHeight);
  const distanceFromBottom = () => Math.max(0, getHeight() - getTop() - getClient());
  const maxScrollTop = () => Math.max(0, getHeight() - getClient());
  const nowMs = () => (win.performance && typeof win.performance.now === 'function' ? win.performance.now() : Date.now());
  let lastProgrammaticTop = null;
  function writeScrollTop(value) {
    const v = Math.max(0, Math.min(maxScrollTop(), value));
    if (docScroller) {
      if (typeof win.scrollTo === 'function') win.scrollTo(win.scrollX || 0, v);
      else scroller.scrollTop = v;
    } else {
      scroller.scrollTop = v;
    }
    lastProgrammaticTop = getTop();
    return lastProgrammaticTop;
  }
  function snapToBottom() {
    return writeScrollTop(maxScrollTop());
  }
  // Initial follow state is measured before the helper's own .ds-stream-status / caret / jump / live
  // nodes are inserted into the layout, so a user already at the bottom of an existing conversation
  // is not pushed over followThreshold by helper chrome (v0.10.0 fix F-2).
  const initialFollowing = withinFollowThreshold(distanceFromBottom());

  // ---- optional static caret ----
  let caret = null;
  if (opts.cursor) {
    caret = doc.createElement('span');
    caret.className = 'ds-stream-caret';
    caret.setAttribute('aria-hidden', 'true');
    root.appendChild(caret);
  }
  const placeCaretLast = () => {
    if (caret && caret.parentNode === root && root.lastChild !== caret) root.appendChild(caret);
  };

  // ---- status (lightweight "生成中…", static; no infinite animation) ----
  const statusText = opts.statusText === undefined ? '生成中…' : String(opts.statusText);
  const doneText = opts.doneText === undefined ? '' : String(opts.doneText);
  let statusEl = null;
  let statusOwn = false;
  let statusPrev = null;
  if (opts.status !== false) {
    statusEl = resolveEl(opts.status);
    if (!statusEl) {
      statusEl = doc.createElement('p');
      statusEl.className = 'ds-stream-status';
      host.appendChild(statusEl);
      statusOwn = true;
    } else {
      // Host-owned status node: remember its pre-helper text/hidden so destroy() can restore it
      // without removing the host's element (v0.11.1).
      statusPrev = { text: statusEl.textContent, hidden: statusEl.hidden };
    }
    statusEl.textContent = statusText;
    statusEl.hidden = false;
  }

  // ---- aria-live region (outside the aria-busy content root) ----
  let liveEl = resolveEl(opts.liveRegion);
  let liveOwn = false;
  if (!liveEl) {
    liveEl = doc.createElement('div');
    liveEl.className = 'ds-sr-only';
    liveEl.setAttribute('aria-live', 'polite');
    liveEl.setAttribute('aria-atomic', 'true');
    liveEl.setAttribute('data-ds-stream-live', '');
    host.appendChild(liveEl);
    liveOwn = true;
  }

  // ---- jump-to-bottom button ----
  let jumpEl = resolveEl(opts.jumpButton);
  let jumpOwn = false;
  let jumpPrev = null;
  if (!jumpEl && opts.jumpButton) {
    jumpEl = doc.createElement('button');
    jumpEl.type = 'button';
    jumpEl.className = 'ds-stream-jump';
    jumpEl.textContent = '回到底部';
    jumpEl.setAttribute('aria-label', '回到底部');
    // v0.18.0 Motion recipe ⑲: show/hide is class-driven (.is-visible) so enter 180ms / exit 120ms
    // opacity + 4px translateY can animate; default display:none + display allow-discrete (@starting-style)
    // reserves no layout space and removes it from focus / a11y tree while hidden.
    jumpEl.classList.add('ds-stream-jump');
    host.appendChild(jumpEl);
    jumpOwn = true;
  }
  // Host-owned jump button: remember its pre-helper class / hidden state so destroy() can restore it.
  if (jumpEl && !jumpOwn) {
    jumpPrev = { className: jumpEl.className, hadHidden: jumpEl.hasAttribute('hidden') };
  }

  // ---- state ----
  let destroyed = false;
  let finished = false;
  let state = 'streaming';
  let following = initialFollowing;
  let pending = '';
  let totalText = '';
  let appliedText = '';
  let frames = 0;
  let rafId = 0;
  let streamCarry = 0;
  let streamCatchingUp = false;
  let lastFrameTs = 0;
  let scrollRafId = 0;
  let lastScrollTs = 0;
  let scrollPos = null; // continuous sub-pixel follow position (scrollTop is integer-quantized at DPR 1)
  let lastTarget = null;
  let lastTargetChange = 0;
  let jumpAnim = null;
  let jumping = false;

  const raf = typeof win.requestAnimationFrame === 'function' ? (fn) => win.requestAnimationFrame(fn) : (fn) => setTimeout(fn, 16);
  const cancelRaf = typeof win.cancelAnimationFrame === 'function' ? (id) => win.cancelAnimationFrame(id) : (id) => clearTimeout(id);
  const mq = typeof win.matchMedia === 'function' ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduce = Boolean(mq && mq.matches);

  function setState(next) {
    if (state === next) return;
    state = next;
    if (typeof opts.onStateChange === 'function') {
      try { opts.onStateChange(state); } catch { /* listener errors must not break the stream */ }
    }
  }
  function updateJump() {
    if (!jumpEl) return;
    jumpEl.hidden = false;
    jumpEl.classList.toggle('is-visible', !(following || jumping));
  }

  // ---- aria-live announcements: block boundaries + >= 500ms throttle ----
  let announcePending = '';
  let announceTimer = 0;
  let lastAnnounceAt = 0;
  function announceNow() {
    announceTimer = 0;
    if (!liveEl || !announcePending || destroyed) return;
    let text = announcePending;
    announcePending = '';
    if (text.length > STREAM_ANNOUNCE_MAX_CHARS) text = text.slice(0, STREAM_ANNOUNCE_MAX_CHARS - 1) + '…';
    liveEl.textContent = text;
    lastAnnounceAt = Date.now();
  }
  function queueAnnouncement(text) {
    if (!liveEl || destroyed) return;
    const t = String(text || '').trim();
    if (!t) return;
    announcePending = announcePending ? announcePending + ' ' + t : t;
    const wait = STREAM_ANNOUNCE_MIN_INTERVAL_MS - (Date.now() - lastAnnounceAt);
    if (wait <= 0) announceNow();
    else if (!announceTimer) announceTimer = setTimeout(announceNow, wait);
  }

  // ---- fresh text fade (v0.10.1) ----
  function unwrapFresh(span) {
    const parent = span.parentNode;
    if (!parent) return;
    parent.replaceChild(doc.createTextNode(span.textContent || ''), span);
  }
  function unwrapAllFresh() {
    if (!root.querySelectorAll) return;
    const fresh = Array.from(root.querySelectorAll('.ds-stream-fresh'));
    for (const span of fresh) unwrapFresh(span);
  }
  function onAnimEnd(e) {
    const t = e.target;
    if (!t || t.nodeType !== 1 || !t.classList || !t.classList.contains('ds-stream-fresh')) return;
    if (e.animationName && e.animationName !== 'ds-stream-in') return;
    unwrapFresh(t);
  }
  root.addEventListener('animationend', onAnimEnd);

  // ---- renderers ----
  let md = null;
  let plainMode = false;
  let customObj = null;
  let customFn = null;
  if (markdownOpt === false) {
    plainMode = true;
  } else if (typeof markdownOpt === 'function') {
    customFn = markdownOpt;
  } else if (markdownOpt && typeof markdownOpt === 'object' && typeof markdownOpt.append === 'function') {
    customObj = markdownOpt;
  } else {
    md = createStreamMarkdown(doc, root, () => caret, queueAnnouncement, headingBase);
  }

  function appendPlainChunk(chunk, fresh) {
    if (!chunk) return;
    let node;
    if (fresh) {
      node = doc.createElement('span');
      node.className = 'ds-stream-fresh';
      node.textContent = chunk;
    } else {
      node = doc.createTextNode(chunk);
    }
    if (caret && caret.parentNode === root) root.insertBefore(node, caret);
    else root.appendChild(node);
  }

  function applyChunk(chunk, fresh) {
    appliedText += chunk;
    if (plainMode) {
      appendPlainChunk(chunk, fresh);
    } else if (md) {
      md.feed(chunk, fresh);
    } else if (customObj) {
      if (typeof customObj.append === 'function') customObj.append(chunk, api);
      placeCaretLast();
    } else if (customFn) {
      customFn(totalText, root, api);
      placeCaretLast();
    }
  }
  function afterApply() {
    if (destroyed) return;
    if (reduce) {
      if (following) snapToBottom();
      return;
    }
    // R-1: never run a synchronous scroll step while a scroll rAF is already pending — that would
    // clear its id without cancelling it and pile up duplicate scroll callbacks every frame. If no
    // rAF is pending, step immediately (preserves same-frame easing on a single large delta) and
    // queue the next one; otherwise let the pending rAF pick up the new target next frame.
    if (following && !scrollRafId) scrollStep(nowMs());
  }
  function flushAllSync(fresh) {
    if (!pending) return;
    const chunk = pending;
    pending = '';
    streamCatchingUp = false;
    frames += 1;
    applyChunk(chunk, fresh);
    afterApply();
  }
  function renderFrame(ts) {
    rafId = 0;
    if (destroyed || finished) return;
    if (!pending) { streamCatchingUp = false; return; }
    frames += 1;
    const now = typeof ts === 'number' ? ts : nowMs();
    // v0.11.1 catch-up hysteresis: once pending exceeds the backlog threshold, stay in 8192
    // chars/frame catch-up mode until pending is fully drained (never fall back to 220 chars/s with
    // a leftover tail after a >8192 burst).
    if (!streamCatchingUp && pending.length > STREAM_BACKLOG_CATCHUP_THRESHOLD) streamCatchingUp = true;
    let budget;
    if (streamCatchingUp) {
      budget = STREAM_CATCHUP_CHARS_PER_FRAME;
      streamCarry = 0;
    } else {
      const dt = lastFrameTs ? Math.max(0, Math.min(100, now - lastFrameTs)) : 16.7;
      const exact = (dt * STREAM_CHARS_PER_SECOND) / 1000 + streamCarry;
      budget = Math.floor(exact);
      if (budget < 1) { budget = 1; streamCarry = 0; } else { streamCarry = Math.min(4, exact - budget); }
    }
    lastFrameTs = now;
    const chunk = pending.length > budget ? pending.slice(0, budget) : pending;
    pending = pending.length > budget ? pending.slice(budget) : '';
    if (!pending) streamCatchingUp = false;
    applyChunk(chunk, !reduce);
    afterApply();
    if (pending) rafId = raf(renderFrame);
    else { lastFrameTs = 0; streamCarry = 0; streamCatchingUp = false; }
  }

  // ---- scroll follow (eased) + jump-to-bottom tween ----
  function cancelScrollRaf() {
    if (scrollRafId) { cancelRaf(scrollRafId); scrollRafId = 0; }
  }
  function ensureScrollRaf() {
    if (!scrollRafId && !destroyed) {
      // Only the rAF callback clears its own id, and at most one scroll rAF is queued at a time.
      scrollRafId = raf((ts) => {
        scrollRafId = 0;
        scrollStep(ts);
      });
    }
  }
  function stopScrollMotion() {
    cancelScrollRaf();
    jumping = false;
    jumpAnim = null;
    lastScrollTs = 0;
    scrollPos = null;
  }
  function evaluateUserScroll() {
    const dist = distanceFromBottom();
    if (withinFollowThreshold(dist)) {
      if (jumping) stopScrollMotion();
      if (!following) {
        following = true;
        if (state === 'detached') setState('streaming');
      }
      lastTarget = maxScrollTop();
      lastTargetChange = nowMs();
      lastScrollTs = 0;
      updateJump();
      return true;
    }
    // Capture the motion flags before stopScrollMotion(): a user scroll during a jump started
    // while following must still transition streaming -> detached (I-5).
    const wasFollowing = following;
    const wasJumping = jumping;
    if (jumping) stopScrollMotion();
    if (wasFollowing || wasJumping) {
      following = false;
      cancelScrollRaf();
      lastScrollTs = 0;
      updateJump();
      if (state === 'streaming') setState('detached');
    } else {
      updateJump();
    }
    return false;
  }
  function scrollStep(ts) {
    if (destroyed) return;
    const now = typeof ts === 'number' ? ts : nowMs();
    // If the scroll position moved away from our last programmatic write, the user scrolled:
    // cancel easing / jump immediately and re-evaluate the follow state. v0.11.1: followThreshold 0
    // uses exact equality so internal programmatic epsilons can never widen a zero threshold.
    const progEps = threshold === 0 ? 1e-6 : STREAM_PROGRAMMATIC_EPS;
    if (lastProgrammaticTop != null && Math.abs(getTop() - lastProgrammaticTop) > progEps) {
      lastProgrammaticTop = null;
      evaluateUserScroll();
      return;
    }
    const target = maxScrollTop();
    if (jumping && jumpAnim) {
      const a = jumpAnim;
      const p = a.duration <= 0 ? 1 : Math.min(1, Math.max(0, (now - a.start) / a.duration));
      const eased = p >= 1 ? 1 : streamCubicBezier(p, STREAM_JUMP_BEZIER[0], STREAM_JUMP_BEZIER[1], STREAM_JUMP_BEZIER[2], STREAM_JUMP_BEZIER[3]);
      const next = a.from + (target - a.from) * eased;
      if (p >= 1) {
        writeScrollTop(target);
        jumping = false;
        jumpAnim = null;
        following = true;
        lastTarget = target;
        lastTargetChange = now;
        lastScrollTs = 0;
        scrollPos = null;
        updateJump();
        if (state === 'detached') setState('streaming');
        return;
      }
      writeScrollTop(next);
      ensureScrollRaf();
      return;
    }
    if (!following) return;
    if (reduce) { snapToBottom(); lastScrollTs = 0; scrollPos = null; return; }
    if (target !== lastTarget) { lastTarget = target; lastTargetChange = now; }
    const top = getTop();
    const gap = target - top;
    if (gap <= STREAM_SCROLL_EPS) {
      if (gap > 0.01) writeScrollTop(target);
      lastScrollTs = 0;
      scrollPos = getTop();
      return;
    }
    if (now - lastTargetChange >= STREAM_SCROLL_SETTLE_MS) {
      snapToBottom();
      lastScrollTs = 0;
      scrollPos = getTop();
      return;
    }
    // Exponential approach in continuous (sub-pixel) space. Writing scrollTop directly at DPR 1
    // rounds to integers, so a small alpha * gap can round back to the same value and stall; keep
    // the fractional position across frames instead of snapping the whole remaining gap. Only the
    // true settle timeout (400ms target idle) or a remaining gap <= 0.5px snaps to the exact bottom.
    if (!lastScrollTs || scrollPos == null) scrollPos = top;
    if (scrollPos > target) scrollPos = target;
    const dt = lastScrollTs ? Math.max(1, Math.min(64, now - lastScrollTs)) : 16.7;
    const alpha = 1 - Math.exp(-dt / STREAM_SCROLL_FOLLOW_TAU_MS);
    scrollPos += (target - scrollPos) * alpha;
    if (target - scrollPos <= STREAM_SCROLL_EPS) scrollPos = target;
    lastScrollTs = now;
    writeScrollTop(scrollPos);
    const after = getTop();
    const remain = target - after;
    if (remain <= STREAM_SCROLL_EPS) { lastScrollTs = 0; scrollPos = after; return; }
    ensureScrollRaf();
  }
  function onScroll() {
    if (destroyed) return;
    const top = getTop();
    const progEps = threshold === 0 ? 1e-6 : STREAM_PROGRAMMATIC_EPS;
    if (lastProgrammaticTop != null && Math.abs(top - lastProgrammaticTop) <= progEps) return;
    lastProgrammaticTop = null;
    evaluateUserScroll();
  }
  function startJump() {
    if (destroyed) return;
    const target = maxScrollTop();
    const from = getTop();
    cancelScrollRaf();
    lastScrollTs = 0;
    scrollPos = null;
    const gap = target - from;
    if (reduce || gap <= STREAM_SCROLL_EPS) {
      stopScrollMotion();
      following = true;
      lastProgrammaticTop = null;
      snapToBottom();
      lastTarget = maxScrollTop();
      lastTargetChange = nowMs();
      updateJump();
      if (state === 'detached') setState('streaming');
      return;
    }
    following = false;
    jumping = true;
    jumpAnim = { from, start: nowMs(), duration: STREAM_JUMP_DURATION_MS };
    updateJump();
    ensureScrollRaf();
  }
  if (docScroller) win.addEventListener('scroll', onScroll, { passive: true });
  else scroller.addEventListener('scroll', onScroll, { passive: true });
  if (jumpEl) jumpEl.addEventListener('click', startJump);

  const onMqChange = (e) => {
    reduce = Boolean(e && e.matches);
    if (reduce) {
      if (pending) {
        if (rafId) { cancelRaf(rafId); rafId = 0; }
        flushAllSync(false);
      }
      if (jumping) { jumping = false; jumpAnim = null; following = true; }
      cancelScrollRaf();
      lastScrollTs = 0;
      scrollPos = null;
      if (following) snapToBottom();
      lastTarget = maxScrollTop();
      lastTargetChange = nowMs();
      updateJump();
      if (state === 'detached' && following) setState('streaming');
    }
  };
  if (mq) {
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMqChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onMqChange);
  }

  // If the user was at the bottom before init, keep them pinned after helper chrome is inserted
  // (instant, deterministic initial state — no easing on the first paint).
  if (following) snapToBottom();
  lastTarget = maxScrollTop();
  lastTargetChange = nowMs();
  updateJump();
  if (!following) state = 'detached';

  const api = {
    el: root,
    pushDelta(text) {
      if (destroyed || finished) return false;
      const s = text == null ? '' : String(text);
      if (!s) return false;
      totalText += s;
      pending += s;
      if (reduce) { flushAllSync(false); return true; }
      if (!rafId) { lastFrameTs = 0; streamCarry = 0; rafId = raf(renderFrame); }
      return true;
    },
    finish() {
      if (destroyed || finished) return;
      finished = true;
      if (rafId) { cancelRaf(rafId); rafId = 0; }
      streamCatchingUp = false;
      if (pending) flushAllSync(false);
      if (md) md.finish();
      else if (customObj && typeof customObj.finish === 'function') customObj.finish(api);
      else if (customFn) { customFn(totalText, root, api); placeCaretLast(); }
      // finish never fades or trails: unwrap all remaining fade spans to plain text nodes (final DOM
      // equals the one-shot static rendering and no animations are left running).
      unwrapAllFresh();
      if (caret && caret.parentNode) caret.parentNode.removeChild(caret);
      root.removeAttribute('aria-busy');
      if (statusEl) {
        if (doneText) { statusEl.textContent = doneText; statusEl.hidden = false; }
        else statusEl.hidden = true;
      }
      if (announceTimer) { clearTimeout(announceTimer); announceTimer = 0; }
      announcePending = '';
      if (liveEl) {
        const finalMsg = opts.doneAnnouncement === undefined ? '生成完成' : String(opts.doneAnnouncement);
        liveEl.textContent = finalMsg;
        lastAnnounceAt = Date.now();
      }
      const settle = following || jumping;
      stopScrollMotion();
      if (settle) {
        following = true;
        lastProgrammaticTop = null;
        snapToBottom();
        lastTarget = maxScrollTop();
        lastTargetChange = nowMs();
      }
      updateJump();
      setState('done');
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId) { cancelRaf(rafId); rafId = 0; }
      streamCatchingUp = false;
      stopScrollMotion();
      if (announceTimer) { clearTimeout(announceTimer); announceTimer = 0; }
      if (docScroller) win.removeEventListener('scroll', onScroll);
      else scroller.removeEventListener('scroll', onScroll);
      releaseScrollerAnchor();
      if (jumpEl) jumpEl.removeEventListener('click', startJump);
      root.removeEventListener('animationend', onAnimEnd);
      if (mq) {
        if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', onMqChange);
        else if (typeof mq.removeListener === 'function') mq.removeListener(onMqChange);
      }
      if (customObj) { if (typeof customObj.destroy === 'function') customObj.destroy(api); }
      unwrapAllFresh();
      if (caret && caret.parentNode) caret.parentNode.removeChild(caret);
      if (statusOwn && statusEl && statusEl.parentNode) statusEl.parentNode.removeChild(statusEl);
      else if (!statusOwn && statusEl) {
        // Host-owned status node: never remove it; restore its pre-helper state, and if that state
        // still shows the helper's transient generating text, hide it so destroy() never leaves
        // "生成中…" visible (v0.11.1).
        if (statusPrev) { statusEl.textContent = statusPrev.text; statusEl.hidden = statusPrev.hidden; }
        else { statusEl.textContent = ''; statusEl.hidden = true; }
        if (statusEl.textContent === statusText) statusEl.hidden = true;
      }
      if (jumpOwn && jumpEl && jumpEl.parentNode) jumpEl.parentNode.removeChild(jumpEl);
      else if (jumpEl && jumpPrev) {
        jumpEl.className = jumpPrev.className;
        if (jumpPrev.hadHidden) jumpEl.setAttribute('hidden', '');
        else jumpEl.removeAttribute('hidden');
      }
      if (liveOwn && liveEl && liveEl.parentNode) liveEl.parentNode.removeChild(liveEl);
      root.removeAttribute('aria-busy');
      setState('destroyed');
    },
    scrollToBottom() { startJump(); },
    getState() { return state; },
    getText() { return totalText; },
    getStats() {
      return {
        state,
        following,
        frames,
        pending: pending.length,
        applied: appliedText.length,
        received: totalText.length,
        reducedMotion: reduce,
        animating: Boolean(scrollRafId || jumping),
        jumping,
        scrollTop: Math.round(getTop() * 100) / 100,
        distance: Math.round(distanceFromBottom() * 100) / 100
      };
    }
  };
  return api;
}

/** Motion recipe ⑨ Label swap (v0.17.0): Steady debounce + same-slot opacity crossfade.
 *  @param {Element} slot element to host `.ds-swap` layers
 *  @param {object} [options]
 *    settle?: number   ms new non-urgent label must persist (default read --ds-motion-settle, fallback 250)
 *    dwell?: number    ms current label must stay before replacement (default read --ds-motion-dwell, fallback 500)
 *    urgent?: (label: string) => boolean   labels that bypass settle / dwell
 *    render?: (label: string) => string | Node   optional custom layer content (default textContent)
 *  @returns {{ set: (label: string, flags?: { urgent?: boolean }) => void, flush: (label?: string) => void, getState: () => object, destroy: () => void }}
 */
export function initLabelSwap(slot, options = {}) {
  if (!slot || typeof slot.appendChild !== 'function') throw new TypeError('initLabelSwap: slot element is required');
  const doc = slot.ownerDocument || document;
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : {});
  const opts = options || {};
  const readMs = (name, fallback) => {
    if (typeof win.getComputedStyle !== 'function') return fallback;
    let raw = '';
    try { raw = win.getComputedStyle(slot).getPropertyValue(name) || ''; } catch (e) { raw = ''; }
    const m = /^(-?\d*\.?\d+)(ms|s)$/.exec(String(raw).trim());
    if (!m) return fallback;
    const n = parseFloat(m[1]);
    return m[2] === 's' ? n * 1000 : n;
  };
  const settle = Number.isFinite(opts.settle) ? Math.max(0, opts.settle) : readMs('--ds-motion-settle', 250);
  const dwell = Number.isFinite(opts.dwell) ? Math.max(0, opts.dwell) : readMs('--ds-motion-dwell', 500);
  const render = typeof opts.render === 'function' ? opts.render : null;
  const urgentFn = typeof opts.urgent === 'function' ? opts.urgent : null;
  const now = () => (win.performance && typeof win.performance.now === 'function' ? win.performance.now() : Date.now());
  const reduced = () => {
    try { return typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  };
  const cleanupMs = () => {
    const fast = readMs('--ds-duration-fast', 120);
    const base = readMs('--ds-duration-base', 180);
    return Math.max(400, fast + base + 20);
  };
  slot.classList.add('ds-swap');
  let current = '';
  let currentLayer = null;
  let since = 0;
  let pending = null;
  let timer = 0;
  let destroyed = false;

  function makeLayer(label, cls) {
    const layer = doc.createElement('span');
    layer.className = 'ds-swap-layer' + (cls ? ' ' + cls : '');
    const text = label == null ? '' : String(label);
    if (render) {
      const out = render(text);
      if (out && out.nodeType) layer.appendChild(out);
      else layer.textContent = out == null ? text : String(out);
    } else {
      layer.textContent = text;
    }
    return layer;
  }
  function apply(label, when) {
    if (destroyed) return;
    const reduce = reduced();
    const old = currentLayer;
    const layer = makeLayer(label, old && !reduce ? 'is-entering' : '');
    if (old && old.parentNode) {
      if (reduce) {
        old.parentNode.removeChild(old);
      } else {
        old.classList.remove('is-entering');
        old.classList.add('is-leaving');
        setTimeout(() => { if (old.parentNode) old.parentNode.removeChild(old); }, cleanupMs());
      }
    }
    slot.appendChild(layer);
    if (old && !reduce) setTimeout(() => { if (layer.parentNode) layer.classList.remove('is-entering'); }, cleanupMs());
    current = label == null ? '' : String(label);
    currentLayer = layer;
    since = when;
  }
  function schedule() {
    if (timer) { clearTimeout(timer); timer = 0; }
    if (!pending || destroyed) return;
    const wait = Math.max(0, pending.due - now());
    timer = setTimeout(() => {
      timer = 0;
      if (destroyed || !pending) return;
      const t = now();
      if (t + 1 < pending.due) { schedule(); return; }
      const label = pending.label;
      pending = null;
      apply(label, t);
    }, wait);
  }
  function set(label, flags = {}) {
    if (destroyed) return;
    const text = label == null ? '' : String(label);
    const t = now();
    const urgent = Boolean((flags && flags.urgent) || (urgentFn && urgentFn(text)));
    if (urgent) {
      pending = null;
      if (timer) { clearTimeout(timer); timer = 0; }
      apply(text, t);
      return;
    }
    if (pending && pending.label === text) return;
    if (currentLayer && text === current) {
      pending = null;
      if (timer) { clearTimeout(timer); timer = 0; }
      return;
    }
    const due = Math.max(t + settle, currentLayer ? since + dwell : 0);
    pending = { label: text, due };
    schedule();
  }
  function flush(label) {
    if (destroyed) return;
    pending = null;
    if (timer) { clearTimeout(timer); timer = 0; }
    if (label !== undefined) apply(label, now());
  }
  function destroy() {
    destroyed = true;
    pending = null;
    if (timer) { clearTimeout(timer); timer = 0; }
    qsa(slot, '.ds-swap-layer.is-leaving').forEach((el) => { if (el.parentNode) el.parentNode.removeChild(el); });
  }
  return {
    set,
    flush,
    getState() { return { current, pending: pending ? pending.label : null, settle, dwell, urgent: Boolean(urgentFn) }; },
    destroy
  };
}

/** Motion recipe ⑩ Odometer (v0.17.0): per-digit vertical roll, transform + opacity only.
 *  @param {Element} el visual number container (gets `.ds-odometer` + aria-hidden="true")
 *  @param {object} [options]
 *    value?: string    optional initial text (rendered statically, no animation)
 *  @returns {{ set: (text: string, opts?: { animate?: boolean, direction?: 'up'|'down' }) => { changed: number, direction: string }, getValue: () => string, destroy: () => void }}
 */
export function initOdometer(el, options = {}) {
  if (!el || typeof el.appendChild !== 'function') throw new TypeError('initOdometer: element is required');
  const doc = el.ownerDocument || document;
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : {});
  const opts = options || {};
  const readMs = (name, fallback) => {
    if (typeof win.getComputedStyle !== 'function') return fallback;
    let raw = '';
    try { raw = win.getComputedStyle(el).getPropertyValue(name) || ''; } catch (e) { raw = ''; }
    const m = /^(-?\d*\.?\d+)(ms|s)$/.exec(String(raw).trim());
    if (!m) return fallback;
    const n = parseFloat(m[1]);
    return m[2] === 's' ? n * 1000 : n;
  };
  const reduced = () => {
    try { return typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  };
  const isDigit = (ch) => ch >= '0' && ch <= '9';
  const timers = new Map();
  let value = '';
  let destroyed = false;
  el.classList.add('ds-odometer');
  el.setAttribute('aria-hidden', 'true');

  function makeStatic(ch) {
    const col = doc.createElement('span');
    col.className = 'ds-odo-col';
    col.setAttribute('data-ds-odo-char', ch);
    const g = doc.createElement('span');
    g.className = 'ds-odo-static';
    g.textContent = ch;
    col.appendChild(g);
    return col;
  }
  function makeSep(ch) {
    const sep = doc.createElement('span');
    sep.className = 'ds-odo-sep';
    sep.textContent = ch;
    return sep;
  }
  function finalizeCol(col) {
    const t = timers.get(col);
    if (t) { clearTimeout(t); timers.delete(col); }
    const ch = col.getAttribute('data-ds-odo-char') || '';
    col.className = 'ds-odo-col';
    while (col.firstChild) col.removeChild(col.firstChild);
    const g = doc.createElement('span');
    g.className = 'ds-odo-static';
    g.textContent = ch;
    col.appendChild(g);
  }
  function finalizeAll() {
    Array.from(timers.keys()).forEach(finalizeCol);
  }
  function clearEl() {
    while (el.firstChild) el.removeChild(el.firstChild);
  }
  function build(text) {
    finalizeAll();
    clearEl();
    const frag = doc.createDocumentFragment();
    for (let i = 0; i < text.length; i += 1) {
      const ch = text.charAt(i);
      frag.appendChild(isDigit(ch) ? makeStatic(ch) : makeSep(ch));
    }
    el.appendChild(frag);
  }
  function set(text, setOpts = {}) {
    if (destroyed) return { changed: 0, direction: 'none' };
    const next = text == null ? '' : String(text);
    const animate = setOpts.animate === undefined ? true : Boolean(setOpts.animate);
    if (!value || !animate || reduced() || value.length !== next.length) {
      value = next;
      build(next);
      return { changed: 0, direction: 'none' };
    }
    const prevNum = parseFloat(value.replace(/,/g, ''));
    const nextNum = parseFloat(next.replace(/,/g, ''));
    let direction = setOpts.direction;
    if (direction !== 'up' && direction !== 'down') direction = (Number.isFinite(prevNum) && Number.isFinite(nextNum) && nextNum < prevNum) ? 'down' : 'up';
    for (let i = 0; i < next.length; i += 1) {
      const a = value.charAt(i);
      const b = next.charAt(i);
      if ((!isDigit(a) || !isDigit(b)) && a !== b) {
        value = next;
        build(next);
        return { changed: 0, direction: 'none' };
      }
    }
    finalizeAll();
    const cols = Array.prototype.slice.call(el.children);
    const cls = direction === 'up' ? 'is-up' : 'is-down';
    const ms = readMs('--ds-duration-slower', 320) + 20;
    let changed = 0;
    for (let i = 0; i < next.length; i += 1) {
      const oldCh = value.charAt(i);
      const newCh = next.charAt(i);
      if (oldCh === newCh || !isDigit(oldCh) || !isDigit(newCh)) continue;
      const oldEl = cols[i];
      if (!oldEl) continue;
      changed += 1;
      const col = doc.createElement('span');
      col.className = 'ds-odo-col ' + cls;
      col.setAttribute('data-ds-odo-char', newCh);
      const roll = doc.createElement('span');
      roll.className = 'ds-odo-roll';
      const g1 = doc.createElement('span');
      const g2 = doc.createElement('span');
      if (direction === 'up') {
        g1.className = 'ds-odo-old'; g1.textContent = oldCh;
        g2.className = 'ds-odo-new'; g2.textContent = newCh;
      } else {
        g1.className = 'ds-odo-new'; g1.textContent = newCh;
        g2.className = 'ds-odo-old'; g2.textContent = oldCh;
      }
      roll.appendChild(g1);
      roll.appendChild(g2);
      col.appendChild(roll);
      el.replaceChild(col, oldEl);
      const t = setTimeout(() => { timers.delete(col); finalizeCol(col); }, ms);
      timers.set(col, t);
    }
    value = next;
    return { changed, direction: changed ? direction : 'none' };
  }
  function getValue() { return value; }
  function destroy() {
    destroyed = true;
    finalizeAll();
  }
  if (opts.value !== undefined) set(opts.value, { animate: false });
  return { set, getValue, destroy };
}

/** Motion recipe ⑪ Highlight slide (v0.18.0): single highlight bar slides between items.
 *  Pointer selection jumps instantly; only keyboard ArrowUp/ArrowDown/Home/End slides (120ms,
 *  --ds-duration-fast / --ds-ease-out, WAAPI translate only; no width/height animation).
 *  @param {Element} list container (.ds-highlight-list); items default `.ds-highlight-item`
 *  @param {object} [options] { itemSelector?: string }
 *  @returns {{ select: (indexOrItem: number|Element, opts?: { animate?: boolean, focus?: boolean, source?: 'keyboard'|'pointer'|'api' }) => number, getIndex: () => number, refresh: () => void, destroy: () => void }} */
export function initHighlightList(list, options = {}) {
  if (!list || typeof list.querySelectorAll !== 'function') throw new TypeError('initHighlightList: list element is required');
  if (list.__dsHighlightApi) return list.__dsHighlightApi;
  const doc = list.ownerDocument || document;
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : {});
  const opts = options || {};
  const itemSelector = typeof opts.itemSelector === 'string' ? opts.itemSelector : '.ds-highlight-item';
  let items = qsa(list, itemSelector);
  if (!items.length) {
    const empty = { select() { return -1; }, getIndex() { return -1; }, refresh() {}, destroy() {} };
    list.__dsHighlightApi = empty;
    return empty;
  }
  list.classList.add('ds-highlight-list', 'is-enhanced');
  const bar = doc.createElement('span');
  bar.className = 'ds-highlight-bar';
  bar.setAttribute('aria-hidden', 'true');
  let index = items.findIndex((it) => it.classList.contains('is-active') || it.getAttribute('aria-selected') === 'true' || it.getAttribute('aria-current') === 'true');
  if (index < 0) index = 0;
  const useSelected = list.getAttribute('role') === 'listbox' || items[0].getAttribute('role') === 'option';
  function ensureLabel(item) {
    if (qsa(item, '.ds-highlight-label').length) return;
    const label = doc.createElement('span');
    label.className = 'ds-highlight-label';
    while (item.firstChild) label.appendChild(item.firstChild);
    item.appendChild(label);
  }
  function paint(active) {
    items.forEach((it, i) => {
      const on = i === active;
      it.classList.toggle('is-active', on);
      if (useSelected) it.setAttribute('aria-selected', String(on));
      else if (on) it.setAttribute('aria-current', 'true');
      else it.removeAttribute('aria-current');
      it.tabIndex = on ? 0 : -1;
    });
  }
  function placeBar(active, animate) {
    const target = items[active];
    if (!target) return;
    const prev = bar.parentNode;
    if (prev === target) return;
    const canAnimate = Boolean(animate) && !docReduced(win) && typeof bar.animate === 'function' && typeof bar.getBoundingClientRect === 'function';
    const first = canAnimate && prev ? bar.getBoundingClientRect() : null;
    target.insertBefore(bar, target.firstChild);
    if (!canAnimate || !first) return;
    const last = bar.getBoundingClientRect();
    if (!last || (last.width === 0 && last.height === 0)) return;
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    bar.animate(
      [{ transform: 'translate(' + dx + 'px, ' + dy + 'px)' }, { transform: 'translate(0, 0)' }],
      { duration: readCssMs(bar, '--ds-duration-fast', 120), easing: readCssEasing(bar, '--ds-ease-out', 'cubic-bezier(0.16, 1, 0.3, 1)') }
    );
  }
  function select(next, selectOpts = {}) {
    if (!items.length) return -1;
    let idx = Number(next);
    if (!Number.isFinite(idx)) return index;
    idx = Math.min(items.length - 1, Math.max(0, Math.trunc(idx)));
    const changed = idx !== index;
    index = idx;
    paint(idx);
    const animate = Boolean(selectOpts.animate) && changed && selectOpts.source !== 'pointer';
    placeBar(idx, animate);
    if (selectOpts.focus && items[idx] && typeof items[idx].focus === 'function') items[idx].focus();
    return idx;
  }
  const onClick = (e) => {
    const t = e.target;
    const item = t && typeof t.closest === 'function' ? t.closest(itemSelector) : null;
    const idx = items.indexOf(item);
    if (idx >= 0) select(idx, { animate: false, source: 'pointer' });
  };
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    let next = index;
    if (e.key === 'ArrowDown') next = (index + 1) % items.length;
    else if (e.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else next = items.length - 1;
    select(next, { animate: true, focus: true, source: 'keyboard' });
  };
  items.forEach(ensureLabel);
  list.addEventListener('click', onClick);
  list.addEventListener('keydown', onKeyDown);
  paint(index);
  placeBar(index, false);
  const api = {
    select(indexOrItem, selectOpts = {}) {
      const idx = indexOrItem && typeof indexOrItem === 'object' ? items.indexOf(indexOrItem) : indexOrItem;
      return select(idx, Object.assign({ animate: false, source: 'api' }, selectOpts));
    },
    getIndex() { return index; },
    refresh() {
      items = qsa(list, itemSelector);
      items.forEach(ensureLabel);
      if (index >= items.length) index = items.length - 1;
      paint(index);
      placeBar(index, false);
    },
    destroy() {
      list.removeEventListener('click', onClick);
      list.removeEventListener('keydown', onKeyDown);
      if (bar.parentNode) bar.parentNode.removeChild(bar);
      list.classList.remove('is-enhanced');
      delete list.__dsHighlightApi;
    }
  };
  list.__dsHighlightApi = api;
  return api;
}

/** Motion recipe ⑫ Segmented indicator slide (v0.18.0): opt-in enhancement for native radio segmented
 *  (add data-ds-segmented-slide or call explicitly). Injects .ds-segmented-thumb into the checked
 *  label and slides it with WAAPI translate 160ms (--ds-duration-tick / --ds-ease-out); initial /
 *  programmatic refresh / reduce = instant; no width transition.
 *  @param {Element} el .ds-segmented container
 *  @returns {{ refresh: () => void, destroy: () => void }} */
export function initSegmentSlide(el) {
  if (!el || typeof el.querySelectorAll !== 'function') throw new TypeError('initSegmentSlide: segmented element is required');
  if (el.__dsSegmentApi) return el.__dsSegmentApi;
  const doc = el.ownerDocument || document;
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : {});
  el.classList.add('ds-segmented', 'ds-segmented--slide');
  const thumb = doc.createElement('span');
  thumb.className = 'ds-segmented-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  const labels = () => qsa(el, '.ds-segmented-item');
  function ensureLabel(label) {
    if (qsa(label, '.ds-segmented-label').length) return;
    const wrap = doc.createElement('span');
    wrap.className = 'ds-segmented-label';
    while (label.firstChild) wrap.appendChild(label.firstChild);
    label.appendChild(wrap);
  }
  function inputForLabel(label, allLabels) {
    const id = label.getAttribute('for');
    const inputs = qsa(el, '.ds-segmented-input');
    if (id) {
      const match = inputs.find((inp) => inp.id === id);
      if (match) return match;
    }
    const idx = allLabels.indexOf(label);
    return inputs[idx] || null;
  }
  function checkedLabel() {
    const all = labels();
    for (let i = 0; i < all.length; i += 1) {
      const inp = inputForLabel(all[i], all);
      if (inp && inp.checked) return all[i];
    }
    return null;
  }
  function place(animate) {
    const target = checkedLabel();
    if (!target) {
      if (thumb.parentNode) thumb.parentNode.removeChild(thumb);
      return;
    }
    const prev = thumb.parentNode;
    if (prev === target) return;
    const canAnimate = Boolean(animate) && !docReduced(win) && typeof thumb.animate === 'function' && typeof thumb.getBoundingClientRect === 'function';
    const first = canAnimate && prev ? thumb.getBoundingClientRect() : null;
    target.insertBefore(thumb, target.firstChild);
    if (!canAnimate || !first) return;
    const last = thumb.getBoundingClientRect();
    if (!last || (last.width === 0 && last.height === 0)) return;
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    thumb.animate(
      [{ transform: 'translate(' + dx + 'px, ' + dy + 'px)' }, { transform: 'translate(0, 0)' }],
      { duration: readCssMs(thumb, '--ds-duration-tick', 160), easing: readCssEasing(thumb, '--ds-ease-out', 'cubic-bezier(0.16, 1, 0.3, 1)') }
    );
  }
  const onChange = () => place(true);
  labels().forEach(ensureLabel);
  el.addEventListener('change', onChange);
  place(false);
  const api = {
    refresh() { labels().forEach(ensureLabel); place(false); },
    destroy() {
      el.removeEventListener('change', onChange);
      if (thumb.parentNode) thumb.parentNode.removeChild(thumb);
      el.classList.remove('ds-segmented--slide');
      delete el.__dsSegmentApi;
    }
  };
  el.__dsSegmentApi = api;
  return api;
}

/** Motion recipe ⑰ List FLIP (v0.18.0): reorder / insert list rows with WAAPI transform + opacity only.
 *  Existing rows glide from their old Y to the new Y (200ms --ds-duration-glide / --ds-ease-out);
 *  newly inserted rows fade 100ms (--ds-duration-fade / --ds-ease-out); removed rows drop instantly;
 *  hidden / zero-size rows are skipped; reduce or { animate: false } = instant (use for first render /
 *  resets / view switches). Never animates height / margin; no animation library.
 *  @param {Element} list parent container
 *  @param {object} [options] { itemSelector?: string } (default: direct element children)
 *  @returns {{ run: (mutate: () => any, opts?: { animate?: boolean }) => any }} */
export function initFlipList(list, options = {}) {
  if (!list || typeof list.querySelectorAll !== 'function') throw new TypeError('initFlipList: list element is required');
  const doc = list.ownerDocument || document;
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : {});
  const opts = options || {};
  const itemSelector = typeof opts.itemSelector === 'string' ? opts.itemSelector : null;
  function items() {
    if (itemSelector) return qsa(list, itemSelector);
    return elementChildren(list);
  }
  function rectOf(el) {
    if (typeof el.getBoundingClientRect !== 'function') return null;
    const r = el.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) return null;
    return r;
  }
  function run(mutate, runOpts = {}) {
    if (typeof mutate !== 'function') return undefined;
    const animate = runOpts.animate !== false && !docReduced(win);
    const before = new Map();
    if (animate) items().forEach((el) => { const r = rectOf(el); if (r) before.set(el, r); });
    const result = mutate();
    if (!animate) return result;
    const glide = readCssMs(list, '--ds-duration-glide', 200);
    const fade = readCssMs(list, '--ds-duration-fade', 100);
    const easing = readCssEasing(list, '--ds-ease-out', 'cubic-bezier(0.16, 1, 0.3, 1)');
    items().forEach((el) => {
      if (typeof el.animate !== 'function') return;
      const last = rectOf(el);
      if (!last) return;
      const first = before.get(el);
      if (first) {
        const dy = first.top - last.top;
        if (Math.abs(dy) > 0.5) {
          el.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }], { duration: glide, easing });
        }
      } else {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fade, easing });
      }
    });
    return result;
  }
  return { run };
}

/** Motion v0.18.0 recipe ㉑ choreography helper (chat fold / reading anchor): no height / margin /
 *  scrollTop animation. Collapse: body fades out 100ms (--ds-duration-fade / ease-in) -> instant layout
 *  (body.hidden = true) -> following content compensates with translateY(+H -> 0) 180ms ease-out.
 *  Expand: body unhidden -> body opacity 0->1 + following translateY(-H -> 0), 180ms ease-out.
 *  Reduced motion / { animate: false } / missing WAAPI / zero-height = instant toggle.
 *  @param {Element} body element to show/hide (gets hidden attribute)
 *  @param {Element} following following content container (translate compensation only)
 *  @param {object} [options] { open?: boolean, animate?: boolean }
 *  @returns {{ collapse: (opts?: { animate?: boolean }) => void, expand: (opts?: { animate?: boolean }) => void, toggle: (opts?: { animate?: boolean }) => void, setOpen: (open: boolean, opts?: { animate?: boolean }) => void, isOpen: () => boolean, destroy: () => void }} */
export function initCollapseMotion(body, following, options = {}) {
  if (!body || !following) throw new TypeError('initCollapseMotion: body and following elements are required');
  const doc = body.ownerDocument || document;
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : {});
  const opts = options || {};
  let open = opts.open !== false;
  let destroyed = false;
  let busy = false;
  let timers = [];
  let anims = [];
  body.hidden = !open;
  function later(fn, ms) {
    const id = setTimeout(() => {
      timers = timers.filter((t) => t !== id);
      if (!destroyed) fn();
    }, Math.max(0, ms));
    timers.push(id);
    return id;
  }
  function cancelPending() {
    timers.forEach((id) => clearTimeout(id));
    timers = [];
    anims.forEach((a) => { try { if (a && typeof a.cancel === 'function') a.cancel(); } catch (e) { /* ignore */ } });
    anims = [];
    busy = false;
  }
  function heightOf(el) {
    if (typeof el.getBoundingClientRect === 'function') {
      const r = el.getBoundingClientRect();
      if (r && r.height > 0) return r.height;
    }
    const oh = Number(el.offsetHeight);
    return Number.isFinite(oh) && oh > 0 ? oh : 0;
  }
  function canAnimate() {
    return opts.animate !== false && !docReduced(win) && typeof body.animate === 'function' && typeof following.animate === 'function';
  }
  function collapse(flags = {}) {
    if (destroyed || !open) return;
    cancelPending();
    open = false;
    const animate = flags.animate !== false && canAnimate();
    const h = animate ? heightOf(body) : 0;
    if (!animate || !(h > 0)) {
      body.hidden = true;
      return;
    }
    busy = true;
    const fade = readCssMs(body, '--ds-duration-fade', 100);
    const glide = readCssMs(body, '--ds-duration-base', 180);
    const fadeAnim = body.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fade, easing: readCssEasing(body, '--ds-ease-in', 'cubic-bezier(0.4, 0, 1, 1)'), fill: 'both' });
    if (fadeAnim) anims.push(fadeAnim);
    later(() => {
      if (fadeAnim && typeof fadeAnim.cancel === 'function') fadeAnim.cancel();
      body.hidden = true;
      const followAnim = following.animate(
        [{ transform: 'translateY(' + h + 'px)' }, { transform: 'translateY(0)' }],
        { duration: glide, easing: readCssEasing(body, '--ds-ease-out', 'cubic-bezier(0.16, 1, 0.3, 1)') }
      );
      if (followAnim) anims.push(followAnim);
      later(() => { busy = false; anims = []; }, glide);
    }, fade);
    void busy;
  }
  function expand(flags = {}) {
    if (destroyed || open) return;
    cancelPending();
    open = true;
    body.hidden = false;
    const animate = flags.animate !== false && canAnimate();
    const h = animate ? heightOf(body) : 0;
    if (!animate || !(h > 0)) return;
    const glide = readCssMs(body, '--ds-duration-base', 180);
    const easing = readCssEasing(body, '--ds-ease-out', 'cubic-bezier(0.16, 1, 0.3, 1)');
    const bodyAnim = body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: glide, easing });
    const followAnim = following.animate(
      [{ transform: 'translateY(' + (-h) + 'px)' }, { transform: 'translateY(0)' }],
      { duration: glide, easing }
    );
    if (bodyAnim) anims.push(bodyAnim);
    if (followAnim) anims.push(followAnim);
    busy = true;
    later(() => { busy = false; anims = []; }, glide);
    void busy;
  }
  function setOpen(next, flags = {}) {
    if (next) expand(flags);
    else collapse(flags);
  }
  return {
    collapse,
    expand,
    toggle(flags = {}) { setOpen(!open, flags); },
    setOpen,
    isOpen() { return open; },
    destroy() {
      destroyed = true;
      cancelPending();
      body.hidden = !open;
    }
  };
}

/** Motion recipe ㉒ TextShimmer (v0.18.0 runtime-only status shimmer; motion-change approved).
 *  Wraps the element content into .ds-shimmer-base and appends an inert aria-hidden duplicate
 *  .ds-shimmer-hi (mask sweep 1500ms steps(48,end), 300ms delay, infinite only while .is-running;
 *  reduced motion hides the decorative layer via CSS). Plain status text only, never decorative titles.
 *  @param {Element} el status text element
 *  @param {object} [options] { running?: boolean } (default true — runtime helper starts animating)
 *  @returns {{ setText: (text: string) => void, setRunning: (on: boolean) => void, destroy: () => void }} */
export function initTextShimmer(el, options = {}) {
  if (!el || typeof el.appendChild !== 'function') throw new TypeError('initTextShimmer: element is required');
  if (el.__dsShimmerApi) return el.__dsShimmerApi;
  const doc = el.ownerDocument || document;
  const opts = options || {};
  el.classList.add('ds-shimmer');
  let base = el.querySelector('.ds-shimmer-base');
  let hi = el.querySelector('.ds-shimmer-hi');
  let created = false;
  if (!base || !hi) {
    const original = Array.prototype.slice.call(el.childNodes);
    base = doc.createElement('span');
    base.className = 'ds-shimmer-base';
    original.forEach((n) => base.appendChild(n));
    hi = doc.createElement('span');
    hi.className = 'ds-shimmer-hi';
    hi.setAttribute('aria-hidden', 'true');
    hi.setAttribute('inert', '');
    hi.textContent = base.textContent;
    el.appendChild(base);
    el.appendChild(hi);
    created = true;
  }
  if (!hi.hasAttribute('inert')) hi.setAttribute('inert', '');
  if (!hi.hasAttribute('aria-hidden')) hi.setAttribute('aria-hidden', 'true');
  if (opts.running === false) el.classList.remove('is-running');
  else if (opts.running === true || (opts.running === undefined && created)) el.classList.add('is-running');
  const api = {
    setText(text) {
      const value = text == null ? '' : String(text);
      base.textContent = value;
      hi.textContent = value;
    },
    setRunning(on) { el.classList.toggle('is-running', Boolean(on)); },
    destroy() {
      if (hi.parentNode) hi.parentNode.removeChild(hi);
      if (base.parentNode) {
        while (base.firstChild) el.appendChild(base.firstChild);
        base.parentNode.removeChild(base);
      }
      el.classList.remove('ds-shimmer', 'is-running');
      delete el.__dsShimmerApi;
    }
  };
  el.__dsShimmerApi = api;
  return api;
}

/** Bind everything. Safe to call multiple times (guard against double-binding tabs/modals/tables). */
export function initBehaviors(root = document) {
  initFocusModality(root);
  initTabs(root);
  initModals(root);
  initDataTables(root);
  qsa(root, '[data-ds-highlight-list]').forEach((el) => initHighlightList(el));
  qsa(root, '.ds-segmented[data-ds-segmented-slide]').forEach((el) => initSegmentSlide(el));
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initBehaviors());
  } else {
    initBehaviors();
  }
}
