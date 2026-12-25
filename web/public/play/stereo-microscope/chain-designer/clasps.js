// Clasps, described as simple solids so the same description gives the drawing,
// the length the clasp takes out of the chain, and a rough weight.
//
// Clasp coordinates: x runs along the chain from 0 to `length`, y is across,
// z is up off the table. Each end is a jump ring whose wire sits at x = 0 or
// x = length, where it passes through the last ring of the chain.
//
// Parts: torus (R mean radius, r wire radius; plane 'flat' lies on the table,
// 'stand' stands on edge in line with the chain), tube (round wire along points,
// optionally closed), bar (rod between two points with rounded ends), ball,
// box (centre, sizes along x, y, z, and a corner radius).

export const CLASPS = [
  { id: 'none', name: 'None', blurb: 'An endless loop that slips over the head.' },
  { id: 'lobster', name: 'Lobster', blurb: 'Sprung claw onto a ring. The usual choice for necklaces and bracelets.' },
  { id: 'lobster-long', name: 'Long lobster', blurb: 'A longer lobster with a straight-sided, round-cornered body. Sits flatter and suits heavier chain.' },
  { id: 'spring', name: 'Spring ring', blurb: 'Small round sprung ring. Light, for fine chains.' },
  { id: 'toggle', name: 'Toggle', blurb: 'A bar through a large ring. Easy to fasten, and a feature in itself.' },
  { id: 's', name: 'S-hook', blurb: 'A plain S of heavy wire. Traditional with handmade chain.' },
  { id: 'box', name: 'Box', blurb: 'A sprung tongue that clicks into a box. Neat and flat, for light and medium chains.' },
  { id: 'box-safety', name: 'Box with safeties', blurb: 'A box clasp with a figure-eight safety catch on each side. The one for heavy chains.' },
  { id: 'barrel', name: 'Magnetic barrel', blurb: 'Two halves that pull together. Easiest to fasten one-handed.' },
];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const TORUS = (R, r) => 2 * Math.PI * Math.PI * R * r * r;

