// v2.0 architecture: every building (city blocks, enterable shells, desert houses, military base) is generated here instead of
// the Poly Haven facade kits. Walls are extruded from a 2D outline with real window / door / arch openings, so reveals have true depth;
// openings get recessed frames, mullions, glass, sills, lintels, curtains; ground floors get storefronts / doors / roller doors;
// cornices, belt courses, plinths, parapets with coping and gravel roofs finish the silhouette. Textures: ambientCG (CC0) PBR sets.
// Geometry is merged per material per building (frustum + distance culled); detail uses one vertex-coloured material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Box } from './physics.js';
import { frames } from './dress.js';

const TAU = Math.PI * 2, FH = 3;
export const rng = (seed) => { let s = (seed * 9301 + 49297) % 233280; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };
const pick = (r, a) => a[(r() * a.length) | 0];

export const STYLES = {
  tenement: { wall: 'acg_brick_red', colors: [0xffffff, 0xe6c9b8, 0xd2a898, 0xf0d8c8], tile: 1.2, norm: 1.1, trim: 0xdcd3c0, frame: 0xf0eee6, pitch: 3.2, ww: 1.1, wh: 1.7, sill: 0.9, cornice: 2, belt: true, ground: 'shops', par: 0.8, margin: 1.5 },
  oldbrick: { wall: 'acg_brick_old', colors: [0xffffff, 0xe8d8d0], tile: 1.2, norm: 1.2, trim: 0xc9c0b0, frame: 0x2c2e30, pitch: 3.0, ww: 1.0, wh: 1.6, sill: 0.95, cornice: 1, belt: true, ground: 'shops', par: 0.9, margin: 1.4, arch: true },
  stucco: { wall: 'acg_plaster', colors: [0xf2e2c4, 0xe9c9a0, 0xd8e0d0, 0xe6c3b8, 0xc9d6e2], tile: 3, norm: 1.2, trim: 0xf6f2e8, frame: 0x34414c, pitch: 3.4, ww: 1.2, wh: 1.65, sill: 0.95, cornice: 2, belt: true, ground: 'shops', par: 0.7, margin: 1.6, shutters: true },
  office: { wall: 'acg_concrete', colors: [0xf0f0f0, 0xd6dade, 0xe6e0d2], tile: 3, norm: 1.0, trim: 0x90949a, frame: 0x1f2428, pitch: 2.7, ww: 2.1, wh: 1.55, sill: 0.95, cornice: 0, belt: true, ground: 'lobby', par: 0.55, margin: 1.2, ribbon: true },
  warehouse: { wall: 'acg_brick_old', colors: [0xcfc2b6, 0xbfb0a4], tile: 1.2, norm: 1.2, trim: 0x8e8a82, frame: 0x30363a, pitch: 4.2, ww: 1.7, wh: 1.15, sill: 1.9, cornice: 0, belt: false, ground: 'garage', par: 0.6, margin: 2.0 },
  adobe: { wall: 'acg_plaster', colors: [0xe6c996, 0xd8b684, 0xefd7aa, 0xcfaa78], tile: 3, norm: 1.5, trim: 0xf2e6c8, frame: 0x4a3322, pitch: 3.1, ww: 0.95, wh: 1.35, sill: 1.15, cornice: 0, belt: false, ground: 'adobe', par: 0.5, margin: 1.3, arch: true, shutters: true, beams: true },
  military: { wall: 'acg_concrete', colors: [0xbab59a, 0xa9ad95, 0xc6c1a8], tile: 3, norm: 1.0, trim: 0x77766a, frame: 0x2f3328, pitch: 3.6, ww: 1.2, wh: 1.0, sill: 1.35, cornice: 0, belt: false, ground: 'military', par: 0.55, margin: 1.6 },
};

class Bag { // per-building merged geometry by material
  constructor() { this.m = new Map(); }
  add(mat, g, shadow = true) { if (mat.vertexColors && !g.attributes.color) colorize(g, 0xffffff); const k = mat.uuid + (shadow ? 's' : 'n'); if (!this.m.has(k)) this.m.set(k, { mat, shadow, list: [] }); this.m.get(k).list.push(g); }
  flush(W, merged = true) {
    const out = [];
    for (const { mat, shadow, list } of this.m.values()) {
      const g = mergeGeometries(list.map(q => (q.index ? q.toNonIndexed() : q)), false); list.forEach(q => q.dispose());
      if (!g) continue; g.computeBoundingSphere(); const me = new THREE.Mesh(g, mat); me.castShadow = shadow; me.receiveShadow = true; me.userData.merged = merged; W.group.add(me); W.meshes.push(me); out.push(me);
    }
    this.m.clear(); return out;
  }
}
function colorize(g, hex) { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }

