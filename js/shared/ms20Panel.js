/* Korg MS-20 faceplate: layout spec + hardware-style controls.
   The spec (MS20_PANEL) is plain data so it can be unit-tested without a DOM: every engine parameter and every
   patch-panel jack must appear in it exactly once. The builders below turn spec items into DOM.
   Continuous and stepped controls keep the `_oiMidi` contract used by js/shared/midiMap.js, and their APIs follow
   the older panel kit: setValue(v, silent) fires onChange unless `silent` is true. */
const SVG_NS = 'http://www.w3.org/2000/svg';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, Number.isFinite(Number(v)) ? Number(v) : a));
let uid = 0;

function node(tag, cls, parent, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}
function snode(tag, attrs, parent) {
  const n = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, String(v)));
  if (parent) parent.appendChild(n);
  return n;
}

/* The faceplate is laid out at a fixed design width and scaled to fit the window. Pointer maths and cable
   geometry need to know the current scale. */
let panelScale = 1;
export const setPanelScale = (s) => { panelScale = Number.isFinite(s) && s > 0 ? s : 1; };
export const getPanelScale = () => panelScale;

/* ---------- printed waveform pictograms (20 x 12 box) ---------- */
export const GLYPHS = {
  tri: 'M1 10 L5.5 2 L10 10 L14.5 2 L19 10',
  saw: 'M1 10 L9 2 L9 10 L17 2 L17 10',
  sawDown: 'M3 2 L11 10 L11 2 L19 10',
  pulse: 'M1 10 L1 2 L6 2 L6 10 L13 10 L13 2 L18 2 L18 10',
  sqr: 'M1 10 L1 2 L6 2 L6 10 L11 10 L11 2 L16 2 L16 10 L19 10',
  narrow: 'M1 10 L1 2 L3.5 2 L3.5 10 L10 10 L10 2 L12.5 2 L12.5 10 L19 10',
  wide: 'M1 10 L1 2 L9 2 L9 10 L11 10 L11 2 L19 2 L19 10',
  noise: 'M1 6 L2.5 2 L4 9 L5.5 4 L7 10 L8.5 3 L10 8 L11.5 2 L13 9 L14.5 5 L16 10 L17.5 3 L19 7',
  ring: 'M5.5 6 a4.5 4.5 0 1 0 9 0 a4.5 4.5 0 1 0 -9 0 M6.9 2.9 L13.1 9.1 M13.1 2.9 L6.9 9.1',
};
export function glyphSvg(name, parent, cls = 'ms-glyph') {
  const s = snode('svg', { viewBox: '0 0 20 12', class: cls, 'aria-hidden': 'true' }, parent);
  snode('path', { d: GLYPHS[name] || '', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, s);
  return s;
}

/* ---------- rotary knob ---------- */
const SWEEP_MIN = -140;
const SWEEP_MAX = 140;
const polar = (deg, r, cx = 50, cy = 50) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];

