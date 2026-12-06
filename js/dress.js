// v1.9 building dressing: the Poly Haven facade kits and the box houses are now dressed with the things real streets have:
// fire escapes, balconies, striped awnings and shop signs, downpipes, wall air-conditioners and utility boxes, roof plant (bulkheads, water tanks,
// vents, aerials, dishes); window frames / sills / shutters / iron grilles and arched doors on the desert houses; hangar pipework, floodlights,
// generators, propane, stacked crates and tents on the base. Everything is merged per material (a handful of draw calls); detail does not collide
// (bullets pass through awnings and rails) except the base furniture. Budgets: q 0 = LOW (awnings only), 1 = phones / MED, 2 = desktop HIGH / ULTRA.
import * as THREE from 'three';
import { Merge, canvasTex } from './maps.js';
import { Box } from './physics.js';

const TAU = Math.PI * 2;
const rng = (seed) => { let s = (seed * 9301 + 49297) % 233280; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };
let SIGN = null;
export const SIGNS = [['PHARMACY', '#1d6b4a', '#f2f2ea'], ['CAFE', '#3a2a22', '#f2d9a0'], ['PIZZA', '#a4261c', '#fff2cc'], ['MINI MARKET', '#1d3f6b', '#f2f2ea'], ['BARBER', '#222', '#f2f2ea'], ['HARDWARE', '#b0701c', '#1a1a1a'], ['BANK', '#26405a', '#e8d9a0'], ['DELI', '#6b1d2a', '#f2e6d0'],
  ['LAUNDRY', '#2a6b7a', '#f2f2ea'], ['BOOKS', '#3d3a2a', '#e8d9a0'], ['NOODLES', '#a4261c', '#f6e6a8'], ['PAWN', '#1a1a1a', '#e8c040'], ['BAKERY', '#d9b87a', '#4a2a14'], ['TAILOR', '#5a2a5a', '#f2e6f2'], ['ELECTRONICS', '#1a3a5a', '#7ad0ff'], ['HOTEL', '#4a1a1a', '#f2d9a0']];
