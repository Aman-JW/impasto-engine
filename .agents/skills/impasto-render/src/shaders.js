export const NOISE = /* glsl */`
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
`;

export const VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

// uv.x runs along the stroke (0..1), uv.y across it (0..1)
export const STROKE_FRAG = NOISE + /* glsl */`
varying vec2 vUv;
uniform vec3 color; uniform float opacity, reveal, dry, seed, len, wid;
void main(){
  if (reveal <= 0.) discard;
  float x=vUv.x, y=vUv.y;
  float head = reveal*1.08 - .04 + (noise(vec2(y*wid/6., seed))-.5)*.08;
  if (x > head && reveal < 1.) discard;
  float bristle = noise(vec2(y*wid/3.5+seed, x*len/220.));
  float fine    = noise(vec2(y*wid/1.4-seed, x*len/60.));
  float edge = min(y,1.-y)*2.;
  float ragged = fbm(vec2(x*len/70.+seed, y*3.))*.36;
  float a = smoothstep(ragged-.04, ragged+.04, edge + bristle*.12);
  // paint runs out towards the tail and the edges
  float starve = dry*(.35 + .9*x*x + .5*(1.-edge));
  a *= smoothstep(starve-.08, starve+.08, bristle*.7+fine*.3+.12);
  if (dry <= 0.) a = smoothstep(ragged-.04, ragged+.04, edge+bristle*.12);
  vec3 c = color * (.9 + .2*bristle);
  gl_FragColor = vec4(c, a*opacity);
}`;

// Reveals an illustration through successive brush swipes.
export const IMAGE_FRAG = NOISE + /* glsl */`
varying vec2 vUv;
uniform sampler2D map; uniform float reveal, opacity, seed, swipes, angle, aspect;
void main(){
  vec2 p = (vUv-.5)*vec2(aspect,1.);
  float c=cos(angle), s=sin(angle);
  vec2 r = mat2(c,-s,s,c)*p;
  float ext = .5*(abs(c)*aspect+abs(s)), eyt = .5*(abs(s)*aspect+abs(c));
  float u = (r.x+ext)/(2.*ext), v = (r.y+eyt)/(2.*eyt);
  float vv = v*swipes + (fbm(vec2(u*5.,seed))-.5)*.9;
  float band = clamp(floor(vv),0.,swipes-1.);
  float dir = mod(band,2.)<.5 ? u : 1.-u;
  float order = swipes-1.-band;
  float local = reveal*(swipes+.6) - order;
  float streak = noise(vec2(v*260.+seed, u*7.));
  float m = smoothstep(-.015,.015, local*1.4 - dir - .12 - streak*.22);
  if (reveal >= 1.) m = 1.;
  vec4 t = texture2D(map,vUv);
  gl_FragColor = vec4(t.rgb, t.a*m*opacity);
}`;

export const POST_FRAG = NOISE + /* glsl */`
varying vec2 vUv;
uniform sampler2D map; uniform vec2 res; uniform float frameSeed, grain, halftone, boil, dot_, vignette;
void main(){
  vec2 px = vUv*res;
  vec2 off = (vec2(noise(px/18.+frameSeed*17.), noise(px/18.+31.+frameSeed*11.))-.5)*boil/res;
  vec3 c = texture2D(map, vUv+off).rgb;
  float lum = dot(c, vec3(.299,.587,.114));
  vec2 g = mat2(.707,-.707,.707,.707)*px/dot_;
  float d = length(fract(g)-.5);
  float radius = (1.-lum)*.55;
  float dots = 1.-smoothstep(radius-.08, radius+.08, d);
  float mid = smoothstep(.12,.35,lum)*(1.-smoothstep(.7,.92,lum));
  c *= 1. - dots*mid*halftone;
  float paper = fbm(px/2.2)*.7 + noise(px/70.)*.3;
  c += (paper-.5)*grain;
  c -= smoothstep(.72,.9,noise(px/1.7+7.))*grain*.35;
  c *= 1. - vignette*smoothstep(.35,.85,length(vUv-.5));
  gl_FragColor = vec4(c,1.);
}`;

