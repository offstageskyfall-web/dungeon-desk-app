// Efeitos das armadilhas calculados na placa de vídeo (WebGL): fogo, gelo, raio, ácido, gás, poeira...
// Cada efeito tem três camadas: 0 = chão (embaixo dos tokens), 1 = fumaça e névoa, 2 = luz (somada ao mapa).
// Um único canvas WebGL serve a todos; o resultado é copiado para o canvas do mapa. Medidas em quadrados.
const MAX = 560;

const HEAD = `precision highp float;
varying vec2 v;
uniform vec2 uH; uniform float uExt, uRound, uT, uD, uS; uniform int uPass; uniform vec2 uA[8]; uniform int uN; uniform vec3 uC;
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p){ return vec2(h1(p), h1(p + 71.7)); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; p += uS; for (int i = 0; i < OCT; i++) { s += a*noise(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 3.7; a *= .5; } return s / (1. - pow(.5, float(OCT))); }
float fbm2(vec2 p){ p += uS; return noise(p)*.65 + noise(p*2.1+5.2)*.35; }
float puff(vec2 p){ float a = .55, s = 0.; p += uS; for (int i = 0; i < OCT; i++) { s += a*abs(2.*noise(p)-1.); p = mat2(1.6,1.2,-1.2,1.6)*p + 3.7; a *= .5; } return clamp(s*1.45, 0., 1.); }
// cresce junto com a explosão, sem distorcer o centro
vec2 zoomOut(vec2 p, float v){ return p / (.5 + .75*(1.-exp(-uT*v))); }
float ridge(vec2 p){ return 1. - abs(2.*fbm(p) - 1.); }
float lin(float x, float s){ float i = floor(x); return mix(h1(vec2(i, s)), h1(vec2(i+1., s)), fract(x)); }
// voronoi: distância à borda e um número por célula
vec2 vor(vec2 p){ p += uS; vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec2 o = h2(i+g); float d = length(g + o - f); if (d < d1) { d2 = d1; d1 = d; id = h1(i+g+3.3); } else if (d < d2) d2 = d; }
  return vec2(d2 - d1, id); }
float E(float a, float b, float c, float d, float t){ return smoothstep(a, b, t) * (1. - smoothstep(c, d, t)); }
float shape(vec2 p){ vec2 q = abs(p)/uH; return uRound > .5 ? length(q) : pow(pow(q.x, 4.) + pow(q.y, 4.), .25); }
vec2 dirOf(vec2 p){ return p / max(length(p), 1e-3); }
`;
const TAIL = `
void main(){ vec2 p = v*uExt; float n = shape(p); vec2 e = smoothstep(vec2(1.), vec2(.82), abs(v)); float ed = e.x*e.y;
  if (uPass == 2) { vec3 c = 1. - exp(-max(light(p, n), 0.)*1.5); c *= ed; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }
  else { vec4 c = uPass == 0 ? ground(p, n) : air(p, n); float a = clamp(c.a, 0., 1.)*ed; gl_FragColor = vec4(clamp(c.rgb, 0., 1.)*a, a); } }`;
const NG = 'vec4 ground(vec2 p, float n){ return vec4(0.); }\n';
const NA = 'vec4 air(vec2 p, float n){ return vec4(0.); }\n';
const NL = 'vec3 light(vec2 p, float n){ return vec3(0.); }\n';

