// v2.2 night: dark sky with moon and stars, streetlights (glow cards + a few real lights), lit windows (one instanced card mesh),
// weapon flashlight and night-vision goggles (green post pass with noise + vignette). Everything is built only while it is night
// (the Night City map, or the phone's time of day), so day maps pay nothing.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const nightK = (hour) => { const el = Math.sin((hour - 6) / 12 * Math.PI); return 1 - sm(-0.25, 0.04, el); };
const LIGHTS = { low: 2, med: 3, high: 4, ultra: 5 }, WINDOWS = { low: 0.22, med: 0.3, high: 0.38, ultra: 0.42 };
export const NvgShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, gain: { value: 5 }, aspect: { value: 1.7 }, amt: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, gain, aspect, amt; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(.299, .587, .114));
  vec2 px = floor(vUv * vec2(aspect * 540., 540.));
  float n = h(px + fract(time * 7.13) * 91.7) - .5;
  l = pow(clamp(l * gain, 0., 1.5), .68) + n * .16 + .035 * sin(vUv.y * 900. + time * 30.);
  vec2 d = (vUv - .5) * vec2(aspect, 1.); float r = length(d);
  float v = smoothstep(.62, .40, r) * (1. - .35 * smoothstep(.2, .6, r));
  float bloom = smoothstep(.75, 1.2, l) * .35;
  vec3 g = vec3(.10, 1., .22) * l * v + vec3(.25, .6, .3) * bloom * v;
  gl_FragColor = vec4(mix(c, g, amt), 1.);
}`,
};
function radialTex(stops, size = 64) { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); for (const [t, col] of stops) g.addColorStop(t, col); x.fillStyle = g; x.fillRect(0, 0, size, size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
export class Night {
  constructor(g) {
    this.g = g; this.on = false; this.k = 0; this.nvg = false; this.light = false; this.parts = []; this.lampPts = []; this.nvgPass = null; this.hdr = null; this.skyTex = null; this.skyKey = ''; this.t = 0; this.accL = 0;
    const css = document.createElement('style'); css.textContent = `
