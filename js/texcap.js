// v1.8.2: cap the size of textures inside loaded glTF models (facades, props, cars, characters) before they reach the GPU.
// iPhone Safari: 512 px (1024 for the operator / guns); phone browsers on High: 1024; otherwise untouched.
// Works on every GLTFLoader instance (patches the prototype); a loader with .texCap = n uses its own cap.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
let capFn = () => 0; const done = new WeakMap(); // shared images (one glTF image used by several textures) are scaled once export const capStats = { textures: 0, savedMB: 0 };
export function capTexture(t, max) {
  const im = t && t.image; if (!im || !max || t.userData.capped) return; const w = im.width || 0, h = im.height || 0; if (!w || Math.max(w, h) <= max) return;
  const hit = done.get(im); if (hit) { t.image = hit; t.userData.capped = 1; t.needsUpdate = true; return; }
  const k = max / Math.max(w, h), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
  done.set(im, c); t.image = c; t.userData.capped = 1; t.needsUpdate = true; capStats.textures++; capStats.savedMB += (w * h - c.width * c.height) * 4 * 1.33 / 1048576;
}
export function capObject(root, max) { if (!max) return; root.traverse(o => { if (o.material) for (const m of [].concat(o.material)) for (const v of Object.values(m)) if (v && v.isTexture) capTexture(v, max); }); }
export function installTexCap(fn) {
  capFn = fn; if (GLTFLoader.prototype._capped) return; GLTFLoader.prototype._capped = true; const parse = GLTFLoader.prototype.parse;
  GLTFLoader.prototype.parse = function (data, path, onLoad, onError) { const max = this.texCap != null ? this.texCap : capFn(); return parse.call(this, data, path, (gltf) => { try { capObject(gltf.scene, max); } catch (e) {} onLoad(gltf); }, onError); };
}
