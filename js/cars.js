// v1.8 real cars: CC0 Innerscene "Police sedan / Police SUV with generic livery" (decimated by tools/v18cars.mjs) plus the CC0 Innerscene
// sedan. normCar() turns a loaded scene into a kit facing +z with its wheels grouped under pivots ("WheelFront..." / "WheelRear...")
// so the vehicle code can spin / steer them, and tags the glass, lamps, warning lenses and livery meshes for damage / siren effects.
import * as THREE from 'three';
export function normCar(scene, { livery = true, lightbar = true, paint = null } = {}) {
  scene.updateMatrixWorld(true);
  const root = new THREE.Group(); root.name = scene.name || 'car';
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3());
  // bake every mesh into root space (flat), then orient: length along z, headlamps at +z
  const meshes = []; scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  const holder = new THREE.Group(); root.add(holder);
  for (const o of meshes) { const m = new THREE.Mesh(o.geometry, o.material); m.name = o.name || (o.parent && o.parent.name) || ''; o.matrixWorld.decompose(m.position, m.quaternion, m.scale); holder.add(m); }
  if (size.x > size.z) holder.rotation.y = Math.PI / 2;
  holder.updateMatrixWorld(true);
  const head = holder.children.find(m => /headlamp/i.test(m.name)); if (head) { const p = new THREE.Box3().setFromObject(head).getCenter(new THREE.Vector3()); if (p.z < 0) { holder.rotation.y += Math.PI; holder.updateMatrixWorld(true); } }
  // recentre on the footprint, wheels on the ground
  const bb = new THREE.Box3().setFromObject(holder), c = bb.getCenter(new THREE.Vector3()); holder.position.set(-c.x, -bb.min.y, -c.z); holder.updateMatrixWorld(true);
  // flatten holder into root (so kit.children are the parts)
  const parts = [...holder.children]; for (const m of parts) { root.attach(m); } root.remove(holder);
  // wheels: group by their key (axle offset + side) under a pivot at the wheel centre
  const groups = new Map();
  for (const m of [...root.children]) { const k = /wheel[\s_]+(-?[\d.]+)[\s_]+(-?1)(?:\b|_)/i.exec(m.name) || /^(Front|Rear)_(?:tire|rim|spoke|hub|brake)(\.\d+)?/i.exec(m.name); if (!k) continue;
    const ctr = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()); const key = Math.sign(ctr.z) + ',' + Math.sign(ctr.x); let gr = groups.get(key); if (!gr) groups.set(key, gr = []); gr.push(m); }
  for (const [key, list] of groups) {
    const b = new THREE.Box3(); list.forEach(m => b.expandByObject(m)); const ctr = b.getCenter(new THREE.Vector3());
    const piv = new THREE.Group(); piv.name = (ctr.z > 0 ? 'WheelFront' : 'WheelRear') + key; piv.position.copy(ctr); root.add(piv); piv.updateMatrixWorld(true);
    for (const m of list) piv.attach(m);
  }
  // tags + options
  const barCache = new Map();
  root.traverse(o => {
    if (!o.isMesh) return; const n = o.name, mn = o.material.name || '';
    if (/glazing|glass|windscreen|rear screen|transparent pane/i.test(n + mn)) o.userData.glass = true;
    if (/warning[ _](optic|lens)|light[ _]bar/i.test(n + ' ' + mn)) { o.userData.bar = true; if (/optic$|lens/i.test(n + ' ' + mn) && !/housing|base/i.test(n)) { let bm = barCache.get(o.material); if (!bm) { bm = o.material.clone(); bm.name += ' (bar)'; barCache.set(o.material, bm); } o.material = bm; } if (!lightbar) o.visible = false; }
    if (/livery/i.test(n)) { o.userData.livery = true; if (!livery) o.visible = false; }
    if (/headlamp.*optic|clear optical/i.test(n + ' ' + mn)) o.userData.head = true;
    if (/tail[ _]lamp|red optical lens/i.test(n + ' ' + mn) && !o.userData.bar) o.userData.tail = true;
    if (paint && /outdoor paint/i.test(mn) && !/black/i.test(mn)) { o.material = o.material.clone(); o.material.color.set(paint); o.material.roughness = 0.75; o.material.metalness = 0.15; }
  });
  // hidden meshes are dropped so instancing / baking skips them
  const gone = []; root.traverse(o => { if (o.isMesh && !o.visible) gone.push(o); }); for (const o of gone) o.parent.remove(o);
  root.updateMatrixWorld(true); return root;
}
// the warning lenses (red / blue): materials cloned per vehicle by the caller; returns [redMats, blueMats]
export function barMats(root) {
  const red = [], blue = [];
  root.traverse(o => { if (!o.isMesh || !o.userData.bar) return; const mn = o.material.name || ''; if (/blue/i.test(mn)) blue.push(o.material); else if (/red|warning/i.test(mn)) red.push(o.material); });
  return [red, blue];
}
