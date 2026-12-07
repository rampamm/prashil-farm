/* Animals and the farmer: sculpted bodies, jointed legs, fur / wool / feather / skin materials. */
import * as THREE from 'three';
import { T, V3, PI, TAU, rnd, lerp, sstep, gau, pick, f3, add, grp, sculpt, blob, taperTube, curve } from './core.js';
import * as TX from './tex.js';

let FUR, WOOL, PIGSKIN, FEATH = {}, CARD = {}, SHADOW, PLAID, DENIM, STRAWW;
const SPH = new THREE.SphereGeometry(1, 20, 14);
const LID = new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, PI * .42);
export function initCreatures() {
  FUR = TX.furNormal(); WOOL = TX.wool(); WOOL.map.repeat.set(3, 2); WOOL.normal.repeat.set(3, 2);
  PIGSKIN = TX.skin([.92, .64, .6], .35); SHADOW = TX.contactShadow();
  PLAID = TX.plaid(); PLAID.map.repeat.set(2, 2); PLAID.normal.repeat.set(2, 2); DENIM = TX.denim(); DENIM.map.repeat.set(2, 2); DENIM.normal.repeat.set(2, 2); STRAWW = TX.straw(true); STRAWW.map.repeat.set(3, 3);
  FEATH.white = TX.feathers([.97, .96, .93], [.86, .85, .8]); FEATH.brown = TX.feathers([.58, .25, .11], [.36, .13, .06]);
  FEATH.gold = TX.feathers([.9, .66, .35], [.75, .5, .23]); FEATH.rooster = TX.feathers([.62, .22, .09], [.4, .12, .05]);
  FEATH.hackle = TX.feathers([.95, .62, .2], [.8, .4, .1], 20); FEATH.duck = TX.feathers([.6, .56, .5], [.42, .38, .33]); FEATH.duckhen = TX.feathers([.62, .45, .28], [.34, .23, .13], 18);
  for (const k in FEATH) { FEATH[k].map.repeat.set(2, 2); FEATH[k].normal.repeat.set(2, 2); }
  CARD.white = TX.featherCard(['#ffffff', '#d9d5cc']); CARD.brown = TX.featherCard(['#3a160a', '#7a3414']); CARD.gold = TX.featherCard(['#9a6a2a', '#d8a060']); CARD.duck = TX.featherCard(['#2a2a2a', '#555']);
}
const C = c => new THREE.Color(c);
const furMat = o => new THREE.MeshPhysicalMaterial(Object.assign({ roughness: .8, sheen: 1, sheenRoughness: .5, sheenColor: C(0x555555), normalMap: FUR, normalScale: new THREE.Vector2(.45, .45) }, o));
const gloss = (c, o = {}) => new THREE.MeshPhysicalMaterial(Object.assign({ color: c, roughness: .22, clearcoat: 1, clearcoatRoughness: .06 }, o));
const plain = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .7 }, o));
function shadowDecal(p, w, l) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SHADOW, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  m.rotation.x = -PI / 2; m.scale.set(w, l, 1); m.position.y = .03; m.renderOrder = 1; p.add(m); return m; }
function eye(p, x, y, z, r, iris = 0x1c120c, lidMat, s = Math.sign(x)) {
  const g = grp(p, x, y, z); add(g, SPH, gloss(iris), 0, 0, 0, r, r, r, false);
  add(g, SPH, gloss(0x050505), s * r * .32, r * .1, r * .62, r * .5, r * .5, r * .5, false);
  if (lidMat) { const l = add(g, LID, lidMat, 0, 0, 0, r * 1.18, r * 1.18, r * 1.18, false); l.rotation.x = -.35; }
  return g; }
