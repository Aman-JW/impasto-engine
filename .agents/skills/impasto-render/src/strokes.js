import * as THREE from 'three';
import { VERT, STROKE_FRAG } from './shaders.js';
import { rng } from './random.js';

const TAPER = {
  brush: t => Math.min(1, .35 + t * 6) * Math.pow(Math.max(0, 1 - t * t * t * .85), .8),
  ink:   t => Math.pow(Math.sin(Math.PI * (.04 + t * .92)), .7),
  flat:  () => 1
};

export function ribbon(points, width, { taper = 'brush', jitter = 0, seed = 1 } = {}) {
  const rand = rng(seed);
  const curve = new THREE.SplineCurve(points.map(p => new THREE.Vector2(p[0], p[1])));
  const len = curve.getLength();
  const n = Math.max(8, Math.min(400, Math.ceil(len / 6)));
  const pos = [], uv = [], idx = [];
  const profile = TAPER[taper] || TAPER.brush;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPointAt(t), d = curve.getTangentAt(t);
    const half = width * .5 * profile(t) * (1 + (rand() - .5) * jitter);
    pos.push(p.x - d.y * half, p.y + d.x * half, 0, p.x + d.y * half, p.y - d.x * half, 0);
    uv.push(t, 0, t, 1);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return { geometry: g, length: len };
}

export function strokeMesh(points, { width = 40, color = '#e54825', opacity = 1, dry = .25, taper = 'brush', jitter = .15, seed = 1 } = {}) {
  const { geometry, length } = ribbon(points, width, { taper, jitter, seed });
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: STROKE_FRAG,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      color: { value: new THREE.Color(color) }, opacity: { value: opacity },
      reveal: { value: 1 }, dry: { value: dry }, seed: { value: (seed % 997) * .731 },
      len: { value: length }, wid: { value: width }
    }
  });
  return new THREE.Mesh(geometry, material);
}
