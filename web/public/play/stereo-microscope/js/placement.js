// Where every part of the model is, for a given objective, lens and washer. This is the page's
// placement code with nothing of the page in it (no DOM, no renderer), so that
// the placement check can run the very same code under node and compare each part's box with
// the Blender model's own (its own part list): the model passed the clearance check, the page
// must not drift from it.
//
// The model (setup.glb) is one build: the f350 cell fitted, 50 mm lenses. For any other
// configuration the page moves its nodes by the rules the model's build script uses:
//   - head, housing and carriage follow the mounting plane (cell top), at f + pp;
//   - boards, lens holders, lid and the head's USB plug sit higher or lower with the lens length,
//     and the housing tube stretches to the lid;
//   - lenses other than the 50 mm, and all washers, are drawn here from the model's M12 table;
//   - the fitted cell is on the mount, the spares on the rests in list order;
//   - the cable is re-run through the model's own path (the same control points, clips and
//     3 m length), because its ends move with the head.
import * as THREE from 'three';
import * as O from './optics.js';

export const PLACEHOLDER_F = 250; // the placeholder boxes are built with the objective at Z = 250
const THIRD_HAND = /^(third_hand|tweezers)/;  // children of `workholding` that are the third hand
const HEAD_FOLLOWERS = /^(focus|arm)/;        // children of `stand` that ride with the head (older exports; newer have `carriage`)
const POST_MAIN = /^post$/;
const POST = /^post(_rack)?$/;                // stretched if the carriage would pass the top
const WITH_THE_CELL = /^(cell_mount|mount_magnet|m12$|m12_glass|m12_lens|washer|objective_lens|cover_glass|ring_light|objective_cell)/; // head parts that do NOT move with the boards
const CABLE_LEN = 3000, CABLE_R = 2.25;       // the model's build script: 3 m of cable, 4.5 mm across

// three's world (x, y up, z toward the user) <-> the doc's mm frame (X, Y away from the user, Z up)
export const toDoc = (v) => [v.x, -v.z, v.y];
export const fromDoc = ([x, y, z], out = new THREE.Vector3()) => out.set(x, z, -y);
export function docBox(obj, box = new THREE.Box3()) {
  box.setFromObject(obj);
  return { min: [box.min.x, -box.max.z, box.min.y], max: [box.max.x, -box.min.z, box.max.y] };
}

// The objects that are the model's parts: glTF nodes that carry a mesh (a node with several
// materials loads as a group of meshes; the part is the group).
export function partNodesOf(gltf) {
  const set = new Set(), nodes = gltf.parser.json.nodes;
  for (const [obj, a] of gltf.parser.associations) if (obj && obj.isObject3D && a.nodes != null && nodes[a.nodes].mesh != null) set.add(obj);
  return set;
}

// ---------- the cable, as the model's build script runs it ----------
// Catmull-Rom through the control points, 10 points a span, ends extrapolated (the model's build script spline()).
function spline(ctrl, per = 10) {
  const P = ctrl.map((c) => [...c]);
  const ext = (a, b) => a.map((v, i) => 2 * v - b[i]);
  P.unshift(ext(P[0], P[1])); P.push(ext(P[P.length - 1], P[P.length - 2]));
  const out = [];
  for (let i = 1; i < P.length - 2; i++) for (let q = 0; q < per; q++) {
    const t = q / per, a = P[i - 1], b = P[i], c = P[i + 1], d = P[i + 2];
    out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
  }
  out.push([...P[P.length - 2]]);
  return out;
}
// Keep the cable on top of the bench and the plate and outside the post (the model's build script settle()).
function settle(pts, rad, g) {
  return pts.map(([x, y, z]) => {
    if (g.bench.x0 - rad <= x && x <= g.bench.x1 + rad && g.bench.y0 - rad <= y && y <= g.bench.y1 + rad && g.bench.top - 14 < z && z < g.bench.top + rad + 0.03) z = g.bench.top + rad + 0.03;
    if (g.plate.x0 - rad - 1.5 <= x && x <= g.plate.x1 + rad + 1.5 && g.plate.y0 - rad - 1.5 <= y && y <= g.plate.y1 + rad + 1.5 && g.plate.top - 9 < z && z < g.plate.top + rad + 0.03) z = g.plate.top + rad + 0.03;
    const dx = x - g.post.x, dy = y - g.post.y, dd = Math.hypot(dx, dy), rmin = g.post.r + 1.5 + rad;
    if (g.plate.top < z && z < g.post.top && dd > 1e-6 && dd < rmin) { x = g.post.x + dx / dd * rmin; y = g.post.y + dy / dd * rmin; }
    return [x, y, z];
  });
}
const plen = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]), 0);
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);

