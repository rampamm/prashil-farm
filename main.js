/* Prashil's Farm: cinematic world. Everything is built and painted in code. */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V3, PI, TAU, rnd, lerp, clamp, sstep, angLerp, pick, gau, hash, noise, fbm, f3, add, grp, mtx, sculpt, blob, worldUV, tbox, taperTube, curve } from './core.js';
import * as TX from './tex.js';
import { initCreatures, makeCow, makeSheep, makePig, makeChicken, makeDuck, makeFarmer } from './creatures.js';
const T = THREE;
const UI = window.UI;
let glOK = false;
try { const c = document.createElement('canvas'); glOK = !!c.getContext('webgl2'); } catch (e) {}
if (!glOK) UI.fail(); else boot().catch(e => { console.error(e); UI.fail(); });

async function boot() {
const $ = s => document.querySelector(s);
const isTouch = matchMedia('(pointer:coarse)').matches;
const CZ = -16, PLAY = 50.5;
const yieldUI = async m => { if (UI.loading) UI.loading(m); await new Promise(r => setTimeout(r, 20)); };
function hAt(x, z) { const d = Math.hypot(x, z - CZ); if (d < 57) return 0; const k = d - 57; return Math.max(0, k * k * .0055 * (.5 + fbm(x * .02, z * .02)) + (fbm(x * .04, z * .04) - .4) * k * .22); }

/* ---------- renderer, post-processing, sky, light ---------- */
const canvas = $('#scene');
const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
let PR = Math.min(devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(PR);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = .66;
TX.setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const scene = new T.Scene();
scene.fog = new T.FogExp2(0xc4d6e2, .0034);
const camera = new T.PerspectiveCamera(50, 1, .1, 4000);
const composer = new EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: isTouch ? 0 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new T.Vector2(256, 256), .3, .5, 2.2); composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uWarm: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uT,uWarm;varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;float l=dot(c,vec3(.299,.587,.114));
  c=mix(c,c*c*(3.-2.*c),.22);c+=vec3(.025,.01,-.02)*l*(1.+uWarm*1.5)+vec3(-.008,.0,.014)*(1.-l);
  c=mix(vec3(l),c,1.06+uWarm*.08);vec2 d=vUv-.5;c*=1.-dot(d,d)*.62;c+=(h(vUv*913.+uT)-.5)*.018;gl_FragColor=vec4(c,1.);}` });
composer.addPass(grade);
let baseFov = 50;
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; baseFov = w < h ? 62 : 50; camera.fov = baseFov; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const sky = new Sky(); sky.scale.setScalar(5000); scene.add(sky);
const SU = sky.material.uniforms; SU.turbidity.value = 4; SU.rayleigh.value = 1.1; SU.mieCoefficient.value = .004; SU.mieDirectionalG.value = .86;
const envScene = new T.Scene(), envSky = new Sky(); envSky.scale.setScalar(5000); envScene.add(envSky);
const envGround = new T.Mesh(new T.CircleGeometry(4000, 32), new T.MeshBasicMaterial({ color: 0x3c4a22 })); envGround.rotation.x = -PI / 2; envGround.position.y = -20; envScene.add(envGround);
const pmrem = new T.PMREMGenerator(renderer); let envRT = null;
const sunDir = new V3(), sunOff = new V3();
const sun = new T.DirectionalLight(0xfff0dc, 3.4);
const SM = isTouch ? 2048 : 4096; sun.castShadow = true; sun.shadow.mapSize.set(SM, SM);
Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 220 });
sun.shadow.bias = -.00025; sun.shadow.normalBias = .035; scene.add(sun, sun.target);
const hemi = new T.HemisphereLight(0xd8e8ff, 0x4a5a26, .3); scene.add(hemi);
function setSun(elev, az, env = true) {
  sunDir.setFromSphericalCoords(1, T.MathUtils.degToRad(90 - elev), T.MathUtils.degToRad(az));
  SU.sunPosition.value.copy(sunDir); sunOff.copy(sunDir).multiplyScalar(80);
  if (!env) return;
  const EU = envSky.material.uniforms; for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) EU[k].value = SU[k].value; EU.sunPosition.value.copy(sunDir);
  const old = envRT; envRT = pmrem.fromScene(envScene, 0, .1, 12000); scene.environment = envRT.texture; if (old) old.dispose();
}
setSun(24, -36);

/* ---------- shared helpers ---------- */
const matCache = {};
function M(c, o = {}) { const k = c + JSON.stringify(o); return matCache[k] || (matCache[k] = new T.MeshStandardMaterial(Object.assign({ color: c, roughness: .8, metalness: 0 }, o))); }
const SPH = new T.SphereGeometry(1, 24, 16), SPHlo = new T.SphereGeometry(1, 10, 8), BOX = new T.BoxGeometry(1, 1, 1);
const CYL = new T.CylinderGeometry(1, 1, 1, 16), CONE = new T.ConeGeometry(1, 1, 16);
function inst(geo, mat, mats, shadow = false, cols) { const im = new T.InstancedMesh(geo, mat, mats.length); mats.forEach((m, i) => im.setMatrixAt(i, m)); if (cols) cols.forEach((c, i) => im.setColorAt(i, c));
  im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); return im; }
const windU = { value: 0 }, playerU = { value: new V3(0, 0, 999) };
const ease = (dt, k) => Math.min(1, dt * k);
// wind sway for instanced foliage (offset grows with height inside the instance)
function sway(mat, amp, key) {
  mat.onBeforeCompile = sh => { sh.uniforms.uT = windU;
    sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      float hh = max(position.y, 0.) * ${amp.toFixed(3)}, g = sin(uT * .8 + ip.x * .06 + ip.z * .05) * .5 + .7;
      transformed.x += (sin(uT * 1.7 + ip.x * .35 + ip.z * .21) * .4 + g) * hh * hh;
      transformed.z += cos(uT * 1.3 + ip.x * .17 + ip.z * .31) * hh * hh * .35;`); };
  mat.customProgramCacheKey = () => 'sway' + amp + (key || ''); return mat; }
const doubleFace = g => { const b = g.clone(), idx = b.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; } return mergeGeometries([g, b]); };

/* ---------- textures & materials ---------- */
await yieldUI('Painting textures…');
initCreatures();
const GRASS = TX.grassGround(), DIRT = TX.dirt(), SOIL = TX.dirt(1);
const W_RAW = TX.wood({ boards: 6 }), W_PAINT = TX.wood({ boards: 6, paint: 1 }), W_FENCE = TX.wood({ boards: 2 });
const SHING = TX.shingles(), CORR = TX.corrugated(), STONE = TX.stone(), BARK = TX.bark(), STRAW = TX.straw();
const LEAF = TX.leaves(), LEAF2 = TX.leaves([.33, .5, .17]), NEED = TX.leaves([.2, .36, .2], true), WATERN = TX.waterNormal();
const DOT = TX.softDot(), CLOUD = TX.cloud();
const sm = (t, o) => new T.MeshStandardMaterial(Object.assign({ map: t.map, normalMap: t.normal, roughness: .85 }, o));
const clap = W_PAINT.map.clone(); clap.rotation = PI / 2; clap.needsUpdate = true; const clapN = W_PAINT.normal.clone(); clapN.rotation = PI / 2; clapN.needsUpdate = true;
const MAT = {
  barn: sm(W_PAINT, { color: 0x9c2f24 }), trim: sm(W_PAINT, { color: 0xf0ece2 }), house: new T.MeshStandardMaterial({ map: clap, normalMap: clapN, color: 0xe8dcc2, roughness: .85 }),
  door: sm(W_PAINT, { color: 0x2d5238 }), wood: sm(W_RAW, { color: 0xb08d66 }), dark: sm(W_RAW, { color: 0x6f5a46 }), fence: sm(W_FENCE, { color: 0x9b8b7a, roughness: .95 }),
  shingle: sm(SHING, { color: 0x6e3a2e, roughness: .9 }), metal: sm(CORR, { color: 0xb9bdc2, metalness: .55, roughness: .42 }), stone: sm(STONE, { color: 0xcfc7ba, roughness: .95 }),
  straw: sm(STRAW, { color: 0xe9cf8a, roughness: 1 }), iron: M(0x3c3d40, { metalness: .75, roughness: .45 }), galv: M(0xb4b9be, { metalness: .8, roughness: .35 }),
  glass: new T.MeshPhysicalMaterial({ color: 0x1e2a33, roughness: .04, metalness: .1, clearcoat: 1, envMapIntensity: 1.6 }),
  water: new T.MeshPhysicalMaterial({ color: 0x0f3a44, roughness: .05, metalness: 0, transparent: true, opacity: .9, normalMap: WATERN, normalScale: new T.Vector2(.45, .45), clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.4 }),
  red: new T.MeshPhysicalMaterial({ color: 0xb3261e, roughness: .35, clearcoat: .8, clearcoatRoughness: .2 }), white: M(0xf2efe8, { roughness: .6 })
};
for (const k of ['barn', 'trim', 'door', 'wood', 'dark', 'fence']) MAT[k].map.repeat.set(1, 1);
WATERN.repeat.set(3, 3);

/* ---------- layout ---------- */
const boxes = [], circles = [], ells = [];
const STN = {
  welcome:  { t: [2.2, 6.2],   arrive: [.6, 8.6],   look: [2.8, 3.6],   r: 3.6 },
  chickens: { t: [-12.6, -8],  arrive: [-10.8, -8],  look: [-20, -8],   r: 3.8 },
  cows:     { t: [12.4, -8],   arrive: [10.6, -8],   look: [22, -8],    r: 3.8 },
  cane:     { t: [0, -40.6],   arrive: [0, -38.4],   look: [0, -50],    r: 3.8 },
  sheep:    { t: [-12.4, -32], arrive: [-10.6, -32], look: [-20, -32],  r: 3.8 },
  pigs:     { t: [11.4, -32],  arrive: [9.6, -32],   look: [18, -32],   r: 3.8 },
  mail:     { t: [-5.2, 6.8],  arrive: [-3.6, 5.4],  look: [-6.4, 8.6], r: 3.2 }
};
const PATHS = [
  [[0, 3], [0, -8], [0, -20], [0, -32], [0, -40.6]],
  [[0, -8], [-6, -8.5], [-12.6, -8]], [[0, -8], [6, -7.5], [12.4, -8]],
  [[0, -32], [-6, -31.5], [-12.4, -32]], [[0, -32], [6, -32.5], [11.4, -32]],
  [[0, 2], [-3, 4.6], [-5.2, 6.8], [-8.6, 9.4]], [[0, 2], [6, 6.5], [11.5, 9.8]]
];
const PLAZA = { x: 0, z: 2, r: 5.2 };
const POND = { x: 19, z: 13, rx: 7, rz: 4.8 };
const CANE = { x0: -11, x1: 11, z0: -56, z1: -44 };
const PENS = [[-20, -8, 10, 8], [22, -8, 16, 12], [-20, -32, 11, 9], [18, -32, 10, 8]];
const pathPts = [];
PATHS.forEach(pts => { const c = new T.CatmullRomCurve3(pts.map(([x, z]) => new V3(x, 0, z))); c.getSpacedPoints(Math.ceil(c.getLength() / .4)).forEach(p => pathPts.push(p)); });

/* ---------- ground: splat map (R worn dirt, G mud, B tilled soil) ---------- */
await yieldUI('Laying the land…');
const SPL = { x0: -64, z0: -80, S: 128, N: 1024 };
const spc = TX.mk(SPL.N), sgc = spc.getContext('2d'); sgc.fillStyle = '#000'; sgc.fillRect(0, 0, SPL.N, SPL.N); sgc.globalCompositeOperation = 'lighter';
const sX = x => (x - SPL.x0) / SPL.S * SPL.N, sZ = z => (z - SPL.z0) / SPL.S * SPL.N, sM = m => m / SPL.S * SPL.N;
function brush(x, z, r, rgb, a) { const g = sgc.createRadialGradient(sX(x), sZ(z), 0, sX(x), sZ(z), sM(r)); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(.5, `rgba(${rgb},${a * .7})`); g.addColorStop(1, `rgba(${rgb},0)`);
  sgc.fillStyle = g; sgc.beginPath(); sgc.arc(sX(x), sZ(z), sM(r), 0, TAU); sgc.fill(); }
pathPts.forEach(p => brush(p.x + rnd(-.25, .25), p.z + rnd(-.25, .25), rnd(1.5, 2), '255,0,0', .32));
for (let i = 0; i < 60; i++) { const a = rnd(0, TAU), r = Math.sqrt(Math.random()) * PLAZA.r; brush(PLAZA.x + Math.cos(a) * r, PLAZA.z + Math.sin(a) * r, rnd(1.5, 3), '255,0,0', .35); }
PENS.forEach(([x, z, w, d]) => { for (let i = 0; i < w * d * .5; i++) brush(x + rnd(-w / 2, w / 2), z + rnd(-d / 2, d / 2), rnd(.6, 1.6), '255,0,0', rnd(.08, .22)); });
for (let i = 0; i < 40; i++) brush(-20 + rnd(-4.5, 4.5), -8 + rnd(-3.5, 3.5), rnd(.8, 1.5), '255,0,0', .25);
for (let i = 0; i < 30; i++) brush(19.6 + rnd(-2, 2), -33.8 + rnd(-1.3, 1.3), rnd(.8, 1.6), '0,255,0', .35);
for (let i = 0; i < 26; i++) brush(32.8 + rnd(-1, 1), -8 + rnd(-2, 2), rnd(1, 2), '255,0,0', .3);
for (let i = 0; i < 70; i++) { const a = i / 70 * TAU; brush(POND.x + Math.cos(a) * POND.rx, POND.z + Math.sin(a) * POND.rz, 1.2, '120,90,0', .4); }
{ const g = sgc.createRadialGradient(0, 0, 0, 0, 0, 1); sgc.save(); sgc.translate(sX(POND.x), sZ(POND.z)); sgc.scale(sM(POND.rx), sM(POND.rz)); g.addColorStop(0, 'rgba(0,255,0,1)'); g.addColorStop(1, 'rgba(0,255,0,.6)'); sgc.fillStyle = g; sgc.beginPath(); sgc.arc(0, 0, 1, 0, TAU); sgc.fill(); sgc.restore(); }
sgc.fillStyle = 'rgba(0,0,255,1)'; sgc.fillRect(sX(CANE.x0 - .6), sZ(CANE.z0 - .6), sM(CANE.x1 - CANE.x0 + 1.2), sM(CANE.z1 - CANE.z0 + 1.2));
const SD = sgc.getImageData(0, 0, SPL.N, SPL.N).data;
const splatAt = (x, z) => { const i = (clamp(sZ(z) | 0, 0, SPL.N - 1) * SPL.N + clamp(sX(x) | 0, 0, SPL.N - 1)) * 4; return [SD[i] / 255, SD[i + 1] / 255, SD[i + 2] / 255]; };
const splatTex = TX.tex(spc, false, false); splatTex.flipY = false; splatTex.needsUpdate = true;
{
  const S = 1400, seg = 260, g = new T.PlaneGeometry(S, S, seg, seg); g.rotateX(-PI / 2); g.translate(0, 0, CZ);
  const p = g.attributes.position, col = [], c = new T.Color();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, hAt(x, z)); const n = fbm(x * .03 + 7, z * .03), m = fbm(x * .008, z * .008);
    c.setRGB(1, 1, 1).lerp(new T.Color(1.15, 1.05, .7), sstep(.55, .75, n) * .5).lerp(new T.Color(.8, .9, .75), sstep(.5, .3, m) * .4); col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const gm = new T.MeshStandardMaterial({ map: GRASS, vertexColors: true, roughness: .95 });
  gm.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tSplat: { value: splatTex }, tDirt: { value: DIRT.map }, tSoil: { value: SOIL.map }, uSB: { value: new T.Vector3(SPL.x0, SPL.z0, SPL.S) } });
    sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = 'uniform sampler2D tSplat,tDirt,tSoil;uniform vec3 uSB;varying vec3 vW;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `vec2 wq=vW.xz;vec3 gA=texture2D(map,wq*.21).rgb,gB=texture2D(map,wq*.037+.31).rgb;vec3 gc=mix(gA,gA*gB*2.3,.45);
        vec4 sp=texture2D(tSplat,(wq-uSB.xy)/uSB.z);float nz=texture2D(map,wq*.011).g;float dm=smoothstep(.3,.62,sp.r+(nz-.33)*.7);
        vec3 dc=texture2D(tDirt,wq*.32).rgb;vec3 cc=mix(gc,dc,dm);float mud=smoothstep(.25,.6,sp.g);cc=mix(cc,dc*vec3(.26,.19,.13),mud);
        cc=mix(cc,texture2D(tSoil,wq*.4).rgb,smoothstep(.3,.6,sp.b));diffuseColor.rgb*=cc;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*(1.-.35*mud);');
  };
  const ground = new T.Mesh(g, gm); ground.receiveShadow = true; ground.name = 'ground'; scene.add(ground);
}
const walkables = [];

