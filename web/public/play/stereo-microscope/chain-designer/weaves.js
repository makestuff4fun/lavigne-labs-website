// Weave geometry. Everything here is in units of the wire diameter (WD = 1),
// so a ring is a circle of radius (AR + 1) / 2 swept by a wire of radius 0.5,
// where AR = inner diameter / wire diameter. The chain runs along +x.
//
// A weave is a unit cell of rings plus a screw motion (shift L along x, turn
// `rot` about x) that carries one cell onto the next. `links` names which rings
// pass through which: [i, d, j] means ring i of cell k is linked with ring j of
// cell k + d. Every pair not named must be unlinked. tools/solve.mjs finds the
// parameters that make the chain as long as it can get with no wire overlapping
// (the chain pulled taut) and stores them per AR in weave-data.js.

const DEG = Math.PI / 180;

// Unit normal from two angles: t is the angle from the chain axis, q turns it about the axis.
function dir(t, q) {
  return [Math.cos(t), Math.sin(t) * Math.sin(q), Math.sin(t) * Math.cos(q)];
}

const GAP = 0.5 * 1.02; // half the spacing of two rings lying flat against each other

export const WEAVES = {
  plain: {
    name: 'Plain',
    aka: 'Cable, 1 in 1',
    blurb: 'Single rings, each turned a quarter turn from the last.',
    flatEnds: true, // the first ring lies flat, and every other ring after it
    ar: [2.6, 4, 7],
    reach: 2,
    params: [{ k: 'L', lo: 1, hi: 8, s: 0.2 }],
    rot: () => 90 * DEG,
    unit: () => [{ c: [0, 0, 0], n: [0, 0, 1] }],
    links: [[0, 1, 0]],
  },

  double: {
    name: 'Double',
    aka: '2 in 2',
    blurb: 'Rings in pairs. A fuller, heavier version of the plain chain.',
    flatEnds: true,
    ar: [3.3, 4.2, 7],
    reach: 2,
    params: [{ k: 'L', lo: 1, hi: 8, s: 0.2 }],
    rot: () => 90 * DEG,
    unit: () => [
      { c: [0, 0, GAP], n: [0, 0, 1] },
      { c: [0, 0, -GAP], n: [0, 0, 1] },
    ],
    links: [[0, 1, 0], [0, 1, 1], [1, 1, 0], [1, 1, 1]],
  },

  byzantine: {
    name: 'Byzantine',
    aka: 'Birdcage, Idiot’s Delight',
    blurb: 'Folded knots of four rings joined by a pair. Rope-like and supple.',
    // A chain with ends finishes on a joining pair at both ends, as it is built:
    // one more pair (rings 0 and 1 of the next cell) closes the last knot.
    endCap: [0, 1],
    flatEnds: true,
    // Usual AR 3.7, not the 3.5 often quoted: 3.5 is the tightest this model fits,
    // with no play left, and a chain made there is stiff and kinks.
    ar: [3.2, 3.7, 4.6],
    reach: 2,
    // T pair lies flat at x = 0. S pair hangs from it and splays sideways.
    // F pair hooks the far end of S and folds back above and below it.
    // The next T pair passes through both F rings, between the S rings.
    params: [
      { k: 'L', lo: 3, hi: 16, s: 0.3 },
      { k: 'xs', lo: 0.5, hi: 6, s: 0.2 },
      { k: 'ys', lo: 1.03, hi: 4, s: 0.2 },
      { k: 'a', lo: 0, hi: 70 * DEG, s: 0.1 },
      { k: 'back', lo: 0, hi: 4, s: 0.2 }, // how far the folded pair sits behind the splayed pair
      { k: 'zf', lo: 1.03, hi: 4, s: 0.2 },
      { k: 'b', lo: -85 * DEG, hi: 85 * DEG, s: 0.1 },
    ],
    rot: () => 90 * DEG,
    unit: ([, xs, ys, a, back, zf, b, xf = xs - back]) => [
      { c: [0, 0, GAP], n: [0, 0, 1] },
      { c: [0, 0, -GAP], n: [0, 0, 1] },
      { c: [xs, ys, 0], n: [-Math.sin(a), Math.cos(a), 0] },
      { c: [xs, -ys, 0], n: [Math.sin(a), Math.cos(a), 0] },
      { c: [xf, 0, zf], n: [-Math.sin(b), 0, Math.cos(b)] },
      { c: [xf, 0, -zf], n: [Math.sin(b), 0, Math.cos(b)] },
    ],
    links: [
      [0, 0, 2], [0, 0, 3], [1, 0, 2], [1, 0, 3],
      [2, 0, 4], [2, 0, 5], [3, 0, 4], [3, 0, 5],
      [4, 1, 0], [4, 1, 1], [5, 1, 0], [5, 1, 1],
    ],
  },

  box: {
    name: 'Box',
    aka: 'Inca Puno, Queen’s Link',
    blurb: 'Byzantine knots back to back with no joining pair. Square and dense.',
    ar: [4.2, 4.8, 5.6],
    reach: 3,
    // Splayed pair S at x = 0, folded pair F behind it; the next S passes through
    // both F rings between the S rings, so cells repeat without turning.
    params: [
      { k: 'L', lo: 1.5, hi: 12, s: 0.3 },
      { k: 'ys', lo: 1.03, hi: 4, s: 0.2 },
      { k: 'a', lo: 0, hi: 70 * DEG, s: 0.1 },
      { k: 'xf', lo: -4, hi: 1, s: 0.2 },
      { k: 'zf', lo: 1.03, hi: 4, s: 0.2 },
      { k: 'b', lo: -85 * DEG, hi: 85 * DEG, s: 0.1 },
    ],
    rot: () => 0,
    unit: ([, ys, a, xf, zf, b]) => [
      { c: [0, ys, 0], n: [-Math.sin(a), Math.cos(a), 0] },
      { c: [0, -ys, 0], n: [Math.sin(a), Math.cos(a), 0] },
      { c: [xf, 0, zf], n: [-Math.sin(b), 0, Math.cos(b)] },
      { c: [xf, 0, -zf], n: [Math.sin(b), 0, Math.cos(b)] },
    ],
    links: [
      [0, 0, 2], [0, 0, 3], [1, 0, 2], [1, 0, 3],
      [2, 1, 0], [2, 1, 1], [3, 1, 0], [3, 1, 1],
    ],
  },

  hp3: {
    name: 'Half Persian 3 in 1',
    aka: 'HP 3-1',
    blurb: 'Two rows of leaning, overlapping rings. A flat, slinky band.',
    ar: [3.9, 4.6, 6.5],
    reach: 4,
    flat: true,
    params: [
      { k: 'L', lo: 0.8, hi: 6, s: 0.15 },
      { k: 'd', lo: 0, hi: 4, s: 0.2 },
      { k: 'tA', lo: 5 * DEG, hi: 175 * DEG, s: 0.1 },
      { k: 'qA', lo: -180 * DEG, hi: 180 * DEG, s: 0.15, wrap: true },
      { k: 'tB', lo: 5 * DEG, hi: 175 * DEG, s: 0.1 },
      { k: 'qB', lo: -180 * DEG, hi: 180 * DEG, s: 0.15, wrap: true },
      { k: 's', lo: -4, hi: 4, s: 0.2 },
      { k: 'zb', lo: -3, hi: 3, s: 0.2 },
    ],
    rot: () => 0,
    unit: ([, d, tA, qA, tB, qB, s, zb]) => [
      { c: [0, d, 0], n: dir(tA, qA) },
      { c: [s, -d, zb], n: dir(tB, qB) },
    ],
    links: [[0, 0, 1], [0, -1, 1], [0, 1, 1]],
  },

  hp4: {
    name: 'Half Persian 4 in 1',
    aka: 'HP 4-1',
    blurb: 'Two interlocked rows in a herringbone. Wider and firmer than 3 in 1.',
    ar: [4.6, 5.4, 7.5],
    reach: 5,
    flat: true,
    // Row B is row A mirrored side to side and shifted half a pitch.
    params: [
      { k: 'L', lo: 0.8, hi: 6, s: 0.15 },
      { k: 'd', lo: 0, hi: 5, s: 0.2 },
      { k: 't', lo: 5 * DEG, hi: 175 * DEG, s: 0.1 },
      { k: 'q', lo: -180 * DEG, hi: 180 * DEG, s: 0.15, wrap: true },
    ],
    rot: () => 0,
    unit: ([L, d, t, q]) => {
      const n = dir(t, q);
      return [
        { c: [0, d, 0], n },
        { c: [L / 2, -d, 0], n: [n[0], -n[1], n[2]] },
      ];
    },
    links: [[0, 0, 1], [0, -1, 1], [0, 1, 1], [0, -2, 1]],
  },

  fp6: {
    name: 'Full Persian',
    aka: 'FP 6 in 1',
    blurb: 'Four rows of leaning rings round a hollow core. A square, rope-like chain.',
    ar: [5.4, 6, 7.5],
    reach: 9,
    // Each ring is the last one turned a quarter turn and moved along, so the
    // rings fall into four rows. A ring links the three nearest rings in each
    // row beside its own (1, 3 and 5 steps away) and none in the row opposite.
    // The solver fits this from AR 5.5, which is where makers say it starts.
    params: [
      { k: 'L', lo: 0.3, hi: 4, s: 0.1 },
      { k: 'rho', lo: 0, hi: 5, s: 0.15 },
      { k: 't', lo: 5 * DEG, hi: 175 * DEG, s: 0.1 },
      { k: 'q', lo: -180 * DEG, hi: 180 * DEG, s: 0.15, wrap: true },
    ],
    rot: () => 90 * DEG,
    unit: ([, rho, t, q]) => [{ c: [0, rho, 0], n: dir(t, q) }],
    links: [[0, 1, 0], [0, 3, 0], [0, 5, 0]],
  },

  jpl3: {
    name: 'Jens Pind',
    aka: 'JPL 3',
    blurb: 'Every ring passes through the two before it. A tight, round, three-sided rope.',
    ar: [2.75, 2.95, 3.2],
    reach: 7,
    params: [
      { k: 'L', lo: 0.3, hi: 4, s: 0.1 },
      { k: 'rho', lo: 0, hi: 2.5, s: 0.1 },
      { k: 't', lo: 5 * DEG, hi: 175 * DEG, s: 0.1 },
      { k: 'q', lo: -180 * DEG, hi: 180 * DEG, s: 0.15, wrap: true },
    ],
    rot: () => 120 * DEG,
    unit: ([, rho, t, q]) => [{ c: [0, rho, 0], n: dir(t, q) }],
    links: [[0, 1, 0], [0, 2, 0]],
  },

  spiral: {
    name: 'Spiral',
    aka: 'Spiral 4 in 1, Rope',
    blurb: 'The Jens Pind linkage in larger rings, so it relaxes into a twisting rope.',
    ar: [3.8, 4.6, 6],
    reach: 7,
    params: [
      { k: 'L', lo: 0.3, hi: 5, s: 0.1 },
      { k: 'rho', lo: 0, hi: 3.5, s: 0.1 },
      { k: 't', lo: 5 * DEG, hi: 175 * DEG, s: 0.1 },
      { k: 'q', lo: -180 * DEG, hi: 180 * DEG, s: 0.15, wrap: true },
      { k: 'th', lo: 12 * DEG, hi: 75 * DEG, s: 0.08 },
    ],
    rot: (p) => p[4],
    unit: ([, rho, t, q]) => [{ c: [0, rho, 0], n: dir(t, q) }],
    links: [[0, 1, 0], [0, 2, 0]],
  },
};

