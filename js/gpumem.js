// v1.8.2 GPU memory estimate (settings VRAM bar, iOS budget, leak tests): walks the scene, the post-processing
// passes and the shadow map and adds up what WebGL holds: textures (with mip chains), vertex / index buffers,
// render targets (MSAA samples + resolve), the shadow map, the PMREM environment and the canvas drawing buffer.
import * as THREE from 'three';
const chans = (f) => f === THREE.RedFormat || f === THREE.DepthFormat || f === THREE.RedIntegerFormat ? 1 : f === THREE.RGFormat ? 2 : f === THREE.DepthStencilFormat ? 1 : 4;
const bytes = (t) => t === THREE.HalfFloatType ? 2 : t === THREE.FloatType || t === THREE.UnsignedIntType || t === THREE.UnsignedInt248Type || t === THREE.IntType ? 4 : t === THREE.UnsignedShortType ? 2 : 1;
const mips = (t) => t.generateMipmaps !== false && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter ? 4 / 3 : 1;
export function texBytes(t) {
  if (!t || t.isRenderTargetTexture) return 0; const im = t.image; if (!im) return 0;
  if (t.isCompressedTexture) { const m = t.mipmaps && t.mipmaps[0]; return m && m.data ? t.mipmaps.reduce((a, x) => a + (x.data ? x.data.byteLength : 0), 0) : 0; }
  const w = im.width || 0, h = im.height || 0, d = im.depth || 1; if (!w || !h) return 0;
  return w * h * d * chans(t.format) * bytes(t.type) * mips(t) * (t.isCubeTexture ? 6 : 1);
}
export function rtBytes(rt) {
  if (!rt || !rt.isRenderTarget) return 0; const w = rt.width, h = rt.height, s = Math.max(1, rt.samples || 0);
  let b = 0; for (const t of rt.textures || [rt.texture]) { const px = w * h * chans(t.format) * bytes(t.type); b += px * (rt.samples ? s + 1 : 1) * (t.generateMipmaps ? 4 / 3 : 1); }
  if (rt.depthBuffer) b += w * h * 4 * s; if (rt.depthTexture) b += w * h * 4; return b;
}
const rtsIn = (o, out, depth = 0) => { if (!o || depth > 2 || typeof o !== 'object') return; for (const v of Object.values(o)) { if (!v) continue; if (v.isRenderTarget) out.add(v); else if (Array.isArray(v)) v.forEach(x => x && x.isRenderTarget ? out.add(x) : 0); else if (depth < 1 && v.constructor === Object) rtsIn(v, out, depth + 1); } };
export function gpuEstimate(g) {
  const tset = new Set(), gset = new Set(), rts = new Set(); let tex = 0, geo = 0;
  const big = []; let curM = '';
  const addT = (t) => { if (t && t.isTexture && !tset.has(t)) { tset.add(t); const b = texBytes(t); tex += b; if (b > 4e6) big.push([Math.round(b / 1048576), (t.image.width || 0) + 'x' + (t.image.height || 0), t.name || curM]); } };
  g.scene.traverse(o => {
    const gm = o.geometry; if (gm && !gset.has(gm)) { gset.add(gm); for (const a of Object.values(gm.attributes)) { const arr = a.array || (a.data && a.data.array); if (arr) geo += arr.byteLength; } if (gm.index) geo += gm.index.array.byteLength; }
    if (o.isInstancedMesh && o.instanceMatrix) geo += o.instanceMatrix.array.byteLength;
    if (o.material) for (const m of [].concat(o.material)) { curM = m.name || o.name; for (const v of Object.values(m)) if (v && v.isTexture) addT(v); if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) addT(u.value); }
    if (o.isLight && o.shadow && o.shadow.map) rts.add(o.shadow.map);
  });
  addT(g.scene.background && g.scene.background.isTexture ? g.scene.background : null);
  const env = g.scene.environment, envB = env && env.image ? 6 * (env.image.height / 4) ** 2 * 8 * 1.5 : 0; // PMREM cube-UV copy (half float)
  if (g.composer) { rts.add(g.composer.renderTarget1); rts.add(g.composer.renderTarget2); for (const p of g.composer.passes) rtsIn(p, rts); }
  let rt = 0; for (const r of rts) rt += rtBytes(r);
  const c = g.renderer.domElement, canvas = c.width * c.height * 4 * 2 + c.width * c.height * 4; // front + back buffer + depth
  const MB = (x) => Math.round(x / 1048576);
  return { texMB: MB(tex), geoMB: MB(geo), rtMB: MB(rt), envMB: MB(envB), canvasMB: MB(canvas), totalMB: MB(tex + geo + rt + envB + canvas), textures: tset.size, big: big.sort((a, b) => b[0] - a[0]).slice(0, 25), geometries: gset.size, info: { ...g.renderer.info.memory } };
}