/* ---------- grass: dense instanced blades, wind, bends away from the farmer ---------- */
await yieldUI('Growing the grass…');
const BLADE = (() => { const segs = 4, pos = [], col = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) { const t = i / segs, w = .028 * (1 - t * .9), z = t * t * .2, c = .25 + .75 * t; pos.push(-w, t, z, w, t, z); col.push(c, c, c, c, c, c); uv.push(0, t, 1, t); }
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const v = new V3(n.getX(i), n.getY(i), n.getZ(i)).lerp(new V3(0, 1, 0), .65).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return doubleFace(g); })();
const grassMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .75 });
grassMat.onBeforeCompile = sh => { sh.uniforms.uT = windU; sh.uniforms.uP = playerU;
  sh.vertexShader = 'uniform float uT;uniform vec3 uP;varying float vTip;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vTip=uv.y;vec3 ip=vec3(instanceMatrix[3][0],instanceMatrix[3][1],instanceMatrix[3][2]);float h=position.y;
    float gust=sin(uT*.9+ip.x*.07+ip.z*.05)*.5+.5;gust*=gust;float fl=sin(uT*4.3+ip.x*1.7+ip.z*1.3)*.07;
    vec2 wd=normalize(vec2(1.,.45));float bend=(gust*.5+.14+fl)*h*h;vec3 off=vec3(wd.x*bend,-bend*.3,wd.y*bend);
    vec2 aw=ip.xz-uP.xz;float dd=length(aw);float pu=(1.-smoothstep(.25,1.1,dd))*h*1.3;if(dd>.001){off.xz+=aw/dd*pu;off.y-=pu*.45;}
    mat3 R=mat3(instanceMatrix);off=transpose(R)*off/max(dot(R[0],R[0]),.0001);transformed+=off;`);
  sh.fragmentShader = 'varying float vTip;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vTip*vTip*.05;'); };
grassMat.customProgramCacheKey = () => 'grass';
function solidAt(x, z) {
  if (((x - POND.x) / (POND.rx + .2)) ** 2 + ((z - POND.z) / (POND.rz + .2)) ** 2 < 1) return true;
  if (x > CANE.x0 - .4 && x < CANE.x1 + .4 && z > CANE.z0 - .4 && z < CANE.z1 + .4) return true;
  for (const b of boxes) if (b.solid && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
  for (const c of circles) if (c.solid && Math.hypot(x - c.x, z - c.z) < c.r) return true;
  return false; }
const grassChunks = [];
function plantGrass() {
  const dens = isTouch ? 8 : 20, cs = 8, gc = new T.Color();
  for (let cx = -56; cx < 56; cx += cs) for (let cz = -72; cz < 40; cz += cs) {
    const mx = cx + cs / 2, mz = cz + cs / 2; if (Math.hypot(mx, mz - CZ) > PLAY + 8) continue;
    const ms = [], cols = [], want = dens * cs * cs;
    for (let k = 0; k < want; k++) { const x = cx + Math.random() * cs, z = cz + Math.random() * cs; if (Math.hypot(x, z - CZ) > 53) continue;
      const [dr, mu, so] = splatAt(x, z), keep = 1 - sstep(.18, .5, dr) - mu - so; if (Math.random() > keep || solidAt(x, z)) continue;
      const n = fbm(x * .09, z * .09), dry = sstep(.58, .78, fbm(x * .05 + 9, z * .05)), h = rnd(.2, .44) * (1 - dr * .75) * (.75 + n * .5), s = rnd(.8, 1.2);
      ms.push(mtx(x, 0, z, rnd(0, TAU), s, h, s, rnd(-.15, .15), rnd(-.15, .15)));
      gc.setHSL(lerp(rnd(.2, .25), .13, dry * .6), lerp(rnd(.36, .5), .38, dry * .5), lerp(rnd(.3, .4), .48, dry * .5)); cols.push(gc.clone()); }
    if (!ms.length) continue;
    const im = inst(BLADE, grassMat, ms, false, cols); grassChunks.push({ im, x: mx, z: mz, n: ms.length });
  }
}
function lodGrass() { const px = camera.position.x, pz = camera.position.z;
  for (const c of grassChunks) { const d = Math.hypot(c.x - px, c.z - pz); c.im.visible = d < 62; c.im.count = Math.floor(c.n * (d < 18 ? 1 : d < 32 ? .5 : d < 46 ? .24 : .12)); } }

/* ---------- fences: split-rail, weathered ---------- */
await yieldUI('Building the farm…');
const postM = [], railM = [];
function fenceLine(x0, z0, x1, z1, gate) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2)), ang = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i <= n; i++) { const t = i / n; postM.push(mtx(lerp(x0, x1, t), .58, lerp(z0, z1, t), ang + rnd(-.3, .3), .075, 1.16, .075, rnd(-.03, .03), rnd(-.03, .03))); }
  for (const y of [.45, .86]) railM.push(mtx((x0 + x1) / 2, y + rnd(-.03, .03), (z0 + z1) / 2, ang, .055, .1, L, 0, rnd(-.02, .02)));
  if (gate) railM.push(mtx((x0 + x1) / 2, .65, (z0 + z1) / 2, ang, .05, .09, Math.hypot(L, .41) * .98, Math.atan2(.41, L)));
}
function pen(cx, cz, w, d, gateSide, inset = .7) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const sides = { n: [x0, z0, x1, z0], e: [x1, z0, x1, z1], s: [x1, z1, x0, z1], w: [x0, z1, x0, z0] };
  for (const k in sides) { const [a, b, c, e] = sides[k];
    if (k === gateSide) { const mx = (a + c) / 2, mz = (b + e) / 2, ux = (c - a), uz = (e - b), L = Math.hypot(ux, uz);
      const g0 = [mx - ux / L * .9, mz - uz / L * .9], g1 = [mx + ux / L * .9, mz + uz / L * .9];
      fenceLine(a, b, g0[0], g0[1]); fenceLine(g0[0], g0[1], g1[0], g1[1], true); fenceLine(g1[0], g1[1], c, e);
    } else fenceLine(a, b, c, e); }
  boxes.push({ x0: x0 - .2, x1: x1 + .2, z0: z0 - .2, z1: z1 + .2 });
  return { x0: x0 + inset, x1: x1 - inset, z0: z0 + inset, z1: z1 - inset };
}
const penChk = pen(-20, -8, 10, 8, 'e', .5);
const penCow = pen(22, -8, 16, 12, 'w', 1.6);
const penShp = pen(-20, -32, 11, 9, 'e', .9);
const penPig = pen(18, -32, 10, 8, 'w', .8);
for (let i = 0; i < 52; i++) { const a0 = i / 52 * TAU, a1 = (i + 1) / 52 * TAU, R = 52.5;
  fenceLine(Math.sin(a0) * R, CZ + Math.cos(a0) * R, Math.sin(a1) * R, CZ + Math.cos(a1) * R); }
{ const pg = new T.CylinderGeometry(1, 1.1, 1, 7); worldUV(pg, .5); inst(pg, MAT.fence, postM, true); inst(tbox(1, 1, 1, .6, true), MAT.fence, railM, true); }

/* ---------- signs: carved, painted wood ---------- */
const clickables = [];
function signTex(title, sub, color) {
  const c = TX.mk(1024, 512), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#7a5434'); gr.addColorStop(1, '#5e3f24'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(20,10,4,.55)'; g.fillRect(0, i * 171 - 2, 1024, 4); }
  g.lineWidth = 1.4; for (let k = 0; k < 140; k++) { const y = rnd(0, 512); g.strokeStyle = `rgba(${rnd() > .5 ? '30,15,5' : '150,110,70'},${rnd(.08, .22)})`; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(300, y + rnd(-10, 10), 700, y + rnd(-10, 10), 1024, y + rnd(-8, 8)); g.stroke(); }
  g.strokeStyle = 'rgba(255,235,200,.25)'; g.lineWidth = 6; g.strokeRect(26, 26, 972, 460); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.strokeRect(32, 32, 960, 448);
  g.fillStyle = '#3a2817'; for (const [x, y] of [[48, 48], [976, 48], [48, 464], [976, 464]]) { g.beginPath(); g.arc(x, y, 9, 0, TAU); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = 132; do { g.font = `600 ${fs}px Fraunces, Georgia, serif`; fs -= 4; } while (g.measureText(title).width > 860 && fs > 50);
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(title, 515, 208); g.fillStyle = 'rgba(255,230,190,.2)'; g.fillText(title, 509, 202); g.fillStyle = '#f3e6c8'; g.fillText(title, 512, 205);
  g.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(0,0,0,${rnd(.05, .25)})`; g.fillRect(rnd(80, 944), rnd(130, 280), rnd(1, 4), rnd(1, 3)); } g.globalCompositeOperation = 'source-over';
  fs = 56; do { g.font = `600 ${fs}px Manrope, Arial, sans-serif`; fs -= 2; } while (g.measureText(sub).width > 820 && fs > 26);
  g.fillStyle = color; g.fillRect(372, 312, 280, 5);
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillText(sub, 514, 384); g.fillStyle = '#e9d7ad'; g.fillText(sub, 512, 382);
  return TX.tex(c, true, false);
}
const signs = {};
function makeSign(id, x, z, ry, title, sub, color, big = 1) {
  const g = grp(scene, x, 0, z); g.rotation.y = ry; g.scale.setScalar(big);
  const pg = new T.CylinderGeometry(.08, .09, 2.5, 8); worldUV(pg, .5);
  for (const s of [-1, 1]) add(g, pg, MAT.dark, s * 1.12, 1.2, -.08);
  add(g, tbox(2.62, 1.36, .1, .7), MAT.dark, 0, 1.8, -.03);
  const face = new T.Mesh(new T.PlaneGeometry(2.5, 1.25), new T.MeshStandardMaterial({ map: signTex(title, sub, color), normalMap: W_RAW.normal, normalScale: new T.Vector2(.6, .6), roughness: .8 }));
  face.position.set(0, 1.8, .024); face.castShadow = true; g.add(face);
  const cap = add(g, tbox(2.9, .07, .32, .7), MAT.dark, 0, 2.53, -.02); cap.rotation.x = .08;
  g.traverse(m => { m.userData.station = id; }); clickables.push(g); signs[id] = g;
  circles.push({ x, z, r: 1.15 * big });
  return g;
}

/* ---------- buildings ---------- */
function building(p, { w, d, h, wall, roof, pts, ov = .35, th = .14, y = 0, tile = 1.3, rtile = 1.5, gable }) {
  add(p, tbox(w, h, d, tile), wall, 0, y + h / 2, 0);
  const sh = new T.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath();
  const eg = new T.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }); eg.translate(0, 0, -d / 2); const uv = eg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
  const gm = new T.Mesh(eg, gable || wall); gm.position.y = y + h; gm.castShadow = gm.receiveShadow = true; p.add(gm);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    const pre = i === 0 ? ov : .05, post = i === pts.length - 2 ? ov : .05;
    const cx = (ax + bx) / 2 + ux * (post - pre) / 2 + nx * th / 2, cy = (ay + by) / 2 + uy * (post - pre) / 2 + ny * th / 2;
    const m = add(p, tbox(L + pre + post, th, d + ov * 2, rtile, true), roof, cx, y + h + cy, 0); m.rotation.z = Math.atan2(dy, dx);
  }
}
function windowAt(p, x, y, z, ry = 0, w = .95, h = 1.15, shutter) {
  const g = grp(p, x, y, z); g.rotation.y = ry;
  add(g, BOX, MAT.trim, 0, 0, 0, w + .18, h + .18, .1); add(g, BOX, MAT.glass, 0, 0, .03, w, h, .05);
  add(g, BOX, MAT.trim, 0, 0, .065, .05, h, .03, 1, false); add(g, BOX, MAT.trim, 0, 0, .065, w, .05, .03, false);
  add(g, BOX, MAT.trim, 0, -h / 2 - .12, .06, w + .34, .07, .16);
  if (shutter) for (const s of [-1, 1]) add(g, tbox(.4, h + .1, .04, .5), MAT.door, s * (w / 2 + .32), 0, .02);
  return g;
}
const smoke = [];
{ // farmhouse
  const hx = -13, hz = 13, g = grp(scene, hx, 0, hz); g.rotation.y = Math.atan2(13, -11);
  add(g, tbox(6.3, .45, 7.8, 1.2), MAT.stone, 0, .22, 0);
  building(g, { w: 6, d: 7.5, h: 3.1, wall: MAT.house, roof: MAT.shingle, pts: [[-3, 0], [0, 2.4], [3, 0]], y: .42, tile: 1.6, rtile: 1.4 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, BOX, MAT.trim, sx * 3.01, 1.97, sz * 3.76, .14, 3.1, .14);
  for (const s of [-1, 1]) { const f = add(g, BOX, MAT.trim, s * 1.5, 4.72, 3.82, 3.55, .2, .07); f.rotation.z = -s * Math.atan2(2.4, 3); }
  add(g, BOX, MAT.trim, 0, 1.52, 3.79, 1.42, 2.4, .08); add(g, tbox(1.12, 2.15, .07, 1, true), MAT.door, 0, 1.47, 3.82);
  add(g, SPHlo, M(0xc9a646, { metalness: .9, roughness: .25 }), .4, 1.42, 3.88, .045, .045, .045);
  for (const s of [-1, 1]) { windowAt(g, s * 1.85, 2.1, 3.76, 0, .95, 1.2, true);
    const fb = grp(g, s * 1.85, 1.33, 3.98); add(fb, tbox(1.15, .26, .3, .6), MAT.wood, 0, 0, 0);
    for (let k = 0; k < 14; k++) add(fb, SPHlo, M(pick([0xd63a2e, 0xf2c12e, 0xee7fb0, 0xfaf6ee, 0x8f5fd0])), rnd(-.5, .5), .18 + rnd(0, .08), rnd(-.1, .1), .06, .05, .06);
    for (let k = 0; k < 8; k++) add(fb, SPHlo, M(0x3f7a2a), rnd(-.5, .5), .14, rnd(-.12, .12), .09, .06, .09); }
  windowAt(g, 0, 4.45, 3.76, 0, .7, .7);
  for (const s of [-1, 1]) for (const z of [-1.8, 1.6]) windowAt(g, s * 3.01, 2.1, z, s * PI / 2, .95, 1.2, true);
  add(g, tbox(.8, 3, .8, .8), MAT.stone, 1.4, 5.1, -1.8); add(g, tbox(.95, .16, .95, .8), MAT.stone, 1.4, 6.66, -1.8);
  add(g, tbox(3.8, .2, 1.9, 1.2), MAT.wood, 0, .42, 4.75); add(g, tbox(2.2, .2, .45, 1.2), MAT.wood, 0, .2, 5.85);
  for (const s of [-1, 1]) add(g, CYL, MAT.trim, s * 1.75, 1.75, 5.55, .07, 2.7, .07);
  const aw = add(g, tbox(4.1, .12, 2.1, 1.4, true), MAT.shingle, 0, 3.15, 4.8); aw.rotation.x = .2;
  circles.push({ x: hx, z: hz, r: 5.1, solid: 1 });
  const chim = new V3(1.4, 6.9, -1.8).applyEuler(g.rotation).add(g.position);
  for (let i = 0; i < 9; i++) { const s = new T.Sprite(new T.SpriteMaterial({ map: DOT, color: 0xd8d4cf, transparent: true, opacity: .5, depthWrite: false })); s.userData.o = i / 9; scene.add(s); smoke.push(s); }
  smoke.base = chim;
}
{ // red barn with metal roof, cupola and weathervane
  const g = grp(scene, 38, 0, -8); g.rotation.y = -PI / 2;
  add(g, tbox(8.2, .3, 9.2, 1.2), MAT.stone, 0, .15, 0);
  building(g, { w: 8, d: 9, h: 4.3, wall: MAT.barn, roof: MAT.metal, pts: [[-4, 0], [-3.3, 1.9], [0, 3], [3.3, 1.9], [4, 0]], ov: .45, y: .25, tile: 1.25, rtile: 1.2 });
  const fz = 4.52, tr = MAT.trim;
  add(g, BOX, M(0x1d1510), 0, 1.85, fz - .02, 3.3, 3.2, .05);
  for (const s of [-1, 1]) { const d = grp(g, s * .82, 1.85, fz + .02); add(d, tbox(1.6, 3.1, .08, 1.25), MAT.barn, 0, 0, 0);
    add(d, BOX, tr, 0, 1.5, .05, 1.6, .14, .04); add(d, BOX, tr, 0, -1.5, .05, 1.6, .14, .04); add(d, BOX, tr, s * .73, 0, .05, .14, 3.1, .04); add(d, BOX, tr, -s * .73, 0, .05, .14, 3.1, .04);
    for (const r of [-1, 1]) { const b = add(d, BOX, tr, 0, 0, .06, .12, 3.4, .03); b.rotation.z = r * .48; } }
  add(g, BOX, M(0x2a1d14), 0, 6.05, fz - .02, 1.5, 1.3, .05); add(g, tbox(1.7, 1.5, .06, 1.25), tr, 0, 6.05, fz - .04);
  add(g, BOX, MAT.straw, 0, 5.75, fz - .3, 1.4, .5, .5);
  for (const sx of [-1, 1]) add(g, BOX, tr, sx * 3.98, 2.4, fz, .22, 4.3, .1);
  const cu = grp(g, 0, 7.6, 0); add(cu, tbox(1.1, 1, 1.1, 1.25), MAT.barn, 0, .5, 0); for (const s of [-1, 1]) add(cu, BOX, M(0x2a1d14), 0, .55, s * .56, .7, .5, .02);
  add(cu, CONE, MAT.metal, 0, 1.35, 0, .95, .7, .95).rotation.y = PI / 4;
  add(cu, CYL, MAT.iron, 0, 2.1, 0, .02, .8, .02); const vane = grp(cu, 0, 2.45, 0);
  const rs = new T.Shape(); rs.moveTo(-.3, 0); rs.quadraticCurveTo(-.25, .25, 0, .22); rs.quadraticCurveTo(.15, .35, .22, .2); rs.lineTo(.3, .15); rs.lineTo(.2, .1); rs.quadraticCurveTo(.1, -.05, -.3, 0);
  add(vane, new T.ExtrudeGeometry(rs, { depth: .02, bevelEnabled: false }), MAT.iron).rotation.y = PI / 2; g.userData.vane = vane; window.__vane = vane;
  boxes.push({ x0: 33.3, x1: 42.7, z0: -12.3, z1: -3.7, solid: 1 });
  const bale = new T.CylinderGeometry(.78, .78, 1.15, 28, 1); const ends = sm(STRAW, { color: 0xdcbc72, roughness: 1 });
  [[35.4, -16.6, .1], [37.4, -16.9, .35], [36.45, -16.75, .2, 2.02], [30.8, -17.6, 1.2]].forEach(([x, z, r, y = .78]) => { const m = new T.Mesh(bale, [MAT.straw, ends, ends]); m.position.set(x, y, z); m.rotation.set(0, r, PI / 2); m.castShadow = m.receiveShadow = true; scene.add(m); circles.push({ x, z, r: .85 }); });
  [[31.5, 2.5], [33, 2.5], [32.2, 2.5, 1]].forEach(([x, z, top]) => { add(scene, tbox(1.3, .5, .55, .5, true), MAT.straw, x, top ? .76 : .26, z); for (const o of [-.3, .3]) add(scene, BOX, M(0x6a5030), x + o, top ? .76 : .26, z, .02, .51, .56, false); });
  circles.push({ x: 32.3, z: 2.5, r: 1.3 });
}
{ // chicken coop
  const g = grp(scene, -23, 0, -10); g.rotation.y = PI / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, tbox(.12, .72, .12, .5), MAT.dark, sx * 1.05, .36, sz * .85);
  building(g, { w: 2.4, d: 2, h: 1.35, wall: MAT.wood, roof: MAT.shingle, pts: [[-1.2, 0], [0, .9], [1.2, 0]], ov: .22, th: .08, y: .72, tile: .9, rtile: 1 });
  add(g, BOX, M(0x1a120c), 0, 1.07, 1.01, .5, .62, .04);
  const ramp = grp(g, 0, .38, 1.65); ramp.rotation.x = .5; add(ramp, tbox(.5, .04, 1.5, .5, true), MAT.wood, 0, 0, 0); for (let i = 0; i < 6; i++) add(ramp, BOX, MAT.dark, 0, .03, -.6 + i * .24, .48, .025, .035);
  add(g, tbox(.5, .55, 1.4, .6), MAT.wood, 1.45, 1.1, 0); const nl = add(g, tbox(.6, .05, 1.5, .6, true), MAT.shingle, 1.5, 1.42, 0); nl.rotation.z = -.35;
  add(g, CYL, MAT.galv, 0, .06, 3, .32, .12, .32);
  const feed = []; for (let i = 0; i < 120; i++) feed.push(mtx(rnd(-24.5, -15.5), .02, rnd(-11.5, -4.5), rnd(0, 3), .02, .01, .02));
  inst(SPHlo, M(0xd9b44a), feed); const strw = []; for (let i = 0; i < 300; i++) strw.push(mtx(-23 + rnd(-2.2, 2.2), .015, -10 + rnd(-2, 2), rnd(0, TAU), .006, .006, rnd(.08, .2)));
  inst(BOX, M(0xd8bc78), strw);
}
{ // windpump: lattice tower, multi-blade wheel, tail vane, water tank
  const g = grp(scene, -38, 0, 2); g.rotation.y = PI / 2 + .25; const H = 9.5, b = 1.3, tp = .32;
  const strut = (a, c, r = .035) => { const d = new V3().subVectors(c, a), m = add(g, CYL, MAT.galv, (a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, r, d.length(), r); m.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); };
  const corner = (sx, sz, y) => { const k = lerp(b, tp, y / H); return new V3(sx * k, y, sz * k); };
  const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  cs.forEach(([sx, sz]) => strut(corner(sx, sz, 0), corner(sx, sz, H), .05));
  for (let lv = 0; lv < 5; lv++) { const y0 = lv * H / 5, y1 = (lv + 1) * H / 5;
    for (let i = 0; i < 4; i++) { const [ax, az] = cs[i], [cx, cz] = cs[(i + 1) % 4]; strut(corner(ax, az, y1), corner(cx, cz, y1), .025); strut(corner(ax, az, y0), corner(cx, cz, y1), .018); } }
  add(g, tbox(1.1, .06, 1.1, .5), MAT.wood, 0, H - .8, 0);
  const head = grp(g, 0, H + .15, 0); add(head, BOX, MAT.iron, 0, 0, 0, .3, .3, .7); add(head, CYL, MAT.iron, 0, 0, .45, .08, .3, .08).rotation.x = PI / 2;
  const wheel = grp(head, 0, 0, .62); add(wheel, CYL, MAT.iron, 0, 0, 0, .14, .12, .14).rotation.x = PI / 2;
  add(wheel, new T.TorusGeometry(1.55, .018, 6, 48), MAT.iron); add(wheel, new T.TorusGeometry(.75, .015, 6, 32), MAT.iron);
  const bladeG = new T.BoxGeometry(.24, 1.1, .01, 1, 4, 1); sculpt(bladeG, v => { v.z += v.x * .35; });
  for (let k = 0; k < 18; k++) { const bl = grp(wheel); bl.rotation.z = k / 18 * TAU; const m = add(bl, bladeG, MAT.galv, 0, 1.12, 0); m.rotation.y = .35; }
  const tail = grp(head, 0, 0, -.2); add(tail, CYL, MAT.iron, 0, 0, -1.1, .025, 2.2, .025).rotation.x = PI / 2; add(tail, tbox(.02, 1.1, 1.3, .6), MAT.galv, 0, .2, -2.3);
  add(g, CYL, MAT.iron, 0, H / 2, 0, .02, H, .02);
  window.__blades = wheel;
  const tank = grp(scene, -34.5, 0, 4.4); const tg = new T.CylinderGeometry(1.25, 1.3, 1.6, 28, 1, true); worldUV(tg, .9); add(tank, tg, Object.assign(MAT.wood.clone(), { side: T.DoubleSide }), 0, .8, 0);
  for (const y of [.2, .8, 1.4]) add(tank, new T.TorusGeometry(1.28, .025, 6, 32), MAT.iron, 0, y, 0).rotation.x = PI / 2;
  const tw = add(tank, new T.CircleGeometry(1.24, 28), MAT.water, 0, 1.45, 0, 1, 1, 1, false); tw.rotation.x = -PI / 2;
  circles.push({ x: -38, z: 2, r: 1.8, solid: 1 }, { x: -34.5, z: 4.4, r: 1.4, solid: 1 });
}
{ // stone well on the plaza
  const g = grp(scene, -3.3, 0, 1.2); const wg = new T.CylinderGeometry(1, 1.06, .9, 24, 1, true); worldUV(wg, 1.1);
  add(g, wg, Object.assign(MAT.stone.clone(), { side: T.DoubleSide }), 0, .45, 0); add(g, new T.TorusGeometry(1.02, .1, 8, 28), MAT.stone, 0, .9, 0).rotation.x = PI / 2;
  add(g, new T.CircleGeometry(.96, 24), MAT.water, 0, .3, 0, 1, 1, 1, false).rotation.x = -PI / 2;
  for (const s of [-1, 1]) add(g, tbox(.13, 2, .13, .5), MAT.dark, s * .95, 1.35, 0);
  const r = grp(g); building(r, { w: 2.5, d: 1.5, h: .01, wall: MAT.dark, roof: MAT.shingle, pts: [[-1.3, 0], [0, .8], [1.3, 0]], ov: .12, th: .08, y: 2.33, tile: .8, rtile: .9 });
  add(g, CYL, MAT.dark, 0, 1.78, 0, .06, 1.9, .06).rotation.z = PI / 2; add(g, CYL, M(0xc8b48a), 0, 1.4, 0, .012, .75, .012, false);
  add(g, new T.CylinderGeometry(.14, .11, .22, 14), MAT.wood, 0, .98, 0);
  circles.push({ x: -3.3, z: 1.2, r: 1.3, solid: 1 });
}
{ // pond: reflective water, mud bed, stones, reeds, cattails, lilies
  const water = new T.Mesh(new T.CircleGeometry(1, 64), MAT.water); water.rotation.x = -PI / 2; water.scale.set(POND.rx, POND.rz, 1); water.position.set(POND.x, .07, POND.z); water.receiveShadow = true; scene.add(water); window.__water = water;
  const rockG = new T.DodecahedronGeometry(1, 1); sculpt(rockG, v => v.multiplyScalar(1 + (f3(v.x * 2, v.y * 2, v.z * 2) - .5) * .5)); worldUV(rockG, 1.5);
  const rk = []; for (let i = 0; i < 46; i++) { const a = i / 46 * TAU + rnd(-.05, .05), s = rnd(.18, .45); rk.push(mtx(POND.x + Math.cos(a) * (POND.rx + rnd(.2, .7)), s * .2, POND.z + Math.sin(a) * (POND.rz + rnd(.2, .7)), rnd(0, TAU), s, s * .6, s * rnd(.8, 1.2), rnd(-.3, .3))); }
  inst(rockG, MAT.stone, rk, true);
  const pad = new T.CircleGeometry(1, 20, .25, TAU - .5); pad.rotateX(-PI / 2); const padM = new T.MeshPhysicalMaterial({ color: 0x3f7a2a, roughness: .35, clearcoat: .6 });
  for (let i = 0; i < 14; i++) { const a = rnd(0, TAU), r = rnd(.35, .85); const m = add(scene, pad, padM, POND.x + Math.cos(a) * POND.rx * r, .085, POND.z + Math.sin(a) * POND.rz * r, rnd(.22, .4), 1, rnd(.22, .4), false); m.rotation.y = rnd(0, TAU);
    if (i % 3 === 0) { const f = grp(scene, m.position.x, .1, m.position.z); for (let k = 0; k < 7; k++) { const pt = add(f, SPHlo, M(0xf6d6e4, { roughness: .5 }), Math.cos(k) * .05, .03, Math.sin(k) * .05, .05, .02, .025, false); pt.rotation.y = k; } add(f, SPHlo, M(0xf2c12e), 0, .045, 0, .025, .02, .025, false); } }
  const reeds = [], cat = [];
  for (let i = 0; i < 160; i++) { const a = rnd(2.2, 3.9) + (i % 3 ? 0 : rnd(1.6, 2.4)), r = rnd(.85, 1.08); const x = POND.x + Math.cos(a) * POND.rx * r, z = POND.z + Math.sin(a) * POND.rz * r, h = rnd(.9, 1.8);
    reeds.push(mtx(x, 0, z, rnd(0, TAU), 1.4, h, 1.4, rnd(-.15, .15), rnd(-.15, .15))); if (i % 6 === 0) cat.push(mtx(x, h * .85, z, 0, .035, .16, .035)); }
  inst(BLADE, sway(new T.MeshStandardMaterial({ color: 0x5f7f34, vertexColors: true, roughness: .7 }), .8, 'reed'), reeds);
  inst(new T.CapsuleGeometry(1, 1, 4, 8), M(0x5a3820, { roughness: .9 }), cat, true);
  ells.push({ x: POND.x, z: POND.z, rx: POND.rx + .5, rz: POND.rz + .5 });
}

