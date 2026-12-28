// Armadilhas no mapa: desenho das áreas (Mestre e as já descobertas) e as animações de disparo para a mesa toda.
// O gatilho e a rolagem ficam no servidor (server/traps.js). Medidas da armadilha em quadrados.
import { iconImage } from './conditions.js';
import { activeWalls } from './vision.js';
import { drawFx, fxReady } from './trap-gl.js';
export { warmAll, fxTick } from './trap-gl.js';

export const TRAP_FX = {
  fire: { name: 'Fogo', icon: 'flame', color: '#ff8a3d' },
  cold: { name: 'Frio', icon: 'snowflake', color: '#7fd3f5' },
  lightning: { name: 'Elétrico', icon: 'zap', color: '#5f9bff' },
  acid: { name: 'Ácido', icon: 'droplets', color: '#b5e04a' },
  poison: { name: 'Veneno', icon: 'flask-conical', color: '#5fcf6a' },
  thunder: { name: 'Trovejante', icon: 'volume-2', color: '#a98bff' },
  necrotic: { name: 'Necrótico', icon: 'skull', color: '#8fb59a' },
  radiant: { name: 'Radiante', icon: 'sun', color: '#ffd966' },
  force: { name: 'Força', icon: 'sparkles', color: '#ff5a7a' },
  psychic: { name: 'Psíquico', icon: 'brain', color: '#ee7ad9' },
  bolts: { name: 'Virotes', icon: 'target', color: '#c3c9cf', shot: true },
  arrows: { name: 'Flechas', icon: 'bow-arrow', color: '#d9b98a', shot: true },
  darts: { name: 'Dardos', icon: 'arrow-up-right', color: '#8fd08a', shot: true },
  spikes: { name: 'Espinhos', icon: 'triangle-alert', color: '#b8c0c8' },
  blade: { name: 'Lâmina', icon: 'axe', color: '#d5dbe0' },
  rocks: { name: 'Pedras', icon: 'mountain', color: '#b39b7d' },
  pit: { name: 'Fosso', icon: 'arrow-down-to-line', color: '#8a7a66' }
};
export const trapInfo = (fx) => TRAP_FX[fx] || TRAP_FX.fire;
// círculo de runas e carga antes do disparo: só nos glifos de vigilância, nunca nas mecânicas (igual no servidor)
const MECH = ['bolts', 'arrows', 'darts', 'spikes', 'blade', 'rocks', 'pit'];
export const canGlyph = (fx) => !MECH.includes(fx);
export const hasGlyph = (t) => !!t.glyph && canGlyph(t.fx);

