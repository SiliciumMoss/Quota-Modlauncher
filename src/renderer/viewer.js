// 3D model viewer + thumbnail renderer for the Content tab (three.js, GLB files).
import * as THREE from './vendor/three/three.module.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { OrbitControls } from './vendor/three/OrbitControls.js';

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const cache = new Map();
function loadGlb(url) {
  if (!cache.has(url)) cache.set(url, new Promise((res, rej) => loader.load(url, g => res(g.scene), undefined, rej)));
  return cache.get(url).then(s => s.clone(true));
}
function loadTexture(url) {
  return new Promise((res, rej) => texLoader.load(url, t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; res(t); }, undefined, rej));
}

/**
 * What to show. src is one of:
 *   "url"                       a GLB model
 *   { url, texture }            a GLB model wearing another texture (suits on the crewmate)
 *   { planet: name, risk }      a generated planet, for moons without a model
 */
async function load(src) {
  if (typeof src === 'string') return loadGlb(src);
  if (src.planet) return planet(src.planet, src.risk);
  const obj = await loadGlb(src.url);
  if (src.standUp) { obj.rotation.x = -Math.PI / 2; const g = new THREE.Group(); g.add(obj); obj.updateMatrixWorld(); return applyTexture(g, src); }
  return applyTexture(obj, src);
}
async function applyTexture(obj, src) {
  if (src.texture) {
    const tex = await loadTexture(src.texture);
    obj.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.map = tex; o.material.color.set(0xffffff); o.material.needsUpdate = true; } });
  }
  return obj;
}

// ---- generated planets: the same name always gives the same planet
function rng(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
const PALETTES = [
  [[58, 54, 52], [104, 98, 92], [150, 142, 132]],     // grey rock
  [[92, 44, 24], [156, 84, 44], [204, 140, 88]],      // rust desert
  [[40, 64, 86], [104, 146, 170], [214, 228, 236]],   // ice
  [[36, 58, 30], [82, 112, 52], [150, 166, 92]],      // overgrown
  [[24, 20, 22], [92, 34, 22], [236, 120, 40]],       // volcanic
  [[52, 48, 70], [104, 92, 128], [176, 164, 196]],    // violet dust
];
const planetCache = new Map();
function planetTexture(name, risk) {
  if (planetCache.has(name)) return planetCache.get(name);
  const r = rng(name), W = 512, H = 256;
  const pal = PALETTES[Math.floor(r() * PALETTES.length)];
  const g = 24, grid = Array.from({ length: (g + 1) * (g / 2 + 1) }, () => r());
  const at = (x, y) => grid[(y % (g / 2 + 1)) * (g + 1) + (x % (g + 1))];
  const smooth = t => t * t * (3 - 2 * t);
  const noise = (u, v, f) => { const x = u * f, y = v * f / 2, xi = Math.floor(x), yi = Math.floor(y), tx = smooth(x - xi), ty = smooth(y - yi);
    const a = at(xi % f, yi), b = at((xi + 1) % f, yi), c = at(xi % f, yi + 1), d = at((xi + 1) % f, yi + 1);
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty; };
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H);
  const craters = Array.from({ length: 6 + Math.floor(r() * 10) }, () => [r(), 0.15 + r() * 0.7, 0.02 + r() * 0.06]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    let n = 0.5 * noise(u, v, 4) + 0.28 * noise(u, v, 8) + 0.14 * noise(u, v, 16) + 0.08 * noise(u, v, 23);
    n = 0.5 + (n - 0.5) * 2.1; // more contrast between lowlands and highlands
    for (const [cu, cvv, cr] of craters) { const du = Math.min(Math.abs(u - cu), 1 - Math.abs(u - cu)) * 2, dv = v - cvv, d = Math.hypot(du, dv); if (d < cr) n -= 0.3 * (1 - d / cr); else if (d < cr * 1.25) n += 0.14; }
    const t = Math.max(0, Math.min(1, n));
    const [lo, mid, hi] = pal, k = t < 0.5 ? t * 2 : (t - 0.5) * 2, A = t < 0.5 ? lo : mid, B = t < 0.5 ? mid : hi;
    const i = (y * W + x) * 4;
    img.data[i] = A[0] + (B[0] - A[0]) * k; img.data[i + 1] = A[1] + (B[1] - A[1]) * k; img.data[i + 2] = A[2] + (B[2] - A[2]) * k; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping;
  planetCache.set(name, tex);
  return tex;
}
function planet(name) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), new THREE.MeshStandardMaterial({ map: planetTexture(name), roughness: 0.95, metalness: 0 }));
  mesh.rotation.z = 0.35;
  const g = new THREE.Group(); g.add(mesh); return g;
}