// The cable's centre line (doc mm) from the head's plug to the headset's, for the plug at `plug`
// (its centre) and the underside of the focus block at `hz`; g = the fixed geometry it runs over.
export function cablePath(g, plug, hz) {
  const cr = CABLE_R, zb = g.bench.top + cr, zp = g.plate.top + cr, usb = plug[2];
  const D = -25 - g.plate.top; // how much lower than the lying setup's the plate is (55 with the hanging chain)
  const out = add(plug, [-9.5, 0, 0]), back = g.post.y + g.post.r + 1.5 + cr, clip2 = (hz - 95 + 40 - D) / 2;
  const path = (s) => settle(spline([
    add(out, [12, 0, 0]), out, add(out, [-22, 6, -3]), [-112, 52, usb - 12], [-84, 122, usb - 24],
    [-42, 152, hz + 3], [0, 141, hz - 29], [0, back, hz - 80], [0, back, clip2], [0, back, 15 - D],
    [0, 140, -5 - D], [-16, 150, -13 - D], [-48, 153, zp], [-110, 152, zp], [-162, 140, -31 - D],
    [-205, 118, zb], [-310, -30, zb], [-392, -240, zb], [-404, -340, zb], [-406, -381, zb - 1],
    [-406 - 0.05 * s, -412 - 0.1 * s, -34 - D - 0.8 * s], [-385, -520 - 0.1 * s, 40 - D - 0.6 * s], [-300, -600, 250 - 0.2 * s],
    add(add(g.cin, g.qa, 60), g.r, -25), add(g.cin, g.qa, 18), g.cin, add(g.cin, g.qa, -10)], 10).slice(10, -10), cr, g);
  let lo = -40, hi = 1500; // the slack of the loop in front of the bench, so that the cable is 3 m long
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (plen(path(mid)) < CABLE_LEN) lo = mid; else hi = mid; }
  return path((lo + hi) / 2);
}
export const cableClipZ = (hz, D = 0) => [hz - 95, (hz - 95 + 40 - D) / 2, 40 - D];

// A round tube along a polyline (doc mm), as the model's sweep: a ring of `seg` points at each point.
export function tubeAlong(pts, r, seg = 10) {
  const P = pts.map((p) => new THREE.Vector3(...p)), n = P.length, pos = new Float32Array(n * seg * 3), idx = [];
  const tan = new THREE.Vector3(), u = new THREE.Vector3(1, 0, 0), v = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    tan.subVectors(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)]).normalize();
    u.addScaledVector(tan, -u.dot(tan)); // carry the frame along: no twist
    if (u.lengthSq() < 1e-8) u.set(0, 1, 0).addScaledVector(tan, -tan.y);
    u.normalize(); v.crossVectors(tan, u);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      q.copy(P[i]).addScaledVector(u, r * Math.cos(a)).addScaledVector(v, r * Math.sin(a));
      pos.set([q.x, q.y, q.z], (i * seg + k) * 3);
      if (i < n - 1) { const a0 = i * seg + k, a1 = i * seg + (k + 1) % seg; idx.push(a0, a1, a0 + seg, a1, a1 + seg, a0 + seg); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}

// An oriented box's centre and edge directions, from its mesh (the headset's USB-C port: 9.5 x 3.4 x 5).
function orientedBox(mesh, sizes) {
  mesh.updateWorldMatrix(true, false);
  const a = mesh.geometry.attributes.position, pts = [], v = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(mesh.matrixWorld); const p = toDoc(v); if (!pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.05)) pts.push(p); }
  if (pts.length !== 8) return null;
  const centre = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / 8);
  const axes = sizes.map((len) => { const p = pts.slice(1).find((q) => Math.abs(Math.hypot(q[0] - pts[0][0], q[1] - pts[0][1], q[2] - pts[0][2]) - len) < 0.15); return p ? [0, 1, 2].map((k) => (p[k] - pts[0][k]) / len) : null; });
  return axes.some((x) => !x) ? null : { centre, axes };
}

