// A jeweller's torch with its flame, in the doc frame (mm, +Z up). The group's
// origin is the tip of the flame's inner cone: put the group at the joint.
// The torch comes in at 45 degrees from the user's right, under the scope head
// (its far end is about 180 mm up, below the ring light at Z = 225).
import * as THREE from 'three';

export const TORCH_DIR = new THREE.Vector3(0.606, -0.364, 0.707).normalize(); // from the joint, up along the torch
export const FLAME_INNER = 7; // mm, the pointed blue inner cone
const INNER = FLAME_INNER;
const OUTER = 40;  // mm, the soft outer flame, from the nozzle on past the joint

// a part of the torch from t0 to t1 mm up its axis, radius r0 to r1
function part(t0, t1, r0, r1, material) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, t1 - t0, 28), material);
  m.position.y = (t0 + t1) / 2;
  return m;
}

export function buildTorch() {
  const group = new THREE.Group(); group.name = 'page-torch';
  // local +Y runs from the joint up along the torch
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), TORCH_DIR);

  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9da0, metalness: 0.9, roughness: 0.35 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a3e, metalness: 0.9, roughness: 0.4 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x7c2a22, roughness: 0.7 });
  group.add(
    part(INNER, INNER + 16, 1.5, 3.2, steel),          // nozzle
    part(INNER + 16, 105, 2.4, 2.4, brass),            // tube
    part(105, 118, 5, 7.5, steel),                     // valve body
    part(118, 245, 7.5, 7.5, grip),                    // handle
  );

  const flame = new THREE.Group(); flame.name = 'flame';

  // inner cone: its tip at the origin (the joint), its base at the nozzle
  const inner = new THREE.Mesh(new THREE.ConeGeometry(1.25, INNER, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  inner.rotation.x = Math.PI; inner.position.y = INNER / 2; inner.name = 'flame_inner_cone';
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.6, INNER * 0.8, 16),
    new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  core.rotation.x = Math.PI; core.position.y = INNER - INNER * 0.4;

  // outer flame: a soft pale-blue envelope from the nozzle, fading out past the joint
  const y0 = INNER, y1 = INNER - OUTER;
  const profile = [[0.01, y1], [1.6, y1 + 9], [2.9, y1 + 20], [3.3, y1 + 30], [2.6, y0 - 3], [1.5, y0]].map(([r, y]) => new THREE.Vector2(r, y));
  const outer = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(40), 32),
    new THREE.ShaderMaterial({
      uniforms: { y0: { value: y0 }, y1: { value: y1 } },
      vertexShader: `varying float vAlong; varying vec3 vN; varying vec3 vV; uniform float y0, y1;
        void main() {
          vAlong = (position.y - y1) / (y0 - y1);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying float vAlong; varying vec3 vN; varying vec3 vV;
        void main() {
          float facing = abs(dot(normalize(vN), normalize(vV)));       // soft at the edges
          float a = pow(facing, 1.6) * smoothstep(0.0, 0.55, vAlong) * (1.0 - 0.5 * smoothstep(0.85, 1.0, vAlong));
          vec3 col = mix(vec3(0.25, 0.45, 1.0), vec3(0.62, 0.8, 1.0), vAlong);
          gl_FragColor = vec4(col * a * 0.22, 1.0);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));

  outer.name = 'flame_outer_plume';
  // the flame lights the metal around the joint
  const glow = new THREE.PointLight(0xbfd6ff, 0.6, 70, 0);
  glow.position.y = INNER * 0.4;

  flame.add(inner, core, outer, glow);
  group.add(flame);
  return { group, flame };
}
