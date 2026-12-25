// Turns a chain-designer link into the list of rings to draw. No three.js here,
// so the self-test can check the sizes under node.
//
// The sizing (design) and the weave geometry (cellRings) are the chain designer's
// own modules, copied unchanged into ../chain-designer/. Only the address parsing
// is rewritten here, because the designer's readHash lives in its DOM-bound main.js.
import { WEAVES, cellRings } from '../chain-designer/weaves.js';
import { METALS, MM_PER_IN, design, available } from '../chain-designer/design.js';
import { CLASPS } from '../chain-designer/clasps.js';

// The default chain under the scope: Byzantine, 18k yellow gold.
export const DEFAULT_HASH = 'weave=byzantine&metal=18ky&len=558.8&thick=4&view=neck&clasp=box-safety&by=weight&g=125&of=fine';

// The chain designer's own first-visit defaults (its src/defaults.js), design fields only.
const DEFAULTS = {
  weave: 'byzantine', metal: '18ky', lengthMm: 22 * MM_PER_IN, thick: 4, ar: null,
  sizeBy: 'thick', weight: 30, weightOf: 'alloy', clasp: 'none', stock: 'mm',
};

// Accepts any of: "#chain=<designer hash>", "#<designer hash>", a whole designer
// URL, with or without the "#", URL-encoded or not. Returns the designer hash
// (no "#") and this page's own extras, or null if there is no design in it.
export function extractHash(text) {
  let s = String(text || '').trim();
  if (!s) return null;
  if (s.includes('#')) s = s.slice(s.lastIndexOf('#') + 1); // a pasted URL, or a leading #
  let section = null;
  const sec = s.match(/(?:^|&)section=([0-9.]+)/);
  if (sec) { section = parseFloat(sec[1]); s = s.replace(/(^|&)section=[0-9.]+/, '$1'); }
  const m = s.match(/(?:^|&)chain=(.*)$/);
  if (m) s = m[1];
  if (/%3D/i.test(s)) { try { s = decodeURIComponent(s); } catch { /* leave as is */ } }
  if (s.includes('#')) s = s.slice(s.lastIndexOf('#') + 1); // an encoded whole URL
  s = s.replace(/^&+|&+$/g, '');
  if (!/(^|&)(weave|metal|len|thick|ar|g|clasp|by)=/.test(s)) return section != null ? { hash: '', section } : null;
  return { hash: s, section };
}

// The same fields, limits and fallbacks as the chain designer's readHash.
export function requestFromHash(hash) {
  const q = new URLSearchParams(hash || '');
  const st = { ...DEFAULTS };
  const num = (k, lo, hi) => { const v = parseFloat(q.get(k)); return Number.isFinite(v) && v >= lo && v <= hi ? v : null; };
  if (available().includes(q.get('weave'))) st.weave = q.get('weave');
  if (METALS.some((m) => m.id === q.get('metal'))) st.metal = q.get('metal');
  st.lengthMm = num('len', 10, 5000) ?? st.lengthMm;
  st.thick = num('thick', 1.5, 14) ?? st.thick;
  st.ar = num('ar', 1, 12);
  if (q.has('stock')) st.stock = { mm: 'mm', awg: 'awg', 1: 'awg' }[q.get('stock')] || '';
  if (CLASPS.some((c) => c.id === q.get('clasp'))) st.clasp = q.get('clasp');
  if (q.get('by') === 'weight') st.sizeBy = 'weight';
  st.weight = num('g', 0.1, 100000) ?? st.weight;
  if (q.get('of') === 'fine') st.weightOf = 'fine';
  return st;
}

// The designer's sizes for a hash, plus the rings of a straight cut section of
// about `sectionMm`, centred on x = 0. Ring centres and normals are in mm in the
// chain's own frame: x along the chain, y across, z up through its thickness
// (the chain designer's close-up layout, without its clasp).
export function chainFromHash(hash, sectionMm = 80) {
  const req = requestFromHash(hash);
  const d = design(req);
  const WD = d.WD, weave = d.def;
  const shown = Math.min(d.units, Math.max(1, Math.round(sectionMm / d.unitMm)));
  const cells = [];
  for (let k = 0; k < shown; k++) cells.push(...cellRings(weave, d.p, k));
  // a section ends as the chain does: on the joining pair that closes the last knot
  if (weave.endCap) { const next = cellRings(weave, d.p, shown); for (const n of weave.endCap) cells.push(next[n]); }
  const rc = Math.cos(d.roll), rs = Math.sin(d.roll);
  const rings = cells.map((r) => ({
    c: [r.c[0] * WD, (r.c[1] * rc - r.c[2] * rs - d.cy) * WD, (r.c[1] * rs + r.c[2] * rc - d.cz) * WD],
    n: [r.n[0], r.n[1] * rc - r.n[2] * rs, r.n[1] * rs + r.n[2] * rc],
  }));
  const xs = rings.map((r) => r.c[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  for (const r of rings) r.c[0] -= mid;
  // How wide the section looks from straight above: the designer's "across" is the cylinder
  // the chain fits in; a camera overhead sees less. Measured from the ring circles themselves.
  let lo = Infinity, hi = -Infinity;
  const Rc = (d.ID + WD) / 2;
  for (const r of rings) {
    const reach = Rc * Math.sqrt(Math.max(0, 1 - r.n[1] * r.n[1] / (r.n[0] ** 2 + r.n[1] ** 2 + r.n[2] ** 2))) + WD / 2;
    lo = Math.min(lo, r.c[1] - reach); hi = Math.max(hi, r.c[1] + reach);
  }
  return {
    req, d, rings, seenMm: hi - lo,
    sectionMm: Math.max(...xs) - Math.min(...xs) + d.OD, // end to end over the wire
    weaveName: WEAVES[d.weave].name,
  };
}