// ---------- the cell swap, as a path nothing passes through ----------
// One cell moves at a time, in one lane: below the lower of the two ring lights (so a cell can
// drop out through it) and above the fan and the torch. The cell coming off drops out of the mount
// and waits behind the rests; the head travels to its new mark; the new cell comes up from its rest,
// across, and up into the mount; the spares take their places; the old cell goes down on its rest.
//   cells: [{ id, h }] (h = the cell's thickness), before/after: id -> null (fitted) or [x, y] rest spot,
//   mzFrom/mzTo: the mounting plane's height before and after, surface: where the spares stand.
// Returns { duration (ms), at(u) -> { mz, cells: { id: [x, y, z] | null } } } with u in 0..1;
// a cell's point is its mounting plane's centre, null = on the mount.
export function planSwap({ cells, before, after, mzFrom, mzTo, surface, hold }) {
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
  const oldC = cells.find((c) => before[c.id] === null), newC = cells.find((c) => after[c.id] === null);
  if (!oldC || !newC || oldC === newC) { // nothing to swap: only the head travels
    const dur = Math.abs(mzTo - mzFrom) > 0.5 ? 600 : 0;
    return { duration: dur, at: (u) => ({ mz: mzFrom + (mzTo - mzFrom) * ease(u), cells: Object.fromEntries(cells.map((c) => [c.id, after[c.id] === null ? null : [...after[c.id], surface + c.h]])) }) };
  }
  const lane = Math.min(mzFrom, mzTo) - 40, on = (c, xy) => [...xy, surface + c.h], up = (xy) => [...xy, lane];
  const steps = []; // { id, from, to, head? }: in turn
  steps.push({ id: oldC.id, from: [0, 0, mzFrom], to: [0, 0, lane] });
  steps.push({ id: oldC.id, from: [0, 0, lane], to: up(hold), head: true });
  steps.push({ id: newC.id, from: on(newC, before[newC.id]), to: up(before[newC.id]) });
  steps.push({ id: newC.id, from: up(before[newC.id]), to: [0, 0, lane] });
  steps.push({ id: newC.id, from: [0, 0, lane], to: [0, 0, mzTo], fit: true });
  // spares that change spots: whichever can go to a free spot goes next
  const taken = new Set(cells.filter((c) => c !== oldC && c !== newC).map((c) => before[c.id].join()));
  let todo = cells.filter((c) => c !== oldC && c !== newC && before[c.id].join() !== after[c.id].join());
  for (let guard = 0; todo.length && guard < 20; guard++) {
    const c = todo.find((x) => !taken.has(after[x.id].join())) || todo[0];
    taken.delete(before[c.id].join()); taken.add(after[c.id].join());
    steps.push({ id: c.id, from: on(c, before[c.id]), to: up(before[c.id]) }, { id: c.id, from: up(before[c.id]), to: up(after[c.id]) }, { id: c.id, from: up(after[c.id]), to: on(c, after[c.id]) });
    todo = todo.filter((x) => x !== c);
  }
  steps.push({ id: oldC.id, from: up(hold), to: up(after[oldC.id]) }, { id: oldC.id, from: up(after[oldC.id]), to: on(oldC, after[oldC.id]) });
  const n = steps.length;
  return {
    duration: 260 * n, steps,
    at(u) {
      const k = Math.min(n - 1, Math.floor(u * n)), t = ease(Math.min(1, u * n - k));
      const pos = {};
      for (const c of cells) pos[c.id] = before[c.id] === null ? null : on(c, before[c.id]);
      let mz = mzFrom;
      steps.forEach((s, i) => {
        if (i > k) return;
        const f = i < k ? 1 : t;
        pos[s.id] = s.fit && f >= 1 ? null : s.from.map((v, j) => v + (s.to[j] - v) * f);
        if (s.head) mz = mzFrom + (mzTo - mzFrom) * f;
      });
      return { mz, cells: pos };
    },
  };
}

// Stretch a part by `sc` along the model's up axis, keeping its lower end (rec.lo, mm) where it is.
// The node may carry a scale and an offset of its own (a compressed export stores its vertices as
// integers and puts the scale on the node), so both are scaled from what they were.
function stretch(rec, sc, axis, k) {
  rec.o.scale[axis] = rec.scale0 * sc;
  rec.o.position[axis] = rec.base * sc + rec.lo * k * (1 - sc);
}