export function createKnob(parent, o) {
  const min = o.min ?? 0; const max = o.max ?? 1;
  const bipolar = !!o.bipolar;
  const dflt = o.defaultValue ?? o.value ?? (bipolar ? 0 : min);
  let cur = clamp(o.value ?? dflt, min, max);
  const onChange = o.onChange || (() => {});
  const format = o.formatValue || ((v) => v.toFixed(2));
  const labelText = String(o.label || '');
  const wrap = node('div', `ms-knob${o.className ? ` ${o.className}` : ''}`, parent);
  if (o.size) wrap.style.setProperty('--ms-k', `${o.size}px`);
  if (o.glyphsTop || o.glyphsBottom) wrap.classList.add('ms-knob--wide');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'slider');
  wrap.setAttribute('aria-label', labelText.replace(/\s+/g, ' '));
  wrap.setAttribute('aria-valuemin', String(min));
  wrap.setAttribute('aria-valuemax', String(max));
  if (o.glyphsTop) { const r = node('div', 'ms-glyph-row ms-glyph-row--top', wrap); o.glyphsTop.forEach((g) => glyphSvg(g, r)); }
  const art = snode('svg', { viewBox: '0 0 100 100', class: 'ms-knob-art', 'aria-hidden': 'true' }, wrap);
  const defs = snode('defs', {}, art);
  const gid = `msk${++uid}`;
  const top = snode('radialGradient', { id: `${gid}t`, cx: '36%', cy: '30%', r: '78%' }, defs);
  [['0%', '#5a5b61'], ['45%', '#2b2b2f'], ['100%', '#101012']].forEach(([off, c]) => snode('stop', { offset: off, 'stop-color': c }, top));
  const skirt = snode('linearGradient', { id: `${gid}s`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  [['0%', '#3d3d42'], ['100%', '#0a0a0b']].forEach(([off, c]) => snode('stop', { offset: off, 'stop-color': c }, skirt));
  // printed scale: 11 ticks; 0 / 5 / 10 are long. Ends carry the printed legend.
  for (let i = 0; i <= 10; i += 1) {
    const a = SWEEP_MIN + i * (SWEEP_MAX - SWEEP_MIN) / 10;
    const major = i === 0 || i === 5 || i === 10;
    const [x1, y1] = polar(a, 34); const [x2, y2] = polar(a, major ? 41 : 38);
    snode('line', { x1, y1, x2, y2, class: major ? 'ms-tick ms-tick--major' : 'ms-tick' }, art);
  }
  const ends = o.endLegends || (bipolar ? ['\u2212', '+'] : ['0', '10']);
  [[SWEEP_MIN, ends[0]], [SWEEP_MAX, ends[1]]].forEach(([a, t]) => {
    const [x, y] = polar(a, 48);
    snode('text', { x, y: y + 3, 'text-anchor': 'middle', class: 'ms-scale-text' }, art).textContent = t;
  });
  if (o.centerLegend) {
    const [x, y] = polar(0, 49);
    snode('text', { x, y: y + 1, 'text-anchor': 'middle', class: 'ms-scale-text' }, art).textContent = o.centerLegend;
  }
  snode('circle', { cx: 52, cy: 54, r: 28, fill: '#000', opacity: 0.45 }, art);
  snode('circle', { cx: 50, cy: 50, r: 28, fill: `url(#${gid}s)`, stroke: '#000', 'stroke-width': 1.2 }, art);
  for (let i = 0; i < 40; i += 1) {
    const a = i * 9; const [x1, y1] = polar(a, 24.5); const [x2, y2] = polar(a, 27.5);
    snode('line', { x1, y1, x2, y2, stroke: i % 2 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.6)', 'stroke-width': 0.9 }, art);
  }
  snode('circle', { cx: 50, cy: 50, r: 23, fill: `url(#${gid}t)`, stroke: 'rgba(255,255,255,.12)', 'stroke-width': 1 }, art);
  const pointer = snode('g', {}, art);
  snode('line', { x1: 50, y1: 42, x2: 50, y2: 28, class: 'ms-pointer' }, pointer);
  if (o.glyphsBottom) { const r = node('div', 'ms-glyph-row ms-glyph-row--bottom', wrap); o.glyphsBottom.forEach((g) => glyphSvg(g, r)); }
  node('div', 'ms-knob-label', wrap, labelText);

  const render = () => {
    const t = (cur - min) / (max - min || 1);
    pointer.setAttribute('transform', `rotate(${SWEEP_MIN + t * (SWEEP_MAX - SWEEP_MIN)} 50 50)`);
    wrap.setAttribute('aria-valuenow', cur.toFixed(3));
    wrap.setAttribute('aria-valuetext', format(cur));
    wrap.title = `${labelText.replace(/\s+/g, ' ')}: ${format(cur)}`;
  };
  const setValue = (v, silent = false) => {
    const n = clamp(v, min, max);
    if (Math.abs(n - cur) < 1e-9) return;
    cur = n; render();
    if (!silent) onChange(cur);
  };
  let pid = null; let y0 = 0; let v0 = 0; let fine = false;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    pid = e.pointerId; wrap.setPointerCapture?.(pid);
    y0 = e.clientY; v0 = cur; fine = e.button === 2 || e.shiftKey;
    wrap.classList.add('is-turning'); wrap.focus({ preventScroll: true }); e.preventDefault();
  });
  wrap.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const dy = (y0 - e.clientY) / getPanelScale();
    setValue(v0 + (dy / 170) * (max - min) * (fine ? 0.15 : 1));
  });
  const end = (e) => { if (e.pointerId !== pid) return; pid = null; wrap.classList.remove('is-turning'); };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => wrap.addEventListener(t, end));
  wrap.addEventListener('contextmenu', (e) => e.preventDefault());
  wrap.addEventListener('wheel', (e) => { e.preventDefault(); setValue(cur + (e.deltaY < 0 ? 1 : -1) * (max - min) * (e.shiftKey ? 0.004 : 0.02)); }, { passive: false });
  wrap.addEventListener('dblclick', () => setValue(dflt));
  wrap.addEventListener('keydown', (e) => {
    const d = (max - min) * 0.02; let handled = true;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setValue(cur + d);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setValue(cur - d);
    else if (e.key === 'PageUp') setValue(cur + d * 5);
    else if (e.key === 'PageDown') setValue(cur - d * 5);
    else if (e.key === 'Home') setValue(min);
    else if (e.key === 'End') setValue(max);
    else handled = false;
    if (handled) e.preventDefault();
  });
  wrap._oiMidi = {
    label: (o.midiLabel || labelText).replace(/\s+/g, ' '), id: o.midiId, group: o.group ?? '',
    get: () => (cur - min) / (max - min || 1),
    set: (t) => setValue(min + clamp(t) * (max - min)),
  };
  render();
  return { el: wrap, min, max, get value() { return cur; }, setValue };
}

