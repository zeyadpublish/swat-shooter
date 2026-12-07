// Visual effects: muzzle flash, tracers, sparks, dust, blood, bullet-hole decals, shell casings.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function radialTex(stops, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, size, size); return new THREE.CanvasTexture(c);
}
function flashTex() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  g.translate(s / 2, s / 2); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    g.save(); g.rotate(i / 7 * Math.PI * 2 + Math.random() * 0.4);
    const gr = g.createLinearGradient(0, 0, s / 2, 0); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.4, 'rgba(255,170,60,0.7)'); gr.addColorStop(1, 'rgba(255,90,0,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, -10); g.lineTo(s / 2 * (0.6 + Math.random() * 0.4), 0); g.lineTo(0, 10); g.fill(); g.restore();
  }
  const r = g.createRadialGradient(0, 0, 0, 0, 0, s / 4); r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(1, 'rgba(255,160,40,0)');
  g.fillStyle = r; g.fillRect(-s / 2, -s / 2, s, s); return new THREE.CanvasTexture(c);
}
function holeTex() {
  const s = 128, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, 'rgba(5,5,5,1)'); r.addColorStop(0.18, 'rgba(15,13,12,1)'); r.addColorStop(0.3, 'rgba(40,36,32,0.85)'); r.addColorStop(0.6, 'rgba(60,55,50,0.25)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(20,18,16,0.6)'; g.lineWidth = 1.5;
  for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28, l = 20 + Math.random() * 30; g.beginPath(); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 + Math.cos(a) * l, s / 2 + Math.sin(a) * l); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// v1.9: soft noisy cloud sprites (many overlapping blobs under a round mask) instead of one flat radial gradient, so smoke and fireballs read as volumes
function cloudTex(seed, size = 128) {
  let r = seed * 9301 + 49297; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  for (let i = 0; i < 30; i++) { const rad = size * (0.12 + 0.2 * rnd()), a = rnd() * 6.283, d = rnd() * size * 0.26, x = size / 2 + Math.cos(a) * d, y = size / 2 + Math.sin(a) * d;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(255,255,255,${0.16 + rnd() * 0.2})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill(); }
  g.globalCompositeOperation = 'destination-in'; const m = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.55, 'rgba(0,0,0,0.85)'); m.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = m; g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}
