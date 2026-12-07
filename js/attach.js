// v2.1 weapon attachments: data, ownership + equipped (saved in prog.att), and the effective weapon stats the Player fires with.
// Slots: optic (real zoom), muzzle (suppressor), grip (recoil), mag (capacity), skin (cosmetic).
import * as THREE from 'three';
import { prog, save } from './prog.js';
import { WEAPON_BY_ID } from './weapons.js';

export const SLOTS = ['optic', 'muzzle', 'grip', 'mag', 'skin'];
export const SLOT_NAME = { optic: 'OPTIC', muzzle: 'MUZZLE', grip: 'GRIP', mag: 'MAGAZINE', skin: 'SKIN' };
const RIFLES = ['m4a1', 'akm'], ALL = ['m4a1', 'akm', 'shotgun', 'svd', 'pistol'];
// zoom = ADS magnification (the camera fov is divided by it); reticle: 'dot' | 'acog' | 'scope'
export const ATT = {
  reddot:   { slot: 'optic', name: 'Red Dot Sight', price: 120, guns: ['m4a1', 'akm', 'shotgun', 'pistol'], zoom: 1.35, reticle: 'dot', desc: '1.35x zoom, clean sight picture', glyph: '\u2022' },
  holo:     { slot: 'optic', name: 'Holo Sight', price: 180, guns: ['m4a1', 'akm', 'shotgun'], zoom: 1.7, reticle: 'dot', desc: '1.7x zoom', glyph: '\u25CE' },
  acog:     { slot: 'optic', name: 'ACOG 4x', price: 300, guns: ['m4a1', 'akm', 'svd'], zoom: 3.6, reticle: 'acog', desc: '4x magnification for mid range', glyph: '4x' },
  scope8:   { slot: 'optic', name: 'Sniper Scope 8x', price: 450, guns: ['m4a1', 'akm', 'svd'], zoom: 8, reticle: 'scope', desc: '8x full scope view', glyph: '8x' },
  silencer: { slot: 'muzzle', name: 'Suppressor', price: 260, guns: ['m4a1', 'akm', 'svd', 'pistol'], desc: 'Much quieter, no map ping, tiny flash. -6% damage', glyph: 'SUP', mods: { dmg: 0.94, range: 1, flash: 0.3, sup: 1 } },
  vgrip:    { slot: 'grip', name: 'Vertical Grip', price: 140, guns: ['m4a1', 'akm', 'shotgun'], desc: '-22% recoil', glyph: 'VG', mods: { recoil: 0.78, bloom: 0.9 } },
  agrip:    { slot: 'grip', name: 'Angled Grip', price: 140, guns: ['m4a1', 'akm', 'shotgun'], desc: '-14% recoil, tighter hip fire', glyph: 'AG', mods: { recoil: 0.86, hip: 0.85 } },
  extmag:   { slot: 'mag', name: 'Extended Mag', price: 200, guns: ALL, desc: '+50% magazine, slightly slower reload', glyph: '+50', mods: { mag: 1.5, reload: 1.12 } },
  // skins (cosmetic): a tint multiplied over the gun's materials
  skin_tan:    { slot: 'skin', name: 'Desert Tan', price: 90, guns: ALL, tint: 0xcdb27d, rough: 0.7, glyph: '\u25A0' },
  skin_olive:  { slot: 'skin', name: 'Olive Drab', price: 90, guns: ALL, tint: 0x7d8a5c, rough: 0.7, glyph: '\u25A0' },
  skin_arctic: { slot: 'skin', name: 'Arctic', price: 140, guns: ALL, tint: 0xdfe6ee, rough: 0.55, glyph: '\u25A0' },
  skin_crimson:{ slot: 'skin', name: 'Crimson', price: 220, guns: ALL, tint: 0xc4342d, rough: 0.35, glyph: '\u25A0' },
  skin_gold:   { slot: 'skin', name: 'Gold', price: 500, guns: ALL, tint: 0xffd25a, rough: 0.18, metal: 1, glyph: '\u2605' },
};
export const ATT_COLOR = (id) => '#' + (ATT[id].tint || 0xffffff).toString(16).padStart(6, '0');
const P = () => { const p = prog(); p.att = p.att || { own: [], eq: {} }; return p.att; };
export const attOwned = (id) => P().own.includes(id);
export const attEq = (gun) => { const e = P().eq[gun] || {}; const o = {}; for (const s of SLOTS) if (e[s] && ATT[e[s]] && ATT[e[s]].guns.includes(gun) && attOwned(e[s])) o[s] = e[s]; return o; };
export function attEquip(gun, slot, id) { const a = P(); a.eq[gun] = a.eq[gun] || {}; if (id) a.eq[gun][slot] = id; else delete a.eq[gun][slot]; save(); }
export function attBuy(id) { const a = ATT[id], p = prog(); if (!a || attOwned(id) || p.coins < a.price) return false; p.coins -= a.price; P().own.push(id); save(); return true; }
// the weapon as it fires: base stats with the equipped parts applied (a copy; WEAPON_BY_ID itself never changes)
export function effective(w, eq = attEq(w.id)) {
  const o = Object.assign({}, w); o.base = w; o.eq = eq; o.zoomMul = 1; o.reticle = null; o.suppressed = false;
  for (const s of SLOTS) { const a = eq[s] && ATT[eq[s]]; if (!a) continue;
    if (a.mods) for (const [k, v] of Object.entries(a.mods)) { if (k === 'mag') o.mag = Math.round(o.mag * v); else if (k === 'sup') o.suppressed = true; else if (k === 'hip' || k === 'ads') o[k] = o[k] * v; else if (typeof o[k] === 'number') o[k] = o[k] * v; }
    if (a.zoom) { o.zoomMul = a.zoom; o.reticle = a.reticle; if (a.reticle === 'scope') { o.scope = true; o.scopeFov = Math.max(5, 62 / a.zoom * 0.85); } }
  }
  if (o.mag !== w.mag) o.reserve = Math.round(w.reserve * (o.mag / w.mag) * 0.75 + w.reserve * 0.25);
  if (o.suppressed) o.sound = w.sound + '_sup';
  if (o.reticle && o.reticle !== 'scope') o.scope = false; // a short optic replaces the sniper's built-in scope view
  o.sig = Object.keys(eq).sort().map(k => eq[k]).join('+');
  return o;
}
// phone Store listing
export function ATTACH_STORE() { return Object.entries(ATT).filter(([k, a]) => a.slot !== 'skin' || true).map(([key, a]) => ({ key, name: a.name, sub: `${a.slot.toUpperCase()} \u00b7 ${a.guns.length === 5 ? 'ALL WEAPONS' : a.guns.map(g => WEAPON_BY_ID[g].name).join(' / ')}`, price: a.price, owned: attOwned(key), glyph: a.glyph })); }
export class Attachments {
  constructor(g) { this.g = g; }
  buy(id) { const ok = attBuy(id); if (ok) this.g.meta && this.g.meta.refreshTop && this.g.meta.refreshTop(); return ok; }
}