const FX = {
  fire: `
  vec4 ground(vec2 p, float n){ float f = fbm(p*1.7);
    float a = smoothstep(1.12, .45, n + (f-.5)*1.0) * E(.08, .35, uD-.8, uD, uT);
    return vec4(vec3(.05,.035,.025)*(.5+f), a*.88); }
  vec4 air(vec2 p, float n){ vec2 q = vec2(fbm2(p*.8 + uT*.5), fbm2(p*.8 + 9. - uT*.4));
    float s = puff(p*.7 + q*.5 + vec2(0., uT*.5));
    float a = smoothstep(.22, .62, s) * smoothstep(1.5, .3, n - uT*.12) * E(.3, 1., 1.4, uD, uT);
    return vec4(mix(vec3(.05,.045,.045), vec3(.3,.27,.25), s*s*1.3), a*.8); }
  vec3 ramp(float h){ h = max(h, 0.); return vec3(1.9*h, .72*pow(h, 2.2), .16*pow(h, 4.)); }
  vec3 light(vec2 p, float n){ vec2 q = vec2(fbm2(p*1.1 + uT*.9), fbm2(p*1.1 + 9. - uT*.8));
    float f = fbm(zoomOut(p, 2.6)*1.5 + q*1.7 + vec2(0., uT*.7));
    float g = 1.3*(1.-exp(-uT*6.)); float m = smoothstep(g, g-.5, n + (f-.5)*1.1);
    float age = smoothstep(.12, 1.9, uT);
    float heat = m*(pow(f, 2.3)*3.1 + .1*(1.-age))*(1.3-age*.85) - age*.4;
    vec3 c = ramp(heat);
    float vein = pow(ridge(p*2.1), 9.) * smoothstep(1., .5, n) * E(.3, .8, uD-1.3, uD-.2, uT);
    c += vec3(1.5,.42,.06)*vein*(.6+.4*noise(p*3.+uT*3.));
    c += vec3(1.,.4,.1)*exp(-n*n*1.1)*.4*exp(-uT*1.7);
    return c; }`,
  cold: `
  float fr(vec2 p, float n){ float g = 1.12*(1.-exp(-uT*4.)); return g - n - (fbm(p*2.2)-.5)*.55 - pow(ridge(p*3.), 6.)*.12; }
  vec4 ground(vec2 p, float n){ float g = fr(p, n); float m = smoothstep(0., .1, g);
    vec2 c = vor(p*1.9); vec2 c2 = vor(p*4.6 + 4.); float f = fbm(p*2.6);
    vec3 col = mix(vec3(.28,.58,.8), vec3(.78,.93,1.), c.y*.55 + f*.45);
    col = mix(col, vec3(.94,.99,1.), smoothstep(.09, .0, c.x)*.85);
    col = mix(col, vec3(.16,.4,.62), smoothstep(.05, 0., c2.x)*.35);
    col = mix(vec3(.97,1.,1.), col, smoothstep(0., .28, g));
    return vec4(col, m*.86*(1.-smoothstep(uD-.9, uD, uT))); }
  vec4 air(vec2 p, float n){ vec2 q = vec2(fbm2(p*.9+uT*.3), fbm2(p*.9+7.-uT*.25));
    float s = fbm(zoomOut(p, 1.5)*1.1 + q*1.1);
    return vec4(mix(vec3(.62,.82,.94), vec3(1.), s), smoothstep(.4, .85, s)*smoothstep(1.45, .5, n)*E(.02, .3, .9, 2.4, uT)*.62); }
  vec3 light(vec2 p, float n){ float g = 1.12*(1.-exp(-uT*4.)); float x = n - g + (fbm(p*2.2)-.5)*.4;
    vec3 c = vec3(.35,.8,1.2)*exp(-abs(x)*11.)*exp(-uT*2.4)*1.2;
    c += vec3(.2,.55,.9)*exp(-n*n*1.8)*exp(-uT*7.)*1.1;
    vec2 i = floor(p*4.), f = fract(p*4.)-.5; float r = h1(i+uS); vec2 o = f - (h2(i+9.)-.5)*.6;
    float tw = pow(.5+.5*sin(uT*5. + r*40.), 10.);
    float st = exp(-abs(o.x)*30.)*exp(-abs(o.y)*7.) + exp(-abs(o.y)*30.)*exp(-abs(o.x)*7.);
    c += vec3(.9,1.,1.2)*st*tw*step(.6, r)*smoothstep(1., .7, n)*E(.3, .6, uD-1., uD-.2, uT)*1.3;
    return c; }`,
  lightning: `
  float arc(vec2 p, vec2 a, vec2 b, float s){ vec2 d = b-a; float L = max(length(d), .01); d /= L; float x = dot(p-a, d), y = dot(p-a, vec2(-d.y, d.x)); float k = clamp(x/L, 0., 1.);
    float o = (lin(x*1.7, s)-.5)*1.15 + (lin(x*4.3, s+7.)-.5)*.5 + (lin(x*11., s+3.)-.5)*.17;
    y -= o*smoothstep(0., .18, k)*smoothstep(1., .85, k); return length(vec2(y, max(max(-x, x-L), 0.))); }
  vec4 ground(vec2 p, float n){ float r = pow(ridge(p*1.5), 12.); float s = smoothstep(.9, .1, n + (fbm(p*2.)-.5)*.6);
    return vec4(vec3(.03,.03,.05), max(r*smoothstep(1.05, .5, n)*.9, s*.6)*E(.05, .2, uD-.6, uD, uT)); }
  vec4 air(vec2 p, float n){ float s = fbm(p*1.1 + vec2(uT*.2, uT*.6)); return vec4(vec3(.5,.56,.72)*s, smoothstep(.45, .85, s)*smoothstep(1.3, .3, n)*E(.3, .8, 1.1, uD, uT)*.45); }
  vec3 light(vec2 p, float n){ float st = floor(uT*12.); vec3 c = vec3(0.); float en = 1.-smoothstep(uD*.5, uD*.9, uT);
    for (int i = 0; i < 8; i++) { if (i >= uN) break; vec2 a = uA[i]; float fi = float(i); float s = st*3.1 + fi*17. + uS;
      vec2 o = length(a) < .45 ? a + vec2(.5 - h1(vec2(s, 2.)), -uExt) : vec2(0.);
      float d = arc(p, o, a, s); float pw = .55 + .45*h1(vec2(s, 5.));
      c += (vec3(.25,.45,1.3)*.055/(d+.035)*exp(-d*1.7) + vec3(1.6,1.8,2.2)*smoothstep(.05, .01, d))*pw;
      vec2 mid = mix(o, a, .45); vec2 dv = a - o; vec2 b = mid + vec2(dv.x*.45 - dv.y*.4*(h1(vec2(s, 8.))*2.-1.), dv.y*.45 + dv.x*.4*(h1(vec2(s, 8.))*2.-1.));
      float d2 = arc(p, mid, b, s+50.); c += (vec3(.2,.38,1.2)*.018/(d2+.03)*exp(-d2*2.) + vec3(1.)*smoothstep(.025, 0., d2))*pw*.7;
      float da = length(p-a); c += vec3(.5,.7,1.4)*.055/(da*da*4.+.09)*exp(-da*1.5)*pw; }
    float r = pow(ridge(p*1.25 + st*2.7), 34.)*smoothstep(1.1, .7, n); c += vec3(.4,.65,1.6)*r*1.6;
    c += vec3(.3,.5,1.2)*exp(-n*n*1.6)*(.7*exp(-uT*7.) + .16);
    return c*en; }`,
  acid: `
  float hg(vec2 p){ float n = shape(p); float g = 1.12*(1.-exp(-uT*4.5)) - smoothstep(uD-1.1, uD, uT)*1.5;
    float h = g - n + (fbm(p*1.25 + uT*.05)-.5)*1.0;
    vec2 i = floor(p*2.3), f = fract(p*2.3); vec2 o = .3 + .4*h2(i+uS); float k = fract(uT*.75 + h1(i+4.)); float r = .3*k; float d = length(f-o);
    float b = sqrt(max(r*r - d*d, 0.))*step(k, .93)*step(.35, h1(i+8.));
    return smoothstep(0., .5, h)*.5 + b*.9*step(.08, h); }
  vec4 ground(vec2 p, float n){ float h = hg(p); vec2 e = vec2(.03, 0.); vec3 nn = normalize(vec3(h-hg(p+e.xy), h-hg(p+e.yx), .05));
    float df = clamp(dot(nn, normalize(vec3(-.5,-.7,.7))), 0., 1.); float sp = pow(df, 26.);
    float f = fbm(p*2.4 + vec2(uT*.15, 0.));
    vec3 c = mix(vec3(.2,.36,.02), vec3(.62,.86,.1), f*.7 + h*.5); c *= .45 + .8*df; c += vec3(1.,1.,.75)*sp*.95;
    c = mix(vec3(.1,.18,.0), c, smoothstep(.02, .14, h));
    return vec4(c, smoothstep(.015, .05, h)*.95); }
  vec4 air(vec2 p, float n){ float s = fbm(p*1.2 + vec2(sin(uT)*.2, uT*.9)); return vec4(mix(vec3(.4,.55,.15), vec3(.85,.95,.5), s), smoothstep(.5, .9, s)*smoothstep(1.25, .3, n)*E(.4, 1., uD-1.4, uD, uT)*.5); }
  vec3 light(vec2 p, float n){ float h = hg(p); vec3 c = vec3(.45,.8,.08)*exp(-n*n*1.3)*(.18*E(.2, .6, uD-1.2, uD, uT) + 1.5*exp(-uT*5.));
    c += vec3(.4,.7,.05)*smoothstep(0., .04, h)*smoothstep(.16, .04, h)*.45; return c; }`,
  poison: `
  float den(vec2 p, vec2 q){ return fbm(zoomOut(p, 1.1)*1.5 + q*.35 + vec2(uT*.06, uT*.13)); }
  ${NG}
  vec4 air(vec2 p, float n){ vec2 q = vec2(fbm2(p*.75 + uT*.35), fbm2(p*.75 + 11. - uT*.3)); float d = den(p, q); float dd = den(p + vec2(-.13,-.17), q);
    float g = 1.4*(1.-exp(-uT*1.9)); float body = smoothstep(g, g-.75, n + (d-.5)*.7);
    float a = body*smoothstep(.02, .42, d + .1)*(1.-smoothstep(uD-1.7, uD, uT + (1.-d)*.5));
    float sh = clamp(.42 + (d-dd)*1.9, 0., 1.);
    vec3 c = mix(vec3(.05,.14,.03), vec3(.6,.86,.25), sh*.6 + d*.4);
    return vec4(c, a*.72); }
  vec3 light(vec2 p, float n){ return vec3(.18,.5,.08)*exp(-n*n*1.2)*(.9*exp(-uT*3.) + .12*E(.2, .8, uD-1.5, uD-.3, uT)); }`,
  thunder: `
  vec4 ground(vec2 p, float n){ vec2 c = vor(p*1.15 + fbm2(p*2.)*.35); float g = 1.1*(1.-exp(-uT*5.)); float w = .13*(1.05-n)*step(n, g);
    float cr = smoothstep(w, w*.25, c.x)*step(n, 1.); float dust = smoothstep(1.1, .2, n)*.28;
    return vec4(vec3(.03,.025,.035), max(cr*.92, dust)*(1.-smoothstep(uD-.8, uD, uT))); }
  vec4 air(vec2 p, float n){ float g = 1.25*(1.-exp(-uT*3.2)); float s = puff(zoomOut(p, 2.)*1.1);
    float r = exp(-pow((n-g)*3.2, 2.)); return vec4(mix(vec3(.3,.27,.3), vec3(.76,.71,.72), s), r*smoothstep(.12, .6, s)*(1.-smoothstep(.5, uD, uT))*.85); }
  vec3 light(vec2 p, float n){ vec3 c = vec3(0.); vec2 d = dirOf(p); float st = .55 + .9*noise(d*7. + uS)*noise(d*17. + uS);
    for (int i = 0; i < 3; i++) { float t = uT - float(i)*.3; if (t < 0.) continue; float g = 1.22*(1.-exp(-t*3.4)); float x = n-g;
      float r = x > 0. ? exp(-x*38.) : exp(x*5.5); float co = exp(-abs(x)*42.);
      c += (vec3(.45,.3,1.15)*r*st*1.3 + vec3(1.2,1.1,1.6)*co)*exp(-t*2.1); }
    c += vec3(.6,.5,1.3)*exp(-n*n*4.)*1.2*exp(-uT*7.); return c; }`,
  necrotic: `
  vec2 sw(vec2 p){ float l = length(p)/max(uH.x, uH.y); float a = uT*1.9 + 2.6/(.3+l); return mat2(cos(a), sin(a), -sin(a), cos(a))*p*(1. + uT*.35); }
  vec4 ground(vec2 p, float n){ float f = fbm(p*1.9); return vec4(vec3(.03,.05,.035)*(.5+f), smoothstep(1.1, .35, n + (f-.5)*.9)*E(.15, .7, uD-.8, uD, uT)*.8); }
  vec4 air(vec2 p, float n){ float f = fbm(sw(p)*1.25); float a = smoothstep(1.3, .35, n + (f-.5)*.7)*(.35+.9*f)*E(.05, .4, uD-1.1, uD, uT);
    return vec4(mix(vec3(.01,.02,.015), vec3(.12,.24,.16), f*f), a*.92); }
  vec3 light(vec2 p, float n){ vec2 q = sw(p); float r = pow(ridge(q*1.35), 11.)*smoothstep(1.2, .5, n); float r2 = pow(ridge(q*2.6 + 5.), 14.)*smoothstep(1., .3, n);
    float e = E(.05, .4, uD-1.2, uD-.1, uT); vec3 c = (vec3(.22,.95,.45)*r*1.25 + vec3(.55,1.,.7)*r2*.8)*e;
    c += vec3(.2,.8,.4)*exp(-n*n*9.)*e*.7*(.7+.3*sin(uT*8.)); return c; }`,
  radiant: `
  ${NG}${NA}
  vec3 light(vec2 p, float n){ vec2 d = dirOf(p); float e = E(0., .18, uD*.42, uD, uT);
    float r = noise(d*6. + uT*.55 + uS)*noise(d*13. - uT*.7 + uS); r = pow(r, 1.4)*3.4; float g = 1.35*(1.-exp(-uT*5.));
    vec3 c = vec3(1.3,.92,.36)*r*smoothstep(g, 0., n)*1.05*e;
    c += vec3(1.7,1.45,.95)*exp(-n*n*14.)*e*1.1; c += vec3(1.,.68,.2)*exp(-n*n*1.7)*e*.28;
    float w = uH.x*.42; float col = exp(-pow(p.x/w, 2.)*2.2)*smoothstep(.25, -.3, p.y); float sh = .55 + .6*noise(vec2(p.x*7., uT*1.2+uS));
    c += vec3(1.2,.95,.5)*col*sh*e*.6;
    float x = n - 1.15*(1.-exp(-uT*3.)); c += vec3(1.4,1.05,.45)*exp(-abs(x)*22.)*exp(-uT*1.6)*1.3;
    float fl = pow(ridge(p*2.3 + uT*.25), 9.)*smoothstep(1., .4, n); c += vec3(1.,.8,.35)*fl*e*.5; return c; }`,
  force: `
  vec3 hex(vec2 p){ vec2 s = vec2(1., 1.7320508); vec2 a = mod(p, s) - s*.5, b = mod(p - s*.5, s) - s*.5; vec2 g = dot(a,a) < dot(b,b) ? a : b; vec2 q = abs(g); return vec3(.5 - max(dot(q, s*.5), q.x), p - g); }
  ${NG}
  vec4 air(vec2 p, float n){ return vec4(.16,.02,.07, smoothstep(1.1, .5, n)*E(0., .15, .5, uD, uT)*.5); }
  vec3 light(vec2 p, float n){ vec3 h = hex(p*2.4); float cn = shape(h.yz/2.4); float lim = smoothstep(1.22, .9, cn); float g = 1.35*(1.-exp(-uT*3.)); float r = h1(floor(h.yz*3.) + uS);
    float w = exp(-pow((cn-g)*4.2, 2.))*lim; float on = smoothstep(g+.05, g-.05, cn)*lim*(.35+.65*r); float fd = 1.-smoothstep(uD*.45, uD, uT + r*.4);
    float ed = smoothstep(.09, .0, h.x); vec3 c = vec3(1.4,.22,.45)*ed*(on*.85*fd + w*1.8*fd);
    c += vec3(1.2,.25,.45)*(w*.75 + on*.16*(.4+r))*fd; c += vec3(1.5,1.,1.2)*ed*w*fd;
    float x = n - g; c += vec3(1.6,.6,.85)*exp(-abs(x)*20.)*exp(-uT*2.)*1.2;
    float pl = pow(ridge(p*1.8 - uT*1.6), 8.); c += vec3(1.5,.4,.65)*pl*exp(-n*n*3.)*fd*1.2; c += vec3(1.6,.8,1.)*exp(-n*n*9.)*1.3*exp(-uT*6.); return c; }`,
  psychic: `
  ${NG}
  vec4 air(vec2 p, float n){ return vec4(.12,.02,.16, smoothstep(1.2, .3, n + (fbm(p*1.1+uT*.5)-.5)*.6)*E(0., .25, uD-1.2, uD, uT)*.72); }
  vec3 light(vec2 p, float n){ vec2 q = vec2(fbm2(p*1.15 + uT*.7), fbm2(p*1.15 + 8. - uT*.6)) - .5; float m = shape(p + q*uH*.75);
    float ph = m*17. - uT*8.5; float w = pow(.5+.5*sin(ph), 5.); float w2 = pow(.5+.5*sin(ph + 1.1), 9.);
    float e = smoothstep(1.2, .75, m)*E(0., .2, uD-1.2, uD, uT); vec3 c = vec3(1.35,.25,1.05)*w*e*1.1 + vec3(.25,.75,1.4)*w2*e*.8;
    c += vec3(1.5,.6,1.3)*exp(-m*m*10.)*e*(.8+.3*sin(uT*9.)); float g = 1.3*(1.-exp(-uT*3.2)); c += vec3(1.3,.5,1.2)*exp(-abs(n-g)*16.)*exp(-uT*2.2)*1.3; return c; }`,
  shadow: `
  vec2 sw(vec2 p){ float l = length(p)/max(uH.x, uH.y); float a = -uT*1.3 - 1.9/(.35+l); return mat2(cos(a), sin(a), -sin(a), cos(a))*p*(1. + uT*.22); }
  vec4 ground(vec2 p, float n){ float f = fbm(p*1.7); return vec4(vec3(.05,.015,.1)*(.5+f), smoothstep(1.12, .35, n + (f-.5)*.9)*E(.02, .35, uD-.9, uD, uT)*.9); }
  vec4 air(vec2 p, float n){ vec2 q = sw(p); float s = puff(q*1.1 + fbm2(p*.9 + uT*.5)*.6); float g = 1.45*(1.-exp(-uT*4.));
    float a = smoothstep(g, g-.6, n + (s-.5)*.8)*smoothstep(.1, .6, s)*E(.0, .15, uD-1.6, uD, uT + (1.-s)*.4);
    return vec4(mix(vec3(.02,.005,.045), vec3(.3,.12,.5), s*s*1.1), a*.9); }
  vec3 light(vec2 p, float n){ vec2 q = sw(p); float e = E(.02, .3, uD-1.4, uD-.1, uT); float r = pow(ridge(q*1.25), 13.)*smoothstep(1.25, .4, n);
    vec3 c = (vec3(.62,.16,1.35)*r*1.7 + vec3(1.1,.6,1.6)*pow(ridge(q*2.4 + 5.), 18.)*smoothstep(1., .3, n)*.9)*e;
    c += vec3(.5,.12,1.1)*exp(-n*n*2.4)*(1.1*exp(-uT*4.) + .16*e); return c; }`,
  abyss: `
  float rim(vec2 p){ float g = 1.08*(1.-exp(-uT*5.)) - smoothstep(uD-1.1, uD, uT)*1.6; return g - shape(p) + (fbm(p*1.6 + uT*.16)-.5)*.6; }
  vec4 ground(vec2 p, float n){ float h = rim(p); float a = uT*.35 + 1.4/(.4+length(p)); vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a))*p; float f = fbm(q*1.3);
    vec3 c = mix(vec3(.004,.003,.012), vec3(.06,.03,.12), pow(f, 2.)*1.5); c = mix(vec3(.0), c, smoothstep(0., .25, h)); return vec4(c, smoothstep(-.06, .1, h)*.97); }
  vec4 air(vec2 p, float n){ float s = puff(p*.95 + vec2(fbm2(p + uT*.4), fbm2(p + 7. - uT*.35))*.8); float x = n - 1.05;
    return vec4(vec3(.012,.008,.025) + vec3(.06,.04,.1)*s*s, exp(-x*x*7.)*smoothstep(.12, .65, s)*E(.05, .5, uD-1.4, uD, uT)*.8); }
  vec3 light(vec2 p, float n){ float h = rim(p); float e = E(.05, .4, uD-1.3, uD-.2, uT); float w = noise(dirOf(p)*4. + uT*.6 + uS);
    vec3 c = vec3(.16,.62,.6)*exp(-abs(h)*17.)*(.25+w)*.9*e; vec2 g = p*7.; vec2 i = floor(g), f = fract(g)-.5; float r = h1(i+uS); vec2 o = f - (h2(i+3.)-.5)*.6;
    c += mix(vec3(.5,.4,1.1), vec3(.5,1.1,1.), h1(i+9.))*exp(-dot(o,o)*130.)*step(.72, r)*(.5+.5*sin(uT*3.+r*50.))*smoothstep(.12, .35, h)*e;
    c += vec3(.22,.1,.42)*exp(-n*n*3.)*1.6*exp(-uT*5.); return c; }`,
  dust: `
  ${NG}
  vec4 air(vec2 p, float n){ vec2 q = vec2(fbm2(p*1. + uT*.3), fbm2(p*1. + 6. - uT*.3)); vec2 z = zoomOut(p, 2.)*1.05 + q*.5; float s = puff(z); float s2 = puff(z + vec2(-.13,-.17));
    float g = 1.45*(1.-exp(-uT*4.)); float a = smoothstep(g, g-.7, n + (s-.5)*.8)*smoothstep(.04, .5, s)*(1.-smoothstep(.15, uD, uT + (1.-s)*.4));
    return vec4(uC*(.6 + s*.55 + (s-s2)*1.1), a*.8); }
  ${NL}`
};