/* ---------- rotary switch (waveform / octave scale / bend range) ---------- */
export function createSelector(parent, o) {
  const options = o.options;
  const n = options.length;
  const arc = o.arc ?? (n <= 3 ? 110 : n === 4 ? 140 : 160);
  const angles = n === 1 ? [0] : options.map((_, i) => -arc / 2 + (i * arc) / (n - 1));
  const onChange = o.onChange || (() => {});
  const labelText = String(o.label || '');
  let idx = Math.max(0, options.findIndex((opt) => String(opt.value) === String(o.value)));
  const wrap = node('div', `ms-sel${o.className ? ` ${o.className}` : ''}`, parent);
  if (o.size) wrap.style.setProperty('--ms-s', `${o.size}px`);
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'slider');
  wrap.setAttribute('aria-label', labelText.replace(/\s+/g, ' '));
  wrap.setAttribute('aria-valuemin', '0');
  wrap.setAttribute('aria-valuemax', String(n - 1));
  const art = snode('svg', { viewBox: '0 0 100 100', class: 'ms-sel-art', 'aria-hidden': 'true' }, wrap);
  const defs = snode('defs', {}, art);
  const gid = `mss${++uid}`;
  const top = snode('radialGradient', { id: `${gid}t`, cx: '36%', cy: '30%', r: '78%' }, defs);
  [['0%', '#5a5b61'], ['45%', '#2b2b2f'], ['100%', '#101012']].forEach(([off, c]) => snode('stop', { offset: off, 'stop-color': c }, top));
  const skirt = snode('linearGradient', { id: `${gid}s`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  [['0%', '#3d3d42'], ['100%', '#0a0a0b']].forEach(([off, c]) => snode('stop', { offset: off, 'stop-color': c }, skirt));
  const cx = 50; const cy = 58; const legendR = 38;
  const legends = options.map((opt, i) => {
    const [x, y] = polar(angles[i], legendR, cx, cy);
    const g = snode('g', { class: 'ms-sel-legend', 'data-index': i }, art);
    if (opt.glyph) {
      const s = 0.72;
      const gg = snode('g', { transform: `translate(${x - 10 * s} ${y - 6 * s}) scale(${s})` }, g);
      snode('path', { d: GLYPHS[opt.glyph] || '', fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, gg);
    } else {
      snode('text', { x, y: y + 3.4, 'text-anchor': 'middle', class: 'ms-sel-text' }, g).textContent = opt.text ?? String(opt.value);
    }
    snode('circle', { cx: x, cy: y, r: 9, fill: 'transparent', class: 'ms-sel-hit' }, g);
    // short tick pointing at the knob
    const [tx1, ty1] = polar(angles[i], 29, cx, cy); const [tx2, ty2] = polar(angles[i], 32, cx, cy);
    snode('line', { x1: tx1, y1: ty1, x2: tx2, y2: ty2, class: 'ms-tick' }, art);
    return g;
  });
  snode('circle', { cx: cx + 2, cy: cy + 3, r: 27, fill: '#000', opacity: 0.45 }, art);
  snode('circle', { cx, cy, r: 26, fill: `url(#${gid}s)`, stroke: '#000', 'stroke-width': 1.2 }, art);
  for (let i = 0; i < 36; i += 1) {
    const a = i * 10; const [x1, y1] = polar(a, 22.5, cx, cy); const [x2, y2] = polar(a, 25.5, cx, cy);
    snode('line', { x1, y1, x2, y2, stroke: i % 2 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.6)', 'stroke-width': 0.9 }, art);
  }
  snode('circle', { cx, cy, r: 21, fill: `url(#${gid}t)`, stroke: 'rgba(255,255,255,.12)', 'stroke-width': 1 }, art);
  const pointer = snode('g', { class: 'ms-sel-pointer' }, art);
  snode('line', { x1: cx, y1: cy - 5, x2: cx, y2: cy - 19, class: 'ms-pointer' }, pointer);
  node('div', 'ms-knob-label', wrap, labelText);

  const render = () => {
    pointer.setAttribute('transform', `rotate(${angles[idx]} ${cx} ${cy})`);
    legends.forEach((g, i) => g.classList.toggle('is-sel', i === idx));
    const name = options[idx].name || options[idx].text || String(options[idx].value);
    wrap.setAttribute('aria-valuenow', String(idx));
    wrap.setAttribute('aria-valuetext', name);
    wrap.title = `${labelText.replace(/\s+/g, ' ')}: ${name}`;
  };
  const setIndex = (i, silent = false) => {
    const k = Math.max(0, Math.min(n - 1, Math.round(i)));
    if (k === idx) return;
    idx = k; render();
    if (!silent) onChange(options[idx].value);
  };
  const setValue = (v, silent = false) => {
    const k = options.findIndex((opt) => String(opt.value) === String(v));
    if (k >= 0) setIndex(k, silent);
  };
  let pid = null; let y0 = 0; let i0 = 0; let moved = false;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const hit = e.target.closest?.('.ms-sel-legend');
    if (hit) { setIndex(Number(hit.dataset.index)); wrap.focus({ preventScroll: true }); e.preventDefault(); return; }
    pid = e.pointerId; wrap.setPointerCapture?.(pid); y0 = e.clientY; i0 = idx; moved = false;
    wrap.classList.add('is-turning'); wrap.focus({ preventScroll: true }); e.preventDefault();
  });
  wrap.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const dy = (y0 - e.clientY) / getPanelScale();
    if (Math.abs(dy) > 4) moved = true;
    if (moved) setIndex(i0 + dy / 16);
  });
  const end = (e) => {
    if (e.pointerId !== pid) return;
    if (e.type === 'pointerup' && !moved) {
      const r = wrap.getBoundingClientRect();
      setIndex(e.clientX >= r.left + r.width / 2 ? idx + 1 : idx - 1);
    }
    pid = null; wrap.classList.remove('is-turning');
  };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => wrap.addEventListener(t, end));
  wrap.addEventListener('wheel', (e) => { e.preventDefault(); setIndex(idx + (e.deltaY < 0 ? 1 : -1)); }, { passive: false });
  wrap.addEventListener('keydown', (e) => {
    let handled = true;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setIndex(idx + 1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setIndex(idx - 1);
    else if (e.key === 'Home') setIndex(0);
    else if (e.key === 'End') setIndex(n - 1);
    else handled = false;
    if (handled) e.preventDefault();
  });
  wrap._oiMidi = {
    label: labelText.replace(/\s+/g, ' '), id: o.midiId, group: o.group ?? '',
    get: () => (n > 1 ? idx / (n - 1) : 0),
    set: (t) => setIndex(clamp(t) * (n - 1)),
  };
  render();
  return { el: wrap, get value() { return options[idx].value; }, setValue };
}