// jointed leg: hip -> upper -> knee -> lower -> hoof/foot. hipH = height of the hip above the ground
function limb(par, x, y, z, { hipH, up, r0, r1, r2, mat, low, hoof, hind = false }) {
  const base = hind ? .24 : 0, kb = hind ? -.46 : .03, lo = (hipH - up * Math.cos(base) - (hoof ? .08 : 0)) / Math.cos(base + kb);
  const hip = grp(par, x, y, z);
  const ug = new THREE.CylinderGeometry(r1, r0, up, 14, 4).translate(0, -up / 2, 0);
  sculpt(ug, v => { const t = -v.y / up; v.x *= 1 + .18 * gau(t, .2, .2); v.z *= 1 + (hind ? .35 : .15) * gau(t, .15, .2); });
  add(hip, ug, mat);
  const knee = grp(hip, 0, -up, 0); add(knee, SPH, low || mat, 0, 0, 0, r1 * 1.08, r1 * 1.15, r1 * 1.08);
  add(knee, new THREE.CylinderGeometry(r2, r1 * .92, lo, 12, 2).translate(0, -lo / 2, 0), low || mat);
  if (hoof) { add(knee, SPH, low || mat, 0, -lo + .01, 0, r2 * 1.15, r2 * 1.1, r2 * 1.15);
    const hg = new THREE.CylinderGeometry(r2 * 1.02, r2 * 1.28, .08, 14).translate(0, -.04, 0); add(knee, hg, hoof, 0, -lo, 0);
    add(knee, new THREE.BoxGeometry(.006, .075, r2 * 2.6), plain(0x0c0a08), 0, -lo - .04, r2 * .25, 1, 1, 1, false); }
  hip.userData = { knee, hind, base, kbase: kb }; hip.rotation.x = base; knee.rotation.x = kb; return hip;
}

/* ---------- cow ---------- */
export function makeCow(kind) {
  const root = new THREE.Group(), calf = kind === 'calf', inner = grp(root); inner.scale.setScalar(calf ? .62 : rnd(.95, 1.04));
  const hol = kind !== 'jersey';
  const bm = hol ? furMat({ map: TX.holstein(rnd(0, 20)), sheenColor: C(0x4a4a4a) }) : furMat({ color: 0x8e5a32, sheenColor: C(0x5a3a22) });
  const wm = furMat({ color: hol ? 0xf2efe9 : 0xb88a60, sheenColor: C(0x6a6a6a) });
  const by = 1.06, body = grp(inner, 0, by, 0);
  const bg = blob(72, 44);
  sculpt(bg, v => { const u = v.z, r = Math.hypot(v.x, v.y);
    if (r > 1e-4) { const k = Math.pow(Math.pow(Math.abs(v.x / r), 2.7) + Math.pow(Math.abs(v.y / r), 2.7), -1 / 2.7); v.x *= lerp(1, k, .5); v.y *= lerp(1, k, .5); }
    const w = .4 + .035 * gau(u, -.55, .25) + .02 * gau(u, .4, .3), h = .44 + .05 * gau(u, -.1, .5);
    let x = v.x * w, y = v.y * h;
    if (v.y < 0) y -= .1 * gau(u, .05, .45) * (-v.y);
    y += .07 * gau(u, .62, .18) * Math.max(0, v.y) + .06 * gau(u, -.64, .15) * Math.max(0, v.y);
    x += Math.sign(v.x) * .05 * gau(u, -.62, .14) * Math.max(0, v.y);
    v.set(x, y, u * .96); });
  const torso = add(body, bg, bm);
  if (!calf) { const ud = add(body, blob(24, 16), gloss(0xe2a397, { roughness: .45, clearcoat: .3 }), 0, -.47, -.42, .17, .12, .2);
    for (const a of [-1, 1]) for (const b of [-1, 1]) add(body, new THREE.CylinderGeometry(.018, .024, .09, 8), ud.material, a * .07, -.6, -.42 + b * .08); }
  // neck with dewlap
  const neck = grp(body, 0, .14, .72);
  const ng = new THREE.CylinderGeometry(.25, .34, .76, 24, 8); sculpt(ng, v => { v.z += .09 * gau(v.y, -.05, .2) * Math.max(0, v.z / .3); });
  const nm = add(neck, ng, bm, 0, .08, .3); nm.rotation.x = PI / 2 - .4;
  const head = grp(neck, 0, .28, .66);
  const hg = blob(44, 30);
  sculpt(hg, v => { const u = v.z; let w = .19 * (1 - .36 * sstep(-.2, .95, u)) + .02 * gau(u, -.5, .2), h = .19 * (1 - .28 * sstep(0, 1, u));
    let y = v.y * h; if (v.y > 0) y *= .9; if (v.y < 0 && u < .3) y *= 1.08; v.set(v.x * w, y, u * .33); });
  const hm = add(head, hg, hol ? wm : bm); hm.rotation.x = .5;
  const face = grp(head); face.rotation.x = .5;
  if (hol) add(face, blob(30, 20), bm, 0, .08, -.12, .17, .12, .16);
  const muz = add(face, blob(30, 20), gloss(hol ? 0xc49a92 : 0x2a2421, { roughness: .35, clearcoat: .5 }), 0, -.045, .3, .135, .105, .085);
  for (const s of [-1, 1]) add(face, blob(12, 8), plain(0x2a1515, { roughness: .4 }), s * .05, -.03, .375, .022, .03, .012, false);
  for (const s of [-1, 1]) eye(face, s * .165, .07, .02, .036, 0x24160c, bm);
  const earL = grp(face, .19, .1, -.14), earR = grp(face, -.19, .1, -.14);
  for (const [e, s] of [[earL, 1], [earR, -1]]) { add(e, blob(20, 14), bm, s * .12, 0, 0, .13, .028, .075); add(e, blob(16, 10), gloss(0xd99a8f, { roughness: .6, clearcoat: .1 }), s * .12, .012, .005, .1, .012, .055, false); }
  if (!calf) for (const s of [-1, 1]) add(face, taperTube(curve([[0, 0, 0], [s * .06, .04, -.01], [s * .1, .1, .03]]), .03, .01, 8, 8), gloss(0xe6d9bc, { roughness: .4, clearcoat: .2 }), s * .13, .18, -.13);
  const hipH = by - .25, low = hol ? wm : bm, hoof = gloss(0x231b15, { roughness: .45, clearcoat: .2 });
  const legs = [[.26, .58, 0], [-.26, .58, 0], [.25, -.6, 1], [-.25, -.6, 1]].map(([x, z, h]) => limb(body, x, -.25, z, { hipH, up: h ? .38 : .34, r0: h ? .17 : .13, r1: .075, r2: .052, mat: bm, low, hoof, hind: !!h }));
  const tail = grp(body, 0, .3, -.92);
  add(tail, taperTube(curve([[0, 0, 0], [0, -.12, -.07], [0, -.45, -.08], [0, -.78, -.03]]), .035, .018, 12, 8), bm);
  add(tail, blob(16, 12), furMat({ color: 0x1a1612, sheenColor: C(0x333333) }), 0, -.86, -.03, .055, .055, .14).rotation.x = PI / 2;
  shadowDecal(root, 1.5, 2.9);
  return { root, body, by, torso, tsx: 1, neck, head, earL, earR, legs, tail, bh: calf ? 1.4 : 2.15 };
}

