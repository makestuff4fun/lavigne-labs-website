// Stereo microscope bench: an orbitable 3D view of the setup, the chain from the
// chain designer under it, and what the two cameras see.
//
// One WebGL canvas lies behind the whole page; each view (the bench, the two eyes)
// is a rectangle of it, placed over its element in the layout.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'; // for a compressed export; an uncompressed one does not use it
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as O from './optics.js';
import { DEFAULT_HASH, chainFromHash, extractHash } from './chain-spec.js';
import { buildPlaceholders } from './placeholders.js';
import { buildTorch, FLAME_INNER } from './torch.js';
import { Rig, PLACEHOLDER_F, partNodesOf } from './placement.js';
import * as W from './worksetup.js';
import HANG from './chain-hanging-data.js';

const $ = (id) => document.getElementById(id);
// What went wrong, if anything: counted so a test can ask (?report=1 prints one PAGE-REPORT line).
const problems = [];
window.addEventListener('error', (e) => problems.push(String(e.message || e)));
window.addEventListener('unhandledrejection', (e) => problems.push(String(e.reason)));
{ const ce = console.error.bind(console); console.error = (...a) => { problems.push(a.map(String).join(' ')); ce(...a); }; }
const GROUND = 0x16181a;
const query = new URLSearchParams(location.search);
const qnum = (k, d) => { const v = parseFloat(query.get(k)); return Number.isFinite(v) ? v : d; };
const PART_NAMES = ['bench', 'stand', 'carriage', 'head', 'housing_solid', 'housing_cut', 'optics_overlay', 'viewer', 'cable', 'torch', 'fan', 'workholding', 'work', 'motor_focus'];
const OVERLAY_LAYER = 1; // drawn in the bench view only, never in the camera images
let WORK = W.SETUPS[W.SETUPS[query.get('work')] ? query.get('work') : W.DEFAULT_SETUP]; // how the work is held (worksetup.js): ?work=hanging or ?work=block
const LIFT = 20;              // how far the chain may be held above its rest, mm

const pickOf = (list, v, d) => (list.includes(v) ? v : d);
const state = {
  x: qnum('x', 0), y: qnum('y', 0), z: qnum('z', NaN), rot: qnum('rot', 0), // z: NaN = resting on its support
  obj: pickOf(O.OBJECTIVES.map((o) => o.id), query.get('obj'), '75-350'),
  hole: pickOf([0, 9, 8, 6], qnum('hole', 8), 8), // washer hole in mm; 0 = no washer
  lens: pickOf(O.LENSES, qnum('lens', 50), 50),
  cross: query.get('cross') === '1',
  ring: query.get('ring') !== '0',
  dof: query.get('dof') !== '0',
  housing: query.get('housing') === 'solid' ? 'solid' : 'cut',
  optics: query.get('optics') !== '0', viewer: query.get('viewer') !== '0', torch: query.get('torch') !== '0', fan: true, workholding: true,
  third: query.has('third') ? query.get('third') === '1' : WORK.id === 'hanging', // it holds the hanging chain; on the block it is in the way
  tray: query.get('tray') !== '0', pick: query.get('pick') !== '0', motor: query.get('motor') === '1',
  flame: query.get('flame') !== '0', heat: query.get('heat') !== '0',
  section: 72, selected: -1,
  hsEye: query.get('hseye') === 'R' ? 'R' : 'L', // which camera the headset view shows
};
// Clearance to 0.1 mm, always rounded toward the worse side, so a beam that only just
// clears never reads as more and a clipped one never as less.
const clearText = (b) => (b.clips ? `clipped by ${(Math.ceil(-b.clearance * 10 - 1e-9) / 10).toFixed(1)} mm` : `clear by ${(Math.floor(b.clearance * 10 + 1e-9) / 10).toFixed(1)} mm`);
const objective = () => O.OBJECTIVES.find((o) => o.id === state.obj);
state.zoom = pickOf([1, 1.5, 2, 3], qnum('zoom', 0), O.defaultZoom(state.lens));
let zoomSetByHand = query.has('zoom'); // since the last change of lens
const setup = () => ({ f: objective().f, lens: state.lens, zoom: state.zoom, hole: state.hole || Infinity });
const LENS_NOTE = { 50: 'Lens drawn to the seller’s drawing.', 75: 'Lens size is estimated, not yet measured.', 35: 'Lens size is an estimate.', 25: 'Lens size is an estimate.' };
const LIP = 'the beams hit the cell’s lip';
const washerName = () => (state.hole ? `${state.hole} mm hole` : 'no washer');

let renderer, scene, mainCam, controls, doc, rig, chainGroup, chainMesh = null, pageTorch, chain = null, shown = [];
let overlay, ringLights, roomLight, eyeTarget, post, postScene, postCam;
const eyeCams = { L: new THREE.Camera(), R: new THREE.Camera() };
const viewCam = new THREE.Camera(); // the camera every eye image is drawn with: moved and re-shaped per view
let tween = null, headF = PLACEHOLDER_F + 6; // the mounting plane's height (objective principal plane + the cell's pp), also while it travels
let parts = {};
let loadedWork = null; // the work setup whose model is shown
let model = null; // rig.model: what a change of objective or lens moves (placement.js)
let dirty = true;
const redraw = () => { dirty = true; };

// ---------- scene ----------

function init() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, alpha: true });
  } catch (err) {
    $('fail').hidden = false;
    $('fail').textContent = 'This browser could not start 3D graphics (WebGL), so nothing can be drawn. The numbers on the right are still correct.';
    return false;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.autoClear = false;

  scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.55;

  // The doc frame (mm, +Z up, +Y away from the user) under three's (Y up, -Z away).
  doc = new THREE.Group(); doc.name = 'doc-frame';
  doc.rotation.x = -Math.PI / 2;
  scene.add(doc);

  mainCam = new THREE.PerspectiveCamera(42, 1, 4, 20000);
  mainCam.layers.enable(OVERLAY_LAYER);
  controls = new OrbitControls(mainCam, $('main-view'));
  controls.enableDamping = true; controls.dampingFactor = 0.1;
  controls.zoomToCursor = true;
  controls.minDistance = 25; controls.maxDistance = 4000;
  controls.addEventListener('change', redraw);

  roomLight = new THREE.DirectionalLight(0xffffff, 0.9); // the room, so the bench reads with the ring light off
  roomLight.position.set(300, 900, 500);
  scene.add(roomLight);

  // Ring light: LEDs on a circle between the ring's ID 114 and OD 139, on its underside (36 under the mounting plane).
  ringLights = new THREE.Group(); ringLights.name = 'ring-light';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, led = new THREE.PointLight(0xfff3e2, 0.26, 0, 0);
    led.position.set(63.25 * Math.cos(a), 63.25 * Math.sin(a), 0);
    ringLights.add(led);
  }
  doc.add(ringLights);

  for (const k of ['L', 'R']) doc.add(eyeCams[k]);
  doc.add(viewCam);

  overlay = new THREE.Group(); overlay.name = 'page-optics';
  doc.add(overlay);
  rig = new Rig(scene, doc); // the lenses, washers and cable it draws are added to doc

  chainGroup = new THREE.Group(); chainGroup.name = 'chain';
  doc.add(chainGroup);
  pageTorch = buildTorch(); // its body is only shown when the model has no torch (placeholder boxes); its soft flame is always the one drawn
  doc.add(pageTorch.group);

  const ph = buildPlaceholders();
  doc.add(ph);
  const found = {};
  for (const c of ph.children) found[c.name] = c;
  adoptModel(found, 'z', 1, ph, null);
  initPost();
  return true;
}