// `width` is the chain's thickness in mm; the clasp is sized to suit it.
// `chain` gives the chain's wire and ring inner diameter, for parts made to match it.
export function claspFor(style, width, chain = {}) {
  const info = CLASPS.find((c) => c.id === style) || CLASPS[0];
  if (info.id === 'none') return { ...info, parts: [], length: 0, volume: 0 };
  const g = clamp(width, 2.5, info.id.startsWith('box') ? 12 : 8);
  const jw = clamp(g * 0.2, 0.6, 1.4) / 2; // jump ring wire radius
  const jr = jw * 4.6;                     // jump ring mean radius
  const parts = [];
  let volume = 0;
  const torus = (x, R, r, plane, y = 0, z = 0) => { parts.push({ type: 'torus', x, y, z, R, r, plane }); volume += TORUS(R, r); };
  const jump = (x) => torus(x, jr, jw, 'stand');
  let x = jr; // centre of the first jump ring; its outer wire is at x = 0
  if (!info.id.startsWith('box')) jump(x);

  if (info.id === 'lobster' || info.id === 'spring') {
    const lr = jw * 3.2, lt = jw * 0.85;             // the clasp's own tail loop
    const xt = x + jr + lr * 0.4; torus(xt, lr, lt, 'flat');
    const rb = clamp(g * 0.2, 0.75, 1.5) / (info.id === 'spring' ? 1.25 : 1);
    const len = info.id === 'lobster' ? clamp(g * 2.4, 8, 15) : clamp(g * 1.5, 5.5, 9);
    const wid = info.id === 'lobster' ? len * 0.56 : len;
    const xc = xt + lr + len / 2 - rb;               // centre of the body
    const pts = [];
    for (let i = 0; i < 28; i++) {
      const t = (2 * Math.PI * i) / 28, taper = info.id === 'lobster' ? 0.72 + 0.28 * Math.cos(t) : 1;
      pts.push([xc + (len / 2) * Math.cos(t), (wid / 2) * Math.sin(t) * taper, 0]);
    }
    parts.push({ type: 'tube', pts, r: rb, closed: true });
    volume += Math.PI * rb * rb * Math.PI * (len + wid) / 2 * 0.6; // the body is hollow for the spring
    parts.push({ type: 'ball', x: xc - len * 0.12, y: -(wid / 2) * 0.86 - rb * 0.9, z: 0, r: rb * 0.85 }); // thumb lever
    const cr = jr * 1.25;                            // the ring it catches
    const xr = xc + len / 2 - rb - jw + cr; torus(xr, cr, jw, 'stand');
    x = xr + cr - jr;                                // so the clasp ends at the catch ring's far wire
    return { ...info, parts, volume, length: xr + cr };
  }

  if (info.id === 'lobster-long') {
    // A round-cornered rectangle: the back half is the solid body that houses the
    // spring, the front half is the hook, closed by the gate along its lower side.
    const lr = jw * 3.2, xt = x + jr + lr * 0.4; torus(xt, lr, jw * 0.85, 'flat');
    const len = clamp(g * 3.3, 11, 22), wid = len * 0.4, rb = clamp(g * 0.17, 0.7, 1.3), thick = rb * 2.3;
    const x0 = xt + lr - rb * 0.5, solid = len * 0.5, corner = wid * 0.32;
    parts.push({ type: 'box', x: x0 + solid / 2, y: 0, z: 0, sx: solid, sy: wid, sz: thick, round: Math.min(corner, thick * 0.45) });
    volume += solid * wid * thick * 0.75;
    const xa = x0 + solid - rb, xn = x0 + len - rb, ya = wid / 2 - rb, pts = [[xa, ya, 0]];
    for (let i = 0; i <= 8; i++) { const a = Math.PI / 2 - (i / 8) * (Math.PI / 2); pts.push([xn - corner + corner * Math.cos(a), ya - corner + corner * Math.sin(a), 0]); }
    for (let i = 0; i <= 8; i++) { const a = -(i / 8) * (Math.PI / 2); pts.push([xn - corner + corner * Math.cos(a), -ya + corner + corner * Math.sin(a), 0]); }
    pts.push([xa + (xn - xa) * 0.45, -ya, 0]);           // the hook stops short: the gap is the gate
    parts.push({ type: 'tube', pts, r: rb, closed: false });
    volume += Math.PI * rb * rb * (2 * (xn - xa) + wid);
    parts.push({ type: 'bar', a: [xa, -ya, 0], b: [xa + (xn - xa) * 0.42, -ya, 0], r: rb * 0.62 });  // the gate
    parts.push({ type: 'box', x: x0 + solid * 0.62, y: -wid / 2 - rb * 0.55, z: 0, sx: solid * 0.3, sy: rb * 1.5, sz: thick * 0.7, round: rb * 0.3 }); // thumb lever
    const cr = jr * 1.25, xr = xn - rb - jw + cr; torus(xr, cr, jw, 'stand');
    return { ...info, parts, volume, length: xr + cr };
  }

  if (info.id === 'box' || info.id === 'box-safety') {
    const safety = info.id === 'box-safety';
    const len = clamp(g * (safety ? 1.7 : 1.5), safety ? 8 : 6, safety ? 18 : 12);
    let wid = clamp(g * (safety ? 1.05 : 0.95), 3.5, 12), tall = clamp(g * 0.58, 2.6, 6.5);
    const sheet = 0.5, plate = 0.9;
    // No jump rings: a pair of half rings is soldered straight onto each end and
    // the chain's end rings close through them. (Brian: a single loop and jump
    // ring "is not looking strong".) They are halves of the chain's own rings,
    // same diameter and wire, and lie across the long axis of the end face where
    // there is room for that. Both ends are alike: "symmetry and beauty are related".
    const cid = chain.id || g * 0.6, cwd = chain.wd || g * 0.18;
    const hw = cwd / 2, mean = (cid + cwd) / 2;
    wid = Math.max(wid, cid + 2 * cwd + 0.5); tall = Math.max(tall, 2.4 * cwd + 1);
    const reach = cid / 2 + cwd + 0.25;     // from the chain's end ring centre to the face, clearing the ring
    const halfRings = (xFace, dir) => {
      for (const z of [hw * 1.08, -hw * 1.08]) {
        const pts = [];
        for (let i = 0; i <= 18; i++) { const a = -Math.PI / 2 + (i / 18) * Math.PI; pts.push([xFace + dir * mean * Math.cos(a), mean * Math.sin(a), z]); }
        parts.push({ type: 'tube', pts, r: hw, closed: false });
        volume += Math.PI * hw * hw * Math.PI * mean;
      }
    };
    const x0 = reach;                                                 // the box's end face
    halfRings(x0, -1);
    parts.push({ type: 'box', x: x0 + len / 2, y: 0, z: 0, sx: len, sy: wid, sz: tall, round: Math.min(0.6, tall * 0.15) });
    volume += 2 * (len * wid + len * tall + wid * tall) * sheet;
    volume += len * 0.85 * wid * 0.7 * 0.35 * 2;                      // the folded tongue inside
    const xp = x0 + len + 0.18 + plate / 2;                           // the tongue's end plate, a hair off the box
    parts.push({ type: 'box', x: xp, y: 0, z: 0, sx: plate, sy: wid, sz: tall, round: 0.25 });
    volume += plate * wid * tall;
    parts.push({ type: 'box', x: x0 + len * 0.8, y: 0, z: tall / 2 + 0.25, sx: len * 0.17, sy: wid * 0.36, sz: 0.9, round: 0.3 }); // push tab
    if (safety) {
      // Each catch is a figure eight of wire down the side: hinged on a post by
      // the end plate, snapped over a ball on the box.
      const sw = clamp(g * 0.065, 0.35, 0.6), span = clamp(len * 0.6, 5, 10), hz = tall * 0.46, xm = xp - span * 0.36;
      for (const side of [1, -1]) {
        const y = side * (wid / 2 + sw * 1.15), pts = [];
        for (let i = 0; i < 40; i++) {
          const t = (2 * Math.PI * i) / 40, sn = Math.sin(t);
          pts.push([xm + (span / 2) * Math.cos(t), y, hz * sn * (1 - 0.78 * sn * sn)]);
        }
        parts.push({ type: 'tube', pts, r: sw, closed: true });
        volume += Math.PI * sw * sw * span * 2.3;
        for (const e of [1, -1]) { parts.push({ type: 'ball', x: xm + e * span * 0.36, y: side * (wid / 2 + sw * 0.9), z: 0, r: sw * 1.7 }); volume += 4.19 * (sw * 1.7) ** 3; }
      }
    }
    halfRings(xp + plate / 2, 1);
    return { ...info, parts, volume, length: xp + plate / 2 + reach };
  }

  if (info.id === 'toggle') {
    const tr = clamp(g * 1.35, 4.5, 9), tt = clamp(g * 0.24, 0.9, 1.7) / 2 * 1.6;
    const lr = jw * 3, xl = x + jr + lr * 0.4; torus(xl, lr, jw * 0.9, 'flat');   // loop on the ring
    const xc = xl + lr + tr; torus(xc, tr, tt, 'flat');
    const half = tr * 1.45;                                                      // the bar, resting across the ring
    parts.push({ type: 'bar', a: [xc, -half, tt * 2], b: [xc, half, tt * 2], r: tt });
    volume += Math.PI * tt * tt * 2 * half;
    const xb = xc + tt + lr * 0.7; torus(xb, lr, jw * 0.9, 'stand', 0, tt * 2);   // loop on the bar
    const xe = xb + lr * 0.6 + jr; jump(xe);
    return { ...info, parts, volume, length: xe + jr };
  }

  if (info.id === 's') {
    // An S lying along the chain, of heavy wire. Each lobe is most of a circle,
    // so its tip comes back near the middle and a ring has to be worked in past it.
    // The two circles touch at the centre, where the wire crosses from one to the other.
    const len = clamp(g * 3, 10, 22), lobe = len / 4, rs = clamp(g * 0.2, 0.7, 1.6);
    const x0 = x + jr - rs - jw;                     // the first jump ring sits inside the first lobe
    const turn = (305 * Math.PI) / 180, pts = [];
    for (let i = 0; i <= 30; i++) { const a = -turn + (i / 30) * turn; pts.push([x0 + lobe + lobe * Math.cos(a), -lobe * Math.sin(a), 0]); }
    for (let i = 1; i <= 30; i++) { const a = Math.PI + (i / 30) * turn; pts.push([x0 + 3 * lobe + lobe * Math.cos(a), lobe * Math.sin(a), 0]); }
    parts.push({ type: 'tube', pts, r: rs, closed: false });
    volume += Math.PI * rs * rs * (2 * turn * lobe);
    const xe = x0 + 4 * lobe - rs - jw + jr; jump(xe);  // and the last one inside the second lobe
    return { ...info, parts, volume, length: xe + jr };
  }

  // magnetic barrel: two short cylinders with a hair of a gap, a loop on each end
  const rad = clamp(g * 0.5, 2, 4), half = clamp(g * 1.1, 3.5, 7), lr = jw * 2.6;
  const xl = x + jr + lr * 0.3; torus(xl, lr, jw * 0.9, 'flat');
  const x0 = xl + lr * 0.7;
  parts.push({ type: 'bar', a: [x0 + rad * 0.45, 0, 0], b: [x0 + half - 0.12, 0, 0], r: rad, flat: true });
  parts.push({ type: 'bar', a: [x0 + half + 0.12, 0, 0], b: [x0 + 2 * half - rad * 0.45, 0, 0], r: rad, flat: true });
  volume += Math.PI * rad * rad * 2 * half * 0.4; // thin shell, magnets apart
  const xr = x0 + 2 * half + lr * 0.7; torus(xr, lr, jw * 0.9, 'flat');
  const xe = xr + lr * 0.3 + jr; jump(xe);
  return { ...info, parts, volume, length: xe + jr };
}

