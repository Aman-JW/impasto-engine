// Wet paint: brushstrokes become real displaced geometry with gloss, running drips and water beads.
import * as THREE from 'three';
import { painted } from './painted.js';
import { NOISE } from './shaders.js';
import { rng } from './random.js';

const N = 30;
const COMMON = NOISE + `
uniform sampler2D colorMap, heightMap; uniform vec2 res; uniform float time, relief;
uniform vec4 drip[${N}];   // x, y (pixels, y down), radius, start time
uniform vec2 motion[${N}]; // speed, water (1) or paint (0)

// Returns height added by drips. info = (paint cover, water cover, origin.x, origin.y)
float drips(vec2 p, out vec4 info){
  float h=0.; info=vec4(0.);
  for(int i=0;i<${N};i++){
    vec4 d=drip[i]; float age=time-d.w; if(age<=0.) continue;
    float water=motion[i].y, grow=smoothstep(0.,.5,age), r=d.z*(.45+.55*grow);
    // slow start, speeds up, with a stick-and-slip stutter
    float run=motion[i].x*(pow(age,1.6) + .09*sin(age*7.+float(i)));
    float headY=d.y+max(run,0.);
    if(abs(p.x-d.x)>r*3. || p.y<d.y-r*2. || p.y>headY+r*2.) continue;
    float wob=sin(p.y/31.+float(i))*r*.35 + (noise(vec2(p.y/17.,float(i)))-.5)*r*.5;
    vec2 q=(p-vec2(d.x+wob,headY))/vec2(r,r*(1.3+min(run/500.,.35)));
    if(q.y<0.) q.y*=.72;                                   // teardrop
    float head=sqrt(max(0.,1.-dot(q,q)));
    float u=clamp((p.y-d.y)/max(headY-d.y,1.),0.,1.);
    float w=r*(water>.5 ? .3 : .58)*(.7+.3*u+.25*noise(vec2(p.y/12.,float(i)+4.)));
    float x=(p.x-d.x-wob)/w;
    float inside=step(d.y,p.y)*step(p.y,headY);
    float trail=inside*sqrt(max(0.,1.-x*x))*(water>.5 ? .25 : .6);
    float bulb=sqrt(max(0.,1.-dot((p-vec2(d.x+wob,d.y))/(w*1.25),(p-vec2(d.x+wob,d.y))/(w*1.25))))*.5*step(.5,1.-water);
    float v=max(head,max(trail,bulb));
    if(v>0.){
      h=max(h,v*r*1.15);
      float cover=smoothstep(0.,.35,v);
      if(water>.5) info.y=max(info.y,cover);
      else if(cover>info.x){ info.x=cover; info.zw=d.xy; }
    }
  }
  return h;
}
vec2 toUv(vec2 p){ return vec2(p.x/res.x, 1.-p.y/res.y); }
float paintHeight(vec2 uv){
  vec2 e=1.6/res;
  return (texture2D(heightMap,uv).r*2. + texture2D(heightMap,uv+e).r + texture2D(heightMap,uv-e).r
    + texture2D(heightMap,uv+vec2(e.x,-e.y)).r + texture2D(heightMap,uv-vec2(e.x,-e.y)).r)/6.*relief;
}
// liquid levels out the brush ridges underneath it
float surface(vec2 p){ vec4 i; float d=drips(p,i); return mix(paintHeight(toUv(p)), relief*.65, max(i.x,i.y)) + d; }
`;

