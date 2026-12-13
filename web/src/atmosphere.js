// The air in the rain: light the falling water scatters. Each street lamp throws a visible cone down through the rain; each
// sign a soft halo. Both scale with how hard it is raining.
import * as THREE from 'three/webgpu';
import { positionWorld, normalWorld, cameraPosition, normalize, dot, abs, pow, smoothstep, vec3, float, uniform, uv, length, max, distance } from 'three/tsl';

export function lampCones(plan, groundAt, U) {
  return plan.LAMPS.map(l => {
    const tip = l.x - l.side * l.arm, top = groundAt(l.x, l.z) + l.height - 0.22, h = l.height - 0.2;
    const geo = new THREE.ConeGeometry(2.6, h, 32, 1, true);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    // brighter looking through more of the cone (its middle), fading from the head down to the ground
    const V = normalize(cameraPosition.sub(positionWorld)), facing = pow(abs(dot(normalWorld, V)), 1.5);
    const near = smoothstep(1.5, 5.0, distance(cameraPosition, positionWorld));   // no wall of light when the camera stands in a cone
    const down = smoothstep(float(top), float(top - h), positionWorld.y);
    const col = new THREE.Color(l.warm ? 0xffb066 : 0xdde8ff);
    m.colorNode = vec3(col.r, col.g, col.b).mul(facing).mul(pow(down.oneMinus(), 1.6).mul(0.9).add(0.1)).mul(U.rainRate.mul(0.9).add(0.1)).mul(near).mul(0.11);
    const cone = new THREE.Mesh(geo, m);
    cone.position.set(tip, top - h / 2, l.z); cone.renderOrder = 11; cone.name = 'lamp_cone';
    return cone;
  });
}

export function halos(lights, U) {
  return lights.map(l => {
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const r = length(uv().sub(0.5)).mul(2), fall = pow(max(float(1).sub(r), 0.0), 2.2);
    m.colorNode = vec3(l.color.r, l.color.g, l.color.b).mul(fall).mul(U.rainRate.mul(0.8).add(0.2)).mul(0.05);
    const s = new THREE.Sprite(m);
    const size = 1.2 + Math.sqrt(l.intensity) * 0.55;
    s.scale.set(size, size, 1); s.position.copy(l.position); s.renderOrder = 12; s.name = 'halo';
    return s;
  });
}
