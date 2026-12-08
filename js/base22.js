// v2.2 military base upgrade, all built in code (no downloaded assets, nothing to license, nothing added to the exe):
// ribbed (corrugated) hangar walls, sliding door leaves on rails, hangar interiors with strip lights, a control tower with a
// rotating radar, runway + taxiway markings and edge lights, guard booth + warning signs, and parked jets / tanks with two LOD levels.
// Called from maps.js buildBase(W) right before M.flush(); ctx = { M, flat, canvasTex, collider, mats: { olive, steel, conc, wood, sand, roofM } }.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Box } from './physics.js';

const TAU = Math.PI * 2;
// ---------------------------------------------------------------- vertex-coloured vehicle builder (one draw call per LOD level)
class VB {
  constructor() { this.list = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(1, 1, 1); this.p = new THREE.Vector3(); }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); geo.dispose();
    this.e.set(rx, ry, rz); this.q.setFromEuler(this.e); this.p.set(x, y, z); this.s.set(sx, sy, sz); this.m.compose(this.p, this.q, this.s); g.applyMatrix4(this.m);
    g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.list.push(g); return this;
  }
  box(w, h, d, color, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  cyl(r0, r1, h, color, x, y, z, rx, ry, rz, seg = 8) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, x, y, z, rx, ry, rz); }
  build() { const g = mergeGeometries(this.list, false); this.list.forEach(q => q.dispose()); g.computeBoundingSphere(); return g; }
}
const vcMat = (rough, metal) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal });
// extrude a polygon given as [x,y] pairs; thickness along +z, centred
const poly = (pts, depth) => { const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return g; };

// ---------------------------------------------------------------- jet (nose toward -Z, ~14 m long, 9 m span)
export function buildJet(detail, o = {}) {
  const b = new VB(), paint = o.paint ?? 0x5d646c, belly = o.belly ?? 0x80868c, dark = 0x23262b, glass = 0x16222f, metal = 0x4a4d52, hi = detail > 0;
  const prof = [[0.42, -7.0], [0.52, -6.7], [0.62, -5.8], [0.78, -4.2], [0.88, -2.0], [0.9, 0.2], [0.8, 2.4], [0.58, 4.4], [0.34, 6.0], [0.1, 7.0]];
  const lg = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), hi ? 16 : 8); lg.rotateX(-Math.PI / 2); b.add(lg, paint, 0, 0, 0, 0, 0, 0, 1.0, 0.92, 1);
  b.add(new THREE.CylinderGeometry(0.46, 0.4, 0.9, hi ? 14 : 8, 1, true), dark, 0, 0, 7.0 - 0.0 - 0.0 + 0 - 0, Math.PI / 2, 0, 0); // placeholder replaced below
  b.list.pop();
  b.cyl(0.5, 0.42, 1.0, dark, 0, 0, 6.9, Math.PI / 2, 0, 0, hi ? 14 : 8); // afterburner nozzle (tail = +Z)
  b.add(new THREE.SphereGeometry(1, hi ? 14 : 8, hi ? 8 : 5), glass, 0, 0.8, -3.0, 0, 0, 0, 0.5, 0.48, 1.6); // canopy
  b.box(1.5, 0.8, 2.6, paint, 0, -0.2, -1.2); b.box(1.1, 0.55, 0.3, dark, 0, -0.2, -2.55); // under-fuselage intake + dark lip
  // swept wings and tailplanes (extruded polygons in the XZ plane)
  const wing = (sg, pts, y, th, col) => { const P = pts.map(([x, z]) => [x * sg, z]); if (sg < 0) P.reverse(); const g = poly(P, th); g.rotateX(Math.PI / 2); b.add(g, col, 0, y, 0); };
  wing(1, [[0.5, -1.8], [4.6, 1.6], [4.6, 2.5], [0.5, 3.4]], 0.05, 0.14, paint); wing(-1, [[0.5, -1.8], [4.6, 1.6], [4.6, 2.5], [0.5, 3.4]], 0.05, 0.14, paint);
  wing(1, [[0.4, 4.0], [2.3, 5.9], [2.3, 6.6], [0.4, 6.7]], 0.0, 0.1, paint); wing(-1, [[0.4, 4.0], [2.3, 5.9], [2.3, 6.6], [0.4, 6.7]], 0.0, 0.1, paint);
  const fin = poly([[0, 0], [1.9, 0], [1.2, 2.2], [0.4, 2.2]], 0.1); fin.rotateY(-Math.PI / 2); b.add(fin, paint, 0, 0.5, 4.2); // vertical tail
  b.box(0.12, 0.5, 0.9, 0xb02a24, 0, 2.3, 5.2); // tail flash
  if (hi) {
    b.box(0.2, 0.18, 1.0, dark, 3.2, 0.12, 0.6); b.box(0.2, 0.18, 1.0, dark, -3.2, 0.12, 0.6);
    for (const sg of [-1, 1]) { // pylons + missiles + wing-tip rails
      b.cyl(0.1, 0.1, 3.0, 0xcfd2d4, sg * 2.5, -0.22, 1.2, Math.PI / 2, 0, 0, 8); b.cyl(0.0, 0.1, 0.5, 0xcfd2d4, sg * 2.5, -0.22, -0.55, Math.PI / 2, 0, 0, 8);
      b.cyl(0.07, 0.07, 2.6, 0x88908a, sg * 4.7, 0.08, 2.0, Math.PI / 2, 0, 0, 6); b.cyl(0.0, 0.07, 0.4, 0x88908a, sg * 4.7, 0.08, 0.5, Math.PI / 2, 0, 0, 6);
      b.cyl(0.32, 0.32, 1.7, 0x60666c, sg * 1.5, -0.55, 1.4, Math.PI / 2, 0, 0, 8); // drop tanks
      // main gear
      b.cyl(0.05, 0.05, 0.9, metal, sg * 0.8, -0.5, 1.8, 0, 0, sg * 0.1, 6); b.cyl(0.26, 0.26, 0.2, 0x151617, sg * 0.84, -0.92, 1.8, 0, 0, Math.PI / 2, 10);
    }
    b.cyl(0.05, 0.05, 0.85, metal, 0, -0.55, -3.8, 0.15, 0, 0, 6); b.cyl(0.2, 0.2, 0.16, 0x151617, 0, -0.94, -3.88, 0, 0, Math.PI / 2, 10); // nose gear
    b.add(new THREE.SphereGeometry(0.12, 6, 4), 0xe03a2a, 0, 0.92, 2.6); b.cyl(0.02, 0.02, 1.6, 0xd8d8d8, 0, 0.1, -7.6, Math.PI / 2, 0, 0, 4); // beacon + pitot
    b.box(0.5, 0.06, 1.6, dark, 0, 0.92, -1.8); // spine panel
    for (const sg of [-1, 1]) b.box(0.05, 0.4, 1.6, belly, sg * 0.8, 0.3, 3.2); // fuselage side flash
  }
  const geo = b.build(); return geo;
}

