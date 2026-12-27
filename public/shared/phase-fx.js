// Segunda fase: o token cai, salta, gira no ar como uma ficha de verdade e bate na mesa mostrando a outra face.
// O token tem espessura, sombra no chão e duas faces: a da frente é a forma que morreu, a de trás é a nova.
import { drawFx, fxReady } from './trap-gl.js';
import { sparks, shadow } from './traps.js';
import { initials } from './util.js';
import { themeOf, themeKey } from './phase-themes.js';

const TAU = Math.PI * 2;
const FALL = 700; // morre: treme e perde a cor
const JUMP = 1250; // no ar
const LAND = FALL + JUMP;
const SOLID = LAND + 640; // parou de balançar: volta a ser um token comum
const lasts = (f) => f.th.dur || 2600; // quanto tempo o efeito fica no chão depois da batida
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (x) => x * x * (3 - 2 * x);
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function makePhaseFx(d, light) {
  const theme = themeKey((d.preview && d.preview.fx) || d.fx);
  return { id: d.id, theme, th: themeOf(theme), from: d.from, to: d.preview || null, light, calm: reduced(), seed: Math.random() * 90, faces: {}, p: Array.from({ length: 90 }, () => [Math.random(), Math.random(), Math.random(), Math.random(), Math.random()]), t0: performance.now() };
}
export const phaseDone = (f, now) => now - f.t0 > LAND + lasts(f);
// enquanto está no ar (e balançando), o token comum não é desenhado
export const phaseFlying = (f, now) => !f.calm && now - f.t0 < SOLID;
export function phaseShake(list, now) {
  let x = 0;
  let y = 0;
  for (const f of list) {
    const t = now - f.t0 - LAND;
    if (!f.seen || f.calm || t < 0 || t > 900) continue;
    const big = f.th.big || 1;
    const a = (8 + 4 * Math.min(2.5, f.size || 1)) * big;
    const k = a * Math.exp(-t / (200 * big));
    x += Math.sin(t / 16 + f.seed) * k * 0.7;
    y += Math.cos(t / 12) * k;
  }
  return Math.abs(x) + Math.abs(y) > 0.2 ? { x, y } : null;
}

