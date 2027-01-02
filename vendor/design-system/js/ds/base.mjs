/* Calm Technical · js/ds/base.mjs — shared helpers for <ds-*> web components.
 * Runtime contract: light DOM, ds-* class + data-ds-state only. Zag internals stay inside the wrapper. */
import { iconSvg } from '../icons.mjs';

let _uid = 0;
export function nextUid(prefix) {
  _uid += 1;
  return `ds-${prefix}-${_uid}`;
}

export function defineElement(name, ctor) {
  if (typeof customElements !== 'undefined' && !customElements.get(name)) {
    customElements.define(name, ctor);
  }
}

export function dsSetState(el, value) {
  if (el && el.getAttribute('data-ds-state') !== value) el.setAttribute('data-ds-state', value);
}

export function dsToggle(el, attr, on) {
  if (!el) return;
  if (on) { if (!el.hasAttribute(attr)) el.setAttribute(attr, ''); }
  else if (el.hasAttribute(attr)) el.removeAttribute(attr);
}

export function dsEvent(host, type, detail) {
  host.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
}

export function dsAttrBool(host, name) {
  return host.hasAttribute(name);
}

export function dsAttrNum(host, name, fallback) {
  const raw = host.getAttribute(name);
  if (raw == null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function dsIconChevron() {
  return iconSvg('chevron-down');
}

export function dsIconCheck() {
  return iconSvg('check');
}

/* First author-supplied trigger: [slot="trigger"] or first element matching selector. */
export function dsPickTrigger(host, selector = 'button, [slot="trigger"]') {
  const children = Array.from(host.children);
  return children.find((el) => el.getAttribute('slot') === 'trigger') || children.find((el) => el.matches(selector)) || null;
}
