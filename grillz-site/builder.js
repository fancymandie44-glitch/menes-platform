import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js';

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

const GOLD = 0xc9a84c;
const GOLD_LIT = 0xe8d5a3;
const TOOTH_IDLE = 0xf3efe6;
const GUM = 0x6b2c38;

function toothGeo() {
  const g = new THREE.BoxGeometry(0.42, 0.78, 0.36);
  g.translate(0, 0.12, 0);
  return g;
}

function placeArch(ids, y, radius, start, end, invertY) {
  ids.forEach((id, i) => {
    const t = ids.length === 1 ? 0.5 : i / (ids.length - 1);
    const a = start + (end - start) * t;
    const mesh = new THREE.Mesh(
      toothGeo(),
      new THREE.MeshStandardMaterial({
        color: TOOTH_IDLE,
        metalness: 0.15,
        roughness: 0.45,
      })
    );
    mesh.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius * 0.72);
    mesh.lookAt(0, y, 0);
    mesh.rotateY(Math.PI);
    if (invertY) mesh.rotateX(0.18);
    else mesh.rotateX(-0.12);
    mesh.userData.id = id;
    scene.add(mesh);
    meshes.set(id, mesh);
  });
}

function applyLook(mesh, on) {
  const mat = mesh.material;
  if (!on) {
    mat.color.setHex(TOOTH_IDLE);
    mat.metalness = 0.12;
    mat.roughness = 0.5;
    mat.emissive.setHex(0x000000);
    return;
  }
  if (style === 'iced') {
    mat.color.setHex(0xf7f4ee);
    mat.metalness = 0.85;
    mat.roughness = 0.12;
    mat.emissive.setHex(0x3a3010);
  } else if (style === 'window') {
    mat.color.setHex(GOLD_LIT);
    mat.metalness = 0.92;
    mat.roughness = 0.22;
    mat.emissive.setHex(0x1a1404);
  } else {
    mat.color.setHex(GOLD);
    mat.metalness = 0.95;
    mat.roughness = 0.18;
    mat.emissive.setHex(0x22180a);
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
  const hits = raycaster.intersectObjects([...meshes.values()], false);
  return hits[0]?.object || null;
}

function bootScene(host) {
  canvas = host;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0a0a);
  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40);
  camera.position.set(0, 1.4, 6.4);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  canvas.appendChild(renderer.domElement);
  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2();

  scene.add(new THREE.HemisphereLight(0xfff4d6, 0x1a1210, 1.15));
  const key = new THREE.DirectionalLight(0xfff1c9, 2.1);
  key.position.set(3.4, 5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x88a0ff, 0.45);
  rim.position.set(-4, 1, -2);
  scene.add(rim);

  const gum = new THREE.Mesh(
    new THREE.TorusGeometry(2.05, 0.22, 16, 48, Math.PI * 1.15),
    new THREE.MeshStandardMaterial({ color: GUM, roughness: 0.85, metalness: 0.05 })
  );
  gum.rotation.x = Math.PI / 2;
  gum.rotation.z = Math.PI * 0.425;
  gum.position.y = 0.35;
  scene.add(gum);
  const gumLow = gum.clone();
  gumLow.position.y = -0.55;
  gumLow.scale.y = 0.9;
  scene.add(gumLow);

  placeArch(P.UPPER, 0.55, 2.05, Math.PI * 0.82, Math.PI * 0.18, false);
  placeArch(P.LOWER, -0.72, 1.85, Math.PI * 0.8, Math.PI * 0.2, true);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = 4.2;
  controls.maxDistance = 9;
  controls.target.set(0, 0, 0);
  controls.maxPolarAngle = Math.PI * 0.62;
  controls.minPolarAngle = Math.PI * 0.28;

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
    if (hit?.userData.id) toggle(hit.userData.id);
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