// ---------- as faces ----------
const canvas = (n) => Object.assign(document.createElement('canvas'), { width: n, height: n });
function tinted(src, paint) {
  const c = canvas(src.width);
  const x = c.getContext('2d');
  x.drawImage(src, 0, 0);
  paint(x, c.width);
  x.globalCompositeOperation = 'destination-in';
  x.drawImage(src, 0, 0);
  return c;
}
const flat = (src, color) => tinted(src, (x, n) => {
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = color;
  x.fillRect(0, 0, n, n);
});
// desenha a face uma vez numa imagem própria: girar fica barato mesmo no celular
function faceOf(f, side, map, o, px) {
  const img = map.tokenImage(o.img);
  const n = px > 380 ? 768 : px > 180 ? 512 : 256;
  const key = [o.img, !!img, !!o.clearBg, o.color, initials(o.name), o.rotation || 0, n].join('|');
  const had = f.faces[side];
  if (had && had.key === key) return had;
  const c = canvas(n);
  const x = c.getContext('2d');
  const m = n / 2;
  const r = m * 0.94;
  x.translate(m, m);
  const turn = ((o.rotation || 0) * Math.PI) / 180;
  if (o.clearBg && img) {
    const k = Math.min((r * 2) / img.naturalWidth, (r * 2) / img.naturalHeight);
    x.rotate(turn);
    x.drawImage(img, (-img.naturalWidth * k) / 2, (-img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  } else {
    x.beginPath();
    x.arc(0, 0, r, 0, TAU);
    x.fillStyle = o.color || '#888';
    x.fill();
    x.save();
    if (img) {
      x.beginPath();
      x.arc(0, 0, r * 0.95, 0, TAU);
      x.clip();
      x.rotate(turn);
      const k = (r * 2) / Math.min(img.naturalWidth, img.naturalHeight);
      x.drawImage(img, (-img.naturalWidth * k) / 2, (-img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    } else {
      x.fillStyle = 'rgba(0,0,0,.75)';
      x.font = `700 ${Math.round(r * 0.8)}px 'Roboto Condensed', Segoe UI, sans-serif`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(initials(o.name), 0, r * 0.03);
    }
    x.restore();
    x.beginPath();
    x.arc(0, 0, r, 0, TAU);
    x.lineWidth = r * 0.055;
    x.strokeStyle = 'rgba(0,0,0,.6)';
    x.stroke();
  }
  const face = { key, img: c, rim: flat(c, o.clearBg && img ? '#4a3a2c' : '#2b2320'), edge: flat(c, o.clearBg && img ? '#a58a66' : '#8d7a66'), white: flat(c, '#ffffff'), black: flat(c, '#000000') };
  // a forma que morreu fica sem cor
  if (side === 'a') face.gray = tinted(c, (q) => {
    q.globalCompositeOperation = 'saturation';
    q.fillStyle = '#808080';
    q.fillRect(0, 0, n, n);
    q.globalCompositeOperation = 'multiply';
    q.fillStyle = '#8d8a93';
    q.fillRect(0, 0, n, n);
  });
  return (f.faces[side] = face);
}

// uma ficha com espessura. theta: giro de tombar (0 = frente, PI = verso); spin: giro no próprio plano; axis: eixo do tombo
function piece(ctx, A, B, R, theta, spin, axis, gray, lit) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const front = c >= 0;
  const F = front ? A : B;
  const q = Math.max(0.012, Math.abs(c));
  const D = (R / 0.94) * 2;
  const near = -(R * 0.085) * s * (front ? 1 : -1); // a face que se vê fica do lado de cá da espessura
  const put = (im, dy, a = 1) => {
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(0, dy);
    ctx.scale(1, q);
    ctx.rotate(spin - axis);
    ctx.drawImage(im, -D / 2, -D / 2, D, D);
    ctx.restore();
  };
  ctx.save();
  ctx.rotate(axis);
  const n = Math.min(14, Math.ceil(Math.abs(near * 2) / Math.max(0.6, R * 0.018)));
  for (let i = 0; i < n; i++) put(i > n * 0.62 ? F.edge : F.rim, -near + (near * 2 * i) / n);
  put(F.img, near);
  if (gray > 0 && front && A.gray) put(A.gray, near, gray);
  // a luz vem de cima: escurece ao inclinar e brilha quando passa de frente para ela
  put(F.black, near, (1 - q) * 0.5);
  const shine = Math.pow(clamp(1 - Math.abs(q - 0.72) * 4), 2);
  if (lit && shine > 0.02) put(F.white, near, shine * 0.28);
  ctx.restore();
}

const hop = (u) => 4 * u * (1 - u);
const tumble = (u) => Math.PI * 5 * (1 - Math.pow(1 - u, 1.32)); // de frente e de ponta-cabeça bem no alto do salto
function place(f, tok, gs, now) {
  const t = now - f.t0;
  const a = f.from;
  const s1 = Number(tok.size) || 1;
  const s0 = Number(a.size) || s1;
  const k = smooth(clamp((t - FALL) / JUMP));
  const mid = (o, s, v) => (o[v] + s / 2) * gs;
  f.size = s1;
  return {
    t,
    u: clamp((t - FALL) / JUMP),
    x: mid(a, s0, 'x') * (1 - k) + mid(tok, s1, 'x') * k,
    y: mid(a, s0, 'y') * (1 - k) + mid(tok, s1, 'y') * k,
    R: ((s0 * (1 - k) + s1 * k) * gs) / 2 - 3,
    s: s0 * (1 - k) + s1 * k
  };
}
const glow = (ctx, rgb, x, y, r, a) => {
  if (a <= 0.004 || r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.45, `rgba(${rgb},${a * 0.42})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
};

// tamanho do efeito em volta do token, em quadrados. Os raios escolhem onde cair uma vez só
function area(f, P, k = 1) {
  const e = (P.s / 2 + 0.75) * (f.th.reach || 1) * k;
  if (!f.aims) f.aims = f.p.slice(0, 5).map((p, i) => [Math.cos(((i + p[0] * 0.7) / 5) * TAU), Math.sin(((i + p[0] * 0.7) / 5) * TAU)]);
  return { hx: e, hy: e, round: true, ext: e * 1.45, seed: f.seed, aims: f.aims.map((a) => [a[0] * e * 0.85, a[1] * e * 0.85]) };
}

// fumaça e luz do tema depois da batida. s: segundos desde ela
function mist(ctx, gs, f, P, s, light) {
  const o = Object.assign(area(f, P), { t: s, d: lasts(f) / 1000 });
  const a = f.calm ? 0.5 : 0.9; // movimento reduzido: passa por cima do token, então de leve
  if (f.th.air) drawFx(ctx, gs, f.th.air, 1, P.x, P.y, Object.assign({}, o, { alpha: a }), light);
  if (f.th.glow) drawFx(ctx, gs, f.th.glow, 2, P.x, P.y, Object.assign({}, o, { alpha: f.calm ? 0.5 : 1 }), light);
}

// lascas do chão: voam na batida, quicam, param em volta e somem com a rachadura
function debris(ctx, f, P, s) {
  const end = lasts(f) / 1000;
  const fade = 1 - smooth(clamp((s - end + 0.9) / 0.8));
  if (fade <= 0) return;
  ctx.save();
  for (const p of f.p.slice(0, f.light ? 14 : 28)) {
    const T = 0.45 + p[3] * 0.55; // tempo no ar
    const u = clamp(s / T);
    const v = clamp((s - T) / 0.26);
    const a = p[0] * TAU;
    const d = P.R * (0.95 + (0.5 + p[1] * 2.1) * (u + v * 0.08));
    const h = P.R * (4 * u * (1 - u) * (0.6 + p[2] * 1.5) + 4 * v * (1 - v) * 0.12);
    const r = P.R * (0.07 + p[4] * p[4] * 0.17) * (1 + h / P.R / 3);
    const x = P.x + Math.cos(a) * d;
    const y = P.y + Math.sin(a) * d;
    const turn = p[2] * TAU + (u + v * 0.2) * (p[1] - 0.5) * 14;
    ctx.globalAlpha = 0.4 * fade * (1 - Math.min(0.7, h / P.R / 3));
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x + r * 0.25 + h * 0.2, y + r * 0.4 + h * 0.25, r, r * 0.75, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = fade;
    const pt = (i, k) => {
      const q = turn + (i / 6) * TAU;
      const w = r * k * (0.72 + 0.5 * Math.abs(Math.sin(p[3] * 40 + i * 2.3)));
      return [x + Math.cos(q) * w, y - h + Math.sin(q) * w];
    };
    for (const [k, c, o] of [[1, '#4a4037', 0], [0.78, p[1] > 0.5 ? '#8c7b67' : '#776a5a', -0.12]]) {
      ctx.fillStyle = c;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const [qx, qy] = pt(i, k);
        if (i) ctx.lineTo(qx + r * o, qy + r * o);
        else ctx.moveTo(qx + r * o, qy + r * o);
      }
      ctx.fill();
    }
  }
  ctx.restore();
}

// tentáculos de sombra: saem do abismo, se contorcem e voltam para dentro. ms: idade; dur: quanto duram
function tentacles(ctx, f, P, ms, dur, size) {
  if (ms <= 0 || ms >= dur) return;
  const n = f.light ? 7 : 11;
  const S = f.light ? 14 : 22;
  const s = ms / 1000;
  ctx.save();
  ctx.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    const p = f.p[i];
    const born = p[2] * 220;
    const up = smooth(clamp((ms - born) / 420)) * (1 - smooth(clamp((ms - dur + 520 - p[3] * 160) / 420)));
    if (up <= 0.02) continue;
    const a0 = ((i + p[0] * 0.6) / n) * TAU;
    const L = P.R * (2.3 + p[1] * 1.2) * size * up;
    const w0 = P.R * (0.2 + p[4] * 0.1) * (0.6 + 0.4 * up) * size;
    const curl = (p[3] > 0.5 ? 1 : -1) * (1.1 + p[1] * 1.2);
    let x = P.x + Math.cos(a0) * P.R * 0.62;
    let y = P.y + Math.sin(a0) * P.R * 0.62;
    const l = [];
    const r = [];
    const mid = [];
    for (let j = 0; j <= S; j++) {
      const q = j / S;
      // a ponta se mexe mais que a base e se enrola
      const a = a0 + Math.sin(s * (2.1 + p[4]) + i * 1.9 - q * 3.4) * 0.75 * q + curl * q * q * (0.75 + 0.35 * Math.sin(s * 1.6 + i));
      const w = w0 * Math.pow(1 - q, 0.85) + 0.4;
      l.push([x - Math.sin(a) * w, y + Math.cos(a) * w]);
      r.push([x + Math.sin(a) * w, y - Math.cos(a) * w]);
      mid.push([x, y, w, a]);
      x += (Math.cos(a) * L) / S;
      y += (Math.sin(a) * L) / S;
    }
    const path = new Path2D();
    l.forEach((q, j) => (j ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
    r.reverse().forEach((q) => path.lineTo(q[0], q[1]));
    path.closePath();
    // sombra no chão, corpo negro, contorno frio e as ventosas
    ctx.save();
    ctx.translate(P.R * 0.07, P.R * 0.11);
    ctx.fillStyle = 'rgba(0,0,0,.42)';
    ctx.fill(path);
    ctx.restore();
    const g = ctx.createRadialGradient(P.x, P.y, P.R * 0.6, P.x, P.y, P.R * 3);
    g.addColorStop(0, '#1b1230');
    g.addColorStop(0.5, '#0d0818');
    g.addColorStop(1, '#040208');
    ctx.fillStyle = g;
    ctx.fill(path);
    ctx.strokeStyle = `rgba(120,214,208,${0.62 * up})`;
    ctx.lineWidth = Math.max(0.6, P.R * 0.022);
    ctx.stroke(path);
    ctx.fillStyle = `rgba(146,112,204,${0.7 * up})`;
    for (let j = 2; j < S - 2; j += 2) {
      const [mx, my, w, a] = mid[j];
      const d = curl > 0 ? 0.45 : -0.45;
      ctx.beginPath();
      ctx.arc(mx - Math.sin(a) * w * d, my + Math.cos(a) * w * d, w * 0.26, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

// embaixo dos tokens: brasa que se junta, sombra de quem está no ar e o chão que racha na batida
export function drawPhaseGround(map, ctx, gs, f, tok, now) {
  const P = place(f, tok, gs, now);
  const { t, u } = P;
  const T = f.th;
  if (f.calm) return;
  ctx.save();
  if (t < LAND) {
    const k = smooth(clamp((t - 260) / (FALL - 260))) * (1 - clamp((t - FALL) / 420));
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, T.heat, P.x, P.y, P.R * (2.6 - k * 0.7), 0.75 * k);
    ctx.globalCompositeOperation = 'source-over';
    // o tema já aparece em volta de quem caiu, e some quando ele salta
    if (T.pre && t > 180 && t < FALL + 420) {
      const o = Object.assign(area(f, P, 0.8), { t: (t - 180) / 1000, d: 2.6, alpha: clamp((t - 180) / 260) * (1 - clamp((t - FALL) / 420)) });
      for (const pass of [0, 1, 2]) drawFx(ctx, gs, T.pre, pass, P.x, P.y, o, map.fxLight);
    }
    if (T.tentacles) tentacles(ctx, f, P, t - 200, FALL + 250, 0.62);
    if (t > FALL) {
      const h = hop(u);
      const q = Math.abs(Math.cos(tumble(u)));
      shadow(ctx, P.x + h * P.R * 0.35, P.y + h * P.R * 0.75, P.R * (1 + h * 0.35), P.R * (0.3 + 0.7 * q) * (1 + h * 0.25), 0.7 - h * 0.34);
    }
  } else {
    const s = (t - LAND) / 1000;
    drawFx(ctx, gs, T.ground, 0, P.x, P.y, Object.assign(area(f, P), { t: s, d: lasts(f) / 1000 }), map.fxLight);
    // calor nas rachaduras
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, T.heat, P.x, P.y, P.R * 2.3, 0.55 * Math.exp(-s * 1.7));
    if (t < SOLID) {
      ctx.globalCompositeOperation = 'source-over';
      shadow(ctx, P.x + 2, P.y + P.R * 0.1, P.R, P.R, 0.6);
    }
    ctx.globalCompositeOperation = 'source-over';
    if (t >= SOLID) mist(ctx, gs, f, P, s, map.fxLight); // parado, ele fica por cima do efeito: o rosto não some
    if (T.tentacles) tentacles(ctx, f, P, t - LAND, lasts(f) - 500, 1);
  }
  ctx.restore();
}

// o token no ar, por cima dos outros
export function drawPhaseToken(map, ctx, gs, f, tok, now) {
  const P = place(f, tok, gs, now);
  const { t, u, R } = P;
  const m = ctx.getTransform();
  const px = R * 2 * Math.hypot(m.a, m.b) * 1.6;
  effects(map, ctx, gs, f, P); // brasas, onda e faíscas saem de baixo dele, sem cobrir o rosto
  if (!f.calm && t < SOLID) {
    const A = faceOf(f, 'a', map, f.from, px);
    const B = faceOf(f, 'b', map, f.to && f.to.img ? Object.assign({}, tok, { img: f.to.img, clearBg: f.to.clearBg }) : tok, px);
    ctx.save();
    if (tok.hidden) ctx.globalAlpha = 0.6;
    if (t < FALL) {
      // golpe final: clarão, tremor, a cor vai embora; no fim ele se encolhe para saltar
      const crouch = smooth(clamp((t - 470) / (FALL - 470)));
      const j = (1 - crouch) * (t < 420 ? 1 : 0.4) * R * 0.05;
      ctx.translate(P.x + Math.sin(t / 13) * j, P.y + Math.cos(t / 9) * j * 0.7);
      ctx.rotate(Math.sin(t / 60) * 0.05 * (1 - crouch));
      const z = 1 - 0.05 * clamp(t / 260) - 0.13 * crouch;
      ctx.scale(z, z);
      piece(ctx, A, B, R, 0, 0, 0, smooth(clamp((t - 60) / 300)), false);
      const hit = Math.exp(-t / 70) * 0.9 + crouch * 0.28;
      ctx.globalAlpha *= hit;
      const D = (R / 0.94) * 2;
      ctx.drawImage(A.white, -D / 2, -D / 2, D, D);
    } else if (t < LAND) {
      const at = (v, a) => {
        const h = hop(v);
        ctx.save();
        ctx.globalAlpha *= a;
        ctx.translate(P.x, P.y - h * R * 1.35);
        const stretch = v < 0.12 ? 1 + (0.12 - v) * 1.2 : 1;
        const z = (0.82 + 0.18 * clamp(v * 6)) * (1 + 0.95 * h);
        ctx.scale(z / stretch, z * stretch);
        piece(ctx, A, B, R, tumble(v), TAU * smooth(v), 0.32 * Math.sin(v * Math.PI * 2) - 0.12, 1, true);
        ctx.restore();
      };
      // rastro do movimento
      if (!f.light) for (const [back, a] of [[0.055, 0.1], [0.035, 0.16], [0.018, 0.24]]) if (u > back) at(u - back, a);
      at(u, 1);
    } else {
      // bateu: achata, volta e balança como uma ficha que termina de girar na mesa
      const s = t - LAND;
      const z = 1 + 0.17 * Math.exp(-s / 85) * Math.cos(s / 38);
      ctx.translate(P.x, P.y);
      ctx.scale(z, z);
      piece(ctx, A, B, R, Math.PI + 0.62 * Math.exp(-s / 165) * Math.sin(s / 34 + 0.4), 0, s / 95, 0, true);
      const D = (R / 0.94) * 2;
      ctx.globalAlpha *= Math.exp(-s / 70) * 0.6;
      ctx.drawImage(B.white, -D / 2, -D / 2, D, D);
    }
    ctx.restore();
  }
  // a luz da batida alcança tudo em volta, inclusive ele
  if (t > LAND) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, f.th.flash, P.x, P.y, R * 4, 0.42 * Math.exp(-(t - LAND) / 110));
    ctx.restore();
  }
}

function effects(map, ctx, gs, f, P) {
  const { t, R } = P;
  const light = map.fxLight;
  const z = Math.max(1, P.s);
  const T = f.th;
  const HOT = T.hot;
  const s = (t - LAND) / 1000;
  // temas sombrios: a mesa em volta escurece na batida
  if (T.dark && s > 0 && s < 1.6) {
    ctx.save();
    glow(ctx, '4,1,10', P.x, P.y, R * 5.5, T.dark * smooth(clamp(s / 0.12)) * (1 - smooth(clamp((s - 0.5) / 1.1))));
    ctx.restore();
  }
  if (s > 0 && (t < SOLID || f.calm)) mist(ctx, gs, f, P, s, light);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // brasas sugadas para o token antes do salto
  if (t > 200 && t < FALL + 60 && !f.calm) {
    ctx.lineCap = 'round';
    for (const p of f.p.slice(0, light ? 14 : 34)) {
      const q = clamp((t - 200 - p[2] * 260) / (170 + p[3] * 150));
      if (q <= 0 || q >= 1) continue;
      const a = p[0] * TAU + q * 1.1;
      const d = R * (0.7 + (1 - q * q) * (1.1 + p[1]));
      const d2 = d + R * 0.28 * (0.3 + q);
      ctx.globalAlpha = Math.sin(q * Math.PI);
      ctx.strokeStyle = `rgb(${HOT[p[4] > 0.6 ? 0 : 1]})`;
      ctx.lineWidth = gs * (0.012 + p[4] * 0.022) * Math.sqrt(z);
      ctx.beginPath();
      ctx.moveTo(P.x + Math.cos(a) * d, P.y + Math.sin(a) * d);
      ctx.lineTo(P.x + Math.cos(a - 0.12) * d2, P.y + Math.sin(a - 0.12) * d2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const up = (t - FALL) / 1000;
  if (up > 0 && up < 0.9 && !f.calm) {
    glow(ctx, T.heat, P.x, P.y, R * 2.4, 0.6 * Math.exp(-up * 9));
    sparks(ctx, gs * z, P.x, P.y, f.p.slice(60, light ? 70 : 90), up, [0, 3.4, 0.8, 1.6, 0.05, HOT], 0.2);
  }
  if (s > 0) {
    // clarão, onda de choque e faíscas da batida
    glow(ctx, T.flash, P.x, P.y, R * 3.6, 0.6 * Math.exp(-s * 10));
    glow(ctx, T.heat, P.x, P.y, R * 3, 0.5 * Math.exp(-s * 4));
    for (const [at, w, a] of [[0, 0.34, 0.9], [0.09, 0.16, 0.5]]) {
      const q = clamp((s - at) / 0.62);
      if (q <= 0 || q >= 1) continue;
      const r = R * (0.9 + 2.5 * (T.big || 1) * (1 - Math.pow(1 - q, 3)));
      const wd = R * w * (1 - q) + 1;
      const g = ctx.createRadialGradient(P.x, P.y, Math.max(0, r - wd * 1.6), P.x, P.y, r + wd * 0.5);
      g.addColorStop(0, `rgba(${T.heat},0)`);
      g.addColorStop(0.72, `rgba(${T.wave[1]},${a * (1 - q) * 0.7})`);
      g.addColorStop(0.88, `rgba(${T.wave[0]},${a * (1 - q)})`);
      g.addColorStop(1, `rgba(${T.wave[1]},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(P.x, P.y, r + wd, 0, TAU);
      ctx.fill();
    }
    if (s < 1.4) sparks(ctx, gs * z, P.x, P.y, f.p.slice(0, light ? 18 : 56), s, [0, 5.2, 1.1, 0.7, 0.05, HOT], 0.45);
  }
  ctx.restore();
  if (T.debris && s > 0 && !f.calm) debris(ctx, f, P, s);
  // poeira que a batida levanta em volta
  if (T.dust && s > 0 && s < 1.7 && fxReady('dust', light)) {
    const e = (P.s / 2 + 0.55) * (T.big || 1);
    drawFx(ctx, gs, 'dust', 1, P.x, P.y, { hx: e, hy: e, round: true, ext: e * 1.7 + 0.8, t: s + 0.05, d: 1.7, seed: f.seed + 4, color: T.dust, alpha: 0.62 * (1 - clamp((s - 0.9) / 0.8)) }, light);
  }
}
