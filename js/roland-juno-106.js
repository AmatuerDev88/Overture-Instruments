/** roland-juno-106.js - six-voice DCO polysynth page. Sound: js/engine/JunoProcessor.js */
import { WorkletEngine } from './shared/workletEngine.js';
import { PresetStore, num } from './shared/presetStore.js';
import { el, display, performance, power, presetBar, footer } from './shared/panel.js';
import { addJunoSlider, addJunoButton, addJunoRadio, addJunoSwitch, addJunoDigits, addJunoBender } from './shared/junoPanel.js';
import { JUNO_PRESETS } from './data/junoPresets.js';
import { consumeCommunityInstrumentPreset, createCommunityShareButton } from './shared/communityPreset.js';

const DEF = { volume: 0.7, lfoRate: 0.4, lfoDelay: 0, dcoLfo: 0, pwm: 0.3, pwmMode: 'man', range: 8, saw: true, pulse: false, sub: 0, noise: 0, hpf: 1, cutoff: 0.7, res: 0.1, envAmt: 0.3, envPolarity: 1, vcfLfo: 0, kbd: 0.5, vcaMode: 'env', vcaLevel: 0.8, attack: 0.05, decay: 0.3, sustain: 0.7, release: 0.3, chorus: 0, portamento: 0, bendRange: 2, benderLfo: 0.1, benderVcf: 0 };
function validate(d) {
  if (!d || typeof d !== 'object') throw new Error('Not a Juno patch.');
  const o = { ...DEF };
  Object.keys(DEF).forEach((k) => {
    if (!(k in d)) return;
    if (typeof DEF[k] === 'boolean') o[k] = !!d[k];
    else if (k === 'pwmMode') o[k] = d[k] === 'lfo' ? 'lfo' : 'man';
    else if (k === 'vcaMode') o[k] = d[k] === 'gate' ? 'gate' : 'env';
    else if (k === 'range') o[k] = [16, 8, 4].includes(Number(d[k])) ? Number(d[k]) : 8;
    else if (k === 'hpf') o[k] = Math.round(num(d[k], 0, 3, 1));
    else if (k === 'chorus') o[k] = Math.round(num(d[k], 0, 2, 0));
    else if (k === 'envPolarity') o[k] = Number(d[k]) < 0 ? -1 : 1;
    else if (k === 'bendRange') o[k] = num(d[k], 0, 12, 2);
    else o[k] = num(d[k], 0, 1, DEF[k]);
  });
  return o;
}

class JunoApp {
  constructor() {
    this.engine = new WorkletEngine(new URL('./engine/JunoProcessor.js', import.meta.url).href, 'juno-processor');
    this.store = new PresetStore({ key: 'overture.juno106.patches', version: 1, validate });
    this.patch = validate(JUNO_PRESETS[0].data);
    this.ui = {};
    this._build();
    this.perf = performance(this.keyHost, {
      octaves: 5, startOctave: 2, started: () => this.engine.started, midiStatusEl: this.midiEl,
      handlers: {
        noteOn: (n, v) => this.engine.noteOn(n, v), noteOff: (n) => this.engine.noteOff(n), bend: (v) => { this.engine.setPitchBend(v); this.bender.setBend(v); }, mod: (v) => { this.engine.setModWheel(v); this.bender.setMod(v); },
        sustain: (d) => this.engine.setSustain(d), allOff: () => this.engine.allNotesOff(), program: (p) => this.presets.load(`f:${p % JUNO_PRESETS.length}`),
        cc: (cc, v) => { if (cc === 7) this.ui.volume.setValue(v / 127); if (cc === 74) this.ui.cutoff.setValue(v / 127); if (cc === 71) this.ui.res.setValue(v / 127); if (cc === 65) this.ui.portamento.setValue(v >= 64 ? Math.max(0.15, this.lastPort || this.patch.portamento) : 0); },
      },
    });
    footer(this.tray, '6-VOICE DCO POLYSYNTH • STEREO CHORUS I / II • KEYS: A-\' PLAY, -/= OCTAVE, TAB/SHIFT BEND, ↑/↓ MOD, ESC PANIC');
    power('juno-power', () => this.engine.start(), () => { this.send(); this.engine.setVolume(this.ui.volume.value); this.perf.flushPending(); this.disp.flash('AUDIO READY'); });
    this.presets.load('f:0');
    const community = consumeCommunityInstrumentPreset('juno-106', validate);
    if (community) { this.patch = community.data; this.disp.set(`PATCH  ${community.title}`, 'COMMUNITY PRESET'); this.refresh(); }
  }

