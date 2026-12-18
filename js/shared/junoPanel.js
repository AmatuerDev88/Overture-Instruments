/* Roland Juno-106 faceplate controls.
   The real panel is mostly faders (grey caps with a white line, over a printed 0-10 scale), small push
   buttons with an LED above them (blue, cream and orange caps), a few slide switches, a two-digit red
   display and a spring-return bender lever. These mirror them.
   Continuous controls keep the `_oiMidi` contract used by js/shared/midiMap.js, so MIDI learn and saved
   mappings keep working. Control APIs follow the older panel kit: setValue(v, silent) fires onChange
   unless `silent` is true. */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, Number(v) || 0));
function node(tag, cls, parent, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

/* ---------- fader ---------- */
export function addJunoSlider(parent, {
  label, print, min = 0, max = 1, value = 0, step = 0, height = 104, ticks = 11, scale = [],
  onChange = () => {}, onTouch = () => {}, format = (v) => String(Math.round(v * 100)), midiId, group = '', className = '',
}) {
  const wrap = node('div', 'jn-slider' + (className ? ' ' + className : ''), parent);
  wrap.style.setProperty('--h', height + 'px');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'slider');
  wrap.setAttribute('aria-label', label);
  wrap.setAttribute('aria-orientation', 'vertical');
  wrap.setAttribute('aria-valuemin', String(min));
  wrap.setAttribute('aria-valuemax', String(max));
  const body = node('div', 'jn-slider-body', wrap);
  const scaleEl = node('div', 'jn-scale', body);
  if (scale && scale.length) wrap.classList.add('has-scale');
  for (let i = 0; i < ticks; i++) {
    const t = node('i', 'jn-tick' + (ticks > 4 && (i === 0 || i === ticks - 1 || i === (ticks - 1) / 2) ? ' is-major' : ''), scaleEl);
    t.style.bottom = (i / (ticks - 1)) * 100 + '%';
  }
  if (scale && scale.length) {
    scale.forEach((s, i) => {
      const n = node('b', 'jn-scale-num', scaleEl, s);
      n.style.bottom = (scale.length === 1 ? 0 : i / (scale.length - 1)) * 100 + '%';
    });
  }
  const track = node('div', 'jn-track', body);
  node('div', 'jn-slot', track);
  const cap = node('div', 'jn-cap', track);
  node('i', 'jn-cap-line', cap);
  const legend = node('span', 'jn-print', wrap, print || label);
  legend.title = label;

  const snap = (v) => (step ? Math.round((v - min) / step) * step + min : v);
  let current = clamp(snap(clamp(value, min, max)), min, max);
  let pid = null;
  const text = () => format(current);
  const render = () => {
    const t = (current - min) / (max - min || 1);
    cap.style.bottom = 'calc(' + t + ' * (100% - 30px) + 15px)';
    wrap.setAttribute('aria-valuenow', String(current));
    wrap.setAttribute('aria-valuetext', text());
  };
  const setValue = (next, silent = false) => {
    const v = clamp(snap(clamp(next, min, max)), min, max);
    if (Math.abs(v - current) < 1e-9) return;
    current = v;
    render();
    if (!silent) { onChange(v); onTouch(text()); }
  };
  const move = (e) => {
    if (e.pointerId !== pid) return;
    const r = track.getBoundingClientRect();
    const pad = 15;
    const t = 1 - clamp((e.clientY - r.top - pad) / ((r.height - pad * 2) || 1));
    setValue(min + t * (max - min));
  };
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pid = e.pointerId;
    wrap.setPointerCapture?.(pid);
    wrap.classList.add('is-moving');
    move(e);
    onTouch(text());
    e.preventDefault();
  });
  wrap.addEventListener('pointermove', move);
  const up = (e) => { if (e.pointerId !== pid) return; pid = null; wrap.classList.remove('is-moving'); };
  wrap.addEventListener('pointerup', up);
  wrap.addEventListener('pointercancel', up);
  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    const d = step || (max - min) / 50;
    setValue(current + (e.deltaY < 0 ? 1 : -1) * d * (e.shiftKey && !step ? 0.2 : 1));
  }, { passive: false });
  wrap.addEventListener('dblclick', () => setValue(value));
  wrap.addEventListener('keydown', (e) => {
    const d = step || (max - min) / (e.shiftKey ? 20 : 100);
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { setValue(current + d); e.preventDefault(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { setValue(current - d); e.preventDefault(); }
    else if (e.key === 'Home') { setValue(min); e.preventDefault(); }
    else if (e.key === 'End') { setValue(max); e.preventDefault(); }
  });
  render();
  const mid = {
    id: midiId || ('JUNO:' + label), label, group,
    get: () => (current - min) / (max - min || 1),
    set: (t) => setValue(min + clamp(t) * (max - min)),
  };
  wrap._oiMidi = mid;
  wrap.setAttribute('data-oi-midi', '');
  return {
    el: wrap, getValue: () => current, setValue,
    get value() { return current; },
  };
}

/* ---------- push buttons ---------- */
function ledOf(btn, led) { return node('i', 'jn-led jn-led-' + led, btn); }

/** One push button with an LED above it. Independent on/off state (PULSE, SAW) or momentary (WRITE). */
export function addJunoButton(parent, { label, print, color = 'cream', led = 'red', toggle = true, lit = false, onChange = () => {}, className = '' }) {
  const wrap = node('div', 'jn-btn-wrap' + (className ? ' ' + className : ''), parent);
  const lamp = led ? node('i', 'jn-led jn-led-' + led, wrap) : null;
  const b = node('button', 'jn-btn jn-btn-' + color, wrap);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  if (toggle) b.setAttribute('aria-pressed', String(!!lit));
  node('span', 'jn-print', wrap, print ?? label).title = label;
  let on = !!lit;
  const paint = () => { lamp?.classList.toggle('is-on', on); b.classList.toggle('is-lit', on); if (toggle) b.setAttribute('aria-pressed', String(on)); };
  b.addEventListener('click', () => {
    if (toggle) { on = !on; paint(); onChange(on); } else { onChange(true); lamp?.classList.add('is-on'); setTimeout(() => lamp?.classList.remove('is-on'), 160); }
  });
  paint();
  return {
    el: wrap, button: b, getValue: () => on,
    setValue: (v, silent = false) => { on = !!v; paint(); if (!silent) onChange(on); },
    setLamp: (v) => { on = !!v; paint(); },
  };
}

/** A radio set of buttons sharing one printed legend (RANGE 16' 8' 4', CHORUS OFF I II). */
export function addJunoRadio(parent, { label, options, value, color = 'cream', led = 'red', onChange = () => {}, className = '', vertical = false }) {
  const wrap = node('div', 'jn-radio' + (vertical ? ' is-vertical' : '') + (className ? ' ' + className : ''), parent);
  wrap.setAttribute('role', 'radiogroup');
  wrap.setAttribute('aria-label', label);
  const row = node('div', 'jn-radio-row', wrap);
  const items = options.map((o) => {
    const cell = node('div', 'jn-btn-wrap', row);
    const lamp = led ? node('i', 'jn-led jn-led-' + led, cell) : null;
    const b = node('button', 'jn-btn jn-btn-' + (o.color || color), cell);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', o.aria || (label + ' ' + o.print));
    node('span', 'jn-print', cell, o.print);
    return { o, b, lamp };
  });
  let current = value;
  const paint = () => items.forEach(({ o, b, lamp }) => {
    const on = String(o.value) === String(current);
    b.classList.toggle('is-lit', on);
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
    lamp?.classList.toggle('is-on', on);
  });
  const choose = (o, silent) => { current = o.value; paint(); if (!silent) onChange(o.value); };
  items.forEach(({ o, b }) => b.addEventListener('click', () => choose(o, false)));
  wrap.addEventListener('keydown', (e) => {
    const i = items.findIndex(({ o }) => String(o.value) === String(current));
    let n = i;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = Math.min(items.length - 1, i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = Math.max(0, i - 1);
    else return;
    e.preventDefault();
    if (n !== i) { choose(items[n].o, false); items[n].b.focus(); }
  });
  node('span', 'jn-group-print', wrap, label);
  paint();
  return {
    el: wrap, getValue: () => current,
    setValue: (v, silent = false) => { const hit = options.find((o) => String(o.value) === String(v)); if (!hit) return; choose(hit, silent); },
  };
}

/* ---------- slide switch (PWM MAN/LFO, ENV +/-, VCA ENV/GATE) ---------- */
export function addJunoSwitch(parent, { label, options, value, onChange = () => {}, className = '' }) {
  const wrap = node('div', 'jn-switch' + (className ? ' ' + className : ''), parent);
  const top = node('span', 'jn-print jn-switch-top', wrap, options[0].print);
  const b = node('button', 'jn-switch-body', wrap);
  b.type = 'button';
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-label', label);
  const lever = node('i', 'jn-switch-lever', b);
  void lever;
  const bottom = node('span', 'jn-print jn-switch-bottom', wrap, options[1].print);
  node('span', 'jn-group-print', wrap, label);
  let idx = Math.max(0, options.findIndex((o) => String(o.value) === String(value)));
  const paint = () => {
    b.setAttribute('aria-checked', String(idx === 1));
    b.setAttribute('aria-valuetext', options[idx].aria || options[idx].print);
    b.dataset.pos = idx === 0 ? 'top' : 'bottom';
    top.classList.toggle('is-active', idx === 0);
    bottom.classList.toggle('is-active', idx === 1);
  };
  const go = (n, silent = false) => { idx = n; paint(); if (!silent) onChange(options[idx].value); };
  b.addEventListener('click', () => go(idx === 0 ? 1 : 0));
  top.addEventListener('click', () => go(0));
  bottom.addEventListener('click', () => go(1));
  b.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') { go(0); e.preventDefault(); }
    if (e.key === 'ArrowDown') { go(1); e.preventDefault(); }
  });
  paint();
  return {
    el: wrap, getValue: () => options[idx].value,
    setValue: (v, silent = false) => { const i = options.findIndex((o) => String(o.value) === String(v)); if (i >= 0) go(i, silent); },
  };
}