// Take over a model's parts (placement.js remembers what a change of objective or lens moves).
function adoptModel(found, axis, k, root, partNodes) {
  parts = found;
  model = rig.adopt(found, axis, k, root, partNodes);
  const off = O.OBJECTIVES.filter((o) => model.marks[o.id] != null && Math.abs(model.marks[o.id] - O.carriageOffset(o, model.builtFor)) > 0.2);
  if (off.length) console.error('post marks disagree with optics.js: ' + off.map((o) => `${o.id} mark ${model.marks[o.id]}, expected ${O.carriageOffset(o, model.builtFor).toFixed(1)}`).join('; '));
  else if (Object.keys(model.marks).length) console.info('post marks agree with optics.js: ' + O.OBJECTIVES.map((o) => `${o.id} ${model.marks[o.id] ?? 'none'}`).join(', '));
  found.optics_overlay?.traverse((o) => o.layers.set(OVERLAY_LAYER));
  // The torch body is the model's (clearance-checked). The flame is the page's own soft one, put on
  // the model's nozzle, along the nozzle's axis as measured from its mesh (placement.js): the
  // model's flame meshes are made for Cycles and come out as a hard blue wedge here.
  const fl = pageTorch.flame;
  for (const o of model.torch?.flames || []) o.visible = false;
  if (!rig.attachFlame(fl, FLAME_INNER)) { pageTorch.group.add(fl); fl.scale.setScalar(1); fl.position.set(0, 0, 0); fl.rotation.set(0, 0, 0); } // on the nozzle, along the nozzle's own axis
  headF = O.mountZ(objective());
  applyObjective(false);
  applyVisibility();
  placeChain();
}

function applyVisibility() {
  const set = (name, on) => { if (parts[name]) parts[name].visible = on; };
  set('housing_cut', state.housing === 'cut');
  set('housing_solid', state.housing === 'solid');
  set('optics_overlay', false); // drawn for f = 250 only: the page draws its own, which follow the objective
  overlay.visible = state.optics && !tween;
  set('viewer', state.viewer);
  set('cable', state.viewer);   // the model's plugs and clips; the cable itself is re-run by placement.js
  if (model.modelCable) model.modelCable.visible = false;
  rig.cable.visible = state.viewer;
  // the model's torch when it has one (moved with the joint); else the page's own
  set('torch', state.torch && !!model.torch);
  for (const o of model.torch?.flames || []) o.visible = false;
  pageTorch.group.visible = state.torch && !model.torch;
  pageTorch.flame.visible = state.flame;
  if (model.tray) model.tray.visible = state.tray;
  for (const o of model.pick) o.visible = state.pick;
  set('motor_focus', state.motor);
  // a setup's model may have no tray, pick or motorised focus: then there is nothing to show or hide
  $('t-tray').parentElement.hidden = !model.tray; $('t-pick').parentElement.hidden = !model.pick.length; $('t-motor').parentElement.hidden = !parts.motor_focus;
  $('t-third').parentElement.hidden = !model.thirdHand.length;
  heat.on.value = state.heat ? 1 : 0;
  set('fan', state.fan);
  set('workholding', state.workholding);
  for (const o of model.thirdHand) o.visible = state.third;
  set('work', false);           // the page draws the chain itself (the same rings: chain-spec.js)
  placeChain();                // on the block the third hand parks over the chain: with it shown the chain stays put
  ringLights.visible = state.ring;
  redraw();
}