const TAU = Math.PI * 2;
const clamp = (v) => Math.max(0, Math.min(1, v));
const outCubic = (k) => 1 - Math.pow(1 - clamp(k), 3);
const inCubic = (k) => Math.pow(clamp(k), 3);
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// mancha de luz macia, uma por cor (desenhar imagem pronta é bem mais leve que criar degradês a cada quadro)
const glowCache = new Map();
function glow(rgb) {
  let c = glowCache.get(rgb);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.4, `rgba(${rgb},0.5)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  glowCache.set(rgb, c);
  return c;
}
const blob = (ctx, rgb, x, y, r, a) => {
  if (a <= 0.003 || r <= 0) return;
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(glow(rgb), x - r, y - r, r * 2, r * 2);
};

// ---------- círculo de runas (glifo de vigilância) ----------
function drawGlyph(ctx, cx, cy, R, color, alpha, rot = 0, grow = 1) {
  if (alpha <= 0 || R <= 0) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1, R * 0.035);
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.96, -Math.PI / 2, -Math.PI / 2 + TAU * grow);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.72, -Math.PI / 2, -Math.PI / 2 - TAU * grow, true);
  ctx.stroke();
  ctx.rotate(rot);
  // estrela de sete pontas
  ctx.lineWidth = Math.max(0.8, R * 0.022);
  ctx.beginPath();
  for (let i = 0; i <= 7 * grow; i++) {
    const a = (i * 3 * TAU) / 7 - Math.PI / 2;
    ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7);
  }
  ctx.stroke();
  // runas entre os dois círculos: traços simples, sempre os mesmos
  ctx.rotate(-rot * 2);
  const n = 12;
  const s = R * 0.075;
  for (let i = 0; i < n * grow; i++) {
    ctx.save();
    ctx.rotate((i * TAU) / n);
    ctx.translate(0, -R * 0.84);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(0, s);
    const m = i % 4;
    if (m === 0) (ctx.moveTo(0, -s), ctx.lineTo(s, 0), ctx.lineTo(0, s * 0.3));
    else if (m === 1) (ctx.moveTo(-s, -s * 0.5), ctx.lineTo(s, s * 0.5));
    else if (m === 2) (ctx.moveTo(-s, s), ctx.lineTo(0, 0), ctx.lineTo(s, s));
    else (ctx.moveTo(-s, -s), ctx.lineTo(0, 0), ctx.lineTo(s, -s));
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// ---------- áreas no mapa ----------
// Mestre: contorno, nome e um selo (clique abre, arrastar move). Jogador: só a marca das que já dispararam/foram reveladas.
export const badgeOf = (t, gs, z) => {
  const r = 11 / z;
  return { x: t.x * gs + Math.min(r, (t.w * gs) / 2), y: t.y * gs + Math.min(r, (t.h * gs) / 2), r };
};
// O que se repete em todo quadro (círculo de runas, fosso, selo e nome) é desenhado uma vez só e guardado como imagem:
// redesenhar tudo, traço por traço, deixava lento o mapa com muitas armadilhas.
const stamps = new Map();
const STAMP_MAX = 400;
function stamp(key, w, h, draw) {
  let c = stamps.get(key);
  if (c) return c;
  if (stamps.size >= STAMP_MAX) stamps.delete(stamps.keys().next().value); // a mais antiga sai
  c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  draw(c.getContext('2d'), c);
  stamps.set(key, c);
  return c;
}
// marca maior que isto é desenhada direto: cabem poucas na tela e a imagem pesaria na memória
const BIG = 256;
const stepFor = (px) => (px > BIG ? 0 : Math.max(8, Math.ceil(px)));
// `k`: pixels da tela por unidade do mapa
function glyphMark(ctx, k, cx, cy, R, color, alpha) {
  const S = R * 2.04;
  const px = stepFor(S * k);
  if (!px) return drawGlyph(ctx, cx, cy, R, color, alpha);
  const im = stamp(`g|${color}|${R}|${px}`, px, px, (x) => {
    x.scale(px / S, px / S);
    drawGlyph(x, S / 2, S / 2, R, color, 1);
  });
  const old = ctx.globalAlpha;
  ctx.globalAlpha = old * alpha;
  ctx.drawImage(im, cx - S / 2, cy - S / 2, S, S);
  ctx.globalAlpha = old;
}
function pitMark(ctx, k, x, y, w, h) {
  const px = stepFor(Math.max(w, h) * k);
  if (!px) return drawPit(ctx, x, y, w, h, 1);
  const q = px / Math.max(w, h);
  const im = stamp(`p|${w}|${h}|${px}`, w * q, h * q, (c) => {
    c.scale(q, q);
    drawPit(c, 0, 0, w, h, 1);
  });
  ctx.drawImage(im, x, y, w, h);
}
// selo e nome têm tamanho fixo na tela: saem no pixel exato, sem borrar
function blit(ctx, im, x, y) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(im, Math.round(x), Math.round(y));
  ctx.restore();
}
function badgeMark(name, ic, col, ring, d) {
  const S = 26 * d;
  return stamp(`b|${name}|${col}|${ring}|${d}`, S, S, (x) => {
    x.scale(d, d);
    x.beginPath();
    x.arc(13, 13, 11, 0, TAU);
    x.fillStyle = '#12171b';
    x.fill();
    x.lineWidth = 2;
    x.strokeStyle = ring;
    x.stroke();
    x.drawImage(ic, 13 - 6.6, 13 - 6.6, 13.2, 13.2);
  });
}
const FONT = "700 11px 'Roboto Condensed', Segoe UI, sans-serif";
let fontsOn = false;
let artVer = 0; // muda quando um ícone ou a letra termina de carregar
function labelMark(map, label, armed, d) {
  if (!fontsOn && document.fonts) {
    // a letra do app chegou depois do primeiro desenho: refaz os nomes com ela
    fontsOn = true;
    document.fonts.addEventListener('loadingdone', () => {
      for (const k of [...stamps.keys()]) if (k[0] === 'n') stamps.delete(k);
      artVer++;
      map.dirty = true;
    });
  }
  const key = `n|${armed ? 1 : 0}|${d}|${label}`;
  if (stamps.has(key)) return stamps.get(key);
  const m = document.createElement('canvas').getContext('2d');
  m.font = FONT;
  const tw = m.measureText(label).width;
  return stamp(key, (tw + 8) * d, 14.85 * d, (x, c) => {
    x.scale(d, d);
    x.fillStyle = 'rgba(12,14,16,0.82)';
    x.fillRect(0, 0, c.width / d, c.height / d);
    x.font = FONT;
    x.textAlign = 'center';
    x.textBaseline = 'top';
    x.fillStyle = armed ? '#fff' : '#aab2b8';
    x.fillText(label, tw / 2 + 4, 1);
  });
}
// Mapa cheio: a camada inteira das armadilhas fica pronta numa imagem um pouco maior que a tela. Arrastar o mapa,
// mover um token ou uma luz tremulando só a colam de novo; ela é refeita se o zoom ou alguma armadilha mudar.
// Com o zoom em movimento, a mesma imagem é esticada por um instante (no máximo ZOOM_MS) antes de sair nítida outra vez.
const LAYER_MIN = 12;
const PAD = 240;
const ZOOM_MS = 120;
export function drawTraps(map, ctx, gs) {
  const list = map.table.traps || [];
  if (list.length < LAYER_MIN) {
    map.trapLayer = null;
    return list.length ? paintTraps(map, ctx, gs) : undefined;
  }
  const m = ctx.getTransform();
  const [w, h] = [ctx.canvas.width + PAD * 2, ctx.canvas.height + PAD * 2];
  const gmView = map.opts.isGM && !map.gmPreview;
  let key = [w, h, gs, gmView, map.hoverTrap, artVer].join();
  for (const t of list) key += `;${t.id},${t.x},${t.y},${t.w},${t.h},${t.fx},${t.glyph},${t.armed},${t.revealed},${t.area},${t.radius},${t.dir},${t.name},${map.layerHidden(t.layer)}`;
  let L = map.trapLayer;
  if (L && L.key === key && L.a !== m.a) {
    const q = m.a / L.a;
    const x0 = m.e - (L.e + PAD) * q;
    const y0 = m.f - (L.f + PAD) * q;
    if (performance.now() - L.at < ZOOM_MS && q > 0.7 && q < 1.4 && x0 <= 0 && y0 <= 0 && x0 + w * q >= ctx.canvas.width && y0 + h * q >= ctx.canvas.height) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(L.cv, x0, y0, w * q, h * q);
      ctx.restore();
      map.trapLate = map.trapLate || setTimeout(() => ((map.trapLate = 0), (map.dirty = true)), ZOOM_MS); // o quadro nítido
      return;
    }
  }
  let dx = L ? Math.round(m.e - L.e) : 0;
  let dy = L ? Math.round(m.f - L.f) : 0;
  if (!L || L.key !== key || L.a !== m.a || Math.abs(dx) > PAD || Math.abs(dy) > PAD) {
    if (!L) L = map.trapLayer = { cv: document.createElement('canvas') };
    if (L.cv.width !== w || L.cv.height !== h) Object.assign(L.cv, { width: w, height: h });
    const x = L.cv.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, w, h);
    x.setTransform(m.a, 0, 0, m.d, m.e + PAD, m.f + PAD);
    paintTraps(map, x, gs);
    Object.assign(L, { key, a: m.a, e: m.e, f: m.f, at: performance.now() });
    dx = dy = 0;
  }
  blit(ctx, L.cv, dx - PAD, dy - PAD);
}
function paintTraps(map, ctx, gs) {
  const list = map.table.traps;
  const z = map.view.zoom;
  const gmView = map.opts.isGM && !map.gmPreview;
  const m = ctx.getTransform();
  const k = m.a; // pixels da tela por unidade do mapa
  const d = Math.round((k / z) * 1000) / 1000; // pixels da tela por pixel do CSS
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  // aparece na tela? (retângulo do mapa, com uma folga em pixels)
  const onScreen = (x0, y0, x1, y1, pad = 4) => x1 * k + m.e > -pad && y1 * k + m.f > -pad && x0 * k + m.e < W + pad && y0 * k + m.f < H + pad;
  for (const t of list) {
    if (map.layerHidden(t.layer) || (!gmView && !t.revealed)) continue;
    const inf = trapInfo(t.fx);
    const [x, y, w, h] = [t.x * gs, t.y * gs, t.w * gs, t.h * gs];
    const cx = x + w / 2;
    const cy = y + h / 2;
    if (!gmView) {
      if (!onScreen(x, y, x + w, y + h)) continue;
      // marca discreta no chão
      ctx.save();
      ctx.globalAlpha = t.armed ? 0.7 : 0.4;
      if (hasGlyph(t)) glyphMark(ctx, k, cx, cy, Math.min(w, h) / 2, inf.color, 1);
      else if (t.fx === 'pit') pitMark(ctx, k, x, y, w, h);
      else {
        ctx.strokeStyle = inf.color;
        ctx.lineWidth = Math.max(1.5 / z, gs * 0.03);
        ctx.setLineDash([gs * 0.12, gs * 0.1]);
        ctx.strokeRect(x + gs * 0.06, y + gs * 0.06, w - gs * 0.12, h - gs * 0.12);
      }
      ctx.restore();
      continue;
    }
    const col = t.armed ? inf.color : '#8b949b';
    // até onde vão o raio e a seta dos projéteis
    const far = Math.max(t.area === 'radius' ? (t.radius / 1.5) * gs : 0, inf.shot ? Math.max(w, h) / 2 + gs * 0.75 : 0);
    if (onScreen(Math.min(x, cx - far), Math.min(y, cy - far), Math.max(x + w, cx + far), Math.max(y + h, cy + far))) {
      ctx.save();
      ctx.globalAlpha = t.armed ? 1 : 0.6;
      ctx.fillStyle = col + '2b';
      ctx.fillRect(x, y, w, h);
      if (hasGlyph(t)) glyphMark(ctx, k, cx, cy, Math.min(w, h) / 2, col, 0.6);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 / z;
      ctx.setLineDash(t.armed ? [7 / z, 4 / z] : [2 / z, 5 / z]);
      ctx.strokeRect(x, y, w, h);
      if (t.area === 'radius') {
        ctx.globalAlpha *= 0.65;
        ctx.lineWidth = 1.5 / z;
        ctx.beginPath();
        ctx.arc(cx, cy, (t.radius / 1.5) * gs, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = t.armed ? 1 : 0.6;
      }
      ctx.setLineDash([]);
      if (inf.shot) {
        // de onde vêm os projéteis
        const a = (t.dir * Math.PI) / 180;
        const dd = Math.max(w, h) / 2 + gs * 0.75;
        const [ax, ay] = [cx + Math.cos(a) * dd, cy + Math.sin(a) * dd];
        const [bx, by] = [cx + Math.cos(a) * gs * 0.15, cy + Math.sin(a) * gs * 0.15];
        const hd = gs * 0.16;
        ctx.lineWidth = 2.5 / z;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx + Math.cos(a + 0.6) * hd, by + Math.sin(a + 0.6) * hd);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(a - 0.6) * hd, by + Math.sin(a - 0.6) * hd);
        ctx.stroke();
      }
      ctx.restore();
    }
    // selo
    const b = badgeOf(t, gs, z);
    if (onScreen(b.x, b.y, b.x, b.y, 14 * d)) {
      const ring = map.hoverTrap === t.id ? '#fff' : col;
      const name = t.armed ? inf.icon : 'lock-open';
      const ic = iconImage(name, () => (artVer++, (map.dirty = true)));
      if (ic) blit(ctx, badgeMark(name, ic, col, ring, d), b.x * k + m.e - 13 * d, b.y * k + m.f - 13 * d);
      else {
        // o ícone ainda está carregando
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, TAU);
        ctx.fillStyle = '#12171b';
        ctx.fill();
        ctx.lineWidth = 2 / z;
        ctx.strokeStyle = ring;
        ctx.stroke();
        ctx.restore();
      }
    }
    if (z > 0.35) {
      const ly = (y + h) * k + m.f + 3 * d;
      const lx = cx * k + m.e;
      if (ly > -16 * d && ly < H && lx > -400 * d && lx < W + 400 * d) {
        const im = labelMark(map, t.name + (t.armed ? '' : ' (desarmada)'), t.armed, d);
        blit(ctx, im, lx - im.width / 2, ly);
      }
    }
  }
}
export function trapAt(map, w, badgeOnly = true) {
  const list = map.table.traps || [];
  if (!map.opts.isGM || map.gmPreview) return null;
  const gs = map.table.gridSize || 70;
  for (let i = list.length - 1; i >= 0; i--) {
    const t = list[i];
    if (map.layerHidden(t.layer)) continue;
    const b = badgeOf(t, gs, map.view.zoom);
    if (Math.hypot(w.x - b.x, w.y - b.y) <= b.r * 1.15) return t;
    if (!badgeOnly && w.x >= t.x * gs && w.x <= (t.x + t.w) * gs && w.y >= t.y * gs && w.y <= (t.y + t.h) * gs) return t;
  }
  return null;
}

// ---------- animação do disparo ----------
// As energias (fogo, gelo, raio...) saem de trap-gl.js; aqui ficam as faíscas e as peças sólidas.
const GLYPH_MS = 850;
const DUR = { fire: 3200, cold: 3400, lightning: 2100, acid: 3800, poison: 4600, thunder: 2300, necrotic: 3200, radiant: 2800, force: 2300, psychic: 2700, bolts: 2600, arrows: 2800, darts: 2600, spikes: 2600, blade: 2400, rocks: 3400, pit: 3200 };
const RGB = { fire: '255,120,40', cold: '150,220,255', lightning: '110,160,255', acid: '170,225,60', poison: '80,190,90', thunder: '170,140,255', necrotic: '70,170,100', radiant: '255,220,110', force: '255,90,130', psychic: '238,122,217' };
// faíscas por tipo: [quantas, velocidade, vida (s), subida, comprimento do rastro, cores do começo ao fim]
const SPARK = {
  fire: [90, 5.5, 1.5, 0.9, 0.05, ['255,240,190', '255,165,60', '230,70,20']],
  cold: [46, 5, 0.9, -0.3, 0.045, ['255,255,255', '190,235,255', '110,190,240']],
  lightning: [60, 7.5, 0.6, -0.8, 0.045, ['255,255,255', '170,205,255', '80,120,255']],
  thunder: [40, 7, 0.7, 0, 0.06, ['255,250,255', '200,180,255', '120,90,220']],
  necrotic: [36, -2.2, 1.6, 0.8, 0.1, ['190,255,210', '90,210,130', '30,90,55']],
  radiant: [80, 2.6, 1.9, 1.6, 0.03, ['255,255,235', '255,230,150', '255,180,60']],
  force: [60, 6, 0.9, 0, 0.06, ['255,255,255', '255,140,170', '220,40,90']],
  psychic: [44, 3, 1.4, 0.5, 0.08, ['255,235,255', '245,130,225', '110,90,230']]
};
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function makeTrapFx(d, table, light) {
  const seed = (Math.random() * 1e9) | 0;
  const f = Object.assign({ seed, intro: hasGlyph(d) ? GLYPH_MS : 0, dur: DUR[d.fx] || 2400, hits: [] }, d, { glyph: hasGlyph(d) });
  const rnd = rng(seed);
  f.p = Array.from({ length: 90 }, () => [rnd(), rnd(), rnd(), rnd(), rnd()]);
  const c = { x: d.x + d.w / 2, y: d.y + d.h / 2 };
  f.gl = fxReady(RGB[d.fx] ? d.fx : 'dust', light);
  f.sseed = (seed % 900) / 7;
  if (d.fx === 'lightning') {
    const R = d.r ? d.r / 1.5 : Math.max(d.w, d.h) / 2 + 0.6;
    f.aims = f.hits.slice(0, 6).map((q) => [q.x - c.x, q.y - c.y]);
    const n = light ? 4 : 7;
    for (let i = f.aims.length; i < n; i++) {
      const a = (i / n) * TAU + rnd();
      const q = R * (0.65 + rnd() * 0.4);
      f.aims.push([Math.cos(a) * q, Math.sin(a) * q]);
    }
  }
  if (trapInfo(d.fx).shot) {
    // projéteis: saem da parede mais próxima na direção escolhida (ou de 6 quadrados) e vão até cada atingido
    const a = (d.dir * Math.PI) / 180;
    const aims = f.hits.length ? f.hits : [c];
    const per = aims.length > 3 ? 2 : aims.length > 1 ? 4 : 7;
    f.shots = [];
    aims.forEach((t, ti) => {
      let far = 6;
      for (const w of activeWalls(table)) {
        const k = rayHit(t.x, t.y, Math.cos(a), Math.sin(a), w);
        if (k !== null && k > 0.4 && k < far) far = k;
      }
      for (let i = 0; i < per; i++) {
        const side = (((i * 0.382 + rnd() * 0.2) % 1) - 0.5) * 0.85;
        f.shots.push({ x: t.x - Math.sin(a) * side, y: t.y + Math.cos(a) * side, a: a + (rnd() - 0.5) * 0.05, far, at: ti * 60 + i * 85 + rnd() * 40, stop: (rnd() - 0.5) * 0.4, seed: rnd() * 50 });
      }
    });
  }
  f.t0 = performance.now(); // só agora: preparar o efeito não rouba o começo da animação
  return f;
}
function rayHit(x, y, dx, dy, w) {
  const ex = w.x2 - w.x1;
  const ey = w.y2 - w.y1;
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((w.x1 - x) * ey - (w.y1 - y) * ex) / den;
  const u = ((w.x1 - x) * dy - (w.y1 - y) * dx) / den;
  return t >= 0 && u >= 0 && u <= 1 ? t : null;
}
export const trapFxDone = (f, now) => now - f.t0 > f.intro + f.dur;

// tremor da câmera em pixels da tela: um golpe que some rápido (desligado para quem pede menos movimento)
const SHAKE = { fire: [0, 9], cold: [0, 4], lightning: [0, 8], thunder: [0, 13], force: [0, 7], radiant: [0, 4], psychic: [0, 4], rocks: [420, 11], pit: [60, 5], spikes: [40, 6], blade: [330, 4], bolts: [190, 3], arrows: [190, 3] };
export function trapShake(list, now) {
  let x = 0;
  let y = 0;
  if (!list.length || reduced()) return null;
  for (const f of list) {
    const s = SHAKE[f.fx];
    if (!s) continue;
    const t = now - f.t0 - f.intro - s[0];
    if (t < 0 || t > 900) continue;
    const a = s[1] * Math.exp(-t / 210);
    x += Math.sin(t / 17 + f.p[0][0] * 9) * a;
    y += Math.cos(t / 13 + f.p[1][0] * 9) * a;
  }
  return Math.abs(x) + Math.abs(y) > 0.2 ? { x, y } : null;
}

// ---------- peças ----------
// faíscas que voam do centro, freiam e deixam rastro
export function sparks(ctx, gs, cx, cy, list, t, conf, R0 = 0, dirA = null, spread = 0) {
  const [, speed, life, rise, tail, cols] = conf;
  const at = (p, s) => {
    const a = dirA === null ? p[0] * TAU : dirA + (p[0] - 0.5) * spread;
    const v = speed * (0.25 + p[1] * 0.75);
    const start = v < 0 ? R0 : R0 * 0.35 * p[4];
    const d = start + (v * (1 - Math.exp(-2.6 * s))) / 2.6;
    return [cx + Math.cos(a) * Math.max(0, d) * gs, cy + (Math.sin(a) * Math.max(0, d) - rise * s * s * (0.4 + p[3])) * gs];
  };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const p of list) {
    const s = t - p[2] * 0.22;
    const L = life * (0.45 + p[4] * 0.55);
    if (s <= 0 || s >= L) continue;
    const q = s / L;
    const [x1, y1] = at(p, s);
    const [x0, y0] = at(p, Math.max(0, s - tail * (1 + q)));
    const c = cols[q < 0.25 ? 0 : q < 0.6 ? 1 : 2];
    const wd = gs * (0.018 + p[3] * 0.03) * (1 - q * 0.6);
    ctx.globalAlpha = 1 - q * q;
    ctx.strokeStyle = `rgb(${c})`;
    ctx.lineWidth = wd;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1 + 0.01);
    ctx.stroke();
    blob(ctx, cols[1], x1, y1, wd * 4.5, (1 - q) * 0.5);
  }
  ctx.restore();
}
// pedras prontas (6 formas), com faces iluminadas de cima e da esquerda
let rockImgs = null;
function rocks() {
  if (rockImgs) return rockImgs;
  rockImgs = Array.from({ length: 6 }, (_, k) => {
    const r = rng(77 + k * 31);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    x.translate(64, 64);
    const n = 9;
    const pts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + (r() - 0.5) * 0.35;
      const d = 42 + r() * 18;
      return [Math.cos(a) * d, Math.sin(a) * d * 0.92];
    });
    const top = pts.map(([a, b]) => [a * (0.42 + r() * 0.16) - 6, b * (0.42 + r() * 0.16) - 9]);
    const tone = (v) => `rgb(${(v * 1.04) | 0},${(v * 0.95) | 0},${(v * 0.85) | 0})`;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = Math.atan2(pts[i][1] + pts[j][1], pts[i][0] + pts[j][0]);
      const lit = Math.cos(a - Math.atan2(-0.8, -0.6));
      x.fillStyle = x.strokeStyle = tone(92 + lit * 58 + r() * 10);
      x.beginPath();
      x.moveTo(...pts[i]);
      x.lineTo(...pts[j]);
      x.lineTo(...top[j]);
      x.lineTo(...top[i]);
      x.closePath();
      x.fill();
      x.stroke();
    }
    x.fillStyle = tone(166);
    x.beginPath();
    top.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p));
    x.closePath();
    x.fill();
    x.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 260; i++) {
      x.fillStyle = r() > 0.5 ? 'rgba(255,245,225,.13)' : 'rgba(20,14,8,.2)';
      const s = 1 + r() * 4;
      x.fillRect(r() * 128 - 64, r() * 128 - 64, s, s);
    }
    x.strokeStyle = 'rgba(25,18,12,.55)';
    x.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      x.beginPath();
      let px = (r() - 0.5) * 70;
      let py = (r() - 0.5) * 70;
      x.moveTo(px, py);
      for (let j = 0; j < 4; j++) x.lineTo((px += (r() - 0.5) * 30), (py += (r() - 0.3) * 20));
      x.stroke();
    }
    return c;
  });
  return rockImgs;
}
// rolos de gás prontos (5 formas): muitas bolhas iluminadas de cima, com a borda se desfazendo
let puffImgs = null;
function puffs() {
  if (puffImgs) return puffImgs;
  puffImgs = Array.from({ length: 5 }, (_, k) => {
    const r = rng(400 + k * 57);
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const x = c.getContext('2d');
    const list = Array.from({ length: 70 }, () => {
      const a = r() * TAU;
      const d = Math.sqrt(r()) * 50;
      return [80 + Math.cos(a) * d, 80 + Math.sin(a) * d, 16 + r() * 22 * (1 - d / 90)];
    }).sort((a, b) => b[1] - a[1]);
    for (const [px, py, s] of list) {
      const lit = clamp(0.92 - (py - 34) / 150 + (80 - px) / 300);
      const col = (v) => `${(38 + v * 132) | 0},${(62 + v * 142) | 0},${(24 + v * 66) | 0}`;
      const g = x.createRadialGradient(px - s * 0.35, py - s * 0.45, 0, px, py, s);
      g.addColorStop(0, `rgba(${col(lit)},.34)`);
      g.addColorStop(0.55, `rgba(${col(lit * 0.72)},.2)`);
      g.addColorStop(1, `rgba(${col(lit * 0.35)},0)`);
      x.fillStyle = g;
      x.beginPath();
      x.arc(px, py, s, 0, TAU);
      x.fill();
    }
    // a borda some aos poucos
    const m = x.createRadialGradient(80, 80, 18, 80, 80, 78);
    m.addColorStop(0, '#000');
    m.addColorStop(0.5, 'rgba(0,0,0,.72)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalCompositeOperation = 'destination-in';
    x.fillStyle = m;
    x.fillRect(0, 0, 160, 160);
    return c;
  });
  return puffImgs;
}
function drawGas(ctx, gs, f, G, s, k, light) {
  const imgs = puffs();
  const n = light ? 26 : Math.min(80, Math.round(24 + G.R * 14));
  const out = f.p.slice(0, n).map((p, i) => {
    const g = 1 - Math.exp(-(Math.max(0, s - p[2] * 0.5) * (1.3 + p[3])));
    const a = p[0] * TAU + s * 0.12 * (p[3] > 0.5 ? 1 : -1);
    const d = Math.sqrt(p[1]) * G.R * 0.98 * g;
    const [ex, ey] = G.round ? [Math.cos(a) * d, Math.sin(a) * d] : [(p[0] * 2 - 1) * G.hx * g * 0.9, (p[1] * 2 - 1) * G.hy * g * 0.9];
    return [i, p, g, G.cx + ex * gs, G.cy + (ey - s * 0.1) * gs];
  }).sort((a, b) => a[4] - b[4]);
  ctx.save();
  for (const [i, p, g, px, py] of out) {
    if (g <= 0) continue;
    const z = gs * (0.8 + p[4] * 0.8) * (0.35 + g * 0.65 + s * 0.09);
    ctx.globalAlpha = Math.min(1, g * 1.6) * (1 - clamp((k - 0.42 - p[2] * 0.24) / 0.32)) * 0.4;
    if (ctx.globalAlpha <= 0.01) continue;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.sin(s * 0.5 + p[0] * 9) * 0.45); // balança, sem virar a luz de cabeça para baixo
    ctx.scale(p[1] > 0.5 ? 1 : -1, 1);
    ctx.drawImage(imgs[i % 5], -z, -z, z * 2, z * 2);
    ctx.restore();
  }
  ctx.restore();
}
export function shadow(ctx, x, y, rx, ry, a) {
  if (a <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  blob(ctx, '0,0,0', 0, 0, rx * 1.35, a);
  ctx.restore();
}
// buraco com paredes de pedra em perspectiva e as duas folhas de madeira do alçapão abrindo
function drawPit(ctx, x, y, w, h, k) {
  if (k <= 0) return;
  const m = Math.min(w, h) * 0.05;
  const [X, Y, W, H] = [x + m, y + m, w - m * 2, h - m * 2];
  ctx.save();
  ctx.beginPath();
  ctx.rect(X, Y, W, H);
  ctx.clip();
  ctx.fillStyle = '#050403';
  ctx.fillRect(X, Y, W, H);
  const u = Math.min(W, H);
  const dp = u * 0.27;
  const wall = (pts, c0, c1, gx0, gy0, gx1, gy1) => {
    const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    g.addColorStop(0, c0);
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.beginPath();
    pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1]));
    ctx.closePath();
    ctx.fill();
  };
  const [x2, y2] = [X + W, Y + H];
  wall([[X, Y], [x2, Y], [x2 - dp, Y + dp], [X + dp, Y + dp]], '#6a5a48', '#0c0907', 0, Y, 0, Y + dp);
  wall([[X, Y], [X + dp, Y + dp], [X + dp, y2 - dp * 0.6], [X, y2]], '#40362b', '#090705', X, 0, X + dp, 0);
  wall([[x2, Y], [x2 - dp, Y + dp], [x2 - dp, y2 - dp * 0.6], [x2, y2]], '#54473a', '#0a0806', x2, 0, x2 - dp, 0);
  wall([[X, y2], [X + dp, y2 - dp * 0.6], [x2 - dp, y2 - dp * 0.6], [x2, y2]], '#2a231c', '#070504', 0, y2, 0, y2 - dp * 0.6);
  // juntas das pedras
  ctx.strokeStyle = 'rgba(0,0,0,.5)';
  ctx.lineWidth = u * 0.012;
  ctx.beginPath();
  for (const q of [0.33, 0.66]) {
    ctx.moveTo(X + dp * q, Y + dp * q);
    ctx.lineTo(x2 - dp * q, Y + dp * q);
    ctx.moveTo(X + dp * q, Y + dp * q);
    ctx.lineTo(X + dp * q, y2 - dp * 0.6 * q);
    ctx.moveTo(x2 - dp * q, Y + dp * q);
    ctx.lineTo(x2 - dp * q, y2 - dp * 0.6 * q);
  }
  const nb = Math.max(4, Math.round((W / u) * 5));
  for (let i = 1; i < nb; i++) {
    const a = i / nb;
    ctx.moveTo(X + W * a, Y);
    ctx.lineTo(X + W * a + (0.5 - a) * dp * 0.5, Y + dp * 0.33);
  }
  ctx.stroke();
  // folhas: encolhem para os lados enquanto caem
  if (k < 1) {
    const lw = (W / 2) * (1 - k);
    for (const s of [0, 1]) {
      const lx = s ? x2 - lw : X;
      const g = ctx.createLinearGradient(lx, 0, lx + lw, 0);
      const dark = `rgb(${(96 * (1 - k * 0.75)) | 0},${(68 * (1 - k * 0.75)) | 0},${(42 * (1 - k * 0.75)) | 0})`;
      g.addColorStop(s ? 1 : 0, '#8a6238');
      g.addColorStop(s ? 0 : 1, dark);
      ctx.fillStyle = g;
      ctx.fillRect(lx, Y, lw, H);
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      for (let i = 1; i < 4; i++) ctx.fillRect(lx + (lw * i) / 4, Y, u * 0.012, H);
      ctx.fillStyle = 'rgba(40,42,46,.9)';
      for (const q of [0.2, 0.74]) ctx.fillRect(lx, Y + H * q, lw, H * 0.07);
    }
  }
  ctx.restore();
  ctx.strokeStyle = '#1a140e';
  ctx.lineWidth = m * 1.6;
  ctx.strokeRect(X, Y, W, H);
  ctx.strokeStyle = 'rgba(176,146,108,.75)';
  ctx.lineWidth = m * 0.5;
  ctx.strokeRect(X - m * 0.7, Y - m * 0.7, W + m * 1.4, H + m * 1.4);
}
// projétil apontando para -x, com a ponta na origem
function projectile(ctx, kind, L, wd) {
  const g = ctx.createLinearGradient(0, -wd, 0, wd);
  const [a, b] = kind === 'bolts' ? ['#a37c50', '#3e2b1a'] : kind === 'darts' ? ['#8fa07e', '#36432e'] : ['#e0b67c', '#6d4d29'];
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  const t = wd * (kind === 'bolts' ? 1.5 : 1);
  ctx.fillStyle = g;
  ctx.fillRect(wd * 2.5, -t / 2, L - wd * 2.5, t);
  // penas em V, duas faces
  const [f1, f2] = kind === 'arrows' ? ['#f4efe4', '#b9ad98'] : kind === 'darts' ? ['#e5553f', '#8f2a1f'] : ['#a4473a', '#5d231c'];
  for (const s of [-1, 1]) {
    ctx.fillStyle = s < 0 ? f1 : f2;
    ctx.beginPath();
    ctx.moveTo(L * 0.7, 0);
    ctx.lineTo(L * 0.8, s * wd * 3);
    ctx.lineTo(L * 1.03, s * wd * 3.3);
    ctx.lineTo(L * 0.97, 0);
    ctx.closePath();
    ctx.fill();
  }
  // ponta de metal com fio claro
  const hl = wd * (kind === 'arrows' ? 6 : 5);
  for (const s of [-1, 1]) {
    ctx.fillStyle = s < 0 ? (kind === 'darts' ? '#d6ffc4' : '#f6fafc') : kind === 'darts' ? '#4f9a3c' : '#77828c';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(hl, s * wd * 2.1);
    ctx.lineTo(hl * 0.72, 0);
    ctx.closePath();
    ctx.fill();
  }
}
function crystal(ctx, s, wd, bright) {
  // cristal deitado apontando para +x: face clara, face escura e fio
  const faces = [[-1, bright ? '#f7fdff' : '#cfeefb'], [1, bright ? '#8fcdea' : '#4e9cc6']];
  for (const [q, c] of faces) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(s * 0.62, q * wd);
    ctx.lineTo(-s * 0.12, q * wd * 0.8);
    ctx.lineTo(-s * 0.12, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.lineWidth = Math.max(0.5, wd * 0.12);
  ctx.beginPath();
  ctx.moveTo(-s * 0.1, 0);
  ctx.lineTo(s, 0);
  ctx.stroke();
}

function geo(f, gs) {
  const w = f.w * gs;
  const h = f.h * gs;
  const r = f.r ? f.r / 1.5 : 0;
  const hx = r || f.w / 2 + 0.3;
  const hy = r || f.h / 2 + 0.3;
  return { x: f.x * gs, y: f.y * gs, w, h, cx: f.x * gs + w / 2, cy: f.y * gs + h / 2, hx, hy, round: !!r, R: Math.max(hx, hy), ext: Math.max(hx, hy) * 1.25 + 1.3 };
}
const spotIn = (f, G, gs, p) => {
  if (!f.r) return [G.x + p[0] * G.w, G.y + p[1] * G.h];
  const a = p[0] * TAU;
  const d = Math.sqrt(p[1]) * G.R * gs * 0.92;
  return [G.cx + Math.cos(a) * d, G.cy + Math.sin(a) * d];
};
const dust = (ctx, gs, f, G, t, d, color, alpha, light, seed = 0) =>
  t > 0 && t < d && drawFx(ctx, gs, 'dust', 1, G.cx, G.cy, { hx: G.hx, hy: G.hy, round: G.round, ext: G.ext, t, d, seed: f.sseed + seed, color, alpha }, light);

// parte que fica no chão, embaixo dos tokens
export function drawTrapGround(map, ctx, gs, f, now) {
  const t = now - f.t0 - f.intro;
  if (t < 0) return;
  const G = geo(f, gs);
  const k = clamp(t / f.dur);
  const light = map.fxLight;
  if (RGB[f.fx]) {
    if (!f.gl) f.gl = fxReady(f.fx, light); // ainda preparando: por enquanto só o clarão simples
    if (f.gl) drawFx(ctx, gs, f.fx, 0, G.cx, G.cy, { hx: G.hx, hy: G.hy, round: G.round, ext: G.ext, t: t / 1000, d: f.dur / 1000, seed: f.sseed, aims: f.aims }, light);
    return;
  }
  ctx.save();
  if (f.fx === 'pit') {
    ctx.globalAlpha = 1 - clamp((k - 0.9) / 0.1);
    drawPit(ctx, G.x, G.y, G.w, G.h, clamp(inCubic(t / 420) * 1.02));
  } else if (f.fx === 'spikes') {
    // fendas de onde saem as pontas
    eachSpike(f, G, gs, (bx, by, p) => {
      ctx.globalAlpha = clamp(t / 60) * (1 - clamp((k - 0.88) / 0.12)) * 0.9;
      ctx.fillStyle = '#0a0b0d';
      ctx.beginPath();
      ctx.ellipse(bx, by, gs * 0.12, gs * 0.065, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,180,165,.35)';
      ctx.lineWidth = gs * 0.012;
      ctx.stroke();
    });
  } else if (f.fx === 'rocks') {
    // o entulho que já caiu fica por baixo de quem está em pé
    drawRocks(ctx, gs, f, G, t, k, true);
  }
  ctx.restore();
}
function eachSpike(f, G, gs, cb) {
  const nx = Math.max(1, Math.round(f.w)) * 3;
  const ny = Math.max(1, Math.round(f.h)) * 3;
  if (nx * ny > 1400) return;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = f.p[(j * 7 + i * 3) % 90];
    cb(G.x + ((i + 0.5 + (j % 2 ? 0.18 : -0.18)) / nx) * G.w + (p[0] - 0.5) * gs * 0.06, G.y + ((j + 0.7) / ny) * G.h, p);
  }
}
function drawRocks(ctx, gs, f, G, t, k, ground) {
  const n = Math.min(80, Math.max(16, Math.round(f.r ? G.R * G.R * 5 : f.w * f.h * 9)));
  const imgs = rocks();
  const fade = 1 - clamp((k - 0.82) / 0.18);
  for (let i = 0; i < n; i++) {
    const p = f.p[i];
    const [px, py] = spotIn(f, G, gs, p);
    const big = i % 4 === 0;
    const q = (t - p[2] * 900) / 420;
    if (q <= 0 || q >= 1 !== ground) continue;
    const s = gs * (big ? 0.3 + p[4] * 0.16 : 0.1 + p[4] * 0.12);
    const fall = inCubic(q);
    const up = (1 - fall) * gs * 4.2;
    const bounce = q > 1 ? Math.max(0, Math.sin(Math.min(1, (q - 1) * 1.6) * Math.PI)) * gs * 0.12 : 0;
    ctx.globalAlpha = 1;
    shadow(ctx, px, py + s * 0.35, s * (1.6 - fall * 0.5), s * 0.75, 0.75 * clamp(q) * fade);
    ctx.save();
    ctx.translate(px, py - up - bounce);
    ctx.rotate((p[3] - 0.5) * 1.1 + (1 - fall) * (p[0] > 0.5 ? 4 : -4)); // para quase reta: a luz vem sempre de cima
    const zz = s * (1 + (1 - fall) * 0.7);
    ctx.globalAlpha = clamp(q * 3) * fade;
    ctx.drawImage(imgs[i % 6], -zz, -zz, zz * 2, zz * 2);
    ctx.restore();
  }
}

export function drawTrapFx(map, ctx, gs, f, now) {
  const el = now - f.t0;
  const G = geo(f, gs);
  const { cx, cy, w, h } = G;
  const inf = trapInfo(f.fx);
  const light = map.fxLight;
  const parts = light ? f.p.slice(0, 40) : f.p;
  const rgb = RGB[f.fx];
  ctx.save();
  if (f.glyph) {
    // o glifo se desenha, puxa energia para dentro e estoura
    const k = el / f.intro;
    const GR = Math.max(gs * 0.62, Math.min(w, h) / 2);
    const a = k < 1 ? clamp(k * 2.5) : 1 - clamp((el - f.intro) / 450);
    const sc = k < 1 ? 1 - inCubic(k) * 0.12 : 0.88 + outCubic((el - f.intro) / 450) * 1.1;
    if (a > 0) {
      const pulse = k < 1 ? 0.35 + inCubic(k) * 1.1 : 1.45 * a;
      ctx.globalCompositeOperation = 'lighter';
      blob(ctx, rgb || '255,200,120', cx, cy, GR * 2.6 * sc, a * 0.5 * pulse);
      blob(ctx, '255,255,255', cx, cy, GR * 0.7 * inCubic(k), a * 0.5 * inCubic(Math.min(1, k)));
      ctx.globalAlpha = 1;
      ctx.shadowColor = inf.color;
      for (const [bl, al, col] of light ? [[0, 1, inf.color]] : [[26, 0.9, inf.color], [8, 0.75, '#ffffff']]) {
        ctx.shadowBlur = bl;
        drawGlyph(ctx, cx, cy, GR * sc, col, a * al, el / 700 + inCubic(k) * 1.5, outCubic(k * 1.8));
      }
      ctx.shadowBlur = 0;
      if (k < 1) for (const p of parts.slice(0, 40)) {
        // fagulhas sendo sugadas
        const q = clamp((k - p[2] * 0.5) / 0.5);
        if (q <= 0 || q >= 1) continue;
        const an = p[0] * TAU + q * 1.5;
        const d = GR * (2.3 - 2.2 * inCubic(q)) * (0.6 + p[1] * 0.4);
        blob(ctx, rgb || '255,200,120', cx + Math.cos(an) * d, cy + Math.sin(an) * d, gs * (0.05 + p[4] * 0.07), Math.sin(q * Math.PI));
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  const t = el - f.intro;
  if (t < 0) return ctx.restore();
  const s = t / 1000;
  const k = clamp(t / f.dur);
  const o = { hx: G.hx, hy: G.hy, round: G.round, ext: G.ext, t: s, d: f.dur / 1000, seed: f.sseed, aims: f.aims };

  if (rgb) {
    // luz que o efeito joga em volta
    ctx.globalCompositeOperation = 'lighter';
    blob(ctx, rgb, cx, cy, (G.R + 1) * gs * 2.1, (f.fx === 'necrotic' || f.fx === 'poison' ? 0.08 : 0.24) * Math.exp(-s * 1.8));
    if (!f.gl) blob(ctx, rgb, cx, cy, G.R * gs * (0.6 + outCubic(k * 3) * 0.8), 1 - k); // sem placa de vídeo: clarão simples
    ctx.globalCompositeOperation = 'source-over';
    if (f.gl) drawFx(ctx, gs, f.fx, 1, cx, cy, o, light);
    if (f.fx === 'poison') drawGas(ctx, gs, f, G, s, k, light);
    if (f.fx === 'cold') {
      // cristais brotando do centro para fora
      const n = Math.min(parts.length, Math.round(14 + G.R * 14));
      f.p.slice(0, n).map((p) => [p, ...spotIn(f, G, gs, p)]).filter((q) => !f.hits.some((u) => Math.hypot(u.x * gs - q[1], (u.y + 0.1) * gs - q[2]) < gs * 0.5)).sort((a, b) => a[2] - b[2]).forEach(([p, px, py], i) => {
        const dist = Math.hypot(px - cx, py - cy) / (G.R * gs);
        const g = outCubic((t - dist * 330) / 200);
        if (g <= 0) return;
        const a0 = Math.atan2(py - cy, px - cx);
        ctx.globalAlpha = 1 - clamp((k - 0.68 - p[3] * 0.15) / 0.15);
        shadow(ctx, px, py + gs * 0.03, gs * 0.2, gs * 0.1, 0.4 * ctx.globalAlpha);
        ctx.globalAlpha = 1 - clamp((k - 0.68 - p[3] * 0.15) / 0.15);
        const m = p[4] > 0.6 ? 3 : 2;
        for (let j = 0; j < m; j++) {
          ctx.save();
          ctx.translate(px, py);
          // inclinados para fora e um pouco para cima, como estacas em pé
          ctx.rotate(Math.atan2(Math.sin(a0) * 0.7 - 0.75, Math.cos(a0) * 0.8) + (j - (m - 1) / 2) * 0.55 + (p[3] - 0.5) * 0.4);
          const sz = gs * (0.28 + p[4] * 0.38) * (j === 1 ? 1 : 0.7) * g;
          crystal(ctx, sz, sz * 0.17, (i + j) % 3 === 0);
          ctx.restore();
        }
      });
      ctx.globalAlpha = 1;
    }
    if (f.gl) drawFx(ctx, gs, f.fx, 2, cx, cy, o, light);
    if (f.fx === 'acid') acidDrops(ctx, gs, f, G, s, parts);
    if (SPARK[f.fx]) sparks(ctx, gs, cx, cy, f.p.slice(0, light ? 26 : SPARK[f.fx][0]), s, SPARK[f.fx], G.R);
  } else if (f.shots) {
    const L = gs * (f.fx === 'arrows' ? 1 : f.fx === 'bolts' ? 0.66 : 0.44);
    const wd = gs * (f.fx === 'darts' ? 0.03 : 0.044);
    const end = 1 - clamp((k - 0.82) / 0.18);
    for (const q0 of f.shots) {
      const q = (t - q0.at) / 170;
      const [ca, sa] = [Math.cos(q0.a), Math.sin(q0.a)];
      const [hx, hy] = [(q0.x + ca * q0.stop) * gs, (q0.y + sa * q0.stop) * gs];
      const [ox, oy] = [(q0.x + ca * q0.far) * gs, (q0.y + sa * q0.far) * gs];
      const mz = (t - q0.at) / 1000;
      // sopro de poeira na parede de onde saiu
      if (mz > 0 && mz < 0.5) blob(ctx, '190,175,150', ox - ca * gs * mz * 1.6, oy - sa * gs * mz * 1.6, gs * (0.12 + mz * 0.9), (1 - mz * 2) * 0.6);
      if (q <= 0) continue;
      const d = (1 - clamp(q)) * q0.far + q0.stop;
      const [px, py] = [(q0.x + ca * d) * gs, (q0.y + sa * d) * gs];
      const air = q < 1 ? gs * 0.16 : gs * 0.035;
      ctx.save(); // sombra no chão
      ctx.translate(px + air * 0.6, py + air);
      ctx.rotate(q0.a);
      ctx.globalAlpha = 0.4 * end;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, -wd * 0.7, L, wd * 1.4);
      ctx.restore();
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(q0.a);
      ctx.globalAlpha = end;
      if (q < 1.6) {
        // rastro de ar cortado
        const tr = gs * 3.2;
        const g = ctx.createLinearGradient(0, 0, tr, 0);
        const c = f.fx === 'darts' ? '170,240,140' : '255,246,226';
        g.addColorStop(0, `rgba(${c},.75)`);
        g.addColorStop(1, `rgba(${c},0)`);
        ctx.globalAlpha = 1 - clamp((q - 1) / 0.6);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(L * 0.5, -wd * 1.7);
        ctx.lineTo(tr, 0);
        ctx.lineTo(L * 0.5, wd * 1.7);
        ctx.fill();
        ctx.globalAlpha = end;
      }
      if (q >= 1) ctx.rotate(Math.sin(q * 6) * 0.13 * Math.exp(-(q - 1) * 0.7)); // treme ao cravar
      projectile(ctx, f.fx, L, wd);
      ctx.restore();
      if (q >= 1) {
        const it = (t - q0.at - 170) / 1000;
        const o0 = ((q0.seed * 7) | 0) % 60;
        ctx.globalCompositeOperation = 'lighter';
        blob(ctx, f.fx === 'darts' ? '170,255,130' : '255,225,170', hx, hy, gs * (0.3 + it * 1.6), (1 - it * 6) * 0.95);
        ctx.globalCompositeOperation = 'source-over';
        if (it < 0.8) blob(ctx, f.fx === 'darts' ? '110,190,80' : '180,165,140', hx, hy - it * gs * 0.15, gs * (0.16 + outCubic(it / 0.8) * 0.4), (1 - it / 0.8) * 0.55);
        // faíscas voltam na direção do tiro
        sparks(ctx, gs, hx, hy, f.p.slice(o0, o0 + (light ? 5 : 13)), it, f.fx === 'darts' ? [0, 3.4, 0.55, -0.9, 0.04, ['235,255,210', '160,240,110', '70,150,40']] : [0, 4.6, 0.45, -0.9, 0.035, ['255,255,235', '255,205,110', '220,110,30']], 0, q0.a, 2.4);
      }
    }
  } else if (f.fx === 'spikes') {
    dust(ctx, gs, f, G, s, 1.3, [0.62, 0.57, 0.5], 0.7, light);
    eachSpike(f, G, gs, (bx, by, p) => {
      const q = (t - p[2] * 110) / 95;
      const over = q > 1 ? 1 + Math.exp(-(q - 1) * 1.5) * 0.12 * Math.cos((q - 1) * 5) : outCubic(q);
      const up = over * (1 - inCubic((k - 0.78) / 0.16));
      if (q <= 0 || up <= 0.01) return;
      const hh = gs * (0.44 + p[1] * 0.16) * up;
      const bw = gs * 0.075;
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#000'; // sombra deitada
      ctx.beginPath();
      ctx.moveTo(bx - bw, by);
      ctx.lineTo(bx + hh * 0.6, by + hh * 0.22);
      ctx.lineTo(bx + bw, by + bw * 0.5);
      ctx.fill();
      ctx.globalAlpha = 1;
      const g = ctx.createLinearGradient(bx - bw, 0, bx + bw, 0);
      g.addColorStop(0, '#8b959e');
      g.addColorStop(0.32, '#ffffff');
      g.addColorStop(0.5, '#aeb8c0');
      g.addColorStop(1, '#30373d');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx, by - hh);
      ctx.lineTo(bx + bw, by);
      ctx.quadraticCurveTo(bx, by + bw * 0.7, bx - bw, by);
      ctx.closePath();
      ctx.fill();
      const gl = Math.exp(-Math.pow((t - 200 - ((bx - G.x) / G.w) * 420) / 70, 2)); // brilho que corre pelas pontas
      if (gl > 0.02) {
        ctx.globalCompositeOperation = 'lighter';
        blob(ctx, '235,245,255', bx, by - hh * 0.8, gs * 0.13, gl);
        ctx.globalCompositeOperation = 'source-over';
      }
    });
    sparks(ctx, gs, cx, cy, f.p.slice(0, light ? 14 : 46), s, [0, 5, 0.5, -0.6, 0.04, ['255,255,240', '255,215,130', '210,120,40']], G.R);
  } else if (f.fx === 'blade') {
    drawBlade(ctx, gs, f, G, t, k, light);
  } else if (f.fx === 'rocks') {
    dust(ctx, gs, f, G, s - 0.3, 2.8, [0.56, 0.48, 0.39], 0.85, light);
    drawRocks(ctx, gs, f, G, t, k, false);
    dust(ctx, gs, f, G, s - 0.75, 2.2, [0.68, 0.6, 0.5], 0.5, light, 9);
    if (s > 0.4) sparks(ctx, gs, cx, cy, f.p.slice(0, light ? 14 : 44), s - 0.4, [0, 6, 0.8, -1.2, 0.02, ['120,105,85', '95,80,62', '60,50,38']], G.R);
  } else if (f.fx === 'pit') {
    dust(ctx, gs, f, G, s - 0.12, 1.9, [0.58, 0.5, 0.4], 0.75, light);
    for (const p of f.p.slice(0, 22)) {
      // lascas e pedrinhas caindo no buraco
      const q = (s - 0.1 - p[2] * 0.7) / 0.6;
      if (q <= 0 || q >= 1) continue;
      const [bx, by] = [G.x + (0.06 + p[0] * 0.88) * w, G.y + (0.06 + p[1] * 0.88) * h];
      const z = gs * (0.03 + p[4] * 0.05) * (1 - q * 0.8);
      ctx.save();
      ctx.translate(bx + (cx - bx) * q * 0.5, by + (cy - by) * q * 0.5);
      ctx.rotate(q * 9 + p[3] * 6);
      ctx.globalAlpha = 1 - q;
      ctx.fillStyle = p[3] > 0.5 ? '#9a7146' : '#857867';
      ctx.fillRect(-z * 1.6, -z / 2, z * 3.2, z);
      ctx.restore();
    }
  }
  ctx.restore();

  // quem foi atingido: impacto na cor do efeito, com um anel que se abre
  const ht = t - (f.shots ? 200 : f.fx === 'rocks' ? 600 : f.fx === 'blade' ? 330 : 140);
  if (ht > 0 && ht < 800) {
    const kk = ht / 800;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const q of f.hits) {
      const [hx, hy] = [q.x * gs, q.y * gs];
      blob(ctx, rgb || '255,120,80', hx, hy, gs * (0.7 + kk * 0.5), Math.pow(1 - kk, 2) * 0.9);
      ctx.globalAlpha = Math.pow(1 - kk, 1.5);
      ctx.strokeStyle = rgb ? `rgb(${rgb})` : '#ff5a45';
      ctx.lineWidth = gs * 0.09 * (1 - kk);
      ctx.beginPath();
      ctx.arc(hx, hy, gs * (0.4 + outCubic(kk) * 0.55), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }
}
function acidDrops(ctx, gs, f, G, s, parts) {
  for (const p of parts) {
    const q = (s - p[2] * 0.3) / (0.4 + p[3] * 0.35);
    if (q <= 0 || q >= 1) continue;
    const a = p[0] * TAU;
    const d = G.R * gs * ((0.4 + p[1] * 0.85) * q + 0.12 * p[4]);
    const lift = Math.sin(q * Math.PI) * gs * (0.6 + p[3] * 0.9);
    const [px, py] = [G.cx + Math.cos(a) * d, G.cy + Math.sin(a) * d];
    const r = gs * (0.03 + p[4] * p[4] * 0.1) * clamp(q * 5);
    ctx.globalAlpha = 1;
    shadow(ctx, px, py, r * 1.2, r * 0.7, 0.35);
    ctx.globalAlpha = 1;
    const y = py - lift;
    ctx.save();
    ctx.translate(px, y);
    ctx.rotate(Math.atan2(Math.sin(a) * G.R - Math.cos(q * Math.PI) * 3, Math.cos(a) * G.R));
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, 0, 0, 0, r * 1.5);
    g.addColorStop(0, '#f7ffce');
    g.addColorStop(0.35, '#b9e33a');
    g.addColorStop(1, '#466a08');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.45, r * 0.9, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
// machado de pêndulo: cruza a área três vezes, com rastro, sombra e faíscas quando raspa o chão
function drawBlade(ctx, gs, f, G, t, k, light) {
  const { cx, cy, w, h } = G;
  const T = 1950;
  const angAt = (ms) => Math.cos(clamp(ms / T) * Math.PI * 3) * 1.12;
  const arm = Math.max(w, h) * 0.75 + gs * 1.3;
  const py = cy - arm;
  const a = clamp(t / 90) * (1 - clamp((t - T) / 260));
  const br = gs * 0.72;
  const ang = angAt(t);
  // sombra da lâmina no chão
  shadow(ctx, cx + Math.sin(-ang) * arm * 1.0 + gs * 0.12, cy + gs * 0.5, br * 1.15, br * 0.35, 0.6 * a);
  // rastro em arco
  const n = light ? 8 : 26;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const a0 = angAt(t - i * 7) + Math.PI / 2;
    const a1 = angAt(t - (i + 1) * 7) + Math.PI / 2;
    if (Math.abs(a0 - a1) < 0.002) continue;
    ctx.globalAlpha = a * 0.5 * Math.pow(1 - i / n, 1.6);
    ctx.strokeStyle = '#c3d6e6';
    ctx.lineWidth = br * 0.75 * (1 - (i / n) * 0.5);
    ctx.beginPath();
    ctx.arc(cx, py, arm + br * 0.05, Math.min(a0, a1), Math.max(a0, a1));
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.translate(cx, py);
  ctx.rotate(ang);
  ctx.globalAlpha = a;
  // haste
  const g0 = ctx.createLinearGradient(-gs * 0.05, 0, gs * 0.05, 0);
  g0.addColorStop(0, '#a57a4a');
  g0.addColorStop(1, '#3a2614');
  ctx.fillStyle = g0;
  ctx.fillRect(-gs * 0.045, arm * 0.2, gs * 0.09, arm * 0.8);
  // lâmina em meia-lua
  const g = ctx.createLinearGradient(-br, arm - br * 0.4, br, arm + br * 0.5);
  g.addColorStop(0, '#5b666f');
  g.addColorStop(0.3, '#e9eff3');
  g.addColorStop(0.48, '#8f9ba5');
  g.addColorStop(0.62, '#f6f9fb');
  g.addColorStop(1, '#48525a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-br, arm - br * 0.62);
  ctx.quadraticCurveTo(-br * 0.72, arm + br * 0.42, 0, arm + br * 0.52);
  ctx.quadraticCurveTo(br * 0.72, arm + br * 0.42, br, arm - br * 0.62);
  ctx.quadraticCurveTo(br * 0.38, arm - br * 0.02, gs * 0.09, arm - br * 0.42);
  ctx.lineTo(-gs * 0.09, arm - br * 0.42);
  ctx.quadraticCurveTo(-br * 0.38, arm - br * 0.02, -br, arm - br * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1e2429';
  ctx.lineWidth = gs * 0.014;
  ctx.stroke();
  // fio
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = gs * 0.035;
  ctx.beginPath();
  ctx.moveTo(-br, arm - br * 0.62);
  ctx.quadraticCurveTo(-br * 0.72, arm + br * 0.42, 0, arm + br * 0.52);
  ctx.quadraticCurveTo(br * 0.72, arm + br * 0.42, br, arm - br * 0.62);
  ctx.stroke();
  // ferragem do meio
  ctx.fillStyle = '#2b3238';
  ctx.fillRect(-gs * 0.1, arm - br * 0.5, gs * 0.2, br * 0.42);
  ctx.fillStyle = '#b08a4a';
  for (const q of [-0.4, -0.2]) {
    ctx.beginPath();
    ctx.arc(0, arm + br * q, gs * 0.026, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  // cada vez que passa no ponto mais baixo
  [T / 6, T / 2, (T * 5) / 6].forEach((ms, i) => {
    const it = (t - ms) / 1000;
    if (it <= 0 || it > 0.7) return;
    sparks(ctx, gs, cx, cy + br * 0.45, f.p.slice(i * 24, i * 24 + (light ? 8 : 24)), it, [0, 7, 0.55, -1, 0.045, ['255,255,240', '255,205,100', '225,100,25']], 0, i % 2 ? Math.PI : 0, 1.3);
  });
}
