// Camera model of the shared-objective stereo microscope. Pure maths, no three.js,
// so tools/selftest.mjs can run it under node.
//
// Frame (docs/stereo-microscope-setup.md): mm, origin = centre of the work plane,
// +Z up, +X along the camera baseline (left camera at -X), +Y away from the user.
//
// Each eye is a pinhole at (-30 or +30, 0, f) looking straight down, with an
// off-axis frustum whose centre line passes through the origin (f = the objective's
// focal length = its height above the work). That is what the common main objective
// does: both sensors see the same rectangle at Z = 0, with no toe-in and so no
// keystone. Image up is +Y.
//
// A setup `s` is { f, lens, zoom, hole }: objective focal length, M12 lens focal
// length, digital zoom, and the hole of the aperture washer on the lens front in mm
// (Infinity = no washer).

export const BASELINE = 60;        // mm between the two M12 lens axes
export const SENSOR = [5.76, 3.6]; // mm, AR0234 active area per eye (16:10)
// Lens bodies, as the Blender model builds them (build.py M12): overall length, front and middle
// diameter, back focal length (thread end to the sensor plane) and how far the lens front, where the
// aperture washer sits, is above the cell's mounting plane. The M12 thread is the last 12.3 mm.
//  50: the seller's drawing ("50MM 无畸变 5MP", 2/3", F2.8).
//  75: an ESTIMATE pending Brian's measurement.  35, 25: estimates.
export const LENS_THREAD = 12.3;
export const LENS_BODY = {
  75: { len: 45.0, front: 20, mid: 20, bfl: 6.7, above: 6, source: 'estimate' },
  50: { len: 29.3, front: 22, mid: 17, bfl: 5.5, above: 5, source: 'drawing' },
  35: { len: 24.0, front: 22, mid: 17, bfl: 5.5, above: 5, source: 'estimate' },
  25: { len: 20.0, front: 22, mid: 17, bfl: 5.5, above: 5, source: 'estimate' },
};
export const WASHER = { od: 22, thick: 0.5 };
// mm from the objective's principal plane up to the lens front (and washer), for a given cell
export const stopAbove = (lens, ob = OBJECTIVES[0]) => ob.pp + LENS_BODY[lens].above;
// the sensor plane above the mounting plane, and how much higher than with the 50 mm lens the boards sit
export const sensorAboveMount = (lens) => LENS_BODY[lens].above + LENS_BODY[lens].len + LENS_BODY[lens].bfl;
export const boardsRaise = (lens) => sensorAboveMount(lens) - sensorAboveMount(50);
export const RIM = 4;              // mm of an objective's diameter lost to its cell: clear aperture = diameter - 4

// The three quick-swap steps, then the 100 mm f310 (listed in the doc only as an alternative part).
// `pp`: how far the cell's principal plane lies below its mounting plane (the model's cell_spec in
// build.py): 6 mm for the 12 mm cells; 11.4 for the 100 mm f310, whose lens is 23 mm thick.
export const OBJECTIVES = [
  { id: '75-350', dia: 75, f: 350, step: 1, pp: 6 },
  { id: '80-250', dia: 80, f: 250, step: 2, pp: 6 },
  { id: '100-202', dia: 100, f: 202, step: 3, pp: 6 },
  { id: '100-310', dia: 100, f: 310, step: 0, pp: 11.4 },
];
// The head is clamped so that the fitted cell's principal plane is at Z = f. What is clamped is the
// mounting plane (the housing's flange underside = the cell's top), at f + pp; the carriage and the
// post marks follow it: 0, -100, -148 and, for the f310 cell, -34.6 from step 1's.
export const mountZ = (ob) => ob.f + ob.pp;
export const carriageOffset = (ob, from = OBJECTIVES[0]) => mountZ(ob) - mountZ(from);
export const LENSES = [50, 75, 35, 25];      // M12 focal lengths; 50 mm is the main lens, 75 mm (1/1.8") the high-magnification one
export const HOLES = [Infinity, 9, 8, 6];    // no washer, then washer hole diameters in mm
export const LENS_FNUMBER = 2.8;             // the M12 lenses wide open
export const defaultZoom = () => 1;           // no digital zoom by default, whatever the lens (Brian, 2026-12-22)
export const DEFAULT = { f: 350, lens: 50, zoom: 1, hole: 8 };

