// Turns a design request (weave, metal, length, thickness, proportion) into
// the maker's numbers: wire diameter, ring diameter, ring count, weight.
import DATA from './weave-data.js';
import { WEAVES, paramsAt } from './weaves.js';
import { claspFor } from './clasps.js';

// Densities in g/cm3 are typical figures; the exact value depends on the alloy.
export const METALS = [
  { id: '22ky', purity: 0.9167, fine: 'fine gold (24k)', name: '22k yellow gold', density: 17.8, color: '#f2b53a', rough: 0.2 },
  { id: '18ky', purity: 0.75, fine: 'fine gold (24k)', name: '18k yellow gold', density: 15.5, color: '#e9bd5c', rough: 0.18 },
  { id: '18kr', purity: 0.75, fine: 'fine gold (24k)', name: '18k rose gold', density: 15.1, color: '#e3a07f', rough: 0.18 },
  { id: '18kw', purity: 0.75, fine: 'fine gold (24k)', name: '18k white gold', density: 15.7, color: '#d9d5c8', rough: 0.17 },
  { id: '14ky', purity: 0.5833, fine: 'fine gold (24k)', name: '14k yellow gold', density: 13.1, color: '#e0c47f', rough: 0.18 },
  { id: '14kr', purity: 0.5833, fine: 'fine gold (24k)', name: '14k rose gold', density: 13.2, color: '#dd9f88', rough: 0.18 },
  { id: '14kw', purity: 0.5833, fine: 'fine gold (24k)', name: '14k white gold', density: 12.7, color: '#d6d4cb', rough: 0.17 },
  { id: 'ag925', purity: 0.925, fine: 'fine silver', name: 'Sterling silver', density: 10.36, color: '#dcdfe0', rough: 0.15 },
];

export const MM_PER_IN = 25.4;
const MANDREL_STEP = 0.25;
export const WIRE_STEP = 0.05;

export function awgDiameter(gauge) { return 0.127 * Math.pow(92, (36 - gauge) / 39); }

export function nearestAwg(mm) {
  let best = 8;
  for (let g = 8; g <= 34; g++) if (Math.abs(Math.log(awgDiameter(g) / mm)) < Math.abs(Math.log(awgDiameter(best) / mm))) best = g;
  return best;
}

// The aspect ratios the solved geometry covers, and the usual one for the weave.
export function arRange(weaveId) {
  const a = DATA[weaveId].ar;
  const lo = a[0], hi = a[a.length - 1];
  return { lo, hi, usual: Math.min(hi, Math.max(lo, WEAVES[weaveId].ar[1])) };
}

export function available() { return Object.keys(DATA); }

// Size the chain either by its thickness or by how much metal goes into it.
// `weight` is in grams, of the alloy itself or (weightOf 'fine') of the pure metal
// that will be alloyed down. At a fixed length and proportion the weight goes as
// the square of the wire diameter, so a few rounds of rescaling land on it.
export function design(req) {
  if (req.sizeBy !== 'weight' || !(req.weight > 0)) return sized(req);
  const m = METALS.find((x) => x.id === req.metal) || METALS[1];
  const target = req.weightOf === 'fine' ? req.weight / m.purity : req.weight;
  let thick = 4, d;
  for (let i = 0; i < 8; i++) {
    d = sized({ ...req, thick });
    // the clasp's share comes off the target first; the chain rings scale with the wire squared
    thick = Math.min(40, Math.max(0.6, thick * Math.sqrt(Math.max(target - d.claspGrams, target * 0.02) / d.chainGrams)));
  }
  d = sized({ ...req, thick });
  return { ...d, target };
}

