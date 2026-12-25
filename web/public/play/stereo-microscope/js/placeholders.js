// Stand-in for setup.glb: plain boxes and cylinders at the sizes and positions in
// docs/stereo-microscope-setup.md, under the same node names the Blender model
// uses. Shown until the GLB loads, and kept if it does not.
//
// Everything here is in the doc frame (mm, +Z up, +Y away from the user); the
// caller puts the group under a node that turns the doc frame into three's.
import * as THREE from 'three';

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o });

// box of size (sx, sy, sz) centred at (x, y) with its underside at z0
function box(sx, sy, sz, x, y, z0, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
  m.position.set(x, y, z0 + sz / 2);
  return m;
}
// upright cylinder (axis along Z) of diameter d from z0 to z1
function cyl(d, z0, z1, x, y, material, opts = {}) {
  const g = new THREE.CylinderGeometry(d / 2, d / 2, z1 - z0, opts.seg || 48, 1, !!opts.open, opts.t0 || 0, opts.t1 || Math.PI * 2);
  const m = new THREE.Mesh(g, material);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, (z0 + z1) / 2);
  return m;
}
// flat ring (annulus with thickness) from z0 to z1
function ring(od, id, z0, z1, material) {
  const s = new THREE.Shape(); s.absarc(0, 0, od / 2, 0, Math.PI * 2);
  const h = new THREE.Path(); h.absarc(0, 0, id / 2, 0, Math.PI * 2, true); s.holes.push(h);
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false, curveSegments: 48 }), material);
  m.position.z = z0;
  return m;
}
// rod between two points
function rod(a, b, d, material, d2 = d) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(d2 / 2, d / 2, len, 24), material);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return m;
}
function group(name, ...children) {
  const g = new THREE.Group(); g.name = name; g.add(...children); return g;
}

function charcoalTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#2b2b2c'; x.fillRect(0, 0, 256, 256);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5200; i++) {
    const v = 22 + Math.floor(rnd() * 46);
    x.fillStyle = `rgb(${v},${v},${v + 1})`;
    x.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2.2, 1 + rnd() * 2.2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 5); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const BLOCK_TOP = -5; // charcoal block: 20 thick on the base plate (top at Z = -25)

export function buildPlaceholders() {
  const root = new THREE.Group(); root.name = 'placeholders';
  const steel = mat(0x8d9296, { metalness: 0.85, roughness: 0.42 });
  const black = mat(0x18191b, { roughness: 0.6 });
  const pcb = mat(0x1f5d3a, { roughness: 0.5 });

  root.add(group('bench',
    box(1200, 700, 30, 0, 100, -70, mat(0x6f5a44, { roughness: 0.85 })), // bench top, surface at Z = -40
    box(300, 250, 15, 0, 20, -40, steel),                               // base plate, surface at Z = -25
  ));

  // named as in the Blender model: the page moves focus_* and arm with the head and stretches the post
  const named = (name, o) => { o.name = name; return o; };
  root.add(group('stand',
    group('post', cyl(25, -25, 425, 0, 110, steel)),                       // post, 450 tall
    named('focus_block', box(60, 50, 70, 0, 110, 265, black)),             // centre Z = 300
    named('focus_knob', (() => { const k = cyl(30, 0, 22, 0, 0, steel); k.rotation.set(0, 0, Math.PI / 2); k.position.set(41, 110, 300); return k; })()),
    named('arm', box(30, 62, 15, 0, 66, 302, black)),                      // forward to the head
  ));

  const lens = (x) => group('m12',
    cyl(14, 262, 297, x, 0, black),                                  // M12 f = 50 barrel
    ring(14, 6, 261, 262, steel).translateX(x),                      // f/8 aperture washer
    box(15, 15, 5, x, 0, 288, black),                                // lens holder on the sensor board
  );
  root.add(group('head',
    ring(110, 85, 225, 237, mat(0xdedede, { emissive: 0xfff4e0, emissiveIntensity: 0.25 })), // ring light
    ring(82, 74, 244, 256, black),                                   // objective cell
    cyl(74, 248, 252, 0, 0, new THREE.MeshPhysicalMaterial({ color: 0xbfe0ff, roughness: 0.05, transmission: 0.9, transparent: true, opacity: 0.35 })),
    ring(82, 76, 239, 244, steel),                                   // cover-glass filter ring
    lens(-30), lens(30),
    box(86, 35, 1.6, 0, -3, 293, pcb),                               // sensor board
    box(86, 35, 1.6, 0, -3, 300.6, pcb),                             // main board
    named('usbc_port', box(9, 7, 3.2, 43, -3, 302.2, steel)),        // USB-C port on a short edge
  ));

  const shell = mat(0x232527, { roughness: 0.55, side: THREE.DoubleSide });
  root.add(group('housing_solid',
    group('housing_tube', cyl(95, 256, 300, 0, 0, shell, { open: true })), // main.js stretches it for a longer lens
    named('housing_lid', box(95, 45, 20, 0, 0, 300, shell)),
  ));
  // cut away on the user's side (-Y) to show the lenses and boards
  const half = cyl(95, 256, 300, 0, 0, shell, { open: true, t0: Math.PI / 2, t1: Math.PI });
  root.add(group('housing_cut', group('housing_tube_cut', half), named('housing_lid_cut', box(95, 22.5, 20, 0, 11.25, 300, shell))));

  // (light paths, field and beam footprints are drawn by main.js: they follow the objective)

  // the user: eyes at (0, -350, 150), looking down at the work
  const skin = mat(0xb58f76), cloth = mat(0x3a4450), visor = mat(0x101114, { roughness: 0.3 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(92, 32, 24), skin); head.position.set(0, -435, 165);
  const headset = box(180, 80, 95, 0, -350, 110, visor); headset.rotation.x = -0.45; headset.position.set(0, -362, 150);
  const strap = ring(205, 190, 0, 28, visor); strap.rotation.x = -0.45; strap.position.set(0, -440, 150);
  const torso = cyl(330, -330, 40, 0, -530, cloth); torso.scale.z = 0.62;
  root.add(group('viewer', head, headset, strap, torso));

  // (the USB-C cable is drawn by main.js: its head end moves with the objective)
  // (the torch and its flame are built by torch.js: they must follow the joint)

  const fan = box(130, 130, 60, 150, 20, -25, mat(0x2c3033));
  const grille = cyl(104, 0, 2, 0, 0, mat(0x0c0d0e)); grille.rotation.set(0, 0, Math.PI / 2); grille.position.set(84, 20, 5);
  root.add(group('fan', fan, grille));

  root.add(group('workholding',
    box(140, 100, 20, 0, 0, BLOCK_TOP - 20, mat(0xffffff, { map: charcoalTexture(), roughness: 0.96 })),
  ));
  return root;
}