/* ---------- trees: tapered limbs + leaf cards with rounded (volumetric) normals ---------- */
await yieldUI('Planting trees…');
const barkMat = new T.MeshStandardMaterial({ map: BARK.map, normalMap: BARK.normal, color: 0x9a8b7a, roughness: .95 });
const limbGeos = [], leafM = [], leafC = [], leafD = [], pineM = [], pineC = [], pineD = [];
const lc = new T.Color();
function cluster(cx, cy, cz, R, n, sz, ox, oy, oz) {
  for (let i = 0; i < n; i++) { const a = rnd(0, TAU), b = Math.acos(rnd(-1, 1)), r = R * Math.cbrt(Math.random());
    const x = cx + Math.sin(b) * Math.cos(a) * r, y = cy + Math.cos(b) * r * .75, z = cz + Math.sin(b) * Math.sin(a) * r, s = sz * rnd(.8, 1.2);
    leafM.push(mtx(x, y, z, rnd(0, TAU), s, s, s, rnd(-PI, PI), rnd(-PI, PI)));
    leafD.push(x - ox, (y - oy) * 1.3 + .4, z - oz); lc.setHSL(rnd(.22, .28), rnd(.35, .55), rnd(.36, .5)); leafC.push(lc.clone()); } }
function oak(x, z, s = 1, far = false) {
  const y0 = hAt(x, z), H = rnd(4.2, 5.6) * s, top = new V3(x + rnd(-.4, .4), y0 + H, z + rnd(-.4, .4));
  limbGeos.push(taperTube(curve([[x, y0 - .2, z], [x + rnd(-.25, .25), y0 + H * .5, z + rnd(-.25, .25)], [top.x, top.y, top.z]]), .34 * s, .12 * s, far ? 5 : 10, far ? 6 : 10, .25));
  const crown = new V3(top.x, top.y + .6 * s, top.z), nb = far ? 4 : 7;
  for (let i = 0; i < nb; i++) { const a = i / nb * TAU + rnd(-.3, .3), t = rnd(.55, .9), L = rnd(1.8, 2.8) * s;
    const st = new V3(x, y0 + H * t, z).lerp(top, t * .3), en = new V3(st.x + Math.cos(a) * L, st.y + rnd(.8, 1.8) * s, st.z + Math.sin(a) * L);
    if (!far) limbGeos.push(taperTube(curve([[st.x, st.y, st.z], [lerp(st.x, en.x, .5), lerp(st.y, en.y, .4) + .3, lerp(st.z, en.z, .5)], [en.x, en.y, en.z]]), .12 * s, .035 * s, 6, 6));
    cluster(en.x, en.y + .3 * s, en.z, 1.3 * s, far ? 9 : 16, (far ? 2.2 : 1.6) * s, crown.x, crown.y, crown.z); }
  cluster(crown.x, crown.y + .6 * s, crown.z, 1.8 * s, far ? 12 : 26, (far ? 2.4 : 1.7) * s, crown.x, crown.y - .5, crown.z);
  if (Math.hypot(x, z - CZ) < PLAY + 2) circles.push({ x, z, r: .5 * s, solid: 1 });
}
function pine(x, z, s = 1, far = false) {
  const y0 = hAt(x, z), H = rnd(7, 10) * s;
  limbGeos.push(taperTube(curve([[x, y0 - .2, z], [x, y0 + H * .5, z], [x, y0 + H, z]]), .28 * s, .05 * s, far ? 4 : 8, far ? 6 : 8, .2));
  const lv = far ? 8 : 11;
  for (let l = 0; l < lv; l++) { const t = l / lv, yy = y0 + H * (.2 + t * .8), L = ((1 - t) * 2.6 * s + .5) * (far ? 1.3 : 1), n = far ? 7 : 8;
    for (let i = 0; i < n; i++) { const a = i / n * TAU + l * .6 + rnd(-.2, .2); pineM.push(mtx(x, yy, z, -a, L, 1, L * .55, 0, -.35));
      pineD.push(Math.cos(a), .5, Math.sin(a)); lc.setHSL(rnd(.3, .36), rnd(.25, .4), rnd(.22, .32)); pineC.push(lc.clone()); } }
  if (Math.hypot(x, z - CZ) < PLAY + 2) circles.push({ x, z, r: .4 * s, solid: 1 });
}
[[-21, 3], [-26, 17], [-7, 23], [8, 22], [30, 22], [29, 5], [-17, -46], [17, -47], [-31, -25], [31, -24], [-31, -45], [31, -44], [-44, -6], [43, -31], [24, -49], [-25, -55], [41, 10], [-42, -32]]
  .forEach(([x, z], i) => (i % 4 === 3 ? pine : oak)(x, z, rnd(.95, 1.25)));