// fetch() for a served page (revalidated with the server, so a new export is picked up without
// defeating the cache); XMLHttpRequest as well, because fetch refuses file:// addresses
function getBytes(url) {
  return fetch(url, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
    .catch(() => new Promise((ok, fail) => {
      const x = new XMLHttpRequest();
      x.open('GET', url); x.responseType = 'arraybuffer';
      x.onload = () => (x.response && x.response.byteLength && (x.status === 200 || x.status === 0) ? ok(x.response) : fail(new Error(`status ${x.status}`)));
      x.onerror = () => fail(new Error('not reachable'));
      x.send();
    }));
}

function loadModel() {
  const status = $('model-status'), want = WORK, url = WORK.glb;
  const fallback = (why) => {
    if (want !== WORK) return;
    if (loadedWork && loadedWork !== WORK) { // the other setup's model did not arrive: stay with the one that is shown
      const failed = WORK.name;
      WORK = loadedWork;
      Object.assign(state, { x: 0, y: 0, z: NaN, rot: 0, selected: -1, third: WORK.id === 'hanging' });
      $('t-third').checked = state.third; pressed('work', WORK.id);
      applyVisibility();
      $('work-note').textContent = `The model for “${failed}” ${why}, so this setup is still shown.`;
      status.textContent = `The model for “${failed}” ${why}.`; status.classList.add('warn');
      return;
    }
    status.textContent = `The model (${url.replace('./', '')}) ${why}: showing plain boxes at the layout’s sizes instead.`;
    status.classList.add('warn');
    document.documentElement.dataset.model = 'placeholder';
    redraw();
  };
  const use = (gltf) => {
    if (want !== WORK) return; // the setup was switched again while this one loaded
    const root = gltf.scene;
    root.scale.setScalar(1000); // metres to mm; the glTF frame is already three's (x = X, y = Z, z = -Y)
    const found = {};
    for (const name of PART_NAMES) {
      const node = root.children.find((c) => c.name === name) || root.getObjectByName(name)
        || root.children.find((c) => c.name.startsWith(name));
      if (node) found[name] = node;
    }
    if (!Object.keys(found).length) return fallback('has none of the expected parts');
    root.traverse((o) => { if (o.isLight || o.isCamera) o.visible = false; });
    const old = doc.getObjectByName('placeholders');
    if (old) doc.remove(old);
    if (model?.root?.parent === scene) scene.remove(model.root); // the other setup's export
    pageTorch.group.add(pageTorch.flame);
    tween = null; rig.cellAt = null;
    scene.add(root);
    loadedWork = want;
    adoptModel(found, 'y', 0.001, root, partNodesOf(gltf));
    const missing = PART_NAMES.filter((n) => !found[n] && n !== 'work');
    status.textContent = missing.length ? `Model loaded; not in it: ${missing.join(', ')}.` : 'Model loaded.';
    status.classList.toggle('warn', missing.length > 0);
    document.documentElement.dataset.model = 'glb';
  };
  getBytes(url)
    .then((bytes) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(bytes, '', use, (err) => { console.error(err); fallback('could not be read'); }))
    .catch(() => fallback('was not found'));
}

// Camera position and target (three frame, mm). The bench view stands in front of the
// bench on the user's left, between the user and the scope, so the scope and the work
// are the subject; the fan (at +X) is behind the work and the user's head and headset
// are outside the frame (their hands at the work are not).
function lookAt(name) {
  const f = objective().f;
  const looks = {
    bench: [[-560, 470, -360], [0, 150, 0]], // from behind the bench on the left: the user faces the view, their arms do not hide the work
    head: [[265, headF + 64, 300], [55, headF + 8, 0]], // aimed right of the axis: room for the label
    work: [[45, 75, 105], [0, 0, 0]],
    torch: [[-34, 16, 30], [7, 7, 5]], // the torch's tip and flame from the side (for checking; no button)
  };
  const [p, t] = looks[name] || looks.bench;
  state.look = looks[name] ? name : 'bench';
  mainCam.position.set(...p); controls.target.set(...t); controls.update(); redraw();
}

// ---------- the objective: head height, eyes, light paths, beam footprints ----------

function textSprite(lines) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), font = '600 44px Archivo, system-ui, sans-serif';
  x.font = font;
  c.width = Math.ceil(Math.max(...lines.map((t) => x.measureText(t).width)) + 16); c.height = 64 * lines.length;
  x.font = font; x.textBaseline = 'middle'; // resizing a canvas resets its state
  lines.forEach((t, i) => {
    x.lineWidth = 8; x.strokeStyle = 'rgba(15,16,18,0.9)'; x.strokeText(t, 6, 32 + 64 * i);
    x.fillStyle = i % 2 ? '#e7e5df' : '#e9bd5c'; x.fillText(t, 6, 32 + 64 * i);
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
  const h = 0.024 * lines.length; // a fixed size on screen
  sp.center.set(0, 0.5); sp.scale.set(h * c.width / c.height, h, 1); sp.renderOrder = 10;
  return sp;
}

function buildOverlay() {
  overlay.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
  overlay.clear();
  const ob = objective(), s = setup(), f = ob.f, b = O.beam(ob, s);
  const GOLD = 0xe9bd5c, state3 = b.clips ? 0xff5a3c : b.clearance < 1 ? 0xffa23c : 0x7fd08a;
  const V = (p) => new THREE.Vector3(...p);
  const line = (pts, color, opacity = 1, loop = false) => {
    const g = new THREE.BufferGeometry().setFromPoints(pts.map(V));
    return new (loop ? THREE.LineLoop : THREE.Line)(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
  };
  const circle = (r, cx, z, n = 96) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(i / n * 2 * Math.PI), r * Math.sin(i / n * 2 * Math.PI), z]);
  const fill = (pts2, z, color, opacity) => {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts2.map(([x, y]) => new THREE.Vector2(x, y)))),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
    m.position.z = z; return m;
  };

  for (const side of [-1, 1]) {
    const x = side * 30, a = b.aperture / 2, top = O.mountZ(ob) + O.sensorAboveMount(state.lens); // up to the sensor plane
    overlay.add(line([[0, 0, 0], [x, 0, f], [x, 0, top]], GOLD));                                   // chief ray
    for (const e of [-a, a]) overlay.add(line([[0, 0, 0], [x + e, 0, f], [x + e, 0, f + b.stop]], GOLD, 0.45)); // edges of the bundle, up to the washer
    // footprint of this camera's light on the objective: the aperture disc swept over the field's spread
    const n = 96, fp = Array.from({ length: n }, (_, i) => {
      const t = i / n * 2 * Math.PI, cx = Math.cos(t), cy = Math.sin(t);
      return [x + Math.sign(cx) * b.shift[0] + a * cx, Math.sign(cy) * b.shift[1] + a * cy];
    });
    overlay.add(fill(fp, f + 0.4, state3, 0.42), line(fp.map(([px, py]) => [px, py, f + 0.45]), state3, 1, true));
  }
  // the objective: its full diameter and, inside it, the clear aperture the beams must stay within
  overlay.add(
    fill(circle(ob.dia / 2, 0, 0).map(([x, y]) => [x, y]), f + 0.2, 0x9fd0ff, 0.13),
    line(circle(ob.dia / 2, 0, f + 0.3), 0x9fd0ff, 0.9, true),
    line(circle(b.clearR, 0, f + 0.3), b.clips ? 0xff5a3c : 0x9fd0ff, 0.9, true),
  );
  // one label beside the objective: the objective and its clearance, then the lenses and where their size comes from
  const lb = O.LENS_BODY[state.lens];
  const label = textSprite([`Ø ${ob.dia} mm objective, f = ${ob.f}`, b.clips ? `${LIP}: ${clearText(b)}` : `beams ${clearText(b)}`,
    `${state.lens} mm lenses, Ø ${lb.front} × ${lb.len} mm`,
    lb.source === 'drawing' ? 'to the seller’s drawing' : 'estimated, to be measured']);
  label.position.set(44, 0, f + 14); // the same place for every objective, so it stays inside the head view
  overlay.add(label);

  // the field at the work plane: what the sensor sees, and inside it what the app shows at this zoom
  const whole = O.field({ ...s, zoom: 1 }), shown = O.field(s);
  const rect = (w, h, z) => [[-w / 2, -h / 2, z], [w / 2, -h / 2, z], [w / 2, h / 2, z], [-w / 2, h / 2, z]];
  overlay.add(line(rect(whole.w, whole.h, 0.05), GOLD, 0.5, true), line(rect(shown.w, shown.h, 0.06), GOLD, 1, true),
    fill(rect(shown.w, shown.h, 0).map(([x, y]) => [x, y]), 0.04, GOLD, 0.14));
  for (const side of [-1, 1]) for (const [cx, cy] of [[-1, 1], [1, -1]]) overlay.add(line([[cx * whole.w / 2, cy * whole.h / 2, 0], [side * 30, 0, f]], GOLD, 0.25));

  overlay.traverse((o) => o.layers.set(OVERLAY_LAYER));
}

// A change of objective, lens or washer. The optics (the two images, the numbers) change at
// once; with `animate` the head then travels to its new mark and the cells are swapped, one
// move at a time, along a path nothing is in the way of (placement.js planSwap).
function applyObjective(animate = false) {
  for (const [k, side] of [['L', -1], ['R', 1]]) eyeCams[k].position.set(...O.eyePosition(side, setup()));
  const mzTo = rig.configure({ obj: state.obj, lens: state.lens, hole: state.hole });
  if (tween) { rig.cellAt = null; rig.placeHead(tween.plan.at(1).mz); } // finish a swap that was under way
  const plan = rig.swapTo(state.obj, mzTo);
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (animate && !reduce && plan.duration > 0) tween = { plan, t0: performance.now(), mzTo };
  else { const moved = Math.abs(mzTo - headF) > 0.5; tween = null; placeHead(mzTo); if (moved && state.look === 'head') lookAt('head'); }
  setEyeProjection();
  overlay.visible = state.optics && !tween;
}
function placeHead(mz) {
  headF = mz;
  rig.placeHead(mz);
  ringLights.position.z = mz - 36;
  redraw();
}

// ---------- the chain ----------