/* ---------- two-digit seven-segment patch display ---------- */
const SEG = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
  '-': 'g', ' ': '', U: 'bcdef', P: 'abefg', E: 'adefg', A: 'abcefg', C: 'adef', L: 'def', F: 'aefg',
};
const SEG_PATH = {
  a: 'M5 2H21L18.5 5H7.5Z', b: 'M22 3L20.5 17L18 14.5L19 6Z', c: 'M20.5 19L19 33L16.5 30L18 21.5Z',
  d: 'M5 34H21L18.5 31H7.5Z', e: 'M4 19L6 21.5L4.5 30L2.5 33Z', f: 'M4.5 3L7 6L6 14.5L3.5 17Z', g: 'M6 17.5L8 15.5H18L20 17.5L18 19.5H8Z',
};
export function addJunoDigits(parent, { digits = 2, label = 'Patch number' } = {}) {
  const wrap = node('div', 'jn-digits', parent);
  wrap.setAttribute('role', 'img');
  const cells = [];
  for (let i = 0; i < digits; i++) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 36');
    svg.setAttribute('class', 'jn-digit');
    svg.setAttribute('aria-hidden', 'true');
    const segs = {};
    Object.entries(SEG_PATH).forEach(([k, d]) => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', 'jn-seg');
      svg.appendChild(p);
      segs[k] = p;
    });
    wrap.appendChild(svg);
    cells.push(segs);
  }
  const set = (str) => {
    const s = String(str).toUpperCase().padStart(digits, ' ').slice(-digits);
    wrap.setAttribute('aria-label', label + ' ' + s.trim());
    cells.forEach((segs, i) => {
      const on = SEG[s[i]] ?? '';
      Object.entries(segs).forEach(([k, p]) => p.classList.toggle('is-on', on.includes(k)));
    });
  };
  set('--');
  return { el: wrap, set };
}