for (let i = 0; i < 170; i++) { const a = rnd(0, TAU), r = rnd(57, 150), x = Math.sin(a) * r, z = CZ + Math.cos(a) * r; (Math.random() < .45 ? pine : oak)(x, z, rnd(1, 1.5), true); }
{
  const bark = new T.Mesh(mergeGeometries(limbGeos), barkMat); bark.castShadow = bark.receiveShadow = true; scene.add(bark);
  const leafMat = (map, key) => { const m = new T.MeshStandardMaterial({ map, alphaTest: .42, alphaToCoverage: !isTouch, side: T.DoubleSide, roughness: .72 });
    m.onBeforeCompile = sh => { sh.uniforms.uT = windU;
      sh.vertexShader = 'uniform float uT;attribute vec3 aDir;\n' + sh.vertexShader
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal=normalize(normalMatrix*normalize(aDir));')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 ip=vec3(instanceMatrix[3][0],instanceMatrix[3][1],instanceMatrix[3][2]);float sw=clamp(ip.y*.03,0.,.4);
          vec3 wo=vec3(sin(uT*1.1+ip.x*.3)*sw*.6+sin(uT*3.1+ip.z)*.04,sin(uT*2.3+ip.x)*.03,cos(uT*.9+ip.z*.3)*sw*.3);
          mat3 R=mat3(instanceMatrix);transformed+=transpose(R)*wo/max(dot(R[0],R[0]),.0001);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.05;'); };
    m.customProgramCacheKey = () => 'leaf' + key; return m; };
  const card = new T.PlaneGeometry(1, 1), pcard = new T.PlaneGeometry(1, 1).translate(.5, 0, 0).rotateX(-PI / 2);
  const lm = inst(card, leafMat(LEAF, 'a'), leafM, true, leafC); lm.geometry = card.clone(); lm.geometry.setAttribute('aDir', new T.InstancedBufferAttribute(new Float32Array(leafD), 3));
  const pm = inst(pcard, leafMat(NEED, 'p'), pineM, true, pineC); pm.geometry = pcard.clone(); pm.geometry.setAttribute('aDir', new T.InstancedBufferAttribute(new Float32Array(pineD), 3));
  lm.computeBoundingSphere(); pm.computeBoundingSphere();
}
const trees = [];
/* flowers in drifts */
{ const fl = [], fc = [], st = [];
  for (let i = 0; i < 6000 && fl.length < 1400; i++) { const x = rnd(-48, 48), z = CZ + rnd(-48, 48); if (Math.hypot(x, z - CZ) > 50 || noise(x * .12, z * .12) < .6) continue;
    const [dr] = splatAt(x, z); if (dr > .15 || solidAt(x, z)) continue; const fy = rnd(.25, .45);
    fl.push(mtx(x, fy, z, rnd(0, TAU), .045, .022, .045)); st.push(mtx(x, 0, z, 0, .008, fy, .008)); fc.push(new T.Color(pick([0xffffff, 0xfafafa, 0xffe14a, 0xf4d03a, 0xd9a0e0, 0xffffff]))); }
  inst(new T.IcosahedronGeometry(1, 1), M(0xffffff, { roughness: .6 }), fl, false, fc);
  inst(new T.CylinderGeometry(1, 1, 1, 4).translate(0, .5, 0), M(0x4a7a2a), st); }

/* ---------- sugarcane field + OyOS irrigation ---------- */
await yieldUI('Raising the sugarcane…');
const sprinklers = [];
let hubLed;
{
  const sg = new T.CylinderGeometry(.04, .05, 1, 7, 12); sg.translate(0, .5, 0);
  const sp = sg.attributes.position, sc = [], c = new T.Color();
  for (let i = 0; i < sp.count; i++) { const y = sp.getY(i); c.setRGB(.16, .24, .06).lerp(new T.Color(.3, .32, .1), y * .5).lerp(new T.Color(.2, .1, .12), (1 - y) * .4); if ((y * 9) % 1 < .1) c.multiplyScalar(.62); sc.push(c.r, c.g, c.b); }
  sg.setAttribute('color', new T.Float32BufferAttribute(sc, 3));
  const lg = new T.PlaneGeometry(.09, 1.8, 2, 8); lg.translate(0, .9, 0); const lp = lg.attributes.position, lcl = [];
  for (let i = 0; i < lp.count; i++) { const y = lp.getY(i), t = y / 1.8, x = lp.getX(i); lp.setZ(i, t * t * 1.1); lp.setY(i, y * (1 - .35 * t)); lp.setX(i, x * (1 - t * .85)); const k = Math.abs(x) < .01 ? 1.15 : 1; lcl.push(.24 * k * (.7 + t * .4), .36 * k * (.7 + t * .4), .09 * k); }
  lg.setAttribute('color', new T.Float32BufferAttribute(lcl, 3)); lg.computeVertexNormals(); const ln = lg.attributes.normal; for (let i = 0; i < ln.count; i++) ln.setXYZ(i, 0, 1, 0);
  const stalks = [], leaves = [], lcol = [];
  for (let z = CANE.z0 + .5; z < CANE.z1; z += 1.1) for (let x = CANE.x0 + .3; x < CANE.x1; x += .36) {
    const X = x + rnd(-.1, .1), Z = z + rnd(-.12, .12), h = rnd(2.6, 3.5); stalks.push(mtx(X, 0, Z, rnd(0, TAU), 1, h, 1, rnd(-.06, .06), rnd(-.06, .06)));
    for (let k = 0; k < 9; k++) { const y = h * rnd(.4, .98); leaves.push(mtx(X, y, Z, rnd(0, TAU), 1, rnd(.75, 1.1), 1, -.3)); lc.setHSL(rnd(.2, .26), rnd(.4, .55), rnd(.34, .46)); lcol.push(lc.clone()); }
    if (Math.random() < .7) { leaves.push(mtx(X, rnd(.3, .9), Z, rnd(0, TAU), 1, .7, 1, -1)); lcol.push(new T.Color(.8, .62, .38)); } }
  inst(sg, new T.MeshStandardMaterial({ vertexColors: true, roughness: .55 }), stalks, true);
  inst(doubleFace(lg), sway(new T.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), .5, 'cane'), leaves, true, lcol);
  boxes.push({ x0: CANE.x0 - .3, x1: CANE.x1 + .3, z0: CANE.z0 - .3, z1: CANE.z1 + .3 });
  add(scene, CYL, M(0x1d1d1d, { roughness: .4 }), 0, .06, CANE.z1 + .3, .05, 22.6, .05).rotation.z = PI / 2;
  for (const [x, z] of [[-5.5, -47.5], [5.5, -47.5], [-5.5, -52.5], [5.5, -52.5]]) {
    add(scene, CYL, MAT.galv, x, 1.9, z, .035, 3.8, .035);
    const head = grp(scene, x, 3.85, z); add(head, BOX, M(0x2a5fa8, { roughness: .4, metalness: .2 }), 0, 0, 0, .1, .1, .28); add(head, CYL, MAT.galv, 0, .02, .16, .015, .1, .015).rotation.x = 1.1; sprinklers.push({ x, z, head });
  }
  const hub = grp(scene, 3.4, 0, -42.6); hub.rotation.y = -.25;
  add(hub, CYL, MAT.galv, 0, .75, 0, .04, 1.5, .04);
  add(hub, new T.BoxGeometry(.6, .55, .25, 2, 2, 2), new T.MeshPhysicalMaterial({ color: 0xeceae4, roughness: .35, clearcoat: .6 }), 0, 1.35, .08);
  add(hub, BOX, M(0x2f6b3a), 0, 1.47, .21, .5, .08, .01, false);
  hubLed = add(hub, SPHlo, new T.MeshStandardMaterial({ color: 0x46e05a, emissive: 0x2bff4a, emissiveIntensity: 6 }), .2, 1.53, .22, .028, .028, .028, false);
  const pv = add(hub, BOX, new T.MeshPhysicalMaterial({ color: 0x14244a, roughness: .12, metalness: .3, clearcoat: 1 }), 0, 2.02, -.05, .95, .03, .62); pv.rotation.x = -.6;
  add(hub, BOX, MAT.galv, 0, 2.0, -.05, .99, .02, .66, false).rotation.x = -.6;
  circles.push({ x: 3.4, z: -42.6, r: .5 });
}
const scare = grp(scene, 6.9, 0, -42.5); scare.rotation.y = -.35;
{ const burlap = new T.MeshPhysicalMaterial({ color: 0xc9ad7e, roughness: 1, sheen: .5, sheenColor: new T.Color(0x665533), normalMap: TX.furNormal(8), normalScale: new T.Vector2(1, 1) });
  const shirt = new T.MeshPhysicalMaterial({ color: 0x9a3328, roughness: 1, sheen: .6, sheenColor: new T.Color(0x552222) });
  add(scare, CYL, MAT.dark, 0, 1.2, 0, .05, 2.4, .05); add(scare, CYL, MAT.dark, 0, 1.68, 0, .04, 1.5, .04).rotation.z = PI / 2;
  const body = new T.CylinderGeometry(.2, .26, .62, 16, 4); sculpt(body, v => { v.x *= 1 + (f3(v.x * 8, v.y * 8, v.z * 8) - .5) * .25; }); add(scare, body, shirt, 0, 1.45, 0);
  for (const s of [-1, 1]) add(scare, CYL, shirt, s * .45, 1.68, 0, .09, .55, .09).rotation.z = PI / 2;
  const hd = new T.SphereGeometry(.2, 24, 16); sculpt(hd, v => { v.y *= 1.1; v.multiplyScalar(1 + (f3(v.x * 12, v.y * 12, v.z * 12) - .5) * .12); }); add(scare, hd, burlap, 0, 2.08, 0);
  for (const s of [-1, 1]) add(scare, SPHlo, M(0x1a1410), s * .07, 2.12, .19, .025, .025, .01, false);
  add(scare, new T.TorusGeometry(.06, .008, 4, 10, PI), M(0x1a1410), 0, 2.02, .19, 1, 1, 1, false).rotation.z = PI;
  const brim = new T.CylinderGeometry(.38, .38, .02, 32); sculpt(brim, v => { v.y += v.x * v.x * .3; }); add(scare, brim, MAT.straw, 0, 2.27, 0); add(scare, new T.CylinderGeometry(.17, .2, .18, 20), MAT.straw, 0, 2.37, 0);
  const tufts = []; for (let i = 0; i < 40; i++) { const a = rnd(0, TAU), side = pick([-1, 1]); tufts.push(mtx(i < 20 ? side * rnd(.66, .76) : Math.cos(a) * .22, i < 20 ? 1.68 + rnd(-.05, .05) : 1.13, i < 20 ? rnd(-.05, .05) : Math.sin(a) * .22, rnd(0, TAU), .012, .16, .012, rnd(-.6, .6), i < 20 ? side * 1.3 : rnd(-.3, .3))); }
  const tf = new T.InstancedMesh(new T.CylinderGeometry(1, .3, 1, 4), M(0xe0c070), tufts.length); tufts.forEach((m, i) => tf.setMatrixAt(i, m)); scare.add(tf);
  circles.push({ x: 6.9, z: -42.5, r: .5 }); }

/* ---------- pen props ---------- */
function trough(x, z, ry, water = true) { const g = grp(scene, x, 0, z); g.rotation.y = ry;
  const tg = new T.CylinderGeometry(.38, .38, 1.8, 24, 1, true, PI / 2, PI); tg.rotateZ(PI / 2); add(g, tg, Object.assign(MAT.galv.clone(), { side: T.DoubleSide }), 0, .5, 0);
  for (const s of [-1, 1]) { add(g, new T.CircleGeometry(.38, 24, PI, PI), MAT.galv, s * .9, .5, 0).rotation.y = s * PI / 2; add(g, BOX, MAT.iron, s * .7, .25, 0, .05, .5, .7); }
  if (water) add(g, BOX, MAT.water, 0, .42, 0, 1.78, .01, .64, false);
  else for (let i = 0; i < 26; i++) add(g, BOX, MAT.straw, rnd(-.7, .7), .3 + rnd(0, .08), rnd(-.2, .2), .03, .02, rnd(.2, .4), false).rotation.y = rnd(0, TAU); }
trough(16.6, -3.4, 0); trough(27.5, -12.6, 0, false); trough(-16.3, -28.6, 0, false); trough(14.6, -29.4, PI / 2, false);
{ // sheep shelter + pig ark
  const g = grp(scene, -24, 0, -32); g.rotation.y = PI / 2;
  for (const sx of [-1, 1]) for (const z of [-.85, .85]) add(g, tbox(.14, z > 0 ? 1.8 : 2.8, .14, .5), MAT.dark, sx * 1.9, z > 0 ? .9 : 1.4, z);
  const r = add(g, tbox(4.3, .06, 2.2, 1.2, true), MAT.metal, 0, 2.2, 0); r.rotation.x = .3;
  add(g, tbox(3.9, 2, .1, 1.25), MAT.wood, 0, 1.1, -.88);
  const h = grp(scene, 21.5, 0, -29.6); h.rotation.y = -PI / 2;
  for (const s of [-1, 1]) { const p = add(h, tbox(1.3, .05, 1.9, 1.2, true), MAT.metal, s * .45, .72, 0); p.rotation.z = s * -1.05; }
  const sh = new T.Shape(); sh.moveTo(-1, 0); sh.lineTo(1, 0); sh.lineTo(0, 1.4); sh.closePath(); sh.holes.push(new T.Path().moveTo(-.35, 0).lineTo(.35, 0).lineTo(.35, .7).lineTo(-.35, .7).lineTo(-.35, 0));
  const fg = new T.ExtrudeGeometry(sh, { depth: .06, bevelEnabled: false }); add(h, fg, MAT.wood, 0, 0, .9); add(h, BOX, M(0x120c08), 0, .6, .4, 1.6, 1, .9, false);
}

/* ---------- animals ---------- */
await yieldUI('Waking the animals…');
const critters = [], byStation = {};
const ANIM = {};
class Critter {
  constructor(type, parts, bounds, st, o) {
    Object.assign(this, { type, p: parts, b: bounds, st, o, root: parts.root, state: 'idle', timer: rnd(.2, 3), phase: rnd(0, TAU), seed: rnd(0, 99), y: 0, vy: 0, react: 0, look: 0, lookT: 0, flap: 0, walk: 0 });
    this.pos = new V3(rnd(bounds.x0, bounds.x1), 0, rnd(bounds.z0, bounds.z1)); this.yaw = rnd(0, TAU); this.tgt = new V3();
    scene.add(this.root); this.root.traverse(m => { m.userData.critter = this; }); clickables.push(this.root);
    critters.push(this); (byStation[st] = byStation[st] || []).push(this);
  }
  pick() { const r = Math.random(), o = this.o;
    if (r < o.pWalk) { this.state = 'walk'; const R = o.range || 99; this.tgt.set(clamp(this.pos.x + rnd(-R, R), this.b.x0, this.b.x1), 0, clamp(this.pos.z + rnd(-R, R), this.b.z0, this.b.z1)); this.timer = 9; }
    else if (r < o.pWalk + o.pEat) { this.state = 'eat'; this.timer = rnd(o.eat[0], o.eat[1]); }
    else { this.state = 'idle'; this.timer = rnd(1, 3.5); } }
  update(dt, t) {
    this.timer -= dt; if (this.timer <= 0) this.pick();
    let v = 0;
    if (this.state === 'walk') { const dx = this.tgt.x - this.pos.x, dz = this.tgt.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d < .3) { this.state = 'idle'; this.timer = rnd(.4, 2); }
      else { const want = Math.atan2(dx, dz); this.yaw = angLerp(this.yaw, want, Math.min(1, dt * this.o.turn)); v = this.o.speed * Math.max(0, Math.cos(want - this.yaw)) * Math.min(1, d * 2); } }
    this.walk = lerp(this.walk, v > 0 ? 1 : 0, Math.min(1, dt * 6));
    this.pos.x = clamp(this.pos.x + Math.sin(this.yaw) * v * dt, this.b.x0, this.b.x1);
    this.pos.z = clamp(this.pos.z + Math.cos(this.yaw) * v * dt, this.b.z0, this.b.z1);
    this.phase += dt * this.o.step * (v / this.o.speed);
    if (this.y > 0 || this.vy > 0) { this.vy -= 20 * dt; this.y += this.vy * dt; if (this.y <= 0) { this.y = 0; this.vy = 0; } }
    this.react = Math.max(0, this.react - dt);
    this.root.position.set(this.pos.x, this.y, this.pos.z); this.root.rotation.y = this.yaw;
    ANIM[this.type](this, dt, t);
  }
  poke() { this.vy = this.o.hop || 3.5; this.y = .001; this.react = 1.6; this.state = 'idle'; this.timer = 2.2; this.flap = 1.2; snd(this.o.sound, 1); say(this, true); }
}
ANIM.chicken = (c, dt, t) => { const p = c.p, w = c.walk, s = Math.sin(c.phase);
  p.legL.rotation.x = s * .75 * w; p.legR.rotation.x = -s * .75 * w;
  p.body.position.y = p.by + Math.abs(Math.cos(c.phase)) * .025 * w; p.body.rotation.z = s * .07 * w;
  let nx = c.state === 'eat' ? .4 + Math.pow(Math.max(0, Math.sin(t * 7.5 + c.seed)), 8) * 1.05 : -.05 + Math.sin(c.phase * 2) * .14 * w;
  if (c.react > 0) nx = -.5;
  p.neck.rotation.x = lerp(p.neck.rotation.x, nx, ease(dt, 20));
  if ((c.lookT -= dt) <= 0) { c.look = c.state === 'eat' ? rnd(-.3, .3) : rnd(-1, 1); c.lookT = rnd(.25, 1.2); }
  p.neck.rotation.y = lerp(p.neck.rotation.y, c.look * (1 - w * .6), ease(dt, 24)); p.head.rotation.z = lerp(p.head.rotation.z, c.look * .3, ease(dt, 12));
  if (Math.random() < dt * .03) c.flap = .7; c.flap = Math.max(0, c.flap - dt);
  const fa = c.flap > 0 ? Math.abs(Math.sin(t * 36)) * 1.1 * Math.min(1, c.flap * 3) : 0;
  p.wingL.rotation.z = fa; p.wingR.rotation.z = -fa; p.tail.rotation.x = Math.sin(t * 3 + c.seed) * .06; };
const LOFF = [0, PI, PI, 0];
function legsWalk(c, amp) { c.p.legs.forEach((h, i) => { const ph = c.phase + LOFF[i], s = Math.sin(ph) * amp * c.walk, lift = Math.max(0, -Math.cos(ph)) * c.walk, u = h.userData;
  h.rotation.x = u.base + s; if (u.knee) u.knee.rotation.x = u.kbase + (u.hind ? -1 : 1) * lift * amp * 1.7; }); }
function ears(c, t, base) { const f = Math.sin(t * .8 + c.seed * 3) > .985 ? Math.sin(t * 40) * .5 : 0; c.p.earL.rotation.z = base + f; c.p.earR.rotation.z = -base - f; }
ANIM.cow = (c, dt, t) => { const p = c.p, eat = c.state === 'eat' && c.react <= 0;
  legsWalk(c, .38); p.body.position.y = p.by + Math.abs(Math.cos(c.phase)) * .03 * c.walk;
  p.neck.rotation.x = lerp(p.neck.rotation.x, c.react > 0 ? -.5 : eat ? 1.2 : .05 + Math.sin(t * .4 + c.seed) * .07, ease(dt, c.react > 0 ? 6 : 1.8));
  p.neck.rotation.y = lerp(p.neck.rotation.y, eat ? Math.sin(t * .5 + c.seed) * .2 : Math.sin(t * .33 + c.seed) * .5 * (1 - c.walk), ease(dt, 2));
  p.head.rotation.x = lerp(p.head.rotation.x, eat ? .45 : c.react > 0 ? -.3 : 0, ease(dt, 2)); p.head.rotation.z = eat ? Math.sin(t * 5.5) * .05 : 0;
  p.body.rotation.x = lerp(p.body.rotation.x, eat ? .06 : 0, ease(dt, 2));
  p.tail.rotation.z = Math.sin(t * 1.9 + c.seed) * .38 + Math.sin(t * 5.3) * .08; p.tail.rotation.x = .12 + Math.sin(t * 1.1 + c.seed) * .08;
  ears(c, t, .25); p.torso.scale.x = p.tsx * (1 + Math.sin(t * 1.3 + c.seed) * .012); };
ANIM.sheep = (c, dt, t) => { const p = c.p, eat = c.state === 'eat' && c.react <= 0;
  legsWalk(c, .5); p.body.position.y = p.by + Math.abs(Math.cos(c.phase)) * .03 * c.walk;
  p.neck.rotation.x = lerp(p.neck.rotation.x, c.react > 0 ? -.4 : eat ? 1.05 : Math.sin(t * .5 + c.seed) * .1, ease(dt, 3));
  p.neck.rotation.y = lerp(p.neck.rotation.y, eat ? Math.sin(t * 3 + c.seed) * .15 : Math.sin(t * .4 + c.seed) * .4, ease(dt, 3));
  p.head.rotation.x = eat ? Math.sin(t * 6) * .04 : 0; ears(c, t, .35);
  if (c.o.lamb && c.state === 'idle' && c.y === 0 && Math.random() < dt * .4) c.vy = 3.6, c.y = .001; };
ANIM.pig = (c, dt, t) => { const p = c.p, eat = c.state === 'eat' && c.react <= 0;
  legsWalk(c, .6); p.body.position.y = p.by + Math.abs(Math.cos(c.phase)) * .025 * c.walk; p.body.rotation.z = Math.sin(c.phase) * .05 * c.walk;
  p.neck.rotation.x = lerp(p.neck.rotation.x, c.react > 0 ? -.35 : eat ? .55 : .05, ease(dt, 4));
  p.neck.rotation.y = eat ? Math.sin(t * 7 + c.seed) * .22 : lerp(p.neck.rotation.y, Math.sin(t * .6 + c.seed) * .4, ease(dt, 3));
  p.tail.rotation.z = Math.sin(t * 9 + c.seed) * .5; const fl = Math.sin(c.phase * 2) * .15 * c.walk; p.earL.rotation.x = .6 + fl; p.earR.rotation.x = .6 + fl; };