// ---------- the rig ----------
export class Rig {
  constructor(scene, doc) {
    this.scene = scene; this.doc = doc;
    this.lenses = new THREE.Group(); this.lenses.name = 'page-lenses'; doc.add(this.lenses);
    this.cable = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.6 }));
    this.cable.name = 'usbc_cable'; doc.add(this.cable);
    this.parts = {}; this.cfg = { obj: O.OBJECTIVES[0].id, lens: 50, hole: 8 }; this.mz = PLACEHOLDER_F + 6;
    this.model = { f: PLACEHOLDER_F, mountZ: PLACEHOLDER_F + 6, carriageTop: 335, movers: [], posts: [], thirdHand: [], boards: [], plugs: [], clips: [], lensNodes: [], washerNodes: [], tubes: [], cells: [], rests: [], mount: null, blockTop: -5, block: null, postNote: '', cableGeo: null, torch: null, root: null, grip: [], gripRod: null, tray: null, pick: [] };
  }

  // Take over a model's parts: remember what a change of objective or lens must move.
  // `axis` is the model's up axis in its own node coordinates and `k` its units per mm.
  adopt(found, axis, k, root, partNodes = null) {
    this.parts = found;
    this.scene.updateMatrixWorld(true);
    const box = new THREE.Box3(), c = new THREE.Vector3(), v3 = new THREE.Vector3();
    const m = { f: PLACEHOLDER_F, mountZ: 0, carriageTop: -Infinity, movers: [], posts: [], thirdHand: [], boards: [], plugs: [], clips: [], lensNodes: [], washerNodes: [], tubes: [], cells: [], rests: [], mount: null, blockTop: -5, block: null, postNote: '', cableGeo: null, torch: null, root, axis, k, partNodes };
    const rec = (o, extra = {}) => ({ o, base: o.position[axis], scale0: o.scale[axis], ...extra });
    const find = (name) => root?.getObjectByName(name);

    // Quick-swap cells: a mount under the head, rests on the bench, one cell per objective. An
    // objective the model has no cell for gets a copy of the nearest one, so the mount is never empty.
    const cellsNode = find('cells');
    const nodeOf = (id) => { const ob = O.OBJECTIVES.find((o) => o.id === id); return cellsNode?.getObjectByName(`cell_${ob.dia}f${ob.f}`); };
    m.mount = found.head?.getObjectByName('cell_mount') || null;
    let fitted = null;
    if (m.mount && cellsNode) {
      const mountAt = m.mount.getWorldPosition(new THREE.Vector3());
      const plan = O.planCells(O.OBJECTIVES.map((o) => o.id).filter((id) => nodeOf(id)));
      const spots = [1, 2, 3, 4, 5].map((n) => find(`cell_rest_${n}`)).filter(Boolean).map((n) => toDoc(n.getWorldPosition(v3)));
      m.rests = O.extendRests(spots, plan.length).map((p) => [p[0], p[1]]);
      for (const pc of plan) {
        let o = nodeOf(pc.source);
        const here = o.getWorldPosition(v3).distanceTo(mountAt) < 1;
        box.setFromObject(o);
        const h = o.getWorldPosition(v3).y - box.min.y, low = box.min.y; // thickness: underside to the mounting plane
        if (pc.standIn) { o = o.clone(true); o.name = `cell_${pc.id.replace('-', 'f')}_standin`; cellsNode.add(o); }
        else if (here && !fitted) fitted = pc.id;
        m.cells.push({ ...pc, o, h, low, onBench: !here });
      }
      const resting = m.cells.filter((x) => x.onBench && !x.standIn);
      m.restSurface = resting.length ? Math.min(...resting.map((x) => x.low)) : -40;
    }

    // Which objective the model is built with, so how high its mounting plane is. In order of trust:
    // the fitted cell, the mount (6 above the principal plane), the sensors, a fixed objective cell.
    const sensor = found.head?.getObjectByName('sensor_L');
    const fixedCell = found.housing_solid?.getObjectByName('objective_cell') || found.head?.getObjectByName('objective_lens');
    const built = fitted && O.OBJECTIVES.find((o) => o.id === fitted);
    const guess = built ? built.f : m.mount ? m.mount.getWorldPosition(c).y - 6
      : sensor ? box.setFromObject(sensor).getCenter(c).y - 6 - O.sensorAboveMount(50)
        : fixedCell ? box.setFromObject(fixedCell).getCenter(c).y : null;
    if (guess != null) m.f = O.OBJECTIVES.map((o) => o.f).find((f) => Math.abs(f - guess) < 6) ?? Math.round(guess);
    m.builtFor = O.OBJECTIVES.find((o) => o.f === m.f) || null;
    m.mountZ = m.mount ? m.mount.getWorldPosition(c).y : m.f + (m.builtFor?.pp ?? 6);

    const rider = (o) => { m.movers.push(rec(o)); m.carriageTop = Math.max(m.carriageTop, box.setFromObject(o).max.y); };
    for (const n of ['head', 'housing_solid', 'housing_cut']) if (found[n]) m.movers.push(rec(found[n]));
    if (found.carriage) rider(found.carriage);
    const drive = found.motor_focus?.getObjectByName('motor_drive'); // the motorised focus rides with the carriage; its box stays on the post
    if (drive) m.movers.push(rec(drive));
    for (const ch of found.stand?.children || []) {
      if (HEAD_FOLLOWERS.test(ch.name)) rider(ch);
      else if (POST.test(ch.name)) { box.setFromObject(ch); m.posts.push(rec(ch, { lo: box.min.y, hi: box.max.y })); }
    }
    if (!Number.isFinite(m.carriageTop)) m.carriageTop = m.f + 85;
    // boards, holders and lid sit higher with a longer lens; the model's own lenses are its 50 mm ones
    for (const ch of found.head?.children || []) {
      if (/^(m12$|m12_glass|m12_lens)/.test(ch.name)) m.lensNodes.push(ch);
      else if (/^washer/.test(ch.name)) m.washerNodes.push(ch);
      else if (ch.name && !WITH_THE_CELL.test(ch.name)) m.boards.push(rec(ch));
    }
    for (const n of ['housing_solid', 'housing_cut']) for (const ch of found[n]?.children || []) {
      if (/^(m12_barrel|aperture_washer)/.test(ch.name)) m.washerNodes.push(ch);
      else if (/^housing_tube/.test(ch.name)) { box.setFromObject(ch); m.tubes.push(rec(ch, { lo: box.min.y, hi: box.max.y })); }
      else if (/^(housing_lid|m12_holder|m12_lockring)/.test(ch.name)) m.boards.push(rec(ch));
    }
    // the cable: its plug at the head, the clips down the post, and what its path needs to know
    const cableNode = found.cable, plug = cableNode?.getObjectByName('usbc_plug_head'), block = found.carriage?.getObjectByName('focus_block');
    for (const ch of cableNode?.children || []) {
      if (/^usbc_plug_head(_tip)?$/.test(ch.name)) m.plugs.push(rec(ch));
      else if (/^cable_clip_/.test(ch.name)) { box.setFromObject(ch); m.clips.push(rec(ch, { z: (box.min.y + box.max.y) / 2 })); }
    }
    m.clips.sort((a, b) => b.z - a.z);
    const port = found.viewer?.getObjectByName('quest_usbc_port'), ob8 = port?.isMesh ? orientedBox(port, [9.5, 5, 3.4]) : null;
    const benchTop = find('bench_top'), plate = find('base_plate'), postNode = find('post');
    m.modelCable = cableNode?.getObjectByName('usbc_cable') || null;
    if (plug && block && ob8 && benchTop && plate && postNode && m.modelCable) {
      const r = ob8.axes[0].map((x) => x * Math.sign(ob8.axes[0][0] || 1)), qa = ob8.axes[1].map((x) => x * -Math.sign(ob8.axes[1][2] || 1)); // r to the user's right; the plug hangs down
      const qp = add(ob8.centre, qa, -0.5), bb = docBox(benchTop), pb = docBox(plate), sb = docBox(postNode), pc = docBox(plug);
      m.cableGeo = {
        plug: [0, 1, 2].map((i) => (pc.min[i] + pc.max[i]) / 2), hz: box.setFromObject(block).min.y,
        cin: add(qp, qa, 23), qa, r,
        bench: { x0: bb.min[0], x1: bb.max[0], y0: bb.min[1], y1: bb.max[1], top: bb.max[2] },
        plate: { x0: pb.min[0], x1: pb.max[0], y0: pb.min[1], y1: pb.max[1], top: pb.max[2] },
        post: { x: (sb.min[0] + sb.max[0]) / 2, y: (sb.min[1] + sb.max[1]) / 2, r: (sb.max[0] - sb.min[0]) / 2, top: sb.max[2] },
      };
    }
    // post marks: where the carriage is clamped for each objective (checked against optics.js)
    const markY = (ob) => { const r = find(`mark_${ob.step || 'A'}_ring`) || find(`mark_${ob.step || 'A'}`); return r ? box.setFromObject(r).min.y : null; };
    const y0 = m.builtFor ? markY(m.builtFor) : null;
    m.marks = {};
    if (y0 != null) for (const ob of O.OBJECTIVES) { const y = markY(ob); if (y != null) m.marks[ob.id] = +(y - y0).toFixed(2); }
    // the torch: the model's own, moved bodily so that its flame stays on the joint
    if (found.torch && found.torch.getObjectByName('torch_tip')) {
      const tip = found.torch.getObjectByName('torch_tip');
      m.torch = { o: found.torch, base: found.torch.position.clone(), tip, flames: found.torch.children.filter((ch) => /^flame/.test(ch.name)) };
      // The nozzle's axis, from the torch's own geometry (not from the empty's rotation: an exporter
      // may turn an empty's axes): from the middle of the tip tube out through the middle of the
      // nozzle; the exit is where the nozzle ends along it. Three-frame mm, torch at its base place.
      const centre = (o) => { const a = new THREE.Vector3(); let n = 0; o.updateWorldMatrix(true, true); o.traverse((q) => { const pa = q.isMesh && q.geometry.attributes.position; for (let i = 0; pa && i < pa.count; i++) { a.add(v3.fromBufferAttribute(pa, i).applyMatrix4(q.matrixWorld)); n++; } }); return n ? a.divideScalar(n) : null; };
      const tube = found.torch.getObjectByName('torch_tip_tube'), noz = found.torch.getObjectByName('torch_nozzle');
      const ct = tube && centre(tube), cn = noz && centre(noz);
      if (ct && cn) {
        const dir = cn.clone().sub(ct).normalize(); let far = -Infinity;
        noz.traverse((q) => { const pa = q.isMesh && q.geometry.attributes.position; for (let i = 0; pa && i < pa.count; i++) far = Math.max(far, v3.fromBufferAttribute(pa, i).applyMatrix4(q.matrixWorld).sub(ct).dot(dir)); });
        m.torch.axis = { dir, exit: ct.clone().addScaledVector(dir, far) };
      }
    }
    m.thirdHand = (found.workholding?.children || []).filter((ch) => THIRD_HAND.test(ch.name));
    m.tray = found.workholding?.getObjectByName('solder_tray') || null;
    m.pick = (found.viewer?.children || []).filter((ch) => /^solder_pick/.test(ch.name));
    // what holds a hanging chain, and goes up and down with it: the tweezers, the clip, arm and joint; the rod is stretched
    const th = found.workholding?.getObjectByName('third_hand');
    m.grip = [];
    for (const n of ['tweezers', 'third_hand_clip', 'third_hand_arm', 'third_hand_joint']) { const o = th?.getObjectByName(n); if (o && o.parent === th) m.grip.push(rec(o)); }
    const rod = th?.getObjectByName('third_hand_rod');
    m.gripRod = rod ? (box.setFromObject(rod), rec(rod, { lo: box.min.y, hi: box.max.y })) : null;
    const blockNode = found.workholding?.getObjectByName('charcoal_block');
    if (blockNode) { m.block = docBox(blockNode); m.blockTop = m.block.max[2]; }
    this.model = m;
    this.cells = O.assignRests(m.cells, this.cfg.obj); // where each cell is now (rest index, or null on the mount)
    this.cellAt = null;                                 // set while a swap is under way: id -> [x, y, z] | null
    return m;
  }

  restSpot(cell) { const r = cell.rest; return r == null ? null : this.model.rests[r] || null; }
  // rest spots by cell id, for an objective fitted
  layout(objId) { return Object.fromEntries(O.assignRests(this.model.cells, objId).map((c) => [c.id, c.rest == null ? null : this.model.rests[c.rest] || null])); }

  // The lenses and washers the page draws: every washer (the hole is a choice), and the lens bodies
  // when they are not the model's own 50 mm ones. In a group whose origin is the mounting plane, on the axis.
  buildLenses() {
    const { lens, hole } = this.cfg, L = O.LENS_BODY[lens], g = this.lenses;
    g.traverse((o) => { o.geometry?.dispose(); });
    g.clear();
    const black = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.5, metalness: 0.3 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x9a9da0, roughness: 0.4, metalness: 0.9 });
    const tube = (dia, a, b, x, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(dia / 2, dia / 2, b - a, 40), mat); m.rotation.x = Math.PI / 2; m.position.set(x, 0, (a + b) / 2); return m; };
    const ownLens = !(lens === 50 && this.model.lensNodes.length);
    for (const o of this.model.lensNodes) o.visible = !ownLens;
    for (const o of this.model.washerNodes) o.visible = false;
    for (const [x, nm] of [[-30, 'L'], [30, 'R']]) {
      const z0 = L.above, z1 = z0 + L.len, zs = z0 + Math.min(9, L.len - O.LENS_THREAD - 3), zt = z1 - O.LENS_THREAD;
      if (hole) { // the aperture washer on the lens front
        const sh = new THREE.Shape(); sh.absarc(0, 0, O.WASHER.od / 2, 0, Math.PI * 2);
        const h = new THREE.Path(); h.absarc(0, 0, Math.min(hole, O.WASHER.od - 2) / 2, 0, Math.PI * 2, true); sh.holes.push(h);
        const w = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: O.WASHER.thick, bevelEnabled: false, curveSegments: 40 }), steel);
        w.position.set(x, 0, z0 - O.WASHER.thick); w.name = `washer_${nm}`; g.add(w);
      }
      if (ownLens) {
        const body = new THREE.Group(); body.name = `m12_lens_${nm}`;
        body.add(tube(L.front, z0, zs, x, black), tube(L.mid, zs, zt, x, black), tube(12, zt, z1, x, steel));
        g.add(body);
      }
    }
  }

  // A new configuration: { obj, lens, hole }. Returns the height its mounting plane must go to.
  configure(cfg) {
    this.cfg = { ...this.cfg, ...cfg };
    this.buildLenses();
    return O.mountZ(O.OBJECTIVES.find((o) => o.id === this.cfg.obj));
  }

  // Put the head, and all that rides with it, with the mounting plane at `mz`.
  placeHead(mz) {
    const m = this.model, dz = mz - m.mountZ, k = m.k, axis = m.axis;
    this.mz = mz;
    for (const p of m.movers) p.o.position[axis] = p.base + dz * k;
    const blockTop = m.carriageTop + dz; // the focus block must stay on the post
    m.postNote = '';
    for (const p of m.posts) {
      const top = Math.max(p.hi, blockTop + 5), sc = (top - p.lo) / (p.hi - p.lo);
      stretch(p, sc, axis, k); // upward from its foot
      if (POST_MAIN.test(p.o.name) && sc > 1.001) m.postNote = `The model’s ${Math.round(p.hi - p.lo)} mm post is too short here: it is drawn ${Math.round(top - p.lo)} mm tall.`;
    }
    const raise = O.boardsRaise(this.cfg.lens);
    for (const p of m.boards) p.o.position[axis] = p.base + raise * k;
    for (const p of m.plugs) p.o.position[axis] = p.base + (dz + raise) * k;
    for (const tb of m.tubes) { // the housing tube grows from the flange to the lid
      const sc = (tb.hi - tb.lo + raise) / (tb.hi - tb.lo);
      stretch(tb, sc, axis, k);
    }
    this.lenses.position.z = mz;
    // the cable: the model's path, re-run for where the plug and the focus block are now
    const g = m.cableGeo;
    if (g) {
      const hz = g.hz + dz, D = -25 - g.plate.top, clipZ = cableClipZ(hz, D);
      m.clips.forEach((cl, i) => { if (clipZ[i] != null) cl.o.position[axis] = cl.base + (clipZ[i] - cableClipZ(g.hz, D)[i]) * k; });
      this.cable.geometry.dispose();
      this.cable.geometry = tubeAlong(cablePath(g, add(g.plug, [0, 0, dz + raise]), hz), CABLE_R, 10);
      m.modelCable.visible = false;
    } else this.freeCable(dz + raise);
    this.placeCells();
  }

  // Older exports and the placeholder boxes have no clipped cable to follow: a free curve.
  freeCable(dz) {
    const m = this.model, box = new THREE.Box3(), c = new THREE.Vector3();
    const centre = (o, fb) => (o ? toDoc(box.setFromObject(o).getCenter(c)) : fb);
    const [hx, hy, hz0] = m.headPort || (m.headPort = centre(this.parts.head?.getObjectByName('usbc_port_mouth') || this.parts.head?.getObjectByName('usbc_port'), [47, -3, m.f + 54]));
    const [qx, qy, qz] = m.headsetPort || (m.headsetPort = centre(this.parts.viewer?.getObjectByName('quest_usbc_port'), [88, -372, 142]));
    const z = hz0 + (m.headPortDz ?? (m.headPortDz = 0)) + dz, sh = Math.sign(hx) || 1, sq = Math.sign(qx) || 1;
    const pts = [[hx, hy, z], [hx + 45 * sh, hy - 8, z + 6], [hx + 125 * sh, hy - 110, z * 0.7],
      [(hx + 125 * sh + qx + 70 * sq) / 2, (hy + qy) / 2 - 40, Math.min(z * 0.45, qz - 60)],
      [qx + 70 * sq, qy + 60, qz - 45], [qx + 22 * sq, qy + 6, qz - 12], [qx, qy, qz]];
    this.cable.geometry.dispose();
    this.cable.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 90, 2, 8);
  }

  // The cells: on the mount, on their rests, or wherever a swap under way has them.
  placeCells() {
    const m = this.model;
    if (!m.cells.length) return;
    this.scene.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    for (const c of this.cells) {
      const at = this.cellAt ? this.cellAt[c.id] : (c.rest == null ? null : (m.rests[c.rest] ? [...m.rests[c.rest], m.restSurface + c.h] : undefined));
      if (at === undefined) continue;
      if (at === null) m.mount.getWorldPosition(v); else fromDoc(at, v);
      c.o.position.copy(c.o.parent.worldToLocal(v));
    }
  }

  // The swap from the cells as they are to `objId` fitted, with the mounting plane going to mzTo.
  swapTo(objId, mzTo) {
    const m = this.model, before = Object.fromEntries(this.cells.map((c) => [c.id, c.rest == null ? null : m.rests[c.rest]]));
    const after = this.layout(objId);
    const xs = m.rests.map((r) => r[0]), ys = m.rests.map((r) => r[1]);
    const hold = m.rests.length ? [xs.reduce((a, b) => a + b, 0) / xs.length, Math.max(...ys) + 130] : [345, 250];
    const plan = planSwap({ cells: m.cells.map((c) => ({ id: c.id, h: c.h })), before, after, mzFrom: this.mz, mzTo, surface: m.restSurface ?? -40, hold });
    this.cells = O.assignRests(m.cells, objId);
    return plan;
  }

  // Lift the gripped chain's holder by `lift` mm (the hanging setup's height slider).
  placeGrip(lift) {
    const m = this.model, k = m.k, axis = m.axis;
    for (const p of m.grip || []) p.o.position[axis] = p.base + lift * k;
    const r = m.gripRod;
    if (r) stretch(r, (r.hi - r.lo + lift) / (r.hi - r.lo), axis, k);
  }

  // Put a flame on the model's torch: `flame` is a group whose origin is the tip of its inner cone
  // and whose +Y runs back up the flame to the nozzle, `inner` mm away. It leaves the nozzle along
  // the nozzle's own axis and moves with the torch. False if the model has no torch to put it on.
  attachFlame(flame, inner) {
    const t = this.model.torch;
    if (!t?.axis) return false;
    const now = t.o.position.clone(); t.o.position.copy(t.base); t.o.updateWorldMatrix(true, false);
    t.o.add(flame);
    const inv = new THREE.Matrix4().copy(t.o.matrixWorld).invert(), k = this.model.k;
    flame.position.copy(t.axis.exit).addScaledVector(t.axis.dir, inner).applyMatrix4(inv);
    flame.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t.axis.dir.clone().negate()); // the torch group is not turned
    flame.scale.setScalar(k);
    t.o.position.copy(now);
    return true;
  }
  // The nozzle's axis now (doc mm): { exit, dir } with dir pointing out of the nozzle.
  nozzle() {
    const t = this.model.torch;
    if (!t?.axis) return null;
    const d = t.o.position.clone().sub(t.base).divideScalar(this.model.k);
    return { exit: toDoc(t.axis.exit.clone().add(d)), dir: toDoc(t.axis.dir) };
  }

  // Move the model's torch bodily by `delta` (doc mm): its flame's tip stays on the joint.
  placeTorch(delta) {
    const t = this.model.torch;
    if (!t) return false;
    const k = this.model.k, d = fromDoc(delta);
    t.o.position.set(t.base.x + d.x * k, t.base.y + d.y * k, t.base.z + d.z * k);
    return true;
  }

  // How far right (doc X) the joint may be before the torch, which comes in from the right at 45
  // degrees, would run into the fan. `joint0` is the joint the model aims its torch at. The torch's
  // rigid parts that are lower than the fan's top, against the fan's nearest face, with `margin`.
  jointMaxX(joint0, margin = 2, drop = 4) {
    const t = this.model.torch, fan = this.parts.fan;
    if (!t || !fan) return null;
    const now = t.o.position.clone(); t.o.position.copy(t.base); this.scene.updateMatrixWorld(true);
    const fb = docBox(fan), v = new THREE.Vector3(); let reach = -Infinity;
    for (const ch of t.o.children) {
      if (/^flame|^torch_tip$|hose/.test(ch.name)) continue;
      ch.traverse((o) => {
        const a = o.isMesh && o.geometry.attributes.position;
        for (let i = 0; a && i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); if (v.y - drop < fb.max[2] + margin) reach = Math.max(reach, v.x - joint0[0]); }
      });
    }
    t.o.position.copy(now);
    return Number.isFinite(reach) ? fb.min[0] - margin - reach : null;
  }

  // Every part's world box in the doc's mm frame, as the model's its own part list lists them.
  // `extra` adds parts drawn elsewhere (the chain); `skip` leaves out what the page does not show.
  partBoxes(extra = {}) {
    this.scene.updateMatrixWorld(true);
    const out = {}, m = this.model, hidden = new Set([...m.washerNodes, ...(m.lensNodes.every((o) => o.visible) ? [] : m.lensNodes), m.modelCable].filter(Boolean));
    const isPart = (o) => (m.partNodes ? m.partNodes.has(o) || (o.isMesh && /_standin$/.test(o.parent?.name || '') === false && false) : o.isMesh);
    const walk = (o, group) => {
      if (hidden.has(o) || o.name === 'optics_overlay' || o.name === 'work') return;
      if (isPart(o) && o.name) { out[o.name] = { group, ...docBox(o) }; return; }
      for (const ch of o.children) walk(ch, o.name || group);
    };
    if (m.root) for (const ch of m.root.children) walk(ch, ch.name);
    for (const o of this.lenses.children) out[o.name] = { group: 'head', ...docBox(o) };
    if (m.cableGeo) out.usbc_cable = { group: 'cable', ...docBox(this.cable) };
    for (const [name, b] of Object.entries(extra)) out[name] = b;
    return out;
  }
}