/* ---------- bender lever: left/right = pitch bend, push back = LFO trigger ---------- */
export function addJunoBender(parent, { label = 'Bender', onBend = () => {}, onMod = () => {}, onRelease = () => {} } = {}) {
  const wrap = node('div', 'jn-bender', parent);
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'application');
  wrap.setAttribute('aria-label', label + ': move left or right to bend pitch; push toward the back to trigger LFO vibrato');
  node('span', 'jn-print', wrap, 'BENDER');
  const plate = node('div', 'jn-bender-plate', wrap);
  node('i', 'jn-bender-slot', plate);
  const grip = node('div', 'jn-bender-grip', plate);
  node('i', 'jn-bender-shaft', grip);
  node('i', 'jn-bender-knob', grip);
  let bend = 0;
  let mod = 0;
  let pid = null;
  let keyDir = 0;
  const render = () => {
    const w = plate.clientWidth || 110;
    const gripWidth = grip.offsetWidth || 16;
    const travel = Math.max(0, (w - gripWidth) / 2 - 5);
    grip.style.transform = 'translate(' + bend * travel + 'px,' + (-mod * 3) + 'px)';
    wrap.dataset.bend = bend.toFixed(2);
    wrap.dataset.mod = mod.toFixed(2);
  };
  const apply = (e) => {
    const r = plate.getBoundingClientRect();
    const half = Math.max(1, r.width / 2 - 14);
    bend = clamp(((e.clientX - r.left) - r.width / 2) / half, -1, 1);
    // The Juno-106 uses a push-back switch for LFO trigger, not a continuous Y modulation axis.
    mod = e.clientY <= r.top + r.height * 0.22 ? 1 : 0;
    render();
    onBend(bend);
    onMod(mod);
  };
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pid = e.pointerId;
    wrap.setPointerCapture?.(pid);
    wrap.classList.add('is-moving');
    apply(e);
    e.preventDefault();
  });
  wrap.addEventListener('pointermove', (e) => { if (e.pointerId === pid) apply(e); });
  const release = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    mod = 0;
    render();
    wrap.classList.remove('is-moving');
    onRelease();
  };
  wrap.addEventListener('pointerup', release);
  wrap.addEventListener('pointercancel', release);
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!e.repeat) { mod = 1; render(); onMod(1); }
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    if (e.repeat) return;
    keyDir = e.key === 'ArrowRight' ? 1 : -1;
    bend = keyDir; render(); onBend(bend);
  });
  wrap.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowUp' && mod) { mod = 0; render(); onMod(0); }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && keyDir) { keyDir = 0; onRelease(); }
  });
  render();
  return {
    el: wrap,
    /** Follow the sounding value (computer keys, MIDI pitch bend) without firing callbacks. */
    setBend: (v) => { bend = clamp(v, -1, 1); render(); },
    setMod: (v) => { mod = clamp(v) >= 0.5 ? 1 : 0; render(); },
    refresh: render,
  };
}