// ---------------- 3D parts on the gun model (player's gun and the gunsmith preview only) ----------------
// positions in the gun frame (+Z muzzle, +Y up): rail = [top y, centre z] for optics, mag = [bottom y, z] for the extended magazine
const RAIL = { m4a1: [0.058, -0.01], akm: [0.088, -0.07], shotgun: [0.074, -0.06], svd: [0.078, -0.03], pistol: [0.082, -0.005] };
const MAGB = { m4a1: [-0.178, 0.06], akm: [-0.12, 0.02], svd: [-0.108, -0.1], pistol: [-0.074, -0.07] };
const M = {};
const mats = () => { if (M.d) return M; return Object.assign(M, {
  d: new THREE.MeshStandardMaterial({ color: 0x131517, roughness: 0.55, metalness: 0.15 }),
  d2: new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.65, metalness: 0.15 }),
  lens: new THREE.MeshStandardMaterial({ color: 0x1a3a66, roughness: 0.04, metalness: 1, emissive: 0x0a2a55, emissiveIntensity: 0.6 }),
  lensR: new THREE.MeshStandardMaterial({ color: 0x601010, roughness: 0.05, metalness: 1, emissive: 0xaa1010, emissiveIntensity: 0.9 }),
  fib: new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 1.2, roughness: 0.4 }),
}); };
const G = {};
const cyl = (r, l, seg = 14) => { const k = `c${r}_${l}_${seg}`; return G[k] || (G[k] = new THREE.CylinderGeometry(r, r, l, seg).rotateX(Math.PI / 2)); }; // along Z
const box = (x, y, z) => { const k = `b${x}_${y}_${z}`; return G[k] || (G[k] = new THREE.BoxGeometry(x, y, z)); };
const cone = (r0, r1, l) => { const k = `n${r0}_${r1}_${l}`; return G[k] || (G[k] = new THREE.CylinderGeometry(r1, r0, l, 14).rotateX(Math.PI / 2)); }; // r0 at -Z end, r1 at +Z end
const part = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.frustumCulled = false; return m; };

