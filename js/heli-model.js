// v2.2 helicopter model, built in code (no downloaded asset, so nothing to license and nothing added to the exe):
// a light police helicopter (EC135 / MD 500 class): ellipsoid cabin with a glass nose, tail boom, fin, stabiliser,
// skids, engine cowl, a 4-blade main rotor on a mast, a 2-blade tail rotor, nav lights, a searchlight, an open left door.
// Nose points to -Z (same as the player's yaw convention), +Y up, +X right. Returns { root, rotor, tailRotor, disc, lights, ... }.
import * as THREE from 'three';
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.35, ...o });
function livery(kind) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  if (kind === 'police') { x.fillStyle = 'rgba(0,0,0,0)'; x.clearRect(0, 0, 512, 128); x.fillStyle = '#16233f'; x.fillRect(0, 70, 512, 38); x.fillStyle = '#d6a21a'; x.fillRect(0, 62, 512, 6); x.fillStyle = '#fff'; x.font = '900 52px Arial Black, Arial, sans-serif'; x.textAlign = 'center'; x.fillText('POLICE', 256, 54); }
  else { x.clearRect(0, 0, 512, 128); x.fillStyle = '#7b1111'; x.fillRect(0, 70, 512, 22); x.fillStyle = '#cfcfcf'; x.font = '900 40px Arial Black, Arial, sans-serif'; x.textAlign = 'center'; x.fillText('Ж-17', 256, 52); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function buildHeli(kind = 'police') {
  const police = kind === 'police', root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = police ? 0xf2f4f7 : 0x3d4637, dark = police ? 0x1a2a4c : 0x1b1f1a, glassM = new THREE.MeshStandardMaterial({ color: 0x0a1624, roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.72 });
  const M = { paint: mat(paint, { roughness: 0.35, metalness: 0.5 }), dark: mat(dark, { roughness: 0.6 }), metal: mat(0x2a2d31, { roughness: 0.5, metalness: 0.8 }), black: mat(0x0d0e10, { roughness: 0.7 }), glass: glassM };
  const add = (geo, m, x = 0, y = 0, z = 0, p = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
  // cabin: scaled sphere, lower half dark; the left (gunner) door is a real opening: fragments inside the door rectangle are discarded
  const doorCut = (m) => { m = m.clone(); m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBodyPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBodyPos = position * vec3(0.98, 1.1, 2.15);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBodyPos;').replace('void main() {', 'void main() {\n if (vBodyPos.x < -0.35 && vBodyPos.z > -0.93 && vBodyPos.z < 1.13 && vBodyPos.y > -0.5 && vBodyPos.y < 0.52) discard;'); };
    m.customProgramCacheKey = () => 'heliDoor'; return m; };
  const cab = add(new THREE.SphereGeometry(1, 28, 18), doorCut(M.paint), 0, 0, 0); cab.scale.set(0.98, 1.1, 2.15);
  const belly = add(new THREE.SphereGeometry(1.002, 28, 10, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), doorCut(M.dark), 0, 0, 0); belly.scale.copy(cab.scale);
  // glass nose: front dome of a slightly larger ellipsoid
  const nose = add(new THREE.SphereGeometry(1, 24, 14, Math.PI * 0.62, Math.PI * 0.76, Math.PI * 0.22, Math.PI * 0.46), M.glass, 0, 0.04, -0.06); nose.scale.set(1.0, 1.12, 2.2);
  // side windows (single sided: invisible from inside, so the gunner camera looks straight out)
  { const w = add(new THREE.PlaneGeometry(1.5, 0.62), M.glass, 0.93, 0.28, -0.6); w.rotation.y = Math.PI / 2; } // the left side is the open gunner door
  // engine cowl + exhaust + roof
  const cowl = add(new THREE.SphereGeometry(1, 20, 12), M.paint, 0, 1.1, 0.95); cowl.scale.set(0.62, 0.42, 1.25);
  add(new THREE.CylinderGeometry(0.1, 0.12, 0.5, 10), M.metal, 0.22, 1.2, 1.9).rotation.x = Math.PI / 2;
  // tail boom (tapered), fin, stabiliser
  const boom = add(new THREE.CylinderGeometry(0.34, 0.12, 4.9, 14), M.paint, 0, 0.32, 4.1); boom.rotation.x = Math.PI / 2;
  const fin = add(new THREE.BoxGeometry(0.1, 1.5, 1.1), M.paint, 0, 0.95, 6.35); fin.geometry.translate(0, 0.2, 0); fin.rotation.x = -0.25;
  add(new THREE.BoxGeometry(1.5, 0.07, 0.5), M.paint, 0, 0.42, 5.7); add(new THREE.BoxGeometry(0.08, 0.35, 0.5), M.dark, 0.78, 0.42, 5.7); add(new THREE.BoxGeometry(0.08, 0.35, 0.5), M.dark, -0.78, 0.42, 5.7);
  // skids + struts
  for (const s of [-1, 1]) { const sk = add(new THREE.CylinderGeometry(0.055, 0.055, 3.6, 8), M.metal, s * 0.95, -1.25, -0.1); sk.rotation.x = Math.PI / 2; add(new THREE.CylinderGeometry(0.055, 0.055, 0.3, 6), M.metal, s * 0.95, -1.25, -1.9).rotation.x = Math.PI / 2 * 0.6;
    for (const z of [-0.75, 0.75]) { const st = add(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 6), M.metal, s * 0.9, -0.85, z); st.rotation.z = s * -0.18; } }
  // livery decals (both sides)
  const lt = livery(kind); const lm = new THREE.MeshBasicMaterial({ map: lt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [-1, 1]) { const d = add(new THREE.PlaneGeometry(s > 0 ? 2.4 : 0.8, 0.6), lm, s * 0.97, -0.28, s > 0 ? 0.9 : 1.7); d.rotation.y = s * Math.PI / 2; d.scale.x = s > 0 ? 1 : -1; d.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; d.scale.x = 1; }
  // interior (seen by the gunner camera): textured floor, wall / roof lining, bulkhead, seats, instrument panel, door frame
  const ctex = (w, h, draw, rx = 1, ry = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t; };
  const grain = (x, w, h, n, a) => { for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * a})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } };
  const liningT = ctex(256, 256, (x, w, h) => { x.fillStyle = '#a3a9ad'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(30,32,35,0.5)'; x.lineWidth = 3; for (let u = 0; u <= w; u += 64) { x.beginPath(); x.moveTo(u, 0); x.lineTo(u, h); x.stroke(); } x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke(); x.fillStyle = 'rgba(30,32,35,0.7)'; for (let u = 32; u < w; u += 64) for (const v of [10, h / 2 - 12, h / 2 + 12, h - 10]) { x.beginPath(); x.arc(u, v, 2.2, 0, 7); x.fill(); } grain(x, w, h, 900, 0.1); }, 2, 1);
  const plateT = ctex(128, 128, (x, w, h) => { x.fillStyle = '#5b6065'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(150,156,160,0.4)'; x.lineWidth = 1.8; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const cx = i * 32 + (j % 2) * 16 + 8, cy = j * 32 + 8; x.beginPath(); x.moveTo(cx - 6, cy - 6); x.lineTo(cx + 6, cy + 6); x.stroke(); x.beginPath(); x.moveTo(cx + 6, cy - 6); x.lineTo(cx - 6, cy + 6); x.stroke(); } grain(x, w, h, 500, 0.14); }, 3, 5);
  const fabricT = ctex(128, 128, (x, w, h) => { x.fillStyle = '#3d424a'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(255,255,255,0.06)'; for (let u = 0; u < w; u += 4) { x.beginPath(); x.moveTo(u, 0); x.lineTo(u, h); x.stroke(); } grain(x, w, h, 900, 0.12); }, 1, 1);
  const winT = ctex(256, 128, (x, w, h) => { x.fillStyle = '#a3a9ad'; x.fillRect(0, 0, w, h); grain(x, w, h, 500, 0.1); x.clearRect(26, 22, 150, 70); x.strokeStyle = '#2b2e32'; x.lineWidth = 0; }, 1, 1);
  const glow = (m, k) => { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = k; return m; }; // cabin is lit from outside only: a gentle self-light keeps it readable
  const IMat = glow(new THREE.MeshStandardMaterial({ map: liningT, roughness: 0.85, metalness: 0.05 }), 0.45), PMat = glow(new THREE.MeshStandardMaterial({ map: plateT, roughness: 0.6, metalness: 0.3 }), 0.35), FMat = glow(new THREE.MeshStandardMaterial({ map: fabricT, roughness: 0.95 }), 0.4);
  const WMat = glow(new THREE.MeshStandardMaterial({ map: winT, roughness: 0.85, metalness: 0.05, alphaTest: 0.5 }), 0.45), frameM = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.55, metalness: 0.5 });
  const pl = (w, h, m, x, y, z, rx, ry) => { const o = add(new THREE.PlaneGeometry(w, h), m, x, y, z); o.rotation.set(rx, ry, 0); o.castShadow = false; return o; };
  pl(1.58, 2.34, PMat, 0, -0.62, 0.12, -Math.PI / 2, 0); // floor (diamond plate)
  pl(2.34, 1.2, WMat, 0.8, -0.02, 0.12, 0, -Math.PI / 2); // right wall (lining with a window hole)
  pl(1.58, 2.34, IMat, 0, 0.58, 0.12, Math.PI / 2, 0); // roof liner
  pl(1.6, 1.2, IMat, 0, -0.02, 1.28, 0, Math.PI); // rear bulkhead
  pl(0.16, 1.2, IMat, -0.8, -0.02, 1.2, 0, Math.PI / 2); // left wall behind the door
  pl(0.3, 1.2, IMat, -0.8, -0.02, -1.1, 0, Math.PI / 2); // left wall ahead of the door
  pl(1.6, 1.2, IMat, 0, -0.02, -1.3, 0, 0); // front bulkhead under the glass
  // door frame (left): posts, header, sill, grab rail
  add(new THREE.BoxGeometry(0.1, 1.2, 0.1), frameM, -0.8, -0.02, -0.95); add(new THREE.BoxGeometry(0.1, 1.2, 0.1), frameM, -0.8, -0.02, 1.15);
  add(new THREE.BoxGeometry(0.1, 0.09, 2.2), frameM, -0.8, 0.56, 0.1); add(new THREE.BoxGeometry(0.16, 0.1, 2.2), frameM, -0.81, -0.57, 0.1);
  { const rail = add(new THREE.CylinderGeometry(0.018, 0.018, 1.5, 8), M.metal, -0.74, 0.38, 0.2); rail.rotation.x = Math.PI / 2; }
  // rear bench + cargo straps, pilot / co-pilot seats, instrument panel with a glare shield
  add(new THREE.BoxGeometry(1.45, 0.16, 0.5), FMat, 0, -0.5, 1.0); add(new THREE.BoxGeometry(1.45, 0.62, 0.14), FMat, 0, -0.18, 1.2);
  for (const sx of [-0.4, 0.4]) { add(new THREE.BoxGeometry(0.5, 0.14, 0.52), FMat, sx, -0.5, -0.5); add(new THREE.BoxGeometry(0.5, 0.66, 0.12), FMat, sx, -0.15, -0.28); add(new THREE.BoxGeometry(0.22, 0.2, 0.1), FMat, sx, 0.28, -0.26); add(new THREE.BoxGeometry(0.05, 0.4, 0.05), M.metal, sx - 0.2, -0.33, -0.5); }
  add(new THREE.BoxGeometry(1.5, 0.3, 0.32), M.black, 0, -0.17, -1.12); add(new THREE.BoxGeometry(1.5, 0.06, 0.42), M.black, 0, 0.0, -1.06);
  for (const dx of [-0.45, -0.15, 0.15, 0.45]) { const g = add(new THREE.CircleGeometry(0.07, 14), new THREE.MeshBasicMaterial({ color: 0x1e3a3a }), dx, -0.16, -0.955); g.castShadow = false; }
  add(new THREE.BoxGeometry(0.12, 0.2, 0.12), M.metal, 0, -0.45, -0.7); // collective / cyclic stub
  // door gunner: a pintle gun on the left side (fire-support bursts come from here) + the open door rail
  const gun = new THREE.Group(); gun.position.set(-0.7, -0.42, 0.88); gun.scale.setScalar(0.8); body.add(gun);
  add(new THREE.CylinderGeometry(0.022, 0.022, 0.5, 6), M.metal, 0, 0.0, 0, gun).rotation.z = 0; const barrel = add(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 6), M.metal, -0.4, 0.25, 0, gun); barrel.rotation.z = Math.PI / 2;
  add(new THREE.BoxGeometry(0.36, 0.13, 0.12), M.metal, -0.08, 0.25, 0, gun); add(new THREE.CylinderGeometry(0.032, 0.032, 0.55, 8), M.black, -0.5, 0.25, 0, gun).rotation.z = Math.PI / 2; // receiver + heat shroud
  add(new THREE.BoxGeometry(0.16, 0.1, 0.08), mat(0x4b5238, { roughness: 0.7 }), 0.06, 0.12, 0.09, gun); // ammo can
  for (const z of [-0.07, 0.07]) { const gr = add(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 6), M.metal, 0.2, 0.25, z * 1.4, gun); gr.rotation.x = Math.PI / 2; } // spade grips
  const muzzle = new THREE.Object3D(); muzzle.position.set(-0.9, 0.25, 0); gun.add(muzzle);
  // mast + main rotor
  add(new THREE.CylinderGeometry(0.09, 0.12, 0.45, 10), M.metal, 0, 1.4, 0.55);
  const rotor = new THREE.Group(); rotor.position.set(0, 1.68, 0.55); body.add(rotor);
  const bladeM = mat(0x16181b, { roughness: 0.6, metalness: 0.2 }); const bladeG = new THREE.BoxGeometry(4.9, 0.025, 0.3); bladeG.translate(2.45, 0, 0);
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(bladeG, bladeM); b.rotation.y = i * Math.PI / 2; b.castShadow = true; rotor.add(b); }
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12), M.metal, 0, 0, 0, rotor);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.0, 40), new THREE.MeshBasicMaterial({ color: 0xb8c0c8, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: true })); disc.rotation.x = -Math.PI / 2; disc.position.set(0, 0, 0); rotor.add(disc);
  const tailRotor = new THREE.Group(); tailRotor.position.set(0.16, 1.15, 6.5); body.add(tailRotor);
  for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.9, 0.1), bladeM); b.position.y = (i ? -1 : 1) * 0.45; tailRotor.add(b); }
  const tdisc = new THREE.Mesh(new THREE.CircleGeometry(0.92, 20), new THREE.MeshBasicMaterial({ color: 0xb8c0c8, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); tdisc.rotation.y = Math.PI / 2; tailRotor.add(tdisc);
  // lights: red / green nav, white strobe, searchlight cone (police)
  const ln = (c, x, y, z, s = 0.09) => { const m = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, y, z); body.add(m); return m; };
  const nav = { red: ln(0xff2a2a, -0.6, 0.05, -1.78), green: ln(0x2aff5a, 0.6, 0.05, -1.78), strobe: ln(0xffffff, 0, 0.4, 6.9, 0.11), top: ln(0xff3030, 0, 1.55, 1.6, 0.08) };
  let beam = null; if (police) { const lamp = add(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 12), M.metal, 0.35, -0.98, -1.3); beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 22, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })); beam.geometry.translate(0, -11, 0); beam.position.set(0.35, -1.05, -1.3); beam.rotation.x = 0.35; beam.visible = false; body.add(beam); }
  // seat positions (local): left-door gunner (sits in the open door facing left), pilot seat on the right
  const seats = { gunner: new THREE.Vector3(-0.5, -0.62, 0.15), pilot: new THREE.Vector3(0.38, -0.62, -0.55) };
  root.userData = { body, rotor, tailRotor, disc, tdisc, nav, beam, gun, muzzle, seats }; root.scale.setScalar(1);
  root.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
  return root;
}
export function disposeHeli(root) { root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const m = o.material; if (m.map) m.map.dispose(); m.dispose(); } }); }
