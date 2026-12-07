// v2.1 in-code radio: three procedural stations on the MUSIC bus (no audio files, nothing to license).
// A tiny look-ahead step sequencer (16 steps per bar) drives synth voices; each station is a bpm, a chord loop and a groove.
export const STATIONS = [
  { id: 'siege', name: 'SIEGE FM', tag: 'Dark synthwave', hz: '98.6', bpm: 100, col: '#5ea8f0' },
  { id: 'dune', name: 'DUNE 88.1', tag: 'Desert strings & hand drums', hz: '88.1', bpm: 92, col: '#e0a04a' },
  { id: 'block', name: 'BLOCK NINE', tag: 'Lo-fi beats', hz: '104.3', bpm: 78, col: '#8fd36a' },
];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

export class Radio {
  constructor(sfx) { this.sfx = sfx; this.cur = -1; this.vol = 0.7; this.level = 1; this.timer = null; this.step = 0; this.meters = new Float32Array(16); }
  get on() { return this.cur >= 0; }
  get station() { return STATIONS[this.cur] || null; }
  setVolume(v) { this.vol = v; if (this.out) this.out.gain.setTargetAtTime(this.vol * this.level, this.sfx.ctx.currentTime, 0.05); }
  setLevel(l) { this.level = l; if (this.out) this.out.gain.setTargetAtTime(this.vol * this.level, this.sfx.ctx.currentTime, 0.2); }
  play(i) {
    this.stop(); if (i < 0 || i >= STATIONS.length) { this.cur = -1; return; }
    const s = this.sfx; s.init(); if (!s.ctx) return; const ctx = s.ctx;
    this.cur = i; this.st = STATIONS[i]; this.step = 0; this.next = ctx.currentTime + 0.12; this.R = rnd(1000 + i * 77);
    this.out = ctx.createGain(); this.out.gain.value = 0; this.out.connect(s.musicBus); this.out.gain.setTargetAtTime(this.vol * this.level, ctx.currentTime, 0.25);
    // radio colour: a little band-limiting + a shared slap delay
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = i === 2 ? 3800 : 9000; this.lp.connect(this.out);
    this.dly = ctx.createDelay(1); this.dly.delayTime.value = 60 / this.st.bpm * 0.75; const fb = ctx.createGain(); fb.gain.value = 0.32, this.dg = ctx.createGain(); this.dg.gain.value = 0.22; this.dly.connect(fb); fb.connect(this.dly); this.dly.connect(this.dg); this.dg.connect(this.lp);
    this.bus = ctx.createGain(); this.bus.gain.value = 1; this.bus.connect(this.lp); this.bus.connect(this.dly);
    this.timer = setInterval(() => this.tick(), 30);
  }
  stop() {
    clearInterval(this.timer); this.timer = null; const o = this.out; this.cur = -1;
    if (o && this.sfx.ctx) { o.gain.setTargetAtTime(0, this.sfx.ctx.currentTime, 0.08); setTimeout(() => { try { o.disconnect(); } catch (e) {} }, 600); } this.out = null;
  }
  tick() {
    const ctx = this.sfx.ctx; if (!ctx || !this.out) return; if (ctx.state === 'suspended') return;
    const dur = 60 / this.st.bpm / 4;
    while (this.next < ctx.currentTime + 0.3) { this['s_' + this.st.id](this.step, this.next, dur); this.next += dur * (this.st.id === 'block' && this.step % 2 === 0 ? 1.18 : this.st.id === 'block' ? 0.82 : 1); this.step++; }
  }
  // ---- voices ----
  note(m, t, d, type, g, cut = 4000, a = 0.005, det = 0) {
    const ctx = this.sfx.ctx, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), v = ctx.createGain(); o.type = type; o.frequency.value = mtof(m); o.detune.value = det;
    f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, cut * 0.25), t + d);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(f); f.connect(v); v.connect(this.bus); o.start(t); o.stop(t + d + 0.05);
  }
  hit(t, d, type, freq, q, g, hp = false) {
    const ctx = this.sfx.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v = ctx.createGain(); s.buffer = this.sfx.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(f); f.connect(v); v.connect(this.bus); s.start(t, Math.random() * 1.5, d + 0.05);
  }
  kick(t, g = 0.9) { const ctx = this.sfx.ctx, o = ctx.createOscillator(), v = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.28); o.connect(v); v.connect(this.out); o.start(t); o.stop(t + 0.3); }
  snare(t, g = 0.5) { this.hit(t, 0.17, 'bandpass', 1900, 0.8, g); const ctx = this.sfx.ctx, o = ctx.createOscillator(), v = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.1); v.gain.setValueAtTime(g * 0.5, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); o.connect(v); v.connect(this.out); o.start(t); o.stop(t + 0.14); }
  // ---- stations ----
  // SIEGE FM: A minor loop (Am F C G), pulsing bass, four-on-the-floor, 16th arp
  s_siege(n, t, d) {
    const bar = (n >> 4) & 3, st = n & 15, roots = [33, 29, 36, 31], tri = [[0, 3, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12], [0, 4, 7, 11]], r = roots[bar];
    if (st % 4 === 0) this.kick(t); if (st === 4 || st === 12) this.snare(t, 0.38); if (st % 2 === 0) this.hit(t, st % 4 === 2 ? 0.07 : 0.03, 'highpass', 7500, 0.5, st % 4 === 2 ? 0.16 : 0.09);
    if (st % 2 === 0 || st === 15) this.note(r + 12 * (st % 8 === 6 ? 1 : 0), t, d * 1.8, 'sawtooth', 0.26, 700 + (n % 64) * 22, 0.004);
    const m = 57 + roots[bar] - 33 + tri[bar][(st * 3 + (st >> 2)) % 4] + (st % 8 > 4 ? 12 : 0);
    this.note(m + 12, t, d * 1.5, 'square', 0.07, 2600, 0.003);
    if (st === 0) for (const k of [0, 7, 12]) { this.note(r + 24 + k, t, d * 16, 'sawtooth', 0.045, 900, 0.25, -6); this.note(r + 24 + k, t, d * 16, 'sawtooth', 0.045, 900, 0.25, 7); }
  }
  // DUNE 88.1: D hijaz, oud-like plucks over a darbuka pattern and a drone
  s_dune(n, t, d) {
    const st = n & 15, bar = (n >> 4) & 3, sc = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16], root = 50;
    const dum = [0, 6, 8, 11], tek = [2, 4, 10, 12, 14, 15]; if (dum.includes(st)) this.kick(t, 0.55); if (tek.includes(st)) this.hit(t, 0.06, 'bandpass', 3100, 2, 0.28);
    if (st === 0) { this.note(root - 24, t, d * 16, 'sawtooth', 0.09, 420, 0.4); this.note(root - 12, t, d * 16, 'triangle', 0.07, 520, 0.4); }
    // melody: 2-bar phrases picked from the scale, repeated with a variation in the 4th bar
    const R = rnd(31 * (bar % 2 === 1 ? 1 : (n >> 5) + 4) + st * 13); const hit = [0, 3, 4, 6, 8, 10, 11, 12, 14].includes(st);
    if (hit) { const idx = Math.floor(R() * sc.length); this.note(root + 12 + sc[idx] + (st > 7 ? 0 : 0), t, d * (st % 4 === 0 ? 3 : 1.6), 'sawtooth', 0.11, 3200, 0.002); if (R() < 0.35) this.note(root + 12 + sc[idx], t + d * 0.5, d, 'sawtooth', 0.05, 2400, 0.002); }
  }
  // BLOCK NINE: swung Rhodes chords, boom-bap, vinyl hiss
  s_block(n, t, d) {
    const st = n & 15, bar = (n >> 4) & 3, ch = [[50, 53, 57, 60, 64], [43, 47, 53, 55, 59], [48, 52, 55, 59, 62], [45, 48, 52, 55, 59]][bar];
    if (st === 0 || st === 10) this.kick(t, 0.8); if (st === 7) this.kick(t, 0.5); if (st === 4 || st === 12) this.snare(t, 0.3); if (st % 2 === 0) this.hit(t, 0.04, 'highpass', 6500, 0.5, 0.06);
    if (st === 0 || st === 6 || st === 11) { ch.forEach((m, i) => this.note(m + 12, t + i * 0.012, d * (st === 0 ? 7 : 4), 'triangle', 0.075, 2200, 0.004, (i - 2) * 4)); }
    if (st === 0) this.note(ch[0] - 24, t, d * 6, 'sine', 0.35, 400, 0.01);
    if (st === 8 || st === 14) this.note(ch[0] - 12, t, d * 3, 'sine', 0.3, 400, 0.01);
    if (st % 4 === 0) this.hit(t, 0.25, 'highpass', 2500, 0.3, 0.025);
    const R = rnd(n * 7 + 3); if ((st === 3 || st === 9 || st === 13) && R() < 0.6) this.note(ch[Math.floor(R() * 5)] + 24, t, d * 3, 'sine', 0.09, 3000, 0.005);
  }
}