const CK = { speed: .9, step: 15, turn: 9, pWalk: .4, pEat: .45, eat: [2, 6], range: 3, hop: 3.2, sound: 'cluck' };
['white', 'white', 'brown', 'gold', 'brown'].forEach(k => new Critter('chicken', makeChicken(k), penChk, 'chickens', CK));
new Critter('chicken', makeChicken('rooster'), penChk, 'chickens', { ...CK, sound: 'crow', speed: .8 });
for (let i = 0; i < 4; i++) new Critter('chicken', makeChicken('chick'), penChk, 'chickens', { ...CK, speed: .7, step: 24, sound: 'peep', hop: 2.5 });
const CW = { speed: .75, step: 4.6, turn: 1.4, pWalk: .3, pEat: .55, eat: [5, 12], range: 5, hop: 2.2, sound: 'moo' };
['holstein', 'holstein', 'jersey', 'holstein'].forEach(k => new Critter('cow', makeCow(k), penCow, 'cows', CW));
new Critter('cow', makeCow('calf'), penCow, 'cows', { ...CW, speed: .9, step: 6.5, sound: 'mooCalf', hop: 3 });
const SH = { speed: .85, step: 7, turn: 2.6, pWalk: .3, pEat: .5, eat: [3, 8], range: 3.5, hop: 3, sound: 'baa' };
for (let i = 0; i < 4; i++) new Critter('sheep', makeSheep(false), penShp, 'sheep', SH);
for (let i = 0; i < 2; i++) new Critter('sheep', makeSheep(true), penShp, 'sheep', { ...SH, lamb: 1, speed: 1.1, step: 10, sound: 'baaLamb', turn: 4 });
const PG = { speed: .9, step: 10, turn: 3, pWalk: .35, pEat: .5, eat: [3, 7], range: 3, hop: 2.6, sound: 'oink' };
for (let i = 0; i < 2; i++) new Critter('pig', makePig(false), penPig, 'pigs', PG);
for (let i = 0; i < 3; i++) new Critter('pig', makePig(true), penPig, 'pigs', { ...PG, speed: 1.2, step: 16, sound: 'squeal', hop: 3.2 });
const SEP = { chicken: .42, cow: 2.1, sheep: 1.05, pig: .95 };
const ducks = ['mallard', 'hen', 'mallard', 'white', 'hen'].map((k, i) => { const p = makeDuck(k); scene.add(p.root);
  const d = { p, root: p.root, a: rnd(0, TAU), sp: rnd(.12, .22) * (i % 2 ? 1 : -1), rx: rnd(2, 5), rz: rnd(1.3, 3.2), seed: rnd(0, 9), dip: 0, st: 'ducks', o: { sound: 'quack' } };
  p.root.traverse(m => { m.userData.critter = d; }); clickables.push(p.root);
  d.poke = () => { d.dip = 1.2; snd('quack', 1); say(d, true); }; return d; });
const scareAnchor = { root: scare, p: { bh: 2.7 }, st: 'cane', o: {} };


/* ---------- farmer (player) ---------- */
const farmer = makeFarmer(); scene.add(farmer.root); farmer.root.traverse(m => { if (m.isMesh && m.material.map !== undefined) m.castShadow = true; });
const P = { pos: new V3(.6, 0, 8.6), vel: new V3(), face: PI, y: 0, vy: 0, phase: 0, run: 0 };

/* ---------- ambient life: clouds, birds, butterflies, dust in the light, sprinklers ---------- */
const clouds = [];
for (let i = 0; i < 16; i++) { const s = new T.Sprite(new T.SpriteMaterial({ map: CLOUD, transparent: true, depthWrite: false, fog: false, opacity: rnd(.55, .9) }));
  const a = rnd(0, TAU), r = rnd(500, 1100); s.position.set(Math.sin(a) * r, rnd(140, 260), CZ + Math.cos(a) * r); const w = rnd(260, 520); s.scale.set(w, w * .42, 1);
  s.userData.v = rnd(2, 5); scene.add(s); clouds.push(s); }
const birds = [];
{ const wg = new T.PlaneGeometry(.5, .16).translate(.25, 0, 0).rotateX(-PI / 2), bm = new T.MeshBasicMaterial({ color: 0x2a2a30, side: T.DoubleSide, fog: true });
  for (let i = 0; i < 9; i++) { const g = grp(scene), L = new T.Mesh(wg, bm), R = new T.Mesh(wg, bm); R.scale.x = -1; g.add(L, R, new T.Mesh(new T.CapsuleGeometry(.05, .25, 2, 6).rotateX(PI / 2), bm));
    birds.push({ g, L, R, r: rnd(28, 60), h: rnd(26, 42), sp: rnd(.08, .14) * (i % 2 ? 1 : -1), ph: rnd(0, TAU), seed: rnd(0, 9) }); } }
const flies = [];
{ const wg = new T.PlaneGeometry(.12, .1); wg.translate(.06, 0, 0); wg.rotateX(-PI / 2);
  for (let i = 0; i < 14; i++) { const g = grp(scene), m = new T.MeshStandardMaterial({ color: pick([0xf08a24, 0xfff1c0, 0xffffff, 0x5a8ee8, 0xf2d24a]), side: T.DoubleSide, roughness: .6 });
    add(g, CYL, M(0x1a1a1a), 0, 0, 0, .008, .09, .008, false).rotation.x = PI / 2;
    const L = new T.Mesh(wg, m), R = new T.Mesh(wg, m); R.scale.x = -1; g.add(L, R);
    const c = pick([[0, 2], [6, 10], [-8, 6], [-4, -20], [6, -20], [16, 8], [-10, -40], [10, -38], [-26, 12]]);
    flies.push({ g, L, R, cx: c[0] + rnd(-3, 3), cz: c[1] + rnd(-3, 3), s: rnd(.6, 1.2), seed: rnd(0, 99), prev: new V3() }); } }
const motes = (() => { const N = isTouch ? 120 : 260, pos = new Float32Array(N * 3), off = []; for (let i = 0; i < N; i++) off.push([rnd(-14, 14), rnd(.3, 5), rnd(-14, 14), rnd(0, 9)]);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
  const p = new T.Points(g, new T.PointsMaterial({ map: DOT, color: 0xfff4d8, size: .035, transparent: true, opacity: .7, depthWrite: false })); p.frustumCulled = false; scene.add(p); return { g, pos, off }; })();
const spray = (() => { const N = sprinklers.length * 170, pos = new Float32Array(N * 3), meta = [];
  for (let i = 0; i < N; i++) meta.push({ s: Math.floor(i / 170), off: rnd(0, 1.4), sp: rnd(.8, 1.15), jit: rnd(-.25, .25), up: rnd(.85, 1.1) });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
  const pts = new T.Points(g, new T.PointsMaterial({ map: DOT, color: 0xe6f6ff, size: .14, transparent: true, opacity: .75, depthWrite: false })); pts.frustumCulled = false; scene.add(pts);
  return { g, pos, meta }; })();
const eggs = {};
const EGGGEO = new T.SphereGeometry(1, 32, 24);
const goldM = new T.MeshPhysicalMaterial({ color: 0xffc845, metalness: 1, roughness: .18, clearcoat: .5, emissive: 0x3a2200, emissiveIntensity: .4 });
let mailFlag;
{ // mailbox
  const g = grp(scene, -6.4, 0, 8.6); g.rotation.y = 2.1;
  add(g, tbox(.12, 1.25, .12, .5), MAT.dark, 0, .62, 0);
  add(g, tbox(.4, .3, .64, .5), MAT.red, 0, 1.33, 0); add(g, new T.CylinderGeometry(.2, .2, .64, 24, 1, false, 0, PI).rotateZ(PI / 2).rotateY(PI / 2), MAT.red, 0, 1.48, 0);
  add(g, BOX, M(0x6e1a14, { roughness: .5 }), 0, 1.36, .325, .36, .38, .02);
  mailFlag = grp(g, .22, 1.3, -.15); add(mailFlag, BOX, MAT.red, 0, .18, 0, .02, .36, .035); add(mailFlag, BOX, MAT.red, 0, .32, .1, .02, .14, .2);
  mailFlag.rotation.x = 1.5;
  g.traverse(m => { m.userData.station = 'mail'; }); clickables.push(g); signs.mail = g; circles.push({ x: -6.4, z: 8.6, r: .45 });
}
await yieldUI('Growing the grass…');
plantGrass();

/* ---------- sound (synthesised voices, off until asked) ---------- */
const AU = { ctx: null, on: false, out: null, bus: null, wind: null };
function audioInit() {
  if (AU.ctx) return AU.ctx; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  const c = AU.ctx = new AC(); buildBus(c); loadSamples(c); return c;
}
function buildBus(c) {
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(c.destination);
  AU.out = c.createGain(); AU.out.gain.value = .8; AU.out.connect(comp);
  const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  AU.noise = buf;
  // a short outdoor reverb so the voices sit in the farm instead of in your ear
  const L = Math.floor(c.sampleRate * .7), ir = c.createBuffer(2, L, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const a = ir.getChannelData(ch); for (let i = 0; i < L; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 4.5) * (i < c.sampleRate * .012 ? 0 : 1); }
  const conv = c.createConvolver(); conv.buffer = ir; const wet = c.createGain(); wet.gain.value = .12; conv.connect(wet); wet.connect(AU.out);
  AU.bus = c.createGain(); AU.bus.connect(AU.out); AU.bus.connect(conv);
  if (c.createBufferSource && !c.startRendering) { const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; const g = c.createGain(); g.gain.value = .035;
    src.connect(f); f.connect(g); g.connect(AU.out); src.start(); AU.wind = g; }
}
// ramp an AudioParam through [[u (0..1 of dur), value], ...]
function ramp(p, pts, t0, dur, k = 1) { p.cancelScheduledValues(t0); p.setValueAtTime(pts[0][1] * k, t0); for (let i = 1; i < pts.length; i++) p.linearRampToValueAtTime(pts[i][1] * k, t0 + pts[i][0] * dur); }
// source (buzz + breath) -> parallel formant filters (the mouth) -> envelope -> bus
function voice(o) {
  const c = AU.ctx, t0 = c.currentTime + (o.when || 0) + .01, D = o.dur, k = o.pitch || 1, end = t0 + D + .15;
  const src = c.createGain(), osc = c.createOscillator(); osc.type = o.wave || 'sawtooth'; ramp(osc.frequency, o.f0, t0, D, k); osc.connect(src);
  if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1] * o.f0[1][1] * k; l.connect(lg); lg.connect(osc.frequency); l.start(t0); l.stop(end); }
  let o2; if (o.rough) { o2 = c.createOscillator(); o2.type = 'square'; ramp(o2.frequency, o.f0, t0, D, k * 1.007); const g2 = c.createGain(); g2.gain.value = o.rough; o2.connect(g2); g2.connect(src); o2.start(t0); o2.stop(end); }
  if (o.noise) { const n = c.createBufferSource(); n.buffer = AU.noise; const ng = c.createGain(); ng.gain.value = o.noise; n.connect(ng); ng.connect(src); n.start(t0, Math.random()); n.stop(end); }
  let pre = src;
  if (o.am) { const am = c.createGain(); am.gain.value = 1 - o.am[1]; const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.am[0]; lg.gain.value = o.am[1]; l.connect(lg); lg.connect(am.gain); src.connect(am); pre = am; l.start(t0); l.stop(end); }
  const mix = c.createGain();
  for (const f of o.form) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = f.q; if (Array.isArray(f.f)) ramp(b.frequency, f.f, t0, D, f.k ? k : 1); else b.frequency.value = f.f * (f.k ? k : 1);
    const g = c.createGain(); g.gain.value = f.g; pre.connect(b); b.connect(g); g.connect(mix); }
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp || 4000; lp.Q.value = .5;
  const amp = c.createGain(); ramp(amp.gain, o.amp, t0, D, (o.vol || 1) * (o.v || 1));
  let tail = amp; if (c.createStereoPanner) { const pn = c.createStereoPanner(); pn.pan.value = o.pan || 0; amp.connect(pn); tail = pn; }
  mix.connect(lp); lp.connect(amp); tail.connect(AU.bus);
  osc.start(t0); osc.stop(end);
}
function tone({ type = 'sine', f0, f1 = f0, dur, vol = .3, at = .01, filt, fq = 900, q = 1, vib = 0, vr = 6, when = 0 }) {
  const c = AU.ctx, t = c.currentTime + when, o = c.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = vr; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur); }
  const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, vol), t + at); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  let n = o; if (filt) { const f = c.createBiquadFilter(); f.type = filt; f.frequency.value = fq; f.Q.value = q; o.connect(f); n = f; }
  n.connect(g); g.connect(AU.bus); o.start(t); o.stop(t + dur + .05);
}
const R = (a, b) => a + Math.random() * (b - a);
const SOUNDS = {
  // cow: closed-mouth "mmm" opening into a long "ooo-aah", pitch rises then sags
  moo: v => voice({ v, dur: R(1.3, 1.75), pitch: R(.9, 1.1), f0: [[0, 88], [.18, 116], [.55, 124], [.85, 104], [1, 80]], vib: [4.5, .012], noise: .05, rough: .14,
    form: [{ f: [[0, 230], [.2, 470], [.6, 600], [1, 320]], q: 3, g: 1 }, { f: [[0, 620], [.2, 880], [.6, 1050], [1, 720]], q: 5, g: .5 }, { f: 2450, q: 6, g: .1 }],
    amp: [[0, 0], [.08, .3], [.22, 1], [.72, .82], [1, 0]], vol: 1.25, lp: 1400 }),
  mooCalf: v => voice({ v, dur: R(.75, 1), pitch: R(.95, 1.08), f0: [[0, 170], [.2, 225], [.6, 215], [1, 150]], vib: [5.5, .018], noise: .06, rough: .12,
    form: [{ f: [[0, 300], [.2, 620], [1, 420]], q: 3, g: 1 }, { f: [[0, 900], [.2, 1250], [1, 950]], q: 5, g: .5 }, { f: 2800, q: 6, g: .1 }],
    amp: [[0, 0], [.1, .5], [.25, 1], [.7, .8], [1, 0]], vol: 1.3, lp: 2000 }),
  // sheep: "b-aaa" with the fast flutter that makes a bleat
  baa: v => { const fl = R(16, 21); voice({ v, dur: R(.6, .85), pitch: R(.9, 1.08), f0: [[0, 240], [.1, 300], [.6, 285], [1, 225]], vib: [fl, .045], am: [fl, .55], noise: .07, rough: .22,
    form: [{ f: [[0, 320], [.12, 760], [1, 660]], q: 4, g: 1 }, { f: [[0, 1150], [.12, 1750], [1, 1550]], q: 6, g: .6 }, { f: 2650, q: 7, g: .22 }],
    amp: [[0, 0], [.05, .8], [.15, 1], [.75, .75], [1, 0]], vol: 1.6, lp: 4500 }); },
  baaLamb: v => { const fl = R(20, 25); voice({ v, dur: R(.45, .6), pitch: R(1.55, 1.75), f0: [[0, 240], [.1, 300], [.6, 290], [1, 240]], vib: [fl, .05], am: [fl, .5], noise: .06, rough: .15,
    form: [{ f: [[0, 400], [.12, 900], [1, 800]], q: 4, g: 1 }, { f: [[0, 1400], [.12, 2100], [1, 1900]], q: 6, g: .6 }, { f: 3100, q: 7, g: .2 }],
    amp: [[0, 0], [.06, .8], [.15, 1], [.75, .7], [1, 0]], vol: 1.8, lp: 5500 }); },
  // hen: a few short "buk"s, sometimes ending in "ba-GAWK"
  cluck: v => { const n = 2 + Math.floor(Math.random() * 3), p = R(.9, 1.12); let t = 0;
    for (let i = 0; i < n; i++) { voice({ v, when: t, dur: R(.07, .1), pitch: p * R(.95, 1.05), wave: 'square', f0: [[0, 470], [.4, 430], [1, 300]], noise: .25,
      form: [{ f: 950, q: 5, g: 1, k: 1 }, { f: 1800, q: 7, g: .5, k: 1 }], amp: [[0, 0], [.1, 1], [.5, .55], [1, 0]], vol: 2.2, lp: 3500 }); t += R(.11, .17); }
    if (Math.random() < .35) voice({ v, when: t + .05, dur: .38, pitch: p, wave: 'square', f0: [[0, 360], [.25, 650], [.6, 610], [1, 420]], noise: .2, rough: .2,
      form: [{ f: [[0, 600], [.3, 950], [1, 800]], q: 5, g: 1 }, { f: [[0, 1300], [.3, 1900], [1, 1600]], q: 7, g: .55 }], amp: [[0, 0], [.1, .7], [.3, 1], [.8, .7], [1, 0]], vol: 1.6, lp: 4000 }); },
  peep: v => { const n = 2 + Math.floor(Math.random() * 2), p = R(.92, 1.1); for (let i = 0; i < n; i++) voice({ v, when: i * R(.14, .2), dur: .09, pitch: p, wave: 'sine', f0: [[0, 3500], [.35, 4300], [1, 3300]],
    form: [{ f: 4000, q: .4, g: 1 }], amp: [[0, 0], [.15, 1], [.6, .7], [1, 0]], vol: .35, lp: 9000 }); },
  // rooster: cock - a - doodle - dooooo
  crow: v => { const p = R(.94, 1.06), S = [[.13, [[0, 500], [1, 560]]], [.09, [[0, 560], [1, 620]]], [.32, [[0, 640], [.5, 820], [1, 760]]], [.85, [[0, 780], [.25, 870], [.75, 720], [1, 520]]]]; let t = 0;
    S.forEach(([dur, f0], i) => { voice({ v, when: t, dur, pitch: p, f0, vib: i === 3 ? [7, .025] : null, noise: .14, rough: .3,
      form: [{ f: i === 3 ? [[0, 850], [1, 650]] : 800, q: 4, g: 1 }, { f: 1550, q: 5, g: .55 }, { f: 2900, q: 6, g: .25 }],
      amp: [[0, 0], [.12, 1], [.75, .85], [1, 0]], vol: .8, lp: 4500 }); t += dur + (i === 0 ? .02 : .04); }); },
  // pig: rough nasal grunts
  oink: v => { const p = R(.9, 1.1), n = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) voice({ v, when: i * R(.24, .3), dur: R(.17, .24), pitch: p * (i ? .9 : 1), f0: [[0, 110], [.3, 165], [1, 95]], am: [R(27, 36), .5], noise: .35, rough: .3,
      form: [{ f: 360, q: 3, g: 1 }, { f: 1050, q: 4, g: .5 }, { f: 2200, q: 5, g: .15 }], amp: [[0, 0], [.15, 1], [.6, .7], [1, 0]], vol: 1.8, lp: 2500 }); },
  squeal: v => voice({ v, dur: R(.3, .42), pitch: R(.92, 1.08), f0: [[0, 800], [.3, 1300], [1, 1000]], noise: .2, rough: .2,
    form: [{ f: 1500, q: 3, g: 1 }, { f: 3000, q: 4, g: .4 }], amp: [[0, 0], [.1, 1], [.7, .7], [1, 0]], vol: .8, lp: 6000 }),
  // duck: nasal "waak"
  quack: v => { const p = R(.9, 1.1), n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) voice({ v, when: i * R(.19, .25), dur: R(.14, .19), pitch: p, f0: [[0, 330], [.2, 380], [1, 240]], noise: .15, rough: .4,
      form: [{ f: [[0, 700], [.2, 1000], [1, 750]], q: 5, g: 1 }, { f: [[0, 1300], [.2, 1700], [1, 1400]], q: 8, g: .7 }, { f: 2600, q: 8, g: .2 }],
      amp: [[0, 0], [.08, 1], [.5, .8], [1, 0]], vol: 2.2, lp: 4200 }); },
  chirp: v => { const f = R(2600, 3800); for (let i = 0; i < 3; i++) tone({ f0: f, f1: f * 1.35, dur: .07, vol: .03 * v, when: i * .11 }); },
  egg: v => [660, 880, 1320].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f, dur: .35, vol: .14 * v, when: i * .09 })),
  pop: v => tone({ f0: 500, f1: 900, dur: .1, vol: .08 * v }),
  fanfare: v => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f, dur: i > 3 ? .5 : .16, vol: .13 * v, when: [0, .11, .22, .33, .5, .62][i] })),
  boom: v => { noiseHit(.45 * v, 1.3, 700); for (let i = 0; i < 6; i++) noiseHit(.08 * v, .08, 5000, .25 + i * .09 + Math.random() * .05); },
  open: v => { tone({ type: 'sawtooth', f0: 200, f1: 1400, dur: .6, vol: .08 * v, filt: 'lowpass', fq: 2000 }); noiseHit(.2 * v, .5, 3000); }
};
function noiseHit(vol, dur, freq, when = 0) { const c = AU.ctx, t = c.currentTime + when, s = c.createBufferSource(); s.buffer = AU.noise;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(AU.bus); s.start(t, Math.random()); s.stop(t + dur + .05); }
// recorded animal calls: [file, [[start, length] ...]] (cow has four separate moos)
const SAMPLES = { cow: ['cow.mp3', [[.72, 1.4], [2.48, 1.5], [4.22, 1.22], [5.84, 1.75]]], chicken: ['chicken.mp3', [[.08, .76]]], sheep: ['sheep.mp3', [[.08, 1.25]]], pig: ['pig.mp3', [[0, .42]]] };
const SAMPLED = { moo: ['cow', 1], mooCalf: ['cow', 1.3], baa: ['sheep', 1], baaLamb: ['sheep', 1.3], cluck: ['chicken', 1], oink: ['pig', 1], squeal: ['pig', 1.45] };
const BUF = window.__samples = {};
function loadSamples(c) { for (const [n, [url, segs]] of Object.entries(SAMPLES)) fetch(url).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(a => c.decodeAudioData(a)).then(b => {
  let pk = 1e-4; for (let ch = 0; ch < b.numberOfChannels; ch++) { const d = b.getChannelData(ch); for (const [s, l] of segs) for (let i = Math.floor(s * b.sampleRate), e = Math.min(d.length, Math.floor((s + l) * b.sampleRate)); i < e; i++) pk = Math.max(pk, Math.abs(d[i])); }
  BUF[n] = { b, segs, gain: .7 / pk }; }).catch(() => {}); }
