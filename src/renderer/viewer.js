// 3D model viewer + thumbnail renderer for the Content tab (three.js, GLB files).
import * as THREE from './vendor/three/three.module.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { OrbitControls } from './vendor/three/OrbitControls.js';

const loader = new GLTFLoader();
const cache = new Map();
function load(url) {
  if (!cache.has(url)) cache.set(url, new Promise((res, rej) => loader.load(url, g => res(g.scene), undefined, rej)));
  return cache.get(url).then(s => s.clone(true));
}

function stage(accent) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2622, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(new THREE.Color(accent || '#f2c12e'), 1.1); rim.position.set(-4, 2.5, -3); scene.add(rim);
  return scene;
}
function frame(obj, camera, pad = 1.25) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  obj.position.sub(center);
  const radius = Math.max(size.length() / 2, 0.01);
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
export async function mountViewer(el, url, { accent, kind } = {}) {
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
    const obj = await load(url);
    scene.add(obj);
    const { radius } = frame(obj, camera, kind === 'moon' ? 1.05 : 1.3);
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
export function thumbnail(url, { accent, kind, size = 320 } = {}) {
  return new Promise(res => { queue.push({ url, accent, kind, size, res }); pump(); });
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
    const obj = await load(job.url);
    scene.add(obj);
    frame(obj, camera, job.kind === 'moon' ? 1.02 : 1.15);
    thumbRenderer.setClearColor(0x000000, 0);
    thumbRenderer.render(scene, camera);
    job.res(thumbRenderer.domElement.toDataURL('image/png'));
  } catch { job.res(null); }
  busy = false;
  pump();
}
