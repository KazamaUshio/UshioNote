/* <ds-drawer> — E3 modal side panel on a native <dialog> (showModal + focus trap + Esc + backdrop).
 * Attributes: open (boolean, reflect), title (required accessible name), description, side ("right"|"left", default "right"), aria-label (fallback name).
 * Properties: open (boolean, two-way). Events: ds-open-change { open }.
 * Zero third-party runtime dependency: native <dialog> provides modal semantics; light DOM only. */
import { nextUid, defineElement, dsEvent, dsToggle, dsSetState } from './base.mjs';
import { iconSvg } from '../icons.mjs';

const ICON_CLOSE = iconSvg('x');
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function el(tag, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  return node;
}
function isVisible(node) {
  return Boolean(node && node.getClientRects().length > 0);
}

export class DsDrawer extends HTMLElement {
  static get observedAttributes() { return ['open', 'title', 'description', 'side', 'aria-label']; }

  constructor() {
    super();
    this._uid = nextUid('drawer');
    this._mounted = false;
    this._built = false;
    this._reflect = false;
    this._isOpen = false;
    this._returnFocus = null;
  }

  get open() { return this.hasAttribute('open'); }
  set open(v) { this.toggleAttribute('open', Boolean(v)); }

  connectedCallback() {
    if (this._mounted) return;
    this._mounted = true;
    if (!this._built) this._build();
    this._syncSide();
    this._syncLabels();
    if (this.hasAttribute('open')) this._open(false);
    else dsSetState(this, 'closed');
  }

  disconnectedCallback() {
    this._mounted = false;
    this._isOpen = false;
    if (this._dialog && this._dialog.open) {
      try { this._dialog.close(); } catch { /* ignore */ }
    }
  }

  _build() {
    const uid = this._uid;
    this._dialog = el('dialog', 'ds-drawer');
    this._dialog.setAttribute('aria-modal', 'true');
    this._dialog.tabIndex = -1;
    this._dialog.setAttribute('data-side', 'right');

    const header = el('header', 'ds-drawer-header');
    const heading = el('div', 'ds-drawer-heading');
    this._title = el('h2', 'ds-drawer-title');
    this._title.id = `${uid}-title`;
    this._desc = el('p', 'ds-drawer-desc');
    this._desc.id = `${uid}-desc`;
    heading.append(this._title, this._desc);

    this._close = el('button', 'ds-btn ds-btn--ghost ds-btn--icon ds-btn--sm ds-drawer-close');
    this._close.type = 'button';
    this._close.setAttribute('aria-label', '关闭抽屉');
    this._close.innerHTML = ICON_CLOSE;
    this._close.addEventListener('click', () => { if (this._dialog.open) this._dialog.close(); });
    header.append(heading, this._close);

    this._body = el('div', 'ds-drawer-body');
    const kids = Array.from(this.children);
    for (const kid of kids) this._body.appendChild(kid);
    this._dialog.append(header, this._body);
    this.appendChild(this._dialog);

    this._dialog.addEventListener('click', (e) => {
      if (e.target !== this._dialog) return;
      const r = this._dialog.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) this._dialog.close();
    });
    this._dialog.addEventListener('close', () => this._onNativeClose());
    this._built = true;
  }

  _syncLabels() {
    if (!this._built) return;
    const title = (this.getAttribute('title') || '').trim();
    const aria = (this.getAttribute('aria-label') || '').trim();
    const desc = (this.getAttribute('description') || '').trim();
    if (title) {
      this._title.textContent = title;
      this._title.hidden = false;
      this._dialog.setAttribute('aria-labelledby', this._title.id);
      this._dialog.removeAttribute('aria-label');
    } else {
      this._title.textContent = '';
      this._title.hidden = true;
      this._dialog.removeAttribute('aria-labelledby');
      this._dialog.setAttribute('aria-label', aria || '抽屉');
    }
    if (desc) {
      this._desc.textContent = desc;
      this._desc.hidden = false;
      this._dialog.setAttribute('aria-describedby', this._desc.id);
    } else {
      this._desc.textContent = '';
      this._desc.hidden = true;
      this._dialog.removeAttribute('aria-describedby');
    }
  }

  _syncSide() {
    if (!this._built) return;
    const left = this.getAttribute('side') === 'left';
    this._dialog.setAttribute('data-side', left ? 'left' : 'right');
  }

  _open(emit) {
    if (!this._built || !this._mounted) return;
    if (this._dialog.open) { this._isOpen = true; return; }
    const active = document.activeElement;
    this._returnFocus = active && active !== document.body && !this.contains(active) && typeof active.focus === 'function' ? active : null;
    try { this._dialog.showModal(); } catch { return; }
    this._isOpen = true;
    this._reflect = true;
    dsToggle(this, 'open', true);
    this._reflect = false;
    dsSetState(this, 'open');
    dsSetState(this._dialog, 'open');
    this._focusInitial();
    if (emit) dsEvent(this, 'ds-open-change', { open: true });
  }

  _focusInitial() {
    const explicit = this._dialog.querySelector('[data-ds-autofocus]');
    let target = explicit && isVisible(explicit) ? explicit : null;
    if (!target) target = Array.from(this._body.querySelectorAll(FOCUSABLE)).find(isVisible) || null;
    if (!target) target = this._close;
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
    else this._dialog.focus({ preventScroll: true });
  }

  _onNativeClose() {
    const was = this._isOpen;
    this._isOpen = false;
    if (!this._mounted) return;
    this._reflect = true;
    if (this.hasAttribute('open')) this.removeAttribute('open');
    this._reflect = false;
    dsSetState(this, 'closed');
    dsSetState(this._dialog, 'closed');
    if (!was) return;
    const rf = this._returnFocus;
    this._returnFocus = null;
    const ae = document.activeElement;
    if (rf && rf.isConnected && typeof rf.focus === 'function' && (!ae || ae === document.body || this.contains(ae))) {
      rf.focus({ preventScroll: true });
    }
    dsEvent(this, 'ds-open-change', { open: false });
  }

  attributeChangedCallback(name) {
    if (name === 'title' || name === 'description' || name === 'aria-label') { this._syncLabels(); return; }
    if (name === 'side') { this._syncSide(); return; }
    if (name === 'open') {
      if (!this._built || !this._mounted || this._reflect) return;
      if (this.hasAttribute('open')) this._open(true);
      else if (this._dialog.open) this._dialog.close();
    }
  }
}

defineElement('ds-drawer', DsDrawer);