function buildChain(hash, note) {
  let next;
  try { next = chainFromHash(hash, state.section); } catch (err) { console.error(err); return false; }
  chain = next; chain.hash = hash;
  state.selected = -1;
  $('b-unselect').hidden = true;
  if (note != null) { $('link-note').textContent = note; $('link-note').classList.remove('bad'); }
  if (model) placeChain();
  return true;
}

// The rings drawn: one torus per ring (the chain designer's ring: its mean radius swept by the
// wire, in its metal). `rings` are { c, n } in the chain group's frame.
function showRings(rings) {
  const d = chain.d, WD = d.WD, Rc = (d.ID + WD) / 2;
  if (!chainMesh || chainMesh.count !== rings.length || chainMesh.userData.key !== `${Rc}|${WD}|${d.metal.id}`) {
    if (chainMesh) { chainGroup.remove(chainMesh); chainMesh.geometry.dispose(); chainMesh.material.dispose(); }
    const detail = rings.length > 150 ? [14, 56] : [20, 96];
    const metal = new THREE.MeshStandardMaterial({ color: d.metal.color, metalness: 1, roughness: d.metal.rough, envMapIntensity: 1.15 });
    heatGlow(metal);
    chainMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(Rc, WD / 2, ...detail), metal, rings.length);
    chainMesh.userData.key = `${Rc}|${WD}|${d.metal.id}`;
    chainMesh.frustumCulled = false;
    chainGroup.add(chainMesh);
  }
  const zAxis = new THREE.Vector3(0, 0, 1), n = new THREE.Vector3(), pos = new THREE.Vector3();
  const q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  rings.forEach((r, i) => { pos.set(...r.c); n.set(...r.n).normalize(); q.setFromUnitVectors(zAxis, n); chainMesh.setMatrixAt(i, m.compose(pos, q, one)); });
  chainMesh.instanceMatrix.needsUpdate = true;
  chainMesh.computeBoundingSphere();
  shown = rings;
}

function chainNote() {
  const d = chain.d, sizes = `<b>${chain.weaveName} in ${d.metal.name}.</b> Wire ${d.WD.toFixed(2)} mm, rings ${d.ID.toFixed(2)} mm inside and ${d.OD.toFixed(2)} mm outside, ${d.width.toFixed(1)} mm across. `;
  if (WORK.id === 'hanging') {
    const hang = shown.filter((r) => r.part === 'hanging').length;
    return sizes + `All ${shown.length} rings are drawn at true size: ${hang} hang ${(HANG.plumbLineMm + HANG.bendMm).toFixed(0)} mm from the tweezers and ${shown.length - hang} lie coiled on the block (the clasp is left out). `
      + 'The hanging shape is not a simulation of a real chain: the chain designer’s stiff weave is laid along a straight plumb line, a short bend and a flat spiral, so the rings do not swing, sag or settle.';
  }
  return sizes + `The whole chain is ${d.rings} rings, ${d.lengthMm.toFixed(0)} mm` + (d.clasp.length ? ` with its ${d.clasp.length.toFixed(1)} mm clasp` : '')
    + `. Under the scope: a cut section of ${chain.rings.length} rings, ${chain.sectionMm.toFixed(0)} mm, at true size.`;
}

// Soldering heat: the metal glows a dull orange at the joint, fading over a few mm.
// Added to the chain designer's metal as emitted light, by distance from the joint.
const heat = { at: { value: new THREE.Vector3() }, on: { value: 1 } };
function heatGlow(material) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.heatAt = heat.at; sh.uniforms.heatOn = heat.on;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHeatPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 heatPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          heatPos = instanceMatrix * heatPos;
        #endif
        vHeatPos = (modelMatrix * heatPos).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHeatPos;\nuniform vec3 heatAt;\nuniform float heatOn;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float heatD = distance(vHeatPos, heatAt);
        float heatT = heatOn * exp(-heatD * heatD / 22.0);       // 1 at the joint, 0.1 at 7 mm
        totalEmissiveRadiance += mix(vec3(0.45, 0.02, 0.0), vec3(1.0, 0.16, 0.01), heatT) * heatT * 0.9;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.95, 0.42, 0.22), heatT); // hot metal reflects redder and duller`);
  };
}

// Where the chain is. The work setup (worksetup.js) says where it rests and how far it may go:
// on the block it cannot be pushed off the edge or down into it. With the third hand shown, which
// parks its tweezers just over the joint, the chain stays at rest.
function chainSupport() { return model?.block || { min: [-70, -50, -25], max: [70, 50, model?.blockTop ?? -5] }; }
function placeChain() {
  if (!chain || !model) return;
  const hanging = WORK.id === 'hanging';
  for (const id of ['row-x', 'row-y', 'row-section']) $(id).hidden = hanging;
  $('b-rest').hidden = hanging;
  const top = hanging ? placeChainHanging() : placeChainOnBlock();
  pageTorch.group.position.set(...top);
  doc.updateMatrixWorld(true);
  heat.at.value.set(...top).applyMatrix4(doc.matrixWorld);
  $('chain-spec').innerHTML = chainNote();
  redraw(); readouts();
}

// The hanging chain: the tweezers hold the joint at the work point. It can be lifted and lowered
// with the third hand (to see the focus change) and the hanging run turned about the plumb line.
function placeChainHanging() {
  const d = chain.d, Rc = (d.ID + d.WD) / 2, a = WORK.clamp({ lift: state.z, turn: state.rot });
  Object.assign(state, { x: 0, y: 0, z: a.lift, rot: a.turn });
  showRings(W.hangingRings(HANG, a));
  chainGroup.position.set(0, 0, 0); chainGroup.rotation.z = 0;
  const j = WORK.joint(shown, Rc, d.WD / 2, a.lift, state.selected);
  if (!j.picked) state.selected = -1;
  $('b-unselect').hidden = state.selected < 0;
  chain.joint = j.ring;
  rig.placeGrip(a.lift);
  rig.placeTorch(j.top); // the model aims its torch at the work point
  for (const [id, [lo, hi]] of [['s-z', WORK.limits.lift], ['s-rot', WORK.limits.turn]]) { $(id).min = lo; $(id).max = hi; $(id).disabled = false; }
  $('chain-limits').textContent = `${WORK.note} The height slider lifts the tweezers and the chain up to ${WORK.limits.lift[1]} mm and lowers them ${-WORK.limits.lift[0]} mm (lower, the bend would press into the block); the turn slider turns the hanging run ${WORK.limits.turn[1]}° either way about the plumb line. The coil stays where it is. The solder tray is kept 25 mm from the flame, which puts it just outside the cameras’ field on purpose: in the headset it is seen through passthrough, not in the camera images.`
    + (j.dropped ? ` That ring is out of the torch’s reach (it can follow a ring down to ${WORK.reachBelowJoint} mm below the joint; lower, its nozzle would touch the rings above), so it stays on the joint.` : '');
  return j.top;
}