  send() {
    this.engine.post({ t: 'patch', patch: this.patch });
    this.engine.setVolume(this.patch.volume);
  }
  set(key, value) {
    this.patch[key] = value;
    this.manualLamp?.firstChild?.classList.add('is-on');
    if (key === 'volume') this.engine.setVolume(value);
    else this.engine.post({ t: 'param', key, value });
  }

  _build() {
    const page = el('div', 'jn-page', document.getElementById('juno-root'));
    this.shell = el('main', 'jn-chassis', page);
    const bar = el('header', 'jn-brandbar', this.shell);
    bar.innerHTML = '<img class="jn-logo" src="/ui/Logos/Roland_logo.png" alt="Roland"><div class="jn-model"><b>JUNO-106</b><span>PROGRAMMABLE POLYPHONIC SYNTHESIZER</span></div>';
    this.tray = el('div', 'jn-tray juno-shell');
    this.disp = display(this.tray);
    this.midiEl = el('div', 'pn-midi', this.tray, 'MIDI: searching…');
    const panel = el('div', 'jn-panel', this.shell);
    const left = el('div', 'jn-bank', panel);
    const right = el('div', 'jn-bank', panel);
    let bankEl = left;
    const SEC = (title, tone, cls = '') => {
      const sec = el('section', `jn-sec jn-tone-${tone} ${cls}`, bankEl);
      el('h2', 'jn-sec-head', sec, title);
      return el('div', 'jn-sec-body', sec);
    };
    const touch = (label) => (text) => this.disp.flash(`${label}  ${text}`, 1400);
    const S = (parent, key, label, o = {}) => {
      const { group, id, format = (v) => String(Math.round(v * 100)), ...rest } = o;
      this.ui[key] = addJunoSlider(parent, {
        label, min: 0, max: 1, value: DEF[key], format, group: group || 'JUNO-106', midiId: id,
        onChange: (v) => this.set(key, v), onTouch: touch(label), ...rest,
      });
    };
    const tfmt = (max) => (v) => `${(0.001 + v * v * max).toFixed(2)} s`;

    /* BENDER: lever + sensitivity sliders (DCO = semitones, VCF, LFO), then portamento and volume */
    const ctl = SEC('BENDER', 'ink', 'jn-sec-bender');
    this.bender = addJunoBender(ctl, {
      onBend: (v) => this.perf?.pitchWheel?.setExternalValue(v),
      onMod: (v) => this.perf?.modWheel?.setExternalValue(v),
      onRelease: () => { this.perf?.pitchWheel?.springReturnToCenter(); this.perf?.modWheel?.setExternalValue(0); },
    });
    S(ctl, 'bendRange', 'Bend DCO', { print: 'DCO', min: 0, max: 12, step: 1, scale: ['0', '12'], group: 'BENDER', id: 'PERFORMANCE::BEND RANGE', format: (v) => `${v} st` });
    S(ctl, 'benderVcf', 'Bend VCF', { print: 'VCF', group: 'BENDER', id: 'PERFORMANCE::BENDER→VCF' });
    S(ctl, 'benderLfo', 'Bender to LFO', { print: 'LFO', group: 'BENDER', id: 'PERFORMANCE::BENDER→LFO' });

    const port = SEC('PORTAMENTO', 'ink', 'jn-sec-port');
    this.portBtn = addJunoButton(port, {
      label: 'Portamento on', print: 'ON', color: 'cream', led: 'red', lit: false,
      onChange: (on) => {
        if (on) { const v = this.lastPort || 0.3; this.ui.portamento.setValue(v); } else { if (this.patch.portamento > 0) this.lastPort = this.patch.portamento; this.ui.portamento.setValue(0); }
      },
    });
    S(port, 'portamento', 'Portamento time', {
      print: 'TIME', group: 'PERFORMANCE', id: 'PERFORMANCE::PORTAMENTO', format: tfmt(1.5),
      onChange: (v) => { if (v > 0) this.lastPort = v; this.set('portamento', v); this.portBtn.setLamp(v > 0); },
    });
    const vol = SEC('VOLUME', 'ink', 'jn-sec-vol');
    S(vol, 'volume', 'Volume', { print: 'VOL', value: this.patch.volume, group: 'PERFORMANCE', id: 'PERFORMANCE::VOLUME', format: (v) => `${Math.round(v * 100)}%` });

    const lfo = SEC('LFO', 'blue');
    S(lfo, 'lfoRate', 'LFO rate', { print: 'RATE', group: 'LFO', id: 'LFO::RATE', format: (v) => `${(0.1 * Math.pow(300, v)).toFixed(2)} Hz` });
    S(lfo, 'lfoDelay', 'LFO delay', { print: 'DELAY', group: 'LFO', id: 'LFO::DELAY' });

    const dco = SEC('DCO', 'orange', 'jn-sec-dco');
    const dctl = el('div', 'jn-dco-ctl', dco);
    this.ui.range = addJunoRadio(dctl, {
      label: 'RANGE', color: 'cream', value: 8, onChange: (v) => this.set('range', Number(v)),
      options: [16, 8, 4].map((r) => ({ value: r, print: `${r}'`, aria: `Range ${r} feet` })),
    });
    const wave = el('div', 'jn-wave', dctl);
    this.ui.pulse = addJunoButton(wave, { label: 'Pulse wave', print: 'PULSE', color: 'cream', led: 'red', lit: false, onChange: (v) => this.set('pulse', v) });
    this.ui.saw = addJunoButton(wave, { label: 'Sawtooth wave', print: 'SAW', color: 'cream', led: 'red', lit: true, onChange: (v) => this.set('saw', v) });
    el('span', 'jn-group-print', dctl, 'WAVEFORM');
    S(dco, 'dcoLfo', 'DCO LFO', { print: 'LFO', group: 'DCO', id: 'DCO::LFO' });
    S(dco, 'pwm', 'Pulse width', { print: 'PWM', group: 'DCO', id: 'DCO::PWM' });
    this.ui.pwmMode = addJunoSwitch(dco, {
      label: 'PWM', value: 'man', onChange: (v) => this.set('pwmMode', v),
      options: [{ value: 'lfo', print: 'LFO', aria: 'Pulse width from LFO' }, { value: 'man', print: 'MAN', aria: 'Pulse width manual' }],
    });
    S(dco, 'sub', 'Sub oscillator', { print: 'SUB', group: 'DCO', id: 'DCO::SUB OSC' });
    S(dco, 'noise', 'Noise', { print: 'NOISE', group: 'DCO', id: 'DCO::NOISE' });

    bankEl = right;
    const hpf = SEC('HPF', 'white');
    this.ui.hpf = addJunoSlider(hpf, {
      label: 'High-pass filter', print: 'FREQ', min: 0, max: 3, step: 1, value: 1, ticks: 4, scale: ['0', '1', '2', '3'],
      group: 'HPF', midiId: 'HPF::FREQ', format: (v) => ['0 BASS LIFT', '1 FLAT', '2', '3'][v] ?? String(v),
      onChange: (v) => this.set('hpf', Math.round(v)), onTouch: touch('HPF'),
    });

    const vcf = SEC('VCF', 'red');
    S(vcf, 'cutoff', 'VCF frequency', { print: 'FREQ', group: 'VCF', id: 'VCF24 dB LOW-PASS::FREQ', format: (v) => `${Math.round(20 * Math.pow(2, (20 + v * 110) / 12))} Hz` });
    S(vcf, 'res', 'VCF resonance', { print: 'RES', group: 'VCF', id: 'VCF24 dB LOW-PASS::RES' });
    S(vcf, 'envAmt', 'VCF envelope', { print: 'ENV', group: 'VCF', id: 'VCF24 dB LOW-PASS::ENV' });
    this.ui.envPolarity = addJunoSwitch(vcf, {
      label: 'ENV', value: 1, onChange: (v) => this.set('envPolarity', Number(v)),
      options: [{ value: 1, print: '+', aria: 'Envelope positive' }, { value: -1, print: '−', aria: 'Envelope inverted' }],
    });
    S(vcf, 'vcfLfo', 'VCF LFO', { print: 'LFO', group: 'VCF', id: 'VCF24 dB LOW-PASS::LFO' });
    S(vcf, 'kbd', 'VCF keyboard', { print: 'KYBD', group: 'VCF', id: 'VCF24 dB LOW-PASS::KYBD' });

    const vca = SEC('VCA', 'white');
    this.ui.vcaMode = addJunoSwitch(vca, {
      label: 'VCA', value: 'env', onChange: (v) => this.set('vcaMode', v),
      options: [{ value: 'env', print: 'ENV', aria: 'Envelope' }, { value: 'gate', print: 'GATE', aria: 'Gate' }],
    });
    S(vca, 'vcaLevel', 'VCA level', { print: 'LEVEL', group: 'VCA', id: 'VCA::LEVEL' });

    const env = SEC('ENV', 'orange');
    S(env, 'attack', 'Attack', { print: 'A', group: 'ENV', id: 'ENV::A', format: tfmt(3) });
    S(env, 'decay', 'Decay', { print: 'D', group: 'ENV', id: 'ENV::D', format: tfmt(12) });
    S(env, 'sustain', 'Sustain', { print: 'S', group: 'ENV', id: 'ENV::S' });
    S(env, 'release', 'Release', { print: 'R', group: 'ENV', id: 'ENV::R', format: tfmt(12) });

    const ch = SEC('CHORUS', 'blue');
    this.ui.chorus = addJunoRadio(ch, {
      label: 'CHORUS', color: 'blue', vertical: true, value: 0, onChange: (v) => this.set('chorus', Number(v)),
      options: [{ value: 0, print: 'OFF', aria: 'Chorus off' }, { value: 1, print: 'I', aria: 'Chorus one' }, { value: 2, print: 'II', aria: 'Chorus two' }],
    });

    /* PATCH MEMORY: bank 1-8 x number 1-8 with a two-digit display, like the real programmer */
    const mem = el('div', 'jn-memory', this.shell);
    const writeWrap = el('div', 'jn-mem-write', mem);
    addJunoButton(writeWrap, { label: 'Write patch', print: 'WRITE', color: 'orange', led: 'red', toggle: false, onChange: () => this.writeButton() });
    this.manualLamp = el('div', 'jn-manual', writeWrap);
    el('i', 'jn-led jn-led-amber', this.manualLamp);
    el('span', 'jn-print', this.manualLamp, 'MANUAL');
    this.bankSel = addJunoRadio(mem, {
      label: 'BANK', color: 'blue', value: 1, className: 'jn-mem-bank',
      options: Array.from({ length: 8 }, (_, i) => ({ value: i + 1, print: String(i + 1), aria: `Bank ${i + 1}` })),
      onChange: (v) => { this.bank = Number(v); this.digits.set(`${this.bank}-`); this.disp.flash(`BANK ${v}: PRESS A NUMBER`); },
    });
    const dwrap = el('div', 'jn-mem-display', mem);
    this.digits = addJunoDigits(dwrap);
    el('span', 'jn-print', dwrap, 'PATCH');
    this.numSel = addJunoRadio(mem, {
      label: 'NUMBER', color: 'blue', value: 1, className: 'jn-mem-num',
      options: Array.from({ length: 8 }, (_, i) => ({ value: i + 1, print: String(i + 1), aria: `Patch ${i + 1}` })),
      onChange: (v) => this.pickSlot(this.bank, Number(v)),
    });
    this.bank = 1;
    this.keyHost = el('div', 'jn-keys', this.shell);
    this.shell.after(this.tray);

    const pre = el('section', 'pn-section jn-tray-memory', this.tray);
    el('h2', '', pre, 'PATCH MEMORY').appendChild(el('span', '', null, 'ORIGINAL OVERTURE PATCHES'));
    this.presets = presetBar(pre, {
      factory: JUNO_PRESETS, store: this.store, display: this.disp, filename: 'juno-106-patch', panic: () => this.perf.allOff(),
      apply: (data, name) => {
        this.patch = validate(data);
        this.disp.set(`PATCH  ${name}`, `CHORUS ${['OFF', 'I', 'II'][this.patch.chorus]}  HPF ${this.patch.hpf}`);
        this.send(); this.refresh(); this.syncMemory();
      },
      capture: () => ({ ...this.patch }),
    });
    createCommunityShareButton(pre.querySelector('.pn-buttons') || pre, {
      instrumentId: 'juno-106', className: 'pn-btn',
      getData: () => ({ ...this.patch }),
      getAudioOutput: () => this.engine.output,
      getTitle: () => 'Juno-106 patch',
    });
    pre.addEventListener('click', () => setTimeout(() => this.syncMemory(), 0));
  }

