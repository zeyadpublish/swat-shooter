// v1.8.1 HIGH / ULTRA look: colour grade pass, sun disc + glare, reflective glass, wet road patches + puddles, and
// procedural decals (cracks, oil stains, dirt, tyre marks, litter). Everything is generated at runtime (no extra files).
// LOW / MED never create any of it (the Visuals object stays idle), so those tiers keep their frame time.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isHiTier } from './assets.js';

const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.generateMipmaps = true; return t; };

// ---- procedural decal sheets
function blobMask(seed, soft = 0.5) { // white blob with a ragged edge on black (puddle / wet patch / oil alpha)
  const r = rng(seed), c = cv(256, 256), x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9; i++) { const px = 128 + (r() - 0.5) * 96, py = 128 + (r() - 0.5) * 96, rad = 38 + r() * 46, g = x.createRadialGradient(px, py, rad * soft * 0.4, px, py, rad); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.75, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, rad, 0, 7); x.fill(); }
  return c;
}
function crackSheet(seed) { // black branching cracks on transparent
  const r = rng(seed), c = cv(512, 512), x = c.getContext('2d'); x.lineCap = 'round'; x.strokeStyle = 'rgba(8,8,8,0.85)';
  const branch = (px, py, a, len, w, depth) => { x.lineWidth = w; x.beginPath(); x.moveTo(px, py); let cx = px, cy = py;
    for (let i = 0; i < len; i++) { a += (r() - 0.5) * 0.7; cx += Math.cos(a) * 7; cy += Math.sin(a) * 7; x.lineTo(cx, cy); if (depth < 3 && r() < 0.07) branch(cx, cy, a + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.7), len - i - 4, Math.max(0.6, w * 0.6), depth + 1); } x.stroke(); };
  for (let k = 0; k < 3; k++) branch(256 + (r() - 0.5) * 160, 256 + (r() - 0.5) * 160, r() * 6.28, 34, 2.6 - k * 0.5, 0); return c;
}
function dirtSheet(seed) { // brown / grey smears
  const r = rng(seed), c = cv(256, 256), x = c.getContext('2d');
  for (let i = 0; i < 22; i++) { const px = r() * 256, py = r() * 256, rad = 14 + r() * 40, g = x.createRadialGradient(px, py, 0, px, py, rad), a = 0.05 + r() * 0.16; g.addColorStop(0, `rgba(${50 + r() * 30 | 0},${40 + r() * 25 | 0},${28 + r() * 18 | 0},${a})`); g.addColorStop(1, 'rgba(40,32,24,0)'); x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2); }
  const m = cv(256, 256), mx = m.getContext('2d'), eg = mx.createRadialGradient(128, 128, 40, 128, 128, 128); eg.addColorStop(0, '#fff'); eg.addColorStop(1, '#000'); mx.fillStyle = eg; mx.fillRect(0, 0, 256, 256);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0); return c;
}
function oilSheet(seed) { // dark oil blot with a rainbow sheen rim
  const r = rng(seed), c = cv(256, 256), x = c.getContext('2d');
  for (let i = 0; i < 6; i++) { const px = 128 + (r() - 0.5) * 70, py = 128 + (r() - 0.5) * 70, rad = 22 + r() * 36;
    let g = x.createRadialGradient(px, py, rad * 0.2, px, py, rad); g.addColorStop(0, 'rgba(6,6,8,0.92)'); g.addColorStop(0.7, 'rgba(14,12,16,0.7)'); g.addColorStop(0.9, 'rgba(70,40,110,0.35)'); g.addColorStop(1, 'rgba(30,110,90,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, rad, 0, 7); x.fill(); }
  return c;
}
function tyreSheet(seed) { // two parallel skid / tread streaks
  const r = rng(seed), c = cv(128, 512), x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0)';
  for (const off of [34, 94]) { for (let y = 0; y < 512; y += 2) { const a = (0.25 + 0.2 * r()) * Math.min(1, Math.min(y, 512 - y) / 90); x.fillStyle = `rgba(12,10,10,${a})`; x.fillRect(off - 9 + Math.sin(y * 0.02 + off) * 2, y, 18, 2); } }
  return c;
}
function litterSheet(seed) { // scraps of paper, cans, wrappers
  const r = rng(seed), c = cv(256, 256), x = c.getContext('2d'); const cols = ['#e8e4d8', '#c9c2b0', '#b83a2e', '#2e5ea8', '#d8b43a', '#8a8d90'];
  for (let i = 0; i < 26; i++) { x.save(); x.translate(r() * 256, r() * 256); x.rotate(r() * 6.28); x.fillStyle = cols[(r() * cols.length) | 0]; x.globalAlpha = 0.85; const w = 5 + r() * 10, h = 3 + r() * 8; x.fillRect(-w / 2, -h / 2, w, h); x.restore(); }
  return c;
}

const GRADE = { // lift / tint of shadows + highlights, saturation, contrast, vignette per map
  city: { s: [0.0, 0.012, 0.03], h: [0.05, 0.03, 0.0], sat: 1.18, con: 1.14, vig: 0.3 },
  desert: { s: [0.02, 0.008, -0.01], h: [0.07, 0.04, 0.0], sat: 1.2, con: 1.12, vig: 0.26 },
  base: { s: [0.0, 0.008, 0.02], h: [0.04, 0.03, 0.01], sat: 1.12, con: 1.12, vig: 0.28 },
};
export const GradeShader = {
  uniforms: { tDiffuse: { value: null }, tS: { value: new THREE.Vector3() }, tH: { value: new THREE.Vector3() }, sat: { value: 1.1 }, con: { value: 1.08 }, vig: { value: 0.25 }, aspect: { value: 1.8 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 tS, tH; uniform float sat, con, vig, aspect; varying vec2 vUv;
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, sat); c = (c - 0.5) * con + 0.5;
      c += tS * (1.0 - smoothstep(0.0, 0.45, l)) + tH * smoothstep(0.55, 1.0, l);
      vec2 d = (vUv - 0.5) * vec2(aspect * 0.55, 1.0); float v = smoothstep(0.95, 0.2, length(d)); c *= mix(1.0 - vig, 1.0, v);
      gl_FragColor = vec4(max(c, 0.0), 1.0); }`,
};

export class Visuals {
  constructor(g) { this.g = g; this.group = new THREE.Group(); this.group.name = 'visuals'; g.scene.add(this.group); this.sheets = {}; this.sunMesh = null; this.glassDone = new Set(); this.mapId = null; }
  get on() { return isHiTier(this.g.tier); }
  get ultra() { return this.g.tier === 'ultra'; }
  grade() { return GRADE[this.g.world.geo || this.g.world.mapId] || GRADE.city; }
  // uniforms for the grade pass (setupPost creates the pass, map changes update it)
  gradePass(pass) { const G = this.grade(), u = pass.uniforms; u.tS.value.set(...G.s); u.tH.value.set(...G.h); u.sat.value = G.sat; u.con.value = G.con; u.vig.value = this.ultra ? G.vig : G.vig * 0.7; u.aspect.value = innerWidth / innerHeight; }
  // called after world.build() / applyEnv() (map load, preset change)
  onMap() {
    const g = this.g, w = g.world; this.clearDecals(); this.group.visible = this.on; if (g.gradePass) this.gradePass(g.gradePass);
    if (!this.on) { if (this.sunMesh) this.sunMesh.visible = false; return; }
    this.glass(); this.sun(); this.decals(w.geo || w.mapId);
  }
  light() { // stronger key light + a bit more contrast against the sky fill on ULTRA (called at the end of Game.applyEnv)
    const g = this.g; if (!g.sun || !this.on) return; const u = this.ultra; g.sun.intensity *= u ? 1.22 : 1.1; g.hemi.intensity *= u ? 0.8 : 0.9;
    if (u && g.scene.fog) g.scene.fog.density *= 0.9; // a little atmosphere: distant blocks fade into the haze
  }
  glass() { // window panes reflect the HDR sky (dark, glossy, metal-like): the facades and cars get a real glass look
    const w = this.g.world;
    const fix = (m) => { if (!m || this.glassDone.has(m.uuid) || !/glass|glazing|window|lens/i.test(m.name || '')) return; this.glassDone.add(m.uuid); if (m.userData.g0) return; m.userData.g0 = 1;
      if (m.color) m.color.multiplyScalar(0.55); m.metalness = 0.92; m.roughness = this.ultra ? 0.06 : 0.12; m.envMapIntensity = this.ultra ? 1.9 : 1.4; m.userData.r0 = m.roughness; m.needsUpdate = true; };
    for (const o of w.group.children) if (o.material) for (const m of [].concat(o.material)) fix(m);
    for (const k of Object.values(w.kits || {})) k.traverse(o => { if (o.material && !o.userData.glass) for (const m of [].concat(o.material)) fix(m); });
  }
  sun() { // visible sun disc + glare, aligned with the shadow light so shadows point away from it
    const g = this.g; if (!this.ultra) { if (this.sunMesh) this.sunMesh.visible = false; return; }
    if (!this.sunMesh) { const c = cv(256, 256), x = c.getContext('2d'), gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.05, 'rgba(255,250,235,1)'); gr.addColorStop(0.12, 'rgba(255,225,170,0.55)'); gr.addColorStop(0.35, 'rgba(255,200,130,0.16)'); gr.addColorStop(1, 'rgba(255,190,120,0)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
      const m = new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
      m.color.setScalar(1.4); m.opacity = 0; this.sunMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); this.sunMesh.renderOrder = -1; this.sunMesh.frustumCulled = false; g.scene.add(this.sunMesh); }
    this.sunMesh.visible = true;
  }
  update() {
    if (this.sunMesh && this.g.night && this.g.night.on) { this.sunMesh.material.opacity = 0; return; } // v2.2: no sun glare under the moon
    if (!this.sunMesh || !this.sunMesh.visible) return; const g = this.g, c = g.camera, d = g.sunOffset.clone().normalize();
    this.sunMesh.position.copy(c.position).addScaledVector(d, 450); this.sunMesh.quaternion.copy(c.quaternion); this.sunMesh.scale.setScalar(150 * (c.fov / 90));
    const f = THREE.MathUtils.smoothstep(c.getWorldDirection(this._v || (this._v = new THREE.Vector3())).dot(d), 0.82, 0.97); // glare only when actually looking toward the sun
    this.sunMesh.material.opacity = f; this.sunMesh.visible = f > 0.01;
  }
  clearDecals() { for (const o of [...this.group.children]) { this.group.remove(o); o.geometry.dispose(); } }
  sheet(k, f, seed, srgb = true) { return this.sheets[k + seed] || (this.sheets[k + seed] = tex(f(seed), srgb)); }
  // one merged mesh per decal kind: quads (position, yaw, size) lying on the ground
  quads(list, mat, y, order, key) {
    if (key) (this.pts || (this.pts = {}))[key] = list.map(q => [q.x, q.z]);
    if (!list.length) return; const geos = list.map(q => { const g = new THREE.PlaneGeometry(q.w, q.d); g.rotateX(-Math.PI / 2); g.rotateY(q.r); g.translate(q.x, y + (q.dy || 0), q.z); return g; });
    const m = new THREE.Mesh(mergeGeometries(geos), mat); m.renderOrder = order; m.receiveShadow = true; m.frustumCulled = false; geos.forEach(g => g.dispose()); this.group.add(m);
  }
  decals(map) {
    const w = this.g.world, ultra = this.ultra, r = rng(map === 'city' ? 11 : map === 'desert' ? 22 : 33), R = 56;
    const boxes = w.boxes.filter(b => b.max.y > 0.25 && b.min.y < 1.5 && (b.max.x - b.min.x) < 80 && (b.max.z - b.min.z) < 80);
    const free = (x, z, rad) => !boxes.some(b => x + rad > b.min.x && x - rad < b.max.x && z + rad > b.min.z && z - rad < b.max.z);
    const road = (x, z) => map !== 'city' || (Math.abs(x) < 5.4 || Math.abs(z) < 5.4); // city: only on the asphalt, not on the raised sidewalks
    const pick = (n, rad, tries = 60) => { const out = []; for (let i = 0; i < n; i++) for (let t = 0; t < tries; t++) { const x = (r() * 2 - 1) * R, z = (r() * 2 - 1) * R; if (road(x, z) && free(x, z, rad)) { out.push({ x, z }); break; } } return out; };
    const mk = (opts) => new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...opts });
    const k = ultra ? 1 : 0.6, wet = map !== 'desert', wk = map === 'base' ? 0.45 : 1; this.pts = {};
    // cracks (every map), dirt, litter
    const crackM = mk({ map: this.sheet('crack', crackSheet, 3), roughness: 0.9, metalness: 0 });
    this.quads(pick(Math.round(34 * k), 1.8).map(p => ({ ...p, w: 2.2 + r() * 2.6, d: 2.2 + r() * 2.6, r: r() * 6.28 })), crackM, 0.012, 2, 'crack');
    const dirtM = mk({ map: this.sheet('dirt', dirtSheet, 5), roughness: 1, metalness: 0 });
    this.quads(pick(Math.round(30 * k), 2.5).map(p => ({ ...p, w: 4 + r() * 5, d: 4 + r() * 5, r: r() * 6.28 })), dirtM, 0.01, 1, 'dirt');
    const litM = mk({ map: this.sheet('lit', litterSheet, 8), roughness: 0.85, metalness: 0.05 });
    this.quads(pick(Math.round(22 * k), 1.5).map(p => ({ ...p, w: 2.4 + r() * 2, d: 2.4 + r() * 2, r: r() * 6.28 })), litM, 0.014, 3, 'lit');
    const tyM = mk({ map: this.sheet('tyre', tyreSheet, 9), roughness: 0.95, metalness: 0 });
    this.quads(pick(Math.round(8 * k), 3).map(p => ({ ...p, w: 1.3, d: 6 + r() * 5, r: r() * 6.28 })), tyM, 0.015, 3, 'tyre');
    // oil stains
    const oilM = mk({ map: this.sheet('oil', oilSheet, 6), roughness: 0.25, metalness: 0.2, envMapIntensity: 0.6 });
    this.quads(pick(Math.round(14 * k), 1.5).map(p => ({ ...p, w: 1.2 + r() * 1.6, d: 1.2 + r() * 1.6, r: r() * 6.28 })), oilM, 0.016, 4, 'oil');
    if (!wet) return;
    // wet road patches (darker, glossier asphalt) and mirror-like puddles that reflect the HDR sky
    const wetM = mk({ color: 0x202226, alphaMap: this.sheet('wetm', (s) => blobMask(s, 0.15), 21, false), opacity: 0.5, roughness: 0.6, metalness: 0, envMapIntensity: 0.2 });
    this.quads(pick(Math.round(22 * k * wk), 3).map(p => ({ ...p, w: 5 + r() * 6, d: 5 + r() * 6, r: r() * 6.28 })), wetM, 0.018, 5, 'wet');
    const pudM = mk({ color: 0x15181d, alphaMap: this.sheet('pud', (s) => blobMask(s, 0.7), 34, false), opacity: 0.8, roughness: 0.14, metalness: ultra ? 0.3 : 0.25, envMapIntensity: ultra ? 0.35 : 0.3 });
    this.quads(pick(Math.round(16 * k), 2.2).map(p => ({ ...p, w: 2.6 + r() * 3.4, d: 2.2 + r() * 3, r: r() * 6.28 })), pudM, 0.02, 6, 'pud');
  }
}