export class Arch {
  constructor(W) {
    this.W = W; this.q = W.lowShadow ? 0 : W.lite ? 1 : 2; this.mats = {};
    const m = W.archMats = W.archMats || {};
    this.detail = m.detail = m.detail || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 });
    this.glass = m.glass = m.glass || new THREE.MeshStandardMaterial({ color: 0x27323d, roughness: 0.06, metalness: 0.55, envMapIntensity: 1.5 });
    this.core = m.core = m.core || new THREE.MeshStandardMaterial({ color: 0x2b2a2c, roughness: 1 });
    this.roofMat = m.roofMat = m.roofMat || W.pbr('acg_gravel', { color: 0x9a9690, normal: 1 });
    this.baseMat = (set, color) => W.pbr(set, { color, normal: 1, roughness: 1 });
  }
  wallMat(S, color) { return this.W.pbr(S.wall, { color, normal: S.norm, roughness: 1, env: 1.0 }); }

  // ---- low-level helpers
  fb(bag, F, u0, u1, y0, y1, o0, o1, color, shadow = false, mat = this.detail) { // box on a face: u along the face, o along the outward normal (0 = wall plane)
    if (u1 - u0 < 0.002 || y1 - y0 < 0.002) return;
    const xa = F.sx + F.dx * u0 + F.nx * o0, za = F.sz + F.dz * u0 + F.nz * o0, xb = F.sx + F.dx * u1 + F.nx * o1, zb = F.sz + F.dz * u1 + F.nz * o1;
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), z0 = Math.min(za, zb), z1 = Math.max(za, zb);
    const w = Math.max(0.004, x1 - x0), d = Math.max(0.004, z1 - z0), g = new THREE.BoxGeometry(w, y1 - y0, d); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (mat.vertexColors) colorize(g, color); else { const uv = g.attributes.uv, dm = [[d, y1 - y0], [d, y1 - y0], [w, d], [w, d], [w, y1 - y0], [w, y1 - y0]], T = 1.5; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dm[f][0] / T, uv.getY(i) * dm[f][1] / T); } }
    bag.add(mat, g, shadow);
  }
  panel(bag, F, mat, uA, uB, y0, y1, ops, depth, zOuter, tile, off, glowAttr) {
    const s = new THREE.Shape(); s.moveTo(uA, y0); s.lineTo(uB, y0); s.lineTo(uB, y1); s.lineTo(uA, y1); s.closePath();
    for (const o of ops) {
      if (o.u0 < uA + 0.02 || o.u1 > uB - 0.02) continue;
      const p = new THREE.Path(), b0 = Math.max(o.y0, y0 + 0.03);
      if (o.arch) { const r = (o.u1 - o.u0) / 2, sp = o.y1 - r; p.moveTo(o.u0, b0); p.lineTo(o.u1, b0); p.lineTo(o.u1, sp); p.absarc((o.u0 + o.u1) / 2, sp, r, 0, Math.PI, false); p.lineTo(o.u0, b0); }
      else { p.moveTo(o.u0, b0); p.lineTo(o.u1, b0); p.lineTo(o.u1, o.y1); p.lineTo(o.u0, o.y1); p.lineTo(o.u0, b0); }
      s.holes.push(p);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: this.q > 1 ? 7 : 4 });
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile + off[0], uv.getY(i) / tile + off[1]);
    g.rotateY(F.rot); g.translate(F.sx + F.nx * (zOuter - depth), 0, F.sz + F.nz * (zOuter - depth));
    if (glowAttr) g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
    bag.add(mat, g, true); return g;
  }

  // ---- openings (layout) ----------------------------------------------------------------------
  layout(S, L, floors, rnd, o = {}) {
    const ops = [], stores = [], n = Math.max(1, Math.floor((L - 2 * S.margin) / S.pitch)), p = (L - 2 * S.margin) / n, FHh = o.FH || FH;
    const doorI = o.doorSlot != null ? o.doorSlot : (rnd() * n) | 0; const noGround = o.noGround;
    for (let i = 0; i < n; i++) {
      const c = S.margin + (i + 0.5) * p;
      for (let f = 0; f < floors; f++) {
        const yb = f * FHh;
        if (f === 0 && !noGround) {
          if (S.ground === 'shops') {
            if (i === doorI) ops.push({ k: 'door', u0: c - 0.65, u1: c + 0.65, y0: 0, y1: 2.35 });
            else if (rnd() < 0.82) { const w = Math.min(p * 0.86, 3.6); ops.push({ k: 'store', u0: c - w / 2, u1: c + w / 2, y0: 0.5, y1: 2.5, shut: rnd() < 0.22 }); stores.push({ u: c, w }); }
            else ops.push({ k: 'win', u0: c - S.ww / 2, u1: c + S.ww / 2, y0: yb + S.sill, y1: yb + S.sill + S.wh });
          } else if (S.ground === 'lobby') {
            if (i === doorI) { const w = Math.min(p * 2.2, 5.2); ops.push({ k: 'store', u0: c - w / 2, u1: c + w / 2, y0: 0.2, y1: 2.55, lobby: true }); stores.push({ u: c, w }); i += 1; }
            else ops.push({ k: 'win', u0: c - S.ww / 2, u1: c + S.ww / 2, y0: yb + 0.9, y1: yb + 0.9 + S.wh });
          } else if (S.ground === 'garage') {
            if (i % 2 === (doorI % 2)) ops.push({ k: 'garage', u0: c - 1.7, u1: c + 1.7, y0: 0, y1: 2.8 });
            else ops.push({ k: 'win', u0: c - S.ww / 2, u1: c + S.ww / 2, y0: yb + S.sill, y1: yb + S.sill + S.wh });
          } else if (S.ground === 'adobe') {
            if (i === doorI) ops.push({ k: 'door', u0: c - 0.62, u1: c + 0.62, y0: 0, y1: 2.3, arch: true });
            else ops.push({ k: 'win', u0: c - S.ww / 2, u1: c + S.ww / 2, y0: yb + S.sill, y1: yb + S.sill + S.wh, arch: true });
          } else if (S.ground === 'military') {
            if (i === doorI) ops.push({ k: 'door', u0: c - 0.7, u1: c + 0.7, y0: 0, y1: 2.3, steel: true });
            else ops.push({ k: 'win', u0: c - S.ww / 2, u1: c + S.ww / 2, y0: yb + S.sill, y1: yb + S.sill + S.wh, bars: true });
          }
          continue;
        }
        if (f > 0 && i > 0 && i < n - 1 && rnd() < 0.05) continue;
        const w = S.ribbon ? Math.min(S.ww, p - 0.5) : S.ww;
        ops.push({ k: 'win', u0: c - w / 2, u1: c + w / 2, y0: yb + S.sill, y1: yb + S.sill + S.wh, arch: S.arch && f === 0 ? true : (S.arch && S.ground === 'adobe'), upper: f > 0, bars: S.ground === 'military' });
      }
    }
    return { ops, stores };
  }

  // ---- opening detail (frames, glass, sills ...) ------------------------------------------------
  detailOps(bag, F, S, ops, rnd, { open = false, uA = 0, uB = 1e9 } = {}) {
    const q = this.q, fr = S.frame, trim = S.trim, G = this.glass;
    for (const o of ops) {
      if (o.u0 < uA + 0.02 || o.u1 > uB - 0.02) continue;
      const w = o.u1 - o.u0, h = o.y1 - o.y0, A = o.arch, sp = A ? o.y1 - w / 2 : o.y1;
      if (o.k === 'win' || o.k === 'store') {
        const isStore = o.k === 'store', ft = isStore ? 0.07 : 0.05;
        if (!open && this.W.winSites && !isStore && !A) { const uc = (o.u0 + o.u1) / 2; this.W.winSites.push([F.sx + F.dx * uc + F.nx * -0.15, (o.y0 + o.y1) / 2, F.sz + F.dz * uc + F.nz * -0.15, F.nx, F.nz, w - 0.14, h - 0.14]); } // v2.2: night window cards
        if (q === 0) { if (!open) this.fb(bag, F, o.u0, o.u1, o.y0, sp, -0.15, -0.13, 0x1b2630, false, G); continue; }
        // pane (not in enterable shells: those have blown-out frames)
        if (!open) this.fb(bag, F, o.u0 + 0.02, o.u1 - 0.02, o.y0 + 0.02, sp, -0.2, -0.18, 0x1b2630, false, G);
        // frame
        const fo0 = -0.24, fo1 = -0.13;
        this.fb(bag, F, o.u0, o.u0 + ft, o.y0, sp, fo0, fo1, fr); this.fb(bag, F, o.u1 - ft, o.u1, o.y0, sp, fo0, fo1, fr);
        this.fb(bag, F, o.u0, o.u1, o.y0, o.y0 + ft, fo0, fo1, fr); if (!A) this.fb(bag, F, o.u0, o.u1, o.y1 - ft, o.y1, fo0, fo1, fr);
        if (A) { const r = w / 2, cu = (o.u0 + o.u1) / 2; for (let i = 0; i < 5; i++) { const a0 = Math.PI * i / 5, a1 = Math.PI * (i + 1) / 5, am = (a0 + a1) / 2, u = cu + Math.cos(am) * (r - ft), y = sp + Math.sin(am) * (r - ft); this.fb(bag, F, u - 0.05, u + 0.05, y - 0.05, y + 0.05, fo0, fo1, fr); } }
        if (!isStore) { // mullions: centre bar + transom at 62 %
          this.fb(bag, F, (o.u0 + o.u1) / 2 - 0.02, (o.u0 + o.u1) / 2 + 0.02, o.y0, sp, fo0, fo1 + 0.03, fr);
          const ty = o.y0 + h * 0.64; this.fb(bag, F, o.u0, o.u1, ty - 0.02, ty + 0.02, fo0, fo1 + 0.03, fr);
        } else { // shop front: mullions every ~1.1 m, bulkhead is the wall below, door leaf at one end
          const nm = Math.max(1, Math.round(w / 1.15)); for (let i = 1; i < nm; i++) { const u = o.u0 + w * i / nm; this.fb(bag, F, u - 0.03, u + 0.03, o.y0, o.y1, fo0, fo1 + 0.02, fr); }
          this.fb(bag, F, o.u0, o.u1, o.y0 + 2.0, o.y0 + 2.04, fo0, fo1 + 0.02, fr);
          if (o.shut) { this.fb(bag, F, o.u0 + 0.02, o.u1 - 0.02, o.y0, o.y1, -0.1, -0.05, 0x5c6066, false); for (let y = o.y0 + 0.1; y < o.y1; y += 0.12) this.fb(bag, F, o.u0 + 0.02, o.u1 - 0.02, y, y + 0.03, -0.06, -0.035, 0x484c52); }
          else if (!o.lobby) { // goods on shelves behind the glass
            const cols = [0xc0752a, 0x9b3a2e, 0xd8c070, 0x6a8a3a, 0x3a5a8a, 0xe0e0d8]; for (let i = 0; i < 4; i++) { const u = o.u0 + 0.2 + rnd() * (w - 0.6); this.fb(bag, F, u, u + 0.3 + rnd() * 0.3, o.y0 + 0.02, o.y0 + 0.3 + rnd() * 0.5, -0.36, -0.25, pick(rnd, cols)); }
          }
        }
        // sill / lintel / surround
        if (o.k === 'win' || o.k === 'store') {
          if (!isStore) this.fb(bag, F, o.u0 - 0.1, o.u1 + 0.1, o.y0 - 0.08, o.y0 + 0.03, -0.08, 0.14, trim, true);
          if (!A) this.fb(bag, F, o.u0 - 0.1, o.u1 + 0.1, o.y1, o.y1 + 0.14, -0.04, 0.07, trim, q > 1);
          else if (q > 1) { const r = w / 2 + 0.1, cu = (o.u0 + o.u1) / 2; for (let i = 0; i < 7; i++) { const a = Math.PI * (i + 0.5) / 7, u = cu + Math.cos(a) * (r), y = sp + Math.sin(a) * (r); this.fb(bag, F, u - 0.06, u + 0.06, y - 0.06, y + 0.06, -0.04, 0.06, trim); } }
          if (isStore && !o.lobby) this.fb(bag, F, o.u0 - 0.12, o.u1 + 0.12, o.y1, o.y1 + 0.5, 0.0, 0.1, 0x30343a, false); // sign band above
          if (o.bars && q > 1) for (let u = o.u0 + 0.12; u < o.u1; u += 0.15) this.fb(bag, F, u - 0.01, u + 0.01, o.y0, o.y1, 0.0, 0.025, 0x1a1a1a);
        }
        // curtains / blinds behind the glass (upper floors)
        if (q > 0 && !isStore && !open && rnd() < 0.62) { const cc = pick(rnd, [0xe8dcc8, 0xc9b8a0, 0xb8c4cc, 0xd8c0b0, 0x8a9a8a, 0xf0ece0]); const cut = o.y1 - h * (0.25 + rnd() * 0.65); this.fb(bag, F, o.u0 + 0.05, o.u1 - 0.05, cut, sp, -0.235, -0.215, cc); }
        if (S.shutters && !isStore && q > 1 && rnd() < 0.55) { const sc = pick(rnd, [0x2f6a6a, 0x3a5f85, 0x4b6b3a, 0x7a4a2a, 0x8a3a2a, 0x39424a]); this.fb(bag, F, o.u0 - 0.5, o.u0 - 0.04, o.y0, sp, 0.0, 0.05, sc); this.fb(bag, F, o.u1 + 0.04, o.u1 + 0.5, o.y0, sp, 0.0, 0.05, sc); }
        if (o.upper && S.ribbon && q > 1) this.fb(bag, F, o.u0 - 0.12, o.u1 + 0.12, o.y1 + 0.02, o.y1 + 0.1, 0.0, 0.5, 0x6c7076, q > 1); // sun shade fin
      } else if (o.k === 'door') {
        const dc = o.steel ? 0x4a5046 : pick(rnd, [0x5a3a22, 0x2f4a3a, 0x7a2a22, 0x2a3a52, 0x3a3a3a]);
        this.fb(bag, F, o.u0 - 0.06, o.u0, 0, sp + 0.06, -0.12, 0.05, trim); this.fb(bag, F, o.u1, o.u1 + 0.06, 0, sp + 0.06, -0.12, 0.05, trim); if (!A) this.fb(bag, F, o.u0 - 0.06, o.u1 + 0.06, o.y1, o.y1 + 0.12, -0.12, 0.07, trim);
        if (!open) {
          this.fb(bag, F, o.u0, o.u1, 0.03, o.y1 - (A ? 0.4 : 0.0) - 0.0, -0.2, -0.15, dc);
          if (A) this.fb(bag, F, o.u0, o.u1, sp - 0.4, sp + 0.02, -0.2, -0.15, 0x1b2630, false, G);
          if (q > 0) { const m = (o.u0 + o.u1) / 2; this.fb(bag, F, m - 0.01, m + 0.01, 0.03, o.y1 - 0.5, -0.15, -0.13, 0x20201e); this.fb(bag, F, o.u1 - 0.22, o.u1 - 0.12, 0.95, 1.05, -0.15, -0.08, 0xc8a850); }
          if (q > 0 && !A && !o.steel) this.fb(bag, F, o.u0 + 0.08, o.u1 - 0.08, o.y1 - 0.45, o.y1 - 0.05, -0.19, -0.17, 0x1b2630, false, G); // transom glass
        }
        if (q > 0) { this.fb(bag, F, o.u0 - 0.35, o.u1 + 0.35, 0.0, 0.17, 0.0, 0.85, 0x9a968c, true); this.fb(bag, F, o.u0 - 0.2, o.u1 + 0.2, 0.17, 0.3, 0.0, 0.5, 0x9a968c); } // stoop + step
        if (q > 1 && !A && !o.steel) { this.fb(bag, F, o.u0 - 0.3, o.u1 + 0.3, o.y1 + 0.2, o.y1 + 0.3, 0.0, 0.8, 0x4a4c50, true); for (const u of [o.u0 - 0.25, o.u1 + 0.25 - 0.04]) this.fb(bag, F, u, u + 0.04, o.y1 + 0.1, o.y1 + 0.2, 0.0, 0.55, 0x4a4c50); }
      } else if (o.k === 'garage') {
        this.fb(bag, F, o.u0 - 0.1, o.u0, 0, o.y1 + 0.1, -0.1, 0.06, trim, true); this.fb(bag, F, o.u1, o.u1 + 0.1, 0, o.y1 + 0.1, -0.1, 0.06, trim, true); this.fb(bag, F, o.u0 - 0.1, o.u1 + 0.1, o.y1, o.y1 + 0.2, -0.1, 0.06, trim, true);
        const open2 = rnd() < 0.3, top = open2 ? o.y1 - 0.9 : o.y1; this.fb(bag, F, o.u0, o.u1, o.y0 + 0.03, o.y1 - 0.0, -0.2, -0.15, 0x1a1c1e); // dark inside
        if (!open2 || true) for (let y = o.y0 + 0.1; y < top; y += 0.16) this.fb(bag, F, o.u0 + 0.01, o.u1 - 0.01, y, y + 0.1, -0.15, -0.11, 0x6a7078);
      }
    }
  }

  // ---- complete building (non-enterable block / house) -------------------------------------------
  building(x0, z0, x1, z1, floors, styleName, seed = 1, collide = true, o = {}) {
    const W = this.W, S = STYLES[styleName] || STYLES.tenement, rnd = rng(seed * 131 + 17), FHh = o.FH || FH, H = o.H || floors * FHh, bag = new Bag(), q = this.q, T = 0.4, tint = o.color ?? pick(rnd, S.colors);
    const wall = this.wallMat(S, tint), plinth = this.baseMat('acg_stone_grey', 0xb4b0a8), allB = W.buildings, info = { faces: [], stores: [] };
    const FR = frames(x0, z0, x1, z1);
    // core (dark interior behind the openings) + roof + plain walls for faces nobody sees
    const core = new THREE.BoxGeometry(x1 - x0 - 2 * T + 0.02, H - 0.25, z1 - z0 - 2 * T + 0.02); core.translate((x0 + x1) / 2, (H - 0.25) / 2, (z0 + z1) / 2); bag.add(this.core, core, collide);
    const rg = new THREE.BoxGeometry(x1 - x0, 0.25, z1 - z0); const ruv = rg.attributes.uv, w0 = x1 - x0, d0 = z1 - z0; const rd = [[d0, 0.25], [d0, 0.25], [w0, d0], [w0, d0], [w0, 0.25], [w0, 0.25]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; ruv.setXY(i, ruv.getX(i) * rd[f][0] / 2.5, ruv.getY(i) * rd[f][1] / 2.5); } rg.translate((x0 + x1) / 2, H - 0.12, (z0 + z1) / 2); bag.add(this.roofMat, rg, collide);
    const D = W.dress, par = S.par;
    FR.forEach((F, fi) => {
      const vis = W.dress ? W.dress.visible({ x0, z0, x1, z1 }, F, allB) : true; info.faces.push(vis);
      const side = fi >= 2, uA = side ? T : 0, uB = side ? F.len - T : F.len; // x-facing faces sit between the z faces' ends
      if (!vis) { // hidden face: plain wall box so roof edge / sides stay closed
        return; }
      const { ops, stores } = this.layout(S, F.len, floors, rnd, { FH: FHh, doorSlot: (fi === (o.door ?? 0) || rnd() < 0.5) ? undefined : -1, noGround: o.noGround });
      this.panel(bag, F, wall, uA, uB, 0, H + par, ops, T, 0, S.tile, [rnd(), rnd()]);
      this.detailOps(bag, F, S, ops, rnd);
      // plinth (stone base), belt courses, cornice, parapet coping
      this.fb(bag, F, uA, uB, 0, 0.6, 0.0, 0.07, 0xffffff, true, plinth);
      if (S.belt && q > 0) for (let f = 1; f < floors; f++) this.fb(bag, F, uA, uB, f * FHh - 0.1, f * FHh + 0.06, 0.0, 0.07, S.trim, false);
      if (S.cornice && q > 0) { const c0 = H - 0.5; this.fb(bag, F, uA - 0.05, uB + 0.05, c0, c0 + 0.12, 0.0, 0.18, S.trim, true); this.fb(bag, F, uA - 0.08, uB + 0.08, c0 + 0.12, H, 0.0, 0.3, S.trim, true);
        if (S.cornice > 1 && q > 1) for (let u = uA + 0.3; u < uB - 0.3; u += 0.55) this.fb(bag, F, u, u + 0.2, c0 - 0.16, c0, 0.0, 0.14, S.trim); }
      this.fb(bag, F, uA - 0.06, uB + 0.06, H + par, H + par + 0.1, -0.06, 0.08, S.trim, true); // coping
      if (S.beams && q > 1 && fi < 2) for (let u = uA + 0.8; u < uB - 0.5; u += 1.4) this.fb(bag, F, u - 0.08, u + 0.08, H - 0.45, H - 0.3, 0.0, 0.35, 0x5a3d24);
      // corner piers (quoins) on the street faces
      if (q > 1 && S.belt) for (let f = 0; f < floors; f += 1) for (const u of [uA, uB - 0.45]) if (f % 1 === 0) this.fb(bag, F, u, u + 0.45, f * FHh + 0.6 * (f === 0 ? 1 : 0), (f + 1) * FHh - 0.05, 0.0, 0.05, S.trim);
      info.stores.push({ F, fi, stores, ops });
    });
    // roof edge on the faces that have no panel is covered by the core up to H; hidden faces get a thin textured skin
    FR.forEach((F, fi) => { if (info.faces[fi]) return; const side = fi >= 2; const uA = side ? T : 0, uB = side ? F.len - T : F.len; this.panel(bag, F, wall, uA, uB, 0, H + par, [], T, 0, S.tile, [0, 0]); });
    const meshes = bag.flush(W, true);
    if (collide) W.boxes.push(new Box(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, H, z1), 'concrete'));
    const rec = { x0, z0, x1, z1, H, c: collide, kit: o.kit || 'apt', floors, style: styleName, info, arch: true }; W.buildings.push(rec); return rec;
  }

  // ---- enterable shell exterior: openings are given by buildings.js (same list as the colliders) ----------------
  enterableExterior(spec, sides, base, top, B, intrMat, T) {
    const W = this.W, S = STYLES[spec.style || 'stucco'], rnd = rng(((spec.x0 * 7 + spec.z1 * 13) | 0) + 5), bag = new Bag(), x0 = spec.x0, z0 = spec.z0, x1 = spec.x1, z1 = spec.z1;
    const tint = spec.color ?? pick(rnd, S.colors), wall = this.wallMat(S, tint), plinth = this.baseMat('acg_stone_grey', 0xb4b0a8), q = this.q;
    const FR = frames(x0, z0, x1, z1), by = { s: FR[0], n: FR[1], e: FR[2], w: FR[3] }, par = 1.05;
    for (const [k, ops] of Object.entries(sides)) {
      const F = by[k], side = k === 'e' || k === 'w', uA = side ? T : 0, uB = side ? F.len - T : F.len;
      // convert world 'a' coordinates (along the axis) to face-local u
      const loc = ops.map(o => { const a = F.dx !== 0 ? (F.dx > 0 ? o.a - x0 : x1 - o.b) : (F.dz > 0 ? o.a - z0 : z1 - o.b), b = a + (o.b - o.a); return { k: o.k, u0: a, u1: b, y0: o.y0, y1: o.y1, arch: o.arch, upper: o.y0 > base + 1.5, steel: o.steel, bars: o.bars }; });
      const outer = this.panel(bag, F, wall, uA, uB, 0, top + par, loc, T - 0.05, 0, S.tile, [rnd(), rnd()]);
      // thin interior skin (plaster, lit by the 'glow' attribute through buildings.js)
      const sk = this.panel(new Bag(), F, intrMat, uA, uB, base, top, loc, 0.05, -(T - 0.05), 3, [0, 0], true); B.skin = B.skin || []; B.skin.push(sk);
      this.detailOps(bag, F, S, loc, rnd, { open: true, uA, uB });
      this.fb(bag, F, uA, uB, 0, 0.6, 0.0, 0.07, 0xffffff, true, plinth);
      for (let f = 1; f <= (spec.floors || 2); f++) if (q > 0) this.fb(bag, F, uA, uB, base + f * 3.2 - 0.12, base + f * 3.2 + 0.05, 0.0, 0.07, S.trim);
      this.fb(bag, F, uA - 0.06, uB + 0.06, top + par, top + par + 0.1, -0.06, 0.08, S.trim, true);
      if (S.cornice && q > 0) this.fb(bag, F, uA - 0.05, uB + 0.05, top - 0.3, top, 0.0, 0.2, S.trim, true);
    }
    bag.flush(W, false);
  }
}