export async function createWet(spec, canvas) {
  const W = spec.width ?? 720, H = spec.height ?? 788, duration = spec.duration ?? 6;
  const wet = { relief: 9, drips: 18, beads: 9, paint: 2.2, gloss: 1, tilt: 17, keepClear: [.57, .24, .2], ...spec.wet };
  const src = (spec.layers ?? []).find(l => l.type === 'painted');
  if (!src) throw new Error('"wet" needs one "painted" layer with a src');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);

  const layer = await painted({ ...src, seed: spec.seed ?? 5 }, { width: W, height: H });
  const flat = new THREE.Scene(); flat.add(layer.object); layer.object.frustumCulled = false;
  const ortho = new THREE.OrthographicCamera(-W / 2, W / 2, -H / 2, H / 2, -1000, 1000);
  ortho.position.set(W / 2, H / 2, 10);
  const colorRT = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), heightRT = new THREE.WebGLRenderTarget(W, H);

  const r = rng((spec.seed ?? 5) + 99), count = Math.min(N, wet.drips + wet.beads);
  const drip = [], motion = [];
  for (let i = 0; i < N; i++) {
    const water = i >= wet.drips, on = i < count;
    let x, y; // keep the subject's face free: wet.keepClear = [x, y, radius] as fractions
    for (let k = 0; k < 20; k++) {
      x = .05 + .9 * ((i * .618 + r() * .12 + k * .37) % 1); y = .02 + r() * (water ? .72 : .5);
      const [cx, cy, cr] = wet.keepClear;
      if (Math.abs(x - cx) > cr || y > cy + cr) break;
    }
    drip.push(new THREE.Vector4(x * W, y * H,
      water ? 9 + r() * 10 : 5 + r() * 8, on ? wet.paint * .55 + r() * duration * .45 : 1e5));
    motion.push(new THREE.Vector2(water ? (r() < .6 ? 22 + r() * 40 : 0) : 12 + r() * 30, water ? 1 : 0));
  }
  const uniforms = {
    colorMap: { value: colorRT.texture }, heightMap: { value: heightRT.texture }, res: { value: new THREE.Vector2(W, H) },
    time: { value: 0 }, relief: { value: wet.relief }, gloss: { value: wet.gloss }, drip: { value: drip }, motion: { value: motion }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: COMMON + `varying vec2 vUv; varying vec3 vWorld;
      void main(){ vUv=uv; vec3 q=position; q.z=surface(vec2(uv.x*res.x,(1.-uv.y)*res.y));
        vec4 w=modelMatrix*vec4(q,1.); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: COMMON + `uniform float gloss; varying vec2 vUv; varying vec3 vWorld;
      void main(){
        vec2 p=vec2(vUv.x*res.x,(1.-vUv.y)*res.y);
        vec4 info, tmp; float dh=drips(p,info);
        float h=mix(paintHeight(vUv), relief*.65, max(info.x,info.y))+dh;
        float hx=surface(p+vec2(1.3,0.))-h, hy=surface(p+vec2(0.,1.3))-h;
        vec3 n=normalize(vec3(-hx/1.3, hy/1.3, 1.));
        vec3 col=texture2D(colorMap,vUv).rgb;
        if(info.x>0.){                       // running paint drags the colour from where it started
          vec3 c=texture2D(colorMap,toUv(info.zw)).rgb;
          c=mix(c, texture2D(colorMap,toUv(vec2(info.z,mix(info.w,p.y,.3)))).rgb, .3);
          c=mix(c,col,.18) * (.9+.22*noise(vec2((p.x-info.z)/2.6, p.y/90.)));   // pigment streaks
          c*=.74+.32*smoothstep(0.,7.,dh);                                       // thin edges, rich centre
          col=mix(col,c,info.x*.97);
        }
        if(info.y>0.){                       // clear water: a magnifying lens over the paint
          vec3 lens=texture2D(colorMap,vUv-n.xy*34./res).rgb*1.12;
          lens*=1.-.55*smoothstep(.45,.95,length(n.xy))*step(-.15,n.y);          // dark upper rim
          lens+=vec3(1.,.93,.8)*smoothstep(.15,.8,-n.y)*.34;                     // light gathers at the bottom
          lens+=smoothstep(.2,.04,length(n.xy-vec2(-.34,.42)))*.85;              // glint
          col=mix(col,lens,info.y);
        }
        vec4 above; drips(p+vec2(-5.,-8.),above);                                // contact shadow
        col*=1.-.34*max(above.x,above.y)*(1.-max(info.x,info.y));
        vec3 V=normalize(cameraPosition-vWorld);
        vec3 L=normalize(vec3(sin(time*.9-1.2)*.9, .75, .65));
        vec3 R=reflect(-V,n);
        float wetness=max(info.x,info.y);
        float diff=.74+.38*max(dot(n,L),0.);
        float spec=pow(max(dot(R,L),0.), mix(38.,110.,wetness))*mix(.42,1.1,wetness);
        float window_=smoothstep(.12,.02,length((R.xy-vec2(-.38,.46))*vec2(1.,1.7)))*(.12+.5*wetness);
        float rim=pow(1.-max(dot(n,V),0.),3.)*.35;
        gl_FragColor=vec4(col*diff + (vec3(1.,.96,.9)*(spec+window_) + vec3(.55,.7,.9)*rim)*gloss, 1.);
      }`
  });
  const scene = new THREE.Scene(); scene.background = new THREE.Color(spec.background ?? '#140d0a');
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(W, H, Math.round(W / 3), Math.round(H / 3)), material);
  scene.add(slab);
  const camera = new THREE.PerspectiveCamera(30, W / H, 10, 6000);
  const fit = H / 2 / Math.tan(THREE.MathUtils.degToRad(15));

  return {
    width: W, height: H, fps: spec.fps ?? 24, duration,
    renderAt(t) {
      layer.update(1, t);
      const u = layer.object.material.uniforms;
      u.progress.value = t / wet.paint; u.time.value = 0;
      renderer.setClearColor(0x2a1a12, 1);
      u.heightPass.value = 0; renderer.setRenderTarget(colorRT); renderer.render(flat, ortho);
      renderer.setClearColor(0x000000, 1);
      u.heightPass.value = 1; renderer.setRenderTarget(heightRT); renderer.render(flat, ortho);
      uniforms.time.value = t;
      const k = t / duration, s = k * k * (3 - 2 * k);
      const yaw = THREE.MathUtils.degToRad(wet.tilt * Math.sin(s * Math.PI * 1.5));
      const pitch = THREE.MathUtils.degToRad(-5 * Math.sin(s * Math.PI));
      const d = fit * (.88 - .07 * Math.sin(s * Math.PI));
      camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
      camera.lookAt(0, 0, 0);
      renderer.setRenderTarget(null); renderer.render(scene, camera);
    }
  };
}