function sized({ weave, metal, lengthMm, thick, ar, stock, clasp: claspStyle }) {
  const def = WEAVES[weave], table = DATA[weave];
  const range = arRange(weave);
  let AR = Math.min(range.hi, Math.max(range.lo, ar ?? range.usual));
  let geo = paramsAt(table, AR);
  let WD = thick / geo.w, ID = AR * WD;
  let gauge = null, stockNote = '';

  if (stock) {
    // 'mm': a metric draw plate in 0.05 mm steps (Brian's, confirmed 2026-12-05; he
    // draws his own wire in China, where AWG is not the standard). Anything else truthy: AWG gauges.
    if (stock === 'mm') WD = Math.max(WIRE_STEP, Math.round(WD / WIRE_STEP) * WIRE_STEP);
    else { gauge = nearestAwg(WD); WD = awgDiameter(gauge); }
    let step = MANDREL_STEP;
    let lo = Math.ceil((range.lo * WD) / step - 1e-9) * step, hi = Math.floor((range.hi * WD) / step + 1e-9) * step;
    if (lo > hi) { // the weave's range is narrower than one mandrel step at this wire size
      step = 0.05;
      lo = Math.ceil((range.lo * WD) / step - 1e-9) * step; hi = Math.floor((range.hi * WD) / step + 1e-9) * step;
      stockNote = `No 0.25 mm mandrel suits ${def.name} in ${gauge != null ? gauge + ' AWG' : WD.toFixed(2) + ' mm'} wire, so the ring size is given to 0.05 mm.`;
    }
    ID = Math.min(hi, Math.max(lo, Math.round((AR * WD) / step) * step));
    AR = Math.min(range.hi, Math.max(range.lo, ID / WD));
    geo = paramsAt(table, AR);
  }

  const per = def.unit(geo.p).length;
  const unitMm = geo.p[0] * WD;
  // the clasp is sized to the chain and its length comes out of the chain's
  let clasp = claspFor(claspStyle, geo.w * WD, { wd: WD, id: ID });
  // An endless loop is a whole number of unit cells. A chain with ends runs from
  // the centre of its first ring to the centre of its last, which is one cell
  // short of that plus the spread of rings inside a cell.
  const xs = def.unit(geo.p).map((r) => r.c[0] * WD), first = Math.min(...xs), spread = Math.max(...xs) - first;
  // Some weaves finish a chain with a few extra rings (`endCap`): then the last
  // ring is the first ring of one more cell, a whole number of cells from the start.
  const cap = clasp.length && def.endCap ? def.endCap : [];
  let units = !clasp.length ? Math.max(1, Math.round(lengthMm / unitMm))
    : cap.length ? Math.max(1, Math.round((lengthMm - clasp.length) / unitMm))
      : Math.max(1, Math.round((lengthMm - clasp.length - spread) / unitMm) + 1);
  // A box clasp's half rings lie flat on both ends, so both end rings of the
  // chain must stand on edge. These weaves turn a quarter turn per cell: the
  // chain is rolled a quarter turn to stand its first ring up, and the cell
  // count is chosen so the last ring matches.
  let extraMm = 0, rollBy = 0;
  if (clasp.id.startsWith('box') && def.flatEnds) {
    rollBy = Math.PI / 2;
    if (cap.length) {
      // Byzantine: an even number of knots ends alike. An odd number needs one
      // more joining pair to turn the end round, which also gives finer steps of length.
      const pair = paramsAt(DATA.double, AR).p[0] * WD;
      let best = null;
      for (const u of [units - 1, units, units + 1]) {
        if (u < 1) continue;
        const extra = u % 2 ? pair : 0, miss = Math.abs(u * unitMm + extra + clasp.length - lengthMm);
        if (!best || miss < best.miss) best = { u, extra, miss };
      }
      units = best.u; extraMm = best.extra;
    } else if (units % 2 === 0) {
      units += (lengthMm - clasp.length - spread) / unitMm + 1 >= units ? 1 : -1; // an odd count ends as it began
      units = Math.max(1, units);
    }
  }
  const chainMm = (!clasp.length || cap.length ? units * unitMm : (units - 1) * unitMm + spread) + extraMm;
  const rings = units * per + cap.length + (extraMm ? cap.length : 0);
  const ringWire = Math.PI * (ID + WD);                       // centre-line length of one ring
  const volume = Math.PI * (WD / 2) ** 2 * ringWire * rings;  // mm3
  const m = METALS.find((x) => x.id === metal) || METALS[1];

  return {
    weave, def, metal: m, AR, WD, ID, OD: ID + 2 * WD, gauge, stockNote,
    p: geo.p, cy: geo.cy, cz: geo.cz, per, units, rings, unitMm,
    width: geo.w * WD, height: geo.h * WD, flat: !!def.flat, roll: (table.roll || 0) + rollBy, extraMm,
    lengthMm: chainMm + clasp.length, chainMm, firstMm: clasp.length && !cap.length ? first : 0, cap,
    clasp, claspGrams: (clasp.volume / 1000) * m.density,
    wireMm: ringWire * rings,
    // weight counts the clasp, taken as the same metal as the chain
    chainGrams: (volume / 1000) * m.density,
    grams: ((volume + clasp.volume) / 1000) * m.density,
    fineGrams: ((volume + clasp.volume) / 1000) * m.density * m.purity,
    range,
  };
}
