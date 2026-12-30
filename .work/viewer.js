import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import eg from '../logos-3d/logo-eg.glb';
import ent from '../logos-3d/logo-event-gesundheit.glb';

const params = new URLSearchParams(location.hash.slice(1));   // #logo=ent&still=1 : vue fixe
const still = params.has('still');
document.body.classList.toggle('still', still);

const canvas = document.querySelector('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0, 0);
renderer.toneMapping = THREE.NeutralToneMapping;

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.75;
const key = new THREE.DirectionalLight(0xffffff, 1.8); key.position.set(-3, 4, 5); scene.add(key);
const rim = new THREE.DirectionalLight(0xffffff, 1.2); rim.position.set(4, 1, 2); scene.add(rim);

const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.enablePan = false;

const models = {};
let current, swing = !still && !matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now();
controls.addEventListener('start', () => { swing = false; });

function frame() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  if (current) {
    const s = current.userData.size, t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(s.y / 2 / t, s.x / 2 / t / camera.aspect) * 1.18 + s.z;
    camera.position.setLength(d);
    controls.minDistance = d * 0.4; controls.maxDistance = d * 2;
  }
  camera.updateProjectionMatrix();
}

function show(id) {
  Object.values(models).forEach(m => { m.visible = false; });
  current = models[id]; current.visible = true;
  current.rotation.set(0, 0, 0);
  camera.position.set(-0.42, 0.2, 1);
  if (!still && swing) camera.position.set(0, 0.15, 1);
  frame();
  document.querySelectorAll('[data-logo]').forEach(b => b.setAttribute('aria-pressed', b.dataset.logo === id));
}

document.querySelectorAll('[data-logo]').forEach(b => { b.onclick = () => show(b.dataset.logo); });
document.querySelectorAll('[data-bg]').forEach(b => {
  b.onclick = () => {
    document.body.dataset.bg = b.dataset.bg;
    document.querySelectorAll('[data-bg]').forEach(o => o.tagName === 'BUTTON' && o.setAttribute('aria-pressed', o === b));
  };
});
document.querySelector('#png').onclick = () => {
  renderer.render(scene, camera);
  canvas.toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'logo-3d.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
};
addEventListener('resize', frame);

const load = bytes => new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
Promise.all([load(eg), load(ent)]).then(([a, b]) => {
  models.eg = a.scene; models.ent = b.scene;
  for (const m of [a.scene, b.scene]) {
    m.userData.size = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
    scene.add(m);
  }
  show(params.get('logo') === 'ent' ? 'ent' : 'eg');
  if (still) { controls.update(); renderer.render(scene, camera); document.title = 'pret'; return; }
  renderer.setAnimationLoop(now => {
    if (swing) current.rotation.y = Math.sin((now - t0) / 1800) * 0.6;
    controls.update();
    renderer.render(scene, camera);
  });
});
