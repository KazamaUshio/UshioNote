/* <ds-copy-button> — copy text to the clipboard with fallback + polite live announcement (E0, native, zero runtime deps).
 * Attributes: value (text to copy; takes precedence), from (optional CSS selector: reads input/textarea value or textContent),
 *             label (default "复制"), copied-label (default "已复制"), disabled, aria-label (optional button name override),
 *             appearance ("default" | "icon"; default keeps the bordered label button, icon = borderless 40px icon-only).
 * Properties: value, from, label, copiedLabel, disabled, appearance (two-way with attributes).
 * Copy-row pattern (v0.15.2): <ds-copy-button class="ds-copy-row" appearance="icon" value="…" aria-label="…"> with
 *   .ds-copy-row-label + .ds-copy-row-value children; the inner button overlays the whole row (click anywhere copies).
 * Events: ds-copy { value } on success; ds-copy-error { value, reason } on failure (reason: empty | fallback).
 * Inner <button type="button" class="ds-btn ds-btn--secondary ds-btn--sm ds-copy-btn"> + copy/check icons + .ds-copy-label
 * + .ds-copy-status[role=status][aria-live=polite]. Success switches label to copied-label and data-ds-state="copied"
 * for ~1600 ms, then restores; Enter/Space work natively on the button. */
import { defineElement, dsEvent, dsSetState, dsToggle } from './base.mjs';
import { iconSvg } from '../icons.mjs';

const ICON_COPY = iconSvg('copy', { className: 'ds-copy-icon ds-copy-icon--copy' });
const ICON_CHECK = iconSvg('check', { className: 'ds-copy-icon ds-copy-icon--check' });
const FEEDBACK_MS = 1600;

export class DsCopyButton extends HTMLElement {
  static get observedAttributes() { return ['value', 'from', 'label', 'copied-label', 'disabled', 'aria-label', 'appearance']; }

  constructor() {
    super();
    this._mounted = false;
    this._built = false;
    this._timer = null;
    this._state = 'idle';
  }

  get value() { return this.getAttribute('value') ?? ''; }
  set value(v) { if (v == null) this.removeAttribute('value'); else this.setAttribute('value', String(v)); }
  get from() { return this.getAttribute('from') || ''; }
  set from(v) { if (v) this.setAttribute('from', String(v)); else this.removeAttribute('from'); }
  get label() { const raw = this.getAttribute('label'); return raw == null || raw === '' ? '复制' : raw; }
  set label(v) { if (v == null) this.removeAttribute('label'); else this.setAttribute('label', String(v)); }
  get copiedLabel() { const raw = this.getAttribute('copied-label'); return raw == null || raw === '' ? '已复制' : raw; }
  set copiedLabel(v) { if (v == null) this.removeAttribute('copied-label'); else this.setAttribute('copied-label', String(v)); }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', Boolean(v)); }
  get appearance() { return this.getAttribute('appearance') === 'icon' ? 'icon' : 'default'; }
  set appearance(v) { if (v === 'icon') this.setAttribute('appearance', 'icon'); else this.removeAttribute('appearance'); }

  connectedCallback() {
    if (this._mounted) return;
    this._mounted = true;
    if (!this._built) this._build();
    this._sync();
  }

  disconnectedCallback() {
    this._mounted = false;
    this._resetFeedback();
  }

  _build() {
    this._button = document.createElement('button');
    this._button.type = 'button';
    this._button.className = 'ds-btn ds-btn--secondary ds-btn--sm ds-copy-btn';
    this._button.innerHTML = ICON_COPY + ICON_CHECK;
    this._label = document.createElement('span');
    this._label.className = 'ds-copy-label';
    this._button.appendChild(this._label);
    this._button.addEventListener('click', () => this._onClick());
    this._status = document.createElement('span');
    this._status.className = 'ds-copy-status ds-sr-only';
    this._status.setAttribute('role', 'status');
    this._status.setAttribute('aria-live', 'polite');
    this.append(this._button, this._status);
    this._built = true;
  }

  _sync() {
    if (!this._built) return;
    const disabled = this.disabled;
    this._button.disabled = disabled;
    dsToggle(this, 'data-ds-disabled', disabled);
    if (this._state === 'idle') this._label.textContent = this.label;
    const icon = this.appearance === 'icon';
    this.setAttribute('data-ds-appearance', icon ? 'icon' : 'default');
    this._button.classList.toggle('ds-copy-btn--icon', icon);
    this._button.classList.toggle('ds-btn--icon', icon);
    this._label.classList.toggle('ds-sr-only', icon || this.classList.contains('ds-copy-row'));
    this._applyAria(icon);
    dsSetState(this, this._state);
    dsSetState(this._button, this._state);
  }

  _applyAria(icon = this.appearance === 'icon') {
    const aria = (this.getAttribute('aria-label') || '').trim();
    if (aria) this._button.setAttribute('aria-label', aria);
    else if (icon) this._button.setAttribute('aria-label', this._state === 'copied' ? this.copiedLabel : this.label);
    else this._button.removeAttribute('aria-label');
  }

  _resolveText() {
    if (this.hasAttribute('value')) return this.getAttribute('value') ?? '';
    const sel = this.from;
    if (!sel) return '';
    let target = null;
    try { target = document.querySelector(sel); } catch { target = null; }
    if (!target) return '';
    const tag = target.tagName;
    if ((tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') && typeof target.value === 'string') return target.value;
    return (target.textContent || '').trim();
  }

  async _onClick() {
    if (this.disabled) return;
    const text = this._resolveText();
    if (!text) { this._fail('', 'empty'); return; }
    let ok = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch { ok = false; }
    if (!ok) ok = this._fallbackCopy(text);
    if (ok) this._success(text);
    else this._fail(text, 'fallback');
  }

  _fallbackCopy(text) {
    try {
      if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false;
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.setAttribute('aria-hidden', 'true');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      const prev = document.activeElement;
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
      if (prev && typeof prev.focus === 'function') prev.focus({ preventScroll: true });
      return ok;
    } catch { return false; }
  }

  _success(text) {
    this._state = 'copied';
    this._label.textContent = this.copiedLabel;
    this._status.textContent = this.copiedLabel;
    dsSetState(this, 'copied');
    dsSetState(this._button, 'copied');
    this._applyAria();
    dsEvent(this, 'ds-copy', { value: text });
    this._scheduleReset();
  }

  _fail(text, reason) {
    this._state = 'error';
    this._status.textContent = '复制失败';
    dsSetState(this, 'error');
    dsSetState(this._button, 'error');
    this._applyAria();
    dsEvent(this, 'ds-copy-error', { value: text, reason });
    this._scheduleReset();
  }

  _scheduleReset() {
    this._clearTimer();
    this._timer = setTimeout(() => {
      this._timer = null;
      if (!this._mounted) return;
      this._resetFeedback();
    }, FEEDBACK_MS);
  }

  _resetFeedback() {
    this._clearTimer();
    if (this._state === 'idle') return;
    this._state = 'idle';
    if (!this._built) return;
    this._label.textContent = this.label;
    this._status.textContent = '';
    dsSetState(this, 'idle');
    dsSetState(this._button, 'idle');
    this._applyAria();
  }

  _clearTimer() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
  }

  attributeChangedCallback() {
    if (!this._built) return;
    this._sync();
  }
}

defineElement('ds-copy-button', DsCopyButton);