let gl = null;
let cv = null;
let dead = false;
let progs = new Map();
let par = null; // extensão que avisa quando a compilação acabou
function boot() {
  if (gl || dead) return gl;
  try {
    cv = document.createElement('canvas');
    cv.width = cv.height = MAX;
    gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  } catch {}
  if (!gl) {
    dead = true;
    return null;
  }
  cv.addEventListener('webglcontextlost', () => {
    // a placa reiniciou: começa de novo na próxima armadilha
    gl = null;
    progs = new Map();
  });
  par = gl.getExtension('KHR_parallel_shader_compile');
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND);
  return gl;
}
// começa a compilar um efeito. Com a extensão de compilação paralela nada trava: o resultado é conferido depois
function build(kind, light) {
  if (!FX[kind] || !boot()) return null;
  const key = kind + (light ? 'L' : '');
  if (progs.has(key)) return progs.get(key);
  const mkSh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram();
  const fs = mkSh(gl.FRAGMENT_SHADER, `#define OCT ${light ? 3 : 4}\n${HEAD}${FX[kind]}${TAIL}`);
  // y para baixo, como no mapa
  gl.attachShader(p, mkSh(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x, -a.y); gl_Position = vec4(a, 0., 1.); }'));
  gl.attachShader(p, fs);
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  const pr = { kind, p, fs, u: null, state: 'wait' };
  progs.set(key, pr);
  return pr;
}
// pronto para desenhar? (sem a extensão, a pergunta espera a compilação terminar)
function ready(pr) {
  if (!pr || pr.state === 'bad') return false;
  if (pr.state === 'ok') return true;
  if (par && !gl.getProgramParameter(pr.p, par.COMPLETION_STATUS_KHR)) return false;
  if (!gl.getProgramParameter(pr.p, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.error('efeito ' + pr.kind, gl.getShaderInfoLog(pr.fs));
    pr.state = 'bad';
    return false;
  }
  pr.u = {};
  for (const n of ['uH', 'uExt', 'uRound', 'uT', 'uD', 'uS', 'uPass', 'uA', 'uN', 'uC']) pr.u[n] = gl.getUniformLocation(pr.p, n);
  pr.state = 'ok';
  return true;
}
// o efeito na qualidade pedida ou, enquanto ela não fica pronta, na outra
function program(kind, light) {
  const a = build(kind, light);
  if (ready(a)) return a;
  const b = progs.get(kind + (light ? '' : 'L'));
  return b && b.state === 'ok' ? b : null;
}
export const fxReady = (kind, light) => !!program(kind, light);

// a placa só termina de preparar o efeito no primeiro desenho de verdade: faz um bem pequeno agora
let tiny = null;
function firstDraw(pr) {
  if (!tiny) tiny = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d');
  const o = { hx: 1, hy: 1, round: true, ext: 1.5, t: 0.5, d: 2, seed: 1, aims: [[1, 0]], color: [1, 1, 1], alpha: 1 };
  for (const pass of [0, 1, 2]) drawFx(tiny, 4, pr.kind, pass, 1, 1, o, progs.get(pr.kind + 'L') === pr);
}

// prepara todos os efeitos com calma, um de cada vez, depois que a mesa abriu: a primeira armadilha não trava o mapa
let warming = false;
export function warmAll(isLight) {
  if (warming) return;
  warming = true;
  const list = Object.keys(FX);
  const idle = window.requestIdleCallback ? (cb) => requestIdleCallback(cb, { timeout: 3000 }) : (cb) => setTimeout(cb, 200);
  const step = () => {
    if (dead || !list.length) return;
    if (document.hidden) return setTimeout(step, 3000);
    const pr = build(list[0], isLight());
    if (!pr) return;
    if (ready(pr) || pr.state === 'bad') {
      list.shift();
      if (pr.state === 'ok') firstDraw(pr);
    }
    setTimeout(() => idle(step), 120);
  };
  setTimeout(() => idle(step), 2500);
}

// resolução que a placa aguenta: cai se os quadros começarem a demorar durante um efeito
let quality = 1;
let lastFrame = 0;
let slow = 0;
export function fxTick(now) {
  const d = now - lastFrame;
  lastFrame = now;
  if (d <= 0 || d > 250) return (slow = 0);
  slow = d > 30 ? slow + 1 : Math.max(0, slow - 0.5);
  if (slow >= 6 && quality > 0.4) {
    quality *= 0.72;
    slow = 0;
  }
}

// desenha uma camada do efeito em volta de (cx, cy). o: { hx, hy, round, ext, t, d, seed, aims, color } em quadrados e segundos
export function drawFx(ctx, gs, kind, pass, cx, cy, o, light) {
  const pr = program(kind, light);
  if (!pr) return false;
  const m = ctx.getTransform();
  const side = o.ext * 2 * gs;
  const px = Math.max(48, Math.round(Math.min((light ? 256 : MAX) * quality, Math.ceil(side * Math.hypot(m.a, m.b)))));
  gl.viewport(0, 0, px, px);
  gl.useProgram(pr.p);
  const u = pr.u;
  gl.uniform2f(u.uH, o.hx, o.hy);
  gl.uniform1f(u.uExt, o.ext);
  gl.uniform1f(u.uRound, o.round ? 1 : 0);
  gl.uniform1f(u.uT, o.t);
  gl.uniform1f(u.uD, o.d);
  gl.uniform1f(u.uS, o.seed);
  gl.uniform1i(u.uPass, pass);
  if (u.uA && o.aims) {
    const a = new Float32Array(16);
    o.aims.slice(0, 8).forEach((q, i) => a.set(q, i * 2));
    gl.uniform2fv(u.uA, a);
    gl.uniform1i(u.uN, Math.min(8, o.aims.length));
  }
  if (u.uC && o.color) gl.uniform3f(u.uC, o.color[0], o.color[1], o.color[2]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.save();
  ctx.globalAlpha = o.alpha ?? 1;
  ctx.globalCompositeOperation = pass === 2 ? 'lighter' : 'source-over';
  ctx.imageSmoothingEnabled = true;
  // 1 px para dentro: na borda, a suavização pegaria restos do efeito desenhado antes
  ctx.drawImage(cv, 1, MAX - px + 1, px - 2, px - 2, cx - side / 2, cy - side / 2, side, side);
  ctx.restore();
  return true;
}