/* ---------- sheep ---------- */
export function makeSheep(lamb) {
  const root = new THREE.Group(), inner = grp(root); inner.scale.setScalar(lamb ? .6 : rnd(.95, 1.05));
  const seed = rnd(0, 50), woolM = new THREE.MeshPhysicalMaterial({ map: WOOL.map, normalMap: WOOL.normal, normalScale: new THREE.Vector2(1.3, 1.3), color: lamb ? 0xfffbf2 : pick([0xf1eadb, 0xe9e0cc, 0xf5f0e4]), roughness: 1, sheen: 1, sheenRoughness: .8, sheenColor: C(0x8a857a) });
  const dark = lamb ? 0xe8dfd0 : pick([0x24201c, 0x2c2622, 0x24201c, 0xe7ddcc]), fm = furMat({ color: dark, sheenColor: C(dark === 0xe7ddcc ? 0x777777 : 0x3a3a3a) });
  const by = .74, body = grp(inner, 0, by, 0);
  const lump = (g, a = .2, fr = 3.2) => sculpt(g, v => { const k = 1 + (f3(v.x * fr + seed, v.y * fr, v.z * fr) - .5) * a * 2; v.multiplyScalar(k); });
  const bg = blob(64, 40); sculpt(bg, v => { v.set(v.x * .42, v.y * .38 + (v.y < 0 ? v.y * .04 : 0), v.z * .56); }); lump(bg, .13, 6.5);
  add(body, bg, woolM);
  const neck = grp(body, 0, .12, .5); const ng = blob(30, 20); sculpt(ng, v => v.set(v.x * .19, v.y * .21, v.z * .19)); lump(ng, .12, 9); add(neck, ng, woolM, 0, .05, .04);
  const head = grp(neck, 0, .16, .18);
  const hg = blob(36, 24); sculpt(hg, v => { const u = v.z; let y = v.y * .12 * (1 - .22 * sstep(0, 1, u)); if (v.y > 0) y += .016 * gau(u, .35, .25); v.set(v.x * .095 * (1 - .3 * sstep(0, 1, u)), y, u * .19); });
  const hm = add(head, hg, fm); hm.rotation.x = .55;
  const face = grp(head); face.rotation.x = .55;
  const cap = blob(24, 16); sculpt(cap, v => v.set(v.x * .12, v.y * .085, v.z * .11)); lump(cap, .14, 12); add(face, cap, woolM, 0, .085, -.08);
  for (const s of [-1, 1]) add(face, blob(10, 8), plain(0x0a0808), s * .03, -.04, .185, .012, .01, .006, false);
  for (const s of [-1, 1]) eye(face, s * .082, .03, .02, .021, 0x4a3410, fm);
  const earL = grp(face, .085, .045, -.05), earR = grp(face, -.085, .045, -.05);
  add(earL, blob(16, 10), fm, .08, 0, 0, .095, .022, .045); add(earR, blob(16, 10), fm, -.08, 0, 0, .095, .022, .045);
  const hoof = gloss(0x141010, { roughness: .5, clearcoat: .2 });
  const legs = [[.19, .3, 0], [-.19, .3, 0], [.19, -.3, 1], [-.19, -.3, 1]].map(([x, z, h]) => limb(body, x, -.24, z, { hipH: by - .24, up: .2, r0: h ? .085 : .07, r1: .042, r2: .03, mat: fm, hoof, hind: !!h }));
  const tg = blob(16, 12); sculpt(tg, v => v.set(v.x * .08, v.y * .09, v.z * .1)); lump(tg, .15, 14); add(body, tg, woolM, 0, .02, -.56);
  shadowDecal(root, .9, 1.4);
  return { root, body, by, neck, head, earL, earR, legs, bh: lamb ? .8 : 1.3 };
}