export const WEAVE_ORDER = ['byzantine', 'plain', 'double', 'box', 'jpl3', 'spiral', 'hp3', 'hp4', 'fp6'];

// Rings of cell k: the unit cell turned k * rot about x and moved k * L along x.
export function cellRings(weave, p, k, out = []) {
  const base = weave.unit(p);
  const L = p[0];
  const ang = weave.rot(p) * k;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  for (const r of base) {
    const [cx, cy, cz] = r.c, [nx, ny, nz] = r.n;
    out.push({
      c: [cx + k * L, cy * cs - cz * sn, cy * sn + cz * cs],
      n: [nx, ny * cs - nz * sn, ny * sn + nz * cs],
    });
  }
  return out;
}

// Linear interpolation of the solved parameters at a given AR.
// `table` is weave-data.js's entry: { ar: [...], p: [[...], ...], w: [...], h: [...] }.
export function paramsAt(table, AR) {
  const a = table.ar;
  const x = Math.min(Math.max(AR, a[0]), a[a.length - 1]);
  let i = 0;
  while (i < a.length - 2 && a[i + 1] < x) i++;
  const f = a.length > 1 ? (x - a[i]) / (a[i + 1] - a[i]) : 0;
  const j = Math.min(i + 1, a.length - 1);
  const mix = (u, v) => u + (v - u) * f;
  return {
    p: table.p[i].map((v, n) => mix(v, table.p[j][n])),
    w: mix(table.w[i], table.w[j]),
    h: mix(table.h[i], table.h[j]),
    cy: mix(table.cy[i], table.cy[j]),
    cz: mix(table.cz[i], table.cz[j]),
  };
}