// On a heavy chain the clasp must not be a single point of failure. Brian's own
// 66 g byzantine lost its lobster clasp three times in twenty years; a box clasp
// wears too, but its two safeties hold the chain when the tongue lets go.
export const HEAVY_GRAMS = 75; // Brian's figure, 2026-12-05

// A warning for this clasp on a chain of this weight, or '' when it is a sound choice.
export function claspWarning(style, grams, metalId) {
  if (style === 'box-safety') {
    return metalId === '22ky' ? 'In 22k the tongue is too soft to stay sprung. Have it made in 14k or 18k inside the 22k box.' : '';
  }
  if (grams < HEAVY_GRAMS || style === 'none') return '';
  const why = {
    lobster: 'A lobster hangs the whole chain on one small spring, with nothing behind it when that fails.',
    'lobster-long': 'A lobster hangs the whole chain on one small spring, with nothing behind it when that fails.',
    spring: 'A spring ring is the lightest clasp there is and has nothing behind it when its spring fails.',
    toggle: 'A toggle has no lock and can work free when the chain goes slack.',
    s: 'An S-hook has no lock and opens up as the wire is worked.',
    barrel: 'A magnet will not hold this weight against a tug.',
    box: 'A box clasp\u2019s tongue loosens with wear, and without safeties nothing holds the chain when it lets go.',
  }[style];
  return `This chain weighs about ${Math.round(grams)} g. ${why}`;
}