// ---------------------------------------------------------------- tank (nose toward -Z, 7.4 m hull, 3.5 m wide)
export function buildTank(detail, o = {}) {
  const b = new VB(), body = o.paint ?? 0x8f8458, dark = 0x2c2b27, wheel = 0x3d3d38, hi = detail > 0, dk = new THREE.Color(body).multiplyScalar(0.72).getHex();
  const hullPts = [[-3.5, 0.5], [-3.7, 1.0], [-3.4, 1.65], [1.9, 1.65], [3.5, 1.1], [3.7, 0.55]];
  const hull = poly(hullPts.map(([z, y]) => [z, y]), 2.4); hull.rotateY(-Math.PI / 2); b.add(hull, body, 0, 0, 0);
  for (const sg of [-1, 1]) {
    { const tg = poly([[-3.0, 0.08], [3.0, 0.08], [3.85, 0.55], [3.5, 1.28], [-3.4, 1.28], [-3.85, 0.7]], 0.8); tg.rotateY(-Math.PI / 2); b.add(tg, dark, sg * 1.62, 0, 0); } // track loop (chamfered ends)
        for (let i = 0; i < 5; i++) b.box(0.1, 0.75, 1.15, dk, sg * 2.06, 1.2, -2.3 + i * 1.28); // skirt plates
    if (hi) {
      for (let i = 0; i < 7; i++) b.cyl(0.4, 0.4, 0.14, wheel, sg * 1.99, 0.52, -2.8 + i * 0.94, 0, 0, Math.PI / 2, 10);
      b.cyl(0.52, 0.52, 0.16, wheel, sg * 1.99, 0.85, 3.4, 0, 0, Math.PI / 2, 12); b.cyl(0.46, 0.46, 0.16, wheel, sg * 1.99, 0.7, -3.4, 0, 0, Math.PI / 2, 12); // sprocket + idler
      b.box(0.14, 0.14, 7.0, 0x1f1f1c, sg * 2.0, 1.32, 0.1);
      b.box(0.5, 0.35, 1.0, dk, sg * 1.5, 1.75, 2.9); // engine intake grills
      for (let i = 0; i < 3; i++) b.cyl(0.07, 0.07, 0.3, dark, sg * 1.45, 2.3, -1.2 + i * 0.25, 0.5, 0, 0.3 * sg, 6); // smoke dischargers (turret side)
    }
  }
  // turret: faceted plan polygon extruded up, flat roof plate, mantlet, gun
  const plan = (pts, h, y, col) => { const g = poly(pts.map(([x, z]) => [x, -z]), h); g.rotateX(-Math.PI / 2); b.add(g, col, 0, y + h / 2, 0); };
  plan([[-0.75, -2.35], [0.75, -2.35], [1.35, -1.0], [1.5, 1.0], [1.15, 2.15], [-1.15, 2.15], [-1.5, 1.0], [-1.35, -1.0]], 0.72, 1.65, body);
  plan([[-0.6, -1.9], [0.6, -1.9], [1.1, -0.8], [1.2, 0.9], [0.9, 1.8], [-0.9, 1.8], [-1.2, 0.9], [-1.1, -0.8]], 0.16, 2.37, dk);
  b.box(1.3, 0.62, 0.3, dk, 0, 2.05, -2.45); // mantlet
  b.cyl(0.11, 0.12, 4.4, dark, 0, 2.05, -4.5, Math.PI / 2, 0, 0, hi ? 10 : 6); // 120mm barrel
  if (hi) {
    b.cyl(0.16, 0.16, 0.5, dark, 0, 2.05, -6.55, Math.PI / 2, 0, 0, 10); b.cyl(0.14, 0.14, 1.3, 0x3a3c36, 0, 2.05, -3.2, Math.PI / 2, 0, 0, 8); // muzzle brake + fume extractor
    b.cyl(0.32, 0.32, 0.14, dk, 0.55, 2.62, 0.5, 0, 0, 0, 10); b.cyl(0.26, 0.26, 0.12, dk, -0.6, 2.6, 0.9, 0, 0, 0, 10); // hatches
    b.cyl(0.04, 0.04, 0.9, dark, 0.65, 3.0, 0.5, 0.2, 0, 0, 5); b.cyl(0.015, 0.015, 3.0, 0x1b1b1b, -1.3, 3.9, 1.9, 0, 0, 0.06, 4); // MG + whip antenna
    b.box(2.0, 0.5, 0.8, dk, 0, 2.0, 2.45); // turret bustle stowage basket
    b.cyl(0.2, 0.2, 0.7, 0x55584d, 1.1, 1.95, 3.0, Math.PI / 2, 0, 0, 8); b.cyl(0.2, 0.2, 0.7, 0x55584d, 0.7, 1.95, 3.0, Math.PI / 2, 0, 0, 8); // fuel drums on the engine deck
    b.box(0.6, 0.4, 0.4, dk, 1.1, 1.85, -1.4); b.box(0.5, 0.35, 0.4, dk, -1.2, 1.85, -1.2);
    b.box(2.4, 0.08, 0.5, dark, 0, 1.2, -3.55); // front mud flap line
  }
  return b.build();
}

