// True 3D: surfaces covered in individual camera-facing brushstrokes.
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { NOISE } from './shaders.js';
import { rng, clamp01 } from './random.js';

const VERTEX = `
attribute vec3 center, nrm, dir, tint; attribute vec4 info;   // length, width, birth, phase
uniform float time, doubleSide; varying vec2 vUv; varying vec3 vC; varying vec2 vI;
void main(){
  vUv=uv; vC=tint; vI=info.zw;
  vec4 mv=modelViewMatrix*vec4(center,1.);
  vec3 n=normalize(normalMatrix*nrm);
  vec2 d=(modelViewMatrix*vec4(dir,0.)).xy;
  d = length(d)<1e-4 ? vec2(1.,0.) : normalize(d);
  float s=length(modelViewMatrix[0].xyz);
  float x=uv.x-.5, y=uv.y-.5;
  float bend=sin(info.w*5.)*.18*(.25-x*x);
  vec2 off=d*(x*info.x + sin(time*2.4+info.w)*info.y*.09) + vec2(-d.y,d.x)*(y*info.y + bend*info.x);
  mv.xy+=off*s;
  mv.z+=info.y*s*.7;
  gl_Position=projectionMatrix*mv;
  if(doubleSide<.5 && dot(n,normalize(-mv.xyz))<-.2) gl_Position=vec4(2.,2.,2.,1.);
}`;

const FRAGMENT = NOISE + `
uniform float progress; varying vec2 vUv; varying vec3 vC; varying vec2 vI;
void main(){
  float g=(progress-vI.x)/.08; if(g<=0.||vUv.x>g) discard;
  float b=noise(vec2(vUv.y*8.+vI.y*7., vUv.x*2.));
  float x=(vUv.x-.5)*2., y=(vUv.y-.5)*2.;
  if(pow(abs(x),4.)+y*y+(b-.5)*.4 > .95) discard;
  gl_FragColor=vec4(vC*(.88+.25*b) + y*.1 - smoothstep(.65,1.,abs(y))*.05, 1.);
}`;

function strokeCloud(list, { doubleSide = false, depthWrite = true } = {}) {
  const quad = new THREE.PlaneGeometry(1, 1, 6, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
  for (const [name, size] of [['center', 3], ['nrm', 3], ['dir', 3], ['tint', 3], ['info', 4]])
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(s => s[name])), size));
  g.instanceCount = list.length;
  const mat = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, depthWrite, side: THREE.DoubleSide,
    uniforms: { progress: { value: 2 }, time: { value: 0 }, doubleSide: { value: doubleSide ? 1 : 0 } } });
  return { mesh: new THREE.Mesh(g, mat), mat };
}

function shape(s) {
  const a = s.args;
  const make = {
    sphere: () => new THREE.SphereGeometry(...(a ?? [1, 48, 32])),
    box: () => new THREE.BoxGeometry(...(a ?? [2, 2, 2])),
    cone: () => new THREE.ConeGeometry(...(a ?? [1, 3, 32, 12])),
    cylinder: () => new THREE.CylinderGeometry(...(a ?? [1, 1, 2, 32])),
    torusknot: () => new THREE.TorusKnotGeometry(...(a ?? [1.4, .45, 160, 24])),
    ground() {
      const [w, d, h] = a ?? [30, 30, 1];
      const g = new THREE.PlaneGeometry(w, d, 80, 80).rotateX(-Math.PI / 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, h * (Math.sin(p.getX(i) * .42) * Math.cos(p.getZ(i) * .33) + .35 * Math.sin(p.getX(i) * 1.1 + p.getZ(i) * .8)));
      g.computeVertexNormals(); return g;
    }
  }[s.shape ?? 'sphere'];
  if (!make) throw new Error(`unknown shape "${s.shape}"`);
  return new THREE.Mesh(make(), new THREE.MeshBasicMaterial());
}

async function loadModel(s) {
  const gltf = await new GLTFLoader().loadAsync(s.src);
  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene), c = box.getCenter(new THREE.Vector3());
  const k = (s.fit ?? 4) / Math.max(...box.getSize(new THREE.Vector3()).toArray());
  const meshes = [];
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld).translate(-c.x, -c.y, -c.z).scale(k, k, k);
    if (!g.attributes.normal) g.computeVertexNormals();
    meshes.push(new THREE.Mesh(g, Array.isArray(o.material) ? o.material[0] : o.material));
  });
  return meshes;
}

function textureReader(map) {
  if (!map?.image) return null;
  const w = Math.min(1024, map.image.width), h = Math.min(1024, map.image.height);
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(map.image, 0, 0, w, h);
  const data = cx.getImageData(0, 0, w, h).data, wrap = v => v - Math.floor(v);
  return uv => { const i = (Math.floor(wrap(uv.y) * h) * w + Math.floor(wrap(uv.x) * w)) * 4; return new THREE.Color(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255); };
}

const area = g => {
  const p = g.attributes.position, ix = g.index, t = new THREE.Triangle(); let sum = 0;
  for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
    ['a', 'b', 'c'].forEach((key, j) => t[key].fromBufferAttribute(p, ix ? ix.getX(i + j) : i + j));
    sum += t.getArea();
  }
  return sum;
};