/* ---------- push button + lamp ---------- */
export function createLamp(parent, { label = '', color = 'red', className = '' } = {}) {
  const wrap = node('div', `ms-lampwrap${className ? ` ${className}` : ''}`, parent);
  const lamp = node('span', `ms-lamp ms-lamp--${color}`, wrap);
  if (label) node('span', 'ms-lamp-label', wrap, label);
  return { el: wrap, lamp, set(on) { lamp.classList.toggle('is-on', !!on); }, get on() { return lamp.classList.contains('is-on'); } };
}

export function createToggle(parent, { label, value = false, onChange = () => {}, color = 'red' }) {
  let cur = !!value;
  const wrap = node('div', 'ms-btn', parent);
  const cap = node('button', 'ms-btn-cap', wrap);
  cap.type = 'button';
  const lamp = node('span', `ms-lamp ms-lamp--${color}`, cap);
  node('span', 'ms-btn-label', wrap, label);
  cap.setAttribute('aria-label', String(label).replace(/\s+/g, ' '));
  const render = () => { cap.setAttribute('aria-pressed', String(cur)); lamp.classList.toggle('is-on', cur); cap.classList.toggle('is-on', cur); };
  const setValue = (v, silent = false) => { const n = !!v; if (n === cur) return; cur = n; render(); if (!silent) onChange(cur); };
  cap.addEventListener('click', () => setValue(!cur));
  render();
  return { el: wrap, cap, getValue: () => cur, setValue };
}

