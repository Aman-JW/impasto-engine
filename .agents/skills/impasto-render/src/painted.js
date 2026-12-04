// Repaints an image as thousands of individual, flow-following brushstrokes.
import * as THREE from 'three';
import { NOISE } from './shaders.js';
import { rng, clamp01 } from './random.js';

export async function painted(s, scene) {
  const img = await new THREE.ImageLoader().loadAsync(s.src);
  const W = scene.width, H = scene.height, N = W * H;
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0, W, H);
  const rgb = cx.getImageData(0, 0, W, H).data;
  let depth = null; // optional greyscale depth map: white = near
  if (s.depth) { cx.drawImage(await new THREE.ImageLoader().loadAsync(s.depth), 0, 0, W, H); depth = cx.getImageData(0, 0, W, H).data; cx.drawImage(img, 0, 0, W, H); }
  cx.filter = 'blur(1.5px)'; cx.drawImage(img, 0, 0, W, H);
  const soft = cx.getImageData(0, 0, W, H).data;
  const lum = new Float32Array(N);
  for (let i = 0; i < N; i++) lum[i] = (soft[i*4]*.3 + soft[i*4+1]*.59 + soft[i*4+2]*.11) / 255;

  function blur(a, r) {
    for (const [len, lines, step, jump] of [[W, H, 1, W], [H, W, W, 1]]) {
      const tmp = new Float32Array(len);
      for (let l = 0; l < lines; l++) {
        let sum = 0; const at = k => a[l * jump + Math.min(len - 1, Math.max(0, k)) * step];
        for (let k = -r; k <= r; k++) sum += at(k);
        for (let k = 0; k < len; k++) { tmp[k] = sum / (2*r+1); sum += at(k+r+1) - at(k-r); }
        for (let k = 0; k < len; k++) a[l * jump + k * step] = tmp[k];
      }
    }
    return a;
  }
  const xx = new Float32Array(N), yy = new Float32Array(N), xy = new Float32Array(N), edge = new Float32Array(N);
  for (let y = 1; y < H-1; y++) for (let x = 1; x < W-1; x++) {
    const i = y*W+x, gx = lum[i+1]-lum[i-1], gy = lum[i+W]-lum[i-W];
    xx[i] = gx*gx; yy[i] = gy*gy; xy[i] = gx*gy; edge[i] = Math.hypot(gx, gy);
  }
  blur(xx, 7); blur(yy, 7); blur(xy, 7); blur(edge, 4);

  const smooth = blur(blur(lum.slice(), 22), 22); // stand-in depth: broad shapes only, so lines stay intact
  const r = rng(s.seed);
  const swirls = [[.14,.12,1], [.4,.04,-1], [.86,.2,1], [.1,.58,-1], [.93,.62,1], [.66,.07,-1]].map(v => [v[0]*W, v[1]*H, v[2]]);
  function flow(x, y) {
    const i = (Math.min(H-1, Math.max(0, y|0)))*W + Math.min(W-1, Math.max(0, x|0));
    let sx = .15, sy = -.05;
    for (const [vx, vy, d] of swirls) {
      const dx = x-vx, dy = y-vy, q = Math.hypot(dx, dy) + 1, w = Math.exp(-q/(W*.13)) * 2.5;
      sx += (-dy*d + dx*.25)/q*w; sy += (dx*d + dy*.25)/q*w;
    }
    const swirl = Math.atan2(sy, sx);
    const along = .5*Math.atan2(2*xy[i], xx[i]-yy[i]) + Math.PI/2;
    const k = clamp01((Math.sqrt(xx[i]+yy[i]) - .025) * 16);   // follow edges where there are any
    return .5*Math.atan2(k*Math.sin(2*along) + (1-k)*Math.sin(2*swirl), k*Math.cos(2*along) + (1-k)*Math.cos(2*swirl));
  }

  const pos = [], uv = [], col = [], info = [], idx = [];
  const passes = [
    { gap: 15, w: 21, len: 66, min: 0,    from: 0,   to: .35 },
    { gap: 8,  w: 11, len: 38, min: 0,    from: .22, to: .7 },
    { gap: 4,  w: 5,  len: 17, min: .045, from: .55, to: .9 },
    { gap: 2.5,w: 3,  len: 9,  min: .11,  from: .7,  to: .92 }];
  let count = 0;
  for (const p of passes) {
    const list = [];
    for (let y = 0; y < H; y += p.gap) for (let x = 0; x < W; x += p.gap) {
      const px = x + (r()-.5)*p.gap, py = y + (r()-.5)*p.gap;
      const i = Math.min(H-1, Math.max(0, py|0))*W + Math.min(W-1, Math.max(0, px|0));
      if (edge[i] >= p.min) list.push([px, py, i, py/H*.55 + r()*.45]);
    }
    list.sort((a, b) => a[3]-b[3]);
    list.forEach(([px, py, i], n) => {
      const c = [rgb[i*4]/255, rgb[i*4+1]/255, rgb[i*4+2]/255];
      const g = c[0]*.3+c[1]*.59+c[2]*.11, v = (r()-.5)*.13, hue = (r()-.5)*.1;
      const out = c.map(q => clamp01(g + (q-g)*1.2 + v));
      out[0] = clamp01(out[0]+hue); out[2] = clamp01(out[2]-hue + (g < .25 ? .07 : 0));
      const length = p.len*(.7+r()*.6), half = p.w*(.75+r()*.5)/2, S = 6;
      const walk = dir => { let x = px, y = py, prev = null; const pts = [];
        for (let k = 0; k < S/2; k++) { let a = flow(x, y); let dx = Math.cos(a)*dir, dy = Math.sin(a)*dir;
          if (prev && dx*prev[0]+dy*prev[1] < 0) { dx = -dx; dy = -dy; }
          prev = [dx, dy]; x += dx*length/S; y += dy*length/S; pts.push([x, y]); }
        return pts; };
      const path = [...walk(-1).reverse(), [px, py], ...walk(1)];
      const birth = p.from + (p.to-p.from)*n/list.length, phase = r()*6.283, base = pos.length/3;
      path.forEach((q, k) => {
        const a = path[Math.max(0, k-1)], b = path[Math.min(path.length-1, k+1)];
        const l = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1, tx = (b[0]-a[0])/l, ty = (b[1]-a[1])/l, t = k/(path.length-1);
        const h = half * (.65 + .35*Math.sin(Math.PI*t));
        for (const side of [0, 1]) { const o = side ? h : -h;
          const at = Math.min(H-1, Math.max(0, py|0))*W + Math.min(W-1, Math.max(0, px|0));
          const d = depth ? depth[at*4]/255 - .5 : smooth[at] - .5;
          pos.push(q[0]-ty*o, q[1]+tx*o, (s.relief ?? 0) * d + (s.relief ? count % 17 * .15 : 0)); uv.push(t, side); col.push(...out); info.push(birth, phase, tx, ty); }
        if (k < path.length-1) { const j = base+k*2; idx.push(j, j+1, j+2, j+1, j+3, j+2); }
      });
      count++;
    });
  }
  console.log('strokes', count);
  const geo = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['uv', uv, 2], ['tint', col, 3], ['info', info, 4]])
    geo.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { progress: { value: 0 }, time: { value: 0 } },
    vertexShader: `attribute vec3 tint; attribute vec4 info; uniform float time;
      varying vec2 vUv; varying vec3 vC; varying vec2 vI; varying vec2 vN;
      void main(){ vUv=uv; vC=tint; vI=info.xy; vN=vec2(-info.w,info.z);
        vec3 p=position; p.xy+=info.zw*sin(time*2.6+info.y)*1.7;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: NOISE + `uniform float progress; varying vec2 vUv; varying vec3 vC; varying vec2 vI; varying vec2 vN;
      void main(){
        float g=(progress-vI.x)/.05; if(g<=0.||vUv.x>g) discard;
        float b=noise(vec2(vUv.y*9.+vI.y*7., vUv.x*1.8));
        float x=(vUv.x-.5)*2., y=(vUv.y-.5)*2.;
        float a=1.-smoothstep(.82,1., pow(abs(x),4.)+y*y + (b-.5)*.35);
        float side=(vUv.y-.5)*dot(vN, normalize(vec2(-.6,-.8)));   // thick-paint lighting
        vec3 c=vC*(.9+.22*b) + side*.22 - smoothstep(.65,1.,abs(y))*.05;
        gl_FragColor=vec4(c,a*.97); }`
  });
  return { object: new THREE.Mesh(geo, mat),
    update(_, t) { mat.uniforms.progress.value = (t - (s.start ?? 0)) / (s.paint ?? 4); mat.uniforms.time.value = t; } };
}