function placeChainOnBlock() {
  const support = chainSupport(), rest = WORK.restPose(chain, support), locked = state.third && model.thirdHand.length > 0;
  if (!Number.isFinite(state.z)) state.z = rest.z;
  $('s-rot').min = -180; $('s-rot').max = 180;
  const j0 = W.jointOf(chain, rest).top;
  const got = WORK.resolve(chain, support, state, { lift: LIFT, locked, selected: state.selected, jointMaxX: rig.jointMaxX(j0) });
  const at = got.pose;
  Object.assign(state, { x: +at.x.toFixed(2), y: +at.y.toFixed(2), z: +at.z.toFixed(2), rot: at.rot, selected: got.selected });
  $('b-unselect').hidden = state.selected < 0;
  const lim = WORK.limits(chain, support, state.rot, LIFT);
  for (const [id, [lo, hi]] of [['s-x', lim.x], ['s-y', lim.y], ['s-z', lim.z]]) { $(id).min = lo.toFixed(1); $(id).max = hi.toFixed(1); $(id).disabled = locked || hi - lo < 0.05; }
  $('s-rot').disabled = locked;
  $('chain-limits').textContent = locked ? 'The third hand is parked just over the joint, so the chain is held where it is. Hide the third hand to move it.'
    : `${WORK.note} Here it can go ${(lim.x[1] - lim.x[0]).toFixed(0)} mm left to right, ${(lim.y[1] - lim.y[0]).toFixed(0)} mm near to far, and be lifted ${LIFT} mm.`
      + (got.dropped ? ' That ring is out of the torch’s reach (the fan is in the way), so the joint stays at the work point.' : got.slid > 0.05 ? ` The chain was slid ${got.slid.toFixed(0)} mm left so the torch can reach the joint without touching the fan.` : '');
  showRings(chain.rings);
  chainGroup.position.set(state.x, state.y, state.z);
  chainGroup.rotation.z = state.rot * Math.PI / 180;
  // the joint, and the torch on it: the model's torch is moved bodily from where the model aims it
  const j = got.joint;
  chain.joint = j.ring;
  rig.placeTorch(j.top.map((v, k) => v - j0[k]));
  return j.top;
}

function select(i) {
  state.selected = i >= 0 && chain && i < shown.length ? i : -1;
  placeChain();
}

// Switch how the work is held: the matching export is loaded and the chain laid out for it.
function setWork(id, load = true) {
  if (!W.SETUPS[id] || WORK.id === id) return;
  WORK = W.SETUPS[id];
  Object.assign(state, { x: 0, y: 0, z: NaN, rot: 0, selected: -1, third: id === 'hanging' });
  $('t-third').checked = state.third;
  pressed('work', id);
  $('work-note').textContent = '';
  if (id === 'hanging' && chain && chain.hash !== HANG.hash) { buildChain(HANG.hash, null); $('work-note').textContent = 'The hanging setup shows the default chain (Byzantine, 18k), not the one that was loaded.'; history.replaceState(null, '', location.pathname + location.search); }
  if (load) loadModel();
}

function chainFromAddress(first) {
  const got = extractHash(location.hash);
  if (got?.hash && got.hash !== HANG.hash && WORK.id === 'hanging') { // the hanging rings exist for the default chain only
    setWork('block', false);
    $('work-note').textContent = 'Another chain can only be shown lying on the block.';
  }
  if (got?.section) { state.section = Math.min(160, Math.max(30, got.section)); $('s-section').value = state.section; $('o-section').textContent = `${state.section} mm`; }
  if (got?.hash) {
    if (buildChain(got.hash, 'Showing the chain from this page’s address.')) return;
    $('link-note').textContent = 'The chain in this page’s address could not be read, so the default chain (Byzantine, 18k) is shown.';
    $('link-note').classList.add('bad');
  }
  buildChain(DEFAULT_HASH, first ? 'Showing the default chain (Byzantine, 18k).' : null);
}

// ---------- the two eyes ----------

function setEyeProjection() {
  const s = setup();
  for (const [k, side] of [['L', -1], ['R', 1]]) {
    const cam = eyeCams[k];
    cam.projectionMatrix.fromArray(O.projectionMatrix(side, s));
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  buildOverlay();
  redraw(); readouts();
}

function initPost() {
  eyeTarget = new THREE.WebGLRenderTarget(16, 10, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(16, 10) });
  postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // Depth-of-field: each pixel gathers a disc whose radius follows the blur circle
  // of its own depth, and also takes in nearer, more blurred neighbours.
  post = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: eyeTarget.texture }, tDepth: { value: eyeTarget.depthTexture },
      near: { value: 100 }, far: { value: 400 }, focus: { value: 250 }, halfDof: { value: 2.5 },
      radiusPerMm: { value: 0 }, reach: { value: 0 }, aspect: { value: 1.6 }, dof: { value: 1 },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D tColor; uniform sampler2D tDepth;
      uniform float near, far, focus, halfDof, radiusPerMm, reach, aspect, dof;
      varying vec2 vUv;
      const int TAPS = 56;
      float distanceAt(vec2 uv) {
        float ndc = texture2D(tDepth, uv).x * 2.0 - 1.0;
        return 2.0 * near * far / ((far + near) - ndc * (far - near));
      }
      // in image heights; the same soft knee at half the depth of field as optics.js blurMm
      float blurRadius(float dist) {
        float dz = dist - focus;
        return min(radiusPerMm * (sqrt(dz * dz + halfDof * halfDof) - halfDof), 0.12);
      }
      void main() {
        vec3 col = texture2D(tColor, vUv).rgb;
        float dC = distanceAt(vUv), rC = blurRadius(dC);
        float R = max(rC, reach);
        if (dof > 0.5 && R > 0.0008) {
          float spin = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
          vec3 acc = col; float wsum = 1.0;
          for (int i = 0; i < TAPS; i++) {
            float fi = float(i) + 0.5, rr = sqrt(fi / float(TAPS)) * R, a = fi * 2.39996323 + spin;
            vec2 uv = vUv + vec2(cos(a) / aspect, sin(a)) * rr;
            float dS = distanceAt(uv), rS = blurRadius(dS);
            // this pixel's own blur reaches the tap, or the tap is nearer the lens and its blur reaches here
            float w = max(step(rr, rC), step(rr, rS) * step(dS, dC - 0.3));
            acc += min(texture2D(tColor, uv).rgb, vec3(2.5)) * w; wsum += w; // a glint must not turn a blurred area into sparkle
          }
          col = acc / wsum;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false,
  });
  postScene = new THREE.Scene();
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post));
}

// ---------- drawing ----------

function rectOf(el) {
  const r = el.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  const x0 = Math.max(0, Math.round(r.left)), x1 = Math.min(W, Math.round(r.right));
  const y0 = Math.max(0, Math.round(r.top)), y1 = Math.min(H, Math.round(r.bottom));
  return { x: Math.round(r.left), y: Math.round(H - r.bottom), w: Math.round(r.width), h: Math.round(r.height),
    sx: x0, sy: H - y1, sw: x1 - x0, sh: y1 - y0, seen: x1 > x0 && y1 > y0 };
}

