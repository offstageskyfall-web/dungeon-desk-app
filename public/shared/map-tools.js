// Ferramentas da mesa para Mestre e jogadores: modelos de área (magias) e desenho.
// Tudo fica na mesa (table.templates e table.drawings), em quadrados, e aparece para todos.
//  • Área: círculo (raio), cone (comprimento), linha (comprimento × 1,5 m) e cubo (lado), em metros
//  • Desenho: lápis, linha, retângulo, círculo, texto, rótulo (preso ao mapa, com fundo; o Mestre pode deixar só para ele),
//    escuridão (pincel esfumaçado da névoa) e borracha
import { icon, esc } from './util.js';
import { fogTexture } from './fog.js';

export const M = 1.5; // metros por quadrado
const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#ffffff', '#212121'];
const SHAPES = [
  ['circle', 'Círculo', 'circle-dashed', 'Raio a partir do ponto (bola de fogo, nuvem...)'],
  ['cone', 'Cone', 'triangle-alert', 'Sai do ponto na direção do mouse (mãos flamejantes, sopro...)'],
  ['line', 'Linha', 'minus', 'Linha de 1,5 m de largura (relâmpago...)'],
  ['cube', 'Cubo', 'square', 'Quadrado à frente do ponto (onda trovejante...)']
];
const SIZES = [1.5, 3, 4.5, 6, 9, 12, 18, 27, 36];
const DRAW = [
  ['pen', 'Lápis', 'pencil'],
  ['line', 'Linha', 'minus'],
  ['rect', 'Retângulo', 'square'],
  ['ellipse', 'Círculo', 'circle-dashed'],
  ['text', 'Texto', 'tag'],
  ['label', 'Rótulo', 'sticker'],
  ['smoke', 'Névoa', 'cloud-fog'],
  ['erase', 'Apagar', 'eraser']
];
const uid = () => Math.random().toString(36).slice(2, 10);
// rótulo: tamanho da letra em quadrados (P, M, G); acompanha o zoom do mapa, como o próprio mapa
const LABEL_FS = [0.32, 0.48, 0.72];
const labelFs = (d) => LABEL_FS[Math.max(1, Math.min(3, d.sz || 2)) - 1];
const labelFont = (px) => `700 ${px}px 'Roboto Condensed', Segoe UI, sans-serif`;
let measureCtx = null;
// caixa do rótulo em quadrados (centro no ponto)
function labelBox(d) {
  const fs = labelFs(d);
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = labelFont(100);
  const w = (measureCtx.measureText(d.text || '').width / 100) * fs + fs * 0.7;
  return { w, h: fs * 1.45 };
}

// ---------- geometria ----------
const CONE_HALF = Math.atan(0.5); // cone da quinta edição: a largura no fim é igual ao comprimento (~53°)
export function tplContains(t, x, y) {
  const L = t.size / M;
  const dx = x - t.x;
  const dy = y - t.y;
  if (t.shape === 'circle') return Math.hypot(dx, dy) <= L;
  const ux = Math.cos(t.dir || 0);
  const uy = Math.sin(t.dir || 0);
  const along = dx * ux + dy * uy;
  const perp = Math.abs(-dx * uy + dy * ux);
  if (t.shape === 'cone') return along >= 0 && Math.hypot(dx, dy) <= L && perp <= along * Math.tan(CONE_HALF) + 1e-9;
  if (t.shape === 'line') return along >= 0 && along <= L && perp <= (t.width || M) / M / 2;
  if (t.shape === 'cube') return along >= 0 && along <= L && perp <= L / 2;
  return false;
}
function tplPath(g, t, gs) {
  const L = (t.size / M) * gs;
  const ox = t.x * gs;
  const oy = t.y * gs;
  const a = t.dir || 0;
  g.beginPath();
  if (t.shape === 'circle') {
    g.arc(ox, oy, L, 0, Math.PI * 2);
    return;
  }
  if (t.shape === 'cone') {
    g.moveTo(ox, oy);
    g.arc(ox, oy, L, a - CONE_HALF, a + CONE_HALF);
    g.closePath();
    return;
  }
  const w = t.shape === 'line' ? ((t.width || M) / M) * gs : L;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const px = -uy * (w / 2);
  const py = ux * (w / 2);
  g.moveTo(ox + px, oy + py);
  g.lineTo(ox + ux * L + px, oy + uy * L + py);
  g.lineTo(ox + ux * L - px, oy + uy * L - py);
  g.lineTo(ox - px, oy - py);
  g.closePath();
}
const dist2seg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax;
  const dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
