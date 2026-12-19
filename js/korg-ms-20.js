/** korg-ms-20.js - semi-modular mono synth page with a working patch panel. Sound: js/engine/MS20Processor.js
 *  Faceplate layout and controls: js/shared/ms20Panel.js */
import { WorkletEngine } from './shared/workletEngine.js';
import { PresetStore, num } from './shared/presetStore.js';
import { el, display, performance, power, presetBar, footer, button } from './shared/panel.js';
import { MS20_DEFAULT as DEF, MS20_JACKS as JACKS } from './data/ms20Jacks.js';
import { MS20_PRESETS } from './data/ms20Presets.js';
import { consumeCommunityInstrumentPreset, createCommunityShareButton } from './shared/communityPreset.js';
import { MS20_PANEL, createKnob, createSelector, createToggle, createLamp, createJack, CableLayer, CABLE_COLORS, fitToWidth } from './shared/ms20Panel.js';

const ENUMS = { vco1Wave: ['tri', 'saw', 'pulse', 'noise'], vco2Wave: ['saw', 'sqr', 'pulse', 'ring'], vco1Scale: [32, 16, 8, 4], vco2Scale: [16, 8, 4, 2] };
export function validateCables(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.filter((c) => {
    if (!c || !JACKS.sources[c.from] || !JACKS.inputs[c.to]) return false;
    if (!JACKS.inputs[c.to].accepts.includes(JACKS.sources[c.from].type)) return false;
    const key = `${c.from}>${c.to}`; if (seen.has(key)) return false; seen.add(key); return true;
  }).map((c) => ({ from: c.from, to: c.to }));
}
function validate(d) {
  if (!d || typeof d !== 'object') throw new Error('Not an MS-20 patch.');
  const params = { ...DEF };
  Object.keys(DEF).forEach((k) => {
    const v = d.params?.[k] ?? d[k];
    if (v === undefined) return;
    if (ENUMS[k]) params[k] = ENUMS[k].includes(typeof ENUMS[k][0] === 'number' ? Number(v) : v) ? (typeof ENUMS[k][0] === 'number' ? Number(v) : v) : DEF[k];
    else if (k === 'vco2Pitch') params[k] = num(v, -24, 24, 0);
    else if (k === 'bendRange') params[k] = num(v, 0, 12, 2);
    else params[k] = num(v, 0, 1, DEF[k]);
  });
  return { params, cables: validateCables(d.cables) };
}

