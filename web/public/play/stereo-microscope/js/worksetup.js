// How the work is held, and where the chain may go. Pure (no three.js, no DOM): the page, the
// self-test and the placement check share it.
//
// One setup so far: the chain lying on the charcoal block. A setup says where the chain rests,
// how far it may be moved without leaving its support or running into something, and where the
// joint is. Another setup (the chain hanging from tweezers) is another entry in SETUPS with the
// same functions; nothing outside this file assumes the block.

// A chain pose: { x, y, z, rot } = its centre (doc mm) and a turn about the vertical, in degrees.
const rad = (deg) => deg * Math.PI / 180;
export function toWorld(pose, [x, y, z]) {
  const c = Math.cos(rad(pose.rot)), s = Math.sin(rad(pose.rot));
  return [pose.x + x * c - y * s, pose.y + x * s + y * c, pose.z + z];
}

// The lowest point of the chain below its centre line (negative), and its box, from the ring
// circles themselves: a ring of mean radius Rc about normal n reaches Rc * sqrt(1 - n_a^2) along
// axis a, plus the wire's radius.
function reach(chain, n, a) {
  const Rc = (chain.d.ID + chain.d.WD) / 2, l = Math.hypot(...n);
  return Rc * Math.sqrt(Math.max(0, 1 - (n[a] / l) ** 2)) + chain.d.WD / 2;
}
export const chainBottom = (chain) => Math.min(...chain.rings.map((r) => r.c[2] - reach(chain, r.n, 2)));
export function chainBox(chain, pose) {
  const c = Math.cos(rad(pose.rot)), s = Math.sin(rad(pose.rot)), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const r of chain.rings) {
    const p = toWorld(pose, r.c), n = [r.n[0] * c - r.n[1] * s, r.n[0] * s + r.n[1] * c, r.n[2]];
    for (let a = 0; a < 3; a++) { const e = reach(chain, n, a); min[a] = Math.min(min[a], p[a] - e); max[a] = Math.max(max[a], p[a] + e); }
  }
  return { min, max };
}

// The top of a ring: the highest point of its circle, on the outside of the wire (chain frame).
export function ringTop(chain, r) {
  const Rc = (chain.d.ID + chain.d.WD) / 2, l = Math.hypot(...r.n), n = r.n.map((v) => v / l);
  let u = [-n[0] * n[2], -n[1] * n[2], 1 - n[2] * n[2]];          // straight up, kept in the ring's plane
  if (Math.hypot(...u) < 1e-2) u = [1 - n[0] * n[0], -n[1] * n[0], -n[2] * n[0]]; // a ring lying flat: a point on its rim
  const ul = Math.hypot(...u);
  return [r.c[0] + u[0] / ul * Rc, r.c[1] + u[1] / ul * Rc, r.c[2] + u[2] / ul * Rc + chain.d.WD / 2];
}
// The joint: the ring that was picked, or else the ring whose top is nearest the point above the
// work point at the chain's top. Returns { ring, top } with top in doc mm.
export function jointOf(chain, pose, selected = -1) {
  let ring = selected;
  if (!(ring >= 0 && ring < chain.rings.length)) {
    const c = Math.cos(rad(-pose.rot)), s = Math.sin(rad(-pose.rot)), dx = -pose.x, dy = -pose.y;
    const want = [dx * c - dy * s, dx * s + dy * c, chain.d.height / 2]; // the work point, seen from the chain
    let best = Infinity;
    chain.rings.forEach((r, i) => { const t = ringTop(chain, r), dd = (t[0] - want[0]) ** 2 + (t[1] - want[1]) ** 2 + (t[2] - want[2]) ** 2; if (dd < best) { best = dd; ring = i; } });
  }
  return { ring, top: toWorld(pose, ringTop(chain, chain.rings[ring])) };
}

// Distance from a point to a ring's wire surface (negative = inside the wire). Ring: centre c, unit normal n.
export function ringDistance(p, c, n, Rc, wr) {
  const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2], h = x * n[0] + y * n[1] + z * n[2];
  return Math.hypot(Math.hypot(x - h * n[0], y - h * n[1], z - h * n[2]) - Rc, h) - wr;
}

// The hanging chain's rings for a lift (mm) and a turn (degrees) of the gripped run.
// `data` is chain-hanging-data.js. The gripped top pair only goes up and down with the tweezers;
// the rings on the plumb line below it go up and down and turn about the plumb line; along the
// bend onto the block the lift and the turn fade out to nothing, and the coil stays put. The
// chain has no slack in this model, so over the bend the weave is stretched or squeezed by the
// lift: a picture of the focus changing, not of how a real chain would follow.
export function hangingRings(data, { lift = 0, turn = 0 } = {}) {
  const end = data.plumbLineMm + data.bendMm;
  return data.rings.map(([part, s, cx, cy, cz, nx, ny, nz], i) => {
    if (part === 1) return { c: [cx, cy, cz], n: [nx, ny, nz], part: 'coil', s };
    const w = s <= data.plumbLineMm ? 1 : Math.max(0, (end - s) / data.bendMm);
    const a = (i < 2 ? 0 : turn * w) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
    return { c: [cx * co - cy * si, cx * si + cy * co, cz + lift * w], n: [nx * co - ny * si, nx * si + ny * co, nz], part: 'hanging', s };
  });
}
export function ringsBox(rings, Rc, wr, part = null) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const r of rings) {
    if (part && r.part !== part) continue;
    for (let a = 0; a < 3; a++) { const e = Rc * Math.sqrt(Math.max(0, 1 - r.n[a] * r.n[a])) + wr; min[a] = Math.min(min[a], r.c[a] - e); max[a] = Math.max(max[a], r.c[a] + e); }
  }
  return { min, max };
}