/* ---------- pig ---------- */
const PIGTAIL = taperTube(curve(Array.from({ length: 12 }, (_, i) => [Math.cos(i * .95) * .04, Math.sin(i * .95) * .04 + i * .004, -i * .011])), .014, .008, 30, 6);
export function makePig(piglet) {
  const root = new THREE.Group(), inner = grp(root); inner.scale.setScalar(piglet ? .48 : rnd(.95, 1.05));
  const sm = new THREE.MeshPhysicalMaterial({ map: PIGSKIN, color: pick([0xffffff, 0xfff0ec, 0xf8e4de]), roughness: .55, sheen: .7, sheenRoughness: .35, sheenColor: C(0x806864), normalMap: FUR, normalScale: new THREE.Vector2(.12, .12) });
  const by = .5, body = grp(inner, 0, by, 0);
  const bg = blob(60, 36); sculpt(bg, v => { const u = v.z; let y = v.y * (.33 + .02 * gau(u, .1, .5)); if (v.y > 0) y *= .92; if (v.y < 0) y -= .05 * gau(u, 0, .5) * (-v.y);
    v.set(v.x * (.3 + .03 * gau(u, .45, .3) + .02 * gau(u, -.5, .3)), y, u * .6); });
  const torso = add(body, bg, sm);
  const neck = grp(body, 0, .04, .48), head = grp(neck, 0, 0, .06);
  const hg = blob(40, 28); sculpt(hg, v => { const u = v.z; let w = .23 * (1 - .45 * sstep(-.3, 1, u)), h = .21 * (1 - .42 * sstep(-.2, 1, u)); if (v.y < 0) w += .03 * gau(u, -.3, .3); v.set(v.x * w, v.y * h, u * .25); });
  add(head, hg, sm, 0, 0, .06);
  const sn = new THREE.CylinderGeometry(.088, .1, .08, 28); sn.rotateX(PI / 2);
  add(head, sn, gloss(0xe39893, { roughness: .4, clearcoat: .4 }), 0, -.04, .32);
  for (const s of [-1, 1]) add(head, blob(12, 8), plain(0x5a2222, { roughness: .4 }), s * .034, -.04, .362, .018, .026, .006, false);
  for (const s of [-1, 1]) eye(head, s * .1, .075, .14, .017, 0x1a0f0a, sm);
  const eg = new THREE.PlaneGeometry(.15, .17, 4, 4).translate(0, .085, 0); sculpt(eg, v => { v.x *= 1 - v.y / .17 * .7; v.z = (v.y / .17) ** 2 * .05; });
  const earM = sm.clone(); earM.side = THREE.DoubleSide;
  const earL = grp(head, .12, .15, 0), earR = grp(head, -.12, .15, 0); add(earL, eg, earM); add(earR, eg, earM);
  earL.rotation.set(.6, 0, -.5); earR.rotation.set(.6, 0, .5);
  const hoof = gloss(0x4a3428, { roughness: .5, clearcoat: .2 });
  const legs = [[.16, .32, 0], [-.16, .32, 0], [.16, -.34, 1], [-.16, -.34, 1]].map(([x, z, h]) => limb(body, x, -.17, z, { hipH: by - .17, up: .13, r0: h ? .1 : .085, r1: .055, r2: .042, mat: sm, hoof, hind: !!h }));
  const tail = new THREE.Mesh(PIGTAIL, sm); tail.position.set(0, .12, -.6); body.add(tail);
  shadowDecal(root, .8, 1.3);
  return { root, body, by, torso, neck, head, earL, earR, legs, tail, bh: piglet ? .6 : 1.05 };
}