function draw() {
  const W = window.innerWidth, H = window.innerHeight, pr = renderer.getPixelRatio();
  const cv = renderer.domElement;
  if (cv.width !== Math.floor(W * pr) || cv.height !== Math.floor(H * pr)) renderer.setSize(W, H, false);

  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, W, H);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.setScissorTest(true);
  renderer.setClearColor(GROUND, 1);

  const m = rectOf($('main-view'));
  if (m.seen) {
    mainCam.aspect = m.w / m.h; mainCam.updateProjectionMatrix();
    renderer.setViewport(m.x, m.y, m.w, m.h); renderer.setScissor(m.sx, m.sy, m.sw, m.sh);
    renderer.clear();
    renderer.render(scene, mainCam);
  }

  // left camera on the left, unless swapped for cross-eye viewing
  const order = state.cross ? ['R', 'L'] : ['L', 'R'], s = setup();
  drawEye($('eye-a'), order[0], s, pr);
  drawEye($('eye-b'), order[1], s, pr);
  $('tag-a').textContent = state.cross ? 'Right camera' : 'Left camera';
  $('tag-b').textContent = state.cross ? 'Left camera' : 'Right camera';

  // the headset view: black out to 110 x 100 degrees, with the whole camera frame (the app's digital zoom applied) in the middle
  const hv = rectOf($('hs-view'));
  if (hv.seen) {
    renderer.setViewport(hv.x, hv.y, hv.w, hv.h); renderer.setScissor(hv.sx, hv.sy, hv.sw, hv.sh);
    renderer.setClearColor(0x050506, 1); renderer.clear();
    drawEye($('hs-frame'), state.hsEye, s, pr);
  }
  // the same joint at the three steps, left camera, no digital zoom
  for (const p of O.PRESETS) { const el = $(`strip-${p.id}`); if (el) drawEye(el, 'L', O.presetSetup(p), pr); }
}

// One camera's image into the rectangle of `el`, for any setup: the eye at (-30 or +30, 0, f),
// its off-axis frustum, then the focus blur for that setup's aperture.
function drawEye(el, which, s, pr) {
  const r = rectOf(el);
  if (!r.seen) return;
  const side = which === 'L' ? -1 : 1, f = O.field(s), cl = O.clip(s), u = post.uniforms;
  viewCam.position.set(...O.eyePosition(side, s));
  viewCam.projectionMatrix.fromArray(O.projectionMatrix(side, s));
  viewCam.projectionMatrixInverse.copy(viewCam.projectionMatrix).invert();
  u.near.value = cl.near; u.far.value = cl.far; u.focus.value = s.f;
  u.halfDof.value = O.depthOfFieldMm(s) / 2;
  u.radiusPerMm.value = (O.pupilMm(s) / s.f) / 2 / f.h; // blur radius, in image heights, per mm of defocus
  // how far the most out-of-focus thing near the work can smear over its surroundings
  const top = WORK.id === 'hanging' ? 62 : Math.abs(state.z) + (chain ? chain.d.height / 2 : 0); // the hanging run goes 60 mm down from the focus plane
  u.reach.value = Math.min(0.12, O.blurMm(top, s) / 2 / f.h);
  u.dof.value = state.dof ? 1 : 0;
  const tw = Math.max(2, Math.round(r.w * pr)), th = Math.max(2, Math.round(r.h * pr));
  if (eyeTarget.width !== tw || eyeTarget.height !== th) eyeTarget.setSize(tw, th);
  renderer.setRenderTarget(eyeTarget);
  renderer.setClearColor(0x0b0c0d, 1);
  renderer.clear();
  renderer.render(scene, viewCam);
  renderer.setRenderTarget(null);
  u.aspect.value = r.w / r.h;
  renderer.setViewport(r.x, r.y, r.w, r.h); renderer.setScissor(r.sx, r.sy, r.sw, r.sh);
  renderer.render(postScene, postCam);
}

function frame() {
  requestAnimationFrame(frame);
  controls.update();
  if (tween) { // a swap under way: the head travelling, cells on their way
    const u = Math.min(1, (performance.now() - tween.t0) / tween.plan.duration), pose = tween.plan.at(u);
    rig.cellAt = u < 1 ? pose.cells : null;
    placeHead(u < 1 ? pose.mz : tween.mzTo);
    if (u >= 1) { tween = null; overlay.visible = state.optics; if (state.look === 'head') lookAt('head'); readouts(); }
    dirty = true;
  }
  if (!dirty) return;
  dirty = false;
  draw();
}

// ---------- numbers ----------