function stage(accent) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2622, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(new THREE.Color(accent || '#f2c12e'), 1.1); rim.position.set(-4, 2.5, -3); scene.add(rim);
  return scene;
}
function frame(obj, camera, pad = 1.25, round = false) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  obj.position.sub(center);
  // a sphere's box diagonal overstates its size, so round things use their widest side
  const radius = Math.max(round ? Math.max(size.x, size.y, size.z) / 2 : size.length() / 2, 0.01);
  const dist = (radius * pad) / Math.sin((camera.fov * Math.PI) / 360);
  camera.position.set(dist * 0.62, dist * 0.32, dist * 0.72);
  camera.near = dist / 100; camera.far = dist * 20; camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
  return { radius, size };
}
function ground(radius, y, color) {
  const g = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.15, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35 }));
  g.rotation.x = -Math.PI / 2; g.position.y = y; return g;
}

/** Interactive viewer in a container. Returns { dispose }. */
export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
export async function mountViewer(el, src, { accent, kind } = {}) {
  const w = el.clientWidth || 400, h = el.clientHeight || 300;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false }); }
  catch { el.innerHTML = '<div class="v-err">3D previews need graphics acceleration, which isn’t available right now. Try updating your graphics driver.</div>'; return { dispose() {} }; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  el.innerHTML = ''; el.appendChild(renderer.domElement);
  const scene = stage(accent);
  const camera = new THREE.PerspectiveCamera(35, w / h, 0.01, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = kind === 'moon' ? 0.8 : 1.6;
  let raf = 0, disposed = false;
  try {
    const obj = await load(src);
    scene.add(obj);
    const { radius } = frame(obj, camera, kind === 'moon' ? 1.05 : 1.3, !!(src && src.planet));
    if (kind !== 'moon') { const box = new THREE.Box3().setFromObject(obj); scene.add(ground(radius, box.min.y - radius * 0.01, 0x000000)); }
    controls.minDistance = radius * 0.6; controls.maxDistance = radius * 8;
  } catch (e) { el.innerHTML = '<div class="v-err">This model couldn’t be loaded.</div>'; renderer.dispose(); return { dispose() {} }; }
  el.addEventListener('pointerdown', () => { controls.autoRotate = false; }, { once: true });
  const ro = new ResizeObserver(() => { const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return; renderer.setSize(W, H); camera.aspect = W / H; camera.updateProjectionMatrix(); });
  ro.observe(el);
  const tick = () => { if (disposed) return; raf = requestAnimationFrame(tick); controls.update(); renderer.render(scene, camera); };
  tick();
  return { dispose() { disposed = true; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); renderer.dispose(); renderer.forceContextLoss(); } };
}

// ---- thumbnails: one shared offscreen renderer, queued
let thumbRenderer = null; const queue = []; let busy = false;
export function thumbnail(src, { accent, kind, size = 320 } = {}) {
  return new Promise(res => { queue.push({ src, accent, kind, size, res }); pump(); });
}
async function pump() {
  if (busy || !queue.length) return;
  busy = true;
  const job = queue.shift();
  try {
    if (!thumbRenderer) {
      if (!webglAvailable()) { job.res(null); busy = false; queue.splice(0).forEach(j => j.res(null)); return; }
      thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      thumbRenderer.outputColorSpace = THREE.SRGBColorSpace; thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    }
    thumbRenderer.setSize(job.size, job.size);
    const scene = stage(job.accent);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 1000);
    const obj = await load(job.src);
    scene.add(obj);
    frame(obj, camera, job.kind === 'moon' ? 1.02 : 1.15, !!(job.src && job.src.planet));
    thumbRenderer.setClearColor(0x000000, 0);
    thumbRenderer.render(scene, camera);
    job.res(thumbRenderer.domElement.toDataURL('image/png'));
  } catch { job.res(null); }
  busy = false;
  pump();
}
