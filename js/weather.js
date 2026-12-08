// v2.2 weather: overcast, rain (streak particles, ripples on the road, wet surfaces, lightning + thunder, rain sound), desert fog and
// sandstorm (very short visibility, drifting sand, wind sound). Only built while a weather other than clear is active, every particle
// count scales with the quality tier, and the fog / light changes ride on top of Game.applyEnv() so the time of day keeps working.
// Choice: settings.weather ('auto' = the mission's own weather, else clear) set from Settings or the phone's Weather app.
import * as THREE from 'three';
import { raycastBoxes } from './physics.js';
export const WX = {
  clear: { name: 'Clear', light: 1, fogMul: 1, fogMin: 0, sight: 1, tint: null },
  overcast: { name: 'Overcast', light: 0.62, fogMul: 1.35, fogMin: 0.008, sight: 1, tint: 0x9aa1a8, sky: ['#6e757d', '#aeb4ba', '#8d949b'] },
  rain: { name: 'Rain', light: 0.38, fogMul: 2, fogMin: 0.016, sight: 0.8, tint: 0x6d7780, sky: ['#3d444c', '#6a737c', '#4d555d'], rain: 1, wet: 1, storm: true },
  fog: { name: 'Fog', light: 0.7, fogMul: 1.2, fogMin: 0.034, sight: 0.55, tint: 0xc7c9c4, sky: ['#b9bcb8', '#d3d5d0', '#c4c7c2'] },
  sand: { name: 'Sandstorm', light: 0.5, fogMul: 1.2, fogMin: 0.046, sight: 0.42, tint: 0xb7864f, sky: ['#9a6f42', '#c59a62', '#a97c4c'], sand: 1 },
};
export const WEATHER_IDS = Object.keys(WX);
const RAIN = { low: 1400, med: 2800, high: 4500, ultra: 7000 }, RIPPLES = { low: 36, med: 80, high: 140, ultra: 240 }, SAND = { low: 450, med: 1000, high: 1900, ultra: 3200 };
const UP = new THREE.Vector3(0, 1, 0);
const BOX = new THREE.Vector3(34, 22, 34);
const rainMat = () => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: BOX }, uWind: { value: new THREE.Vector2(2.2, 0.8) }, uAlpha: { value: 0 }, uCol: { value: new THREE.Color(0.72, 0.78, 0.88) } },
  vertexShader: `uniform float uTime, uAlpha; uniform vec3 uCam, uBox; uniform vec2 uWind; attribute vec4 aP; attribute float aEnd; varying float vA;
void main(){
  vec3 p = aP.xyz; float spd = 0.85 + aP.w * 0.35;
  vec3 w; w.xz = mod(p.xz * uBox.xz - uCam.xz - uWind * uTime * 0.5, uBox.xz) - uBox.xz * .5 + uCam.xz;
  w.y = uCam.y + (fract(p.y - uTime * 23. * spd / uBox.y) - .55) * uBox.y;
  vec3 d = normalize(vec3(uWind.x, -23. * spd, uWind.y)); w -= d * aEnd * (.8 + aP.w * .5);
  vec4 mv = viewMatrix * vec4(w, 1.); float dist = length(mv.xyz);
  vA = uAlpha * (1. - aEnd * .75) * smoothstep(uBox.x * .52, uBox.x * .22, dist) * smoothstep(.4, 1.6, dist) * (.45 + aP.w * .55);
  gl_Position = projectionMatrix * mv; }`,
  fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol, vA); }',
  transparent: true, depthWrite: false, fog: false,
});
const sandMat = () => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(46, 14, 46) }, uWind: { value: new THREE.Vector2(15, 5) }, uAlpha: { value: 0 }, uScale: { value: 400 }, uCol: { value: new THREE.Color(0.72, 0.5, 0.28) } },
  vertexShader: `uniform float uTime, uAlpha, uScale; uniform vec3 uCam, uBox; uniform vec2 uWind; attribute vec4 aP; varying float vA;
void main(){
  vec3 p = aP.xyz; vec3 w; w.xz = mod(p.xz * uBox.xz - uCam.xz - uWind * uTime * (.8 + aP.w * .5), uBox.xz) - uBox.xz * .5 + uCam.xz;
  w.y = uCam.y - 2.2 + p.y * uBox.y + sin(uTime * 1.3 + p.x * 40.) * .4;
  vec4 mv = viewMatrix * vec4(w, 1.); float dist = length(mv.xyz); gl_PointSize = clamp((4. + aP.w * 7.) * uScale / max(dist, 1.), 1., 90.);
  vA = uAlpha * smoothstep(uBox.x * .5, uBox.x * .2, dist) * smoothstep(.5, 2.5, dist) * (.18 + aP.w * .2); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .1, r); gl_FragColor = vec4(uCol, vA * a); }',
  transparent: true, depthWrite: false, fog: false,
});
const rippleMat = () => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: 26 }, uAlpha: { value: 0 } },
  vertexShader: `uniform float uTime, uBox; uniform vec3 uCam; attribute vec3 aO; varying vec2 vUv; varying float vA;
