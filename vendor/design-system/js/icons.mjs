/*! Calm Technical · js/icons.mjs — GENERATED FILE, DO NOT EDIT BY HAND.
 * Source: icons/icons.json · Generator: scripts/build-icons.mjs
 * Geometry: 38 icons from Lucide 1.98.0 (ISC; see icons/LICENSE-lucide.txt) + 9 calm-technical original icons.
 * Version: 0.18.0 · 47 icons · grid 24 · stroke 1.5 (round cap/join) · sizes 12/16/20/24
 * Usage: icon(name, { size, label, className }) -> SVGElement (browser DOM) · iconSvg(name, opts) -> string (SSR/Node)
 */
const ICON_LIBRARY_DATA = {"version":"0.18.0","grid":24,"strokeWidth":1.5,"sizes":{"xs":12,"sm":16,"md":20,"lg":24}};
const ICON_META_DATA = {
  "chevron-down": {"source":"lucide","lucideName":"chevron-down","category":"navigation","tags":["expand","dropdown","collapse"],"aria":"decorative","since":"0.15.0"},
  "chevron-up": {"source":"lucide","lucideName":"chevron-up","category":"navigation","tags":["collapse","expand","up"],"aria":"decorative","since":"0.15.0"},
  "chevron-left": {"source":"lucide","lucideName":"chevron-left","category":"navigation","tags":["previous","back","prev"],"aria":"decorative","since":"0.15.0"},
  "chevron-right": {"source":"lucide","lucideName":"chevron-right","category":"navigation","tags":["next","forward"],"aria":"decorative","since":"0.15.0"},
  "check": {"source":"lucide","lucideName":"check","category":"action","tags":["done","confirm","selected"],"aria":"decorative","since":"0.15.0"},
  "x": {"source":"lucide","lucideName":"x","category":"action","tags":["close","dismiss","remove","clear"],"aria":"decorative","since":"0.15.0"},
  "plus": {"source":"lucide","lucideName":"plus","category":"action","tags":["add","increment","new"],"aria":"decorative","since":"0.15.0"},
  "minus": {"source":"lucide","lucideName":"minus","category":"action","tags":["remove","decrement","dash"],"aria":"decorative","since":"0.15.0"},
  "calendar": {"source":"calm-technical","category":"form","tags":["date","schedule","picker"],"aria":"decorative","since":"0.15.0"},
  "clock": {"source":"calm-technical","category":"form","tags":["time","schedule","picker"],"aria":"decorative","since":"0.15.0"},
  "copy": {"source":"calm-technical","category":"action","tags":["clipboard","duplicate"],"aria":"decorative","since":"0.15.0"},
  "upload": {"source":"calm-technical","category":"action","tags":["file","import"],"aria":"decorative","since":"0.15.0"},
  "circle-alert": {"source":"calm-technical","category":"status","tags":["error","danger","warning","alert"],"aria":"semantic","since":"0.15.0"},
  "circle-check": {"source":"calm-technical","category":"status","tags":["success","done","complete"],"aria":"semantic","since":"0.15.0"},
  "list": {"source":"calm-technical","category":"object","tags":["items","menu","lines"],"aria":"decorative","since":"0.15.0"},
  "message-square": {"source":"calm-technical","category":"object","tags":["chat","comment","message"],"aria":"decorative","since":"0.15.0"},
  "arrow-up": {"source":"lucide","lucideName":"arrow-up","category":"navigation","tags":["sort","ascending","up"],"aria":"decorative","since":"0.15.0"},
  "arrow-down": {"source":"lucide","lucideName":"arrow-down","category":"navigation","tags":["sort","descending","down"],"aria":"decorative","since":"0.15.0"},
  "chevrons-up-down": {"source":"lucide","lucideName":"chevrons-up-down","category":"navigation","tags":["sort","unsorted","select"],"aria":"decorative","since":"0.15.0"},
  "search": {"source":"lucide","lucideName":"search","category":"action","tags":["find","filter","query"],"aria":"decorative","since":"0.15.0"},
  "settings": {"source":"lucide","lucideName":"settings","category":"action","tags":["gear","preferences","config"],"aria":"decorative","since":"0.15.0"},
  "user": {"source":"lucide","lucideName":"user","category":"object","tags":["account","profile","person"],"aria":"decorative","since":"0.15.0"},
  "lock": {"source":"lucide","lucideName":"lock","category":"action","tags":["secure","password","private"],"aria":"decorative","since":"0.15.0"},
  "eye": {"source":"lucide","lucideName":"eye","category":"action","tags":["view","show","visible"],"aria":"decorative","since":"0.15.0"},
  "eye-off": {"source":"lucide","lucideName":"eye-off","category":"action","tags":["hide","hidden","invisible"],"aria":"decorative","since":"0.15.0"},
  "bell": {"source":"lucide","lucideName":"bell","category":"action","tags":["notification","alert","notify"],"aria":"decorative","since":"0.15.0"},
  "house": {"source":"lucide","lucideName":"house","category":"navigation","tags":["home","start"],"aria":"decorative","since":"0.15.0"},
  "menu": {"source":"lucide","lucideName":"menu","category":"navigation","tags":["hamburger","nav","lines"],"aria":"decorative","since":"0.15.0"},
  "ellipsis": {"source":"lucide","lucideName":"ellipsis","category":"navigation","tags":["more","overflow","dots"],"aria":"decorative","since":"0.15.0"},
  "external-link": {"source":"lucide","lucideName":"external-link","category":"navigation","tags":["open","new-window","outbound"],"aria":"decorative","since":"0.15.0"},
  "download": {"source":"lucide","lucideName":"download","category":"action","tags":["export","save","file"],"aria":"decorative","since":"0.15.0"},
  "refresh-cw": {"source":"lucide","lucideName":"refresh-cw","category":"action","tags":["reload","sync","retry"],"aria":"decorative","since":"0.15.0"},
  "trash-2": {"source":"lucide","lucideName":"trash-2","category":"action","tags":["delete","remove","bin"],"aria":"decorative","since":"0.15.0"},
  "pencil": {"source":"lucide","lucideName":"pencil","category":"action","tags":["edit","rename","write"],"aria":"decorative","since":"0.15.0"},
  "filter": {"source":"lucide","lucideName":"filter","category":"action","tags":["funnel","sort","refine"],"aria":"decorative","since":"0.15.0"},
  "save": {"source":"lucide","lucideName":"save","category":"action","tags":["store","disk","write"],"aria":"decorative","since":"0.15.0"},
  "folder": {"source":"lucide","lucideName":"folder","category":"object","tags":["directory","files"],"aria":"decorative","since":"0.15.0"},
  "file": {"source":"lucide","lucideName":"file","category":"object","tags":["document","page"],"aria":"decorative","since":"0.15.0"},
  "info": {"source":"lucide","lucideName":"info","category":"status","tags":["information","help","note"],"aria":"semantic","since":"0.15.0"},
  "triangle-alert": {"source":"lucide","lucideName":"triangle-alert","category":"status","tags":["warning","alert","caution"],"aria":"semantic","since":"0.15.0"},
  "circle-help": {"source":"lucide","lucideName":"circle-help","category":"status","tags":["help","question","support"],"aria":"semantic","since":"0.15.0"},
  "git-branch": {"source":"lucide","lucideName":"git-branch","category":"object","tags":["branch","version","fork"],"aria":"decorative","since":"0.15.0"},
  "sun": {"source":"lucide","lucideName":"sun","category":"theme","tags":["light","theme","bright"],"aria":"decorative","since":"0.15.0"},
  "moon": {"source":"lucide","lucideName":"moon","category":"theme","tags":["dark","theme","night"],"aria":"decorative","since":"0.15.0"},
  "square": {"source":"lucide","lucideName":"square","category":"action","tags":["stop","square","halt"],"aria":"decorative","since":"0.15.5"},
  "maximize": {"source":"lucide","lucideName":"maximize","category":"action","tags":["window","maximize","expand"],"aria":"decorative","since":"0.15.5"},
  "restore": {"source":"calm-technical","category":"action","tags":["window","restore","unmaximize"],"aria":"decorative","since":"0.15.5"}
};
const ICON_BODY_DATA = {
  "chevron-down": [["path",{"d":"m6 9 6 6 6-6"}]],
  "chevron-up": [["path",{"d":"m18 15-6-6-6 6"}]],
  "chevron-left": [["path",{"d":"m15 18-6-6 6-6"}]],
  "chevron-right": [["path",{"d":"m9 18 6-6-6-6"}]],
  "check": [["path",{"d":"M20 6 9 17l-5-5"}]],
  "x": [["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]],
  "plus": [["path",{"d":"M5 12h14"}],["path",{"d":"M12 5v14"}]],
  "minus": [["path",{"d":"M5 12h14"}]],
  "calendar": [["rect",{"x":3,"y":5,"width":18,"height":16,"rx":2}],["path",{"d":"M8 3v4M16 3v4M3 11h18"}]],
  "clock": [["circle",{"cx":12,"cy":12,"r":9}],["path",{"d":"M12 7v5l3 2"}]],
  "copy": [["rect",{"x":9,"y":9,"width":11,"height":11,"rx":2}],["path",{"d":"M5 15V5a2 2 0 0 1 2-2h10"}]],
  "upload": [["path",{"d":"M12 16V4"}],["path",{"d":"m7 9 5-5 5 5"}],["path",{"d":"M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"}]],
  "circle-alert": [["circle",{"cx":12,"cy":12,"r":9}],["path",{"d":"M12 7v6M12 16.5v.5"}]],
  "circle-check": [["circle",{"cx":12,"cy":12,"r":9}],["path",{"d":"m8.5 12.5 2.5 2.5 4.5-5"}]],
  "list": [["path",{"d":"M4 7h16M4 12h16M4 17h10"}]],
  "message-square": [["path",{"d":"M4 5h16v11H8l-4 4z"}]],
  "arrow-up": [["path",{"d":"m5 12 7-7 7 7"}],["path",{"d":"M12 19V5"}]],
  "arrow-down": [["path",{"d":"M12 5v14"}],["path",{"d":"m19 12-7 7-7-7"}]],
  "chevrons-up-down": [["path",{"d":"m7 15 5 5 5-5"}],["path",{"d":"m7 9 5-5 5 5"}]],
  "search": [["path",{"d":"m21 21-4.34-4.34"}],["circle",{"cx":11,"cy":11,"r":8}]],
  "settings": [["path",{"d":"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"}],["circle",{"cx":12,"cy":12,"r":3}]],
  "user": [["path",{"d":"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"}],["circle",{"cx":12,"cy":7,"r":4}]],
  "lock": [["rect",{"x":3,"y":11,"width":18,"height":11,"rx":2}],["path",{"d":"M7 11V7a5 5 0 0 1 10 0v4"}]],
  "eye": [["path",{"d":"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"}],["circle",{"cx":12,"cy":12,"r":3}]],
  "eye-off": [["path",{"d":"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49"}],["path",{"d":"M14.084 14.158a3 3 0 0 1-4.242-4.242"}],["path",{"d":"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"}],["path",{"d":"m2 2 20 20"}]],
  "bell": [["path",{"d":"M10.268 21a2 2 0 0 0 3.464 0"}],["path",{"d":"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"}]],
  "house": [["path",{"d":"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"}],["path",{"d":"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"}]],
  "menu": [["path",{"d":"M4 5h16"}],["path",{"d":"M4 12h16"}],["path",{"d":"M4 19h16"}]],
  "ellipsis": [["circle",{"cx":12,"cy":12,"r":1}],["circle",{"cx":19,"cy":12,"r":1}],["circle",{"cx":5,"cy":12,"r":1}]],
  "external-link": [["path",{"d":"M15 3h6v6"}],["path",{"d":"M10 14 21 3"}],["path",{"d":"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"}]],
  "download": [["path",{"d":"M12 15V3"}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["path",{"d":"m7 10 5 5 5-5"}]],
  "refresh-cw": [["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"}],["path",{"d":"M8 16H3v5"}]],
  "trash-2": [["path",{"d":"M10 11v6"}],["path",{"d":"M14 11v6"}],["path",{"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"}],["path",{"d":"M3 6h18"}],["path",{"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"}]],
  "pencil": [["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}],["path",{"d":"m15 5 4 4"}]],
  "filter": [["path",{"d":"M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"}]],
  "save": [["path",{"d":"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"}],["path",{"d":"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"}],["path",{"d":"M7 3v4a1 1 0 0 0 1 1h7"}]],
  "folder": [["path",{"d":"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"}]],
  "file": [["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}]],
  "info": [["circle",{"cx":12,"cy":12,"r":10}],["path",{"d":"M12 16v-4"}],["path",{"d":"M12 8h.01"}]],
  "triangle-alert": [["path",{"d":"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"}],["path",{"d":"M12 9v4"}],["path",{"d":"M12 17h.01"}]],
  "circle-help": [["circle",{"cx":12,"cy":12,"r":10}],["path",{"d":"M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5"}],["path",{"d":"M12 17h.01"}]],
  "git-branch": [["path",{"d":"M15 6a9 9 0 0 0-9 9V3"}],["circle",{"cx":18,"cy":6,"r":3}],["circle",{"cx":6,"cy":18,"r":3}]],
  "sun": [["circle",{"cx":12,"cy":12,"r":4}],["path",{"d":"M12 2v2"}],["path",{"d":"M12 20v2"}],["path",{"d":"m4.93 4.93 1.41 1.41"}],["path",{"d":"m17.66 17.66 1.41 1.41"}],["path",{"d":"M2 12h2"}],["path",{"d":"M20 12h2"}],["path",{"d":"m6.34 17.66-1.41 1.41"}],["path",{"d":"m19.07 4.93-1.41 1.41"}]],
  "moon": [["path",{"d":"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"}]],
  "square": [["rect",{"x":3,"y":3,"width":18,"height":18,"rx":2}]],
  "maximize": [["path",{"d":"M8 3H5a2 2 0 0 0-2 2v3"}],["path",{"d":"M21 8V5a2 2 0 0 0-2-2h-3"}],["path",{"d":"M3 16v3a2 2 0 0 0 2 2h3"}],["path",{"d":"M16 21h3a2 2 0 0 0 2-2v-3"}]],
  "restore": [["path",{"d":"M4 15V6a2 2 0 0 1 2-2h13"}],["rect",{"x":8,"y":9,"width":12,"height":10,"rx":2}]]
};
const PRIMITIVE_ATTR_ORDER = { path: ['d'], circle: ['cx', 'cy', 'r'], rect: ['x', 'y', 'width', 'height', 'rx'], line: ['x1', 'y1', 'x2', 'y2'], polyline: ['points'], polygon: ['points'] };
const SIZE_NAMES = Object.freeze({ 12: 'xs', 16: 'sm', 20: 'md', 24: 'lg' });

export const ICON_NAMES = Object.freeze(["chevron-down","chevron-up","chevron-left","chevron-right","check","x","plus","minus","calendar","clock","copy","upload","circle-alert","circle-check","list","message-square","arrow-up","arrow-down","chevrons-up-down","search","settings","user","lock","eye","eye-off","bell","house","menu","ellipsis","external-link","download","refresh-cw","trash-2","pencil","filter","save","folder","file","info","triangle-alert","circle-help","git-branch","sun","moon","square","maximize","restore"]);
export const ICON_META = Object.freeze(Object.fromEntries(Object.entries(ICON_META_DATA).map(([k, v]) => [k, Object.freeze({ ...v, tags: Object.freeze(v.tags.slice()), ...(v.aliases ? { aliases: Object.freeze(v.aliases.slice()) } : {}) })])));
export const ICON_LIBRARY = Object.freeze({ ...ICON_LIBRARY_DATA, sizes: Object.freeze({ ...ICON_LIBRARY_DATA.sizes }) });

function hasIcon(name) {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(ICON_BODY_DATA, name);
}

function assertIcon(name) {
  if (!hasIcon(name)) throw new Error('Unknown icon: ' + String(name));
}

function normalizeSize(size) {
  if (size === undefined || size === null) return 'sm';
  if (typeof size === 'number') {
    if (Object.prototype.hasOwnProperty.call(SIZE_NAMES, String(size))) return SIZE_NAMES[size];
    throw new RangeError('Invalid icon size: ' + size + ' (allowed: 12, 16, 20, 24 or xs, sm, md, lg)');
  }
  if (typeof size === 'string' && Object.prototype.hasOwnProperty.call(ICON_LIBRARY_DATA.sizes, size)) return size;
  throw new RangeError('Invalid icon size: ' + String(size) + ' (allowed: 12, 16, 20, 24 or xs, sm, md, lg)');
}

function normalizeLabel(label) {
  if (label === undefined || label === null) return '';
  if (typeof label !== 'string') throw new TypeError('Icon label must be a string');
  return label.trim();
}

function normalizeClassName(className) {
  if (className === undefined || className === null) return '';
  if (typeof className !== 'string') throw new TypeError('Icon className must be a string');
  return className.trim().split(/\s+/).filter(Boolean).join(' ');
}

function escapeXml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function classFor(sizeName, className) {
  return 'ds-icon ds-icon--' + sizeName + (className ? ' ' + className : '');
}

function primitiveAttrs(tag, attrs) {
  return PRIMITIVE_ATTR_ORDER[tag].filter((k) => attrs[k] !== undefined);
}

/** Browser DOM: returns a fresh SVGElement (does not insert it anywhere). */
export function icon(name, opts = {}) {
  assertIcon(name);
  if (typeof document === 'undefined' || typeof document.createElementNS !== 'function') {
    throw new Error('icon() requires DOM; use iconSvg()');
  }
  const options = opts || {};
  const sizeName = normalizeSize(options.size);
  const label = normalizeLabel(options.label);
  const className = normalizeClassName(options.className);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', classFor(sizeName, className));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('focusable', 'false');
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
    const title = document.createElementNS(NS, 'title');
    title.textContent = label;
    svg.appendChild(title);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  for (const [tag, attrs] of ICON_BODY_DATA[name]) {
    const node = document.createElementNS(NS, tag);
    for (const key of primitiveAttrs(tag, attrs)) node.setAttribute(key, String(attrs[key]));
    svg.appendChild(node);
  }
  return svg;
}

/** SSR / Node / string: returns the canonical single-line SVG markup string. */
export function iconSvg(name, opts = {}) {
  assertIcon(name);
  const options = opts || {};
  const sizeName = normalizeSize(options.size);
  const label = normalizeLabel(options.label);
  const className = normalizeClassName(options.className);
  const parts = ['<svg class="' + escapeXml(classFor(sizeName, className)) + '"'];
  parts.push(' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" focusable="false"');
  if (label) parts.push(' role="img" aria-label="' + escapeXml(label) + '"');
  else parts.push(' aria-hidden="true"');
  parts.push('>');
  if (label) parts.push('<title>' + escapeXml(label) + '</title>');
  for (const [tag, attrs] of ICON_BODY_DATA[name]) {
    const keys = primitiveAttrs(tag, attrs);
    let open = '<' + tag;
    for (const key of keys) open += ' ' + key + '="' + escapeXml(attrs[key]) + '"';
    parts.push(open + '/>');
  }
  parts.push('</svg>');
  return parts.join('');
}
