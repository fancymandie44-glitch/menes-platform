import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/utils/BufferGeometryUtils.js';

const P = window.MENES_GRILLZ_PRICING;
if (!P) throw new Error('MENES_GRILLZ_PRICING missing');

const selected = new Set();
let style = 'solid';
const meshes = new Map();
let renderer;
let scene;
let camera;
let controls;
let raycaster;
let pointer;
let canvas;
let pointerDown = null;
let envMap = null;

const GOLD = 0xd4af67;
const GOLD_LIT = 0xf0d48a;
const ENAMEL = 0xf6f0e4;
const ENAMEL_NECK = 0xe8dcc8;

function v2(x, y) {
  return new THREE.Vector2(x, y);
}

function enamelMat() {
  return new THREE.MeshPhysicalMaterial({
    color: ENAMEL,
    roughness: 0.18,
    metalness: 0.02,
    clearcoat: 0.7,
    clearcoatRoughness: 0.18,
    sheen: 0.15,
    sheenColor: new THREE.Color(0xffe8d4),
    envMapIntensity: 0.55,
  });
}

function goldMat(hex) {
  return new THREE.MeshPhysicalMaterial({
    color: hex,
    metalness: 1,
    roughness: 0.16,
    clearcoat: 0.35,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.35,
  });
}

function gumMat() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xb84c5c,
    roughness: 0.48,
    metalness: 0,
    sheen: 0.55,
    sheenColor: new THREE.Color(0xff9aaa),
    envMapIntensity: 0.25,
  });
}

function lipMat() {
  return new THREE.MeshPhysicalMaterial({
    color: 0x8a2e3c,
    roughness: 0.38,
    metalness: 0,
    sheen: 0.7,
    sheenColor: new THREE.Color(0xff6b7c),
    envMapIntensity: 0.2,
  });
}

function lathe(points, segs, sx, sy, sz) {
  const g = new THREE.LatheGeometry(points, segs);
  g.scale(sx, sy, sz);
  g.computeVertexNormals();
  return g;
}

function incisorGeo(lateral) {
  const w = lateral ? 0.9 : 1.08;
  return lathe([
    v2(0.02, 0),
    v2(0.15, 0.03),
    v2(0.21, 0.12),
    v2(0.235, 0.28),
    v2(0.23, 0.46),
    v2(0.2, 0.62),
    v2(0.14, 0.74),
    v2(0.05, 0.79),
    v2(0.0, 0.8),
  ], 36, w, 1, 0.52);
}

function canineGeo() {
  return lathe([
    v2(0.02, 0),
    v2(0.14, 0.04),
    v2(0.2, 0.16),
    v2(0.21, 0.34),
    v2(0.17, 0.55),
    v2(0.1, 0.74),
    v2(0.035, 0.9),
    v2(0.0, 0.94),
  ], 36, 0.92, 1.05, 0.62);
}

function premolarGeo() {
  const body = lathe([
    v2(0.03, 0),
    v2(0.18, 0.04),
    v2(0.24, 0.16),
    v2(0.25, 0.32),
    v2(0.22, 0.46),
    v2(0.16, 0.52),
    v2(0.0, 0.54),
  ], 28, 1.05, 0.95, 0.78);
  const cuspA = new THREE.SphereGeometry(0.13, 20, 16);
  cuspA.translate(-0.08, 0.56, 0.02);
  const cuspB = new THREE.SphereGeometry(0.12, 20, 16);
  cuspB.translate(0.08, 0.54, -0.02);
  return mergeGeometries([body, cuspA, cuspB], false);
}

function kindForIndex(i) {
  if (i === 3 || i === 4) return 'central';
  if (i === 2 || i === 5) return 'lateral';
  if (i === 1 || i === 6) return 'canine';
  return 'premolar';
}

function toothGeometry(kind) {
  if (kind === 'canine') return canineGeo();
  if (kind === 'premolar') return premolarGeo();
  return incisorGeo(kind === 'lateral');
}

function horseshoeShape(outerR, innerR, squash, start, end, steps) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= steps; i += 1) {
    const a = start + (end - start) * (i / steps);
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR * squash;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i -= 1) {
    const a = start + (end - start) * (i / steps);
    const x = Math.cos(a) * innerR;
    const y = Math.sin(a) * innerR * squash;
    shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function gumMesh(isUpper) {
  const shape = horseshoeShape(2.28, 1.62, 0.74, Math.PI * 0.14, Math.PI * 0.86, 48);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.09,
    bevelSegments: 5,
    curveSegments: 24,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, isUpper ? 0.08 : -0.5, 0);
  if (!isUpper) geo.rotateZ(Math.PI);
  const mesh = new THREE.Mesh(geo, gumMat());
  mesh.receiveShadow = true;
  return mesh;
}