function playSample(n, v, rate) { const S = BUF[n], c = AU.ctx, [s, l] = pick(S.segs), r = rate * R(.93, 1.07), src = c.createBufferSource(), g = c.createGain(), t = c.currentTime + .01;
  src.buffer = S.b; src.playbackRate.value = r; g.gain.setValueAtTime(S.gain * v, t); g.gain.setValueAtTime(S.gain * v, t + l / r - .06); g.gain.linearRampToValueAtTime(0, t + l / r);
  src.connect(g); g.connect(AU.out); src.start(t, s, l); src.stop(t + l / r + .05); }
function snd(k, v = 1) { if (!AU.on || !AU.ctx || v <= .02) return; const m = SAMPLED[k]; if (m && BUF[m[0]]) playSample(m[0], v, m[1]); else if (SOUNDS[k]) SOUNDS[k](v); }
window.__sndTest = async (k, sec = 2.5, withData = false) => { const c = new OfflineAudioContext(2, 44100 * sec, 44100), keep = { ...AU }; AU.ctx = c; buildBus(c); SOUNDS[k](1);
  const b = await c.startRendering(); Object.assign(AU, keep); const d = b.getChannelData(0); let pk = 0, rms = 0, bad = 0; for (const x of d) { if (!isFinite(x)) bad++; pk = Math.max(pk, Math.abs(x)); rms += x * x; }
  return { k, peak: +pk.toFixed(3), rms: +Math.sqrt(rms / d.length).toFixed(4), bad, data: withData ? Array.from(d) : null }; };

/* ---------- DOM overlays: labels, bubbles, prompt, minimap ---------- */
const labelEls = {}, labelPos = {};
UI.STATIONS.forEach(s => { const el = document.createElement('button'); el.className = 'lbl'; el.dataset.id = s.id; el.innerHTML = `<i style="background:${s.color}"></i>`; el.append(s.name);
  el.addEventListener('click', () => UI.go(s.id)); el.hidden = true; $('#labels').append(el); labelEls[s.id] = el; });
const bubbles = [0, 1, 2].map(() => { const el = document.createElement('div'); el.className = 'bub'; $('#bubbles').append(el); return { el, who: null, until: 0 }; });
let clock = 0;
function say(who, force) {
  const lines = UI.lines[who.st]; if (!lines) return;
  let b = bubbles.find(x => x.who === who) || bubbles.find(x => x.until < clock) || bubbles.reduce((a, x) => x.until < a.until ? x : a);
  b.who = who; b.until = clock + 3.4; b.el.textContent = pick(lines); b.el.classList.add('on');
}
const promptEl = $('#prompt');
promptEl.addEventListener('click', () => { if (nearId) activate(nearId); });
const mini = $('#mini'), mctx = mini.getContext('2d'), MS = 300 / 106, mx = x => 150 + x * MS, mz = z => 150 + (z - CZ) * MS;
const miniBase = document.createElement('canvas'); miniBase.width = miniBase.height = 300;
{ const g = miniBase.getContext('2d'); g.fillStyle = '#8cc85a'; g.fillRect(0, 0, 300, 300);
  g.strokeStyle = '#c99c5e'; g.lineWidth = 2.6 * MS; g.lineCap = g.lineJoin = 'round';
  PATHS.forEach(pts => { g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(mx(x), mz(z)) : g.moveTo(mx(x), mz(z))); g.stroke(); });
  g.fillStyle = '#c99c5e'; g.beginPath(); g.arc(mx(PLAZA.x), mz(PLAZA.z), PLAZA.r * MS, 0, TAU); g.fill();
  g.fillStyle = '#3d9ad1'; g.beginPath(); g.ellipse(mx(POND.x), mz(POND.z), POND.rx * MS, POND.rz * MS, 0, 0, TAU); g.fill();
  g.fillStyle = '#5f9a32'; g.fillRect(mx(CANE.x0), mz(CANE.z0), (CANE.x1 - CANE.x0) * MS, (CANE.z1 - CANE.z0) * MS);
  g.fillStyle = '#e0bd5a'; g.fillRect(mx(-43), mz(-25), 10 * MS, 10 * MS);
  g.strokeStyle = '#7b4a22'; g.lineWidth = 2;
  [[-20, -8, 10, 8], [22, -8, 16, 12], [-20, -32, 11, 9], [18, -32, 10, 8]].forEach(([x, z, w, d]) => { g.fillStyle = '#a5d46e'; g.fillRect(mx(x - w / 2), mz(z - d / 2), w * MS, d * MS); g.strokeRect(mx(x - w / 2), mz(z - d / 2), w * MS, d * MS); });
  g.fillStyle = '#c2402c'; g.fillRect(mx(33.5), mz(-12), 9 * MS, 8 * MS);
  g.save(); g.translate(mx(-13), mz(13)); g.rotate(-Math.atan2(13, -11)); g.fillRect(-3 * MS, -3.75 * MS, 6 * MS, 7.5 * MS); g.restore();
  g.fillStyle = '#f1e7d2'; g.beginPath(); g.arc(mx(-38), mz(2), 1.8 * MS, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(123,74,34,.6)'; g.setLineDash([4, 4]); g.beginPath(); g.arc(150, 150, 52.5 * MS, 0, TAU); g.stroke(); }
function drawMini() {
  const g = mctx; g.save(); g.clearRect(0, 0, 300, 300); g.beginPath(); g.arc(150, 150, 150, 0, TAU); g.clip(); g.drawImage(miniBase, 0, 0);
  UI.STATIONS.forEach(s => { const p = STN[s.id].t; g.fillStyle = s.color; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(mx(p[0]), mz(p[1]), 9, 0, TAU); g.fill(); g.stroke(); });
  if (G.state !== 'hidden') { g.fillStyle = '#f6c12f'; g.strokeStyle = '#4f2d12'; g.lineWidth = 2.5; g.fillRect(mx(GIFT.x) - 8, mz(GIFT.z) - 8, 16, 16); g.strokeRect(mx(GIFT.x) - 8, mz(GIFT.z) - 8, 16, 16); }
  const nm = UI.nextMission(), np = nm && (nm === 'gift' ? [GIFT.x, GIFT.z] : STN[nm].t);
  if (np) { g.strokeStyle = '#f6c12f'; g.lineWidth = 4; g.beginPath(); g.arc(mx(np[0]), mz(np[1]), 14 + Math.sin(clock * 5) * 3, 0, TAU); g.stroke(); }
  const px = mx(P.pos.x), pz = mz(P.pos.z);
  g.fillStyle = 'rgba(255,255,255,.28)'; g.beginPath(); g.moveTo(px, pz); g.arc(px, pz, 46, -PI / 2 - camYaw - .5, -PI / 2 - camYaw + .5); g.fill();
  g.translate(px, pz); g.rotate(-P.face + PI); g.fillStyle = '#2b2116'; g.strokeStyle = '#fff'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.stroke(); g.fill(); g.restore();
}
mini.addEventListener('click', e => { const r = mini.getBoundingClientRect(), x = (e.clientX - r.left) * 300 / r.width, y = (e.clientY - r.top) * 300 / r.height;
  let best = null, bd = 30; Object.keys(STN).forEach(id => { const p = STN[id].t, d = Math.hypot(mx(p[0]) - x, mz(p[1]) - y); if (d < bd) { bd = d; best = id; } });
  if (best) UI.go(best); });

/* ---------- input ---------- */
const keys = {}; let camYaw = 0, camPitch = .42, camDist = isTouch ? 8.5 : 7.5, fp = false, fpPitch = -.05;
let started = false, startT = 0, walkTo = null, nearId = null, openPos = null, lookAt = -9;
const joy = { x: 0, y: 0, id: null };
const inPanel = e => e.target && e.target.closest && e.target.closest('#panel,#paper,#travel,button,a');
addEventListener('keydown', e => { if (!started || (UI.guideOpen && UI.guideOpen())) return; const k = e.key.toLowerCase();
  if (k === 'e' && !(e.target.closest && e.target.closest('#paper'))) { if (nearId) UI.isOpen() === nearId ? UI.close() : activate(nearId); return; }
  if (inPanel(e) && !(e.target === canvas)) { if (!['w', 'a', 's', 'd', 'shift'].includes(k)) return; }
  if (k === 'v') return toggleView();
  if (k === ' ' && P.y === 0) { P.vy = 5.2; snd('pop', .6); e.preventDefault(); UI.drill && UI.drill('jump'); }
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
  keys[k] = true; walkTo = null; });
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const ray = new T.Raycaster(), ndc = new T.Vector2();
function hit(e, withGround) { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const h = ray.intersectObjects(clickables, true)[0];
  if (h) return h;
  if (withGround) { const g = ray.intersectObjects([scene.getObjectByName('ground'), ...walkables], false)[0]; return g ? { ground: g.point } : null; }
  return null; }
let drag = null, hoverT = 0;
canvas.addEventListener('pointerdown', e => { canvas.focus({ preventScroll: true }); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} });
canvas.addEventListener('pointermove', e => {
  if (drag && drag.id === e.pointerId) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (started && drag.moved > 6) { lookAt = clock; if (drag.moved > 40) UI.drill && UI.drill('look'); camYaw -= dx * .0062; if (fp) fpPitch = clamp(fpPitch - dy * .005, -1.2, 1.2); else camPitch = clamp(camPitch + dy * .0045, .08, 1.25); } return; }
  if (e.pointerType === 'mouse' && started && performance.now() - hoverT > 90) { hoverT = performance.now(); const h = hit(e); canvas.style.cursor = h && (h.object.userData.critter || h.object.userData.station) ? 'pointer' : 'grab'; } });
canvas.addEventListener('pointerup', e => { if (!drag || drag.id !== e.pointerId) return; const m = drag.moved; drag = null; if (!started || m > 8) return;
  const h = hit(e, true); if (!h) return;
  if (h.ground) { walkTo = new V3(h.ground.x, 0, h.ground.z); return; }
  const u = h.object.userData;
  if (u.critter) { u.critter.poke(); if (u.critter.st && STN[u.critter.st]) UI.open(u.critter.st); }
  else if (u.station) activate(u.station); });
canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); if (!started) return;
  const pad = !e.ctrlKey && e.deltaMode === 0 && (Math.abs(e.deltaX) > .5 || Math.abs(e.deltaY) < 40);
  if (pad) { lookAt = clock; camYaw += e.deltaX * .0042; if (fp) fpPitch = clamp(fpPitch - e.deltaY * .003, -1.2, 1.2); else camPitch = clamp(camPitch + e.deltaY * .0028, .08, 1.25); UI.drill && UI.drill('look'); }
  else if (!fp) camDist = clamp(camDist * (1 + e.deltaY * (e.ctrlKey ? .01 : .0012)), 3.5, 18); }, { passive: false });
{ const J = $('#joy'), K = $('#knob');
  const upd = e => { const r = J.getBoundingClientRect(); let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); const d = Math.hypot(dx, dy), R = r.width / 2 - 14;
    if (d > R) { dx *= R / d; dy *= R / d; } K.style.transform = `translate(${dx}px,${dy}px)`; joy.x = dx / R; joy.y = -dy / R; walkTo = null; };
  J.addEventListener('pointerdown', e => { joy.id = e.pointerId; J.setPointerCapture(e.pointerId); upd(e); e.preventDefault(); });
  J.addEventListener('pointermove', e => { if (e.pointerId === joy.id) upd(e); });
  const end = e => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; K.style.transform = ''; };
  J.addEventListener('pointerup', end); J.addEventListener('pointercancel', end); }
function toggleView() { fp = !fp; farmer.root.visible = !fp; $('#bViewT').textContent = fp ? 'Third person' : 'First person'; if (fp) fpPitch = -.05; }
$('#bView').addEventListener('click', toggleView);
$('#bSound').addEventListener('click', () => { const c = audioInit(); if (!c) { UI.toast('Sound is not available in this browser.'); return; }
  AU.on = !AU.on; if (AU.on) c.resume(); else c.suspend();
  $('#bSound').setAttribute('aria-pressed', String(AU.on)); $('#bSoundT').textContent = AU.on ? 'Sound on' : 'Sound off'; $('#sWave').setAttribute('opacity', AU.on ? '1' : '.35');
  if (AU.on) snd('cluck', .8); });

/* ---------- collisions ---------- */
function collide(p, r = .42) {
  for (const b of boxes) { if (p.x > b.x0 - r && p.x < b.x1 + r && p.z > b.z0 - r && p.z < b.z1 + r) {
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d > 1e-4) { if (d < r) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; } }
    else { const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.z0, bt = b.z1 - p.z, m = Math.min(l, rr, t, bt);
      if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r; } } }
  for (const c of circles) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), R = c.r + r; if (d < R && d > 1e-4) { p.x = c.x + dx / d * R; p.z = c.z + dz / d * R; } }
  for (const e of ells) { const dx = (p.x - e.x) / (e.rx + r), dz = (p.z - e.z) / (e.rz + r), q = Math.hypot(dx, dz); if (q < 1 && q > 1e-4) { p.x = e.x + dx / q * (e.rx + r); p.z = e.z + dz / q * (e.rz + r); } }
  const dx = p.x, dz = p.z - CZ, d = Math.hypot(dx, dz); if (d > PLAY) { p.x = dx / d * PLAY; p.z = CZ + dz / d * PLAY; }
}

/* ---------- travel, eggs ---------- */
const fadeEl = $('#fade');
function travel(id) {
  const s = STN[id]; if (!s) return; fadeEl.style.opacity = 1; walkTo = null;
  setTimeout(() => { P.pos.set(s.arrive[0], 0, s.arrive[1]); P.vel.set(0, 0, 0);
    const dx = s.look[0] - s.arrive[0], dz = s.look[1] - s.arrive[1]; camYaw = Math.atan2(-dx, -dz) + (id === 'gift' ? .3 : 0); if (id === 'gift') camPitch = .55; P.face = Math.atan2(dx, dz); fpPitch = -.08;
    fadeEl.style.opacity = 0; if (id !== 'gift') setTimeout(() => UI.open(id), 380); }, 360);
}
function collect(id) {
  snd('egg', 1); const s = signs[id]; if (!s || eggs[id]) return;
  const e = new T.Mesh(EGGGEO, goldM); e.castShadow = true; e.scale.set(.2, .26, .2);
  const w = new V3(); s.getWorldPosition(w); e.position.set(w.x, id === 'mail' ? 2.1 : 2.95, w.z); e.userData.t0 = clock; scene.add(e); eggs[id] = e;
  burst(new V3(w.x, 2.6, w.z), 160, 6.5); snd('fanfare', .6);
  if (id === 'mail') mailFlag.rotation.x = 0;
}