// bullet-hole variants per surface + soot + blood
function surfTex(kind) {
  const s = 128, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'); let k = kind === 'metal' ? 11 : kind === 'wood' ? 5 : 7;
  if (kind === 'metal') { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(10,10,10,1)'); r.addColorStop(0.12, 'rgba(25,25,28,1)'); r.addColorStop(0.2, 'rgba(190,195,200,0.9)'); r.addColorStop(0.32, 'rgba(70,72,76,0.6)'); r.addColorStop(0.55, 'rgba(40,40,42,0.15)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); }
  else if (kind === 'wood') { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(20,12,6,1)'); r.addColorStop(0.18, 'rgba(60,38,20,1)'); r.addColorStop(0.35, 'rgba(176,138,92,0.8)'); r.addColorStop(0.6, 'rgba(120,90,60,0.2)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); }
  else { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(5,5,5,1)'); r.addColorStop(0.15, 'rgba(18,16,15,1)'); r.addColorStop(0.28, 'rgba(210,205,196,0.75)'); r.addColorStop(0.45, 'rgba(120,115,108,0.4)'); r.addColorStop(0.7, 'rgba(80,75,70,0.12)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); }
  g.strokeStyle = kind === 'wood' ? 'rgba(70,45,25,0.7)' : 'rgba(25,22,20,0.65)'; g.lineWidth = 1.4;
  for (let i = 0; i < k; i++) { const a = Math.random() * 6.28, l = 18 + Math.random() * 34; g.beginPath(); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 + Math.cos(a) * l, s / 2 + Math.sin(a) * l); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function sootTex() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  for (let i = 0; i < 40; i++) { const a = Math.random() * 6.283, d = Math.random() * s * 0.26, x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d, rad = s * (0.08 + Math.random() * 0.16); const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(8,7,6,${0.25 + Math.random() * 0.25})`); gr.addColorStop(1, 'rgba(8,7,6,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill(); }
  for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, l = s * (0.25 + Math.random() * 0.2); g.strokeStyle = 'rgba(10,9,8,0.35)'; g.lineWidth = 2 + Math.random() * 3; g.beginPath(); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 + Math.cos(a) * l, s / 2 + Math.sin(a) * l); g.stroke(); }
  g.globalCompositeOperation = 'destination-in'; const m = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.6, 'rgba(0,0,0,0.8)'); m.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = m; g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function bloodTex() {
  const s = 128, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, d = Math.random() * s * 0.3, x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d, rad = s * (0.04 + Math.random() * 0.12); const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(90,6,6,0.95)'); gr.addColorStop(0.7, 'rgba(70,5,5,0.85)'); gr.addColorStop(1, 'rgba(60,4,4,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export class FX {
  constructor(scene) {
    this.scene = scene;
    const flashMat = new THREE.MeshBasicMaterial({ map: flashTex(), color: new THREE.Color(6, 4.5, 2.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide, toneMapped: false });
    this.flashMat = flashMat;
    this.flashes = [];
    // tracers
    this.tracers = [];
    // v2.0: two crossed ribbons with a bright head -> faded tail gradient (the 6 mm cylinder was sub-pixel beyond a few metres); width grows with distance
    const tc = document.createElement('canvas'); tc.width = 8; tc.height = 64; const tx = tc.getContext('2d'); const tg = tx.createLinearGradient(0, 0, 0, 64);
    tg.addColorStop(0, 'rgba(255,255,255,1)'); tg.addColorStop(0.12, 'rgba(255,255,255,0.95)'); tg.addColorStop(0.6, 'rgba(255,255,255,0.35)'); tg.addColorStop(1, 'rgba(255,255,255,0)'); tx.fillStyle = tg; tx.fillRect(0, 0, 8, 64);
    const tcx = tx.createLinearGradient(0, 0, 8, 0); tcx.addColorStop(0, 'rgba(0,0,0,0.85)'); tcx.addColorStop(0.5, 'rgba(0,0,0,0)'); tcx.addColorStop(1, 'rgba(0,0,0,0.85)'); tx.globalCompositeOperation = 'destination-out'; tx.fillStyle = tcx; tx.fillRect(0, 0, 8, 64);
    const tTex = new THREE.CanvasTexture(tc); tTex.colorSpace = THREE.SRGBColorSpace;
    const rib = new THREE.PlaneGeometry(0.09, 1); rib.rotateX(-Math.PI / 2); rib.translate(0, 0, -0.5); // along -z, head at the origin (uv y=1 at the far end: flip below)
    const rib2 = rib.clone().rotateZ(Math.PI / 2); const tGeo = mergeGeometries([rib, rib2]);
    const tuv = tGeo.attributes.uv; for (let i = 0; i < tuv.count; i++) tuv.setY(i, 1 - tuv.getY(i));
    this.tracerMatP = new THREE.MeshBasicMaterial({ map: tTex, color: new THREE.Color(16, 12, 6), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.tracerMatE = new THREE.MeshBasicMaterial({ map: tTex, color: new THREE.Color(18, 5, 2.2), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    for (let i = 0; i < 48; i++) { const m = new THREE.Mesh(tGeo, this.tracerMatP); m.visible = false; m.frustumCulled = false; scene.add(m); this.tracers.push({ m, life: 0, age: 0 }); }
    // bullet-strike flashes (a hot spot on whatever was hit, ~70 ms)
    this.hits = []; const hitMat = new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,230,170,0.8)'], [1, 'rgba(255,150,40,0)']]), color: new THREE.Color(6, 4, 2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    for (let i = 0; i < 14; i++) { const sp = new THREE.Sprite(hitMat.clone()); sp.visible = false; scene.add(sp); this.hits.push({ sp, life: 0 }); } this.hi = 0;
    // sparks (points)
    this.NS = 400; this.spPos = new Float32Array(this.NS * 3); this.spVel = new Float32Array(this.NS * 3); this.spLife = new Float32Array(this.NS); this.spIdx = 0;
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(this.spPos, 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: new THREE.Color(14, 7, 2), size: 0.09, map: radialTex([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,220,150,0.9)'], [1, 'rgba(255,150,40,0)']], 32), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.sparks.frustumCulled = false; this.sparks.visible = false; scene.add(this.sparks); // only drawn while sparks fly (saves a draw call when idle)
    for (let i = 0; i < this.NS; i++) this.spPos[i * 3 + 1] = -100;
    // puffs (dust/blood/smoke)
    this.puffTex = radialTex([[0, 'rgba(255,255,255,0.9)'], [0.4, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
    this.puffs = []; this.cloud = [cloudTex(1), cloudTex(2), cloudTex(3), cloudTex(4)];
    for (let i = 0; i < 90; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.cloud[i % 4], transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false; scene.add(s); this.puffs.push({ s, life: 0, max: 1, vel: new THREE.Vector3(), grow: 1 });
    }
    this.pi = 0;
    // decals
    this.holeMat = new THREE.MeshStandardMaterial({ map: holeTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.95, metalness: 0 });
    this.holeMats = { concrete: this.holeMat, metal: this.holeMat.clone(), wood: this.holeMat.clone() }; this.holeMats.metal.map = surfTex('metal'); this.holeMats.wood.map = surfTex('wood'); this.holeMats.concrete.map = surfTex('concrete'); this.holeMats.metal.roughness = 0.5; this.holeMats.metal.metalness = 0.4;
    this.decalGeo = new THREE.PlaneGeometry(0.11, 0.11);
    // v1.9 scorch marks (explosions), blood splats and tyre skid marks: pooled ground decals
    this.flatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const gm = (map, o = 1) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, opacity: o, toneMapped: true });
    this.sootMat = gm(sootTex(), 0.9); this.bloodMat = gm(bloodTex(), 0.8); this.skidMat = new THREE.MeshBasicMaterial({ color: 0x0c0c0c, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    this.soot = []; this.si2 = 0; this.bl = []; this.bi = 0; this.sk = []; this.ski = 0; this.q = 1;
    this.decals = []; this.di = 0;
    // shell casings
    const brass = new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.3 });
    const cg = new THREE.CylinderGeometry(0.0055, 0.0055, 0.045, 8);
    this.shells = []; for (let i = 0; i < 48; i++) { const m = new THREE.Mesh(cg, brass); m.visible = false; m.castShadow = false; scene.add(m); this.shells.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0 }); }
    this.si = 0;
    // flash lights
    this.light = new THREE.PointLight(0xffb060, 0, 9, 2); scene.add(this.light); this.lightLife = 0;
    // explosions: additive fireball sprites + a big short-lived light
    this.fire = [];
    for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.cloud[(i + 1) % 4], color: new THREE.Color(9, 4, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false })); s.visible = false; scene.add(s); this.fire.push({ s, life: 0, max: 1, vel: new THREE.Vector3(), size: 1 }); }
    // v1.8 debris: one instanced mesh of small chunks (wood / concrete / metal / sand / glass), pooled, gravity + ground bounce, then sleep
    this.ND = 180; const dg = new THREE.BoxGeometry(1, 1, 1);
    this.deb = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.1 }), this.ND); this.deb.frustumCulled = false; this.deb.castShadow = false;
    this.debS = []; const hide = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < this.ND; i++) { this.deb.setMatrixAt(i, hide); this.deb.setColorAt(i, new THREE.Color(1, 1, 1)); this.debS.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), s: new THREE.Vector3(), life: 0, floor: 0 }); }
    this.deb.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.deb.visible = false; scene.add(this.deb); this.dbi = 0; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    // shockwave ring
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 1.4), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
    this.ring.visible = false; this.ringLife = 0; scene.add(this.ring);
    this.boomLife = 0; // the explosion reuses the muzzle-flash light (one point light in the scene keeps shaders cheap)
  }
  muzzleFlash(muzzle, dir, withLight = true, scale = 1) {
    const p = muzzle.getWorldPosition(new THREE.Vector3());
    let f = this.flashes.find(x => x.life <= 0);
    if (!f) {
      if (this.flashes.length >= 12) f = this.flashes[0];
      else {
        const g = new THREE.Group(); const pl = new THREE.PlaneGeometry(1, 1);
        const a = new THREE.Mesh(pl, this.flashMat), b = new THREE.Mesh(pl, this.flashMat), c = new THREE.Mesh(pl, this.flashMat);
        a.rotation.y = Math.PI / 2; b.rotation.y = Math.PI / 2; b.rotation.x = Math.PI / 2; a.position.z = b.position.z = 0.12; a.scale.set(0.28, 0.12, 1); b.scale.set(0.28, 0.12, 1);
        a.scale.set(1, 1, 1); a.scale.x = 0.3; a.scale.y = 0.14; b.scale.x = 0.3; b.scale.y = 0.14; c.scale.setScalar(0.16);
        g.add(a, b, c); this.scene.add(g); f = { g, c, life: 0 }; this.flashes.push(f);
      }
    }
    f.g.visible = true; f.life = 0.05; f.g.position.copy(p);
    f.g.lookAt(p.clone().add(dir)); f.g.rotateZ(Math.random() * Math.PI);
    f.g.scale.setScalar(scale * (0.8 + Math.random() * 0.5));
    if (withLight && this.boomLife <= 0) { this.light.position.copy(p); this.light.intensity = 25; this.lightLife = 0.05; }
    // smoke wisp
    this.puff(p, 0xb0b0b0, 0.08, 0.6, 0.25, new THREE.Vector3(0, 0.3, 0).addScaledVector(dir, 0.5), 2.0);
  }
  // Tracer: a short bright streak that races from the muzzle to the impact and is gone within ~90 ms
  // (age-capped, so it can never linger at low frame rates or on very long misses).
  tracer(from, to, enemy = false) {
    let t = this.tracers.find(x => x.life <= 0);
    if (!t) { t = this.tracers.reduce((a, b) => (b.age > a.age ? b : a)); } // recycle the oldest
    const d = to.clone().sub(from); const len = d.length(); if (len < 1.5) return;
    t.m.material = enemy ? this.tracerMatE : this.tracerMatP;
    d.divideScalar(len); let L = Math.min(len, 160);
    if (this.cam) { // never let a streak end right in front of the lens (incoming fire would draw a huge bar)
      const cp = this.cam.position, along = (cp.x - from.x) * d.x + (cp.y - from.y) * d.y + (cp.z - from.z) * d.z;
      if (along > 0 && along < L + 2.5) { const cx = from.x + d.x * along - cp.x, cy = from.y + d.y * along - cp.y, cz = from.z + d.z * along - cp.z; if (cx * cx + cy * cy + cz * cz < 2.25) L = Math.min(L, along - 3); }
      if (L < 1.5) return;
    }
    t.from = from.clone(); t.dir = d; t.len = L; t.dist = 0.6; t.life = 1; t.age = 0; t.m.visible = true;
    t.speed = Math.max(600, t.len / 0.09); t.streak = Math.min(7, 2.2 + t.len * 0.07);
  }
  sparksAt(p, n, normal, color) {
    if (n > 0) this.sparks.visible = true;
    for (let k = 0; k < n; k++) {
      const i = this.spIdx = (this.spIdx + 1) % this.NS;
      this.spPos[i * 3] = p.x; this.spPos[i * 3 + 1] = p.y; this.spPos[i * 3 + 2] = p.z;
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(4).addScaledVector(normal, 3 + Math.random() * 4);
      this.spVel[i * 3] = v.x; this.spVel[i * 3 + 1] = v.y; this.spVel[i * 3 + 2] = v.z; this.spLife[i] = 0.25 + Math.random() * 0.35;
    }
  }
  puff(p, color, size, life, opacity, vel, grow = 3) {
    const q = this.puffs[this.pi = (this.pi + 1) % this.puffs.length];
    q.s.visible = true; q.s.position.copy(p); q.s.material.color.set(color); q.s.material.opacity = opacity; q.s.material.rotation = Math.random() * 6.28;
    q.base = opacity; q.s.scale.setScalar(size); q.size = size; q.life = q.max = life; q.vel.copy(vel || new THREE.Vector3()); q.grow = grow;
  }
  impact(point, normal, kind) {
    const n = normal.clone();
    this.sparksAt(point, kind === 'metal' ? 22 : kind === 'wood' ? 8 : kind === 'sand' ? 3 : 14, n);
    { const h = this.hits[this.hi = (this.hi + 1) % this.hits.length]; h.life = 0.11; h.sp.visible = true; h.sp.position.copy(point).addScaledVector(n, 0.08); h.sp.scale.setScalar(0.32 + Math.random() * 0.16); h.sp.material.opacity = 1; }
    const col = kind === 'wood' ? 0x8a7458 : kind === 'metal' ? 0x9a9a9a : kind === 'sand' ? 0x9c8a66 : 0xa59e92;
    for (let i = 0; i < (this.q < 0.5 ? 1 : 2); i++) this.puff(point.clone().addScaledVector(n, 0.05), col, 0.26, 1.1, 0.7, n.clone().multiplyScalar(0.8).add(new THREE.Vector3(0, 0.25, 0)), 4);
    if (kind !== 'sand') this.decal(point, n, kind);
  }
  blood(point, dir) {
    if (this.q > 0.5 && Math.random() < 0.5 && point.y < 2) this.flat(this.bl, 'bi', 28, this.bloodMat, point.x + dir.x * (0.4 + Math.random() * 0.6), 0.012 + 0.0004 * (this.bi % 7), point.z + dir.z * (0.4 + Math.random() * 0.6), 0.25 + Math.random() * 0.3, 1);
    for (let i = 0; i < 3; i++) this.puff(point.clone().addScaledVector(dir, 0.05 * i), 0x5a0808, 0.12 + i * 0.05, 0.45, 0.85, dir.clone().multiplyScalar(1.2 + i).add(new THREE.Vector3(0, -0.4, 0)), 2.5);
  }
  decal(point, normal, kind) {
    let m = this.decals[this.di];
    if (!m) { m = new THREE.Mesh(this.decalGeo, this.holeMat); m.receiveShadow = true; this.scene.add(m); this.decals[this.di] = m; }
    m.visible = true; m.material = this.holeMats[kind === 'metal' ? 'metal' : kind === 'wood' ? 'wood' : 'concrete'];
    this.di = (this.di + 1) % Math.max(40, Math.round(160 * Math.min(1.5, this.q)));
    m.position.copy(point).addScaledVector(normal, 0.004);
    m.lookAt(point.clone().add(normal)); m.rotateZ(Math.random() * 6.28); m.scale.setScalar(1.0 + Math.random() * 0.7);
  }
  // pooled flat ground decal: list/idx names, cap, material, position, size, opacity
  flat(list, idx, cap, mat, x, y, z, size, op, rot = Math.random() * 6.283, sx = 1, sz = 1) {
    let m = list[this[idx]]; if (!m) { m = new THREE.Mesh(this.flatGeo, mat); m.receiveShadow = false; this.scene.add(m); list[this[idx]] = m; }
    this[idx] = (this[idx] + 1) % cap; m.position.set(x, y, z); m.rotation.y = rot; m.scale.set(size * sx, 1, size * sz); m.visible = true; return m;
  }
  scorch(c, R) { if (c.y > 3) return; const cap = Math.max(3, Math.round(8 * Math.min(1.5, this.q))); this.flat(this.soot, 'si2', cap, this.sootMat, c.x, 0.03 + 0.001 * this.si2, c.z, R * 2.1, 0.9); }
  // tyre smoke + skid mark behind a wheel (called by Vehicle while drifting / burning rubber)
  tyre(p, yaw, strength = 1) {
    if (this.q > 0.3 && Math.random() < 0.7 * Math.min(1, this.q)) this.puff(p.clone().add(new THREE.Vector3(0, 0.15, 0)), 0xcfcfcf, 0.35 + Math.random() * 0.2, 1.1 + Math.random() * 0.6, 0.28 * strength, new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6), 3.2);
    const cap = Math.max(20, Math.round(150 * Math.min(1.5, this.q))), last = this.lastSk;
    if (!last || (last.x - p.x) ** 2 + (last.z - p.z) ** 2 > 0.3) { this.lastSk = { x: p.x, z: p.z }; this.flat(this.sk, 'ski', cap, this.skidMat, p.x, 0.02 + 0.0002 * this.ski, p.z, 1, 0.5, yaw, 0.2, 0.7); }
  }
  clearDecals() { for (const l of [this.decals, this.soot, this.bl, this.sk]) for (const m of l) if (m) m.visible = false; this.lastSk = null; for (const m of this.decals) if (m) m.position.y = -100; }
  glassBurst(p, n = 14) {
    n = Math.max(4, Math.round(n * Math.min(1.6, this.q))); this.debris(p, n, 0xbfdde6, null, 0.05, 2.8, 2.2);
    for (let i = 0; i < 3; i++) this.puff(p, 0xe8f2f4, 0.18, 0.5, 0.3, new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.4, (Math.random() - 0.5) * 1.2), 2);
    this.sparksAt(p, Math.round(8 * this.q), new THREE.Vector3(0, 1, 0));
  }
  explosion(c) {
    const nf = Math.max(6, Math.round(this.fire.length * Math.min(1, 0.45 + this.q * 0.55)));
    for (const f of this.fire.slice(0, nf)) {
      f.s.visible = true; f.life = f.max = 0.45 + Math.random() * 0.5; f.size = 1.2 + Math.random() * 1.6;
      f.s.position.copy(c).add(new THREE.Vector3((Math.random() - 0.5) * 1.6, Math.random() * 1.2, (Math.random() - 0.5) * 1.6));
      f.vel.set((Math.random() - 0.5) * 6, 2 + Math.random() * 5, (Math.random() - 0.5) * 6); f.s.scale.setScalar(f.size);
    }
    this.scorch(c, 5.5);
    for (let i = 0; i < Math.round(14 * Math.min(1.6, this.q)); i++) this.puff(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2)), i % 3 ? 0x2a2a2a : 0x4a4640, 1.8 + Math.random() * 1.2, 3 + Math.random() * 2.5, 0.72, new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 2.5, (Math.random() - 0.5) * 3), 2.5);
    this.shockwave(c, 9); this.debris(c, Math.round(26 * Math.min(1.5, this.q)), 0x2a2622, null, 0.14, 7, 4);
    this.sparksAt(c, Math.round(70 * Math.min(1.5, this.q)), new THREE.Vector3(0, 1, 0)); this.sparksAt(c, Math.round(50 * Math.min(1.5, this.q)), new THREE.Vector3(0, 0.4, 0));
    this.light.position.copy(c).add(new THREE.Vector3(0, 1.5, 0)); this.light.distance = 30; this.light.color.set(0xff8a3a); this.light.intensity = 900; this.boomLife = 0.6; this.lightLife = 0;
  }
  // n chunks at p, thrown along vel (+ spread), colour, size range
  debris(p, n, color, vel = null, size = 0.18, spread = 3, life = 3.5) {
    const col = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.dbi = (this.dbi + 1) % this.ND, d = this.debS[i];
      d.p.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.5, (Math.random() - 0.5) * 0.6));
      d.v.set((Math.random() - 0.5) * spread, 1.5 + Math.random() * spread, (Math.random() - 0.5) * spread); if (vel) d.v.add(vel);
      d.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14); d.q.identity();
      const sz = size * (0.5 + Math.random()); d.s.set(sz, sz * (0.4 + Math.random() * 0.6), sz * (0.6 + Math.random() * 0.8)); d.life = life * (0.7 + Math.random() * 0.6); d.floor = 0.02; d.awake = true;
      this.deb.setColorAt(i, col.clone().multiplyScalar(0.75 + Math.random() * 0.4));
    }
    this.deb.instanceColor.needsUpdate = true; this.debAny = true; this.deb.visible = true;
  }
  shockwave(c, R = 8) { this.ring.position.set(c.x, c.y - 0.6, c.z); this.ring.visible = true; this.ringLife = 0.45; this.ringR = R; this.ring.scale.setScalar(0.5); }
  flame(p, s = 0.6) { const f = this.fire.find(x => x.life <= 0); if (!f) return; f.s.visible = true; f.life = f.max = 0.35 + Math.random() * 0.3; f.size = s * (0.7 + Math.random() * 0.6); f.s.position.copy(p); f.vel.set((Math.random() - 0.5) * 0.6, 1.2 + Math.random(), (Math.random() - 0.5) * 0.6); f.s.scale.setScalar(f.size); }
  shell(char) {
    const s = this.shells[this.si = (this.si + 1) % this.shells.length];
    char.eject.getWorldPosition(s.m.position);
    const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), char.yaw);
    s.v.copy(right).multiplyScalar(1.6 + Math.random()).add(new THREE.Vector3(0, 2 + Math.random(), 0));
    s.w.set(Math.random() * 20, Math.random() * 20, Math.random() * 20); s.life = 2.5; s.m.visible = true; s.floor = char.root.position.y + 0.006;
  }
  update(dt) {
    for (const f of this.flashes) if (f.life > 0) { f.life -= dt; if (f.life <= 0) f.g.visible = false; }
    if (this.lightLife > 0) { this.lightLife -= dt; if (this.lightLife <= 0) this.light.intensity = 0; }
    if (this.boomLife > 0) { this.boomLife -= dt; this.light.intensity = Math.max(0, 900 * (this.boomLife / 0.6) ** 2); if (this.boomLife <= 0) { this.light.distance = 9; this.light.color.set(0xffb060); this.light.intensity = 0; } }
    for (const f of this.fire) if (f.life > 0) {
      f.life -= dt; const k = 1 - f.life / f.max; f.s.position.addScaledVector(f.vel, dt); f.vel.multiplyScalar(1 - 3 * dt);
      f.s.scale.setScalar(f.size * (1 + k * 1.8)); f.s.material.opacity = (1 - k) * (1 - k) * 0.95; if (f.life <= 0) f.s.visible = false;
    }
    for (const t of this.tracers) if (t.life > 0) {
      t.age += dt; t.dist += t.speed * Math.min(dt, 0.03);
      const head = Math.min(t.dist, t.len), tail = Math.max(0, head - t.streak);
      if (tail >= t.len - 0.01 || t.age > 0.16) { t.life = 0; t.m.visible = false; continue; }
      const hp = t.from.clone().addScaledVector(t.dir, head);
      t.m.position.copy(hp); t.m.lookAt(hp.clone().add(t.dir)); const cd = this.cam ? this.cam.position.distanceTo(hp) : 10; t.m.scale.set(1 + cd * 0.025, 1 + cd * 0.025, Math.max(0.01, head - tail));
    }
    if (this.ringLife > 0) { this.ringLife -= dt; const k = 1 - this.ringLife / 0.45; this.ring.scale.setScalar(0.5 + k * this.ringR); this.ring.material.opacity = (1 - k) * 0.8; if (this.ringLife <= 0) this.ring.visible = false; }
    if (this.debAny) { let awake = false; const m = this._m;
      for (let i = 0; i < this.ND; i++) { const d = this.debS[i]; if (d.life <= 0) continue;
        d.life -= dt; if (d.life <= 0) { this.deb.setMatrixAt(i, m.makeScale(0, 0, 0)); awake = true; continue; }
        if (d.awake) { awake = true; d.v.y -= 12 * dt; d.p.addScaledVector(d.v, dt); this._q.setFromEuler(this._e.set(d.w.x * dt, d.w.y * dt, d.w.z * dt)); d.q.multiply(this._q);
          if (d.p.y < d.floor + d.s.y * 0.5) { d.p.y = d.floor + d.s.y * 0.5; d.v.y *= -0.3; d.v.x *= 0.55; d.v.z *= 0.55; d.w.multiplyScalar(0.5); if (Math.abs(d.v.y) < 0.4 && d.v.lengthSq() < 0.3) d.awake = false; } }
        const sc = d.life < 0.5 ? d.s.clone().multiplyScalar(d.life / 0.5) : d.s; m.compose(d.p, d.q, sc); this.deb.setMatrixAt(i, m); }
      this.deb.instanceMatrix.needsUpdate = true; if (!awake) { this.debAny = this.debS.some(d => d.life > 0); if (!this.debAny) this.deb.visible = false; } }
    for (const h of this.hits) if (h.life > 0) { h.life -= dt; h.sp.material.opacity = Math.max(0, Math.min(1, h.life / 0.06)); h.sp.scale.multiplyScalar(1 + dt * 4); if (h.life <= 0) h.sp.visible = false; }
    let any = false;
    for (let i = 0; i < this.NS; i++) if (this.spLife[i] > 0) {
      any = true; this.spLife[i] -= dt; this.spVel[i * 3 + 1] -= 9.8 * dt;
      this.spPos[i * 3] += this.spVel[i * 3] * dt; this.spPos[i * 3 + 1] += this.spVel[i * 3 + 1] * dt; this.spPos[i * 3 + 2] += this.spVel[i * 3 + 2] * dt;
      if (this.spLife[i] <= 0) this.spPos[i * 3 + 1] = -100;
    }
    if (any) this.sparks.geometry.attributes.position.needsUpdate = true; this.sparks.visible = any;
    for (const q of this.puffs) if (q.life > 0) {
      q.life -= dt; const k = 1 - q.life / q.max;
      q.s.position.addScaledVector(q.vel, dt); q.vel.multiplyScalar(1 - 2 * dt);
      q.s.scale.setScalar(q.size * (1 + k * q.grow)); q.s.material.opacity = q.base * (1 - k) * (1 - k);
      if (q.life <= 0) q.s.visible = false;
    }
    for (const s of this.shells) if (s.life > 0) {
      s.life -= dt; s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt);
      s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt;
      if (s.m.position.y < (s.floor || 0.006)) { s.m.position.y = s.floor || 0.006; s.v.y *= -0.35; s.v.x *= 0.6; s.v.z *= 0.6; s.w.multiplyScalar(0.5); if (s.onBounce && Math.abs(s.v.y) > 0.3) s.onBounce(s.m.position); }
      if (s.life <= 0) s.m.visible = false;
    }
  }
}
