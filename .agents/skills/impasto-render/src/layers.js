// Each builder returns { object, update(progress 0..1) }.
import * as THREE from 'three';
import { painted } from './painted.js';
import { model, sky } from './paint3d.js';
import { strokeMesh } from './strokes.js';
import { VERT, IMAGE_FRAG } from './shaders.js';
import { rng, clamp01 } from './random.js';

function sequence(meshes, overlap = .6) {
  const group = new THREE.Group();
  meshes.forEach(m => group.add(m));
  const n = meshes.length;
  const span = 1 / (1 + (n - 1) * (1 - overlap));
  return {
    object: group,
    update(p) { meshes.forEach((m, i) => { m.material.uniforms.reveal.value = clamp01((p - i * span * (1 - overlap)) / span); }); }
  };
}

const offsetPath = (pts, dx, dy) => pts.map(p => [p[0] + dx, p[1] + dy]);
function normalOf(pts) {
  const a = pts[0], b = pts[pts.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
}

export const builders = {
  painted, model, sky,

  // The repainted image given real depth, for perspective camera moves (mode "3d").
  async relief(s, scene) {
    const layer = await painted({ relief: 120, ...s }, scene);
    layer.object.scale.y = -1;
    layer.object.position.set(-scene.width / 2, scene.height / 2, 0);
    return layer;
  },
  stroke: s => sequence([strokeMesh(s.points, s)]),

  ink: s => sequence([strokeMesh(s.points, { width: 8, color: '#120d0b', dry: 0, taper: 'ink', jitter: .25, ...s })]),

  drybrush(s) {
    const r = rng(s.seed), [nx, ny] = normalOf(s.points), w = s.width ?? 90, n = s.fragments ?? 14;
    return sequence(Array.from({ length: n }, (_, i) => {
      const o = (r() - .5) * w;
      return strokeMesh(offsetPath(s.points, nx * o, ny * o), {
        color: s.color ?? '#151515', width: w * (.05 + r() * .18), opacity: .5 + r() * .5,
        dry: .45 + r() * .3, seed: s.seed + i * 13
      });
    }), .9);
  },

  // Cover an area with parallel swipes: the main way to lay down backgrounds.
  wash(s) {
    const r = rng(s.seed), [x, y, w, h] = s.rect, n = s.count ?? 30;
    const ang = (s.angle ?? -35) * Math.PI / 180, dx = Math.cos(ang), dy = Math.sin(ang);
    const colors = s.colors ?? ['#b3201b', '#e54825', '#f59a1f', '#f6d9a0'];
    return sequence(Array.from({ length: n }, (_, i) => {
      const cx = x + r() * w, cy = y + r() * h, l = (s.length ?? 600) * (.5 + r()), bend = (r() - .5) * l * .12;
      return strokeMesh([[cx - dx * l / 2, cy - dy * l / 2], [cx - dy * bend, cy + dx * bend], [cx + dx * l / 2, cy + dy * l / 2]], {
        color: colors[Math.floor(r() * colors.length)], width: (s.width ?? 130) * (.4 + r()),
        dry: (s.dry ?? .3) * (.5 + r()), seed: s.seed + i * 31
      });
    }), .85);
  },

  hatch(s) {
    const r = rng(s.seed), [x, y, w, h] = s.rect, n = s.count ?? 24;
    const ang = (s.angle ?? -55) * Math.PI / 180, l = s.length ?? 90;
    return sequence(Array.from({ length: n }, (_, i) => {
      const cx = x + (i + r() * .6) / n * w, cy = y + r() * h, k = l * (.6 + r() * .8) / 2;
      return strokeMesh([[cx - Math.cos(ang) * k, cy - Math.sin(ang) * k], [cx + Math.cos(ang) * k, cy + Math.sin(ang) * k]],
        { color: s.color ?? '#120d0b', width: s.width ?? 5, dry: .1, taper: 'ink', seed: s.seed + i });
    }), .85);
  },

  fill(s) {
    const r = rng(s.seed), rough = s.rough ?? 5, pts = [];
    s.points.forEach((a, i) => {
      const b = s.points[(i + 1) % s.points.length];
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 22));
      for (let k = 0; k < steps; k++) pts.push(new THREE.Vector2(
        a[0] + (b[0] - a[0]) * k / steps + (r() - .5) * rough,
        a[1] + (b[1] - a[1]) * k / steps + (r() - .5) * rough));
    });
    const mat = new THREE.MeshBasicMaterial({ color: s.color ?? '#151515', transparent: true, depthTest: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)), mat);
    return { object: mesh, update(p) { mat.opacity = (s.opacity ?? 1) * clamp01(p); mesh.visible = p > 0; } };
  },

  splatter(s) {
    const r = rng(s.seed), [cx, cy] = s.at, radius = s.radius ?? 160, n = s.count ?? 90;
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: s.color ?? '#120d0b', transparent: true, opacity: s.opacity ?? 1, depthTest: false, side: THREE.DoubleSide });
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = Math.pow(r(), .7) * radius;
      const m = new THREE.Mesh(new THREE.CircleGeometry((s.size ?? 9) * Math.pow(r(), 2.5) + 1, 9), mat);
      m.position.set(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0);
      m.rotation.z = a; m.scale.x = 1 + r() * 1.6;
      group.add(m);
    }
    return { object: group, update(p) { group.children.forEach((m, i) => { m.visible = i < p * n; }); } };
  },

  async image(s, scene) {
    const tex = await new THREE.TextureLoader().loadAsync(s.src);
    tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    const [x, y, w, h] = s.rect ?? [0, 0, scene.width, scene.height];
    const ia = tex.image.width / tex.image.height;
    let pw = w, ph = h;
    const cover = (s.fit ?? 'cover') === 'cover';
    if ((ia > w / h) === cover) pw = h * ia; else ph = w / ia;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: IMAGE_FRAG, transparent: true, depthTest: false, side: THREE.DoubleSide,
      uniforms: {
        map: { value: tex }, reveal: { value: 1 }, opacity: { value: s.opacity ?? 1 }, seed: { value: s.seed % 101 },
        swipes: { value: s.swipes ?? 7 }, angle: { value: (s.angle ?? 35) * Math.PI / 180 }, aspect: { value: pw / ph }
      }
    });
    const geo = new THREE.PlaneGeometry(pw, ph);
    const uv = geo.attributes.uv; // scene is y-down, so flip V
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x + w / 2, y + h / 2, 0);
    return { object: mesh, update(p) { mat.uniforms.reveal.value = clamp01(p); } };
  }
};