void main(){
  vec2 c = mod(aO.xy * uBox - uCam.xz, vec2(uBox)) - uBox * .5 + uCam.xz; float age = fract(uTime * (.7 + aO.z * .5) + aO.z * 7.); float r = .08 + age * .5;
  vec3 w = vec3(c.x + position.x * r * 2., .045, c.y + position.y * r * 2.); vUv = position.xy * 2.; vA = (1. - age) * (1. - age) * smoothstep(uBox * .5, uBox * .15, length(c - uCam.xz));
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
  fragmentShader: 'uniform float uAlpha; varying vec2 vUv; varying float vA; void main(){ float r = length(vUv); float ring = smoothstep(.62, .84, r) * smoothstep(1., .88, r); gl_FragColor = vec4(.78, .85, .95, ring * vA * uAlpha * .6); }',
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, fog: false,
});
function skyCanvas(cols) { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, cols[0]); gr.addColorStop(0.5, cols[1]); gr.addColorStop(0.62, cols[2]); gr.addColorStop(1, cols[2]); x.fillStyle = gr; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 90; i++) { const px = (i * 97.3) % 256, py = (i * 31.7) % 60, r = 14 + (i * 7) % 30; const g2 = x.createRadialGradient(px, py, 0, px, py, r); g2.addColorStop(0, 'rgba(255,255,255,.05)'); g2.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g2; x.fillRect(px - r, py - r, r * 2, r * 2); }
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t; }
export class Weather {
  constructor(g) {
    this.g = g; this.id = 'clear'; this.k = 0; this.target = 0; this.mission = null; this.parts = []; this.t = 0; this.sight = 1; this.covered = 0; this.wetOn = false; this.wetSave = null; this.skies = {}; this.flash = 0; this.fl = []; this.nextBolt = 8; this.built = ''; this.accC = 0; this.accE = 0; this.bolt = null; this.boltT = 0; this.baseH = null;
    const css = document.createElement('style'); css.textContent = `#wxVeil{position:fixed;inset:0;pointer-events:none;z-index:2;opacity:0;transition:opacity .8s;background:radial-gradient(ellipse at 50% 55%,rgba(150,105,60,.0) 30%,rgba(140,95,52,.45) 100%)}
body.wx-sand #wxVeil{opacity:1}body.wx-rain #wxVeil{opacity:1;background:radial-gradient(ellipse at 50% 50%,rgba(20,30,45,0) 55%,rgba(10,16,26,.38) 100%)}body.photomode #wxVeil{display:none}`; document.head.appendChild(css);
    const v = document.createElement('div'); v.id = 'wxVeil'; document.body.appendChild(v);
  }
  tier() { return this.g.tier || 'low'; }
  want() { const p = this.g.settings && this.g.settings.weather; const id = !p || p === 'auto' ? (this.mission || 'clear') : p; return WX[id] ? id : 'clear'; }
  mods() { const m = WX[this.id] || WX.clear; return m; }
  // called on map load, mission start/stop and when the setting changes
  refresh(instant) {
    const id = this.want(); const g = this.g; if (g.tod) g.tod.weather = id;
    if (id !== this.id) { if (this.k > 0.02 && !instant) { this.pending = id; this.target = 0; } else { this.switchTo(id); this.target = id === 'clear' ? 0 : 1; if (instant) this.k = this.target; } }
    else this.target = id === 'clear' ? 0 : 1;
    if (instant) { this.k = this.target; g.applyEnv(); }
  }
  setMission(id) { this.mission = id || null; this.refresh(true); }
  setPref(id) { const g = this.g; g.settings.weather = id; try { localStorage.setItem('swat-settings', JSON.stringify(g.settings)); } catch (e) { } this.refresh(); return true; }
  switchTo(id) { this.destroy(); this.id = id; this.pending = null; if (id !== 'clear') this.build(); document.body.classList.toggle('wx-sand', id === 'sand'); document.body.classList.toggle('wx-rain', id === 'rain'); this.updateSfx(true); }
  build() {
    const g = this.g, m = this.mods(), tier = this.tier(), scene = g.scene, sh = (o) => { o.frustumCulled = false; o.renderOrder = 8; scene.add(o); this.parts.push(o); return o; };
    if (m.rain) {
      const n = RAIN[tier] || 1400, pos = new Float32Array(n * 2 * 4), end = new Float32Array(n * 2); let s = 4711; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < n; i++) { const a = R(), b = R(), c = R(), d = R(); for (let j = 0; j < 2; j++) { const o = (i * 2 + j) * 4; pos[o] = a; pos[o + 1] = b; pos[o + 2] = c; pos[o + 3] = d; end[i * 2 + j] = j; } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3)); geo.setAttribute('aP', new THREE.BufferAttribute(pos, 4)); geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
      this.rain = sh(new THREE.LineSegments(geo, rainMat()));
      const rn = RIPPLES[tier] || 36, rg = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1); rg.index = q.index; rg.setAttribute('position', q.attributes.position);
      const off = new Float32Array(rn * 3); for (let i = 0; i < rn; i++) { off[i * 3] = R(); off[i * 3 + 1] = R(); off[i * 3 + 2] = R(); } rg.setAttribute('aO', new THREE.InstancedBufferAttribute(off, 3)); rg.instanceCount = rn;
      const rm = rippleMat(); const rip = new THREE.Mesh(rg, rm); rip.rotation.x = 0; this.ripples = sh(rip);
      // v2.2: the quad is built in XY and laid flat in the shader (position.x -> x, position.y -> z)
      this.bolt = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })); this.bolt.frustumCulled = false; this.bolt.renderOrder = 9; scene.add(this.bolt); this.parts.push(this.bolt);
      this.wet(true);
    }
    if (m.sand) {
      const n = SAND[tier] || 450, pos = new Float32Array(n * 4); let s = 99; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n * 4; i++) pos[i] = R();
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute('aP', new THREE.BufferAttribute(pos, 4)); this.sand = sh(new THREE.Points(geo, sandMat()));
    }
  }
  destroy() {
    const g = this.g; for (const o of this.parts) { g.scene.remove(o); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); } this.parts = []; this.rain = this.ripples = this.sand = this.bolt = null; this.wet(false);
    if (this.hemiBase != null) { this.hemiBase = null; }
    this.flash = 0; this.fl = [];
  }
  // wet look: darker, glossier ground materials (uniform changes only, no recompile)
  wet(on) {
    const w = this.g.world; if (on && !this.wetOn && w && w.mats) { this.wetSave = []; for (const k of Object.keys(w.mats)) { const m = w.mats[k]; if (!m || !m.isMeshStandardMaterial || !/asphalt|concrete|pav|cobble|tile|ground|road|brick|plaster/i.test(k)) continue; this.wetSave.push([m, m.color.clone(), m.roughness, m.envMapIntensity]); m.color.multiplyScalar(/asphalt|road|ground/i.test(k) ? 0.62 : 0.8); m.roughness *= /asphalt|road|ground/i.test(k) ? 0.38 : 0.7; m.envMapIntensity *= /asphalt|road|ground/i.test(k) ? 2.2 : 1.3; } this.wetOn = true; }
    else if (!on && this.wetOn) { for (const [m, c, r, e] of this.wetSave || []) { m.color.copy(c); m.roughness = r; m.envMapIntensity = e; } this.wetSave = null; this.wetOn = false; }
  }
  onMap() { this.wetSave = null; this.wetOn = false; this.refresh(true); if (this.mods().rain) this.wet(true); }
  // ---- applied after Game.applyEnv() has set the map / time-of-day values
  afterEnv() {
    const g = this.g, k = this.k, m = this.mods(); if (k <= 0.003 || this.id === 'clear') { this.restoreSky(); this.sight = 1; g.wxSight = 1; return; }
    const nt = g.night && g.night.on, L = nt ? 1 - 0.3 * k : THREE.MathUtils.lerp(1, m.light, k);
    g.sun.intensity *= L; g.hemi.intensity *= nt ? 1 - 0.1 * k : THREE.MathUtils.lerp(1, 0.5 + m.light * 0.55, k); g.scene.environmentIntensity *= L;
    const f = g.scene.fog; f.density = THREE.MathUtils.lerp(f.density, Math.max(f.density * m.fogMul, m.fogMin * (nt ? 0.8 : 1)), k);
    if (m.tint != null) { const c = new THREE.Color(m.tint); if (nt) c.multiplyScalar(0.1); else c.multiplyScalar(0.45 + 0.55 * Math.min(1, g.scene.backgroundIntensity)); f.color.lerp(c, k * (nt ? 0.6 : 0.9)); }
    this.sight = THREE.MathUtils.lerp(1, m.sight, k); g.wxSight = this.sight;
    if (m.sky && !nt) { const t = this.skyTex = this.skies[this.id] || (this.skies[this.id] = skyCanvas(m.sky)); if (g.scene.background !== t) g.scene.background = t; g.scene.backgroundIntensity = Math.min(1.1, (0.3 + 0.7 * Math.min(1, g.scene.backgroundIntensity / 0.9)) * (0.55 + 0.5 * k)); }
    else if (m.sky && nt) { g.scene.backgroundIntensity = Math.max(g.scene.backgroundIntensity, 0.7) * (1 - 0.35 * k); }
    this.hemiBase = g.hemi.intensity; this.sceneBgBase = g.scene.backgroundIntensity;
    if (g.sun.castShadow !== undefined && this.id !== 'clear') { /* shadows fade with the sun */ }
  }
  restoreSky() { const g = this.g; if (this.skyTex && g.scene.background === this.skyTex) g.scene.background = g.hdrBg || g.scene.background; this.skyTex = null; this.sight = 1; g.wxSight = 1; }
  // ---- per frame
  update(dt, rdt = dt) {
    const g = this.g; this.t += dt; const fade = g.phoneOpen ? rdt / 1.1 : dt / 3.2; // v2.2.1: changes made in the phone fade in real time (it took ~27 s in the phone's slow-mo)
    if (Math.abs(this.k - this.target) > 0.002) {
      this.k += Math.sign(this.target - this.k) * Math.min(Math.abs(this.target - this.k), fade); this.accE += rdt;
      if (this.accE > 0.08 || Math.abs(this.k - this.target) < 0.003) { this.accE = 0; g.applyEnv(); }
      if (this.pending && this.k <= 0.003) { const id = this.pending; this.switchTo(id); this.target = id === 'clear' ? 0 : 1; g.applyEnv(); }
    }
    if (this.id === 'clear' || this.k <= 0.003) { this.updateSfx(); return; }
    const m = this.mods(), cam = g.camera.position, k = this.k;
    this.accC += dt; if (this.accC > 0.2) { this.accC = 0; const c = this.covered; const hit = raycastBoxes(g.world.boxes, cam, UP, 18); this.cov = hit ? 1 : 0; this.covTarget = this.cov; }
    this.covered += ((this.cov || 0) - this.covered) * Math.min(1, dt * 5);
    const open = 1 - this.covered * 0.97;
    if (this.rain) { const u = this.rain.material.uniforms; u.uTime.value = this.t; u.uCam.value.copy(cam); u.uAlpha.value = 0.6 * k * open; this.rain.visible = this.covered < 0.9;
      const r = this.ripples.material.uniforms; r.uTime.value = this.t; r.uCam.value.copy(cam); r.uAlpha.value = k * open; this.ripples.visible = this.covered < 0.9; this.lightning(dt, k); }
    if (this.sand) { const u = this.sand.material.uniforms; u.uTime.value = this.t; u.uCam.value.copy(cam); u.uAlpha.value = k * (0.45 + 0.55 * open); u.uScale.value = innerHeight * 0.55 / Math.tan(THREE.MathUtils.degToRad(g.camera.fov) / 2) * 0.5; }
    this.updateSfx();
  }
  lightning(dt, k) {
    const g = this.g; this.nextBolt -= dt;
    if (this.nextBolt <= 0 && k > 0.8) { this.nextBolt = 7 + Math.random() * 14; this.strike(); }
    if (this.fl.length) { let f = 0; for (const e of this.fl) { e.t -= dt; if (e.t < 0) { const a = -e.t; f = Math.max(f, e.a * Math.exp(-a * 9)); if (a > 0.5) e.dead = true; } } this.fl = this.fl.filter(e => !e.dead); this.flash = f; } else this.flash = 0;
    if (this.flash > 0.01) { g.hemi.intensity = (this.hemiBase || 0) + this.flash * 2.4; g.scene.environmentIntensity = (g.scene.environmentIntensity || 0) + 0; if (this.skyTex) g.scene.backgroundIntensity = this.sceneBgBase + this.flash * 1.4; this.flashOn = true; if (this.bolt) this.bolt.material.opacity = Math.min(1, this.flash * 1.2); }
    else if (this.flashOn) { this.flashOn = false; g.hemi.intensity = this.hemiBase || g.hemi.intensity; if (this.skyTex) g.scene.backgroundIntensity = this.sceneBgBase; if (this.bolt) this.bolt.material.opacity = 0; }
  }
  strike(dist) {
    const g = this.g, cam = g.camera.position, az = Math.random() * Math.PI * 2, d = dist || 90 + Math.random() * 60, cx = cam.x + Math.sin(az) * d, cz = cam.z + Math.cos(az) * d;
    this.fl = [{ t: 0, a: 1 }, { t: 0.13, a: 0.7 }, { t: 0.3 + Math.random() * 0.2, a: 0.55 }];
    if (this.bolt && this.tier() !== 'low') { const pts = []; let x = cx, z = cz, y = 150; while (y > 0) { const ny = Math.max(0, y - 10 - Math.random() * 14), nx = x + (Math.random() - 0.5) * 14, nz = z + (Math.random() - 0.5) * 14; pts.push(x, y, z, nx, ny, nz); if (Math.random() < 0.18 && y < 120) { pts.push(nx, ny, nz, nx + (Math.random() - 0.5) * 40, ny - 30, nz + (Math.random() - 0.5) * 40); } x = nx; y = ny; z = nz; } this.bolt.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); }
    this.lastStrike = { d, t: this.t }; if (g.sfx && g.sfx.thunder) g.sfx.thunder(d / 340 + 0.1, d < 110 ? 1 : 0.75, this.covered);
  }
  updateSfx(force) { const g = this.g, s = g.sfx; if (!s || !s.weatherMix) return; const m = this.mods(), k = this.k; s.weatherMix(m.rain ? k : 0, m.sand ? k : this.id === 'rain' ? 0.12 * k : this.id === 'fog' ? 0.06 * k : this.id === 'overcast' ? 0.12 * k : 0, this.covered, m.sand ? 1 : 0); }
  reset() { /* nothing is kept between missions: the setting decides */ }
}