/* ---------- chicken ---------- */
const iri = () => new THREE.MeshPhysicalMaterial({ color: 0x0b1a12, roughness: .28, metalness: .25, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [250, 650], side: THREE.DoubleSide });
export function makeChicken(kind) {
  const chick = kind === 'chick', roo = kind === 'rooster';
  const root = new THREE.Group(), inner = grp(root); inner.scale.setScalar(chick ? .5 : roo ? 1.18 : rnd(.95, 1.05));
  const F = FEATH[chick ? 'gold' : kind];
  const bm = chick ? new THREE.MeshPhysicalMaterial({ color: 0xf7dd6a, roughness: 1, sheen: 1, sheenRoughness: .9, sheenColor: C(0xfff3b0) })
    : new THREE.MeshPhysicalMaterial({ map: F.map, normalMap: F.normal, normalScale: new THREE.Vector2(.8, .8), roughness: .85, sheen: .6, sheenRoughness: .5, sheenColor: C(0x999999) });
  const hackM = roo ? new THREE.MeshPhysicalMaterial({ map: FEATH.hackle.map, normalMap: FEATH.hackle.normal, roughness: .5, sheen: 1, sheenColor: C(0xffc060) }) : bm;
  const by = .36, body = grp(inner, 0, by, 0);
  const bg = blob(48, 32); sculpt(bg, v => { const u = v.z; let y = v.y * (.19 + .02 * gau(u, .3, .4));
    y += .1 * sstep(0, -1, u) * (v.y > -.2 ? 1 : .3); if (v.y < 0) y -= .03 * gau(u, -.35, .3);
    v.set(v.x * (.2 * (1 - .3 * sstep(.1, -1, u))), y, u * .26); });
  add(body, bg, bm);
  const tail = grp(body, 0, .14, -.22);
  if (chick) add(tail, SPH, bm, 0, -.05, 0, .05, .05, .05);
  else if (roo) { const m = iri(); for (let i = 0; i < 7; i++) { const s = (i - 3) * .028, L = .3 + (3 - Math.abs(i - 3)) * .06;
      const g = taperTube(curve([[s, 0, 0], [s * 1.3, .2, -.06], [s * 1.6, .28, -.2], [s * 1.8, .14, -L]]), .022, .006, 16, 5); g.scale(1, 1, 1); const mm = add(tail, g, m); mm.scale.x = .45; }
    for (let i = 0; i < 5; i++) { const c = add(tail, new THREE.PlaneGeometry(.06, .22).translate(0, .11, 0), new THREE.MeshStandardMaterial({ map: CARD.brown, alphaTest: .5, side: THREE.DoubleSide, roughness: .6 }), (i - 2) * .03, 0, 0); c.rotation.set(-.4, 0, (i - 2) * .25); } }
  else { const cm = new THREE.MeshStandardMaterial({ map: CARD[kind] || CARD.brown, alphaTest: .5, side: THREE.DoubleSide, roughness: .8 });
    for (let i = 0; i < 9; i++) { const c = add(tail, new THREE.PlaneGeometry(.07, .2).translate(0, .1, 0), cm, (i - 4) * .018, 0, 0); c.rotation.set(-.35 - Math.abs(i - 4) * .05, 0, (i - 4) * .16); } }
  const wm = chick ? bm : new THREE.MeshPhysicalMaterial({ map: F.map, normalMap: F.normal, color: 0xd8d8d8, roughness: .85, sheen: .5, sheenColor: C(0x888888) });
  const wingL = grp(body, .17, .07, .02), wingR = grp(body, -.17, .07, .02);
  const wg = blob(28, 18); sculpt(wg, v => { const u = v.z; v.set(v.x * .045, v.y * .12 * (1 - .4 * sstep(0, -1, u)), u * .19); });
  add(wingL, wg, wm, .015, -.06, -.04); add(wingR, wg, wm, -.015, -.06, -.04);
  const neck = grp(body, 0, .12, .16); const ngg = blob(24, 16); sculpt(ngg, v => v.set(v.x * .085, v.y * .12, v.z * .085)); add(neck, ngg, hackM, 0, .07, .015).rotation.x = .25;
  const head = grp(neck, 0, .17, .045);
  add(head, blob(28, 20), hackM, 0, 0, 0, .075, .078, .088);
  const bk = new THREE.ConeGeometry(.024, .075, 14); bk.rotateX(PI / 2); sculpt(bk, v => { v.y -= (Math.max(0, v.z + .01) ** 2) * 3.5; });
  add(head, bk, gloss(0xd6ab52, { roughness: .35, clearcoat: .4 }), 0, -.012, .1);
  if (!chick) { const rm = gloss(0xc11519, { roughness: .4, clearcoat: .3 }), n = roo ? 5 : 4;
    for (let i = 0; i < n; i++) add(head, blob(16, 10), rm, 0, .07 + (roo ? .03 : .015) * Math.sin((i + .5) / n * PI) + .01, .07 - i * .033, .012, roo ? .045 : .03, .022);
    for (const s of [-1, 1]) add(head, blob(16, 10), rm, s * .013, -.07, .07, .014, roo ? .045 : .028, .02);
    for (const s of [-1, 1]) add(head, blob(12, 8), gloss(kind === 'white' ? 0xf3f0e8 : 0xb8302a, { roughness: .4 }), s * .07, -.015, -.01, .006, .018, .014, false); }
  for (const s of [-1, 1]) eye(head, s * .062, .02, .04, .016, 0xc77a16);
  const lm = gloss(chick ? 0xf0b040 : 0xe2ad38, { roughness: .45, clearcoat: .2 }), legL = grp(body, .07, -.12, .02), legR = grp(body, -.07, -.12, .02);
  for (const L of [legL, legR]) { add(L, blob(16, 12), bm, 0, .03, 0, .06, .07, .06);
    add(L, new THREE.CylinderGeometry(.014, .017, .2, 10).translate(0, -.1, 0), lm, 0, -.01, 0);
    for (let k = -1; k <= 1; k++) { const t = add(L, new THREE.CapsuleGeometry(.007, .07, 3, 6), lm, k * .022, -.235, .04); t.rotation.set(PI / 2, 0, -k * .45); }
    add(L, new THREE.CapsuleGeometry(.006, .04, 3, 6), lm, 0, -.23, -.025).rotation.x = -PI / 2.4; }
  shadowDecal(root, .4, .5);
  return { root, body, by, neck, head, wingL, wingR, legL, legR, tail, bh: chick ? .4 : roo ? 1.05 : .88 };
}

