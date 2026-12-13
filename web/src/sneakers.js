// A pair of sneakers thrown over a power line, hanging by their laces tied together: red canvas high-tops with white
// rubber soles and toe caps. Each is a pendulum from its side of the cable (which swings with the cable solver), pushed
// by the street's wind, twisting on its lace, knocking against the other now and then.
import * as THREE from 'three/webgpu';
import { fabric } from './fabric.js';

const LEN = 0.29;   // a shoe's length (m)
const widthAt = s => 0.036 + 0.017 * Math.sin(Math.PI * (s / LEN + 0.5) * 0.92);                       // narrow heel, wide ball
const heightAt = s => { const t = s / LEN + 0.5; return t > 0.62 ? 0.055 + 0.04 * (1 - t) / 0.38 : t > 0.36 ? 0.1 : 0.17; };   // toe low, instep, the high top round the ankle

function shoeParts() {
  // the upper: a sphere reshaped to the last (x along the shoe, toe at +x), its bottom flat on the sole
  const up = new THREE.SphereGeometry(1, 40, 24), p = up.attributes.position, uvm = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = x * LEN / 2, h = heightAt(s);
    const yy = Math.max(0, (y + 0.55) / 1.55) * h;
    p.setXYZ(i, s, yy + 0.028, z * widthAt(s) * (0.85 + 0.15 * Math.min(1, yy / 0.04)));
    uvm[i * 2] = s; uvm[i * 2 + 1] = yy + Math.abs(z) * 0.05;
  }
  up.computeVertexNormals(); up.setAttribute('uvm', new THREE.BufferAttribute(uvm, 2));
  // the sole: the footprint extruded 3 cm, bevelled
  const shape = new THREE.Shape(), N = 40;
  for (let k = 0; k <= N; k++) { const s = -LEN / 2 + LEN * k / N; (k ? shape.lineTo : shape.moveTo).call(shape, s, widthAt(s) + 0.004); }
  for (let k = N; k >= 0; k--) { const s = -LEN / 2 + LEN * k / N; shape.lineTo(s, -widthAt(s) - 0.004); }
  const sole = new THREE.ExtrudeGeometry(shape, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 });
  sole.rotateX(-Math.PI / 2);
  // the rubber toe cap, and the opening at the top
  const cap = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.045, 0.04, 0.05).rotateZ(-Math.PI / 2).translate(LEN / 2 - 0.045, 0.045, 0);
  const collar = new THREE.CircleGeometry(1, 20).scale(0.045, 0.033, 1).rotateX(-Math.PI / 2).translate(-LEN / 2 + 0.06, 0.028 + 0.17 + 0.001, 0);
  return { up, sole, cap, collar, hang: new THREE.Vector3(-LEN / 2 + 0.035, 0.028 + 0.17, 0) };
}

export function buildSneakers(cables, windAt, { cable = 23, at = 0.42 } = {}) {
  const group = new THREE.Group(); group.name = 'sneakers';
  const parts = shoeParts();
  const canvasRed = fabric('canvas', { color: [0.42, 0.025, 0.03], tile: 0.25 });
  const rubber = new THREE.MeshStandardNodeMaterial({ color: 0xd8d3c8, roughness: 0.62 });
  const hole = new THREE.MeshStandardNodeMaterial({ color: 0x0b0a0a, roughness: 0.9 });
  const laceM = new THREE.MeshStandardNodeMaterial({ color: 0xe8e4dc, roughness: 0.8 });
  const laceGeo = new THREE.CylinderGeometry(0.0025, 0.0025, 1, 5).translate(0, 0.5, 0);
  const UP = new THREE.Vector3(0, 1, 0), hangDir = parts.hang.clone().normalize();
  const shoes = [0, 1].map(k => {
    const shoe = new THREE.Group(), body = new THREE.Group();
    for (const [geo, mat] of [[parts.up, canvasRed], [parts.sole, rubber], [parts.cap, rubber], [parts.collar, hole]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; body.add(m); }
    body.position.copy(parts.hang).multiplyScalar(-1);    // the lace ties at the top of the heel: that point is the shoe's origin
    if (k) body.scale.z = -1;                              // a left and a right
    shoe.add(body); group.add(shoe);
    const lace = new THREE.Mesh(laceGeo, laceM); group.add(lace);
    return { shoe, lace, L: k ? 0.5 : 0.42, p: null, q: null, yaw: k * 2.1, w: 0 };
  });
  const A = new THREE.Vector3(), B = new THREE.Vector3(), V = new THREE.Vector3(), T = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), Y = new THREE.Quaternion();
  return {
    group,
    step(dt) {
      const a = cables.along(cable, at), b = cables.along(cable, at + 0.01);
      if (!a || !b) return;
      A.fromArray(a); T.fromArray(b).sub(A).normalize();   // along the cable: the two laces part either side of the knot
      shoes.forEach((s, k) => {
        B.copy(A).addScaledVector(T, k ? 0.025 : -0.025);
        if (!s.p) { s.p = B.clone().add(new THREE.Vector3(0, -s.L, 0)); s.q = s.p.clone(); }
        // verlet: gravity, the wind's drag, a little damping; then the lace holds it at its length
        const w = windAt(s.p.x, s.p.y, s.p.z);
        V.copy(s.p).sub(s.q);
        D.set(w[0], w[1], w[2]).multiplyScalar(dt).sub(V).multiplyScalar(1.6 * dt);
        s.q.copy(s.p); s.p.add(V.multiplyScalar(0.992)).add(D).y -= 9.81 * dt * dt;
        D.copy(s.p).sub(B); const l = D.length(); if (l > s.L) s.p.copy(B).addScaledVector(D, s.L / l);
        // twisting on the lace: a torsion spring the wind keeps winding
        s.w += (-1.8 * s.yaw - 0.6 * s.w + (w[0] * T.z - w[2] * T.x) * 0.9 * (k ? -1 : 1)) * dt; s.yaw += s.w * dt;
      });
      // the two shoes knock rather than pass through each other
      const [s0, s1] = shoes; D.copy(s1.p).sub(s0.p); const d = D.length();
      if (d < 0.11 && d > 1e-6) { D.multiplyScalar((0.11 - d) / d / 2); s0.p.sub(D); s1.p.add(D); }
      shoes.forEach((s, k) => {
        B.copy(A).addScaledVector(T, k ? 0.025 : -0.025);
        const up = D.copy(B).sub(s.p), len = up.length(); up.divideScalar(len);
        Q.setFromUnitVectors(hangDir, up); Y.setFromAxisAngle(up, s.yaw); s.shoe.quaternion.copy(Y).multiply(Q);
        s.shoe.position.copy(s.p);
        s.lace.position.copy(s.p); s.lace.quaternion.setFromUnitVectors(UP, up); s.lace.scale.set(1, len, 1);
      });
    },
  };
}