// ---------------------------------------------------------------- LOD vehicle: builds near + far geometry (low tiers only keep the far one)
function lodVehicle(W, fn, o, x, z, yaw, only) {
  const root = new THREE.LOD(), mat = vcMat(0.72, 0.08);
  const lv = only ? [0] : [1, 0]; // detail 1 = near (full), 0 = far (cheap); low tiers only keep the cheap one
  for (const d of lv) {
    const m = new THREE.Mesh(fn(d, o), mat); m.castShadow = !W.lowShadow && d === 1; m.receiveShadow = true; root.addLevel(m, d === 1 ? 0 : 52); W.meshes.push(m);
  }
  root.position.set(x, 0.0, z); root.rotation.y = yaw; W.group.add(root); root.updateMatrix(); return root;
}
// axis-aligned colliders from local boxes [x0,y0,z0,x1,y1,z1] for yaw in multiples of PI/2
function boxesFor(W, cx, cz, yaw, list, kind = 'metal') {
  const c = Math.round(Math.cos(yaw)), s = Math.round(Math.sin(yaw));
  for (const [x0, y0, z0, x1, y1, z1] of list) {
    // rotate (x,z) by yaw about Y: x' = x*c + z*s, z' = -x*s + z*c
    const a = [x0 * c + z0 * s, -x0 * s + z0 * c], bb = [x1 * c + z1 * s, -x1 * s + z1 * c];
    W.boxes.push(new Box(new THREE.Vector3(cx + Math.min(a[0], bb[0]), y0, cz + Math.min(a[1], bb[1])), new THREE.Vector3(cx + Math.max(a[0], bb[0]), y1, cz + Math.max(a[1], bb[1])), kind));
  }
}
export function placeJet(W, x, z, yaw, o = {}, only = false) {
  lodVehicle(W, buildJet, o, x, z, yaw, only);
  boxesFor(W, x, z, yaw, [[-0.85, 0.15, -6.6, 0.85, 2.0, 7.0], [-4.6, 0.2, -1.6, 4.6, 1.3, 3.6]]);
}
export function placeTank(W, x, z, yaw, o = {}, only = false) {
  lodVehicle(W, buildTank, o, x, z, yaw, only);
  boxesFor(W, x, z, yaw, [[-1.9, 0, -3.7, 1.9, 1.7, 3.7], [-1.35, 1.7, -2.0, 1.35, 2.5, 2.6]]);
}

