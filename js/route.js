// v2.1 GPS: a waypoint (gold beacon + ring) and a route line painted on the ground (one ribbon mesh, only in the scene while a waypoint is set).
import * as THREE from 'three';
import { groundHeight } from './physics.js';

const MAXQ = 160; // ribbon segments
export class Route {
  constructor(g) {
    this.g = g; this.wp = null; this.pts = null; this.t = 0; this.len = 0;
    // dashed chevron texture
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
    x.clearRect(0, 0, 64, 128); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(32, 8); x.lineTo(58, 56); x.lineTo(46, 60); x.lineTo(32, 36); x.lineTo(18, 60); x.lineTo(6, 56); x.closePath(); x.fill();
    this.tex = new THREE.CanvasTexture(c); this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping; this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXQ * 4 * 3), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(MAXQ * 4 * 2), 2));
    const idx = []; for (let i = 0; i < MAXQ; i++) { const b = i * 4; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } geo.setIndex(idx); geo.setDrawRange(0, 0);
    this.line = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false, color: 0xf2c84a, side: THREE.DoubleSide }));
    this.line.frustumCulled = false; this.line.renderOrder = 4; this.line.visible = false; this.line.name = 'gpsroute'; g.scene.add(this.line);
    // beacon: translucent beam + ground ring
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 60, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xf2c84a, transparent: true, opacity: 0.28, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    beam.position.y = 30; const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.5, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2c84a, transparent: true, opacity: 0.85, depthWrite: false, fog: false })); ring.position.y = 0.08;
    this.beacon = new THREE.Group(); this.beacon.add(beam, ring); this.beacon.visible = false; this.beacon.name = 'gpsbeacon'; g.scene.add(this.beacon); this.ring = ring;
  }
  set(x, z) {
    this.wp = { x, z }; this.g.waypoint = this.wp; this.t = 0; this.reroute();
    this.beacon.position.set(x, groundHeight(this.g.world.boxes, new THREE.Vector3(x, 0, z), 0.3, 0.5), z); this.beacon.visible = true; this.line.visible = true;
    this.g.sfx.ui && this.g.sfx.ui('select');
  }
  clear() { this.wp = null; this.g.waypoint = null; this.pts = null; this.line.visible = false; this.beacon.visible = false; this.line.geometry.setDrawRange(0, 0); }
  reroute() {
    const g = this.g, p = g.player.pos; if (!this.wp) return;
    const path = g.world.nav.findPath(p, new THREE.Vector3(this.wp.x, 0, this.wp.z));
    this.pts = [{ x: p.x, z: p.z }, ...(path || [{ x: this.wp.x, z: this.wp.z }]).map(v => ({ x: v.x, z: v.z }))];
    let L = 0; for (let i = 1; i < this.pts.length; i++) L += Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z); this.len = L; this.build();
  }
  // lay the ribbon along the route (the first ~110 m): 1.1 m wide, one chevron every 2 m
  build() {
    const g = this.g, pos = this.line.geometry.attributes.position, uv = this.line.geometry.attributes.uv; let q = 0, dist = 0; const W = 0.55, box = g.world.boxes, v = new THREE.Vector3();
    const py = g.player.pos; const gy = (x, z) => { v.set(x, Math.hypot(x - py.x, z - py.z) < 30 ? py.y : 0, z); return groundHeight(box, v, 0.2, 0.5) + 0.07; };
    outer: for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i]; const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); if (L < 0.01) continue; const nx = -dz / L * W, nz = dx / L * W;
      const n = Math.max(1, Math.round(L / 2));
      for (let k = 0; k < n; k++) {
        if (q >= MAXQ || dist > 110) break outer;
        const t0 = k / n, t1 = (k + 1) / n, x0 = a.x + dx * t0, z0 = a.z + dz * t0, x1 = a.x + dx * t1, z1 = a.z + dz * t1, y0 = gy(x0, z0), y1 = gy(x1, z1), o = q * 4;
        pos.setXYZ(o, x0 - nx, y0, z0 - nz); pos.setXYZ(o + 1, x0 + nx, y0, z0 + nz); pos.setXYZ(o + 2, x1 - nx, y1, z1 - nz); pos.setXYZ(o + 3, x1 + nx, y1, z1 + nz);
        // chevron points along the travel direction (texture tip = v 1)
        uv.setXY(o, 0, 0); uv.setXY(o + 1, 1, 0); uv.setXY(o + 2, 0, 1); uv.setXY(o + 3, 1, 1); q++; dist += L / n;
      }
    }
    pos.needsUpdate = true; uv.needsUpdate = true; this.line.geometry.setDrawRange(0, q * 6);
  }
  update(dt) {
    if (!this.wp) return; const g = this.g, p = g.player.pos;
    this.t += dt; const d = Math.hypot(this.wp.x - p.x, this.wp.z - p.z);
    if (d < 3.2 && g.state === 'playing') { this.clear(); g.hud.toast('WAYPOINT REACHED'); g.sfx.ui && g.sfx.ui('select'); return; }
    if (this.t > 1.2) { this.t = 0; this.reroute(); }
    const s = 1 + 0.12 * Math.sin(performance.now() / 260); this.ring.scale.setScalar(s); this.line.material.opacity = 0.78 + 0.16 * Math.sin(performance.now() / 380);
    this.beacon.children[0].visible = d > 10;
  }
  dispose() { this.line.geometry.dispose(); this.line.material.dispose(); this.tex.dispose(); }
}