// The setup the page opens with; ?work=hanging or ?work=block chooses one.
export const DEFAULT_SETUP = 'block';

export const SETUPS = {
  hanging: {
    id: 'hanging',
    name: 'Hanging from tweezers',
    glb: './setup.glb',
    // The joint is the gripped top ring's seam, at the origin (plus the lift). The tweezers hold
    // it, so the chain is not dragged about: it can be lifted and lowered with the third hand,
    // and the hanging run turned about the plumb line.
    limits: { lift: [-3, 10], turn: [-45, 45] }, // lower than 3 mm the bend would press into the block
    // The torch can follow a picked ring only near the top of the run: further down its nozzle
    // would touch the rings above the one picked (the overlap check: 1.7 mm clear at 9 mm, touching at 12).
    reachBelowJoint: 9,
    clamp(ask) { const cl = (v, [lo, hi]) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0)); return { lift: cl(ask.lift, this.limits.lift), turn: cl(ask.turn, this.limits.turn) }; },
    // where the torch points: the seam (the top of the gripped ring), or the top of a picked ring within reach
    joint(rings, Rc, wr, lift, selected = -1) {
      const seam = [0, 0, lift];
      const r = rings[selected];
      if (!r || r.part !== 'hanging' || selected < 2) return { ring: 0, top: seam, dropped: selected >= 0 && !!r && selected >= 2 ? true : false, picked: false };
      let u = [-r.n[0] * r.n[2], -r.n[1] * r.n[2], 1 - r.n[2] * r.n[2]]; // the ring's highest point
      if (Math.hypot(...u) < 1e-2) u = [0, -1, 0];                        // a ring lying level: its near rim
      const ul = Math.hypot(...u), top = [r.c[0] + u[0] / ul * Rc, r.c[1] + u[1] / ul * Rc, r.c[2] + u[2] / ul * Rc + wr * (u[2] / ul)];
      if (top[2] < lift - this.reachBelowJoint) return { ring: 0, top: seam, dropped: true, picked: false };
      return { ring: selected, top, dropped: false, picked: true };
    },
    note: 'The tweezers hold the top ring with its seam at the work point, so the chain is not dragged about here.',
  },
  block: {
    id: 'block',
    name: 'Lying on the block',
    glb: './setup_block.glb',
    // `support` is the block's box (doc mm): { min, max }
    restPose(chain, support) { return { x: 0, y: 0, z: support.max[2] - chainBottom(chain), rot: 0 }; },
    // How far the chain may go: its centre stays where the whole section is still on the block,
    // and no lower than resting on it. `lift` is how far it may be held above the block.
    limits(chain, support, rot, lift = 30) {
      const b = chainBox(chain, { x: 0, y: 0, z: 0, rot }), rest = support.max[2] - chainBottom(chain);
      const span = (a) => { const lo = support.min[a] - b.min[a], hi = support.max[a] - b.max[a]; return lo <= hi ? [lo, hi] : [0, 0]; }; // too long to fit this way round: it stays centred
      return { x: span(0), y: span(1), z: [rest, rest + lift] };
    },
    clamp(chain, support, pose, lift) {
      const l = this.limits(chain, support, pose.rot, lift), cl = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
      return { x: cl(pose.x, l.x), y: cl(pose.y, l.y), z: cl(pose.z, l.z), rot: pose.rot };
    },
    // What the page does with any request (a slider, a drag, a click on a ring): the pose it
    // really takes, the joint, and what had to give.
    //   locked: the chain is held (the third hand is parked over it): it stays at rest.
    //   jointMaxX: the torch comes in from the right, past the fan; a joint further right than this
    //   is out of its reach, so the chain is slid left to bring the joint back, or, if the block
    //   leaves no room for that, the pick is dropped.
    resolve(chain, support, ask, { lift = 30, locked = false, selected = -1, jointMaxX = null } = {}) {
      const rest = this.restPose(chain, support);
      if (locked) return { pose: rest, selected: -1, joint: jointOf(chain, rest), slid: 0, dropped: false, locked: true };
      let pose = this.clamp(chain, support, ask, lift), sel = selected, joint = jointOf(chain, pose, sel), slid = 0, dropped = false;
      for (let i = 0; i < 4 && jointMaxX != null && joint.top[0] > jointMaxX + 1e-6; i++) {
        const lim = this.limits(chain, support, pose.rot, lift), x = Math.max(lim.x[0], pose.x - (joint.top[0] - jointMaxX));
        if (pose.x - x < 1e-6) { if (sel >= 0) { sel = -1; dropped = true; joint = jointOf(chain, pose, sel); continue; } break; }
        slid += pose.x - x; pose = { ...pose, x }; joint = jointOf(chain, pose, sel);
      }
      return { pose, selected: sel, joint, slid, dropped, locked: false, reachable: jointMaxX == null || joint.top[0] <= jointMaxX + 1e-6 };
    },
    note: 'The chain stays on the block: it cannot be pushed off its edge or down into it.',
  },
};