// ---------------------------------------------------------------- ribbed sheet (sine profile), facing +Z, width w, height h
function ribbed(w, h, period, amp, tileV = 3) {
  const N = Math.max(8, Math.round(w / period) * 4), g = new THREE.PlaneGeometry(w, h, N, 1), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x / period * TAU) * amp); uv.setXY(i, uv.getX(i) * w / 3, uv.getY(i) * h / tileV); }
  g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------- main entry
export function upgradeBase(W, ctx) {
  const { M, canvasTex, collider, mats } = ctx, _fc = new Map(), flat = (c, o = {}) => { const k = c + '|' + (o.r ?? '') + '|' + (o.m ?? '') + '|' + (o.extra ? 'e' + (o.extra.emissiveIntensity || 0) : ''); let m = _fc.get(k); if (!m) { m = ctx.flat(c, o); _fc.set(k, m); } return m; }, { olive, steel, conc, wood, sand } = mats, tier = W.lowShadow ? 0 : (W.lite ? 1 : 2), hiQ = tier > 0;
  const AR = W.arch, glowM = (c, i = 1.4) => flat(c, { extra: { emissive: new THREE.Color(c), emissiveIntensity: i } });
  const lamp = glowM(0xfff1c8, 1.6), red = glowM(0xff3020, 1.8), blue = glowM(0x3a7bff, 1.4), white = glowM(0xf2f2ea, 1.2), ylw = flat(0xd7b21d), dgrey = flat(0x3a3d3f, { r: 0.7, m: 0.4 }), mid = flat(0x6c7068, { r: 0.7, m: 0.5 });
  // ---- hangars: ribbed cladding, sliding door leaves on rails, interiors
  const hangar = (x0, z0, x1, z1, inside) => {
    const H = 7.5, cx = (x0 + x1) / 2, w = x1 - x0, d = z1 - z0;
    if (hiQ) { // real corrugation on the three closed walls + door-flank walls (low tier keeps the corrugated normal-map look)
      const per = tier > 1 ? 0.5 : 0.7, amp = 0.07;
      const back = ribbed(w, H - 0.5, per, amp); back.rotateY(Math.PI); back.translate(cx, 0.5 + (H - 0.5) / 2, z0 - 0.02); M.add(olive, back);
      for (const sx of [-1, 1]) { const sd = ribbed(d, H - 0.5, per, amp); sd.rotateY(sx * Math.PI / 2); sd.translate(sx < 0 ? x0 - 0.02 : x1 + 0.02, 0.5 + (H - 0.5) / 2, (z0 + z1) / 2); M.add(olive, sd); }
      for (const [a, b2] of [[x0, x0 + 3], [x1 - 3, x1]]) { const fl = ribbed(3, H - 0.5, per, amp); fl.translate((a + b2) / 2, 0.5 + (H - 0.5) / 2, z1 + 0.02); M.add(olive, fl); }
    }
    // sliding door: header rail + floor rail + two leaves parked half open in front of the flank walls
    M.box(dgrey, x0 + 0.2, 5.5, z1 + 0.05, x1 - 0.2, 5.75, z1 + 0.5, { collide: false, shadow: false });
    M.box(dgrey, x0 + 2.5, 0.0, z1 + 0.08, x1 - 2.5, 0.05, z1 + 0.28, { collide: false, shadow: false });
    for (const sg of [-1, 1]) {
      const a = sg < 0 ? x0 - 1.5 : x1 - 3 - 4.5 + 4.5 + 1.5 - 3 + 0; // leaf spans 7.4: parked over the flank wall (+4 m into the wall side)
      const lx0 = sg < 0 ? x0 - 2.6 : x1 - 4.8, lx1 = lx0 + 7.4;
      M.box(mid, lx0, 0.1, z1 + 0.28, lx1, 5.4, z1 + 0.42, { collide: false, shadow: false }); // leaf frame backing
      if (hiQ) { const lf = ribbed(7.2, 5.2, 0.45, 0.06, 3); lf.translate((lx0 + lx1) / 2, 2.75, z1 + 0.5); M.add(olive, lf, false); }
      M.box(dgrey, lx0, 0.1, z1 + 0.42, lx0 + 0.12, 5.4, z1 + 0.58, { collide: false, shadow: false }); M.box(dgrey, lx1 - 0.12, 0.1, z1 + 0.42, lx1, 5.4, z1 + 0.58, { collide: false, shadow: false });
      M.box(dgrey, lx0, 2.6, z1 + 0.42, lx1, 2.75, z1 + 0.56, { collide: false, shadow: false }); M.box(ylw, lx0 + 0.15, 0.1, z1 + 0.5, lx0 + 0.55, 1.2, z1 + 0.6, { collide: false, shadow: false });
    }
    // interior: floor stripes, overhead crane beam, strip lights, benches, lockers, tyres, drums, wall shelves
    const fl = (xa, za, xb, zb) => M.box(ylw, xa, 0.0, za, xb, 0.03, zb, { collide: false, shadow: false });
    fl(x0 + 1, z1 - 2.1, x1 - 1, z1 - 1.9); fl(x0 + 0.6, z0 + 1, x0 + 0.8, z1 - 1); fl(x1 - 0.8, z0 + 1, x1 - 0.6, z1 - 1);
    M.box(dgrey, x0 + 0.3, 6.2, cx - 0.2, x1 - 0.3, 6.55, cx + 0.2, { collide: false, shadow: false }); // crane runway beam (along x)
    M.box(mid, cx + 3, 5.6, cx * 0 + (z0 + z1) / 2 - 0.5, cx + 4.6, 6.2, (z0 + z1) / 2 + 0.5, { collide: false, shadow: false });
    const zm = (z0 + z1) / 2; M.box(dgrey, x0 + 0.3, 6.2, zm - 0.2, x1 - 0.3, 6.55, zm + 0.2, { collide: false, shadow: false });
    for (let zz = z0 + 2.5; zz < z1 - 1; zz += 4) for (const xx of [cx - 5, cx + 5]) M.box(lamp, xx - 1.2, 6.9, zz - 0.12, xx + 1.2, 7.0, zz + 0.12, { collide: false, shadow: false });
    if (!hiQ) return;
    // back wall: workbenches with vises + tool chests
    for (const xx of [x0 + 2.2, x1 - 5.2]) { M.box(wood, xx, 0, z0 + 0.35, xx + 3.0, 0.95, z0 + 1.15, { kind: 'wood' }); M.box(dgrey, xx + 0.3, 0.95, z0 + 0.45, xx + 0.55, 1.15, z0 + 0.75, { collide: false, shadow: false }); }
    for (const xx of [cx - 1.2, cx + 0.4]) M.box(flat(0x9b2f26, { r: 0.5, m: 0.4 }), xx, 0, z0 + 0.4, xx + 1.0, 1.25, z0 + 1.0, { kind: 'metal' });
    // side wall lockers + parts shelving (top-lit) near the back
    for (const [sx, dx] of [[x0 + 0.3, 0.9], [x1 - 1.2, 0.9]]) { M.box(flat(0x56604a, { r: 0.6, m: 0.4 }), sx, 0, z0 + 3.2, sx + dx, 2.0, z0 + 6.4, { kind: 'metal' }); }
    // tyre stack + oil drums + engine stand near the door side
    for (let i = 0; i < 4; i++) M.box(flat(0x141414), x1 - 2.1, i * 0.32, z1 - 5.6, x1 - 0.9, i * 0.32 + 0.3, z1 - 4.4, { collide: i === 0, kind: 'metal', shadow: false });
    M.box(flat(0x3a5b8a, { r: 0.5, m: 0.4 }), x0 + 1.0, 0, z1 - 4.2, x0 + 1.8, 1.0, z1 - 3.4, { kind: 'metal' }); M.box(flat(0x3a5b8a, { r: 0.5, m: 0.4 }), x0 + 1.9, 0, z1 - 4.2, x0 + 2.7, 1.0, z1 - 3.4, { kind: 'metal' });
    M.box(steel, x0 + 1.0, 0, z1 - 7.5, x0 + 2.4, 0.9, z1 - 6.3, { kind: 'metal' }); M.box(dgrey, x0 + 1.3, 0.9, z1 - 7.2, x0 + 2.1, 1.5, z1 - 6.6, { collide: false, shadow: false });
  };
  hangar(-33, -44, -13, -26); hangar(13, -44, 33, -26);

  // ---- parked jets (apron in front of the hangars, one inside the east hangar) and tanks (west hangar, motor pool)
  const only = tier === 0;
  placeJet(W, -23, -21, Math.PI / 2, { paint: 0x5d646c }, only); placeJet(W, 21, -21, -Math.PI / 2, { paint: 0x6b7360 }, only);
  placeJet(W, 23, -35.2, Math.PI, { paint: 0x4f555c }, only);
  placeTank(W, -19, -37, Math.PI / 2, { paint: 0x8f8458 }, only);
  placeTank(W, 41, -7, 0, { paint: 0x8f8458 }, only); placeTank(W, 43.4, -18.5, 0, { paint: 0x78805a }, only);

  // ---- control tower (east of the hangars): block, shaft, glazed cab, balcony, radar, beacon, antennas
  { const tx = 37, tz = -19, cd = flat(0xc9c4b6, { r: 0.85 }), cabG = AR && AR.glass ? AR.glass : flat(0x203040, { r: 0.1, m: 0.8 });
    M.box(conc, tx - 3, 0, tz - 3, tx + 3, 3.4, tz + 3, { kind: 'concrete', tile: 3 }); M.box(mid, tx - 3.15, 3.4, tz - 3.15, tx + 3.15, 3.65, tz + 3.15, { collide: false });
    M.box(cd, tx - 1.4, 3.65, tz - 1.4, tx + 1.4, 14.0, tz + 1.4, { kind: 'concrete', tile: 3 });
    if (hiQ) for (let y = 5; y < 13.5; y += 2.6) M.box(dgrey, tx - 1.45, y, tz - 0.5, tx + 1.45, y + 0.55, tz + 0.5, { collide: false, shadow: false }); // narrow slit windows through the shaft
    M.box(mid, tx - 3.1, 14.0, tz - 3.1, tx + 3.1, 14.3, tz + 3.1, { kind: 'metal' }); // balcony slab
    for (const [a, b2, c, d2] of [[-3.1, -3.1, 3.1, -3.0], [-3.1, 3.0, 3.1, 3.1], [-3.1, -3.1, -3.0, 3.1], [3.0, -3.1, 3.1, 3.1]]) M.box(steel, tx + a, 14.3, tz + b2, tx + c, 15.2, tz + d2, { collide: false, shadow: false });
    M.box(dgrey, tx - 2.4, 14.3, tz - 2.4, tx + 2.4, 14.5, tz + 2.4, { collide: false, shadow: false });
    // glazed cab: four glass walls on slim mullions, slab roof, sun visor
    const cy0 = 14.5, cy1 = 17.2, c = 2.3; for (const [gx, gz, gw, gd] of [[0, -c, 2 * c, 0.06], [0, c, 2 * c, 0.06], [-c, 0, 0.06, 2 * c], [c, 0, 0.06, 2 * c]]) M.add(cabG, new THREE.BoxGeometry(gw, cy1 - cy0, gd).translate(tx + gx, (cy0 + cy1) / 2, tz + gz), false);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.box(dgrey, tx + sx * c - 0.07, cy0, tz + sz * c - 0.07, tx + sx * c + 0.07, cy1, tz + sz * c + 0.07, { collide: false, shadow: false });
    M.box(mid, tx - 3.0, cy1, tz - 3.0, tx + 3.0, cy1 + 0.35, tz + 3.0, { kind: 'metal', collide: false }); M.box(lamp, tx - 1.2, cy0 + 0.05, tz - 1.2, tx + 1.2, cy0 + 0.1, tz + 1.2, { collide: false, shadow: false });
    M.box(dgrey, tx - 1.0, cy0, tz - 1.6, tx + 1.0, cy0 + 1.0, tz - 0.8, { collide: false, shadow: false }); // consoles
    collider(W, tx - 3.1, 14.0, tz - 3.1, tx + 3.1, 17.55, tz + 3.1, 'metal'); // the cab is solid (the walls are glass, bullets stop at the slab)
    // mast + beacon + antennas
    M.box(steel, tx - 0.08, cy1 + 0.35, tz - 0.08, tx + 0.08, cy1 + 3.4, tz + 0.08, { collide: false, shadow: false }); M.box(red, tx - 0.2, cy1 + 3.4, tz - 0.2, tx + 0.2, cy1 + 3.8, tz + 0.2, { collide: false, shadow: false });
    M.box(steel, tx + 2.2, cy1 + 0.35, tz + 2.2, tx + 2.28, cy1 + 2.4, tz + 2.28, { collide: false, shadow: false }); M.box(steel, tx - 2.2, cy1 + 0.35, tz - 2.2, tx - 2.12, cy1 + 1.9, tz - 2.12, { collide: false, shadow: false });
    // rotating radar (the one animated part: W.radar, spun from the game loop)
    const rad = new THREE.Group(), ant = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 0.12), flat(0x9aa0a4, { r: 0.5, m: 0.5 })); ant.position.set(0, 0.55, 0); rad.add(ant);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), dgrey); arm.position.set(0, 0.2, 0); rad.add(arm); rad.position.set(tx - 1.3, cy1 + 0.35 + 0.35, tz + 1.3); ant.castShadow = true; W.group.add(rad); W.radar = rad;
    // entrance: steel door + porch light, signboard, side steps
    M.box(dgrey, tx - 0.6, 0, tz + 3.0, tx + 0.6, 2.1, tz + 3.12, { collide: false, shadow: false }); M.box(lamp, tx - 0.15, 2.3, tz + 3.05, tx + 0.15, 2.45, tz + 3.2, { collide: false, shadow: false });
    // stairs up the front (beside the door) to the block roof so the player can climb onto it
    const steps = 9, rise = 3.4 / steps; for (let i = 0; i < steps; i++) M.box(wood, tx + 3.0, 0, tz - 2.4 + i * 0.46 - 0.0, tx + 4.2, rise * (i + 1), tz - 2.4 + i * 0.46 + 0.46, { kind: 'wood', tile: 1 });
    M.box(steel, tx + 3.0, 3.4, tz - 2.4, tx + 4.2, 3.55, tz + 2.9, { kind: 'metal' }); // landing connecting the stairs to the roof walkway
    M.box(wood, tx + 3.0, 3.55, tz + 2.8, tx + 4.2, 4.5, tz + 2.9, { collide: false, kind: 'wood', tile: 1 }); }
  // ---- runway + taxiway markings (alpha-textured decals) and edge lights
  { const pm = (tex, w, h, x, z, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.02, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; W.group.add(m); return m; };
    const rw = canvasTex(2048, 128, (x, w, h) => {
      x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(236,234,224,0.92)';
      for (let u = 150; u < w - 150; u += 128) x.fillRect(u, h / 2 - 3, 70, 6); // centreline dashes
      x.fillRect(10, 8, w - 20, 4); x.fillRect(10, h - 12, w - 20, 4); // edge lines
      for (const side of [0, 1]) for (let i = 0; i < 8; i++) { const yy = 14 + i * 13; if (side) x.fillRect(w - 110, yy, 80, 7); else x.fillRect(30, yy, 80, 7); } // threshold piano keys
      x.font = 'bold 48px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(w - 190, h / 2); x.rotate(Math.PI / 2); x.fillText('27', 0, 0); x.restore(); x.save(); x.translate(190, h / 2); x.rotate(-Math.PI / 2); x.fillText('09', 0, 0); x.restore();
    }, false); rw.anisotropy = 8; pm(rw, 92, 8, 0, 0, 0.03);
    const tw = canvasTex(128, 2048, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(223,181,38,0.9)'; for (let v = 40; v < h - 20; v += 96) x.fillRect(w / 2 - 3, v, 6, 56); x.fillRect(8, 0, 4, h); x.fillRect(w - 12, 0, 4, h); }, false); tw.anisotropy = 8; pm(tw, 10, 92, 0, 0, 0.026);
    // hold-short bars on the taxiway at each side of the runway
    for (const zz of [-6.1, 6.1]) M.box(ylw, -5, 0.0, zz - 0.3, 5, 0.035, zz + 0.3, { collide: false, shadow: false });
    for (let u = -44; u <= 44; u += 8) for (const sg of [-1, 1]) { if (Math.abs(u) < 6 && false) continue; M.box(sg > 0 ? white : blue, u - 0.12, 0, sg * 4.4 - 0.12, u + 0.12, 0.2, sg * 4.4 + 0.12, { collide: false, shadow: false }); }
    for (let v = -44; v <= 44; v += 8) for (const sg of [-1, 1]) if (Math.abs(v) > 6) M.box(blue, sg * 5.4 - 0.1, 0, v - 0.1, sg * 5.4 + 0.1, 0.18, v + 0.1, { collide: false, shadow: false }); }
  // ---- guard booth at the gate + warning signs on the fence + watchtower searchlights
  { const gx = 11, gz = 41.5;
    M.box(conc, gx, 0, gz, gx + 2.6, 2.6, gz + 2.6, { kind: 'concrete' }); M.box(mid, gx - 0.2, 2.6, gz - 0.2, gx + 2.8, 2.78, gz + 2.8, { collide: false });
    M.add(AR && AR.glass ? AR.glass : flat(0x203040), new THREE.BoxGeometry(1.6, 0.9, 0.05).translate(gx + 1.3, 1.7, gz - 0.02), false); M.box(red, gx + 0.1, 2.7, gz + 0.1, gx + 0.4, 2.95, gz + 0.4, { collide: false, shadow: false });
    const sg = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#c9201a'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(6, 6, w - 12, h - 12); x.fillStyle = '#c9201a'; x.fillRect(12, 12, w - 24, 34); x.fillStyle = '#fff'; x.font = 'bold 28px Arial'; x.textAlign = 'center'; x.fillText('RESTRICTED AREA', w / 2, 40); x.fillStyle = '#111'; x.font = 'bold 20px Arial'; x.fillText('AUTHORISED PERSONNEL', w / 2, 76); x.fillText('ONLY - DEADLY FORCE', w / 2, 102); }, false);
    const smat = new THREE.MeshStandardMaterial({ map: sg, roughness: 0.6, metalness: 0.2 });
    const sign = (x, z, ry) => { const g = new THREE.PlaneGeometry(2.0, 1.0); g.rotateY(ry); g.translate(x, 2.2, z); M.add(smat, g, false); };
    if (hiQ) for (const u of [-30, -10, 12, 32]) { sign(u, -46.1, 0); sign(u, 46.1, Math.PI); } if (hiQ) for (const u of [-24, 20]) { sign(-46.1, u, Math.PI / 2); sign(46.1, u, -Math.PI / 2); }
    if (hiQ) for (const [x, z, f] of [[-40, -40, 0.8], [40, -40, -0.8], [-40, 40, 2.3], [40, 40, -2.3]]) { // searchlight head + lens on each watchtower roof
      const b = new THREE.BoxGeometry(0.7, 0.5, 0.7); b.translate(x, 6.5, z); M.add(dgrey, b, false); M.box(lamp, x - 0.2, 6.35, z - 0.2, x + 0.2, 6.4, z + 0.2, { collide: false, shadow: false }); } }
  // ---- fuel bowser + tow tug near the hangar apron (cheap boxes, solid)
  if (hiQ) { const fx = -9, fz = -24; M.box(flat(0xb8b8b0, { r: 0.4, m: 0.6 }), fx - 1.2, 0.6, fz - 2.2, fx + 1.2, 2.6, fz + 1.4, { kind: 'metal' }); M.box(dgrey, fx - 1.2, 0.3, fz - 2.2, fx + 1.2, 0.6, fz + 2.2, { kind: 'metal' }); M.box(flat(0xd23a2a), fx - 1.25, 1.5, fz - 2.25, fx + 1.25, 1.8, fz + 1.45, { collide: false, shadow: false }); }
  // simple tier-0 trim: nothing else
  return W;
}