export function signMat() {
  if (SIGN) return SIGN;
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d');
  SIGNS.forEach(([t, bg, fg], i) => { const cx = (i % 2) * 256, cy = Math.floor(i / 2) * 64; x.fillStyle = bg; x.fillRect(cx, cy, 256, 64); x.strokeStyle = fg; x.lineWidth = 2; x.strokeRect(cx + 4, cy + 4, 248, 56);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; let fs = 34; x.font = `bold ${fs}px "Arial Black", Impact, sans-serif`; while (x.measureText(t).width > 224 && fs > 12) { fs -= 2; x.font = `bold ${fs}px "Arial Black", Impact, sans-serif`; } x.fillText(t, cx + 128, cy + 34); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (SIGN = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0.1 }));
}
let AWN = null;
export function awningMats() {
  if (AWN) return AWN;
  const mk = (a, b) => { const t = canvasTex(64, 8, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? b : a; x.fillRect(i * 8, 0, 8, h); } }); t.repeat.set(2, 1); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, side: THREE.DoubleSide }); };
  return (AWN = [mk('#b33a2a', '#eee6d6'), mk('#2f5f8a', '#eee6d6'), mk('#3e6b45', '#e8e0c8'), mk('#c9a23a', '#3a2a1a'), mk('#222', '#d0c8b8')]);
}
// face frames for building(): start, direction along the face, outward normal, rotation about y
export function frames(x0, z0, x1, z1) {
  return [
    { sx: x0, sz: z1, dx: 1, dz: 0, nx: 0, nz: 1, rot: 0, len: x1 - x0, plane: z1, ax: 'z', sgn: 1 },
    { sx: x1, sz: z0, dx: -1, dz: 0, nx: 0, nz: -1, rot: Math.PI, len: x1 - x0, plane: z0, ax: 'z', sgn: -1 },
    { sx: x1, sz: z1, dx: 0, dz: -1, nx: 1, nz: 0, rot: Math.PI / 2, len: z1 - z0, plane: x1, ax: 'x', sgn: 1 },
    { sx: x0, sz: z0, dx: 0, dz: 1, nx: -1, nz: 0, rot: -Math.PI / 2, len: z1 - z0, plane: x0, ax: 'x', sgn: -1 },
  ];
}
export class Dress {
  constructor(W) {
    this.W = W; this.M = new Merge(W); this.q = W.lowShadow ? 0 : W.lite ? 1 : 2;
    this.steel = new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.55, metalness: 0.65 });
    this.rust = new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.8, metalness: 0.5 });
    this.conc = new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.95 });
    this.dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
    this.white = new THREE.MeshStandardMaterial({ color: 0xd6d4cc, roughness: 0.7 });
    this.pipe = new THREE.MeshStandardMaterial({ color: 0x3c3f42, roughness: 0.6, metalness: 0.6 });
    this.tank = new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: 0.75, metalness: 0.3 });
  }
  // a box on a face frame: u along the face, out from the wall, y bottom; optional tilt about the face axis (x) / along the normal (z)
  fb(F, u, y, out, w, h, d, mat, { rx = 0, rz = 0, shadow = false } = {}) {
    const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.rotateY(F.rot);
    g.translate(F.sx + F.dx * u + F.nx * out, y + h / 2, F.sz + F.dz * u + F.nz * out); this.M.add(mat, g, shadow); return g;
  }
  // vertical cylinder on a face
  fcyl(F, u, y, out, r, h, mat, seg = 6) { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(F.sx + F.dx * u + F.nx * out, y + h / 2, F.sz + F.dz * u + F.nz * out); this.M.add(mat, g, false); }
  cyl(x, y, z, r, h, mat, seg = 8, shadow = false) { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(x, y + h / 2, z); this.M.add(mat, g, shadow); }
  box(x, y, z, w, h, d, mat, rotY = 0, shadow = false) { const g = new THREE.BoxGeometry(w, h, d); if (rotY) g.rotateY(rotY); g.translate(x, y + h / 2, z); this.M.add(mat, g, shadow); }
  flush() { this.M.flush(); }

  // ------------------------------------------------------------------ city
  fireEscape(F, u, floors, flip) {
    const Wd = 3.0, Dp = 1.05, steel = this.steel, top = floors;
    for (let fl = 1; fl <= top; fl++) {
      const yd = fl * 3 + 0.5;
      this.fb(F, u, yd - 0.06, Dp / 2, Wd, 0.06, Dp, steel);                       // deck
      this.fb(F, u, yd + 1.0, Dp, Wd, 0.05, 0.05, steel); this.fb(F, u, yd + 0.5, Dp, Wd, 0.03, 0.03, steel);  // front rails
      for (const s of [-1, 1]) { this.fb(F, u + s * (Wd / 2 - 0.02), yd + 1.0, Dp / 2, 0.05, 0.05, Dp, steel); this.fb(F, u + s * (Wd / 2 - 0.02), yd + 0.5, Dp / 2, 0.03, 0.03, Dp, steel); this.fb(F, u + s * (Wd / 2 - 0.02), yd, Dp, 0.05, 1.0, 0.05, steel); }
      this.fb(F, u, yd, Dp - 0.02, 0.05, 1.0, 0.05, steel);
      if (this.q > 1) for (const s of [-1, 1]) this.fb(F, u + s * (Wd / 2 - 0.15), yd - 0.62, Dp * 0.5, 0.05, 0.05, Dp * 1.05, steel, { rx: s > 0 ? 0.0 : 0.0 }); // support angles
      // stairs down to the level below (zig-zag, under the deck slot)
      if (fl > 1) {
        const sdir = ((fl + (flip ? 1 : 0)) % 2) ? 1 : -1, run = 2.2, drop = 3.0, uA = u - sdir * run / 2, uB = u + sdir * run / 2, L = Math.hypot(run, drop), th = Math.atan2(-drop, sdir * run);
        for (const so of [0.18, 0.86]) { const g = new THREE.BoxGeometry(L, 0.14, 0.05); g.rotateZ(th); g.rotateY(F.rot); g.translate(F.sx + F.dx * u + F.nx * so, yd - drop / 2 - 0.07, F.sz + F.dz * u + F.nz * so); this.M.add(steel, g, false); }
        for (let i = 0; i < 10; i++) { const t = (i + 0.5) / 10; this.fb(F, uA + t * (uB - uA), yd - 0.12 - t * drop, 0.52, 0.28, 0.035, 0.7, steel); }
      }
    }
    // drop ladder from the lowest deck
    for (const s of [-1, 1]) this.fb(F, u + 1.0 + s * 0.2, 2.5, Dp - 0.05, 0.04, 1.6, 0.04, steel);
    for (let y = 2.6; y < 4.0; y += 0.3) this.fb(F, u + 1.0, y, Dp - 0.05, 0.4, 0.03, 0.03, steel);
  }
  balcony(F, u, fl, mat) {
    const y = fl * 3 + 0.02, w = 2.1, d = 0.85;
    this.fb(F, u, y, d / 2 + 0.05, w, 0.12, d, this.conc); this.fb(F, u, y + 1.0, d + 0.05, w, 0.05, 0.05, mat);
    for (const s of [-1, 1]) { this.fb(F, u + s * (w / 2 - 0.03), y + 1.0, d / 2 + 0.05, 0.05, 0.05, d, mat); this.fb(F, u + s * (w / 2 - 0.03), y + 0.12, d + 0.05, 0.04, 0.9, 0.04, mat); }
    if (this.q > 1) for (let i = -4; i <= 4; i++) this.fb(F, u + i * 0.22, y + 0.12, d + 0.05, 0.025, 0.9, 0.025, mat);
    this.fb(F, u, y - 0.35, 0.2, 0.2, 0.35, 0.3, this.conc, { rx: 0 });
  }
  awning(F, u, w, mat, sign, blade) {
    const g = new THREE.BoxGeometry(w, 0.04, 1.25); g.rotateX(0.38); g.rotateY(F.rot); g.translate(F.sx + F.dx * u + F.nx * 0.62, 2.78, F.sz + F.dz * u + F.nz * 0.62); this.M.add(mat, g, false);
    this.fb(F, u, 2.38, 1.17, w, 0.22, 0.03, mat);                                      // valance
    for (const s of [-1, 1]) this.fb(F, u + s * (w / 2 - 0.03), 2.4, 1.0, 0.02, 0.02, 1.0, this.steel); // frame
    const sm = signMat(), sg = new THREE.BoxGeometry(w * 0.9, 0.55, 0.1), uv = sg.attributes.uv, c = sign % 2, r = Math.floor(sign / 2);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (c * 256 + uv.getX(i) * 256) / 512, 1 - (r * 64 + (1 - uv.getY(i)) * 64) / 512);
    sg.rotateY(F.rot); sg.translate(F.sx + F.dx * u + F.nx * 0.12, 3.05 + 0.28, F.sz + F.dz * u + F.nz * 0.12); this.M.add(sm, sg, false);
    if (blade) { const bg = new THREE.BoxGeometry(0.1, 0.55, 0.9), bu = bg.attributes.uv; for (let i = 0; i < bu.count; i++) bu.setXY(i, (c * 256 + bu.getX(i) * 256) / 512, 1 - (r * 64 + (1 - bu.getY(i)) * 64) / 512); bg.rotateY(F.rot); bg.translate(F.sx + F.dx * (u + w / 2 + 0.2) + F.nx * 0.55, 3.6, F.sz + F.dz * (u + w / 2 + 0.2) + F.nz * 0.55); this.M.add(sm, bg, false); this.fb(F, u + w / 2 + 0.2, 3.9, 0.55, 0.04, 0.04, 0.9, this.steel); }
  }
  downpipe(F, u, H) { this.fcyl(F, u, 0.05, 0.07, 0.045, H - 0.4, this.pipe, 6); for (let y = 0.8; y < H - 0.5; y += 2.2) this.fb(F, u, y, 0.07, 0.11, 0.07, 0.07, this.steel); this.fb(F, u, H - 0.35, 0.16, 0.18, 0.28, 0.3, this.pipe); }
  roof(b, rnd) {
    const { x0, z0, x1, z1, H } = b, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, y = H - 0.05;
    // stair / lift bulkhead with door
    const bx = x0 + 2 + rnd() * (w - 8), bz = z0 + 2 + rnd() * (d - 8);
    this.box(bx + 1.4, y, bz + 1.2, 2.8, 2.5, 2.4, this.conc, 0, true); this.box(bx + 1.4, y + 2.5, bz + 1.2, 3.0, 0.15, 2.6, this.white);
    this.box(bx + 1.4, y, bz + 2.42, 0.95, 2.0, 0.05, this.steel);
    // water tank on a stand
    const tx = x0 + 2.5 + rnd() * (w - 5), tz = z0 + 2.5 + rnd() * (d - 5);
    if (Math.hypot(tx - (bx + 1.4), tz - (bz + 1.2)) > 3.2) { for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.box(tx + lx * 0.9, y, tz + lz * 0.9, 0.12, 1.6, 0.12, this.steel); this.cyl(tx, y + 1.6, tz, 1.25, 2.2, this.tank, 14, true); const cone = new THREE.ConeGeometry(1.3, 0.6, 14); cone.translate(tx, y + 3.8 + 0.3, tz); this.M.add(this.tank, cone, true); }
    // vents, aerials, dish
    for (let i = 0; i < 3; i++) { const vx = x0 + 1.5 + rnd() * (w - 3), vz = z0 + 1.5 + rnd() * (d - 3); this.cyl(vx, y, vz, 0.22, 0.7, this.pipe, 8); this.cyl(vx, y + 0.7, vz, 0.34, 0.06, this.steel, 8); }
    const ax = x1 - 2 - rnd() * 2, az = z1 - 2 - rnd() * 2; this.cyl(ax, y, az, 0.03, 5, this.steel, 4); for (const hh of [3.2, 4.0, 4.7]) this.box(ax, y + hh, az, 1.2 - (hh - 3) * 0.3, 0.025, 0.025, this.steel, 0.6);
    if (this.q > 1 && rnd() > 0.4) { const g = new THREE.SphereGeometry(0.5, 10, 5, 0, TAU, 0, Math.PI / 2.4); g.rotateX(-1.1); g.translate(x0 + 2 + rnd() * 3, y + 1.0, z1 - 1.5); this.M.add(this.white, g, false); }
    const cp = 0.14; for (const [a0, a1, b0, b1] of [[x0, x1, z0, z0 + cp], [x0, x1, z1 - cp, z1], [x0, x0 + cp, z0, z1], [x1 - cp, x1, z0, z1]]) this.box((a0 + a1) / 2, H - 0.02, (b0 + b1) / 2, a1 - a0, 0.22, b1 - b0, this.conc);
    // rooftop AC units (Poly Haven instanced kit)
    const n = this.q > 1 ? 2 + ((rnd() * 3) | 0) : 1; for (let i = 0; i < n; i++) this.W.prop('exterior_aircon_unit', '.', x0 + 2 + rnd() * (w - 4), z0 + 2 + rnd() * (d - 4), rnd() * TAU, { y: H - 0.05, collide: false, shadow: false });
  }
  // visible inner faces only (not the outside of the perimeter ring, not shared walls)
  visible(b, F, all) { if (Math.abs(F.plane) > 46.5) return false; const lo = F.ax === 'z' ? b.x0 : b.z0, hi = F.ax === 'z' ? b.x1 : b.z1; let cov = 0;
    for (const o of all) { if (o === b) continue; const ps = F.ax === 'z' ? (F.sgn > 0 ? o.z0 : o.z1) : (F.sgn > 0 ? o.x0 : o.x1), olo = F.ax === 'z' ? o.x0 : o.z0, ohi = F.ax === 'z' ? o.x1 : o.z1; if (Math.abs(ps - F.plane) < 0.6) cov += Math.max(0, Math.min(hi, ohi) - Math.max(lo, olo)); } return cov < (hi - lo) * 0.8; }
  city() { // v2.0: storefront awnings follow the shop fronts modelled by arch.js (b.info); fire escapes / balconies / AC / roof plant on top
    const W = this.W, all = W.buildings, bl = all.filter(b => b.c && !b.enterable); let seed = 1;
    for (const b of bl) {
      const rnd = rng(seed++ * 31 + 7), fls = b.floors, steelM = this.steel; let fe = false;
      if (this.q > 0) this.roof(b, rnd);
      frames(b.x0, b.z0, b.x1, b.z1).forEach((F, fi) => {
        if (!this.visible(b, F, all)) return;
        const L = F.len, aw = awningMats(), fInfo = b.info && b.info.stores.find(s => s.fi === fi);
        // storefront awnings + signs over the modelled shop fronts
        if (fInfo) for (const st of fInfo.stores) if (rnd() > 0.15) this.awning(F, st.u, Math.min(st.w * 0.98, 3.4), aw[(rnd() * aw.length) | 0], (rnd() * SIGNS.length) | 0, rnd() > 0.55);
        if (this.q > 0 && fls >= 2) {
          if (!fe && b.style !== 'office' && rnd() > 0.35 && L > 12) { this.fireEscape(F, L * (0.35 + rnd() * 0.3), Math.min(fls, this.q > 1 ? 5 : 3), rnd() > 0.5); fe = true; }
          else if (b.style === 'stucco' || b.style === 'tenement') for (let u = 4.5; u < L - 3; u += 3.2) for (let fl = 1; fl < Math.min(fls, this.q > 1 ? 4 : 2); fl++) if (rnd() > 0.88) this.balcony(F, u, fl, steelM);
          if (this.q > 1) for (let i = 0; i < 4; i++) { const u = 2 + rnd() * (L - 4), fl = 1 + ((rnd() * Math.max(1, fls - 1)) | 0); if (rnd() > 0.6) { const x = F.sx + F.dx * u + F.nx * 0.32, z = F.sz + F.dz * u + F.nz * 0.32; W.prop('exterior_aircon_unit', '.', x, z, F.rot, { y: fl * 3 + 0.3, collide: false, shadow: false }); } }
        }
        this.downpipe(F, 0.3, b.H);
        if (this.q > 0) for (let i = 0; i < 2; i++) { const u = 2 + rnd() * (L - 4), x = F.sx + F.dx * u + F.nx * 0.3, z = F.sz + F.dz * u + F.nz * 0.3; W.prop(rnd() > 0.5 ? 'utility_box_01' : 'utility_box_02', '.', x, z, F.rot, { y: 0.15, collide: false, shadow: false }); }
      });
    }
    this.flush();
  }

  // ------------------------------------------------------------------ desert (called per house from maps.js)
  desertHouse(x0, z0, x1, z1, h, o, mats) {
    const { woodDk, trim, shutters, dark } = mats, rnd = rng(((x0 * 7 + z1 * 3) | 0) + 11), lite = this.q < 2;
    const faces = [['x', z1, 1, x0, x1], ['x', z0, -1, x0, x1], ['z', x1, 1, z0, z1], ['z', x0, -1, z0, z1]];
    faces.forEach(([ax, f, sgn, a0, a1], fi) => {
      const L = a1 - a0, n = Math.max(1, Math.floor(L / 3.2));
      for (let i = 0; i < n; i++) {
        const c = a0 + (i + 0.5) * L / n, door = fi === (o.door ?? 0) && i === (n / 2 | 0);
        const rows = door ? [[0, 2.2, 0.62]] : [[1.4, 2.3, 0.45]]; if (h > 4.6) rows.push([4.2, 5.1, 0.45]);
        for (const [y0, y1, hw] of rows) {
          const B = (a, b, yy0, yy1, o0, o1, m) => { const lo = Math.min(o0, o1), hi = Math.max(o0, o1); if (ax === 'x') this.M.box(m, a, yy0, f + lo, b, yy1, f + hi, { collide: false, shadow: false }); else this.M.box(m, f + lo, yy0, a, f + hi, yy1, b, { collide: false, shadow: false }); };
          const o1 = 0.1 * sgn, o2 = 0.06 * sgn;
          B(c - hw - 0.1, c - hw, y0, y1 + 0.1, 0, o1, trim); B(c + hw, c + hw + 0.1, y0, y1 + 0.1, 0, o1, trim); // jambs
          B(c - hw - 0.14, c + hw + 0.14, y1, y1 + 0.14, 0, o1 * 1.3, trim);                                       // lintel
          if (door) { B(c - hw + 0.04, c + hw - 0.04, 0.0, y1 - 0.04, o2 * 0.2, o2 * 0.8, woodDk); B(c - 0.02, c + 0.02, 0, y1 - 0.04, o2 * 0.8, o2 * 1.2, dark); B(c + hw - 0.25, c + hw - 0.18, 1.0, 1.1, o2, o2 * 2, mats.brass); B(c - hw - 0.2, c + hw + 0.2, 0, 0.1, 0, o1 * 3, trim); }
          else { B(c - hw - 0.18, c + hw + 0.18, y0 - 0.1, y0, 0, o1 * 2, trim);                                  // sill
            if (!lite) for (let k = -2; k <= 2; k++) B(c + k * hw * 0.4 - 0.012, c + k * hw * 0.4 + 0.012, y0, y1, o1, o1 + 0.03 * sgn, mats.iron); // grille bars
            if (!lite) B(c - hw, c + hw, (y0 + y1) / 2 - 0.012, (y0 + y1) / 2 + 0.012, o1, o1 + 0.03 * sgn, mats.iron);
            if (rnd() > 0.3) { const sm = shutters[(rnd() * shutters.length) | 0]; B(c - hw - 0.1 - 0.34, c - hw - 0.1, y0, y1, o1, o1 + 0.04 * sgn, sm); B(c + hw + 0.1, c + hw + 0.1 + 0.34, y0, y1, o1, o1 + 0.04 * sgn, sm); } }
        }
      }
    });
    // rooftop life: water tank, dish, aerial, drainage scuppers
    const cx = (x0 + x1) / 2 + (rnd() - 0.5) * 2, cz = (z0 + z1) / 2 + (rnd() - 0.5) * 2, W = x1 - x0, D = z1 - z0;
    if (W > 5 && D > 5) { for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.box(cx + lx * 0.5, h + 0.55, cz + lz * 0.5, 0.08, 0.7, 0.08, this.steel); this.cyl(cx, h + 1.25, cz, 0.75, 1.1, mats.tank || this.tank, 12, true); if (!lite) { this.cyl(cx, h + 2.35, cz, 0.12, 0.1, this.steel, 6); } }
    if (!lite && rnd() > 0.4) { const g = new THREE.SphereGeometry(0.4, 10, 5, 0, TAU, 0, Math.PI / 2.3); g.rotateX(-1.0); g.translate(x1 - 1.2, h + 1.0, z0 + 1.2); this.M.add(this.white, g, false); this.cyl(x1 - 1.2, h + 0.55, z0 + 1.25, 0.02, 0.7, this.steel, 4); }
    this.cyl(x0 + 1, h + 0.55, z0 + 1, 0.025, 3.2, this.steel, 4);
    if (!lite) { const g = new THREE.BoxGeometry(0.2, 0.2, 0.5); g.translate((x0 + x1) / 2, h + 0.4, z1 + 0.05); this.M.add(trim, g, false); }
  }

  desertRoof(x0, z0, x1, z1, h, mats) {
    const { trim } = mats, rnd = rng(((x0 * 7 + z1 * 3) | 0) + 11), lite = this.q < 2;
    // rooftop life: water tank, dish, aerial, drainage scuppers
    const cx = (x0 + x1) / 2 + (rnd() - 0.5) * 2, cz = (z0 + z1) / 2 + (rnd() - 0.5) * 2, W = x1 - x0, D = z1 - z0;
    if (W > 5 && D > 5) { for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.box(cx + lx * 0.5, h + 0.55, cz + lz * 0.5, 0.08, 0.7, 0.08, this.steel); this.cyl(cx, h + 1.25, cz, 0.75, 1.1, mats.tank || this.tank, 12, true); if (!lite) { this.cyl(cx, h + 2.35, cz, 0.12, 0.1, this.steel, 6); } }
    if (!lite && rnd() > 0.4) { const g = new THREE.SphereGeometry(0.4, 10, 5, 0, TAU, 0, Math.PI / 2.3); g.rotateX(-1.0); g.translate(x1 - 1.2, h + 1.0, z0 + 1.2); this.M.add(this.white, g, false); this.cyl(x1 - 1.2, h + 0.55, z0 + 1.25, 0.02, 0.7, this.steel, 4); }
    this.cyl(x0 + 1, h + 0.55, z0 + 1, 0.025, 3.2, this.steel, 4);
    if (!lite) { const g = new THREE.BoxGeometry(0.2, 0.2, 0.5); g.translate((x0 + x1) / 2, h + 0.4, z1 + 0.05); this.M.add(trim, g, false); }
  }

  // ------------------------------------------------------------------ base
  base() {
    const W = this.W, q = this.q, olive = new THREE.MeshStandardMaterial({ color: 0x5f6b47, roughness: 0.9 }), sand = new THREE.MeshStandardMaterial({ color: 0x9d8f6a, roughness: 0.95, side: THREE.DoubleSide }), canvas = new THREE.MeshStandardMaterial({ color: 0x6a7048, roughness: 1, side: THREE.DoubleSide });
    // hangar pipework + ducts on the back walls, wall lamps, signs
    const hang = [[-33, -44, -13, -26, 'HANGAR 1'], [13, -44, 33, -26, 'HANGAR 2']];
    for (const [x0, z0, x1, z1, label] of hang) {
      const cx = (x0 + x1) / 2; if (q > 0) { for (const [yy, rr] of [[1.4, 0.16], [2.0, 0.1], [2.5, 0.1], [5.9, 0.14]]) { const g = new THREE.CylinderGeometry(rr, rr, x1 - x0 - 1, 8); g.rotateZ(Math.PI / 2); g.translate(cx, yy, z0 + 0.45); this.M.add(this.pipe, g, false); for (let x = x0 + 1.5; x < x1 - 1; x += 3) this.box(x, yy - 0.2, z0 + 0.37, 0.08, 0.2, 0.1, this.steel); }
        this.box(cx - 5, 3.4, z0 + 0.7, 3.0, 0.8, 0.8, this.pipe); this.box(cx + 4, 3.4, z0 + 0.7, 3.0, 0.8, 0.8, this.pipe); }
      for (const x of [x0 + 3, x1 - 3]) this.box(x, 5.0, z0 + 0.4, 0.5, 0.35, 0.2, this.steel);
      const sg = new THREE.BoxGeometry(5, 0.9, 0.12); const cv = document.createElement('canvas'); cv.width = 256; cv.height = 48; const cx2 = cv.getContext('2d'); cx2.fillStyle = '#d9d2b8'; cx2.fillRect(0, 0, 256, 48); cx2.fillStyle = '#222'; cx2.font = 'bold 34px "Arial Black", Impact, sans-serif'; cx2.textAlign = 'center'; cx2.textBaseline = 'middle'; cx2.fillText(label, 128, 26);
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; sg.translate(cx, 6.6, z1 + 0.12); this.M.add(new THREE.MeshStandardMaterial({ map: tx, roughness: 0.7 }), sg, false);
      if (q > 0) for (const x of [x0 - 0.3, x1 + 0.3]) this.cyl(x, 0, z1 - 0.8, 0.05, 6.5, this.steel, 5);
    }
    // floodlight masts around the yard
    const flood = (x, z, face) => { this.cyl(x, 0, z, 0.1, 8.2, this.steel, 6, true); this.box(x, 8.1, z, 1.6, 0.5, 0.5, this.steel, face); const g = new THREE.BoxGeometry(1.5, 0.35, 0.05); g.rotateY(face); g.translate(x + Math.sin(face) * 0.3, 8.35, z + Math.cos(face) * 0.3); this.M.add(new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 0.9 }), g, false); W.boxes.push(new Box(new THREE.Vector3(x - 0.14, 0, z - 0.14), new THREE.Vector3(x + 0.14, 8, z + 0.14), 'metal')); };
    for (const [x, z, f] of [[-8, -20, 0], [8, -20, 0], [-8, 10, Math.PI], [24, 8, -Math.PI / 2], [-26, 8, Math.PI / 2], [0, 40, Math.PI]]) flood(x, z, f);
    // generators, propane, stacked military crates, tents (Poly Haven CC0 props, instanced) + canvas tents
    for (const [x, z, r] of [[-20, -8.5, 0.2], [-27, 12, 1.6], [30, 12, 0], [38, -10, 1.2]]) W.prop('portable_generator', '.', x, z, r, { kind: 'metal' });
    for (const [x, z] of [[-19, -8.6], [-26.3, 12.4], [31.1, 12.3], [37, -9.4], [14, -28.8]]) W.prop('propane_tank', '.', x, z, 0, { kind: 'metal' });
    for (const [x, z, r, y] of [[16, -31, 0.2, 0], [16.4, -31.1, -0.1, 0.46], [-9, -32, 1.4, 0], [-9, -31.4, 1.5, 0.46], [26, -14, 0.3, 0], [41, 22, 0.1, 0], [41.2, 22, 0.15, 0.46], [-14, 28, 2.1, 0], [-14.1, 28, 2.0, 0.46], [-14, 28, 2.2, 0.92]]) W.prop('wooden_military_crate', '.', x, z, r, { y, kind: 'wood' });
    for (const [x, z, r] of [[-14, 14, 0.1], [-42, -22, 1.5]]) { const L = 5, Wd = 3.4, hh = 2.3; // pyramid tent with a collider
      const g = new THREE.BufferGeometry(); const v = [[-Wd / 2, 0, -L / 2], [Wd / 2, 0, -L / 2], [Wd / 2, 0, L / 2], [-Wd / 2, 0, L / 2], [0, hh, -L / 2], [0, hh, L / 2]]; const idx = [0, 1, 4, 2, 3, 5, 3, 0, 4, 3, 4, 5, 1, 2, 5, 1, 5, 4];
      g.setAttribute('position', new THREE.Float32BufferAttribute(idx.flatMap(i => v[i]), 3)); g.computeVertexNormals(); g.rotateY(r); g.translate(x, 0, z); this.M.add(canvas, g, true);
      const ex = Math.abs(Math.cos(r)) * Wd / 2 + Math.abs(Math.sin(r)) * L / 2, ez = Math.abs(Math.sin(r)) * Wd / 2 + Math.abs(Math.cos(r)) * L / 2; W.boxes.push(new Box(new THREE.Vector3(x - ex * 0.7, 0, z - ez * 0.7), new THREE.Vector3(x + ex * 0.7, 1.7, z + ez * 0.7), 'wood')); }
    // windsock + radio dish
    this.cyl(-6, 0, 38, 0.05, 6, this.steel, 5); const ws = new THREE.ConeGeometry(0.28, 1.3, 8, 1, true); ws.rotateZ(-Math.PI / 2); ws.translate(-5.2, 5.7, 38); this.M.add(new THREE.MeshStandardMaterial({ color: 0xe0642a, roughness: 0.9, side: THREE.DoubleSide }), ws, false);
    if (q > 0) { const dsh = new THREE.SphereGeometry(1.5, 14, 6, 0, TAU, 0, Math.PI / 2.6); dsh.rotateX(-1.2); dsh.translate(30, 6.4, -50); this.M.add(this.white, dsh, true); }
    this.flush();
  }
  // far compound towers (Poly Haven modular_fort_01, CC0) at the four outer corners of the desert town
  towers() { if (!this.W.kits.fort_tower) return; for (const [x, z, r] of [[-54, -54, 0.3], [54, -54, 1.2], [-54, 54, 2.4], [54, 54, 3.7]]) this.W.prop('fort_tower', '.', x, z, r, { collide: false, kind: 'concrete', scale: 0.55 }); }
}