/* ---------- missions: beacon, waypoint, confetti, fireworks, gift box, golden hour ---------- */
const beamMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false, uniforms: { t: windU, c: { value: new T.Color(0xffc93a) } },
  vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'uniform float t;uniform vec3 c;varying vec2 vU;void main(){float a=pow(1.-vU.y,1.6)*(.5+.18*sin(t*3.+vU.y*14.));gl_FragColor=vec4(c*a,a);}' });
const BEAM = new T.CylinderGeometry(.5, .8, 18, 28, 1, true).translate(0, 9, 0);
const beacon = grp(scene); beacon.visible = false;
{ const b = new T.Mesh(BEAM, beamMat); b.renderOrder = 5; beacon.add(b);
  const ch = grp(beacon, 0, 4.4, 0); beacon.userData.ch = ch;
  add(ch, CONE, M(0xffcf3d, { emissive: 0xffa000, emissiveIntensity: .9, metalness: .3, roughness: .35 }), 0, 0, 0, .38, .7, .38, false).rotation.x = PI; }
const wpEl = $('#wp'), wpT = $('#wpT'), wpA = $('#wpA');
function targetXZ(id) { if (id === 'gift') return [GIFT.x, GIFT.z]; const p = labelPos[id]; return p ? [p.x, p.z] : null; }
function waypoint() {
  const id = started && !UI.isOpen() && $('#letter').hidden ? UI.nextMission() : null, xz = id && targetXZ(id);
  if (!xz || (id === 'gift' && G.state === 'hidden')) { beacon.visible = false; wpEl.hidden = true; return; }
  const d = Math.hypot(P.pos.x - xz[0], P.pos.z - xz[1]);
  beacon.visible = d > 3; beacon.position.set(xz[0], 0, xz[1]);
  if (d < 6) { wpEl.hidden = true; return; }
  tmp.set(xz[0], id === 'gift' ? 3.2 : 5.2, xz[1]).project(camera);
  let x = tmp.x, y = tmp.y; const behind = tmp.z > 1; if (behind) { x = clamp(-x * 4, -1, 1); y = -1; }
  const mX = .84, mY = .78, on = !behind && Math.abs(x) < mX && Math.abs(y) < mY;
  if (!on) { const k = Math.max(Math.abs(x) / mX, Math.abs(y) / mY) || 1; x /= k; y /= k; }
  const W = innerWidth, H = innerHeight;
  wpEl.hidden = false; wpT.textContent = `${UI.nameOf(id)} · ${Math.round(d)} m`;
  const hw = wpEl.offsetWidth / 2 + 8, px = clamp((x + 1) / 2 * W, hw, W - hw), py = clamp((1 - y) / 2 * H, on ? 90 : innerWidth > 700 ? 215 : 120, H - 110);
  wpEl.style.transform = `translate(${px}px,${py}px) translate(-50%,${on ? '-100%' : '-50%'})`;
  wpA.style.transform = `rotate(${on ? 90 : Math.atan2(-y * H, x * W) * 180 / PI}deg)`;
}
// confetti
const CONF_N = 600, PAL = [0xf6c12f, 0xe8483a, 0x4fb3e8, 0x5fb33f, 0xf37fb0, 0xffffff, 0xff8c2e];
const conf = new T.InstancedMesh(new T.PlaneGeometry(.15, .09), new T.MeshBasicMaterial({ side: T.DoubleSide }), CONF_N); conf.frustumCulled = false; scene.add(conf);
const confP = []; let confI = 0, confLive = false;
for (let i = 0; i < CONF_N; i++) { conf.setColorAt(i, new T.Color(pick(PAL))); confP.push({ p: new V3(), v: new V3(), r: new V3(), rv: new V3(), life: 0 }); conf.setMatrixAt(i, mtx(0, -50, 0, 0, 0, 0, 0)); }
function burst(pos, n, pw = 6) { for (let k = 0; k < n; k++) { const c = confP[confI = (confI + 1) % CONF_N], a = rnd(0, TAU), h = rnd(.15, 1) * pw * .6;
  c.p.copy(pos); c.v.set(Math.cos(a) * h, pw * rnd(.7, 1.35), Math.sin(a) * h); c.r.set(rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)); c.rv.set(rnd(-10, 10), rnd(-10, 10), rnd(-10, 10)); c.life = rnd(3, 4.5); } confLive = true; }
function updConf(dt) { if (!confLive) return; let any = false;
  for (let i = 0; i < CONF_N; i++) { const c = confP[i]; if (c.life <= 0) continue; any = true; c.life -= dt;
    c.v.y -= 8 * dt; c.v.multiplyScalar(1 - 1.7 * dt); c.p.addScaledVector(c.v, dt);
    if (c.p.y < .04) { c.p.y = .04; c.v.set(0, 0, 0); c.rv.set(0, 0, 0); c.r.x = -PI / 2; c.r.z = 0; }
    c.r.addScaledVector(c.rv, dt); const sc = c.life < .6 ? c.life / .6 : 1;
    conf.setMatrixAt(i, c.life > 0 ? mtx(c.p.x, c.p.y, c.p.z, c.r.y, sc, sc, sc, c.r.x, c.r.z) : mtx(0, -50, 0, 0, 0, 0, 0)); }
  conf.instanceMatrix.needsUpdate = true; confLive = any; }