/* Value read-outs shown in a knob's tooltip / aria text. */
const tf = (max) => (v) => `${(0.002 + v * v * max).toFixed(2)} s`;
const FMT = {
  pct: (v) => `${Math.round(v * 100)}%`,
  semis: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} st`,
  hpHz: (v) => `${Math.round(20 * Math.pow(2, v * 108 / 12))} Hz`,
  lpHz: (v) => `${Math.round(20 * Math.pow(2, v * 118 / 12))} Hz`,
  mgWave: (v) => (v < 0.45 ? 'RAMP \u2193' : v > 0.55 ? 'RAMP \u2191' : 'TRI / SQUARE'),
  mgHz: (v) => `${(0.1 * Math.pow(300, v)).toFixed(2)} Hz`,
  time4: tf(4), time5: tf(5), time8: tf(8),
};
const FMT_DEFAULT = (v) => `${Math.round(v * 10)}`;

/* MIDI-learn ids from the previous front end, so assignments users already saved keep pointing at the same knobs.
   Format is "<section heading text, 40 chars>::<old label>". */
const OLD_ESP = 'EXTERNAL SIGNAL PROCESSORVOICE-TO-CV \u2022 LOCAL ONLY'.slice(0, 40);
const LEGACY_MIDI = {
  vco1Pw: ['VCO 1', 'PULSE WIDTH'], vco2Pitch: ['VCO 2', 'PITCH'],
  mix1: ['VCO MIXER & PORTAMENTO', 'VCO 1'], mix2: ['VCO MIXER & PORTAMENTO', 'VCO 2'], portamento: ['VCO MIXER & PORTAMENTO', 'PORTAMENTO'],
  vcoMgInt: ['VCO FREQ MOD', 'MG / T.EXT'], vcoEgInt: ['VCO FREQ MOD', 'EG1 / EXT'],
  hpCut: ['HIGH-PASS FILTER', 'CUTOFF'], hpPeak: ['HIGH-PASS FILTER', 'PEAK'], hpMgInt: ['HIGH-PASS FILTER', 'MG / T.EXT'], hpEgInt: ['HIGH-PASS FILTER', 'EG2 / EXT'],
  lpCut: ['LOW-PASS FILTER', 'CUTOFF'], lpPeak: ['LOW-PASS FILTER', 'PEAK'], lpMgInt: ['LOW-PASS FILTER', 'MG / T.EXT'], lpEgInt: ['LOW-PASS FILTER', 'EG2 / EXT'],
  mgWave: ['MODULATION GENERATOR', 'WAVEFORM'], mgFreq: ['MODULATION GENERATOR', 'FREQUENCY'],
  eg1Delay: ['ENVELOPE GENERATOR 1', 'DELAY'], eg1Attack: ['ENVELOPE GENERATOR 1', 'ATTACK'], eg1Release: ['ENVELOPE GENERATOR 1', 'RELEASE'],
  eg2Hold: ['ENVELOPE GENERATOR 2', 'HOLD'], eg2Attack: ['ENVELOPE GENERATOR 2', 'ATTACK'], eg2Decay: ['ENVELOPE GENERATOR 2', 'DECAY'],
  eg2Sustain: ['ENVELOPE GENERATOR 2', 'SUSTAIN'], eg2Release: ['ENVELOPE GENERATOR 2', 'RELEASE'],
  espLevel: [OLD_ESP, 'SIGNAL LEVEL'], espLow: [OLD_ESP, 'LOW CUT'], espHigh: [OLD_ESP, 'HIGH CUT'], espThreshold: [OLD_ESP, 'THRESHOLD'],
  volume: ['OUTPUT', 'MASTER'],
};

class MS20App {
  constructor() {
    this.engine = new WorkletEngine(new URL('./engine/MS20Processor.js', import.meta.url).href, 'ms20-processor', { inputs: 1 });
    this.store = new PresetStore({ key: 'overture.ms20.patches', version: 1, validate });
    this.patch = validate(MS20_PRESETS[0].data);
    this.ui = {}; this.lamps = {}; this.pendingSource = null; this.jackEls = {}; this.drag = null;
    this.mg = { ph: 0, hz: 0, skew: 0.5, live: false, t: 0 };
    this._build();
    this.perf = performance(this.keyHost, {
      octaves: 3, startOctave: 2, started: () => this.engine.started, midiStatusEl: this.midiEl,
      handlers: {
        noteOn: (n, v) => this.engine.noteOn(n, v), noteOff: (n) => this.engine.noteOff(n), bend: (v) => this.engine.setPitchBend(v), mod: (v) => this.engine.setModWheel(v),
        allOff: () => this.engine.allNotesOff(), program: (p) => this.presets.load(`f:${p % MS20_PRESETS.length}`),
        cc: (cc, v) => { if (cc === 7) this.ui.volume.setValue(v / 127); if (cc === 74) this.ui.lpCut.setValue(v / 127); if (cc === 71) this.ui.lpPeak.setValue(v / 127); },
      },
    });
    footer(this.shell, 'MONOPHONIC SEMI-MODULAR \u2022 HPF \u2192 LPF \u2022 PATCHABLE MG / EG / S&H / ESP \u2022 LOW-NOTE PRIORITY \u2022 KEYS: A-\' PLAY, -/= OCTAVE, ESC PANIC');
    power('ms20-power', () => this.engine.start(), () => {
      this.send(); this.perf.flushPending(); this.disp.flash('AUDIO READY');
      this.lamps.power?.set(true); this.attachPort(); this.startLampLoop();
    });
    this.presets.load('f:0');
    const community = consumeCommunityInstrumentPreset('ms-20', validate);
    if (community) { this.patch = community.data; this.disp.set(`PATCH  ${community.title}`, `${this.patch.cables.length} CABLES \u00b7 COMMUNITY`); this.send(); this.refresh(); }
    this.fit.update();
    this.refresh();
    document.fonts?.ready?.then(() => { this.fit.update(); this.drawCables(); });
  }

  send() { this.engine.post({ t: 'patch', patch: this.patch.params }); this.engine.post({ t: 'cables', cables: this.patch.cables }); }
  set(key, value) { this.patch.params[key] = value; this.engine.post({ t: 'param', key, value }); }

  /* ---------------------------------------------------------------- build */
  _build() {
    const page = el('div', 'pn-page ms-page', document.getElementById('ms20-root'));
    this.shell = el('main', 'ms-shell', page);
    const tools = el('header', 'ms-tools', this.shell);
    this.disp = display(tools);
    this.midiEl = el('div', 'pn-midi', tools, 'MIDI: searching\u2026');
    this.presetHost = el('div', 'ms-preset-host', tools);

    this.stage = el('div', 'ms-stage', this.shell);
    this.stageFit = el('div', 'ms-fit', this.stage);
    this.chassis = el('div', 'ms-chassis', this.stageFit);
    this.face = el('div', 'ms-face', this.chassis);
    this._buildHead();
    const main = el('div', 'ms-main', this.face);
    const controls = el('div', 'ms-controls', main);
    MS20_PANEL.rows.forEach((row) => {
      const r = el('div', `ms-row ms-row--${row.id}`, controls);
      row.sections.forEach((sec) => this._buildSection(r, sec));
    });
    this._buildPatch(main);
    this.keyHost = el('div', 'ms-keys', this.chassis);
    this.cables = new CableLayer(this.face, { onRemove: (i) => this.removeCable(i) });
    this.patchMsg = el('div', 'ms-msg', this.shell, 'Normalled routing (no cables): keyboard \u2192 VCOs and EG triggers, MG \u2192 the MG/T.EXT knobs, EG1 \u2192 VCO EG1/EXT, EG2 \u2192 filters and VCA. A cable into an EXT input replaces that normalled source. Drag from an output jack (the ringed ones) to an input jack, or click an output and then an input. Click a cable to remove it. Jacks marked EXTRA are Overture additions that the original does not have.');
    this.patchMsg.setAttribute('role', 'status');
    this._buildPresets();
    this.fit = fitToWidth(this.stage, this.stageFit, this.chassis, { onScale: () => this.drawCables() });
    window.addEventListener('pointermove', (e) => this._dragMove(e));
    window.addEventListener('pointerup', (e) => this._dragEnd(e));
    window.addEventListener('pointercancel', () => this._dragCancel());
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { this.pendingSource = null; this._markPending(); } });
  }

  _buildHead() {
    const head = el('div', 'ms-head', this.face);
    const brand = el('div', 'ms-brand', head);
    const logo = el('img', 'ms-korg', brand); logo.src = '/ui/Logos/Korg_logo.png'; logo.alt = 'Korg';
    el('div', 'ms-model', brand).innerHTML = '<b>MS-20</b><span>MONOPHONIC SYNTHESIZER</span>';
    const right = el('div', 'ms-head-right', head);
    MS20_PANEL.header.forEach((it) => this._buildItem(right, it, 'OUTPUT'));
  }

  _buildSection(parent, sec) {
    const s = el('section', `ms-sec ms-sec--${sec.id}${sec.grow ? ' ms-grow' : ''}`, parent);
    el('h2', '', s, sec.title.replace(/\s{2,}/g, '  '));
    const body = el('div', 'ms-sec-body', s);
    sec.rows.forEach((row) => {
      const g = el('div', `ms-grp${row.className ? ` ${row.className}` : ''}${row.title ? ' ms-grp--titled' : ''}`, body);
      if (row.title) el('h3', '', g, row.title);
      const items = el('div', 'ms-items', g);
      row.items.forEach((it) => this._buildItem(items, it, sec.title));
    });
  }

  _buildItem(parent, it, groupTitle) {
    if (it.type === 'knob') {
      const old = LEGACY_MIDI[it.key];
      const group = old ? old[0] : groupTitle;
      this.ui[it.key] = createKnob(parent, {
        label: it.label, min: it.min, max: it.max, bipolar: it.bipolar, endLegends: it.endLegends, centerLegend: it.centerLegend,
        glyphsTop: it.glyphsTop, glyphsBottom: it.glyphsBottom, value: DEF[it.key], defaultValue: DEF[it.key],
        formatValue: FMT[it.fmt] || FMT_DEFAULT, group, midiLabel: old ? old[1] : undefined, midiId: old ? `${old[0]}::${old[1]}` : undefined,
        onChange: (v) => this.set(it.key, v),
      });
    } else if (it.type === 'selector') {
      this.ui[it.key] = createSelector(parent, {
        label: it.label, options: it.options, value: DEF[it.key], size: it.size, group: groupTitle,
        onChange: (v) => this.set(it.key, typeof ENUMS[it.key]?.[0] === 'number' || it.key === 'bendRange' ? Number(v) : v),
      });
    } else if (it.type === 'lamps') {
      const row = el('div', 'ms-lamps', parent);
      it.lamps.forEach((l) => { this.lamps[l.id] = createLamp(row, l); });
    } else if (it.type === 'toggle' && it.id === 'mic') {
      this.micBtn = createToggle(parent, { label: it.label, value: false, onChange: (on) => this.toggleMic(on) });
    } else if (it.type === 'toggle' && it.key === 'espPitch') {
      this.pitchBtn = createToggle(parent, {
        label: it.label, value: false,
        onChange: (on) => {
          this.set('espPitch', on ? 1 : 0);
          this.pitchStatusEl.textContent = !on ? 'PITCH TRACKING: OFF' : (this.micStream ? 'PITCH: listening for a clear voice\u2026' : 'PITCH: enable microphone input');
        },
      });
    } else if (it.type === 'status') {
      this.pitchStatusEl = el('div', 'ms-lcd', parent, 'PITCH TRACKING: OFF');
      this.pitchStatusEl.setAttribute('role', 'status');
    } else if (it.type === 'jacks') {
      const row = el('div', 'ms-esp-jacks', parent);
      it.jacks.forEach((id) => this._jack(row, id, ESP_LEGENDS[id]));
    }
  }

  _buildPatch(main) {
    const pp = el('section', 'ms-sec ms-sec--patch', main);
    el('h2', '', pp, MS20_PANEL.patch.title);
    const cols = el('div', 'ms-patch-cols', pp);
    MS20_PANEL.patch.columns.forEach((col) => {
      const c = el('div', 'ms-patch-col', cols);
      col.forEach((g) => {
        const box = el('div', 'ms-pgrp', c);
        el('h3', '', box, g.title);
        const grid = el('div', 'ms-pgrid', box);
        g.jacks.forEach((j) => this._jack(grid, j.id, j));
      });
    });
  }

  _jack(parent, id, spec) {
    const src = JACKS.sources[id]; const inp = JACKS.inputs[id];
    const kind = src ? 'src' : 'in';
    const type = src ? src.type : inp.accepts[0];
    const b = createJack(parent, { id, kind, type, legend: spec.legend, sub: spec.sub, extra: spec.extra, title: (src || inp).label });
    this.jackEls[id] = b;
    if (kind === 'src') {
      b.addEventListener('pointerdown', (e) => this._dragStart(e, id));
      b.addEventListener('click', () => { if (this.drag?.moved || this._swallowClick) { this._swallowClick = false; return; } this.pickSource(id); });
    } else {
      b.addEventListener('click', () => this.pickInput(id));
    }
    return b;
  }

  _buildPresets() {
    const pre = el('div', 'ms-presets', this.presetHost);
    this.presets = presetBar(pre, {
      factory: MS20_PRESETS, store: this.store, display: this.disp, filename: 'ms-20-patch', panic: () => this.perf.allOff(),
      apply: (data, name) => { this.patch = validate(data); this.disp.set(`PATCH  ${name}`, `${this.patch.cables.length} CABLE${this.patch.cables.length === 1 ? '' : 'S'}`); this.send(); this.refresh(); },
      capture: () => JSON.parse(JSON.stringify(this.patch)),
    });
    const row = el('div', 'pn-buttons', pre);
    createCommunityShareButton(row, {
      instrumentId: 'ms-20', className: 'pn-btn',
      getData: () => ({ ...this.patch, params: { ...this.patch.params }, cables: this.patch.cables.map((c) => ({ ...c })) }),
      getAudioOutput: () => this.engine.output,
      getTitle: () => 'MS-20 patch',
    });
    button(row, 'REMOVE ALL CABLES', () => { this.patch.cables = []; this.send(); this.drawCables(); this.patchMsg.textContent = 'All cables removed. Normalled routing restored.'; });
  }

  /* ---------------------------------------------------------------- patching */
  _markPending() {
    Object.entries(this.jackEls).forEach(([id, b]) => {
      b.classList.toggle('is-pending', id === this.pendingSource);
      const inp = JACKS.inputs[id];
      b.classList.toggle('is-valid', !!this.pendingSource && !!inp && inp.accepts.includes(JACKS.sources[this.pendingSource].type));
    });
  }

  pickSource(id) {
    this.pendingSource = this.pendingSource === id ? null : id;
    this._markPending();
    this.patchMsg.textContent = this.pendingSource ? `${JACKS.sources[id].label} selected - now click a highlighted input.` : 'Cable cancelled.';
  }

  pickInput(id) {
    if (!this.pendingSource) { this.patchMsg.textContent = 'Click or drag from an OUTPUT jack first.'; return; }
    this.connect(this.pendingSource, id);
  }

  connect(from, to) {
    const src = JACKS.sources[from]; const inp = JACKS.inputs[to];
    if (!inp.accepts.includes(src.type)) { this.patchMsg.textContent = `${inp.label} does not accept a ${src.type.toUpperCase()} signal.`; return false; }
    if (this.patch.cables.some((c) => c.from === from && c.to === to)) { this.patchMsg.textContent = 'That cable already exists.'; this.pendingSource = null; this._markPending(); return false; }
    this.patch.cables.push({ from, to });
    this.patchMsg.textContent = `Connected ${src.label} \u2192 ${inp.label}.`;
    this.pendingSource = null; this._markPending();
    this.send(); this.drawCables();
    return true;
  }

  removeCable(i) {
    const c = this.patch.cables.splice(i, 1)[0]; if (!c) return;
    this.patchMsg.textContent = `Removed ${JACKS.sources[c.from].label} \u2192 ${JACKS.inputs[c.to].label}.`;
    this.send(); this.drawCables();
  }

  _dragStart(e, id) {
    if (e.button !== 0) return;
    this._swallowClick = false;
    this.drag = { id, x: e.clientX, y: e.clientY, moved: false };
  }

  _dragMove(e) {
    const d = this.drag; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    if (!d.moved) { d.moved = true; this.pendingSource = d.id; this._markPending(); document.body.classList.add('ms-patching'); }
    this.cables.preview(this.cables.center(this.jackEls[d.id].querySelector('.ms-jack-socket')), this.cables.point(e));
  }

  _dragEnd(e) {
    const d = this.drag; if (!d) return;
    if (d.moved) {
      this._swallowClick = true;
      const target = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest?.('.ms-jack')).find(Boolean);
      if (target && target.dataset.kind === 'in') this.connect(d.id, target.dataset.id);
      else { this.pendingSource = null; this._markPending(); this.patchMsg.textContent = 'Cable cancelled.'; }
    }
    this._dragCancel(true);
    if (this._swallowClick) setTimeout(() => { this._swallowClick = false; }, 60);
  }

  _dragCancel(keepFlag) {
    this.cables.clearPreview();
    document.body.classList.remove('ms-patching');
    const moved = this.drag?.moved;
    this.drag = null;
    if (!keepFlag && moved) { this.pendingSource = null; this._markPending(); }
  }

  drawCables() {
    if (!this.cables) return;
    Object.values(this.jackEls).forEach((b) => b.classList.remove('is-connected'));
    const list = this.patch.cables.map((c, i) => {
      const a = this.jackEls[c.from]; const b = this.jackEls[c.to];
      a.classList.add('is-connected'); b.classList.add('is-connected');
      return {
        a: a.querySelector('.ms-jack-socket'), b: b.querySelector('.ms-jack-socket'), color: CABLE_COLORS[i % CABLE_COLORS.length],
        title: `${JACKS.sources[c.from].label} \u2192 ${JACKS.inputs[c.to].label} (click to remove)`,
      };
    });
    this.cables.draw(list);
  }

  /* ---------------------------------------------------------------- engine feedback */
  attachPort() {
    const port = this.engine.node?.port; if (!port) return;
    port.onmessage = (event) => this.onEngineMessage(event.data);
  }

  onEngineMessage(d) {
    if (d?.t === 'lamps') {
      this.lamps.kbdTrig?.set(d.gate);
      this.lamps.espTrig?.set(d.espTrig);
      this.lamps.espPeak?.set(d.espPeak);
      this.mg.ph = d.mgPh; this.mg.hz = d.mgHz; this.mg.skew = d.mgSkew; this.mg.t = performance_now();
      return;
    }
    if (d?.t !== 'espPitch' || this.patch.params.espPitch < 0.5) return;
    if (!d.valid) { this.pitchStatusEl.textContent = 'PITCH: listening for a clear, sustained note\u2026'; return; }
    const midi = Math.max(0, Math.min(127, Math.round(d.midi)));
    const names = ['C', 'C\u266f', 'D', 'D\u266f', 'E', 'F', 'F\u266f', 'G', 'G\u266f', 'A', 'A\u266f', 'B'];
    this.pitchStatusEl.textContent = `PITCH: ${names[midi % 12]}${Math.floor(midi / 12) - 1} \u00b7 ${d.frequency.toFixed(1)} Hz`;
  }

  /* The MG lamp follows the engine's MG phase: messages arrive every ~23 ms, so the page advances the phase between them. */
  startLampLoop() {
    if (this._lampLoop) return;
    const tick = () => {
      this._lampLoop = requestAnimationFrame(tick);
      if (document.hidden) return;
      const m = this.mg; const ph = (m.ph + m.hz * (performance_now() - m.t) / 1000) % 1;
      this.lamps.mg?.set(ph < m.skew);
    };
    this._lampLoop = requestAnimationFrame(tick);
  }

  async toggleMic(on) {
    if (!on) {
      this.micStream?.getTracks().forEach((t) => t.stop());
      this.micSource?.disconnect();
      this.micStream = null; this.micSource = null;
      this.pitchStatusEl.textContent = this.patch.params.espPitch >= 0.5 ? 'PITCH: enable microphone input' : 'PITCH TRACKING: OFF';
      this.patchMsg.textContent = 'External input disabled.';
      return;
    }
    if (!this.engine.started) { this.micBtn.setValue(false, true); this.patchMsg.textContent = 'Power on first.'; return; }
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      this.micSource = this.engine.ctx.createMediaStreamSource(this.micStream);
      this.micSource.connect(this.engine.node);
      this.attachPort();
      this.pitchStatusEl.textContent = this.patch.params.espPitch >= 0.5 ? 'PITCH: listening for a clear, sustained note\u2026' : 'PITCH TRACKING: OFF';
      this.patchMsg.textContent = 'Microphone input live. Load ESP Processing or connect ESP PITCH CV OUT \u2192 TOTAL (PITCH) to make the oscillators follow your voice.';
    } catch (err) {
      this.micBtn.setValue(false, true);
      this.pitchStatusEl.textContent = 'PITCH: microphone unavailable';
      this.patchMsg.textContent = `Input unavailable: ${err.message}`;
    }
  }

  refresh() {
    const p = this.patch.params;
    Object.keys(this.ui).forEach((k) => { if (k in p) this.ui[k].setValue(p[k], true); });
    this.pitchBtn.setValue(p.espPitch >= 0.5, true);
    this.pitchStatusEl.textContent = p.espPitch >= 0.5
      ? (this.micStream ? 'PITCH: listening for a clear, sustained note\u2026' : 'PITCH: enable microphone input')
      : 'PITCH TRACKING: OFF';
    this.drawCables();
  }
}

const performance_now = () => globalThis.performance.now();
/* Legends for the four ESP jacks printed inside the ESP block (they are outputs). */
const ESP_LEGENDS = {
  ESP_SIGNAL: { legend: 'SIGNAL OUT' }, ESP_PITCH_CV: { legend: 'PITCH CV OUT' }, ESP_ENV: { legend: 'ENV OUT' }, ESP_TRIG: { legend: 'TRIG OUT' },
};
document.addEventListener('DOMContentLoaded', () => { window.__ms20App = new MS20App(); });