// Quick-swap steps (doc, "Quick-swap objectives"): the 75 mm lenses stay on, the objective
// cell is swapped and the head clamped at that objective's mark on the post (objective at Z = f).
// "Find it" is the wide view: the 50 mm lenses under the step-1 objective.
export const PRESETS = [
  { id: 'step1', name: 'Step 1', lens: 75, obj: '75-350', hole: 8 },
  { id: 'step2', name: 'Step 2', lens: 75, obj: '80-250', hole: 8 },
  { id: 'step3', name: 'Step 3', lens: 75, obj: '100-202', hole: 8 },
  { id: 'find', name: 'Find it', lens: 50, obj: '75-350', hole: 8 },
];
export const presetSetup = (p, zoom = 1) => ({ f: OBJECTIVES.find((o) => o.id === p.obj).f, lens: p.lens, zoom, hole: p.hole });

// ---------- how big it looks in the headset ----------
// The app shows the uncropped 1920 x 1200 frame of one camera at 1:1 on a Quest Pro, about
// 22 px per degree: the frame spans about 87 x 55 degrees.
export const FRAME_PX = [1920, 1200];
export const HEADSET_PX_PER_DEG = 22;
export const HEADSET_FIELD_DEG = [106, 96];   // Quest Pro's visible field, roughly
export const frameDeg = () => [FRAME_PX[0] / HEADSET_PX_PER_DEG, FRAME_PX[1] / HEADSET_PX_PER_DEG];
// Angle an object of `mm` at the work takes up in the headset (the whole sensor frame is shown; digital zoom enlarges it).
export function apparentDeg(mm, s) {
  const { zoom } = full(s);
  return (mm / field({ ...s, zoom: 1 }).w) * FRAME_PX[0] / HEADSET_PX_PER_DEG * zoom;
}
// The distance (mm) at which the naked eye would see `mm` under that same angle.
export const nakedEyeDistanceMm = (mm, deg) => mm / (2 * Math.tan(deg * Math.PI / 360));
// Smallest detail the aperture passes, at the work (um): Rayleigh, 0.61 lambda / NA, lambda = 0.55 um.
export const resolutionUm = (s) => 0.61 * 0.55 / numericalAperture(s);
const full = (s) => ({ ...DEFAULT, ...s });

export const convergenceDeg = (f) => 2 * Math.atan(BASELINE / 2 / f) * 180 / Math.PI;

// Optical magnification and the field at the work plane.
export function field(s) {
  const { f, lens, zoom } = full(s);
  const mag = lens / f;
  return { mag, w: SENSOR[0] / mag / zoom, h: SENSOR[1] / mag / zoom };
}

export function eyePosition(side, s) { // side: -1 left, +1 right
  return [side * BASELINE / 2, 0, full(s).f];
}

// The eye sees from 150 mm under the objective down to 150 mm below the work plane.
export const clip = (s) => ({ near: full(s).f - 150, far: full(s).f + 150 });

// Column-major 4x4 matrices, as three.js stores them.
// View: world (doc frame) to eye space. The eye looks along -Z with +Y up, which
// is three's default camera orientation, so the view matrix is a translation.
export function viewMatrix(side, s) {
  const [ex, ey, ez] = eyePosition(side, s);
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -ex, -ey, -ez, 1];
}

// The frustum edges at the near plane (what Matrix4.makePerspective takes).
export function frustum(side, s) {
  const { w, h } = field(s), { f } = full(s), { near, far } = clip(s);
  const ex = side * BASELINE / 2, k = near / f;
  return { left: (-w / 2 - ex) * k, right: (w / 2 - ex) * k, top: (h / 2) * k, bottom: (-h / 2) * k, near, far };
}

// Same formula as THREE.Matrix4.makePerspective (WebGL clip space, z in -1..1).
export function projectionMatrix(side, s) {
  const { left: l, right: r, top: t, bottom: b, near: n, far: f } = frustum(side, s);
  return [
    2 * n / (r - l), 0, 0, 0,
    0, 2 * n / (t - b), 0, 0,
    (r + l) / (r - l), (t + b) / (t - b), -(f + n) / (f - n), -1,
    0, 0, -2 * f * n / (f - n), 0,
  ];
}

export function mulPoint(m, [x, y, z]) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
    m[3] * x + m[7] * y + m[11] * z + m[15],
  ];
}

// Doc-frame point to normalised image coordinates: x, y in -1..1 (+x right, +y up).
export function project(side, p, s) {
  const e = mulPoint(viewMatrix(side, s), p);
  const c = mulPoint(projectionMatrix(side, s), [e[0], e[1], e[2]]);
  return [c[0] / c[3], c[1] / c[3], c[2] / c[3]];
}