#nightHud{position:fixed;left:14px;bottom:118px;z-index:20;font:700 11px/1.5 var(--font,sans-serif);letter-spacing:.1em;color:#9aa4ad;text-shadow:0 1px 4px #000;pointer-events:none;display:none}
#nightHud kbd{background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.3);padding:0 5px;border-radius:2px;margin-right:4px;font:inherit}#nightHud .on{color:#7dff8f}
body.night:not(.mobile):not(.photomode) #nightHud{display:block}
.nightbtn{display:none}body.night.mobile .nightbtn,body.editing .nightbtn{display:flex}
body.nvg::after{content:'';position:fixed;inset:0;pointer-events:none;z-index:3;background:radial-gradient(circle at 50% 50%,transparent 55%,rgba(0,0,0,.0) 100%)}
#tLight.on,#tNvg.on{color:#7dff8f;border-color:#7dff8f}
body.photomode #nightHud,body.photomode .nightbtn{display:none!important}`;
    document.head.appendChild(css);
    const h = this.elHud = document.createElement('div'); h.id = 'nightHud'; document.body.appendChild(h); this.hud();
  }
  tier() { return this.g.tier || 'low'; }
  hud() { const h = this.elHud; h.innerHTML = `<div class="${this.light ? 'on' : ''}"><kbd>I</kbd>LIGHT</div><div class="${this.nvg ? 'on' : ''}"><kbd>O</kbd>NIGHT VISION</div>`; for (const id of ['tLight', 'tNvg']) { const b = document.getElementById(id); if (b) b.classList.toggle('on', id === 'tLight' ? this.light : this.nvg); } }
  // ---------------------------------------------------------------- post
  attach(composer, before) { // called from Game.setupPost: NVG pass sits after the output pass (display-referred)
    this.nvgPass = new ShaderPass(NvgShader); this.nvgPass.enabled = this.nvg; composer.addPass(this.nvgPass); this.updateNvg(); return this.nvgPass;
  }
  updateNvg() { if (!this.nvgPass) return; const p = this.nvgPass; p.enabled = this.nvg; p.uniforms.aspect.value = innerWidth / Math.max(1, innerHeight); p.uniforms.gain.value = this.k > 0.5 ? 6.5 : 1.8; }
  toggleNvg(v) {
    const g = this.g; this.nvg = v == null ? !this.nvg : !!v; document.body.classList.toggle('nvg', this.nvg); if (this.nvg && this.light) { /* the torch washes out the goggles */ this.setLight(false, true); }
    this.updateNvg(); this.hud(); g.sfx.ui && g.sfx.ui(this.nvg ? 'select' : 'press'); g.hud.toast && g.hud.toast(this.nvg ? 'NIGHT VISION ON' : 'NIGHT VISION OFF');
  }
  // ---------------------------------------------------------------- flashlight
  setLight(v, quiet) {
    const g = this.g; this.light = !!v; if (this.light && this.nvg) this.toggleNvg(false);
    if (!this.torch) { const s = this.torch = new THREE.SpotLight(0xfff1dc, 0, 55, 0.34, 0.55, 1.5); s.castShadow = false; this.torchT = new THREE.Object3D(); g.scene.add(this.torchT); s.target = this.torchT; }
    if (!this.torch.parent) g.scene.add(this.torch);
    this.torch.intensity = this.light ? 180 : 0; // v2.2.1: stays in the scene at 0 (adding / removing a light recompiles every material: a multi-second freeze on iPhone)
    this.hud(); if (!quiet) { g.sfx.ui && g.sfx.ui('press'); }
  }
  toggleLight() { if (this.g.player && this.g.player.dead) return; this.setLight(!this.light); }
  reset() { if (this.nvg) this.toggleNvg(false); if (this.light) this.setLight(false, true); }
  // ---------------------------------------------------------------- build / destroy
  onMap() { this.destroy(); this.skyKey = ''; this.lampPts = (this.g.world.lampSites || []).map(([x, z]) => [x, z]); this.ensureLights(); }
  // v2.2.1: the streetlight pool + torch live in the scene all the time at intensity 0, so switching to night from the phone does not
  // change the light count (which recompiled ~40 shaders: the world froze for seconds on iPhone and still looked like day)
  ensureLights() {
    const g = this.g, n = LIGHTS[this.tier()] || 2; if (!g.scene) return;
    if (!this.pool0 || this.pool0.length !== n) { if (this.pool0) for (const l of this.pool0) g.scene.remove(l); this.pool0 = []; for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffc27a, 0, 20, 1.8); l.castShadow = false; l.position.set(0, -50, 0); g.scene.add(l); this.pool0.push(l); } }
    else for (const l of this.pool0) if (!l.parent) g.scene.add(l);
    if (!this.torch) this.setLight(this.light, true); else if (!this.torch.parent) g.scene.add(this.torch);
  }
  destroy() {
    const g = this.g; for (const o of this.parts) { g.scene.remove(o); if (o.dispose) o.dispose(); if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }
    this.parts = []; this.lamps = null; this.win = null; this.pool = null; this.glow = null;
    if (this.pl) { for (const l of this.pl) l.intensity = 0; this.pl = null; }
    if (this.hdr && g.scene.background === this.skyTex) g.scene.background = this.hdr;
    this.on = false; document.body.classList.remove('night');
  }
  skyTexture() {
    const g = this.g, low = this.tier() === 'low', W = low ? 1024 : 2048, H = W / 2, key = [W, g.world.mapId].join();
    if (this.skyTex && this.skyKey === key) return this.skyTex; if (this.skyTex) this.skyTex.dispose();
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#02040a'); gr.addColorStop(0.42, '#070d1c'); gr.addColorStop(0.5, '#1b2640'); gr.addColorStop(0.56, '#0d1322'); gr.addColorStop(1, '#05070c'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
    let s = 90210; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    // faint milky-way band
    x.save(); x.translate(W * 0.3, H * 0.28); x.rotate(-0.5); for (let i = 0; i < 40; i++) { const gx = x.createRadialGradient(R() * W * 0.5 - W * 0.1, R() * 60 - 30, 0, 0, 0, 140); gx.addColorStop(0, 'rgba(120,140,200,.05)'); gx.addColorStop(1, 'rgba(120,140,200,0)'); x.fillStyle = gx; x.fillRect(-W, -200, W * 2, 400); } x.restore();
    const n = low ? 1500 : 3200;
    for (let i = 0; i < n; i++) { const y = R() * 2 - 1, lon = R() * Math.PI * 2, px = lon / (Math.PI * 2) * W, py = (1 - (Math.asin(y) / Math.PI + 0.5)) * H; if (py > H * 0.5 + 6) continue; const b = Math.pow(R(), 2.2), a = 0.25 + 0.75 * b, r = 0.5 + b * (low ? 1.0 : 1.4); const tint = R(); x.fillStyle = tint < 0.15 ? `rgba(255,214,170,${a})` : tint < 0.3 ? `rgba(170,200,255,${a})` : `rgba(255,255,255,${a})`; x.beginPath(); x.ellipse(px, py, r * (1 / Math.max(0.35, Math.cos(Math.asin(y)))) * 0.6 + 0.3, r, 0, 0, 7); x.fill(); }
    // moon where the night light comes from
    const so = g.sunOffset0 || g.sunOffset, len = Math.hypot(so.x, so.z) || 1, az = Math.atan2(so.x, so.z), elev = 0.72, d = new THREE.Vector3(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev));
    const mu = (Math.atan2(d.z, d.x) / (Math.PI * 2) + 0.5) * W, mv = (1 - (Math.asin(d.y) / Math.PI + 0.5)) * H, sx = 1 / Math.cos(elev), mr = W / 360 * 2.4;
    x.save(); x.translate(mu, mv); x.scale(sx, 1);
    let gm = x.createRadialGradient(0, 0, mr * 0.8, 0, 0, mr * 14); gm.addColorStop(0, 'rgba(150,175,255,.30)'); gm.addColorStop(0.3, 'rgba(110,140,230,.10)'); gm.addColorStop(1, 'rgba(80,110,200,0)'); x.fillStyle = gm; x.beginPath(); x.arc(0, 0, mr * 14, 0, 7); x.fill();
    gm = x.createRadialGradient(-mr * 0.25, -mr * 0.2, mr * 0.1, 0, 0, mr); gm.addColorStop(0, '#fffdf2'); gm.addColorStop(1, '#d6dbe8'); x.fillStyle = gm; x.beginPath(); x.arc(0, 0, mr, 0, 7); x.fill();
    x.fillStyle = 'rgba(120,130,150,.35)'; for (const [a, b, r] of [[-.35, -.1, .28], [.25, .2, .22], [-.1, .38, .16], [.4, -.3, .14], [-.45, .25, .1]]) { x.beginPath(); x.arc(a * mr, b * mr, r * mr, 0, 7); x.fill(); }
    x.restore();
    const t = this.skyTex = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; this.skyKey = key; return t;
  }
  build() {
    const g = this.g, w = g.world, tier = this.tier(), tex = radialTex([[0, 'rgba(255,214,150,1)'], [0.25, 'rgba(255,190,110,.55)'], [1, 'rgba(255,170,90,0)']]);
    // sky
    this.hdr = g.hdrBg || this.hdr || g.scene.background; g.scene.background = this.skyTexture(); g.scene.backgroundIntensity = 1.0;
    // lit windows
    if (w.winSites && w.winSites.length && (w.geo === 'city')) {
      const share = WINDOWS[tier] || 0.3, sites = w.winSites.filter((_, i) => ((i * 2654435761) >>> 0) / 4294967296 < share); const geo = new THREE.PlaneGeometry(1, 1), mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true });
      const im = new THREE.InstancedMesh(geo, mat, sites.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1), col = new THREE.Color();
      const pal = [0xffd9a0, 0xffc77a, 0xfff0cf, 0xffb865, 0xcfe4ff, 0xffe2b8]; let hs = 7;
      sites.forEach((s, i) => { const [x, y, z, nx, nz, ww, hh] = s; P.set(x, y, z); q.setFromUnitVectors(up, new THREE.Vector3(nx, 0, nz)); S.set(ww, hh, 1); m.compose(P, q, S); im.setMatrixAt(i, m); hs = (hs * 16807) % 2147483647; col.set(pal[hs % pal.length]).multiplyScalar(0.75 + (hs % 100) / 260); im.setColorAt(i, col); });
      im.instanceColor.needsUpdate = true; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; g.scene.add(im); this.parts.push(im); this.win = im;
    }
    // streetlights: ground pools + head glows (cards) and a handful of real lights that follow the player
    const L = this.lampPts; if (L.length) {
      const pm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, color: new THREE.Color(0.34, 0.22, 0.11) });
      const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pm, L.length), m = new THREE.Matrix4();
      L.forEach(([x, z], i) => { m.compose(new THREE.Vector3(x - Math.sign(x) * (Math.abs(x) > 8 ? 2.2 : 0), 0.07, z - Math.sign(z) * (Math.abs(z) > 8 ? 2.2 : 0)), new THREE.Quaternion(), new THREE.Vector3(10, 1, 10)); pool.setMatrixAt(i, m); });
      pool.frustumCulled = false; pool.renderOrder = 4; g.scene.add(pool); this.parts.push(pool); this.pool = pool;
      const gm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: new THREE.Color(1.5, 1.05, 0.6) });
      const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), gm, L.length); glow.frustumCulled = false; glow.renderOrder = 5; g.scene.add(glow); this.parts.push(glow); this.glow = glow;
      this.ensureLights(); this.pl = this.pool0.slice(); for (const l of this.pl) l.intensity = 26;
      this.lampHead = L.map(([x, z]) => new THREE.Vector3(x - Math.sign(x) * (Math.abs(x) > 8 ? 0.5 : 0), 3.75, z - Math.sign(z) * (Math.abs(z) > 8 ? 0.5 : 0))); this.billboard();
    }
    this.on = true; document.body.classList.add('night'); this.assignLights(true);
  }
  billboard() {
    if (!this.glow) return; const g = this.g, m = new THREE.Matrix4(), cp = g.camera.position, S = new THREE.Vector3(1.6, 1.6, 1), q = new THREE.Quaternion().copy(g.camera.quaternion);
    this.lampHead.forEach((p, i) => { const d = p.distanceTo(cp), s = 0.55 + Math.min(d, 60) * 0.03; S.set(s, s, 1); m.compose(p, q, S); this.glow.setMatrixAt(i, m); }); this.glow.instanceMatrix.needsUpdate = true;
  }
  assignLights(force) {
    if (!this.pl) return; const cp = this.g.player.pos, idx = this.lampHead.map((p, i) => [(p.x - cp.x) ** 2 + (p.z - cp.z) ** 2, i]).sort((a, b) => a[0] - b[0]);
    this.pl.forEach((l, k) => { const p = this.lampHead[idx[k] ? idx[k][1] : 0]; l.position.set(p.x, p.y - 0.4, p.z); l.userData.i = idx[k] ? idx[k][1] : 0; });
  }
  // ---------------------------------------------------------------- per frame
  update(dt) {
    const g = this.g; this.t += dt; const tod = g.tod, k = tod && tod.custom ? nightK(tod.hour) : 0; this.k = k;
    if (this.nvgPass) { this.nvgPass.uniforms.time.value = this.t; }
    const want = k > 0.5; if (want !== this.on) { if (want) this.build(); else { this.destroy(); g.applyEnv(); } this.updateNvg(); this.hud(); }
    if (this.on) {
      this.accL += dt; if (this.accL > 0.35) { this.accL = 0; this.assignLights(); } this.billboard();
    }
    if (this.light && this.torch) { const cam = g.camera, d = cam.getWorldDirection(new THREE.Vector3()), p = cam.position; this.torch.position.copy(p).addScaledVector(d, 0.3).add(new THREE.Vector3(0.15 * Math.cos(g.player.yaw), -0.12, -0.15 * Math.sin(g.player.yaw))); this.torchT.position.copy(p).addScaledVector(d, 12); this.torchT.updateMatrixWorld(); }
  }
  afterEnv() { // tod.apply() just wrote the sky intensity: the star texture needs full strength
    if (this.on && this.g.scene.background === this.skyTex) this.g.scene.backgroundIntensity = 1.0;
    this.updateNvg();
  }
}
