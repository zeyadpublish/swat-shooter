// WebAudio sound: real CC0 samples (sfx/*.mp3, see CREDITS.md) for guns, explosions, footsteps, sirens, radio and engines, with the
// original synthesised sounds kept as the fallback while the samples load (or if a file is missing). Per-map reverb / echo.
const SFX_NAMES = ['rifle', 'ak', 'ak2', 'shotgun', 'sniper', 'pistol', 'explosion', 'siren', 'engine', 'squelch', 'chat1', 'chat2', 'chat3', 'fs_concrete1', 'fs_concrete2', 'fs_concrete3', 'fs_sand1', 'fs_sand2', 'fs_sand3', 'fs_metal1', 'fs_metal2', 'fs_metal3', 'fs_wood1', 'fs_wood2', 'fs_wood3', 'fs_gravel1', 'fs_stone1'];
// what each surface sounds like: sample names, relative loudness, filter
const SURF = { concrete: { n: ['fs_concrete1', 'fs_concrete2', 'fs_concrete3', 'fs_stone1'], g: 1 }, metal: { n: ['fs_metal1', 'fs_metal2', 'fs_metal3'], g: 0.9 }, wood: { n: ['fs_wood1', 'fs_wood2', 'fs_wood3'], g: 1 }, sand: { n: ['fs_sand1', 'fs_sand2', 'fs_sand3'], g: 1.6 }, gravel: { n: ['fs_gravel1', 'fs_stone1'], g: 0.9 } };
// per-map acoustics: [tail seconds, tail decay power, [echo time, level]...] - city = street canyon slap-back, desert = open with one far slap, base = big hangar hall
const ACOUSTICS = { city: { len: 1.7, pw: 3, ech: [[0.13, 1.8], [0.26, 1.1], [0.41, 0.6]], wet: 1 }, desert: { len: 0.9, pw: 5, ech: [[0.42, 0.8], [0.7, 0.35]], wet: 0.75 }, base: { len: 2.6, pw: 2.2, ech: [[0.06, 0.6]], wet: 1.2 } };
export class Sfx {
  constructor() { this.buf = {}; this.acId = 'city'; this.evT = { siren: 20, chat: 18 }; this.ctx = null; this.volume = 0.8; this.fxVol = 1; this.uiVol = 0.8; this.cfg = {}; this.panModel = 'HRTF'; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    const comp = this.comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    // tone shaping for the audio presets (low shelf), then the compressor (dynamic range)
    this.shelf = ctx.createBiquadFilter(); this.shelf.type = 'lowshelf'; this.shelf.frequency.value = 160; this.shelf.gain.value = 0;
    this.duck = ctx.createBiquadFilter(); this.duck.type = 'lowpass'; this.duck.frequency.value = 22000; this.duck.Q.value = 0.4; this.master.connect(this.duck); this.duck.connect(this.shelf); this.shelf.connect(comp); comp.connect(ctx.destination);
    // buses: game effects and interface sounds, each with its own volume
    this.fxBus = ctx.createGain(); this.fxBus.gain.value = this.fxVol; this.fxBus.connect(this.master);
    this.uiBus = ctx.createGain(); this.uiBus.gain.value = this.uiVol; this.uiBus.connect(this.master);
    // v1.6 buses: music, dialogue / announcer, ambience, footsteps, voice chat
    for (const b of ['musicBus', 'dlgBus', 'ambBus', 'voiceBus']) { this[b] = ctx.createGain(); this[b].connect(this.master); }
    this.footBus = ctx.createGain(); this.footBus.connect(this.fxBus);
    // noise buffer
    const len = ctx.sampleRate * 2; this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // reverb impulse (outdoor slap-back + tail)
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.6, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); for (let i = 0; i < b.length; i++) { const t = i / ctx.sampleRate; b[i] = (Math.random() * 2 - 1) * Math.pow(1 - t / 1.6, 3) * (t > 0.06 && t < 0.09 ? 2.2 : 0.6); } }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir; this.verbGain = ctx.createGain(); this.verbGain.gain.value = 0.35;
    this.verb.connect(this.verbGain); this.verbGain.connect(this.fxBus);
    this.setAcoustics(this.acId); this.loadLib(); this.ambient(); this.configure(this.cfg); if (this.menuMusicOn) this.music(true);
  }
  // ---- v2.1 sample library ----
  loadLib() {
    if (this.libLoading) return; this.libLoading = true; const ctx = this.ctx;
    for (const n of SFX_NAMES) fetch(new URL('sfx/' + n + '.mp3', document.baseURI)).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(ab => new Promise((ok, no) => ctx.decodeAudioData(ab, ok, no))).then(b => { this.buf[n] = b; }).catch(() => {});
  }
  has(n) { return !!this.buf[n]; }
  // one-shot sample into a destination node; returns the source
  play(n, dest, { rate = 1, gain = 1, when = 0, lp = 0, loop = false } = {}) {
    const b = this.buf[n]; if (!b) return null; const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.loop = loop;
    const g = ctx.createGain(); g.gain.value = gain; let tail = s; if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; s.connect(f); tail = f; }
    tail.connect(g); g.connect(dest); s.start(ctx.currentTime + when); return s;
  }
  dist(pos) { return pos && this.lpos ? Math.hypot(pos.x - this.lpos.x, pos.y - this.lpos.y, pos.z - this.lpos.z) : 0; }
  // reverb send that grows with distance (distant gunfire is mostly echo)
  wetSend(src, o, pos, amt = 1) { const ctx = this.ctx, w = ctx.createGain(), d = this.dist(pos); w.gain.value = amt * (this.ac ? this.ac.wet : 1) * Math.min(1.6, 0.3 + d / 40); w.connect(this.verb); return w; }
  // the room / street / hangar: swaps the reverb impulse
  setAcoustics(id) {
    this.acId = id; const A = this.ac = ACOUSTICS[id === 'night' ? 'city' : id] || ACOUSTICS.city; if (!this.ctx) return; const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * (A.len + 0.5)), ir = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / sr; lp += ((Math.random() * 2 - 1) - lp) * 0.35; b[i] = t < A.len ? lp * Math.pow(1 - t / A.len, A.pw) * 0.9 : 0; }
      for (const [t0, lv] of A.ech) { const i0 = Math.floor((t0 + (c ? 0.012 : 0)) * sr); for (let k = 0; k < sr * 0.03 && i0 + k < n; k++) b[i0 + k] += (Math.random() * 2 - 1) * lv * Math.exp(-k / (sr * 0.008)); } }
    this.verb.buffer = ir;
  }
  // apply the AUDIO tab (called live from the settings sheet)
  configure(s) {
    this.cfg = s || {}; s = this.cfg; this.volume = s.vol ?? this.volume; this.fxVol = s.fxVol ?? this.fxVol; this.uiVol = s.uiVol ?? this.uiVol;
    this.panModel = s.hrtf === false ? 'equalpower' : 'HRTF';
    if (!this.ctx) return; const t = this.ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.03);
    const pre = s.aPreset || 'foot';
    set(this.master.gain, this.volume); set(this.fxBus.gain, this.fxVol); set(this.uiBus.gain, this.uiVol);
    set(this.musicBus.gain, (s.musicVol ?? 0.5) * 0.6); set(this.dlgBus.gain, s.dlgVol ?? 0.8); set(this.ambBus.gain, (s.ambVol ?? 0.4) * 2.5); set(this.voiceBus.gain, s.voiceVol ?? 0.85);
    set(this.footBus.gain, pre === 'foot' ? 1.8 : pre === 'night' ? 1.3 : 1);
    set(this.shelf.gain, pre === 'cinematic' ? 5 : pre === 'night' ? -6 : 0);
    // dynamic range: FULL = light limiting, MEDIUM = the default, LOW (NIGHT) = heavy compression; no choice = by preset
    const dr = s.dynRange || (pre === 'night' ? 'low' : pre === 'studio' ? 'full' : 'medium'), C = this.comp;
    const D = { full: [-6, 2, 0.003], medium: [-14, 4, 0.003], low: [-32, 12, 0.002] }[dr] || [-14, 4, 0.003];
    set(C.threshold, D[0]); set(C.ratio, D[1]); C.attack.value = D[2];
    // reverb amount: audio quality + preset; LOW quality or occlusion/reverb OFF = dry
    const q = s.aQ || 'high', vg = s.occl === false || q === 'low' ? 0 : (q === 'medium' ? 0.25 : q === 'ultra' ? 0.48 : 0.35) * (pre === 'cinematic' ? 1.5 : pre === 'studio' ? 0.6 : 1);
    set(this.verbGain.gain, vg);
  }
  // simple procedural menu music (pad chord + slow pulse), on the MUSIC bus
  music(on) {
    this.menuMusicOn = on; if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime;
    if (on && !this.pad) {
      const out = ctx.createGain(); out.gain.value = 0; out.gain.setTargetAtTime(0.12, t, 1.5); out.connect(this.musicBus);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(out);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 400; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
      const osc = [55, 82.4, 110, 130.8, 164.8].map((hz, i) => { const o = ctx.createOscillator(); o.type = i < 2 ? 'sawtooth' : 'triangle'; o.frequency.value = hz; o.detune.value = (i - 2) * 6; const g = ctx.createGain(); g.gain.value = i < 2 ? 0.25 : 0.18; o.connect(g); g.connect(f); o.start(); return o; });
      this.pad = { out, osc, lfo };
    } else if (!on && this.pad) { const P = this.pad; this.pad = null; P.out.gain.setTargetAtTime(0, t, 0.4); setTimeout(() => { P.osc.forEach(o => o.stop()); P.lfo.stop(); }, 2000); }
  }
  // announcer line: speech synthesis at the DIALOGUE volume (+ subtitles via the callback)
  announce(text) {
    if (this.onSubtitle) this.onSubtitle(text);
    const v = (this.cfg.dlgVol ?? 0.8) * this.volume; if (v <= 0.01 || !window.speechSynthesis || this.mute) return;
    try { const u = new SpeechSynthesisUtterance(text); u.volume = Math.min(1, v); u.rate = 1.05; u.pitch = 0.8; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
  }
  setVolume(v, fx = this.fxVol, ui = this.uiVol) { if (this.ctx && this.cfg.vol !== undefined) { this.cfg.vol = v; this.cfg.fxVol = fx; this.cfg.uiVol = ui; return this.configure(this.cfg); }
    this.volume = v; this.fxVol = fx; this.uiVol = ui;
    if (this.master) { this.master.gain.value = v; this.fxBus.gain.value = fx; this.uiBus.gain.value = ui; }
  }
  // ---- interface sounds (menu hover / press / back, kill streak sting, heartbeat)
  ui(kind = 'press') {
    if (!this.ctx) return; const t = this.ctx.currentTime, o = this.ctx.createGain(); o.connect(this.uiBus);
    if (kind === 'hover') { this.tone(o, t, 1900, 2100, 0.04, 0.05, 'sine'); }
    else if (kind === 'back') { this.tone(o, t, 900, 520, 0.09, 0.12, 'triangle'); }
    else if (kind === 'select') { this.tone(o, t, 700, 700, 0.06, 0.12, 'triangle'); this.tone(o, t + 0.06, 1050, 1050, 0.1, 0.12, 'triangle'); }
    else if (kind === 'notify') { this.tone(o, t, 880, 880, 0.08, 0.1, 'sine'); this.tone(o, t + 0.09, 1320, 1320, 0.12, 0.1, 'sine'); }
    else { this.tone(o, t, 1300, 900, 0.05, 0.14, 'triangle'); this.noiseBurst(o, t, { type: 'bandpass', freq: 3200, q: 3, gain: 0.12, decay: 0.03 }); }
  }
  streak(level = 1) {
    if (!this.ctx) return; const t = this.ctx.currentTime, o = this.ctx.createGain(); o.connect(this.uiBus);
    const base = 440 * Math.pow(1.12, level);
    [0, 0.08, 0.16].forEach((d, i) => this.tone(o, t + d, base * [1, 1.25, 1.5][i], base * [1, 1.25, 1.5][i], 0.22, 0.12, 'sawtooth'));
    this.noiseBurst(o, t, { type: 'lowpass', freq: 300, gain: 0.5, decay: 0.3 });
  }
  heartbeat() {
    if (!this.ctx) return; const t = this.ctx.currentTime, o = this.ctx.createGain(); o.connect(this.uiBus); o.gain.value = 1.4;
    this.tone(o, t, 62, 40, 0.14, 0.9); this.tone(o, t + 0.2, 55, 36, 0.16, 0.7);
  }
  out(pos, bus = this.fxBus) {
    const ctx = this.ctx; const g = ctx.createGain();
    // sound occlusion: a wall between the listener and the source muffles it (low-pass + quieter)
    if (pos && this.cfg.occl !== false && this.occluder && this.occluder(pos)) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 800; const og = ctx.createGain(); og.gain.value = 0.45; g.connect(lp); lp.connect(og);
      const p = ctx.createPanner(); p.panningModel = this.panModel; p.distanceModel = 'inverse'; p.refDistance = 4; p.rolloffFactor = 1.1; p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; og.connect(p); p.connect(bus); p.connect(this.verb); return g; }
    if (pos) { const p = ctx.createPanner(); p.panningModel = this.panModel; p.distanceModel = 'inverse'; p.refDistance = 4; p.rolloffFactor = 1.1; p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; g.connect(p); p.connect(bus); p.connect(this.verb); }
    else { g.connect(bus); g.connect(this.verb); }
    return g;
  }
  noiseBurst(dest, t, { type = 'bandpass', freq = 1000, q = 1, gain = 1, attack = 0.001, decay = 0.1, offset = 0 } = {}) {
    const ctx = this.ctx; const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + attack + decay);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, offset || Math.random()); s.stop(t + attack + decay + 0.05);
  }
  tone(dest, t, f0, f1, dur, gain, type = 'sine') {
    const ctx = this.ctx; const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  // per-weapon synthesized gunshot profiles: hi = crack, mid = body, lo = boom, thump = sub tone
  gunshot(pos = null, loud = 1, kind = 'rifle') {
    if (!this.ctx) return; const t = this.ctx.currentTime; const o = this.out(pos); o.gain.value = loud;
    const sup = kind.endsWith('_sup'); if (sup) { kind = kind.slice(0, -4); o.gain.value = loud * 0.3; } // suppressed: the same shot with the crack and the tail taken out
    { // v2.1 real recordings; far shots lose their highs, the map adds echo
      const name = kind === 'ak' ? (Math.random() < 0.6 ? 'ak' : 'ak2') : kind === 'smg' ? 'pistol' : kind, d = this.dist(pos);
      if (this.buf[name]) { const rate = (sup ? 0.93 : 1) * (0.95 + Math.random() * 0.1), lp = sup ? 1500 : Math.max(2600, 14000 - d * 120);
        const s = this.play(name, o, { rate, gain: sup ? 0.55 : 1, lp });
        if (s) { const w = this.wetSend(s, o, pos, sup ? 0.3 : 1); this.play(name, w, { rate, gain: 0.8, lp: 2400 }); if (!sup) this.noiseBurst(o, t, { type: 'lowpass', freq: 160, q: 0.7, gain: 0.5 * (kind === 'pistol' ? 0.5 : 1), decay: 0.12 }); // sub thump
          if (kind === 'shotgun' && !pos) { this.click(900, 0.5, 0.45); this.click(1400, 0.55, 0.54); this.click(700, 0.45, 0.62); }
          if (kind === 'sniper' && !pos) { this.click(2200, 0.5, 0.9); this.click(1300, 0.45, 1.05); this.click(2800, 0.55, 1.25); this.click(1700, 0.5, 1.35); }
          return; } } }
    const P = Sfx.PROFILES[kind] || Sfx.PROFILES.rifle, hq = sup ? 0.12 : 1;
    this.noiseBurst(o, t, { type: 'highpass', freq: sup ? 1400 : P.hiF, q: 0.5, gain: P.hi * hq, decay: P.hiD });
    this.noiseBurst(o, t, { type: 'bandpass', freq: sup ? P.midF * 0.6 : P.midF, q: 0.6, gain: P.mid * (sup ? 0.45 : 1), decay: P.midD * (sup ? 0.7 : 1) });
    this.noiseBurst(o, t, { type: 'lowpass', freq: sup ? P.loF * 0.7 : P.loF, q: 0.7, gain: P.lo * (sup ? 0.5 : 1), decay: P.loD * (sup ? 0.6 : 1) });
    this.tone(o, t, P.th0, P.th1, P.thD, P.th * (sup ? 0.4 : 1));
    this.noiseBurst(o, t + 0.008, { type: 'bandpass', freq: P.mechF, q: 3, gain: P.mech, decay: 0.03 }); // mechanism
    if (P.tail && !sup) this.noiseBurst(o, t + 0.05, { type: 'lowpass', freq: 900, q: 0.5, gain: P.tail, decay: 0.9 }); // long echo tail (sniper / shotgun)
    if (kind === 'shotgun' && !pos) { this.click(900, 0.5, 0.33); this.click(1400, 0.55, 0.42); this.click(700, 0.45, 0.5); } // pump: back - forward
    if (kind === 'sniper' && !pos) { this.click(2200, 0.5, 0.45); this.click(1300, 0.45, 0.6); this.click(2800, 0.55, 0.78); this.click(1700, 0.5, 0.9); } // bolt
  }
  explosion(pos) {
    if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out(pos); o.gain.value = 2.2;
    if (this.buf.explosion) { const r = 0.94 + Math.random() * 0.12; this.play('explosion', o, { rate: r, gain: 1.15 }); this.play('explosion', this.wetSend(null, o, pos, 1.3), { rate: r, gain: 0.7, lp: 1800 }); this.tone(o, t, 70, 28, 0.9, 0.8); return; }
    this.noiseBurst(o, t, { type: 'lowpass', freq: 420, q: 0.6, gain: 1.4, decay: 1.6 });
    this.noiseBurst(o, t, { type: 'bandpass', freq: 1400, q: 0.5, gain: 0.8, decay: 0.35 });
    this.noiseBurst(o, t + 0.04, { type: 'lowpass', freq: 160, q: 0.8, gain: 1.2, decay: 2.4 });
    this.tone(o, t, 70, 28, 0.9, 1.0);
  }
  // looping engine for the local driver: set(load 0..1, throttle 0..1)
  engineLoop() {
    const ctx = this.ctx, t = ctx.currentTime, out = ctx.createGain(); out.gain.value = 0; out.connect(this.fxBus);
    if (this.buf.engine) { const s = this.play('engine', out, { loop: true, lp: 2200 }); if (s) { out.gain.linearRampToValueAtTime(0.55, t + 0.4);
      return { set: (load, th) => { const n = ctx.currentTime; s.playbackRate.setTargetAtTime(0.55 + load * 1.55 + th * 0.12, n, 0.12); out.gain.setTargetAtTime(0.4 + load * 0.35 + th * 0.2, n, 0.15); },
        stop: () => { const n = ctx.currentTime; out.gain.setTargetAtTime(0, n, 0.08); try { s.stop(n + 0.5); } catch (e) {} } }; } }
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square';
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 2;
    const g2 = ctx.createGain(); g2.gain.value = 0.35; o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(out);
    o1.frequency.value = 38; o2.frequency.value = 19; o1.start(t); o2.start(t); out.gain.linearRampToValueAtTime(0.16, t + 0.4);
    return {
      set: (load, th) => { const n = ctx.currentTime, hz = 34 + load * 70 + th * 10; o1.frequency.setTargetAtTime(hz, n, 0.12); o2.frequency.setTargetAtTime(hz / 2, n, 0.12); f.frequency.setTargetAtTime(380 + load * 900 + th * 400, n, 0.1); out.gain.setTargetAtTime(0.12 + th * 0.08 + load * 0.05, n, 0.15); },
      stop: () => { const n = ctx.currentTime; out.gain.setTargetAtTime(0, n, 0.08); o1.stop(n + 0.5); o2.stop(n + 0.5); },
    };
  }
  horn() { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out(); this.tone(o, t, 370, 370, 0.45, 0.22, 'sawtooth'); this.tone(o, t, 466, 466, 0.45, 0.16, 'sawtooth'); }
  // v2.1 phone / camera sounds (on the interface bus, dry)
  // v2.1 killcam: 'in' (whoosh down), 'zing' (bullet fly-by), 'hit' (thud), 'out'
  killcam(kind) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime, o = ctx.createGain(); o.connect(this.fxBus); o.gain.value = 0.9;
    if (kind === 'in') { this.noiseBurst(o, t, { type: 'bandpass', freq: 900, q: 0.8, gain: 0.5, decay: 0.45 }); this.tone(o, t, 420, 90, 0.5, 0.25, 'sine'); }
    else if (kind === 'zing') { this.tone(o, t, 2600, 380, 1.1, 0.07, 'sine'); this.tone(o, t, 90, 70, 1.2, 0.18, 'sine'); this.noiseBurst(o, t, { type: 'highpass', freq: 3500, q: 0.5, gain: 0.08, decay: 1.0 }); }
    else if (kind === 'hit') { this.tone(o, t, 140, 38, 0.35, 0.9, 'sine'); this.noiseBurst(o, t, { type: 'lowpass', freq: 900, q: 0.6, gain: 0.7, decay: 0.3 }); this.noiseBurst(o, t, { type: 'bandpass', freq: 2400, q: 1, gain: 0.35, decay: 0.08 }); }
    else if (kind === 'out') { this.tone(o, t, 120, 600, 0.25, 0.14, 'sine'); this.noiseBurst(o, t, { type: 'bandpass', freq: 1400, q: 0.8, gain: 0.25, decay: 0.2 }); }
  }
  phone(kind) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime, o = ctx.createGain(); o.connect(this.uiBus);
    if (kind === 'open') { this.tone(o, t, 380, 900, 0.16, 0.12, 'sine'); this.noiseBurst(o, t, { type: 'bandpass', freq: 1800, q: 1, gain: 0.1, decay: 0.2 }); this.tone(o, t + 0.17, 1320, 1320, 0.07, 0.07, 'triangle'); }
    else if (kind === 'close') { this.tone(o, t, 900, 330, 0.18, 0.1, 'sine'); this.noiseBurst(o, t, { type: 'bandpass', freq: 1200, q: 1, gain: 0.08, decay: 0.18 }); }
    else if (kind === 'tap') this.tone(o, t, 1500, 1100, 0.04, 0.08, 'triangle');
    else if (kind === 'ring') { for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) { this.tone(o, t + r * 0.56 + k * 0.12, 880, 880, 0.08, 0.1, 'sine'); this.tone(o, t + r * 0.56 + k * 0.12, 1175, 1175, 0.08, 0.06, 'sine'); } }
    else if (kind === 'pick') { this.click(2200, 0.3); this.tone(o, t + 0.03, 520, 520, 0.05, 0.06, 'triangle'); }
    else if (kind === 'hang') { this.tone(o, t, 520, 520, 0.09, 0.1, 'sine'); this.tone(o, t + 0.11, 390, 390, 0.12, 0.1, 'sine'); }
    else if (kind === 'car') { this.noiseBurst(o, t, { type: 'bandpass', freq: 2600, q: 3, gain: 0.18, decay: 0.55 }); this.tone(o, t + 0.5, 370, 370, 0.16, 0.14, 'sawtooth'); this.tone(o, t + 0.5, 466, 466, 0.16, 0.1, 'sawtooth'); this.tone(o, t + 0.72, 370, 370, 0.2, 0.14, 'sawtooth'); this.tone(o, t + 0.72, 466, 466, 0.2, 0.1, 'sawtooth'); }
    else if (kind === 'text') { this.tone(o, t, 1046, 1046, 0.08, 0.1, 'sine'); this.tone(o, t + 0.1, 1568, 1568, 0.16, 0.1, 'sine'); }
  }
  shutter() { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.ctx.createGain(); o.connect(this.uiBus); this.noiseBurst(o, t, { type: 'highpass', freq: 3000, q: 1, gain: 0.5, decay: 0.03 }); this.noiseBurst(o, t + 0.07, { type: 'bandpass', freq: 1400, q: 2, gain: 0.35, decay: 0.05 }); this.tone(o, t, 2200, 1100, 0.03, 0.12, 'square'); }
  switchWeapon() { this.click(1500, 0.35); this.click(2600, 0.4, 0.26); this.click(900, 0.35, 0.32); }
  pickup() { if (!this.ctx) return; const t = this.ctx.currentTime; const o = this.out(); this.tone(o, t, 660, 660, 0.08, 0.18, 'triangle'); this.tone(o, t + 0.08, 990, 990, 0.14, 0.18, 'triangle'); this.click(1800, 0.4, 0.02); }
  click(freq = 3000, gain = 0.3, when = 0, pos = null) { if (!this.ctx) return; const o = this.out(pos); this.noiseBurst(o, this.ctx.currentTime + when, { type: 'bandpass', freq, q: 4, gain, decay: 0.035 }); }
  // medkit: velcro rip, foil tear, then a soft rising chime when the heal completes
  medkit() { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out();
    this.noiseBurst(o, t, { type: 'highpass', freq: 2500, gain: 0.35, attack: 0.01, decay: 0.28 }); this.noiseBurst(o, t + 0.45, { type: 'bandpass', freq: 4200, q: 2, gain: 0.25, decay: 0.12 });
    this.click(1400, 0.35, 0.9); this.tone(o, t + 1.9, 520, 520, 0.12, 0.12, 'triangle'); this.tone(o, t + 2.02, 780, 780, 0.2, 0.12, 'triangle'); }
  coins() { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out(); this.tone(o, t, 1320, 1320, 0.07, 0.12, 'triangle'); this.tone(o, t + 0.07, 1760, 1760, 0.12, 0.12, 'triangle'); }
  empty() { this.click(2600, 0.4); }
  reload(k = 1) { this.click(1800, 0.45, 0.15 * k); this.click(1200, 0.35, 0.22 * k); this.click(2400, 0.5, 1.2 * k); this.click(1500, 0.5, 1.25 * k); this.click(3200, 0.5, 1.75 * k); this.click(2000, 0.6, 1.85 * k); }
  hit(head, kill) { if (!this.ctx) return; const m = this.cfg.hmSnd || 'std'; if (m === 'off') return; const t = this.ctx.currentTime; const o = this.out();
    if (m === 'dyn') { const k = kill ? 0.75 : 1 + (Math.random() - 0.5) * 0.12; o.gain.value = kill ? 1.5 : 1; this.tone(o, t, (head ? 2400 : 1700) * k, (head ? 2300 : 1500) * k, head ? 0.18 : 0.06, 0.15, 'triangle'); if (kill) this.tone(o, t + 0.05, 880, 600, 0.2, 0.14); return; } if (head) { this.tone(o, t, 2400, 2300, 0.18, 0.18); this.tone(o, t, 3600, 3500, 0.12, 0.1); } else this.tone(o, t, 1700, 1500, 0.05, 0.14, 'triangle'); }
  impact(pos, kind) { if (!this.ctx) return; const t = this.ctx.currentTime; const o = this.out(pos); o.gain.value = 0.6;
    if (kind === 'metal') { this.tone(o, t, 2200 + Math.random() * 1500, 1800, 0.2, 0.15, 'triangle'); this.noiseBurst(o, t, { freq: 4000, q: 2, gain: 0.3, decay: 0.05 }); }
    else this.noiseBurst(o, t, { type: 'lowpass', freq: kind === 'wood' ? 900 : 1500, gain: 0.5, decay: 0.07 }); }
  step(pos, gain = 0.12, surf) {
    if (!this.ctx) return; if (pos && this.cfg.foot3d) gain *= 1.6;
    const sf = SURF[surf || (this.surfaceAt ? this.surfaceAt(pos) : 'concrete')] || SURF.concrete, nm = sf.n[(Math.random() * sf.n.length) | 0];
    if (this.buf[nm]) { const o = this.out(pos, this.footBus); o.gain.value = Math.min(2.2, gain * 9 * sf.g); this.play(nm, o, { rate: 0.92 + Math.random() * 0.16 }); return; }
    const o = this.out(pos, this.footBus); this.noiseBurst(o, this.ctx.currentTime, { type: 'lowpass', freq: 500 + Math.random() * 300, q: 1, gain: gain, decay: 0.07 }); }
  // ---- v2.1 radio chatter (squelch + a short police / military net clip), sirens and ambient events ----
  radio(kind = 'chat', gain = 0.55) {
    if (!this.ctx || !this.buf.squelch) return; const ctx = this.ctx, o = ctx.createGain(); o.gain.value = gain; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.6; o.connect(f); f.connect(this.dlgBus);
    this.play('squelch', o, { gain: 0.6 }); if (kind === 'chat') { const n = 'chat' + (1 + ((Math.random() * 3) | 0)), b = this.buf[n]; if (b) { this.play(n, o, { gain: 1, when: 0.3 }); this.play('squelch', o, { gain: 0.5, when: 0.3 + b.duration }); } }
  }
  // looping siren (police car you drive); returns { stop }
  siren(pos = null) {
    if (!this.ctx || !this.buf.siren) return null; const ctx = this.ctx, o = this.out(pos); o.gain.value = 0.6; const s = this.play('siren', o, { loop: true, lp: 3800 }); if (s) { this.wetSend(s, o, pos, 0.6); }
    return { stop: () => { try { o.gain.setTargetAtTime(0, ctx.currentTime, 0.1); s && s.stop(ctx.currentTime + 0.5); } catch (e) {} } };
  }
  // random distant sirens (city) and radio traffic; called every frame while playing
  ambientEvents(dt, { map = 'city', inMission = false, squad = false } = {}) {
    if (!this.ctx) return; const E = this.evT; E.siren -= dt; E.chat -= dt;
    if (E.siren <= 0) { E.siren = 35 + Math.random() * 50; if ((map === 'city' || map === 'night') && this.buf.siren && this.lpos) { const a = Math.random() * 6.28, p = { x: this.lpos.x + Math.cos(a) * 110, y: 2, z: this.lpos.z + Math.sin(a) * 110 }, o = this.out(p); o.gain.value = 1.4; const s = this.play('siren', o, { lp: 1800, gain: 0.8, rate: 0.98 + Math.random() * 0.06 }); if (s) { this.wetSend(s, o, p, 1); s.stop(this.ctx.currentTime + 6 + Math.random() * 3); } } }
    if (E.chat <= 0) { E.chat = (squad ? 14 : 28) + Math.random() * 25; if (inMission || squad) this.radio('chat', 0.32); }
  }
  // v2.1 breaching sounds (synthesised): door creak / kick / splinter, charge beeps, flashbang bang and the ringing that follows it
  door(kind = 'open', pos = null) {
    if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out(pos);
    if (kind === 'open') { o.gain.value = 0.35; this.tone(o, t, 150 + Math.random() * 30, 230, 0.4, 0.08, 'sawtooth'); this.noiseBurst(o, t, { type: 'lowpass', freq: 500, gain: 0.25, decay: 0.12 }); }
    else if (kind === 'kick') { o.gain.value = 0.9; this.tone(o, t, 130, 40, 0.22, 0.9); this.noiseBurst(o, t, { type: 'lowpass', freq: 700, gain: 0.9, decay: 0.14 }); this.noiseBurst(o, t + 0.03, { type: 'bandpass', freq: 1800, q: 0.8, gain: 0.5, decay: 0.09 }); }
    else { o.gain.value = 0.9; this.tone(o, t, 90, 35, 0.3, 0.9); this.noiseBurst(o, t, { type: 'bandpass', freq: 1400, q: 0.6, gain: 0.8, decay: 0.28 }); for (let i = 0; i < 4; i++) this.noiseBurst(o, t + 0.04 + i * 0.05 + Math.random() * 0.03, { type: 'highpass', freq: 2500 + Math.random() * 2000, gain: 0.35, decay: 0.05 }); }
  }
  beep(pos = null, hi = false) { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out(pos); o.gain.value = 0.55; this.tone(o, t, hi ? 2600 : 1900, hi ? 2600 : 1900, 0.07, 0.35, 'square'); }
  flashbang(pos = null) {
    if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out(pos); o.gain.value = 1;
    this.noiseBurst(o, t, { type: 'highpass', freq: 900, gain: 1.2, decay: 0.22 }); this.noiseBurst(o, t, { type: 'lowpass', freq: 500, gain: 1.0, decay: 0.3 }); this.tone(o, t, 180, 50, 0.3, 0.8);
    if (this.play && this.has('explosion')) this.play('explosion', this.fxBus, { gain: 0.35, rate: 1.6, lp: 6000 });
  }
  // ringing in the ears + muffled world, strength 0..1, secs long
  ring(strength = 1, secs = 4) {
    if (!this.ctx || strength <= 0.02) return; const ctx = this.ctx, t = ctx.currentTime, o = ctx.createGain(); o.connect(this.uiBus);
    const mk = (f, g) => { const os = ctx.createOscillator(); os.type = 'sine'; os.frequency.value = f; const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(g * strength, t + 0.05); gg.gain.setValueAtTime(g * strength, t + secs * 0.45); gg.gain.exponentialRampToValueAtTime(0.0008, t + secs); os.connect(gg); gg.connect(o); os.start(t); os.stop(t + secs + 0.1); };
    mk(3700, 0.07); mk(5100, 0.03);
    const d = this.duck.frequency; d.cancelScheduledValues(t); d.setValueAtTime(Math.max(320, 22000 * (1 - strength * 0.98)), t); d.setValueAtTime(Math.max(320, 22000 * (1 - strength * 0.98)), t + secs * 0.35); d.exponentialRampToValueAtTime(22000, t + secs);
  }
  shellTink(pos) { if (!this.ctx) return; const o = this.out(pos); o.gain.value = 0.25; this.tone(o, this.ctx.currentTime, 5200 + Math.random() * 1500, 4800, 0.08, 0.08, 'triangle'); }
  hurt() { if (!this.ctx) return; const t = this.ctx.currentTime; const o = this.out(); this.tone(o, t, 90, 45, 0.25, 0.8); this.noiseBurst(o, t, { type: 'lowpass', freq: 600, gain: 0.5, decay: 0.15 }); }
  whiz(pos) { if (!this.ctx) return; const o = this.out(pos); this.noiseBurst(o, this.ctx.currentTime, { type: 'bandpass', freq: 3500, q: 8, gain: 0.35, attack: 0.03, decay: 0.08 }); }
  ambient() {
    const ctx = this.ctx; const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 350;
    const g = ctx.createGain(); g.gain.value = 0.05; const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08; const lg = ctx.createGain(); lg.gain.value = 0.03;
    lfo.connect(lg); lg.connect(g.gain); s.connect(f); f.connect(g); g.connect(this.ambBus); s.start(); lfo.start();
  }
  // ---- v2.2 weather bed: rain (hiss + low patter), wind / sand (gusting band-pass noise) and thunder; levels follow the weather system ----
  weatherMix(rain, wind, covered = 0, sand = 0) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime;
    if (!this.wx) {
      const mk = (type, freq, q, bus) => { const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(bus); s.start(0, Math.random() * 1.5); return { s, f, g }; };
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000; lp.connect(this.ambBus);
      const hiss = mk('highpass', 2200, 0.5, lp), body = mk('bandpass', 700, 0.6, lp), wind = mk('bandpass', 420, 0.9, lp), sandH = mk('highpass', 3200, 0.4, lp);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.17; const lg = ctx.createGain(); lg.gain.value = 140; lfo.connect(lg); lg.connect(wind.f.frequency); lfo.start();
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.31; const lg2 = ctx.createGain(); lg2.gain.value = 0.12; lfo2.connect(lg2); lg2.connect(wind.g.gain); lfo2.start();
      this.wx = { lp, hiss, body, wind, sandH, lfo, lfo2 };
    }
    const w = this.wx, tc = 0.35, mute = 1 - covered * 0.55, amb = this.cfg.ambVol == null ? 1 : Math.min(1.5, this.cfg.ambVol / 0.4);
    w.hiss.g.gain.setTargetAtTime(rain * 0.28 * mute * amb, t, tc); w.body.g.gain.setTargetAtTime(rain * 0.5 * (1 - covered * 0.2) * amb, t, tc);
    w.wind.g.gain.setTargetAtTime((wind * 1.1 + rain * 0.12) * amb * (1 - covered * 0.5), t, tc); w.sandH.g.gain.setTargetAtTime(sand * 0.34 * mute * amb, t, tc);
    w.lp.frequency.setTargetAtTime(covered > 0.5 ? 1600 : 20000, t, 0.25);
  }
  thunder(delay = 0.5, gain = 1, covered = 0) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime + delay, o = this.out(); o.gain.value = 0.9 * gain * (1 - covered * 0.35);
    this.noiseBurst(o, t, { type: 'highpass', freq: 1800, q: 0.6, gain: 0.35, attack: 0.004, decay: 0.2 });
    this.noiseBurst(o, t + 0.03, { type: 'lowpass', freq: 380, q: 0.8, gain: 1.1, attack: 0.05, decay: 2.8 });
    this.noiseBurst(o, t + 0.5, { type: 'lowpass', freq: 160, q: 1, gain: 0.9, attack: 0.3, decay: 3.6 }); this.tone(o, t + 0.1, 62, 34, 2.4, 0.7);
  }
  // ---- v2.2 helicopter: blade-chop (sawtooth-modulated rotor noise), turbine whine and a low thrum, positioned in 3D (or in the cabin) ----
  heliLoop(enemy = false) {
    if (!this.ctx) return null; const ctx = this.ctx, t = ctx.currentTime;
    const pan = ctx.createPanner(); pan.panningModel = this.panModel; pan.distanceModel = 'inverse'; pan.refDistance = 14; pan.rolloffFactor = 1.1; pan.maxDistance = 400;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3000; const out = ctx.createGain(); out.gain.value = 0; out.connect(lp); lp.connect(pan); pan.connect(this.fxBus); pan.connect(this.verb);
    const mkN = (type, f, q) => { const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(out); s.start(0, Math.random() * 1.5); return { s, fl, g }; };
    const chop = mkN('lowpass', 520, 0.8), air = mkN('bandpass', 1500, 0.7);
    const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 21; const lg = ctx.createGain(); lg.gain.value = 0.55; lfo.connect(lg); lg.connect(chop.g.gain); lfo.start();
    const lfo2 = ctx.createOscillator(); lfo2.type = 'square'; lfo2.frequency.value = 42; const lg2 = ctx.createGain(); lg2.gain.value = 0.12; lfo2.connect(lg2); lg2.connect(air.g.gain); lfo2.start();
    const th = ctx.createOscillator(); th.type = 'sine'; th.frequency.value = 52; const thg = ctx.createGain(); thg.gain.value = 0; th.connect(thg); thg.connect(out); th.start();
    const wh = ctx.createOscillator(); wh.type = 'sawtooth'; wh.frequency.value = enemy ? 1500 : 1900; const whf = ctx.createBiquadFilter(); whf.type = 'bandpass'; whf.frequency.value = enemy ? 1500 : 1900; whf.Q.value = 9; const whg = ctx.createGain(); whg.gain.value = 0; wh.connect(whf); whf.connect(whg); whg.connect(out); wh.start();
    const set = (pos, rpm = 1, vol = 1, cabin = 0) => { const n = ctx.currentTime; if (pos) { pan.positionX.setTargetAtTime(pos.x, n, 0.05); pan.positionY.setTargetAtTime(pos.y, n, 0.05); pan.positionZ.setTargetAtTime(pos.z, n, 0.05); }
      lfo.frequency.setTargetAtTime(6 + rpm * 15.5, n, 0.15); lfo2.frequency.setTargetAtTime(12 + rpm * 31, n, 0.15); th.frequency.setTargetAtTime(30 + rpm * 24, n, 0.2); wh.frequency.setTargetAtTime(700 + rpm * (enemy ? 800 : 1200), n, 0.2); whf.frequency.setTargetAtTime(700 + rpm * (enemy ? 800 : 1200), n, 0.2);
      chop.g.gain.setTargetAtTime(0.5 * rpm, n, 0.1); air.g.gain.setTargetAtTime(0.14 * rpm, n, 0.1); thg.gain.setTargetAtTime(0.35 * rpm, n, 0.2); whg.gain.setTargetAtTime(0.03 * rpm, n, 0.2);
      out.gain.setTargetAtTime(vol * (cabin ? 0.75 : 1.2), n, 0.12); lp.frequency.setTargetAtTime(cabin ? 1500 : 4200, n, 0.2); };
    out.gain.setTargetAtTime(0.0001, t, 0.1);
    return { set, stop: () => { const n = ctx.currentTime; out.gain.setTargetAtTime(0, n, 0.12); setTimeout(() => { for (const o of [lfo, lfo2, th, wh, chop.s, air.s]) { try { o.stop(); } catch (e) { } } try { pan.disconnect(); } catch (e) { } }, 700); } };
  }
  heliGun(pos = null) { if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out(pos); o.gain.value = 0.7; this.noiseBurst(o, t, { type: 'bandpass', freq: 1900, q: 0.8, gain: 0.8, decay: 0.05 }); this.noiseBurst(o, t, { type: 'lowpass', freq: 500, q: 0.8, gain: 1.0, decay: 0.1 }); }
  listener(cam) {
    if (!this.ctx) return; const L = this.ctx.listener; const p = cam.position; this.lpos = this.lpos || { x: 0, y: 0, z: 0 }; this.lpos.x = p.x; this.lpos.y = p.y; this.lpos.z = p.z; const f = cam.getWorldDirection(this._f || (this._f = cam.position.clone()));
    if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
}
Sfx.PROFILES = {
  rifle:   { hiF: 2500, hi: 0.9, hiD: 0.045, midF: 1100, mid: 1.1, midD: 0.12, loF: 380, lo: 1.4, loD: 0.32, th0: 140, th1: 38, thD: 0.16, th: 0.9, mechF: 5200, mech: 0.25 },
  ak:      { hiF: 2000, hi: 0.8, hiD: 0.05, midF: 800, mid: 1.3, midD: 0.15, loF: 300, lo: 1.6, loD: 0.38, th0: 120, th1: 32, thD: 0.2, th: 1.1, mechF: 4200, mech: 0.3 },
  smg:     { hiF: 3200, hi: 0.8, hiD: 0.03, midF: 1600, mid: 0.9, midD: 0.07, loF: 520, lo: 0.8, loD: 0.16, th0: 190, th1: 70, thD: 0.08, th: 0.5, mechF: 6000, mech: 0.35 },
  shotgun: { hiF: 1600, hi: 1.0, hiD: 0.06, midF: 600, mid: 1.4, midD: 0.2, loF: 220, lo: 2.0, loD: 0.55, th0: 95, th1: 28, thD: 0.3, th: 1.4, mechF: 3000, mech: 0.2, tail: 0.5 },
  sniper:  { hiF: 3000, hi: 1.3, hiD: 0.06, midF: 900, mid: 1.3, midD: 0.18, loF: 260, lo: 1.9, loD: 0.6, th0: 110, th1: 25, thD: 0.35, th: 1.3, mechF: 4500, mech: 0.2, tail: 0.7 },
  pistol:  { hiF: 2800, hi: 0.8, hiD: 0.035, midF: 1400, mid: 0.9, midD: 0.08, loF: 450, lo: 0.9, loD: 0.18, th0: 170, th1: 55, thD: 0.1, th: 0.6, mechF: 5600, mech: 0.3 },
};
