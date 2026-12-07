/* Shared helpers: maths, noise, mesh building, sculpting. */
import * as THREE from 'three';
export const T = THREE, V3 = THREE.Vector3, PI = Math.PI, TAU = PI * 2;
export const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const angLerp = (a, b, t) => { const d = ((b - a + PI) % TAU + TAU) % TAU - PI; return a + d * t; };
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const gau = (x, c, w) => Math.exp(-((x - c) ** 2) / (2 * w * w));
export const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 269.5 + z * 113.5) * 43758.5453; return s - Math.floor(s); };
export function noise(x, z) { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(hash(xi, zi), hash(xi + 1, zi), u), lerp(hash(xi, zi + 1), hash(xi + 1, zi + 1), u), v); }
export const fbm = (x, z) => noise(x, z) * .6 + noise(x * 2.1, z * 2.1) * .3 + noise(x * 4.3, z * 4.3) * .1;
export function n3(x, y, z) { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const a = lerp(lerp(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), lerp(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v);
  const b = lerp(lerp(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), lerp(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v);
  return lerp(a, b, w); }
export const f3 = (x, y, z) => n3(x, y, z) * .55 + n3(x * 2.1, y * 2.1, z * 2.1) * .3 + n3(x * 4.2, y * 4.2, z * 4.2) * .15;
// periodic noise for tileable textures
export function pn(x, y, P) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const H = (a, b) => hash(((a % P) + P) % P, ((b % P) + P) % P);
  return lerp(lerp(H(xi, yi), H(xi + 1, yi), u), lerp(H(xi, yi + 1), H(xi + 1, yi + 1), u), v); }
export function pfbm(x, y, P, oct = 5) { let s = 0, a = .5, f = 1, n = 0; for (let o = 0; o < oct; o++) { s += a * pn(x * f, y * f, P * f); n += a; a *= .5; f *= 2; } return s / n; }

export function add(p, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, sh = true) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = sh; m.receiveShadow = true; p.add(m); return m; }
export function grp(p, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); if (p) p.add(g); return g; }
const dummy = new THREE.Object3D();
export function mtx(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) { dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); return dummy.matrix.clone(); }
export function sculpt(geo, f) { const p = geo.attributes.position, v = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v, i); p.setXYZ(i, v.x, v.y, v.z); } geo.computeVertexNormals(); return geo; }
// unit sphere with poles on the z axis (long axis), dense enough to sculpt
export const blob = (ws = 48, hs = 32) => new THREE.SphereGeometry(1, ws, hs).rotateX(PI / 2);
// box with UVs in metres (textures tile at real scale)
export function worldUV(geo, tile = 1, rot = false) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    if (rot) [u, v] = [v, u]; uv.setXY(i, u / tile, v / tile); }
  uv.needsUpdate = true; return geo; }
export const tbox = (w, h, d, tile = 1, rot = false) => worldUV(new THREE.BoxGeometry(w, h, d), tile, rot);
// tapered tube along a curve (trunks, limbs, tails, horns)
export function taperTube(curve, r0, r1, seg = 12, rad = 8, wob = 0) {
  const fr = curve.computeFrenetFrames(seg, false), pos = [], uv = [], idx = [], P = new V3();
  for (let i = 0; i <= seg; i++) { const t = i / seg; curve.getPointAt(t, P); const r = lerp(r0, r1, t), N = fr.normals[i], B = fr.binormals[i];
    for (let j = 0; j <= rad; j++) { const a = j / rad * TAU, k = r * (1 + (wob ? (noise(j * 1.3 + t * 3, i * .7) - .5) * wob : 0));
      pos.push(P.x + (Math.cos(a) * N.x + Math.sin(a) * B.x) * k, P.y + (Math.cos(a) * N.y + Math.sin(a) * B.y) * k, P.z + (Math.cos(a) * N.z + Math.sin(a) * B.z) * k); uv.push(j / rad, t * curve.getLength() / (TAU * Math.max(r0, .02))); } }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export const curve = pts => new THREE.CatmullRomCurve3(pts.map(p => new V3(...p)));