/* ---------- patch jack ---------- */
export function createJack(parent, { id, kind, type, legend, sub = '', extra = false, title = '' }) {
  const b = node('button', `ms-jack ms-jack--${kind} ms-type-${type}${extra ? ' ms-jack--extra' : ''}`, parent);
  b.type = 'button';
  b.dataset.id = id; b.dataset.kind = kind; b.dataset.type = type;
  b.setAttribute('aria-label', `${title || legend} ${kind === 'src' ? 'output' : 'input'}`);
  b.title = `${title || legend} - ${kind === 'src' ? 'output' : 'input'} (${type.toUpperCase()})`;
  const socket = node('span', 'ms-jack-socket', b);
  node('i', '', socket);
  const l = node('span', 'ms-jack-legend', b, legend);
  if (sub) node('small', '', l, sub);
  else if (extra) node('small', '', l, 'EXTRA');
  return b;
}

/* ---------- cable layer ---------- */
export const CABLE_COLORS = ['#e8463a', '#3f7de0', '#35b36b', '#f1efe8', '#f2b72c', '#a15fe0'];
export class CableLayer {
  constructor(face, { onRemove = () => {} } = {}) {
    this.face = face; this.onRemove = onRemove;
    this.svg = snode('svg', { class: 'ms-cables', 'aria-hidden': 'false' }, face);
    this.live = null;
  }

  _size() {
    const w = this.face.offsetWidth; const h = this.face.offsetHeight;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svg.style.width = `${w}px`; this.svg.style.height = `${h}px`;
    return { w, h };
  }

  /* centre of an element in face (design) coordinates */
  center(elm) {
    const f = this.face.getBoundingClientRect(); const r = elm.getBoundingClientRect();
    const s = f.width / (this.face.offsetWidth || 1) || 1;
    return { x: (r.left + r.width / 2 - f.left) / s, y: (r.top + r.height / 2 - f.top) / s };
  }

  point(e) {
    const f = this.face.getBoundingClientRect();
    const s = f.width / (this.face.offsetWidth || 1) || 1;
    return { x: (e.clientX - f.left) / s, y: (e.clientY - f.top) / s };
  }