/* ---------- duck ---------- */
export function makeDuck(kind) {
  const root = new THREE.Group(), body = grp(root, 0, .1, 0);
  const F = kind === 'mallard' ? FEATH.duck : FEATH.duckhen, white = kind === 'white';
  const bm = new THREE.MeshPhysicalMaterial({ map: white ? FEATH.white.map : F.map, normalMap: (white ? FEATH.white : F).normal, roughness: .6, sheen: .6, sheenColor: C(0x999999) });
  const bg = blob(40, 26); sculpt(bg, v => { const u = v.z; let y = v.y * .11; if (u < -.5) y += .06 * sstep(-.5, -1, u); v.set(v.x * .16 * (1 - .25 * sstep(.2, 1, Math.abs(u))), y, u * .27); });
  add(body, bg, bm);
  if (kind === 'mallard') { add(body, blob(24, 16), new THREE.MeshPhysicalMaterial({ color: 0x5a2a18, roughness: .5, sheen: .5, sheenColor: C(0x884422) }), 0, .02, .16, .13, .09, .1);
    for (const s of [-1, 1]) add(body, new THREE.BoxGeometry(.01, .025, .06), gloss(0x2a3fb0, { roughness: .3, iridescence: 1 }), s * .158, .03, -.06, 1, 1, 1, false); }
  const hm = kind === 'mallard' ? new THREE.MeshPhysicalMaterial({ color: 0x0c4a24, roughness: .25, metalness: .2, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [300, 700] }) : bm;
  const neck = grp(body, 0, .05, .17); add(neck, blob(20, 14), hm, 0, .07, 0, .055, .1, .055);
  if (kind === 'mallard') add(neck, new THREE.TorusGeometry(.056, .009, 6, 20), plain(0xffffff), 0, .0, 0, 1, 1, 1, false).rotation.x = PI / 2;
  const head = grp(neck, 0, .16, .02); add(head, blob(24, 18), hm, 0, 0, 0, .07, .068, .085);
  const bill = blob(20, 12); sculpt(bill, v => v.set(v.x * .04 * (1 - .2 * v.z), v.y * .016, v.z * .065)); add(head, bill, gloss(kind === 'mallard' ? 0xc8b23a : 0xe8902a, { roughness: .4 }), 0, -.02, .1);
  for (const s of [-1, 1]) eye(head, s * .058, .018, .035, .013, 0x1a0e08);
  shadowDecal(root, .3, .45).material.opacity = .4;
  return { root, body, neck, head, bh: .55 };
}