// distância (em quadrados) de um ponto a um desenho, para a borracha
function drawDist(d, x, y) {
  // desenho sem pontos (arquivo antigo ou editado à mão): a borracha não o alcança, mas também não quebra
  if (!Array.isArray(d.pts) || d.pts.length < 2) return Infinity;
  if (d.kind === 'text') return Math.hypot(x - d.pts[0], y - d.pts[1]) - 0.4;
  if (d.kind === 'label') {
    const b = labelBox(d);
    return Math.max(0, Math.abs(x - d.pts[0]) - b.w / 2, Math.abs(y - d.pts[1]) - b.h / 2);
  }
  if (d.kind === 'smoke') {
    const r = d.r || 2;
    if (d.circle) return Math.max(0, Math.hypot(x - d.pts[0], y - d.pts[1]) - r);
    let b = Math.hypot(x - d.pts[0], y - d.pts[1]);
    for (let i = 0; i + 3 < d.pts.length; i += 2) b = Math.min(b, dist2seg(x, y, d.pts[i], d.pts[i + 1], d.pts[i + 2], d.pts[i + 3]));
    return Math.max(0, b - r * 0.8);
  }
  if (d.kind === 'rect' || d.kind === 'ellipse') {
    const [x0, y0, x1, y1] = d.pts;
    const inside = x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1);
    if (inside) return 0;
  }
  let best = Infinity;
  const p = d.kind === 'rect' ? [d.pts[0], d.pts[1], d.pts[2], d.pts[1], d.pts[2], d.pts[3], d.pts[0], d.pts[3], d.pts[0], d.pts[1]] : d.pts;
  for (let i = 0; i + 3 < p.length; i += 2) best = Math.min(best, dist2seg(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]));
  if (p.length === 2) best = Math.hypot(x - p[0], y - p[1]);
  return best;
}
// simplificação do traço do lápis (Douglas-Peucker)
function simplify(pts, eps) {
  if (pts.length <= 4) return pts;
  const n = pts.length / 2;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const st = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    let best = -1;
    let bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = dist2seg(pts[i * 2], pts[i * 2 + 1], pts[a * 2], pts[a * 2 + 1], pts[b * 2], pts[b * 2 + 1]);
      if (d > best) {
        best = d;
        bi = i;
      }
    }
    if (best > eps) {
      keep[bi] = 1;
      st.push([a, bi], [bi, b]);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
  return out;
}
const r3 = (v) => Math.round(v * 1000) / 1000;