// Frosted pane wiped clear by brush swipes. Timeline is written for 6 seconds.
export const FROST_FRAG = NOISE + /* glsl */`
varying vec2 vUv;
uniform sampler2D map; uniform vec2 res; uniform float time, blurSize, frostAmount; uniform vec3 tint;
vec3 sharp(vec2 p){ return textureLod(map, vec2(p.x/res.x, 1.-p.y/res.y), 0.).rgb; }
vec3 soft(vec2 p){
  vec3 c=vec3(0.); float a=hash(p)*6.283;
  for(int i=0;i<36;i++){ float r=sqrt((float(i)+.5)/36.)*blurSize; a+=2.39996;
    vec2 q=p+vec2(cos(a),sin(a))*r; c+=textureLod(map, vec2(q.x/res.x,1.-q.y/res.y), 3.2).rgb; }
  return c/36.;
}
// one bristly swipe from a to b, drawn between t0 and t0+d
float swipe(vec2 p, vec2 a, vec2 b, float w, float t0, float d, float seed){
  float k=clamp((time-t0)/d,0.,1.); if(k<=0.) return 0.; k=k*k*(3.-2.*k);
  vec2 ab=b-a, dir=normalize(ab), n=vec2(-dir.y,dir.x);
  float u=dot(p-a,dir)/length(ab), v=dot(p-a,n);
  float sc=res.y/788.; w*=sc;
  float bend=sin(clamp(u,0.,1.)*3.1416)*28.*sc;
  v-=bend;
  float bristle=noise(vec2(v/4.+seed, u*5.));
  float half_=w*(.8+.2*sin(clamp(u,0.,1.)*3.1416)) + (fbm(vec2(u*9.,seed))-.5)*34. + (bristle-.5)*22.;
  float side=1.-smoothstep(half_-7., half_+3., abs(v));
  float along=smoothstep(-.06,.02,u + (bristle-.5)*.08) * (1.-smoothstep(k-.03,k+.015,u + (bristle-.5)*.12));
  return side*along;
}
float clearAt(vec2 p){
  vec2 s=res;
  float m=swipe(p, s*vec2(.27,.34), s*vec2(.97,.04), 108., .9, .6, 1.);
  m=max(m, swipe(p, s*vec2(.99,.30), s*vec2(.10,.66), 78., 1.55, .6, 5.));
  m=max(m, swipe(p, s*vec2(.02,.86), s*vec2(.98,.52), 86., 2.2, .6, 9.));
  m=max(m, swipe(p, s*vec2(.92,.78), s*vec2(.04,.99), 74., 2.75, .55, 13.));
  // the whole pane clears from the middle outwards
  float c=length((p/res-vec2(.55,.45))*vec2(.9,1.));
  float all_=smoothstep(3.7,4.7,time)*1.25;
  m=max(m, 1.-smoothstep(all_-.2, all_, c+(fbm(p/60.)-.5)*.25));
  // frost creeps back from the corners
  float back=smoothstep(5.0,6.0,time);
  float edge=length((p/res-.5)*vec2(1.,1.))+(fbm(p/38.)-.5)*.3;
  m*=1.-smoothstep(.86-back*1.15, 1.02-back*1.15, edge)*step(5.0,time);
  return m;
}
void main(){
  vec2 p=vec2(vUv.x, 1.-vUv.y)*res;
  float m=clearAt(p);
  vec2 warp=(vec2(fbm(p/22.),fbm(p/22.+19.))-.47)*22.;
  vec3 frost=soft(p+warp);
  frost=mix(frost, tint, frostAmount+.16*fbm(p/130.+vec2(time*.06,0.)));
  frost+=(noise(p/2.2)-.5)*.025;
  vec3 col=mix(frost, sharp(p), m);
  float rim=clamp((clearAt(p+vec2(3.5,3.5))-clearAt(p-vec2(3.5,3.5))),-1.,1.);
  col+=rim*.22;
  // droplets: little lenses, some sliding and leaving a clear trail
  for(int i=0;i<34;i++){
    float f=float(i);
    vec2 o=vec2(hash(vec2(f,1.3)), .12+hash(vec2(f,7.7))*.78)*res;
    float born=1.9+hash(vec2(f,3.1))*2.0;
    if(time<born) continue;
    float r=3.5+pow(hash(vec2(f,5.9)),2.)*10.;
    float slide = i<8 ? pow(max(0.,time-born-.3),1.7)*(30.+r*4.) : 0.;
    vec2 c=o+vec2(sin(slide/23.+f)*3., slide);
    if(slide>0. && p.y>o.y && p.y<c.y){
      float tx=o.x+sin((p.y-o.y)/23.+f)*3.;
      float tr=1.-smoothstep(r*.25, r*.6, abs(p.x-tx));
      col=mix(col, sharp(p+vec2((p.x-tx)*1.5,0.)), tr*.85*(1.-smoothstep(5.2,5.9,time)));
    }
    vec2 q=(p-c)/vec2(r,r*1.18); float d=length(q);
    if(d<1.){
      vec3 lens=sharp(c-q*r*2.6);
      lens*=1.05-.4*smoothstep(.55,1.,d)*(q.y<0.?1.:.4);
      lens+=smoothstep(.35,0.,length(q-vec2(-.35,-.4)))*.8 + smoothstep(.55,1.,d)*max(q.y,0.)*.35;
      col=mix(col, lens, (1.-smoothstep(.85,1.,d))*smoothstep(0.,.25,time-born)*(1.-smoothstep(5.3,5.95,time)));
    }
  }
  float g=(p.x+p.y*.55)/(res.x*1.6) - (time-4.2)*1.35;
  col+=vec3(.9,.95,1.)*exp(-g*g*260.)*.28*step(4.2,time);
  gl_FragColor=vec4(col,1.);
}`;