/* ---------- farmer ---------- */
export function makeFarmer() {
  const root = new THREE.Group(), g = grp(root);
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xbd8460, roughness: .55, sheen: .35, sheenRoughness: .4, sheenColor: C(0xffc8a8) });
  const shirt = new THREE.MeshPhysicalMaterial({ map: PLAID.map, normalMap: PLAID.normal, roughness: .9, sheen: .6, sheenRoughness: .6, sheenColor: C(0x3a5a3a) });
  const denim = new THREE.MeshPhysicalMaterial({ map: DENIM.map, normalMap: DENIM.normal, roughness: .85, sheen: .3, sheenColor: C(0x445577) });
  const boot = gloss(0x4a2d1a, { roughness: .45, clearcoat: .25 }), hair = new THREE.MeshPhysicalMaterial({ color: 0x1a120c, roughness: .6, sheen: 1, sheenColor: C(0x554433), normalMap: FUR });
  const hips = grp(g, 0, .96, 0);
  const pel = blob(32, 20); sculpt(pel, v => v.set(v.x * .17, v.y * .13, v.z * .12)); add(hips, pel, denim, 0, .04, 0).rotation.x = PI / 2;
  const tg = new THREE.SphereGeometry(1, 40, 30); sculpt(tg, v => { const y = v.y; let w = .17 + .035 * gau(y, .35, .3) + .06 * sstep(.45, .85, y) * (1 - sstep(.9, 1, y)); v.set(v.x * w, y * .3, v.z * (.115 + .02 * gau(y, .3, .3))); });
  add(hips, tg, shirt, 0, .38, 0);
  const bib = new THREE.BoxGeometry(.25, .27, .03, 4, 4, 1); sculpt(bib, v => { v.z += -(v.x * v.x) * 1.4; }); add(hips, bib, denim, 0, .27, .118);
  add(hips, new THREE.BoxGeometry(.1, .07, .01), denim, 0, .3, .138);
  for (const s of [-1, 1]) { const st = add(hips, new THREE.BoxGeometry(.04, .36, .02), denim, s * .085, .55, .03); st.rotation.x = -.25; add(hips, new THREE.CylinderGeometry(.016, .016, .01, 12), gloss(0xc9b07a, { metalness: .8 }), s * .085, .41, .133).rotation.x = PI / 2; }
  const neck = grp(hips, 0, .74, 0); add(neck, new THREE.CylinderGeometry(.052, .06, .12, 16), skin, 0, .02, 0);
  const head = grp(neck, 0, .17, .01);
  const hg = new THREE.SphereGeometry(1, 48, 36); sculpt(hg, v => { let x = v.x * .095, y = v.y * .125, z = v.z * .108; if (v.y < 0) { x *= 1 - .28 * (-v.y); z *= 1 - .1 * (-v.y); }
    z += .012 * gau(v.y, .32, .12) * Math.max(0, v.z); v.set(x, y, z); });
  add(head, hg, skin);
  const nose = blob(16, 12); sculpt(nose, v => v.set(v.x * .018, v.y * .024 - v.z * .01, v.z * .022)); add(head, nose, skin, 0, -.005, .105);
  for (const s of [-1, 1]) { const eg = grp(head, s * .038, .02, .088); add(eg, SPH, gloss(0xf4efe8, { roughness: .2 }), 0, 0, 0, .015, .013, .01, false); add(eg, SPH, gloss(0x2a1a0e), 0, 0, .008, .008, .008, .005, false);
    add(head, new THREE.BoxGeometry(.034, .007, .01), hair, s * .039, .043, .097, 1, 1, 1, false).rotation.z = -s * .12;
    add(head, blob(12, 10), skin, s * .095, 0, -.005, .012, .028, .018); }
  add(head, new THREE.TorusGeometry(.022, .004, 6, 14, PI * .8), gloss(0x8a3a30, { roughness: .5 }), 0, -.05, .095, 1, 1, 1, false).rotation.z = PI * 1.1;
  const hr = new THREE.SphereGeometry(1, 36, 18, 0, TAU, 0, PI * .55); sculpt(hr, v => { const k = 1 + (f3(v.x * 6, v.y * 6, v.z * 6) - .5) * .12; v.set(v.x * .1 * k, v.y * .13 * k, v.z * .113 * k); });
  add(head, hr, hair, 0, .01, -.008).rotation.x = -.2;
  const hat = grp(head, 0, .085, -.005); hat.rotation.x = -.1;
  const strawM = new THREE.MeshStandardMaterial({ map: STRAWW.map, normalMap: STRAWW.normal, roughness: .9, side: THREE.DoubleSide });
  const brim = new THREE.CylinderGeometry(.3, .3, .012, 48, 1); sculpt(brim, v => { v.y += (v.x * v.x) * .55 - (v.z * v.z) * .08; }); add(hat, brim, strawM);
  const cr = new THREE.CylinderGeometry(.125, .145, .14, 36, 3); sculpt(cr, v => { if (v.y > .05) v.y -= .025 * gau(v.x, 0, .05); }); add(hat, cr, strawM, 0, .075, 0);
  add(hat, new THREE.CylinderGeometry(.147, .147, .035, 36, 1, true), plain(0x2f6b2a, { side: THREE.DoubleSide }), 0, .025, 0);
  const arm = s => { const a = grp(hips, s * .2, .64, 0); add(a, blob(16, 12), shirt, 0, -.01, 0, .06, .065, .06);
    add(a, new THREE.CylinderGeometry(.05, .058, .29, 16).translate(0, -.15, 0), shirt);
    const el = grp(a, 0, -.29, 0); add(el, new THREE.CylinderGeometry(.052, .052, .06, 16), shirt, 0, -.01, 0);
    add(el, new THREE.CylinderGeometry(.036, .046, .25, 16).translate(0, -.14, 0), skin);
    const hd = blob(16, 12); sculpt(hd, v => v.set(v.x * .028, v.z * .07 - .02, v.y * .042)); add(el, hd, skin, 0, -.3, .005);
    add(el, new THREE.CapsuleGeometry(.012, .03, 3, 8), skin, s * -.025, -.27, .03).rotation.z = s * .5;
    el.rotation.x = -.22; a.userData.elbow = el; a.rotation.z = s * .1; return a; };
  const armL = arm(1), armR = arm(-1);
  const leg = s => { const l = grp(hips, s * .095, 0, 0); add(l, new THREE.CylinderGeometry(.075, .088, .46, 18).translate(0, -.23, 0), denim);
    const kn = grp(l, 0, -.46, 0); add(kn, new THREE.CylinderGeometry(.06, .072, .42, 18).translate(0, -.21, 0), denim);
    const bt = new THREE.BoxGeometry(.11, .1, .27, 6, 4, 8); sculpt(bt, v => { const r = Math.hypot(v.x / .055, v.y / .05); if (v.z > .05) { v.y *= 1 - (v.z - .05) * 1.6 * (v.y > 0 ? 1 : 0); v.x *= 1 - (v.z - .05) * .9; } });
    add(kn, bt, boot, 0, -.46, .035); add(kn, new THREE.CylinderGeometry(.068, .07, .1, 16), boot, 0, -.38, 0);
    l.userData.knee = kn; return l; };
  const legL = leg(1), legR = leg(-1);
  shadowDecal(root, .8, .8);
  return { root, hips, head, armL, armR, legL, legR };
}
export const sheepSeed = () => 0;