// ---------- escuridão mágica ----------
// Mesmo pincel esfumaçado da névoa (nuvenzinhas translúcidas com borda irregular), mas com sorteio fixo por desenho
// (todos veem igual) e núcleo fechado: para os jogadores é escuro de verdade e esconde o que está dentro.
const SMOKE_W = [[1, '3 m'], [2, '6 m'], [3, '9 m'], [5, '15 m']];
const SMOKE_COLORS = [['#101418', 'Escura'], ['#9aa3ad', 'Cinza'], ['#eef2f6', 'Branca'], ['#5fbf4a', 'Venenosa'], ['#8e5bd1', 'Arcana'], ['#c62828', 'Sangue'], ['#3b78d6', 'Gélida'], ['#d6a72a', 'Dourada']];
const SMOKE_DEFAULT = '#101418'; // raio do pincel em quadrados e a largura do traço
const smokeCache = new Map();
function seeded(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  let x = (h >>> 0) || 1;
  return () => ((x = Math.imul(x ^ (x >>> 15), 2246822507) ^ Math.imul(x ^ (x >>> 13), 3266489909)), ((x ^= x >>> 16) >>> 0) / 4294967296);
}
function smokeCanvas(d, gs) {
  const p = d.pts;
  const r = (d.r || 2) * gs;
  const key = gs + '|' + (d.color || '') + '|' + (d.r || 2) + '|' + (d.circle ? 1 : 0) + '|' + p.length + '|' + p[0] + '|' + p[1] + '|' + p[p.length - 1];
  const hit = smokeCache.get(d.id || '');
  if (hit && hit.key === key) return hit;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i + 1 < p.length; i += 2) {
    x0 = Math.min(x0, p[i] * gs);
    x1 = Math.max(x1, p[i] * gs);
    y0 = Math.min(y0, p[i + 1] * gs);
    y1 = Math.max(y1, p[i + 1] * gs);
  }
  const pad = r * 1.15;
  x0 -= pad;
  y0 -= pad;
  x1 += pad;
  y1 += pad;
  const W = x1 - x0;
  const H = y1 - y0;
  const k = Math.max(3, Math.max(W, H) / 2048); // pixels do mundo por pixel da máscara
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(W / k));
  c.height = Math.max(1, Math.ceil(H / k));
  const g = c.getContext('2d');
  const rnd = seeded(String(d.id || '') + key);
  const pr = r / k;
  const puff = (sx, sy, rr, a) => {
    const gr = g.createRadialGradient(sx, sy, 0, sx, sy, rr);
    gr.addColorStop(0, `rgba(0,0,0,${a})`);
    gr.addColorStop(0.55, `rgba(0,0,0,${a * 0.6})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(sx, sy, rr, 0, Math.PI * 2);
    g.fill();
  };
  // um toque do pincel: miolo denso + as nuvenzinhas do pincel esfumaçado da névoa
  const dab = (px, py) => {
    puff(px, py, pr * 0.8, 0.55);
    for (let i = 0; i < 11; i++) {
      const ang = rnd() * Math.PI * 2;
      const dd = Math.pow(rnd(), 0.7) * pr * 0.85;
      puff(px + Math.cos(ang) * dd, py + Math.sin(ang) * dd, pr * (0.18 + rnd() * 0.55), 0.12 + rnd() * 0.18);
    }
  };
  const P = (i) => [(p[i] * gs - x0) / k, (p[i + 1] * gs - y0) / k];
  if (d.circle) {
    // círculo (magia Escuridão): disco fechado com a borda esfumaçada
    const [cx, cy] = P(0);
    const gr = g.createRadialGradient(cx, cy, pr * 0.55, cx, cy, pr * 0.98);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(cx, cy, pr, 0, Math.PI * 2);
    g.fill();
    const n = Math.max(12, Math.ceil((Math.PI * 2) / 0.22));
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rnd() * 0.2;
      const rr = pr * (0.72 + rnd() * 0.22);
      for (let j = 0; j < 3; j++) puff(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, pr * (0.12 + rnd() * 0.22), 0.14 + rnd() * 0.2);
    }
  } else {
    let [lx, ly] = P(0);
    dab(lx, ly);
    for (let i = 2; i + 1 < p.length; i += 2) {
      const [nx, ny] = P(i);
      const dist = Math.hypot(nx - lx, ny - ly);
      const steps = Math.ceil(dist / Math.max(1, pr * 0.3));
      for (let s2 = 1; s2 <= steps; s2++) dab(lx + ((nx - lx) * s2) / steps, ly + ((ny - ly) * s2) / steps);
      lx = nx;
      ly = ny;
    }
  }
  // fecha o miolo (alfa mais alto) e aplica a textura de neblina da névoa, na mesma escala
  g.globalCompositeOperation = 'source-over';
  g.drawImage(c, 0, 0);
  g.globalCompositeOperation = 'source-in';
  const pat = g.createPattern(fogTexture(), 'repeat');
  if (pat.setTransform) pat.setTransform(new DOMMatrix().translate(-x0 / k, -y0 / k).scale(4 / k));
  g.fillStyle = pat;
  g.fillRect(0, 0, c.width, c.height);
  if (d.color && /^#[0-9a-f]{6}$/i.test(d.color) && d.color.toLowerCase() !== SMOKE_DEFAULT) {
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = 0.88;
    g.fillStyle = d.color;
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = 1;
  }
  g.globalCompositeOperation = 'source-over';
  const out = { key, c, x: x0, y: y0, w: W, h: H };
  if (d.id) {
    smokeCache.delete(d.id);
    smokeCache.set(d.id, out);
    if (smokeCache.size > 80) smokeCache.delete(smokeCache.keys().next().value);
  }
  return out;
}

/**
 * Liga as ferramentas a uma MapView. A mesa chama:
 *  view.mt.down(e, w) / move(e, w) / up(e) → true se tratou o evento
 *  view.mt.render(ctx, gs) depois dos tokens e view.mt.key(e)
 * opts.emit(evento, dados) manda ao servidor; opts.myId() diz quem sou.
 */
export function installMapTools(view, { emit, myId }) {
  const st = {
    panel: null, // 'tpl' | 'draw' | null
    shape: 'circle',
    size: 6,
    color: COLORS[0],
    drawMode: 'pen',
    width: 3,
    smokeR: 2,
    smokeColor: SMOKE_DEFAULT,
    smokeSize: 4.5,
    labelSz: 2,
    labelGm: false,
    placing: null, // área: { x, y } depois do primeiro clique
    stroke: null // desenho em andamento
  };
  view.mtState = st;
  const mine = (o) => view.opts.isGM || (o.owner && o.owner === myId());

  // ---------- barra lateral ----------
  const bar = document.createElement('div');
  bar.className = 'mt-bar';
  // celular: as ferramentas ficam recolhidas num botão só (mt-tog), para sobrar mapa
  bar.innerHTML = `<button type="button" class="mt-tog" title="Ferramentas: área, desenho e régua">${icon('ruler', 'sm')}</button><button type="button" data-p="tpl" title="Área de efeito (magias)">${icon('circle-dashed', 'sm')}<small>Área</small></button>
    <button type="button" data-p="draw" title="Desenhar na mesa">${icon('pencil', 'sm')}<small>Desenho</small></button>${
      // jogador: a régua com paradas (o Mestre tem a dele na barra lateral da mesa)
      view.opts.isGM ? '' : `<button type="button" data-ruler title="Medir distância: cada toque ou clique marca uma parada (tecla R)">${icon('ruler', 'sm')}<small>Régua</small></button>`
    }`;
  const pop = document.createElement('div');
  pop.className = 'mt-pop';
  pop.hidden = true;
  const attach = () => {
    const par = view.canvas.parentElement || view.el;
    if (bar.parentElement !== par) {
      if (getComputedStyle(par).position === 'static') par.style.position = 'relative';
      par.appendChild(bar);
      par.appendChild(pop);
    }
  };
  [bar, pop].forEach((el) => {
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
  });
  bar.querySelector('.mt-tog').onclick = () => bar.classList.toggle('open');
  bar.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => setPanel(st.panel === b.dataset.p ? null : b.dataset.p)));
  const rb = bar.querySelector('[data-ruler]');
  if (rb) {
    rb.onclick = () => {
      const on = !view.rulerTool;
      if (on && st.panel) setPanel(null);
      view.setRulerTool(on);
    };
    // o botão acende com a régua ligada, venha ela daqui, da tecla R ou do menu do token
    const prev = view.opts.onRulerTool;
    view.opts.onRulerTool = (on) => {
      rb.classList.toggle('on', on);
      if (prev) prev(on);
    };
  }

  function setPanel(p) {
    if (p && view.rulerTool) view.setRulerTool(false);
    st.panel = p;
    st.placing = null;
    st.stroke = null;
    bar.querySelectorAll('[data-p]').forEach((b) => b.classList.toggle('on', b.dataset.p === p));
    view.canvas.style.cursor = p ? 'crosshair' : '';
    drawPop();
    view.dirty = true;
  }
  const swatches = () => `<div class="mt-sw">${COLORS.map((c) => `<button type="button" data-c="${c}" class="${st.color === c ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>`;
  function drawPop() {
    attach();
    if (!st.panel) {
      pop.hidden = true;
      return;
    }
    pop.hidden = false;
    const tpls = (view.table.templates || []).filter(mine);
    const draws = (view.table.drawings || []).filter(mine);
    if (st.panel === 'tpl') {
      const s = SHAPES.find((x) => x[0] === st.shape);
      pop.innerHTML = `<div class="mt-head">${icon('circle-dashed', 'sm')} Área de efeito<span class="spacer"></span><button type="button" data-x title="Fechar">${icon('x', 'sm')}</button></div>
        <div class="mt-grid">${SHAPES.map(([v, l, ic]) => `<button type="button" data-s="${v}" class="${st.shape === v ? 'on' : ''}">${icon(ic, 'sm')}<small>${l}</small></button>`).join('')}</div>
        <label class="mt-row">${st.shape === 'circle' ? 'Raio' : st.shape === 'cube' ? 'Lado' : 'Comprimento'} <select data-size>${SIZES.map((m) => `<option value="${m}" ${st.size === m ? 'selected' : ''}>${String(m).replace('.', ',')} m</option>`).join('')}</select></label>
        ${swatches()}
        <p class="mt-tip">${s[3]}. ${st.shape === 'circle' ? 'Clique no centro.' : 'Clique na origem e depois para onde aponta.'} Esc cancela.</p>
        ${tpls.length ? `<button type="button" class="mt-clear" data-clear="tpl">${icon('trash-2', 'sm')} Tirar ${view.opts.isGM ? 'todas as áreas' : 'minhas áreas'} (${tpls.length})</button>` : ''}`;
    } else {
      pop.innerHTML = `<div class="mt-head">${icon('pencil', 'sm')} Desenho<span class="spacer"></span><button type="button" data-x title="Fechar">${icon('x', 'sm')}</button></div>
        <div class="mt-grid">${DRAW.map(([v, l, ic]) => `<button type="button" data-d="${v}" class="${st.drawMode === v ? 'on' : ''}">${icon(ic, 'sm')}<small>${l}</small></button>`).join('')}</div>
        ${st.drawMode === 'label' ? `<div class="mt-row">Tamanho <span class="mt-seg">${[[1, 'P'], [2, 'M'], [3, 'G']].map(([v, l]) => `<button type="button" data-lsz="${v}" class="${st.labelSz === v ? 'on' : ''}">${l}</button>`).join('')}</span></div>${swatches()}${view.opts.isGM ? `<label class="mt-chk"><input type="checkbox" data-lgm ${st.labelGm ? 'checked' : ''}> Só eu vejo (os jogadores não)</label>` : ''}` : st.drawMode === 'smoke' ? `<div class="mt-row">Largura <span class="mt-seg">${SMOKE_W.map(([r, l]) => `<button type="button" data-sr="${r}" class="${st.smokeR === r ? 'on' : ''}">${l}</button>`).join('')}</span></div>
          <div class="mt-sw mt-smoke-sw">${SMOKE_COLORS.map(([c, n]) => `<button type="button" data-smc="${c}" class="${st.smokeColor === c ? 'on' : ''}" style="background:${c}" title="${n}"></button>`).join('')}</div>` : st.drawMode === 'erase' ? '' : `<div class="mt-row">Espessura <span class="mt-seg">${[2, 3, 6, 10].map((w) => `<button type="button" data-w="${w}" class="${st.width === w ? 'on' : ''}">${w}</button>`).join('')}</span></div>${swatches()}`}
        <p class="mt-tip">${st.drawMode === 'smoke' ? `Névoa: arraste para pintar a área (escuridão mágica, fumaça, nuvem venenosa...). Escolha a cor acima. Dá para ver através${view.opts.isGM ? ' (você, como Mestre, vê mais claro)' : ''}. Apague com a borracha.` : st.drawMode === 'erase' ? 'Clique sobre um desenho para apagar.' : st.drawMode === 'text' ? 'Clique onde o texto vai ficar.' : st.drawMode === 'label' ? 'Clique no mapa para pôr um rótulo (Taverna, Ponte quebrada...). Ele acompanha o zoom do mapa. Clique num rótulo para editar; arraste para mover.' : 'Arraste no mapa.'} ${st.drawMode === 'label' && st.labelGm ? 'Este rótulo fica só para você.' : 'Todos veem os desenhos.'}</p>
        ${draws.length ? `<button type="button" class="mt-clear" data-clear="draw">${icon('trash-2', 'sm')} Apagar ${view.opts.isGM ? 'todos os desenhos' : 'meus desenhos'} (${draws.length})</button>` : ''}`;
    }
    pop.querySelector('[data-x]').onclick = () => setPanel(null);
    pop.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => {
      st.shape = b.dataset.s;
      st.placing = null;
      drawPop();
    }));
    pop.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => {
      st.drawMode = b.dataset.d;
      drawPop();
    }));
    pop.querySelectorAll('[data-smc]').forEach((b) => (b.onclick = () => {
      st.smokeColor = b.dataset.smc;
      drawPop();
    }));
    pop.querySelectorAll('[data-sr]').forEach((b) => (b.onclick = () => {
      st.smokeR = Number(b.dataset.sr);
      drawPop();
    }));
    pop.querySelectorAll('[data-lsz]').forEach((b) => (b.onclick = () => {
      st.labelSz = Number(b.dataset.lsz);
      drawPop();
    }));
    const lgm = pop.querySelector('[data-lgm]');
    if (lgm) lgm.onchange = () => {
      st.labelGm = lgm.checked;
      drawPop();
    };
    pop.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => {
      st.width = Number(b.dataset.w);
      drawPop();
    }));
    pop.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => {
      st.color = b.dataset.c;
      drawPop();
    }));
    const sz = pop.querySelector('[data-size]');
    if (sz) sz.onchange = () => (st.size = Number(sz.value));
    const cl = pop.querySelector('[data-clear]');
    if (cl) cl.onclick = () => emit(cl.dataset.clear === 'tpl' ? 'tpl:clear' : 'draw:clear', {});
  }

  // ---------- texto: caixinha no lugar do clique ----------
  function askText(w, e, initial = '', onDone = null) {
    const par = view.canvas.parentElement || view.el;
    const r = par.getBoundingClientRect();
    const inp = document.createElement('input');
    inp.className = 'mt-text';
    inp.placeholder = onDone ? 'Texto e Enter (vazio apaga)' : 'Texto e Enter';
    inp.value = initial;
    inp.style.left = e.clientX - r.left + 'px';
    inp.style.top = e.clientY - r.top - 14 + 'px';
    inp.style.color = st.color;
    par.appendChild(inp);
    setTimeout(() => {
      inp.focus();
      inp.select();
    }, 0);
    let closed = false;
    const done = (ok) => {
      // Enter tira o campo, e isso dispara o blur (que chama done de novo)
      if (closed) return;
      closed = true;
      const v = inp.value.trim().slice(0, 120);
      inp.remove();
      if (onDone) return ok && onDone(v);
      if (ok && v) emit('draw:add', { id: uid(), kind: 'text', pts: [r3(w.x), r3(w.y)], text: v, color: st.color, w: st.width });
    };
    inp.onkeydown = (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') done(true);
      if (ev.key === 'Escape') done(false);
    };
    inp.onblur = () => done(true);
    inp.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  }

  // ---------- eventos do mapa ----------
  const toUnits = (w) => {
    const gs = view.table.gridSize || 70;
    return { x: w.x / gs, y: w.y / gs };
  };
  const mt = {
    active: () => !!st.panel,
    refresh: () => st.panel && drawPop(),
    close: () => setPanel(null),
    // abre um painel já num modo (atalho T = rótulo)
    open(panel, mode) {
      if (!view.opts.isGM && blocked(panel)) return;
      if (mode) st.drawMode = mode;
      setPanel(panel);
    },
    down(e, w) {
      if (!st.panel || e.button !== 0 || view.spaceDown) return false;
      const u = toUnits(w);
      if (st.panel === 'tpl') {
        if (st.shape === 'circle') {
          emit('tpl:add', { id: uid(), shape: 'circle', x: r3(u.x), y: r3(u.y), size: st.size, color: st.color });
          return true;
        }
        if (!st.placing) st.placing = { x: u.x, y: u.y };
        else {
          const dir = Math.atan2(u.y - st.placing.y, u.x - st.placing.x);
          emit('tpl:add', { id: uid(), shape: st.shape, x: r3(st.placing.x), y: r3(st.placing.y), dir: Math.round(dir * 1e4) / 1e4, size: st.size, color: st.color });
          st.placing = null;
        }
        view.dirty = true;
        return true;
      }
      // desenho
      if (st.drawMode === 'erase') {
        const gs = view.table.gridSize || 70;
        const tol = 10 / view.view.zoom / gs;
        let best = null;
        let bd = tol;
        for (const d of view.table.drawings || []) {
          if (!mine(d)) continue;
          const dd = drawDist(d, u.x, u.y);
          if (dd < bd) {
            bd = dd;
            best = d;
          }
        }
        if (best) emit('draw:del', best.id);
        return true;
      }
      if (st.drawMode === 'text') {
        askText(u, e);
        return true;
      }
      if (st.drawMode === 'label') {
        // num rótulo meu: arrastar move, clicar edita; no vazio: rótulo novo
        const hit = (view.table.drawings || []).slice().reverse().find((d) => d.kind === 'label' && mine(d) && drawDist(d, u.x, u.y) === 0);
        if (hit) {
          st.labelDrag = { d: hit, ox: hit.pts[0], oy: hit.pts[1], u0: u, moved: false, e };
          try { view.canvas.setPointerCapture(e.pointerId); } catch {}
          return true;
        }
        askText(u, e, '', (v) => v && emit('draw:add', { id: uid(), kind: 'label', pts: [r3(u.x), r3(u.y)], text: v, color: st.color, sz: st.labelSz, gmOnly: !!(view.opts.isGM && st.labelGm) }));
        return true;
      }
      st.stroke = st.drawMode === 'smoke' ? { kind: 'smoke', pts: [u.x, u.y], r: st.smokeR } : { kind: st.drawMode, pts: [u.x, u.y, u.x, u.y] };
      try { view.canvas.setPointerCapture(e.pointerId); } catch {}
      view.dirty = true;
      return true;
    },
    move(e, w) {
      if (!st.panel) return false;
      const u = toUnits(w);
      st.mouse = u;
      const ld = st.labelDrag;
      if (ld) {
        const gs = view.table.gridSize || 70;
        if (!ld.moved && Math.hypot(u.x - ld.u0.x, u.y - ld.u0.y) * gs * view.view.zoom < 4) return true;
        ld.moved = true;
        ld.d.pts = [ld.ox + u.x - ld.u0.x, ld.oy + u.y - ld.u0.y];
        view.dirty = true;
        return true;
      }
      if (st.stroke) {
        const p = st.stroke.pts;
        if (st.stroke.kind === 'pen') {
          const gs = view.table.gridSize || 70;
          const lx = p[p.length - 2];
          const ly = p[p.length - 1];
          if (Math.hypot(u.x - lx, u.y - ly) * gs * view.view.zoom > 3) p.push(u.x, u.y);
        } else if (st.stroke.kind === 'smoke') {
          // um ponto a cada ~1/4 do raio (o pincel preenche entre eles)
          if (Math.hypot(u.x - p[p.length - 2], u.y - p[p.length - 1]) > st.stroke.r * 0.25 && p.length < 3998) p.push(u.x, u.y);
        } else {
          p[2] = u.x;
          p[3] = u.y;
        }
      }
      view.dirty = true;
      return !!st.stroke;
    },
    up() {
      const ld = st.labelDrag;
      if (ld) {
        st.labelDrag = null;
        if (ld.moved) emit('draw:upd', { id: ld.d.id, pts: ld.d.pts.map(r3) });
        else
          askText({ x: ld.d.pts[0], y: ld.d.pts[1] }, ld.e, ld.d.text || '', (v) => {
            if (v) emit('draw:upd', { id: ld.d.id, text: v });
            else emit('draw:del', ld.d.id);
          });
        return true;
      }
      const s = st.stroke;
      if (!s) return false;
      st.stroke = null;
      const gs = view.table.gridSize || 70;
      let pts = s.pts;
      if (s.kind === 'smoke') {
        if (pts.length < 4) pts = [pts[0], pts[1], pts[0], pts[1]];
        emit('draw:add', { id: uid(), kind: 'smoke', pts: pts.map(r3), r: s.r, color: st.smokeColor || SMOKE_DEFAULT });
        view.dirty = true;
        return true;
      }
      if (s.kind === 'pen') {
        pts = simplify(pts.slice(2), 1.2 / view.view.zoom / gs);
        if (pts.length < 4) pts = s.pts.slice(0, 4);
      } else if (Math.hypot(pts[2] - pts[0], pts[3] - pts[1]) < 0.05) return true;
      emit('draw:add', { id: uid(), kind: s.kind, pts: pts.map(r3), color: st.color, w: st.width });
      view.dirty = true;
      return true;
    },
    key(e) {
      if (e.key === 'Escape' && st.panel) {
        if (st.placing || st.stroke) {
          st.placing = null;
          st.stroke = null;
          view.dirty = true;
        } else setPanel(null);
        return true;
      }
      return false;
    },
    // clique na alça da área (bolinha com × na origem) tira a área (dono ou Mestre)
    tryDelete(e, w) {
      if (e.button !== 0) return false;
      const gs = view.table.gridSize || 70;
      const t = (view.table.templates || []).find((t2) => mine(t2) && Math.hypot(t2.x * gs - w.x, t2.y * gs - w.y) <= 9 / view.view.zoom);
      if (!t) return false;
      emit('tpl:del', t.id);
      return true;
    },
    render(ctx, gs) {
      attach();
      syncPerms();
      const z = view.view.zoom;
      // desenhos: a escuridão vem antes, para traços e textos ficarem por cima
      const dl = view.table.drawings || [];
      for (const d of dl) if (d.kind === 'smoke') drawOne(ctx, d, gs, z);
      for (const d of dl) if (d.kind !== 'smoke') drawOne(ctx, d, gs, z);
      if (st.stroke && st.stroke.kind === 'smoke') smokePreview(ctx, st.stroke.pts, st.stroke.r, gs, z);
      else if (st.stroke) drawOne(ctx, Object.assign({ color: st.color, w: st.width }, st.stroke), gs, z);
      if (st.panel === 'draw' && st.drawMode === 'smoke' && st.mouse && !st.stroke) {
        // contorno de onde o pincel/círculo vai pintar
        ctx.save();
        ctx.beginPath();
        ctx.arc(st.mouse.x * gs, st.mouse.y * gs, st.smokeR * gs, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(10,12,16,0.25)';
        ctx.fill();
        ctx.setLineDash([6 / z, 4 / z]);
        ctx.lineWidth = 1.5 / z;
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.stroke();
        ctx.restore();
      }
      // áreas
      const list = (view.table.templates || []).slice();
      if (st.panel === 'tpl' && st.mouse) {
        if (st.placing) list.push({ shape: st.shape, x: st.placing.x, y: st.placing.y, dir: Math.atan2(st.mouse.y - st.placing.y, st.mouse.x - st.placing.x), size: st.size, color: st.color, ghost: true });
        else if (st.shape === 'circle') list.push({ shape: 'circle', x: st.mouse.x, y: st.mouse.y, size: st.size, color: st.color, ghost: true });
      }
      for (const t of list) {
        ctx.save();
        tplPath(ctx, t, gs);
        ctx.globalAlpha = t.ghost ? 0.16 : 0.24;
        ctx.fillStyle = t.color || '#e53935';
        ctx.fill();
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 2 / z;
        ctx.strokeStyle = t.color || '#e53935';
        if (t.ghost) ctx.setLineDash([6 / z, 4 / z]);
        ctx.stroke();
        ctx.setLineDash([]);
        // tokens dentro da área: anel na cor da área
        if (!t.ghost || st.placing || t.shape === 'circle') {
          for (const tk of view.table.tokens || []) {
            if (view.isTokenHidden && view.isTokenHidden(tk)) continue;
            const s = (tk.size || 1) / 2;
            if (!tplContains(t, tk.x + s, tk.y + s)) continue;
            ctx.beginPath();
            ctx.arc((tk.x + s) * gs, (tk.y + s) * gs, s * gs + 4 / z, 0, Math.PI * 2);
            ctx.lineWidth = 3 / z;
            ctx.stroke();
          }
        }
        // rótulo e alça para tirar
        const lbl = `${String(t.size).replace('.', ',')} m`;
        ctx.font = `700 ${12 / z}px Segoe UI, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#fff';
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 3;
        ctx.fillText(lbl, t.x * gs, t.y * gs - 8 / z);
        ctx.shadowBlur = 0;
        if (!t.ghost && mine(t)) {
          ctx.beginPath();
          ctx.arc(t.x * gs, t.y * gs, 6 / z, 0, Math.PI * 2);
          ctx.fillStyle = '#111';
          ctx.fill();
          ctx.strokeStyle = t.color || '#e53935';
          ctx.lineWidth = 2 / z;
          ctx.stroke();
          ctx.beginPath();
          const k = 3 / z;
          ctx.moveTo(t.x * gs - k, t.y * gs - k);
          ctx.lineTo(t.x * gs + k, t.y * gs + k);
          ctx.moveTo(t.x * gs + k, t.y * gs - k);
          ctx.lineTo(t.x * gs - k, t.y * gs + k);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.5 / z;
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  };
  // permissões do Mestre: desenho e áreas podem estar desligados para os jogadores
  function blocked(panel) {
    const pm = view.table.perms || {};
    return !view.opts.isGM && pm[panel === 'tpl' ? 'tpl' : 'draw'] === false;
  }
  let permKey = '';
  function syncPerms() {
    const k = blocked('tpl') + '|' + blocked('draw');
    if (k === permKey) return;
    permKey = k;
    bar.querySelector('[data-p=tpl]').hidden = blocked('tpl');
    bar.querySelector('[data-p=draw]').hidden = blocked('draw');
    bar.hidden = blocked('tpl') && blocked('draw');
    if (st.panel && blocked(st.panel)) setPanel(null);
  }
  function smokePreview(ctx, p, r, gs, z) {
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = '#101418';
    ctx.lineWidth = r * 2 * gs;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(p[0] * gs, p[1] * gs);
    for (let i = 2; i + 1 < p.length; i += 2) ctx.lineTo(p[i] * gs, p[i + 1] * gs);
    if (p.length < 4) ctx.lineTo(p[0] * gs + 0.01, p[1] * gs);
    ctx.stroke();
    ctx.restore();
  }
  function drawOne(ctx, d, gs, z) {
    const p = d.pts || [];
    if (d.kind === 'smoke') {
      if (p.length < 2) return;
      const sc = smokeCanvas(d, gs);
      ctx.save();
      // translúcida: os jogadores ainda veem o mapa e os tokens através dela; o Mestre vê mais claro
      ctx.globalAlpha = view.opts.isGM ? 0.45 : 0.62;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sc.c, sc.x, sc.y, sc.w, sc.h);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.strokeStyle = d.color || '#fff';
    ctx.fillStyle = d.color || '#fff';
    ctx.lineWidth = (d.w || 3) / z;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 2;
    if (d.kind === 'label') {
      // rótulo: placa escura com o texto, do tamanho do mapa (cresce e diminui com o zoom)
      const fs = labelFs(d) * gs;
      const b = labelBox(d);
      const x = p[0] * gs;
      const y = p[1] * gs;
      ctx.shadowBlur = 0;
      ctx.globalAlpha = d.gmOnly ? 0.78 : 1;
      ctx.fillStyle = 'rgba(10,12,14,0.78)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - (b.w * gs) / 2, y - (b.h * gs) / 2, b.w * gs, b.h * gs, fs * 0.3);
      else ctx.rect(x - (b.w * gs) / 2, y - (b.h * gs) / 2, b.w * gs, b.h * gs);
      ctx.fill();
      if (d.gmOnly) {
        // só o Mestre vê: contorno tracejado
        ctx.setLineDash([6 / z, 4 / z]);
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 1.5 / z;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.font = labelFont(fs);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = d.color || '#fff';
      ctx.fillText(d.text || '', x, y + fs * 0.04);
    } else if (d.kind === 'text') {
      ctx.font = `700 ${(12 + (d.w || 3) * 2) / z}px 'Roboto Condensed', Segoe UI, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(d.text || '', p[0] * gs, p[1] * gs);
    } else if (d.kind === 'rect') {
      ctx.strokeRect(Math.min(p[0], p[2]) * gs, Math.min(p[1], p[3]) * gs, Math.abs(p[2] - p[0]) * gs, Math.abs(p[3] - p[1]) * gs);
    } else if (d.kind === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(((p[0] + p[2]) / 2) * gs, ((p[1] + p[3]) / 2) * gs, (Math.abs(p[2] - p[0]) / 2) * gs, (Math.abs(p[3] - p[1]) / 2) * gs, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      for (let i = 0; i < p.length; i += 2) (i ? ctx.lineTo(p[i] * gs, p[i + 1] * gs) : ctx.moveTo(p[i] * gs, p[i + 1] * gs));
      ctx.stroke();
    }
    ctx.restore();
  }
  view.mt = mt;
  return mt;
}