// fireworks
const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
const shells = [];
function firework(pos, color) { const N = 170, arr = new Float32Array(N * 3), vel = [];
  for (let i = 0; i < N; i++) { arr.set([pos.x, pos.y, pos.z], i * 3); const u = rnd(-1, 1), a = rnd(0, TAU), k = Math.sqrt(1 - u * u), sp = rnd(7.5, 9.5); vel.push(new V3(Math.cos(a) * k * sp, u * sp, Math.sin(a) * k * sp)); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3));
  const pts = new T.Points(g, new T.PointsMaterial({ color, map: dotTex, size: 1.1, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
  pts.frustumCulled = false; scene.add(pts); shells.push({ pts, vel, age: 0 }); snd('boom', .7); }
function updShells(dt) { for (let j = shells.length - 1; j >= 0; j--) { const s = shells[j], a = s.pts.geometry.attributes.position; s.age += dt;
  for (let i = 0; i < s.vel.length; i++) { const v = s.vel[i]; v.y -= 3.2 * dt; v.multiplyScalar(1 - 1.5 * dt); a.array[i * 3] += v.x * dt; a.array[i * 3 + 1] += v.y * dt; a.array[i * 3 + 2] += v.z * dt; }
  a.needsUpdate = true; const k = s.age / 2.6; s.pts.material.opacity = Math.max(0, 1 - k * k); s.pts.material.size = 1.1 * (1 - k * .5);
  if (s.age > 2.6) { scene.remove(s.pts); s.pts.geometry.dispose(); s.pts.material.dispose(); shells.splice(j, 1); } } }
const timers = []; function after(sec, fn) { timers.push({ at: clock + sec, fn }); }
// golden hour (finale): the sun drops, sky and light warm up
let gold = 0, goldT = 0, goldEnv = 0;
const DAY = { fog: new T.Color(0xc4d6e2), sun: new T.Color(0xfff0dc), hemi: new T.Color(0xd8e8ff) }, DUSK = { fog: new T.Color(0xd9a27a), sun: new T.Color(0xffa052), hemi: new T.Color(0xffc89a) };
function applyGold() { const q = gold;
  SU.turbidity.value = lerp(4, 9, q); SU.rayleigh.value = lerp(1.1, 2.6, q); SU.mieCoefficient.value = lerp(.004, .008, q);
  scene.fog.color.copy(DAY.fog).lerp(DUSK.fog, q); sun.color.copy(DAY.sun).lerp(DUSK.sun, q); hemi.color.copy(DAY.hemi).lerp(DUSK.hemi, q);
  sun.intensity = lerp(3.4, 2.7, q); renderer.toneMappingExposure = lerp(.66, .8, q); grade.uniforms.uWarm.value = q;
  clouds.forEach(c => c.material.color.setRGB(1, lerp(1, .78, q), lerp(1, .62, q)));
  const env = q - goldEnv > .12 || q >= goldT; if (env) goldEnv = q;
  setSun(lerp(24, 4, q), lerp(-36, -158, q), env); }
// gift box
const GIFT = { x: 0, z: 1.3 };
const gift = grp(scene, GIFT.x, 0, GIFT.z); gift.visible = false;
const gBox = grp(gift), lid = grp(gift, 0, 1.2, 0);
{ const red = M(0xd8343a, { roughness: .4 }), gd = M(0xf6c12f, { metalness: .45, roughness: .3, emissive: 0x4a3000 });
  add(gBox, BOX, red, 0, .6, 0, 1.2, 1.2, 1.2); add(gBox, BOX, gd, 0, .6, 0, 1.22, 1.205, .24); add(gBox, BOX, gd, 0, .6, 0, .24, 1.205, 1.22);
  add(gBox, BOX, M(0xfff1c8, { emissive: 0xffc860, emissiveIntensity: 1.4 }), 0, 1.19, 0, 1.12, .02, 1.12, false);
  add(lid, BOX, red, 0, .13, 0, 1.36, .26, 1.36); add(lid, BOX, gd, 0, .13, 0, 1.38, .27, .26); add(lid, BOX, gd, 0, .13, 0, .26, .27, 1.38);
  const TOR = new T.TorusGeometry(.2, .065, 10, 24);
  for (const sx of [-1, 1]) { const l = add(lid, TOR, gd, sx * .19, .43, 0, 1, .85, 1); l.rotation.z = sx * .55; const tl = add(lid, BOX, gd, sx * .16, .28, .24, .08, .02, .4); tl.rotation.y = sx * .45; }
  add(lid, SPH, gd, 0, .33, 0, .1, .09, .1);
  const halo = new T.Mesh(new T.CircleGeometry(2.5, 40), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, uniforms: { t: windU },
    vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float t;varying vec2 vU;void main(){float d=length(vU-.5)*2.;float a=smoothstep(1.,.15,d)*(.4+.12*sin(t*3.));gl_FragColor=vec4(vec3(1.,.78,.3)*a,a);}' }));
  halo.rotation.x = -PI / 2; halo.position.y = .07; gift.add(halo); }
const giftBeam = new T.Mesh(BEAM, beamMat); giftBeam.scale.set(1.1, 1.4, 1.1); giftBeam.visible = false; gift.add(giftBeam);
const giftLight = new T.PointLight(0xffc860, 0, 14, 1.6); giftLight.position.set(0, 2, 0); gift.add(giftLight);
gift.traverse(m => { m.userData.station = 'gift'; });
const G = { state: 'hidden', y: 0, vy: 0, sq: 0, t0: 0, landed: false, opened: false, L: { y: 1.2, vy: 0, vx: 0, vr: 0, rz: 0, done: false } };
let startWall = 0, focusGift = 0, giftCam = 0;
function unlockGift() {
  if (G.state !== 'hidden') return;
  G.state = 'drop'; G.y = 26; G.vy = 0; gift.visible = true;
  circles.push({ x: GIFT.x, z: GIFT.z, r: 1 }); clickables.push(gift);
  STN.gift = { t: [GIFT.x, GIFT.z], arrive: [GIFT.x - .4, GIFT.z + 2.5], look: [GIFT.x, GIFT.z], r: 3.6 };
  labelPos.gift = new V3(GIFT.x, 2.9, GIFT.z);
  const el = document.createElement('button'); el.className = 'lbl'; el.dataset.id = 'gift'; el.innerHTML = '<i style="background:#f6c12f"></i>'; el.append('Gift box');
  el.addEventListener('click', () => UI.go('gift')); el.hidden = true; $('#labels').append(el); labelEls.gift = el;
}
function activate(id) { if (id === 'gift') openGift(); else UI.open(id); }
function openGift() {
  if (G.opened) { UI.showLetter(null); return; }
  if (G.state === 'drop') { G.pending = true; return; }
  if (G.state !== 'idle') return;
  G.state = 'shake'; G.t0 = clock; focusGift = clock + 3.2; snd('open', 1);
}
function popGift() {
  G.state = 'open'; G.opened = true; nearId = null; gift.scale.setScalar(1); gift.rotation.z = 0;
  Object.assign(G.L, { y: 1.2, vy: 9.5, vx: 2.4, vr: 7.5, rz: 0, done: false });
  burst(new V3(GIFT.x, 1.6, GIFT.z), 450, 9.5); giftLight.intensity = 80; giftBeam.visible = true; snd('fanfare', 1); goldT = 1;
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  for (let i = 0; i < 11; i++) after(.35 + i * .5 + rnd(0, .3), () => { const d = rnd(24, 36), l = rnd(-16, 16);
    firework(new V3(GIFT.x + fx * d - fz * l, rnd(15, 26), GIFT.z + fz * d + fx * l), pick(PAL)); });
  after(1.2, () => burst(new V3(GIFT.x, 1.4, GIFT.z), 200, 7));
  UI.giftOpened();
  after(2.8, () => { UI.showLetter(Math.round((performance.now() - startWall) / 1000)); });
}
function updGift(dt, t) {
  if (G.state === 'hidden') return;
  if (G.state === 'drop') { G.vy -= 34 * dt; G.y += G.vy * dt;
    if (G.y <= 0) { G.y = 0; if (Math.abs(G.vy) > 3) { G.sq = Math.min(.38, Math.abs(G.vy) * .018);
        if (!G.landed) { G.landed = true; burst(new V3(GIFT.x, .4, GIFT.z), 90, 4.5); snd('boom', .5); } G.vy = -G.vy * .33; } else { G.vy = 0; G.state = 'idle'; if (G.pending) { G.pending = false; openGift(); } } } }
  G.sq = Math.max(0, G.sq - dt * 1.8); gift.position.y = G.y;
  if (G.state !== 'shake') gift.scale.set(1 + G.sq * .6, 1 - G.sq, 1 + G.sq * .6);
  if (G.state === 'idle') { const w = (t % 3.2) < .45 ? Math.sin(t * 34) * .07 : 0; gift.rotation.z = w; lid.position.y = 1.2 + Math.abs(w) * 1.5; gBox.rotation.y = lid.rotation.y = Math.sin(t * .8) * .25; giftLight.intensity = 6 + Math.sin(t * 3) * 2; }
  if (G.state === 'shake') { const k = Math.min(1, (clock - G.t0) / 1); gift.rotation.z = Math.sin(t * 52) * .14 * k; gift.scale.setScalar(1 + Math.sin(t * 38) * .05 * k + k * .06); lid.position.y = 1.2 + Math.abs(Math.sin(t * 26)) * .15 * k; giftLight.intensity = 6 + k * 30; if (k >= 1) popGift(); }
  if (G.state === 'open') { const L = G.L;
    if (!L.done) { L.vy -= 20 * dt; L.y += L.vy * dt; lid.position.x += L.vx * dt; L.rz -= L.vr * dt; lid.rotation.z = L.rz;
      if (L.y <= 0 && L.vy < 0) { L.y = 0; L.done = true; lid.rotation.z = 0; snd('pop', .7); } lid.position.y = L.y; }
    giftLight.intensity = Math.max(10, giftLight.intensity - dt * 30); }
}
function screenPos(id) { const p = labelPos[id]; if (!p) return null; tmp.set(p.x, p.y - .6, p.z).project(camera); if (tmp.z > 1) return null; return { x: (tmp.x + 1) / 2 * innerWidth, y: (1 - tmp.y) / 2 * innerHeight }; }

/* ---------- signs (need the display font) ---------- */
function buildSigns() {
  makeSign('welcome', 2.8, 3.6, -.3, "Prashil's Farm", 'Six missions · one chapter in every pen', '#c9a14a', 1.15);
  makeSign('chickens', -14.1, -4.5, PI / 2, 'Chicken Coop', 'Experience', '#d98a12');
  makeSign('cows', 13.1, -2.7, -PI / 2, 'Cow Pasture', 'Projects', '#4a86c8');
  makeSign('cane', -3.2, -42.5, 0, 'Sugarcane', 'AuraFarm & Hult Prize', '#5fae3f');
  makeSign('sheep', -13.7, -28.1, PI / 2, 'Sheep Pen', 'Technical skills', '#8aa6bd');
  makeSign('pigs', 12.2, -28.6, -PI / 2, 'Pig Pen', 'Education', '#e07f95');
  for (const id in STN) { const s = signs[id], w = new V3(); s.getWorldPosition(w); labelPos[id] = new V3(w.x, id === 'mail' ? 2.6 : id === 'welcome' ? 4.1 : 3.6, w.z); }
}

const tmp = new V3(), tmp2 = new V3(), camTgt = new V3(), introPos = new V3(), introLook = new V3();
const INTRO = new T.CatmullRomCurve3([[24, 15, 40], [52, 18, 2], [46, 20, -48], [0, 22, -78], [-48, 19, -56], [-60, 17, -12], [-34, 15, 30], [2, 13, 44]].map(p => new V3(...p)), true);
let last = performance.now(), miniT = 0, ambT = 2, sayT = 3, lblT = 0, walkT = 0, runT = 0;
function step(dt, t) {
  windU.value = t;
  // player
  if (started) {
    // keyboard: W/S move along the way the farmer faces, A/D turn him; the camera follows behind
    const kf = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0), kt = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    let mx_ = 0, mz_ = 0, mag = 0, steer = false;
    if (kt) { P.face -= kt * dt * (kf ? 2.2 : 2.8); steer = true; UI.drill && UI.drill('turn'); }
    if (kf) { mx_ = Math.sin(P.face) * kf; mz_ = Math.cos(P.face) * kf; mag = 1; steer = true; walkTo = null; }
    else if (Math.abs(joy.x) + Math.abs(joy.y) > .05) { const dX = -Math.sin(camYaw), dZ = -Math.cos(camYaw), rX = Math.cos(camYaw), rZ = -Math.sin(camYaw);
      mx_ = dX * joy.y + rX * joy.x; mz_ = dZ * joy.y + rZ * joy.x; mag = Math.hypot(mx_, mz_); }
    if (mag < .05 && walkTo) { mx_ = walkTo.x - P.pos.x; mz_ = walkTo.z - P.pos.z; const d = Math.hypot(mx_, mz_); if (d < .4) walkTo = null; mag = Math.min(1, d); }
    if (mag > 0) { mx_ /= mag; mz_ /= mag; mag = Math.min(1, mag); }
    const run = keys.shift || mag > .95 && isTouch ? 1 : 0, sp = (run ? 9 : 5) * mag;
    if (mag > .3 && UI.drill) { if ((walkT += dt) > .15) UI.drill('walk'); if (run && (runT += dt) > .15) UI.drill('run'); }
    P.vel.x = lerp(P.vel.x, mx_ * sp, ease(dt, 10)); P.vel.z = lerp(P.vel.z, mz_ * sp, ease(dt, 10));
    const before = P.pos.clone(); P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; collide(P.pos);
    if (walkTo && P.pos.distanceTo(before) < sp * dt * .2) { walkTo.stuck = (walkTo.stuck || 0) + dt; if (walkTo.stuck > .6) walkTo = null; }
    const spd = Math.hypot(P.vel.x, P.vel.z);
    if (spd > .3 && !steer) P.face = angLerp(P.face, Math.atan2(P.vel.x, P.vel.z), ease(dt, 12));
    if (fp && !steer && spd < .3 && mag < .05) P.face = angLerp(P.face, camYaw + PI, ease(dt, 6));
    if ((steer || spd > .5) && clock - lookAt > 1.2) camYaw = angLerp(camYaw, P.face + PI, ease(dt, fp ? 14 : kt ? 7 : isTouch ? 1.4 : 2.4));
    if (P.y > 0 || P.vy > 0) { P.vy -= 16 * dt; P.y += P.vy * dt; if (P.y <= 0) { P.y = 0; P.vy = 0; } }
    P.phase += dt * spd * 1.9; P.run = lerp(P.run, Math.min(1, spd / 5), ease(dt, 8));
  }
  const F = farmer, s = Math.sin(P.phase), w = P.run;
  F.root.position.set(P.pos.x, P.y, P.pos.z); F.root.rotation.y = P.face;
  const cph = Math.cos(P.phase);
  F.legL.rotation.x = -s * .62 * w; F.legR.rotation.x = s * .62 * w;
  F.legL.userData.knee.rotation.x = Math.max(0, cph) * 1.15 * w + .04; F.legR.userData.knee.rotation.x = Math.max(0, -cph) * 1.15 * w + .04;
  F.armL.rotation.x = s * .55 * w; F.armR.rotation.x = -s * .55 * w; F.armL.userData.elbow.rotation.x = F.armR.userData.elbow.rotation.x = -.22 - w * .5;
  F.hips.position.y = .95 + Math.abs(Math.cos(P.phase)) * .06 * w + Math.sin(t * 2) * .006 * (1 - w); F.hips.rotation.x = w * .08 * (keys.shift ? 2 : 1);
  F.head.rotation.y = Math.sin(t * .5) * .15 * (1 - w);
  if (P.y > 0) { F.legL.rotation.x = -.5; F.legR.rotation.x = .3; F.armL.rotation.z = .9; F.armR.rotation.z = -.9; } else { F.armL.rotation.z = .08; F.armR.rotation.z = -.08; }
  // camera
  const tp = new V3();
  if (fp) { tp.set(P.pos.x, 1.64 + P.y + Math.abs(Math.sin(P.phase)) * .035 * P.run, P.pos.z); camTgt.set(tp.x - Math.sin(camYaw) * Math.cos(fpPitch), tp.y + Math.sin(fpPitch), tp.z - Math.cos(camYaw) * Math.cos(fpPitch)); }
  else { camTgt.set(P.pos.x, 1.45 + P.y * .5, P.pos.z); giftCam = lerp(giftCam, focusGift > clock || (G.opened && clock < G.t0 + 7) ? 1 : 0, ease(dt, 2.5)); if (giftCam > .01) camTgt.lerp(tmp.set(GIFT.x, 1.3, GIFT.z), giftCam * .75); const h = Math.cos(camPitch) * camDist * (1 + giftCam * .25); tp.set(camTgt.x + Math.sin(camYaw) * h, camTgt.y + Math.sin(camPitch) * camDist, camTgt.z + Math.cos(camYaw) * h); tp.y = Math.max(tp.y, hAt(tp.x, tp.z) + .6); }
  const ia = (t * .011) % 1; INTRO.getPointAt(ia, introPos); INTRO.getPointAt((ia + .035) % 1, introLook); introLook.lerp(tmp2.set(0, 1, CZ + 6), .6); introLook.y = 1.5;
  const k = started ? Math.min(1, (t - startT) / 2.2) : 0, e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  if (k < 1) { camera.position.lerpVectors(introPos, tp, e); tmp.lerpVectors(introLook, camTgt, e); camera.lookAt(tmp); }
  else { camera.position.lerp(tp, fp ? 1 : ease(dt, 8)); camera.lookAt(camTgt); }
  const fv = baseFov + (keys.shift && P.run > .8 ? 5 : 0); if (Math.abs(camera.fov - fv) > .01) { camera.fov = lerp(camera.fov, fv, ease(dt, 3)); camera.updateProjectionMatrix(); }
  const sc = k < 1 ? tmp2.copy(introLook).setY(0).lerp(P.pos, e) : P.pos; sun.target.position.copy(sc); sun.position.copy(sc).add(sunOff);
  if (focusGift > clock) { camYaw = angLerp(camYaw, Math.atan2(-(GIFT.x - P.pos.x), -(GIFT.z - P.pos.z)) + .3, ease(dt, 3)); if (!fp) camPitch = lerp(camPitch, .55, ease(dt, 3)); else fpPitch = lerp(fpPitch, .05, ease(dt, 3)); }
  if (gold < goldT) { gold = Math.min(goldT, gold + dt / 4); applyGold(); }
  for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= clock) { const f = timers[i].fn; timers.splice(i, 1); f(); }
  updConf(dt); updShells(dt); updGift(dt, t);
  const ch = beacon.userData.ch; ch.position.y = 4.4 + Math.sin(t * 3) * .3; ch.rotation.y += dt * 2;
  // world life
  for (const c of critters) c.update(dt, t);
  for (let i = 0; i < critters.length; i++) for (let j = i + 1; j < critters.length; j++) { const a = critters[i], b = critters[j]; if (a.st !== b.st) continue;
    const m = Math.max(SEP[a.type] * (a.p.root.children[0].scale.x), SEP[b.type] * b.p.root.children[0].scale.x), dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
    if (d < m && d > 1e-3) { const push = (m - d) / 2, nx = dx / d, nz = dz / d; a.pos.x -= nx * push; a.pos.z -= nz * push; b.pos.x += nx * push; b.pos.z += nz * push; } }
  ducks.forEach(d => { d.a += d.sp * dt; const x = POND.x + Math.cos(d.a) * d.rx, z = POND.z + Math.sin(d.a) * d.rz, dir = Math.sign(d.sp);
    d.root.position.set(x, .02 + Math.sin(t * 2 + d.seed) * .015, z); d.root.rotation.y = Math.atan2(-Math.sin(d.a) * d.rx * dir, Math.cos(d.a) * d.rz * dir);
    d.dip = Math.max(0, d.dip - dt); if (Math.random() < dt * .02) d.dip = 1.2;
    d.p.body.rotation.x = d.dip > 0 ? Math.sin(Math.min(1, (1.2 - d.dip) / 1.2) * PI) * 1.1 : 0; d.p.neck.rotation.y = Math.sin(t * .7 + d.seed) * .4; });
  window.__blades.rotation.z -= dt * (.8 + Math.sin(t * .3) * .3); window.__vane.rotation.y = Math.sin(t * .2) * .5;
  clouds.forEach(c => { c.position.x += c.userData.v * dt; if (c.position.x > 1300) c.position.x = -1300; });
  MAT.water.normalMap.offset.set(t * .012, t * .007); grade.uniforms.uT.value = t % 100;
  playerU.value.set(started ? P.pos.x : 999, 0, started ? P.pos.z : 999); lodGrass();
  birds.forEach(b => { const a = t * b.sp + b.ph; b.g.position.set(Math.cos(a) * b.r, b.h + Math.sin(t * .5 + b.seed) * 2, CZ + Math.sin(a) * b.r);
    b.g.rotation.y = Math.atan2(-Math.sin(a) * b.sp, Math.cos(a) * b.sp); const fl = (Math.sin(t * 2.1 + b.seed) > -.3 ? Math.sin(t * 10 + b.seed) * .7 : .15); b.L.rotation.z = fl; b.R.rotation.z = -fl; });
  { const p = motes.pos, cx = camera.position.x, cy = camera.position.y, cz = camera.position.z, W = 28, wr = (v, c) => c + ((((v - c) % W) + W) % W) - W / 2;
    motes.off.forEach((o, i) => { if (o[0] * o[0] + o[2] * o[2] < 9) { o[0] += o[0] < 0 ? -4 : 4; } p[i * 3] = wr(o[0] + Math.sin(t * .17 + o[3]) * 2 + t * .15, cx); p[i * 3 + 1] = Math.max(.2, o[1] + Math.sin(t * .3 + o[3] * 2) * .5 + (cy > 6 ? cy - 4 : 0)); p[i * 3 + 2] = wr(o[2] + Math.cos(t * .13 + o[3]) * 2, cz); });
    motes.g.attributes.position.needsUpdate = true; }
  flies.forEach(f => { const T_ = t * f.s + f.seed; f.prev.copy(f.g.position);
    f.g.position.set(f.cx + Math.sin(T_ * .5) * 3 + Math.sin(T_ * 1.7) * .6, .9 + Math.sin(T_ * 1.3) * .35 + Math.sin(T_ * 3.1) * .12, f.cz + Math.cos(T_ * .37) * 3);
    const dx = f.g.position.x - f.prev.x, dz = f.g.position.z - f.prev.z; if (dx || dz) f.g.rotation.y = Math.atan2(dx, dz);
    const fl = .25 + Math.abs(Math.sin(t * 17 + f.seed)) * 1.05; f.L.rotation.z = fl; f.R.rotation.z = -fl; });
  smoke.forEach(s => { const a = (t * .22 + s.userData.o) % 1; s.position.set(smoke.base.x + a * 1.4 + Math.sin(a * 6 + s.userData.o * 9) * .2, smoke.base.y + a * 4, smoke.base.z - a * .8); s.scale.setScalar(.45 + a * 2.2); s.material.opacity = .42 * (1 - a) * Math.min(1, a * 6); });
  sprinklers.forEach((sp, i) => { sp.head.rotation.y = t * 1.3 + i * 1.6; });
  const pos = spray.pos; spray.meta.forEach((m, i) => { const sp = sprinklers[m.s], age = (t * m.sp + m.off) % 1.4, ang = (t - age) * 1.3 + m.s * 1.6 + m.jit, v = 4 * m.sp;
    pos[i * 3] = sp.x + Math.sin(ang) * v * age; pos[i * 3 + 1] = 3.85 + 3.2 * m.up * age - 4.9 * age * age; pos[i * 3 + 2] = sp.z + Math.cos(ang) * v * age; });
  spray.g.attributes.position.needsUpdate = true;
  hubLed.material.emissiveIntensity = Math.sin(t * 4) > 0 ? 7 : .3;
  for (const id in eggs) { const e = eggs[id], a = Math.min(1, (clock - e.userData.t0) * 1.6); e.rotation.y = t * 1.5; e.position.y = (id === 'mail' ? 2.1 : 3.0) + Math.sin(t * 2.2) * .06 + (1 - a) * 1.2; e.scale.set(.2 * a, .26 * a, .2 * a); }
  camera.updateMatrixWorld();
  if (!started) return;
  // proximity
  let best = null, bd = 1e9; for (const id in STN) { const s = STN[id]; let d = Math.hypot(P.pos.x - s.t[0], P.pos.z - s.t[1]), near = d < s.r; const r = PENR[id];
    if (r) { const qx = clamp(P.pos.x, r[0] - r[2] / 2, r[0] + r[2] / 2), qz = clamp(P.pos.z, r[1] - r[3] / 2, r[1] + r[3] / 2), dr = Math.hypot(P.pos.x - qx, P.pos.z - qz); if (dr < 2.6) { near = true; d = Math.min(d, dr); } }
    if (near && d < bd) { bd = d; best = id; } }
  if (best !== nearId) { nearId = best; if (best) { promptEl.innerHTML = (isTouch ? '' : '<kbd>E</kbd>') + (best === 'gift' ? (G.opened ? 'Read the letter again' : 'Open the gift') : 'Open the '); if (best !== 'gift') promptEl.append(UI.nameOf(best)); snd('pop', .5); } }
  promptEl.hidden = !nearId || UI.isOpen() === nearId || (UI.guideOpen && UI.guideOpen());
  if (UI.isOpen()) { if (!openPos) openPos = P.pos.clone(); else if (P.pos.distanceTo(openPos) > 9) UI.close(); } else openPos = null;
  // chatter + sounds
  if ((sayT -= dt) <= 0) { sayT = rnd(3.5, 6.5); let st = null, sd = 20;
    for (const id of ['chickens', 'cows', 'sheep', 'pigs', 'cane']) { const s = STN[id], d = Math.hypot(P.pos.x - s.t[0], P.pos.z - s.t[1]); if (d < sd) { sd = d; st = id; } }
    if (Math.hypot(P.pos.x - POND.x, P.pos.z - POND.z) < 14) { const d = pick(ducks); say(d); if (Math.random() < .6) snd('quack', .55); }
    else if (st) { const who = st === 'cane' ? scareAnchor : pick(byStation[st]); say(who); if (who.o.sound && Math.random() < .6) snd(who.o.sound, .75 * (1 - sd / 22)); } }
  if ((ambT -= dt) <= 0) { ambT = rnd(2.5, 7); snd('chirp', rnd(.4, 1)); }
}
const PENR = { chickens: [-20, -8, 10, 8], cows: [22, -8, 16, 12], sheep: [-20, -32, 11, 9], pigs: [18, -32, 10, 8], cane: [0, -50, 22, 12] };
const wpr = $('#wprompt'); let wprId = null;
function placeWprompt(W, H) {
  const id = started && nearId && UI.isOpen() !== nearId && !(UI.guideOpen && UI.guideOpen()) && $('#letter').hidden ? nearId : null;
  if (id !== wprId) { wprId = id; if (id) { const s = UI.STATIONS.find(x => x.id === id); $('#wprT').textContent = id === 'gift' ? (G.opened ? 'Read the letter again' : 'Open your gift') : s.name; $('#wprS').textContent = id === 'gift' ? 'Your reward' : s.sub; } }
  if (!id) { wpr.hidden = true; return; }
  const r = PENR[id], lp = labelPos[id] || tmp2.set(GIFT.x, 2.2, GIFT.z); let ax = lp.x, az = lp.z, ay = 2.4;
  if (r) { ax = clamp(P.pos.x, r[0] - r[2] / 2, r[0] + r[2] / 2); az = clamp(P.pos.z, r[1] - r[3] / 2, r[1] + r[3] / 2); if (Math.hypot(lp.x - P.pos.x, lp.z - P.pos.z) < 4) { ax = lp.x; az = lp.z; ay = lp.y - .3; } }
  tmp.set(ax, ay, az).project(camera); if (tmp.z > 1 || Math.abs(tmp.x) > 1 || Math.abs(tmp.y) > 1) { wpr.hidden = true; return; }
  wpr.hidden = false; wpr.style.transform = `translate(${clamp((tmp.x + 1) / 2 * W, 140, W - 140)}px,${clamp((1 - tmp.y) / 2 * H, 150, H - 190)}px) translate(-50%,-100%)`; }
function overlays(t) {
  const W = innerWidth, H = innerHeight; waypoint(); placeWprompt(W, H);
  if (started) for (const id in labelEls) { const el = labelEls[id], p = labelPos[id]; if (!p) continue; tmp.copy(p).project(camera); const d = camera.position.distanceTo(p);
    const vis = tmp.z < 1 && d < 70 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1 && !(nearId === id);
    if (el.hidden === vis) el.hidden = !vis;
    if (vis) { const sc = clamp(14 / d, .7, 1.05); el.style.transform = `translate(${(tmp.x + 1) / 2 * W}px,${(1 - tmp.y) / 2 * H}px) translate(-50%,-100%) scale(${sc})`; el.style.zIndex = String(1000 - Math.round(d)); } }
  for (const b of bubbles) { if (!b.who) continue; if (b.until < clock) { b.el.classList.remove('on'); if (b.until < clock - .4) b.who = null; continue; }
    const r = b.who.root, hp = tmp.set(0, (b.who.p.bh || 1), 0); r.localToWorld(hp); if (b.who === scareAnchor) hp.set(scare.position.x, 2.9, scare.position.z);
    hp.project(camera); const on = hp.z < 1 && camera.position.distanceTo(r.position) < 30;
    b.el.style.visibility = on ? 'visible' : 'hidden'; b.el.style.transform = `translate(${(hp.x + 1) / 2 * W}px,${(1 - hp.y) / 2 * H}px) translate(-50%,-100%)`; }
}
function loop(now) {
  const raw = Math.max(0, (now - last) / 1000), dt = Math.min(.05, raw); last = now; clock += dt; if (raw < .25 && window.__q) window.__q(raw);
  step(dt, clock); overlays(clock); composer.render();
  if (started && (miniT += dt) > .07) { miniT = 0; drawMini(); }
  requestAnimationFrame(loop);
}

window.FARM = { ok: false,
  start() { started = true; startT = clock; startWall = performance.now(); canvas.focus({ preventScroll: true }); },
  started: () => started, soundOn: () => AU.on, unlockGift, screenPos, near: () => nearId,
  travel, collect, focus() { canvas.focus({ preventScroll: true }); }, info: () => ({ ...renderer.info.render }) };
/* adaptive quality: step down if this device can't keep up */
{ let n = 0, acc = 0, lowered = 0;
  window.__q = dt => { if (lowered > 2 || !started) return; acc += dt; n++; if (acc > 3) { const fps = n / acc; n = 0; acc = 0;
    if (fps < 40) { lowered++;
      if (lowered === 1) { PR = Math.min(1, PR); renderer.setPixelRatio(PR); composer.setPixelRatio(PR); }
      else if (lowered === 2) { bloom.enabled = false; grassChunks.forEach(c => { c.n = Math.floor(c.n * .5); }); }
      else { PR = .75; renderer.setPixelRatio(PR); composer.setPixelRatio(PR); sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } } } }; }

const fontWait = Promise.race([document.fonts ? Promise.all([document.fonts.load('600 80px Fraunces'), document.fonts.load('600 40px Manrope')]) : Promise.resolve(), new Promise(r => setTimeout(r, 2500))]);
fontWait.catch(() => {}).then(() => { buildSigns(); window.FARM.ok = true; UI.ready(); });
requestAnimationFrame(loop);
}
