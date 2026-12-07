/* Procedural textures: every surface is painted in code (no image files). */
import * as THREE from 'three';
import { lerp, clamp, sstep, hash, pn, pfbm, rnd, TAU, PI } from './core.js';
let ANISO = 4;
export const setAniso = a => { ANISO = a; };
const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export function tex(c, srgb = true, rep = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; return t; }
// paint per pixel: fn(u,v) -> [r,g,b,h]  (0..1); returns colour texture, height array
function paint(W, H, fn) {
  const c = mk(W, H), g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data, hh = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = fn(x / W, y / H, x, y), i = y * W + x;
    d[i * 4] = clamp(o[0], 0, 1) * 255; d[i * 4 + 1] = clamp(o[1], 0, 1) * 255; d[i * 4 + 2] = clamp(o[2], 0, 1) * 255; d[i * 4 + 3] = 255; hh[i] = o[3] || 0; }
  g.putImageData(im, 0, 0); return { c, h: hh, W, H };
}
export function normalMap(P, str = 2) {
  const { W, H, h } = P, c = mk(W, H), g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x;
    const l = h[y * W + (x - 1 + W) % W], r = h[y * W + (x + 1) % W], u = h[((y - 1 + H) % H) * W + x], dn = h[((y + 1) % H) * W + x];
    const nx = (l - r) * str, ny = (dn - u) * str, k = 1 / Math.hypot(nx, ny, 1);
    d[i * 4] = (nx * k * .5 + .5) * 255; d[i * 4 + 1] = (ny * k * .5 + .5) * 255; d[i * 4 + 2] = (k * .5 + .5) * 255; d[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return tex(c, false);
}
// worley: distance to nearest jittered point in a periodic grid
function worley(u, v, n) { const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = ((xi + i) % n + n) % n, cy = ((yi + j) % n + n) % n;
    const px = xi + i + hash(cx, cy), py = yi + j + hash(cy + 17, cx + 5), dd = Math.hypot(px - x, py - y);
    if (dd < d1) { d2 = d1; d1 = dd; id = hash(cx * 3 + 1, cy * 7 + 2); } else if (dd < d2) d2 = dd; }
  return [d1, d2, id]; }
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function grassGround() {
  const P = paint(512, 512, (u, v) => { const n = pfbm(u * 6, v * 6, 6), m = pfbm(u * 24 + 3, v * 24, 24, 3), s = pn(u * 256, v * 96, 256);
    let c = mix3([.24, .34, .1], [.46, .55, .2], n); c = mix3(c, [.55, .53, .25], sstep(.6, .82, m) * .45);
    const k = .8 + s * .35; return [c[0] * k, c[1] * k, c[2] * k, n * .5 + s * .5]; });
  return tex(P.c);
}
export function dirt(dark = 0) {
  const P = paint(512, 512, (u, v) => { const n = pfbm(u * 8, v * 8, 8), [d1, , id] = worley(u, v, 28), peb = d1 < .22 + id * .1 && id > .72 ? 1 : 0;
    let c = mix3([.47, .37, .25], [.32, .24, .16], n); if (dark) c = mix3(c, [.2, .14, .09], .55);
    if (peb) { const t = (.36 + id * .14 - d1 * .5); c = [t * 1.05, t * .95, t * .84]; }
    const g = pn(u * 300, v * 300, 300) * .12; return [c[0] + g, c[1] + g, c[2] + g, n * .6 + (peb ? (.3 - d1) * 2 : 0)]; });
  return { map: tex(P.c), normal: normalMap(P, 3) };
}
// boards: weathered planks, light grey so a material colour can tint/paint them
export function wood({ boards = 5, paint: painted = 0, w = 512 } = {}) {
  const P = paint(w, w, (u, v) => { const b = Math.floor(u * boards), bu = u * boards - b, off = hash(b, 3);
    const warp = pfbm(u * 2 + off * 7, v * 3, 2 * boards, 4) * 4, gr = Math.sin((bu * 9 + warp) * PI * 2) * .5 + .5, fine = pn(u * 400, v * 30, 400);
    let t = .62 + off * .14 - gr * .12 - fine * .07; const gap = bu < .025 || bu > .975 ? 1 : 0;
    if (painted) { const chip = sstep(.62, .7, pfbm(u * 12 + off, v * 6, 12, 4)); t = lerp(.88 - fine * .05 - gr * .03, t * .8, chip); }
    if (gap) t *= .35; const knot = Math.hypot((bu - .5) * 3, ((v + off) % .37) * 9 - 1.6) < .25 ? .6 : 1;
    return [t * knot, t * knot * .96, t * knot * .9, (gap ? 0 : .6) + gr * .15 + fine * .05]; });
  return { map: tex(P.c), normal: normalMap(P, 4) };
}
export function shingles() {
  const P = paint(512, 512, (u, v) => { const rows = 10, r = Math.floor(v * rows), rv = v * rows - r, cols = 8, cu = u * cols + (r % 2) * .5, c = Math.floor(cu), cv = cu - c;
    const id = hash(c, r), t = .5 + id * .25 - rv * .18 + pn(u * 200, v * 60, 200) * .1; const edge = rv > .9 || cv < .03 ? .45 : 1;
    return [t * edge, t * edge * .95, t * edge * .92, (1 - rv) * .7 + (cv < .03 ? -.4 : 0)]; });
  return { map: tex(P.c), normal: normalMap(P, 5) };
}
export function corrugated() {
  const P = paint(256, 256, (u, v) => { const ripple = Math.sin(u * 16 * TAU) * .5 + .5, rust = sstep(.55, .8, pfbm(u * 3, v * 6, 3, 5) + (1 - v) * .15);
    const g = .55 + pn(u * 128, v * 512, 128) * .08; const c = mix3([g, g * 1.01, g * 1.04], [.45, .25, .13], rust * .85); return [c[0], c[1], c[2], ripple]; });
  return { map: tex(P.c), normal: normalMap(P, 6) };
}
export function stone() {
  const P = paint(512, 512, (u, v) => { const [d1, d2, id] = worley(u, v, 9), e = d2 - d1, mortar = e < .07;
    const n = pfbm(u * 16, v * 16, 16, 4), t = mortar ? .32 + n * .1 : .45 + id * .25 + n * .12; const tint = mix3([t, t * .97, t * .92], [t * 1.05, t * .95, t * .82], id);
    return [tint[0], tint[1], tint[2], mortar ? 0 : Math.min(1, e * 3) * .8 + n * .2]; });
  return { map: tex(P.c), normal: normalMap(P, 4) };
}
export function bark() {
  const P = paint(256, 512, (u, v) => { const w = pfbm(u * 4, v * 2, 4, 4), r = Math.abs(Math.sin((u * 9 + w * 2.5) * PI)), f = pn(u * 64, v * 128, 64);
    const t = .2 + r * .22 + f * .08; return [t * 1.1, t, t * .88, r * .8 + f * .2]; });
  return { map: tex(P.c), normal: normalMap(P, 5) };
}
// short-fur strands (normal only) for cows, pigs, farmer cloth
export function furNormal(len = 90) {
  const P = paint(256, 256, (u, v) => { const s = pn(u * 128, v * (128 / len * 6), 128), f = pn(u * 256 + 9, v * 32, 256); return [0, 0, 0, s * .7 + f * .3]; });
  return normalMap(P, 2.2);
}
export function wool() {
  const P = paint(256, 256, (u, v) => { const [d1, , id] = worley(u, v, 22), [e1] = worley(u + .37, v + .11, 41), curl = Math.sin(d1 * 22 + id * 6) * .5 + .5;
    const h = (1 - d1) * .6 + curl * .25 + (1 - e1) * .15, t = .7 + h * .3; return [t, t * .97, t * .9, h]; });
  return { map: tex(P.c), normal: normalMap(P, 5) };
}
export function holstein(seed) {
  const W = 1024, H = 512;
  const P = paint(W, H, (u, v) => { const n = pfbm(u * 5 + seed * 3.1, v * 4 + seed, 5, 5), lowW = sstep(.7, .95, Math.abs(v - .5) * 2 * 0) ;
    const belly = sstep(.15, .0, Math.abs(((u + .25) % 1) - .5)) * .25; const blk = sstep(.5, .53, n - belly + lowW * 0);
    const hair = pn(u * 512, v * 64, 512) * .06; const t = lerp(.93, .07, blk) - hair; return [t, t * .985, t * .96, hair * 4]; });
  return tex(P.c);
}
export function skin(base = [.93, .66, .62], spot = 0) {
  const P = paint(256, 256, (u, v) => { const n = pfbm(u * 6, v * 6, 6, 4), s = spot ? sstep(.6, .63, pfbm(u * 4 + 5, v * 4, 4, 4)) * spot : 0, f = pn(u * 256, v * 256, 256) * .04;
    const c = mix3(base, [base[0] * .82, base[1] * .78, base[2] * .78], n * .5 + s); return [c[0] - f, c[1] - f, c[2] - f, n]; });
  return tex(P.c);
}
// overlapping feathers in rows
export function feathers(a, b, rows = 14) {
  const P = paint(256, 256, (u, v) => { const r = Math.floor(v * rows), rv = v * rows - r, cu = u * rows * .7 + (r % 2) * .5, c = Math.floor(cu), cv = cu - c;
    const dx = (cv - .5) * 2, sh = 1 - Math.min(1, Math.hypot(dx, (1 - rv) * 1.3)), id = hash(c, r);
    const rach = Math.abs(dx) < .06 ? .85 : 1, barb = .9 + Math.sin(dx * 40 + rv * 9) * .06;
    const t = (.55 + sh * .45) * rach * barb; const col = mix3(a, b, clamp(rv * .8 + id * .3, 0, 1)); return [col[0] * t, col[1] * t, col[2] * t, sh]; });
  return { map: tex(P.c), normal: normalMap(P, 3) };
}
export function plaid() {
  const P = paint(256, 256, (u, v) => { const a = Math.floor(u * 8) % 2, b = Math.floor(v * 8) % 2, th = (Math.floor(u * 32) % 4 === 0) || (Math.floor(v * 32) % 4 === 0);
    let c = [.19, .38, .2]; if (a && b) c = [.08, .17, .1]; else if (a || b) c = [.15, .28, .16]; if (th) c = mix3(c, [.85, .8, .62], .5);
    const w = (Math.sin(u * 256 * TAU) * Math.sin(v * 256 * TAU)) * .04; return [c[0] + w, c[1] + w, c[2] + w, w * 5 + .5]; });
  return { map: tex(P.c), normal: normalMap(P, 2) };
}
export function denim() {
  const P = paint(256, 256, (u, v) => { const tw = Math.sin((u + v) * 96 * TAU) * .5 + .5, n = pfbm(u * 8, v * 8, 8, 4);
    const t = .75 + tw * .2 - n * .2; return [.17 * t, .27 * t, .45 * t, tw]; });
  return { map: tex(P.c), normal: normalMap(P, 2) };
}
export function straw(woven = false) {
  const P = paint(256, 256, (u, v) => { let h, t;
    if (woven) { const a = Math.floor(u * 24), b = Math.floor(v * 24), over = (a + b) % 2, s = over ? Math.sin((u * 24 % 1) * PI) : Math.sin((v * 24 % 1) * PI); h = s; t = .62 + s * .3; }
    else { const st = pn(u * 160, v * 6, 160), w = pfbm(u * 8, v * 2, 8, 3); h = st; t = .5 + st * .45 + w * .1; }
    return [t * .95, t * .78, t * .42, h]; });
  return { map: tex(P.c), normal: normalMap(P, 3) };
}
export function waterNormal() { const P = paint(256, 256, (u, v) => [0, 0, 0, pfbm(u * 6, v * 6, 6, 5)]); return normalMap(P, 5); }
// leaf cluster (alpha)
export function leaves(hue = [.28, .52, .2], needles = false) {
  const c = mk(256), g = c.getContext('2d'); g.translate(128, 128);
  if (needles) {
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(-110, 0); g.lineTo(110, 0); g.stroke();
    for (let i = 0; i < 560; i++) { const x = rnd(-108, 108), s = rnd(-1, 1) > 0 ? 1 : -1, l = (1 - Math.abs(x) / 120) * rnd(26, 52), a = rnd(.5, .9) * s;
      const k = rnd(.7, 1.1); g.strokeStyle = `rgb(${40 * k | 0},${78 * k | 0},${46 * k | 0})`; g.lineWidth = 3.2;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + Math.cos(a) * l * .5, Math.sin(a) * l); g.stroke(); }
  } else {
    for (let i = 0; i < 170; i++) { const r = Math.sqrt(Math.random()) * 100, a = rnd(0, TAU), x = Math.cos(a) * r, y = Math.sin(a) * r, s = rnd(9, 15), k = rnd(.62, 1.15), lit = (-y + 100) / 200;
      g.save(); g.translate(x, y); g.rotate(rnd(0, TAU));
      g.fillStyle = `rgb(${(hue[0] * 255 * k * (.8 + lit * .4)) | 0},${(hue[1] * 255 * k * (.8 + lit * .4)) | 0},${(hue[2] * 255 * k) | 0})`;
      g.beginPath(); g.ellipse(0, 0, s, s * .48, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(20,40,10,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); g.stroke(); g.restore(); }
  }
  const t = tex(c, true, false); return t;
}
export function featherCard(col) { // single feather with alpha, for tails
  const c = mk(64, 256), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
  g.fillStyle = gr; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(62, 60, 60, 200, 34, 252); g.lineTo(30, 252); g.bezierCurveTo(4, 200, 2, 60, 32, 4); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 8); g.lineTo(32, 252); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.15)'; g.lineWidth = 1; for (let y = 20; y < 240; y += 6) { g.beginPath(); g.moveTo(32, y); g.lineTo(6, y + 14); g.moveTo(32, y); g.lineTo(58, y + 14); g.stroke(); }
  return tex(c, true, false);
}
export function softDot(s = 64, hard = .35) { const c = mk(s), g = c.getContext('2d'), gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(hard, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); return tex(c, true, false); }
export function cloud() { const c = mk(256, 128), g = c.getContext('2d');
  for (let i = 0; i < 70; i++) { const x = 128 + (Math.random() - .5) * 170 * Math.random() * 1.6, y = 74 + (Math.random() - .6) * 40, r = rnd(14, 38) * (1 - Math.abs(x - 128) / 200);
    const gr = g.createRadialGradient(x, y, 0, x, y, r), sh = y > 78 ? .86 : 1; gr.addColorStop(0, `rgba(${255 * sh | 0},${255 * sh | 0},${255 * sh | 0},.22)`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  return tex(c, true, false); }
export function contactShadow() { const c = mk(64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(.5, 'rgba(0,0,0,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return tex(c, true, false); }
export { mk };
