// v1.7 menu backdrop: dusk grading of the live map plus a small police cordon behind the operator
// (a police-liveried sedan with a flashing red/blue light bar, road barriers, sandbags). Built from the game's own models.
import * as THREE from 'three';
export class MenuSet {
  constructor(g) {
    this.g = g; this.on = false; this.t = 0; const K = g.world.kits;
    const root = this.root = new THREE.Group(); root.visible = false; g.scene.add(root);
    const add = (kit, x, z, ry, s = 1) => { const src = K[kit]; if (!src) return null; const o = src.clone(true); o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(s); o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); root.add(o); return o; };
    // v1.8 police car: the real CC0 Innerscene police sedan; its own red / blue warning lenses flash (plus two lights)
    const car = add('police_car', -3.4, -7.8, 0.55);
    if (car) {
      this.redM = []; this.blueM = [];
      car.traverse(m => { if (!m.isMesh || !m.userData.bar) return; m.material = m.material.clone(); const blue = /blue/i.test(m.material.name); m.material.emissive = new THREE.Color(blue ? 0x2050ff : 0xff2030); (blue ? this.blueM : this.redM).push(m.material); });
      const bb = new THREE.Box3().setFromObject(car), top = bb.max.y, ctr = bb.getCenter(new THREE.Vector3());
      this.lr = new THREE.PointLight(0xff2030, 0, 14, 1.6); this.lb = new THREE.PointLight(0x3060ff, 0, 14, 1.6);
      this.lr.position.set(ctr.x - 0.4, top + 0.4, ctr.z); this.lb.position.set(ctr.x + 0.4, top + 0.4, ctr.z); root.add(this.lr, this.lb);
    }
    add('concrete_road_barrier', 1.6, -6.2, 0.15); add('concrete_road_barrier', 4.4, -6.6, -0.1);
    add('sack_trench_small', -0.4, -5.2, 0.35, 0.55); add('sack_trench_small', 3.0, -5.0, -0.25, 0.55);
    // soft key light on the operator from the camera side (dusk would leave him a silhouette)
    this.key = new THREE.PointLight(0xdfe6ff, 0, 12, 1.4); this.key.position.set(1.6, 2.6, 3.2); root.add(this.key);
    add('old_tyre', 5.4, -5.2, 0); add('metal_trash_can', -5.8, -5.0, 0);
  }
  // menu state: dusk light + cordon; anything else: the map's own lighting
  update(dt) {
    const g = this.g, want = g.state === 'menu' && !(g.ui && g.ui.cur === 'loadout');
    if (want !== this.on) { this.on = want; this.root.visible = want; this.grade(want); }
    if (!want) return; this.t += dt;
    const p = g.player.pos; this.root.position.set(p.x, 0, p.z); this.root.rotation.y = Math.PI + 0.5;
    // light bar: alternating double flashes
    const ph = (this.t * 2.2) % 2, f = (a) => (ph > a && ph < a + 0.12) || (ph > a + 0.24 && ph < a + 0.36) ? 1 : 0, r = f(0), b = f(1);
    this.key.intensity = 9; if (this.lr) { for (const m of this.redM) m.emissiveIntensity = 0.3 + r * 6; for (const m of this.blueM) m.emissiveIntensity = 0.3 + b * 6; this.lr.intensity = r * 16; this.lb.intensity = b * 18; }
  }
  grade(on) {
    const g = this.g, sc = g.scene, e = g.world.env || {};
    if (on) {
      sc.environmentIntensity = (e.envI ?? 0.75) * 0.42; sc.backgroundIntensity = (e.bgI ?? 0.9) * 0.32; g.sun.intensity = 0.9; g.sun.color.set(0xffb27a); g.hemi.intensity = 0.22;
      sc.fog.color.set(0x2b3240); sc.fog.density = Math.max(0.012, (e.fogD ?? 0.0065) * 1.8); g.renderer.toneMappingExposure = 0.95;
    } else { g.applyEnv(); g.applyReflections && g.applyReflections(); g.renderer.toneMappingExposure = g.settings.hdr === false ? 0.9 : 1.0; if (g.tod) g.tod.apply(); }
  }
}