  /* Memory slots are the factory patches followed by saved user patches, 64 in all (8 banks of 8). */
  slotValues() { return [...JUNO_PRESETS.map((_, i) => `f:${i}`), ...this.store.items.map((it) => `u:${it.id}`)].slice(0, 64); }
  currentSlot() {
    const cur = this.presets?.current;
    if (!cur) return -1;
    return this.slotValues().indexOf(cur.kind === 'factory' ? `f:${cur.index}` : `u:${cur.id}`);
  }
  pickSlot(bank, num) {
    const value = this.slotValues()[(bank - 1) * 8 + (num - 1)];
    if (!value) { this.disp.flash(`SLOT ${bank}${num} IS EMPTY`, 1600); this.syncMemory(); return; }
    this.presets.load(value);
  }
  syncMemory() {
    const i = this.currentSlot();
    const slots = this.slotValues().length;
    if (i >= 0) {
      this.bank = Math.floor(i / 8) + 1;
      this.bankSel.setValue(this.bank, true);
      this.numSel.setValue((i % 8) + 1, true);
      this.digits.set(`${this.bank}${(i % 8) + 1}`);
    } else this.digits.set('--');
    this.numSel.el.querySelectorAll('.jn-btn').forEach((b, n) => b.classList.toggle('is-empty', (this.bank - 1) * 8 + n >= slots));
    this.bankSel.el.querySelectorAll('.jn-btn').forEach((b, n) => b.classList.toggle('is-empty', n * 8 >= slots));
  }
  writeButton() {
    const save = [...this.tray.querySelectorAll('.jn-tray-memory button')].find((b) => b.textContent.trim() === 'SAVE');
    save?.click();
  }

  refresh() {
    const p = this.patch;
    Object.keys(this.ui).forEach((k) => { if (k in p) this.ui[k].setValue(p[k], true); });
    this.portBtn.setLamp(p.portamento > 0);
    this.manualLamp.firstChild.classList.remove('is-on');
    this.engine.setVolume(p.volume);
  }
}
document.addEventListener('DOMContentLoaded', () => { window.__junoApp = new JunoApp(); });