  static curve(a, b) {
    const sag = Math.min(150, 38 + Math.hypot(b.x - a.x, b.y - a.y) * 0.2);
    return `M${a.x.toFixed(1)} ${a.y.toFixed(1)} C ${a.x.toFixed(1)} ${(a.y + sag).toFixed(1)}, ${b.x.toFixed(1)} ${(b.y + sag).toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }

  /* cables: [{ a: Element, b: Element, color, title }] */
  draw(cables) {
    this._size();
    [...this.svg.querySelectorAll('.ms-cable')].forEach((n) => n.remove());
    cables.forEach((c, i) => {
      const a = this.center(c.a); const b = this.center(c.b);
      const g = snode('g', { class: 'ms-cable' }, this.svg);
      const d = CableLayer.curve(a, b);
      snode('path', { d, class: 'ms-cable-shadow' }, g);
      snode('path', { d, class: 'ms-cable-body', stroke: c.color }, g);
      snode('path', { d, class: 'ms-cable-shine' }, g);
      [a, b].forEach((p) => {
        snode('circle', { cx: p.x, cy: p.y, r: 11.5, class: 'ms-plug-ring' }, g);
        snode('circle', { cx: p.x, cy: p.y, r: 8.5, class: 'ms-plug', fill: c.color }, g);
        snode('circle', { cx: p.x, cy: p.y, r: 3.6, class: 'ms-plug-tip' }, g);
      });
      // Clickable only along the middle of the cable, so the plugs never block the jack underneath them.
      const hit = snode('path', { d, class: 'ms-cable-hit', pathLength: 100, 'stroke-dasharray': '0 14 72 100' }, g);
      snode('title', {}, hit).textContent = c.title || '';
      hit.addEventListener('click', () => this.onRemove(i));
    });
  }

  /* rubber-band cable while dragging from a jack */
  preview(from, to) {
    if (!this.live) {
      this._size();
      this.live = snode('path', { class: 'ms-cable-live' }, this.svg);
    }
    this.live.setAttribute('d', CableLayer.curve(from, to));
  }

  clearPreview() { this.live?.remove(); this.live = null; }
}

/* ---------- scale-to-fit ---------- */
export function fitToWidth(stage, fit, chassis, { min = 0.42, max = 1.3, onScale = () => {} } = {}) {
  const apply = () => {
    const natural = chassis.offsetWidth || 1;
    const avail = stage.clientWidth || natural;
    const s = Math.min(max, Math.max(min, avail / natural));
    chassis.style.transform = `scale(${s})`;
    fit.style.width = `${Math.round(natural * s)}px`;
    fit.style.height = `${Math.round(chassis.offsetHeight * s)}px`;
    stage.style.setProperty('--ms-fit-w', `${Math.round(natural * s)}px`);
    setPanelScale(s);
    onScale(s);
  };
  let raf = 0;
  const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(apply); };
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(schedule); ro.observe(stage); ro.observe(chassis); }
  window.addEventListener('resize', schedule);
  apply();
  return { update: apply };
}

/* =====================================================================
   Layout spec. Row 1 is the audio path (VCOs -> mixer -> HPF -> LPF); row 2 is the control sources (ESP, MG,
   EG1, EG2). Jacks sit in the patch panel on the right, ESP jacks inside the ESP block, like the original.
   ===================================================================== */
const WAVE1 = [
  { value: 'tri', glyph: 'tri', name: 'TRIANGLE' }, { value: 'saw', glyph: 'saw', name: 'SAWTOOTH' },
  { value: 'pulse', glyph: 'pulse', name: 'PULSE WIDTH' }, { value: 'noise', glyph: 'noise', name: 'WHITE NOISE' },
];
const WAVE2 = [
  { value: 'saw', glyph: 'saw', name: 'SAWTOOTH' }, { value: 'sqr', glyph: 'sqr', name: 'SQUARE' },
  { value: 'pulse', glyph: 'narrow', name: 'NARROW PULSE' }, { value: 'ring', glyph: 'ring', name: 'RING MODULATOR' },
];
const scaleOpts = (list) => list.map((v) => ({ value: v, text: `${v}'`, name: `${v} FEET` }));

export const MS20_PANEL = {
  header: [
    { type: 'lamps', lamps: [{ id: 'kbdTrig', label: 'TRIG', color: 'red' }, { id: 'power', label: 'POWER', color: 'red' }] },
    { type: 'selector', key: 'bendRange', label: 'BEND RANGE', size: 84, options: [1, 2, 5, 7, 12].map((v) => ({ value: v, text: String(v), name: `${v} SEMITONES` })), fmt: 'bend' },
    { type: 'knob', key: 'volume', label: 'VOLUME', fmt: 'pct' },
  ],
  rows: [
    {
      id: 'audio',
      sections: [
        { id: 'vco1', title: 'VCO 1', rows: [
          { items: [
            { type: 'selector', key: 'vco1Wave', label: 'WAVE FORM', options: WAVE1 },
            { type: 'selector', key: 'vco1Scale', label: 'SCALE', options: scaleOpts([32, 16, 8, 4]) },
          ] },
          { items: [{ type: 'knob', key: 'vco1Pw', label: 'PW ADJUST' }] },
        ] },
        { id: 'vco2', title: 'VCO 2', rows: [
          { items: [
            { type: 'selector', key: 'vco2Wave', label: 'WAVE FORM', options: WAVE2 },
            { type: 'selector', key: 'vco2Scale', label: 'SCALE', options: scaleOpts([16, 8, 4, 2]) },
          ] },
          { items: [{ type: 'knob', key: 'vco2Pitch', label: 'PITCH', min: -24, max: 24, bipolar: true, endLegends: ['\u2212', '+'], centerLegend: '0', fmt: 'semis' }] },
        ] },
        { id: 'vcomaster', title: 'VCO MASTER CONTROL', grow: true, rows: [
          { items: [{ type: 'knob', key: 'portamento', label: 'PORTAMENTO', fmt: 'porta' }] },
          { title: 'FREQUENCY MODULATION', items: [
            { type: 'knob', key: 'vcoMgInt', label: 'MG/T.EXT' }, { type: 'knob', key: 'vcoEgInt', label: 'EG1/EXT' },
          ] },
          { title: 'VCO MIXER', items: [
            { type: 'knob', key: 'mix1', label: 'VCO 1' }, { type: 'knob', key: 'mix2', label: 'VCO 2' },
          ] },
        ] },
        { id: 'hpf', title: 'VCF  HPF', rows: [
          { items: [
            { type: 'knob', key: 'hpCut', label: 'CUTOFF FREQUENCY', fmt: 'hpHz' }, { type: 'knob', key: 'hpPeak', label: 'PEAK' },
          ] },
          { title: 'CUTOFF MOD', items: [
            { type: 'knob', key: 'hpMgInt', label: 'MG/T.EXT' }, { type: 'knob', key: 'hpEgInt', label: 'EG2/EXT' },
          ] },
        ] },
        { id: 'lpf', title: 'VCF  LPF', rows: [
          { items: [
            { type: 'knob', key: 'lpCut', label: 'CUTOFF FREQUENCY', fmt: 'lpHz' }, { type: 'knob', key: 'lpPeak', label: 'PEAK' },
          ] },
          { title: 'CUTOFF MOD', items: [
            { type: 'knob', key: 'lpMgInt', label: 'MG/T.EXT' }, { type: 'knob', key: 'lpEgInt', label: 'EG2/EXT' },
          ] },
        ] },
      ],
    },
    {
      id: 'control',
      sections: [
        { id: 'esp', title: 'EXTERNAL SIGNAL PROCESSOR', rows: [
          { items: [
            { type: 'knob', key: 'espLevel', label: 'SIGNAL LEVEL' }, { type: 'knob', key: 'espLow', label: 'LOW CUT FREQUENCY' },
            { type: 'knob', key: 'espHigh', label: 'HIGH CUT FREQUENCY' }, { type: 'knob', key: 'espThreshold', label: 'THRESHOLD LEVEL' },
          ] },
          { className: 'ms-esp-io', items: [
            { type: 'toggle', id: 'mic', label: 'SIGNAL IN (MIC)' },
            { type: 'toggle', key: 'espPitch', label: 'PITCH TO CV' },
            { type: 'lamps', lamps: [{ id: 'espPeak', label: 'PEAK', color: 'red' }, { id: 'espTrig', label: 'TRIGGER', color: 'red' }] },
          ] },
          { items: [{ type: 'jacks', jacks: ['ESP_SIGNAL', 'ESP_PITCH_CV', 'ESP_ENV', 'ESP_TRIG'] }] },
          { items: [{ type: 'status', id: 'pitch' }] },
        ] },
        { id: 'mg', title: 'MODULATION GENERATOR', rows: [
          { items: [
            { type: 'knob', key: 'mgWave', label: 'WAVE FORM', fmt: 'mgWave', glyphsTop: ['sawDown', 'tri', 'saw'], glyphsBottom: ['narrow', 'sqr', 'wide'] },
            { type: 'knob', key: 'mgFreq', label: 'FREQUENCY', fmt: 'mgHz' },
          ] },
          { items: [{ type: 'lamps', lamps: [{ id: 'mg', label: 'MG RATE', color: 'red' }] }] },
        ] },
        { id: 'eg1', title: 'ENVELOPE GENERATOR 1', rows: [
          { items: [
            { type: 'knob', key: 'eg1Delay', label: 'DELAY TIME', fmt: 'time4' }, { type: 'knob', key: 'eg1Attack', label: 'ATTACK TIME', fmt: 'time5' },
            { type: 'knob', key: 'eg1Release', label: 'RELEASE TIME', fmt: 'time8' },
          ] },
        ] },
        { id: 'eg2', title: 'ENVELOPE GENERATOR 2', grow: true, rows: [
          { items: [
            { type: 'knob', key: 'eg2Hold', label: 'HOLD TIME', fmt: 'time4' }, { type: 'knob', key: 'eg2Attack', label: 'ATTACK TIME', fmt: 'time5' },
            { type: 'knob', key: 'eg2Decay', label: 'DECAY TIME', fmt: 'time8' }, { type: 'knob', key: 'eg2Sustain', label: 'SUSTAIN LEVEL' },
            { type: 'knob', key: 'eg2Release', label: 'RELEASE TIME', fmt: 'time8' },
          ] },
        ] },
      ],
    },
  ],
  /* patch panel: two columns of boxed jack groups. `legend` is the printed text; `extra` marks the two jacks that
     are Overture additions with no counterpart on the original hardware. */
  patch: {
    title: 'PATCH PANEL',
    columns: [
      [
        { title: 'KEYBOARD', jacks: [{ id: 'KBD_CV', legend: 'CV OUT' }, { id: 'KBD_TRIG', legend: 'TRIG OUT' }] },
        { title: 'VCO', jacks: [
          { id: 'TOTAL_IN', legend: 'TOTAL', sub: 'PITCH' }, { id: 'VCO2_CV_IN', legend: 'VCO 2 CV IN' },
          { id: 'FM_IN', legend: 'FM', sub: 'MG/T.EXT' }, { id: 'VCO2_OUT', legend: 'VCO 2 OUT', extra: true },
        ] },
        { title: 'VCF', jacks: [
          { id: 'EXT_SIGNAL_IN', legend: 'EXT SIGNAL IN' }, { id: 'HPF_CUT_IN', legend: 'HPF CUTOFF', sub: 'EXT' }, { id: 'LPF_CUT_IN', legend: 'LPF CUTOFF', sub: 'EXT' },
        ] },
        { title: 'VCA', jacks: [{ id: 'VCA_IN', legend: 'INITIAL GAIN' }] },
        { title: 'MODULATION VCA', jacks: [{ id: 'MOD_VCA_IN', legend: 'CV IN', sub: 'RING / AM' }] },
      ],
      [
        { title: 'EG', jacks: [
          { id: 'EG1_OUT', legend: 'EG1 OUT' }, { id: 'EG2_REV', legend: 'EG2 REV OUT' }, { id: 'EG2_OUT', legend: 'EG2 OUT', extra: true },
          { id: 'EG1_TRIG_IN', legend: 'EG1 TRIG IN' }, { id: 'EG2_TRIG_IN', legend: 'EG2 TRIG IN' },
        ] },
        { title: 'MG', jacks: [{ id: 'MG_TRI', legend: 'TRI / SAW' }, { id: 'MG_RECT', legend: 'RECT' }] },
        { title: 'NOISE GENERATOR', jacks: [{ id: 'NOISE_PINK', legend: 'PINK' }, { id: 'NOISE_WHITE', legend: 'WHITE' }] },
        { title: 'SAMPLE & HOLD', jacks: [
          { id: 'SH_CLOCK_IN', legend: 'CLOCK IN' }, { id: 'SH_IN', legend: 'SIGNAL IN' }, { id: 'SH_OUT', legend: 'S&H OUT' },
        ] },
      ],
    ],
  },
};

/* Depth-first walk over every item and jack in the spec: cb({ kind: 'item' | 'jack', item, ... }). */
export function walkPanel(cb, spec = MS20_PANEL) {
  const item = (it) => { cb({ kind: 'item', item: it }); if (it.type === 'jacks') it.jacks.forEach((id) => cb({ kind: 'jack', id })); };
  spec.header.forEach(item);
  spec.rows.forEach((r) => r.sections.forEach((s) => s.rows.forEach((row) => row.items.forEach(item))));
  spec.patch.columns.forEach((col) => col.forEach((g) => g.jacks.forEach((j) => cb({ kind: 'jack', id: j.id, extra: !!j.extra }))));
}