// ---------- aperture and depth of field ----------
// The pupil is the washer's hole, or the lens's own full aperture (focal / 2.8) if that is smaller.
export function pupilMm(s) { const { lens, hole } = full(s); return Math.min(hole, lens / LENS_FNUMBER); }
export const fNumber = (s) => full(s).lens / pupilMm(s);
// Seen from the work, through the objective.
export const numericalAperture = (s) => pupilMm(s) / 2 / full(s).f;
// Total depth of field, mm: the wave-optics term plus the pixel term (3 um pixels),
// DoF = 0.00055 / NA^2 + (0.003 / M) / NA, with M the optical magnification.
export function depthOfFieldMm(s) {
  const na = numericalAperture(s), M = field(s).mag;
  return 0.00055 / (na * na) + (0.003 / M) / na;
}
// Diameter of the blur disc, measured at the work (mm), for a point dz mm off the
// focus plane. Far from focus it is the geometric cone, pupil / f per mm; inside
// the depth of field it stays near zero (a soft knee at half the depth of field).
export function blurMm(dz, s) {
  const half = depthOfFieldMm(s) / 2;
  return (pupilMm(s) / full(s).f) * (Math.sqrt(dz * dz + half * half) - half);
}

// ---------- does the objective pass both beams? ----------
// Between the objective and an M12 lens, the light from one point of the work is a
// parallel bundle, as wide as the lens's pupil (see pupilMm), which must pass through
// the aperture washer at X = +-30, on the lens front, stopAbove(lens) mm over the
// objective. The bundle from the work point (x, y) is tilted by (x, y) / f, so where it
// crosses the objective it is the aperture disc moved sideways by stopAbove * (x, y) / f. Over the whole
// sensor field (zoom 1: the sensor sees it all, whatever the app crops) the footprint
// of one camera is the aperture disc swept over a small rectangle, and its farthest
// point from the objective's axis is at the outer field corner.
export function beam(objective, s) {
  const { lens } = full(s), f = objective.f;
  const aperture = pupilMm(s);
  const fld = field({ ...s, f, zoom: 1 });
  const stop = stopAbove(lens, objective.pp != null ? objective : { pp: 6 }); // the washer, above this cell's principal plane
  const shift = [stop * (fld.w / 2) / f, stop * (fld.h / 2) / f]; // = stop height * half sensor / lens
  const needR = Math.hypot(BASELINE / 2 + shift[0], shift[1]) + aperture / 2;
  const clearR = (objective.dia - RIM) / 2;
  const clearance = clearR - needR;
  return { aperture, stop, shift, needR, clearR, clearance, clips: clearance < 0 };
}

// ---------- quick-swap cells: which cell is where ----------
// Every objective in the selector has a cell. `available` lists the objective ids the model
// has a cell for; an objective without one borrows the look of the nearest cell (same diameter
// first, then nearest focal length) and is marked as a stand-in.
export function planCells(available) {
  if (!available.length) return [];
  return OBJECTIVES.map((ob) => {
    if (available.includes(ob.id)) return { id: ob.id, source: ob.id, standIn: false };
    const near = available.map((id) => OBJECTIVES.find((o) => o.id === id))
      .sort((a, b) => (Math.abs(a.dia - ob.dia) - Math.abs(b.dia - ob.dia)) || (Math.abs(a.f - ob.f) - Math.abs(b.f - ob.f)))[0];
    return { id: ob.id, source: near.id, standIn: true };
  });
}
// One cell is on the mount, so `count` cells need count - 1 rest spots. Spots the model lacks
// continue the row: beside the last one, by the spacing of the last two (or 120 mm along X).
export function extendRests(spots, count) {
  const out = spots.map((p) => [...p]);
  while (out.length && out.length < count - 1) {
    const a = out[out.length - 1], b = out[out.length - 2];
    const step = b ? [a[0] - b[0], a[1] - b[1], a[2] - b[2]] : [120, 0, 0];
    out.push([a[0] + step[0], a[1] + step[1], a[2] + step[2]]);
  }
  return out;
}
// Where each cell is, as the model lays them out: the selected one on the mount (rest = null), the
// spares on the rest spots in list order. `cells` are { id, ... }; a new array with `rest` set.
export function assignRests(cells, fittedId) {
  let n = 0;
  return cells.map((c) => ({ ...c, rest: c.id === fittedId ? null : n++ }));
}