export async function model(s) {
  const r = rng(s.seed), meshes = s.src ? await loadModel(s) : [shape(s)];
  const areas = meshes.map(m => area(m.geometry)), total = areas.reduce((a, b) => a + b, 0);
  const count = s.count ?? 6000, [len, wid] = s.stroke ?? [.5, .14];
  const light = new THREE.Vector3(...(s.light ?? [-.6, .8, .5])).normalize();
  const flow = new THREE.Vector3(...(s.flow ?? [0, 1, 0])).normalize();
  const palette = s.colors?.map(c => new THREE.Color(c));
  const group = new THREE.Group(), list = [];
  meshes.forEach((m, mi) => {
    const sampler = new MeshSurfaceSampler(m).setRandomGenerator(r).build();
    const read = palette ? null : textureReader(m.material.map);
    const base = (m.material.color ?? new THREE.Color('#e54825')).clone();
    if (s.src) base.convertLinearToSRGB();
    const P = new THREE.Vector3(), N = new THREE.Vector3(), C = new THREE.Color(), U = new THREE.Vector2();
    const n = Math.max(1, Math.round(count * areas[mi] / total));
    for (let i = 0; i < n; i++) {
      sampler.sample(P, N, C, U);
      const c = palette ? palette[Math.floor(r() * palette.length)].clone()
        : read && m.geometry.attributes.uv ? read(U).multiply(base) : base.clone();
      const lit = s.unlit ? 1 : .45 + .75 * Math.max(0, N.dot(light));
      const shadow = s.unlit ? 0 : 1 - clamp01(N.dot(light) + .4), v = (r() - .5) * .14;
      let dir = new THREE.Vector3().crossVectors(flow, N);          // wraps around the form
      if (dir.lengthSq() < .01) dir.set(1, 0, 0).cross(N);
      dir.normalize().applyAxisAngle(N, (r() - .5) * .5 + Math.sin(P.x * 1.7 + P.y * 2.3 + P.z * 1.3) * .6);
      const k = .7 + r() * .6;
      list.push({ center: P.toArray(), nrm: N.toArray(), dir: dir.toArray(),
        tint: [clamp01(c.r * lit + v), clamp01(c.g * lit + v), clamp01(c.b * lit + v + shadow * .09)],
        info: [len * k, wid * k, r() * .9, r() * 6.283] });
    }
    // dark underpainting hides gaps and back faces
    const under = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ color: s.under ?? '#1b1410', side: THREE.DoubleSide }));
    group.add(under);
  });
  const cloud = strokeCloud(list, { doubleSide: s.shape === 'ground' });
  group.add(cloud.mesh);
  group.position.set(...(s.position ?? [0, 0, 0]));
  group.scale.set(...(Array.isArray(s.scale) ? s.scale : Array(3).fill(s.scale ?? 1)));
  const rot = (s.rotation ?? [0, 0, 0]).map(THREE.MathUtils.degToRad);
  return { object: group, update(p, t) {
    group.rotation.set(rot[0], rot[1] + THREE.MathUtils.degToRad(s.spin ?? 0) * t, rot[2]);
    group.children.forEach(o => { if (o !== cloud.mesh) o.visible = p > .5; });
    cloud.mat.uniforms.progress.value = p * 1.1; cloud.mat.uniforms.time.value = t;
  } };
}

// A dome of swirling strokes behind everything.
export function sky(s) {
  const r = rng(s.seed), radius = s.radius ?? 60, count = s.count ?? 7000, [len, wid] = s.stroke ?? [4.5, 1.1];
  const colors = (s.colors ?? ['#0d1b4c', '#17337a', '#2458a6', '#4f8fc4']).map(c => new THREE.Color(c));
  const glow = new THREE.Color(s.glow ?? '#ffd45a');
  const eyes = Array.from({ length: s.swirls ?? 7 }, (_, i) => new THREE.Vector3().setFromSphericalCoords(1, .9 + r() * .65, i / (s.swirls ?? 7) * 6.283 + r() * .5));
  const list = [];
  for (let i = 0; i < count; i++) {
    const n = new THREE.Vector3().setFromSphericalCoords(1, Math.acos(1 - r() * 1.35), r() * 6.283);
    const dir = new THREE.Vector3(n.z, .08, -n.x); let near = 9;
    eyes.forEach((e, j) => { const q = n.distanceTo(e); near = Math.min(near, q);
      dir.addScaledVector(new THREE.Vector3().crossVectors(e, n).normalize(), Math.exp(-q * q * 14) * (j % 2 ? 5 : -5)); });
    dir.addScaledVector(n, -dir.dot(n)).normalize();
    const ring = Math.floor((near * 9 + n.y * 5 + r() * .8)) % colors.length;
    const c = colors[Math.abs(ring)].clone().lerp(glow, clamp01(1 - near * 7));
    const v = (r() - .5) * .08, k = .7 + r() * .6;
    list.push({ center: n.clone().multiplyScalar(radius).toArray(), nrm: n.clone().negate().toArray(), dir: dir.toArray(),
      tint: [c.r + v, c.g + v, c.b + v], info: [len * k, wid * k, r() * .9, r() * 6.283] });
  }
  const cloud = strokeCloud(list, { doubleSide: true, depthWrite: false });
  return { object: cloud.mesh, update(p, t) { cloud.mat.uniforms.progress.value = p * 1.1; cloud.mat.uniforms.time.value = t; } };
}