function lipMesh(isUpper) {
  const geo = new THREE.TorusGeometry(1.95, isUpper ? 0.22 : 0.26, 18, 48, Math.PI * 1.05);
  geo.rotateX(Math.PI / 2);
  geo.rotateZ(Math.PI * 0.475);
  const mesh = new THREE.Mesh(geo, lipMat());
  mesh.position.set(0, isUpper ? 0.72 : -0.95, 0.55);
  mesh.scale.set(1.05, isUpper ? 0.72 : 0.85, 0.95);
  return mesh;
}

function placeArch(ids, y, radius, start, end, invertY) {
  ids.forEach((id, i) => {
    const t = ids.length === 1 ? 0.5 : i / (ids.length - 1);
    const a = start + (end - start) * t;
    const kind = kindForIndex(i);
    const geo = toothGeometry(kind);
    const mesh = new THREE.Mesh(geo, enamelMat());
    mesh.castShadow = true;
    mesh.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius * 0.72);
    mesh.lookAt(0, y, 0.15);
    mesh.rotateY(Math.PI);
    mesh.rotateX(invertY ? 0.12 : -0.08);
    if (invertY) mesh.scale.y *= -1;
    const mid = (ids.length - 1) / 2;
    mesh.rotateZ((i - mid) * (invertY ? 0.03 : -0.03));
    mesh.userData.id = id;
    scene.add(mesh);
    meshes.set(id, mesh);
  });
}

function applyLook(mesh, on) {
  const mat = mesh.material;
  if (!on) {
    mat.color.setHex(ENAMEL);
    mat.metalness = 0.02;
    mat.roughness = 0.18;
    mat.clearcoat = 0.7;
    mat.emissive.setHex(0x000000);
    mat.envMapIntensity = 0.55;
    return;
  }
  if (style === 'iced') {
    mat.color.setHex(0xf4f1ea);
    mat.metalness = 0.55;
    mat.roughness = 0.08;
    mat.clearcoat = 1;
    mat.emissive.setHex(0x2a2410);
    mat.envMapIntensity = 1.1;
  } else if (style === 'window') {
    mat.color.setHex(GOLD_LIT);
    mat.metalness = 1;
    mat.roughness = 0.2;
    mat.clearcoat = 0.4;
    mat.emissive.setHex(0x1a1206);
    mat.envMapIntensity = 1.2;
  } else {
    mat.color.setHex(GOLD);
    mat.metalness = 1;
    mat.roughness = 0.16;
    mat.clearcoat = 0.35;
    mat.emissive.setHex(0x140e04);
    mat.envMapIntensity = 1.35;
  }
}

function syncLooks() {
  meshes.forEach((mesh, id) => applyLook(mesh, selected.has(id)));
}

function paint2d() {
  document.querySelectorAll('[data-tooth]').forEach((btn) => {
    btn.classList.toggle('is-on', selected.has(btn.dataset.tooth));
    btn.setAttribute('aria-pressed', selected.has(btn.dataset.tooth) ? 'true' : 'false');
  });
}

function paintQuote() {
  const q = P.quote([...selected]);
  const totalEl = document.getElementById('builderTotal');
  const detailEl = document.getElementById('builderDetail');
  const countEl = document.getElementById('builderCount');
  if (totalEl) totalEl.textContent = q.toothCount ? P.formatCad(q.total) : '0 $';
  if (countEl) {
    countEl.textContent = q.toothCount
      ? `${q.toothCount} dent${q.toothCount > 1 ? 's' : ''} · ${q.moldCount} moulage${q.moldCount > 1 ? 's' : ''}`
      : 'Tape une dent pour commencer';
  }
  if (detailEl) {
    if (!q.molds.length) {
      detailEl.textContent = 'Or 10k · premier dent 240 $ · chaque dent de plus sur le même moulage 150 $. Haut et bas = deux moulages.';
    } else {
      detailEl.innerHTML = q.molds.map((m) => {
        const extra = m.count > 1 ? ` = 240 $ + ${m.count - 1} × 150 $` : ' = 240 $';
        return `<span>${m.arch === 'haut' ? 'Haut' : 'Bas'} · ${m.count} dent${m.count > 1 ? 's' : ''}${extra} → <strong>${P.formatCad(m.price)}</strong></span>`;
      }).join('');
    }
  }
  const cfg = document.getElementById('config');
  const col = document.getElementById('collection');
  const karat = document.getElementById('karat');
  if (cfg && q.toothCount) cfg.value = P.summary(q);
  if (col && q.toothCount) col.value = q.moldCount > 1 ? 'set-complet' : 'piece';
  if (karat && q.toothCount) karat.value = '10k';
  document.querySelectorAll('[data-style]').forEach((btn) => {
    btn.classList.toggle('is-on', btn.dataset.style === style);
  });
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    const want = btn.dataset.preset.split(',');
    const match = want.length === selected.size && want.every((id) => selected.has(id));
    btn.classList.toggle('is-on', match);
  });
}