function readouts() {
  if (!chain) return;
  const s = setup(), ob = objective(), f = O.field(s), b = O.beam(ob, s), dofMm = O.depthOfFieldMm(s);
  $('r-pos').textContent = `${state.x.toFixed(1)}, ${state.y.toFixed(1)}, ${state.z.toFixed(1)} mm`;
  const out = Math.abs(state.z) - dofMm / 2; // the joint (hanging) or the chain's centre line (lying) against the focus plane, Z = 0
  $('r-pos-label').textContent = WORK.id === 'hanging' ? 'Joint' : 'Chain centre';
  $('r-focus').textContent = out <= 1e-9 ? 'in focus' : `${out.toFixed(1)} mm out of the sharp zone`;
  $('r-focus').classList.toggle('off', out > 1e-9);
  $('r-mag').textContent = `${f.mag.toFixed(3)}×` + (state.zoom > 1 ? `, ${state.zoom}× digital` : '');
  $('r-field').textContent = `${f.w.toFixed(1)} × ${f.h.toFixed(1)} mm`;
  $('r-conv').textContent = `${O.convergenceDeg(s.f).toFixed(1)}°`;
  $('r-dof').textContent = `${dofMm.toFixed(1)} mm`;
  $('r-ap').textContent = `${O.pupilMm(s).toFixed(1)} mm, f/${O.fNumber(s).toFixed(1)}`;
  $('lens-note').textContent = LENS_NOTE[state.lens];
  // washers this objective cannot do without: the button itself warns
  document.querySelectorAll('[data-hole]').forEach((el) => {
    const hb = O.beam(ob, { ...s, hole: Number(el.dataset.hole) || Infinity });
    el.classList.toggle('warn', hb.clips);
    el.title = hb.clips ? `With ${Number(el.dataset.hole) ? 'this washer' : 'no washer'} ${LIP} (${clearText(hb)}).` : '';
  });
  $('r-wd').textContent = `${s.f} mm`;
  $('r-clear').textContent = clearText(b) + (b.clips ? `: ${LIP}` : ' per side');
  $('r-clear').classList.toggle('off', b.clips);
  $('r-clear').classList.toggle('tight', !b.clips && b.clearance < 1);
  const smaller = [9, 8, 6].find((h) => h < O.pupilMm(s) - 1e-9); // the next washer down
  const beamText = `Each camera’s beam is ${b.aperture.toFixed(1)} mm wide (${washerName()}) and reaches ${b.needR.toFixed(1)} mm from the lens’s axis; `
    + `the Ø ${ob.dia} objective is clear to ${b.clearR.toFixed(1)} mm. The washer sits on the lens front, ${b.stop.toFixed(1)} mm above this cell’s principal plane.`;
  $('beam-note').textContent = (b.clips ? `${LIP[0].toUpperCase() + LIP.slice(1)} (${clearText(b)}): the outer edge of each image goes dark and soft. Fit a washer with a smaller hole, or use a 100 mm objective. `
    : b.clearance < 1 ? `The beams clear the objective by only ${b.clearance.toFixed(2)} mm: any centring error clips them. ${ob.dia < 100 ? (smaller ? `A${smaller === 8 ? 'n' : ''} ${smaller} mm hole or the 100 mm objective gives margin. ` : 'The 100 mm objective gives margin. ') : ''}` : '') + beamText
    + (model.postNote ? ' ' + model.postNote : '')
    + (model.cells.find((c) => c.id === state.obj)?.standIn ? ` The model has no cell for the Ø ${ob.dia} f ${ob.f} objective yet: the ${model.cells.find((c) => c.id === state.obj).source.replace('-', ' mm f ')} cell is shown on the mount in its place.` : '');
  $('beam-note').classList.toggle('bad', b.clips);
  // which preset this is, if any
  const active = O.PRESETS.find((p) => p.lens === state.lens && p.obj === state.obj && p.hole === (state.hole || Infinity));
  document.querySelectorAll('[data-preset]').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.preset === active?.id)));
  $('preset-state').textContent = active ? `${active.name}: ${active.lens} mm lenses, Ø ${ob.dia} f ${ob.f} objective, ${active.hole} mm washers, head at mark ${ob.step || 'A'}.` : 'Custom: not one of the steps.';
  $('preset-state').classList.toggle('custom', !active);
  // how big the chain looks in the headset
  const deg = O.apparentDeg(chain.seenMm, s), fd = O.frameDeg(), dist = O.nakedEyeDistanceMm(chain.seenMm, deg);
  $('hs-size').innerHTML = `The chain (${chain.seenMm.toFixed(1)} mm across, seen from above) looks <b>${deg.toFixed(0)}° wide</b> in the headset`
    + `${deg > O.HEADSET_FIELD_DEG[0] ? ', wider than the headset can show' : ''}: the same as holding it <b>${(dist / 10).toFixed(1)} cm from a naked eye</b>, `
    + `${(250 / dist).toFixed(0)} times closer than a 25 cm reading distance. The whole camera frame is ${fd[0].toFixed(0)}° wide`
    + `${state.zoom > 1 ? `; at ${state.zoom}× digital zoom only its middle ${(fd[0] / state.zoom).toFixed(0)}° of scene is kept` : ''}.`;
  for (const p of O.PRESETS.filter((x) => x.id !== 'find')) {
    const ps = O.presetSetup(p), pf = O.field(ps), po = O.OBJECTIVES.find((o) => o.id === p.obj), pb = O.beam(po, ps);
    $(`cap-${p.id}`).innerHTML = `<b>${p.name}</b> Ø ${po.dia}, f ${po.f} · ${pf.mag.toFixed(3)}×<br>field ${pf.w.toFixed(1)} × ${pf.h.toFixed(1)} mm<br>convergence ${O.convergenceDeg(ps.f).toFixed(1)}°<br>`
      + `depth of field ${O.depthOfFieldMm(ps).toFixed(1)} mm<br>beams ${clearText(pb)}<br>chain ${O.apparentDeg(chain.seenMm, ps).toFixed(0)}° wide in the headset`;
    $(`strip-${p.id}`).parentElement.classList.toggle('on', active?.id === p.id);
  }
  $('o-x').textContent = `${state.x.toFixed(1)} mm`; $('o-y').textContent = `${state.y.toFixed(1)} mm`;
  $('o-z').textContent = `${state.z.toFixed(1)} mm`; $('o-rot').textContent = `${state.rot.toFixed(0)}°`;
  $('s-x').value = state.x; $('s-y').value = state.y; $('s-z').value = state.z; $('s-rot').value = state.rot;
}

// The same checks as the self-test, on the real three.js cameras the page renders with.
function cameraSelfTest() {
  doc.updateMatrixWorld(true);
  const f = O.field(setup()), v = new THREE.Vector3();
  const ndc = (cam, p) => { cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); return doc.localToWorld(v.set(...p)).project(cam).clone(); };
  let worst = 0;
  for (const cam of [eyeCams.L, eyeCams.R]) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const p = ndc(cam, [sx * f.w / 2, sy * f.h / 2, 0]);
    worst = Math.max(worst, Math.abs(p.x - sx) / 2, Math.abs(p.y - sy) / 2);
  }
  const l = ndc(eyeCams.L, [0, 0, 5]).x, r = ndc(eyeCams.R, [0, 0, 5]).x;
  const ok = worst < 0.005 && l > 0 && r < 0;
  console[ok ? 'info' : 'error'](`camera self-test ${ok ? 'passed' : 'FAILED'} (${state.obj}, ${state.zoom}x): field corners land within ${(worst * 100).toFixed(4)}% of the image corners (limit 0.5%); `
    + `a point at Z=+5 sits at x=${l.toFixed(4)} in the left image and ${r.toFixed(4)} in the right`);
  document.documentElement.dataset.cameraTest = ok ? 'passed' : 'failed';
  return ok;
}

// ---------- controls ----------