function optic(kind, w) {
  const m = mats(), g = new THREE.Group(), [ty, tz] = RAIL[w.id] || RAIL.m4a1, s = w.id === 'pistol' ? 0.8 : 1;
  g.position.set(0, ty, tz);
  g.add(part(box(0.03 * s, 0.01, 0.07), m.d2, 0, 0.005, 0)); // mount
  if (kind === 'reddot') { g.add(part(cyl(0.017 * s, 0.05), m.d, 0, 0.027 * s, 0)); g.add(part(cyl(0.0125 * s, 0.002), m.lensR, 0, 0.027 * s, 0.026)); g.add(part(cyl(0.0125 * s, 0.002), m.lens, 0, 0.027 * s, -0.026)); }
  else if (kind === 'holo') { g.add(part(box(0.034, 0.012, 0.06), m.d, 0, 0.016, 0)); g.add(part(box(0.004, 0.034, 0.05), m.d, -0.015, 0.032, 0)); g.add(part(box(0.004, 0.034, 0.05), m.d, 0.015, 0.032, 0)); g.add(part(box(0.026, 0.028, 0.002), m.lens, 0, 0.033, 0.026)); g.add(part(box(0.034, 0.006, 0.05), m.d, 0, 0.051, 0)); }
  else if (kind === 'acog') { g.add(part(box(0.034, 0.036, 0.12), m.d, 0, 0.028, 0)); g.add(part(cone(0.017, 0.024, 0.03), m.d, 0, 0.034, 0.075)); g.add(part(cyl(0.02, 0.002), m.lens, 0, 0.034, 0.091)); g.add(part(cyl(0.016, 0.002), m.lens, 0, 0.034, -0.061)); g.add(part(cyl(0.005, 0.1), m.fib, 0, 0.051, 0)); g.add(part(box(0.016, 0.014, 0.03), m.d2, 0, 0.052, -0.02)); }
  else if (kind === 'scope8') { g.position.y += 0.012; g.add(part(cyl(0.02, 0.24), m.d, 0, 0.03, 0)); g.add(part(cone(0.02, 0.034, 0.05), m.d, 0, 0.03, 0.145)); g.add(part(cyl(0.03, 0.002), m.lens, 0, 0.03, 0.171)); g.add(part(cone(0.026, 0.02, 0.04), m.d, 0, 0.03, -0.14)); g.add(part(cyl(0.015, 0.002), m.lens, 0, 0.03, -0.161));
    g.add(part(box(0.014, 0.018, 0.014), m.d2, 0, 0.056, 0.0)); g.add(part(box(0.018, 0.014, 0.014), m.d2, 0.026, 0.03, 0.0)); g.add(part(cyl(0.024, 0.014), m.d2, 0, 0.03, 0.06)); g.add(part(cyl(0.024, 0.014), m.d2, 0, 0.03, -0.06)); g.add(part(box(0.022, 0.026, 0.02), m.d2, 0, 0.0, 0.06)); g.add(part(box(0.022, 0.026, 0.02), m.d2, 0, 0.0, -0.06)); }
  return g;
}
function grip(kind, w) {
  const m = mats(), g = new THREE.Group(), f = w.fore || [0, -0.03, 0.18], y = f[1] - (w.id === 'shotgun' ? 0.05 : 0.03);
  if (kind === 'vgrip') { g.add(part(box(0.034, 0.014, 0.05), m.d2, 0, y + 0.04, f[2])); g.add(part(G.vg || (G.vg = new THREE.CylinderGeometry(0.0145, 0.016, 0.085, 12)), m.d, 0, y - 0.005, f[2])); }
  else { const w2 = part(box(0.026, 0.034, 0.1), m.d, 0, y, f[2] + 0.02); w2.rotation.x = -0.52; g.add(w2); g.add(part(box(0.032, 0.012, 0.06), m.d2, 0, y + 0.035, f[2])); }
  return g;
}
function suppressor(w) {
  const m = mats(), g = new THREE.Group(), L = w.id === 'pistol' ? 0.12 : w.id === 'svd' ? 0.2 : 0.17, r = w.id === 'pistol' ? 0.0165 : 0.0215, mz = w.muzzle;
  g.position.set(mz[0], mz[1], mz[2] - 0.012); g.add(part(cyl(r, L), m.d, 0, 0, L / 2)); g.add(part(cyl(r * 1.08, 0.012), m.d2, 0, 0, 0.012)); g.add(part(cyl(r * 0.78, 0.006), m.d2, 0, 0, L + 0.001)); g.userData.L = L - 0.012;
  return g;
}
function magExt(w) {
  const m = mats(), g = new THREE.Group();
  if (w.id === 'shotgun') { g.add(part(cyl(0.011, 0.32), m.d, 0, -0.03, 0.34)); g.add(part(cyl(0.013, 0.012), m.d2, 0, -0.03, 0.51)); return g; }
  const [by, bz] = MAGB[w.id] || MAGB.m4a1, pist = w.id === 'pistol'; const h = pist ? 0.026 : 0.06;
  g.add(part(box(pist ? 0.02 : 0.03, h, pist ? 0.034 : 0.055), m.d, 0, by - h / 2 + 0.004, bz + (w.id === 'akm' ? 0.025 : 0)));
  return g;
}
// tint every material of a gun (cloned so the shared template is untouched); keeps normal / rough maps, drops the dark base colour map
function skinGun(root, a) {
  const cache = new Map(), c = new THREE.Color(a.tint);
  root.traverse(o => { if (!o.isMesh || o.userData.att) return; const one = (mat) => { if (cache.has(mat)) return cache.get(mat); const n = mat.clone(); n.map = null; n.color = c.clone(); n.roughness = a.rough ?? 0.5; n.metalness = a.metal ? 1 : Math.min(0.5, mat.metalness ?? 0.3); n.envMapIntensity = 1.2; cache.set(mat, n); return n; };
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material); });
}
// add the equipped parts to a built gun (buildGun result); moves the muzzle anchor forward for a suppressor
export function decorateGun(built, def, eq) {
  if (!eq || !Object.keys(eq).length) return built;
  const inner = built.group.children[0], add = (o) => { o.traverse(n => { n.userData.att = true; }); inner.add(o); };
  if (eq.skin && ATT[eq.skin]) skinGun(inner, ATT[eq.skin]);
  if (eq.optic) add(optic(eq.optic, def));
  if (eq.muzzle === 'silencer') { const s = suppressor(def); add(s); built.muzzle.position.z += s.userData.L; }
  if (eq.grip) add(grip(eq.grip, def));
  if (eq.mag === 'extmag') add(magExt(def));
  return built;
}
