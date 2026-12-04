import * as THREE from 'three';
import { builders } from './layers.js';
import { VERT, POST_FRAG, FROST_FRAG } from './shaders.js';
import { ease, clamp01 } from './random.js';

THREE.ColorManagement.enabled = false; // hex colours in = hex colours out

export async function createEngine(spec, canvas) {
  const W = spec.width ?? 1920, H = spec.height ?? 1080;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(spec.background ?? '#171414');
  const is3d = spec.mode === '3d';
  const camera = is3d ? new THREE.PerspectiveCamera(spec.fov ?? 40, W / H, .1, 20000)
    : new THREE.OrthographicCamera(-W / 2, W / 2, -H / 2, H / 2, -1000, 1000);

  const layers = [];
  for (const [i, s] of (spec.layers ?? []).entries()) {
    const build = builders[s.type];
    const needs3d = ['model', 'sky', 'relief'].includes(s.type);
    if (build && needs3d !== is3d) throw new Error(`layer ${i}: "${s.type}" ${needs3d ? 'needs' : 'cannot be used in'} "mode": "3d"`);
    if (!build) throw new Error(`layer ${i}: unknown type "${s.type}"`);
    const layer = await build({ seed: (spec.seed ?? 7) * 1000 + i * 97, ...s }, { width: W, height: H });
    layer.object.traverse(o => { o.renderOrder = i; o.frustumCulled = false; });
    scene.add(layer.object);
    layers.push({ ...layer, spec: s });
  }

  const frost = spec.frost ? { blur: 30, amount: .34, tint: '#cce0f2', ...spec.frost } : null;
  const target = new THREE.WebGLRenderTarget(W, H, { samples: 4,
    ...(frost && { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) });
  const post = spec.post ?? {};
  const clean = is3d || (spec.layers ?? []).some(l => l.type === 'painted'); // painterly scenes: no print texture by default
  const fx = v => clean ? 0 : v;
  const uniforms = {
    map: { value: target.texture }, res: { value: new THREE.Vector2(W, H) }, frameSeed: { value: 0 }, time: { value: 0 },
    blurSize: { value: frost?.blur ?? 0 }, frostAmount: { value: frost?.amount ?? 0 }, tint: { value: new THREE.Color(frost?.tint ?? '#ffffff') },
    grain: { value: post.grain ?? fx(.13) }, halftone: { value: post.halftone ?? fx(.22) },
    boil: { value: post.boil ?? fx(2.5) }, dot_: { value: post.dotSize ?? 7 }, vignette: { value: post.vignette ?? .3 }
  };
  const postScene = new THREE.Scene();
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frost ? FROST_FRAG : POST_FRAG, uniforms, depthTest: false })));
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const keys = spec.camera ?? [{ t: 0 }];
  function placeCamera(t) {
    let a = keys[0], b = keys[0];
    for (const k of keys) { if (k.t <= t) a = b = k; else { b = k; break; } }
    const u = a === b ? 0 : clamp01((t - a.t) / (b.t - a.t));
    const f = u * u * (3 - 2 * u);
    const get = (k, n, d) => k[n] ?? d;
    const mix = (n, d) => get(a, n, d) + (get(b, n, d) - get(a, n, d)) * f;
    if (is3d) { // orbit camera: angles in degrees around target (tx, ty, tz)
      const yaw = mix('yaw', 0) * Math.PI / 180, pitch = mix('pitch', 10) * Math.PI / 180, d = mix('dist', 14);
      const target = new THREE.Vector3(mix('tx', 0), mix('ty', 0), mix('tz', 0));
      camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d).add(target);
      camera.lookAt(target);
      return;
    }
    camera.position.set(mix('x', W / 2), mix('y', H / 2), 10);
    camera.zoom = mix('zoom', 1);
    camera.updateProjectionMatrix();
  }

  return {
    width: W, height: H, fps: spec.fps ?? 30, duration: spec.duration ?? 6,
    // Pure function of time: safe to render frames in any order.
    renderAt(t) {
      for (const l of layers) {
        const { start = 0, duration = .8, end } = l.spec;
        const p = duration <= 0 ? (t >= start ? 1 : 0) : ease((t - start) / duration);
        l.object.visible = t >= start && (end === undefined || t < end);
        if (l.object.visible) l.update(p, t);
      }
      placeCamera(t);
      uniforms.time.value = t * 6 / (spec.duration ?? 6);
      uniforms.frameSeed.value = Math.floor(t * (post.boilFps ?? 10)) % 64;
      renderer.setRenderTarget(target); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    }
  };
}