function pressed(attr, value) {
  document.querySelectorAll(`[data-${attr}]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[attr] === String(value))));
}

function wire() {
  const slider = (id, key) => $(id).addEventListener('input', (e) => { state[key] = parseFloat(e.target.value); placeChain(); });
  slider('s-x', 'x'); slider('s-y', 'y'); slider('s-z', 'z'); slider('s-rot', 'rot');
  $('b-reset').addEventListener('click', () => { state.x = state.y = state.rot = 0; state.z = NaN; state.selected = -1; placeChain(); });
  document.querySelectorAll('[data-work]').forEach((b) => b.addEventListener('click', () => setWork(b.dataset.work)));
  pressed('work', WORK.id);
  $('b-rest').addEventListener('click', () => { state.z = NaN; placeChain(); });
  $('b-unselect').addEventListener('click', () => select(-1));
  $('s-section').addEventListener('input', (e) => { state.section = parseFloat(e.target.value); $('o-section').textContent = `${state.section} mm`; buildChain(chain.hash, null); });

  const seg = (attr, key, parse, after) => document.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener('click', () => {
    state[key] = parse(b.dataset[attr]); pressed(attr, state[key]); after();
  }));
  seg('obj', 'obj', String, () => { applyObjective(true); cameraSelfTest(); });
  seg('zoom', 'zoom', Number, () => { zoomSetByHand = true; setEyeProjection(); });
  // A new lens brings its own default zoom (1.5x for the 75 mm, 2x for the others), unless
  // the zoom was set by hand since the last lens change: then that choice is kept, once.
  seg('lens', 'lens', Number, () => {
    if (!zoomSetByHand) { state.zoom = O.defaultZoom(state.lens); pressed('zoom', state.zoom); }
    zoomSetByHand = false;
    applyObjective(false);
  });
  seg('hole', 'hole', Number, () => applyObjective(false));
  seg('hseye', 'hsEye', String, redraw);
  pressed('hseye', state.hsEye);
  const usePreset = (id) => {
    const p = O.PRESETS.find((x) => x.id === id);
    if (!p) return;
    state.lens = p.lens; state.obj = p.obj; state.hole = p.hole;
    pressed('lens', state.lens); pressed('obj', state.obj); pressed('hole', state.hole);
    applyObjective(true); cameraSelfTest();
  };
  document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => usePreset(b.dataset.preset)));
  document.querySelectorAll('[data-strip]').forEach((el) => el.addEventListener('click', () => usePreset(el.dataset.strip)));
  if (query.has('preset')) usePreset(query.get('preset'));
  new ResizeObserver(redraw).observe($('hs-view'));
  seg('housing', 'housing', String, applyVisibility);
  document.querySelectorAll('[data-look]').forEach((b) => b.addEventListener('click', () => lookAt(b.dataset.look)));
  pressed('obj', state.obj); pressed('zoom', state.zoom); pressed('lens', state.lens); pressed('hole', state.hole); pressed('housing', state.housing);

  const check = (id, key, after = applyVisibility) => { $(id).checked = state[key]; $(id).addEventListener('change', (e) => { state[key] = e.target.checked; after(); }); };
  check('cross', 'cross', redraw); check('dof', 'dof', redraw); check('ringlight', 'ring');
  check('t-optics', 'optics'); check('t-viewer', 'viewer'); check('t-torch', 'torch'); check('t-flame', 'flame'); check('t-heat', 'heat');
  check('t-fan', 'fan'); check('t-workholding', 'workholding'); check('t-third', 'third');
  check('t-tray', 'tray'); check('t-pick', 'pick'); check('t-motor', 'motor');

  const load = () => {
    const got = extractHash($('link').value);
    if (!got?.hash) {
      $('link-note').textContent = 'That is not a chain designer link. Copy the whole address from the chain designer, including everything after the #.';
      $('link-note').classList.add('bad');
      return;
    }
    history.replaceState(null, '', '#chain=' + got.hash);
    if (buildChain(got.hash, 'Chain loaded. This page’s address now holds it: copy the address to keep or share it.')) $('link').value = '';
  };
  $('b-load').addEventListener('click', load);
  $('link').addEventListener('keydown', (e) => { if (e.key === 'Enter') load(); });
  window.addEventListener('hashchange', () => chainFromAddress(false));

  window.addEventListener('resize', redraw);
  document.addEventListener('scroll', redraw, true);
  new ResizeObserver(redraw).observe($('eyes'));

  // Drag the chain over the work plane; a press without a drag makes that ring the joint.
  const el = $('main-view'), ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const plane = new THREE.Plane(), hit = new THREE.Vector3(), local = new THREE.Vector3();
  let drag = null;
  const pick = (ev) => {
    const r = el.getBoundingClientRect();
    ptr.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, mainCam);
    return chainMesh ? ray.intersectObject(chainMesh, false)[0] : null;
  };
  const onPlane = () => { // where the pointer's ray meets the horizontal plane at the chain's height, in doc mm
    plane.set(new THREE.Vector3(0, 1, 0), -state.z);
    return ray.ray.intersectPlane(plane, hit) ? doc.worldToLocal(local.copy(hit)) : null;
  };
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || ev.target.closest('button')) return;
    const h = pick(ev);
    if (!h) return;
    const p = onPlane();
    if (!p) return;
    controls.enabled = false; // before OrbitControls sees this press
    drag = { id: ev.pointerId, ring: h.instanceId, dx: state.x - p.x, dy: state.y - p.y, x0: ev.clientX, y0: ev.clientY, moved: false, fixed: WORK.id === 'hanging' };
    el.setPointerCapture(ev.pointerId);
  }, true);
  el.addEventListener('pointermove', (ev) => {
    if (!drag) { el.classList.toggle('over-chain', !!pick(ev)); return; }
    if (ev.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < 4) return;
    drag.moved = true;
    if (drag.fixed) return; // the hanging chain is held by the tweezers
    pick(ev);
    const p = onPlane();
    if (!p) return;
    state.x = +(p.x + drag.dx).toFixed(1); state.y = +(p.y + drag.dy).toFixed(1); // placeChain keeps it on its support
    placeChain();
  });
  const end = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    if (!drag.moved && ev.type === 'pointerup') select(state.selected === drag.ring ? -1 : drag.ring);
    drag = null; controls.enabled = true;
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

// ---------- start ----------

// The headset panel is a flat picture of a 110 x 100 degree view. In it the camera frame is a
// flat screen 87 degrees wide (16:10), and the dashed outline is the headset's visible field.
function layoutHeadset() {
  const VIEW = [110, 100], t = (deg) => Math.tan(deg * Math.PI / 360);
  const fw = t(O.frameDeg()[0]) / t(VIEW[0]), fh = t(O.frameDeg()[0]) * (O.FRAME_PX[1] / O.FRAME_PX[0]) / t(VIEW[1]);
  const pct = (v) => `${(Math.min(1, v) * 100).toFixed(2)}%`;
  Object.assign($('hs-frame').style, { width: pct(fw), height: pct(fh) });
  Object.assign($('hs-field').style, { width: pct(t(O.HEADSET_FIELD_DEG[0]) / t(VIEW[0])), height: pct(t(O.HEADSET_FIELD_DEG[1]) / t(VIEW[1])) });
  $('hs-view').style.aspectRatio = `${t(VIEW[0])} / ${t(VIEW[1])}`;
  $('hs-legend').textContent = `This panel is a ${VIEW[0]}° × ${VIEW[1]}° view. Dashed: what the headset can show, about ${O.HEADSET_FIELD_DEG[0]}° × ${O.HEADSET_FIELD_DEG[1]}°. `
    + `The picture is the whole camera frame at 1:1 (${O.HEADSET_PX_PER_DEG} px per degree): ${O.frameDeg()[0].toFixed(0)}° wide.`;
}

if (query.get('clean') === '1') document.documentElement.classList.add('clean'); // for a preview picture: no status line, no hint
if (init()) {
  layoutHeadset();
  lookAt(query.get('look') || 'bench');
  wire();
  chainFromAddress(true);
  cameraSelfTest();
  loadModel();
  if (query.has('sel')) state.selected = Math.max(0, qnum('sel', 0)); // applied when the model is in
  document.fonts?.ready.then(() => { buildOverlay(); redraw(); }); // the label is drawn with the page font
  // Test hook: ?click=preset:step2,obj:100-310,housing:solid presses those buttons in turn,
  // 0.9 s apart, as a person would (so state left over from one control shows up in a screenshot).
  (query.get('click') || '').split(',').filter(Boolean).forEach((item, i) => setTimeout(() => {
    const [k, v] = item.split(':'), el = document.querySelector(`[data-${k}="${v}"]`) || document.getElementById(k);
    if (el) el.click(); else console.error(`click hook: nothing matches ${item}`);
  }, 900 * (i + 1)));
  if (query.get('report') === '1') setTimeout(() => console.info('PAGE-REPORT ' + JSON.stringify({
    problems, model: document.documentElement.dataset.model || null, work: WORK.id, shown: loadedWork?.id || null, rings: shown.length,
    cameraTest: document.documentElement.dataset.cameraTest, status: $('model-status').textContent, workNote: $('work-note').textContent, preset: $('preset-state').textContent,
  })), qnum('reportAfter', 5000));
  frame();
} else {
  // no WebGL: still show the chain's sizes
  // no WebGL: nothing can be drawn
}