function toggle(id) {
  if (!P.LABELS[id]) return;
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  syncLooks();
  paint2d();
  paintQuote();
}

function setSelection(ids) {
  selected.clear();
  ids.forEach((id) => selected.add(id));
  syncLooks();
  paint2d();
  paintQuote();
}

function pick(event) {
  if (!renderer || !camera) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([...meshes.values()], true);
  return hits[0]?.object || null;
}

function bootScene(host) {
  canvas = host;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0c0b);
  camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  camera.position.set(0, 0.35, 5.6);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  canvas.appendChild(renderer.domElement);
  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2();

  const pmrem = new THREE.PMREMGenerator(renderer);
  envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envMap;

  scene.add(new THREE.HemisphereLight(0xffe8d6, 0x1a1010, 0.85));
  const key = new THREE.DirectionalLight(0xfff6e8, 1.65);
  key.position.set(2.2, 3.4, 4.2);
  key.castShadow = true;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb8c4ff, 0.35);
  fill.position.set(-3.2, 1.2, 1.4);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffc8a8, 0.4);
  rim.position.set(0.2, -1.4, -3);
  scene.add(rim);

  const cavity = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.72),
    new THREE.MeshPhysicalMaterial({ color: 0x3a151c, roughness: 0.9, metalness: 0 })
  );
  cavity.rotation.x = Math.PI;
  cavity.position.set(0, -0.15, -0.35);
  scene.add(cavity);

  const tongue = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 24, 18),
    new THREE.MeshPhysicalMaterial({
      color: 0xc45a68,
      roughness: 0.55,
      sheen: 0.4,
      sheenColor: new THREE.Color(0xff8a98),
    })
  );
  tongue.scale.set(1.15, 0.32, 1.7);
  tongue.position.set(0, -0.42, 0.15);
  scene.add(tongue);

  scene.add(gumMesh(true));
  scene.add(gumMesh(false));
  scene.add(lipMesh(true));
  scene.add(lipMesh(false));

  placeArch(P.UPPER, 0.28, 1.92, Math.PI * 0.8, Math.PI * 0.2, false);
  placeArch(P.LOWER, -0.38, 1.74, Math.PI * 0.78, Math.PI * 0.22, true);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = 3.6;
  controls.maxDistance = 8;
  controls.target.set(0, 0.05, 0.2);
  controls.maxPolarAngle = Math.PI * 0.62;
  controls.minPolarAngle = Math.PI * 0.32;

  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => {
    pointerDown = { x: e.clientX, y: e.clientY };
  });
  el.addEventListener('pointerup', (e) => {
    if (!pointerDown) return;
    const dx = e.clientX - pointerDown.x;
    const dy = e.clientY - pointerDown.y;
    pointerDown = null;
    if (dx * dx + dy * dy > 36) return;
    const hit = pick(e);
    const id = hit?.userData.id;
    if (id) toggle(id);
  });

  function resize() {
    const w = canvas.clientWidth || 640;
    const h = canvas.clientHeight || 420;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', resize);
  resize();

  function tick() {
    requestAnimationFrame(tick);
    controls.update();
    renderer.render(scene, camera);
  }
  tick();
  syncLooks();
}

function bindUi() {
  document.querySelectorAll('[data-tooth]').forEach((btn) => {
    btn.addEventListener('click', () => toggle(btn.dataset.tooth));
  });
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => setSelection(btn.dataset.preset.split(',').filter(Boolean)));
  });
  document.getElementById('builderClear')?.addEventListener('click', () => setSelection([]));
  document.querySelectorAll('[data-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      style = btn.dataset.style;
      syncLooks();
      paintQuote();
    });
  });
  document.getElementById('builderOrder')?.addEventListener('click', (e) => {
    e.preventDefault();
    paintQuote();
    document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
  });
}

bindUi();
paintQuote();
const host = document.getElementById('builderStage');
if (host) {
  try {
    bootScene(host);
  } catch (err) {
    host.classList.add('is-fallback');
    host.innerHTML = '<p class="builder-fallback">Aperçu 3D indisponible — utilise la grille de dents ci-dessous.</p>';
    console.warn(err);
  }
}
