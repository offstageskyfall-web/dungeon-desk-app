// Detecção de paredes numa imagem de mapa (sem dados de parede): tudo roda no navegador, em canvas.
//  • "barreira" = traços escuros e grossos (as paredes desenhadas) + portas vermelhas; linhas finas (grade) somem
//  • varinha mágica: clique no chão → preenche até a barreira → a borda da área vira parede
//  • automático: acha sozinho as áreas fechadas (salas) que não tocam a borda da imagem
//  • portas: manchas vermelhas em cima da borda viram portas
// Coordenadas de saída em "quadrados da imagem" (pixel da imagem ÷ pixels por quadrado).
import { simplifyWalls, closeGaps } from '/shared/vision.js';

const MAX_SIDE = 1600; // resolução de trabalho

export function prepareImage(img) {
  const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const lum = new Uint8Array(w * h);
  const red = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    const r = d[p];
    const gg = d[p + 1];
    const b = d[p + 2];
    lum[i] = (r * 299 + gg * 587 + b * 114) / 1000;
    red[i] = r > 95 && r > gg * 1.7 && r > b * 1.7 && r - gg > 45 ? 1 : 0;
  }
  return { w, h, s, lum, red };
}

// limiar padrão: os ~6% de pixels mais escuros (traço de parede), entre 45 e 125
export function defaultThreshold(P) {
  const hist = new Uint32Array(256);
  for (const v of P.lum) hist[v]++;
  const target = P.lum.length * 0.06;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= target) return Math.max(45, Math.min(125, v + 12));
  }
  return 90;
}

// erosão/dilatação com quadrado (2r+1), separável
function morph(src, w, h, r, erode) {
  if (r <= 0) return src.slice();
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  const want = erode ? 0 : 1; // erosão: qualquer 0 vizinho zera; dilatação: qualquer 1 vizinho acende
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let v = erode ? 1 : 0;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) if (src[row + k] === want) { v = want; break; }
      tmp[row + x] = v;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let v = erode ? 1 : 0;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) if (tmp[k * w + x] === want) { v = want; break; }
      out[y * w + x] = v;
    }
  }
  return out;
}

// barreira: escuro (abaixo do limiar) sem as linhas finas, mais as portas vermelhas
export function buildBarrier(P, thr, ppgW) {
  const { w, h, lum, red } = P;
  const dark = new Uint8Array(w * h);
  for (let i = 0; i < dark.length; i++) dark[i] = lum[i] < thr ? 1 : 0;
  const r = Math.max(1, Math.round(ppgW * 0.035));
  const opened = morph(morph(dark, w, h, r, true), w, h, r, false);
  // fecha falhas de 1 pixel no traço (antisserrilhado), para a varinha não vazar
  const closed = morph(morph(opened, w, h, 1, false), w, h, 1, true);
  const redO = morph(morph(red, w, h, 1, true), w, h, 1, false);
  const bar = new Uint8Array(w * h);
  for (let i = 0; i < bar.length; i++) bar[i] = closed[i] || redO[i] ? 1 : 0;
  return { bar, redMask: redO, r };
}

// preenchimento a partir de um clique (4 vizinhos), parando na barreira
export function floodFill(bar, w, h, sx, sy) {
  const out = new Uint8Array(w * h);
  sx = Math.round(sx);
  sy = Math.round(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h || bar[sy * w + sx]) return { mask: out, area: 0, touchesEdge: false };
  const stack = new Int32Array(w * h);
  let sp = 0;
  stack[sp++] = sy * w + sx;
  out[sy * w + sx] = 1;
  let area = 0;
  let edge = false;
  while (sp) {
    const i = stack[--sp];
    area++;
    const x = i % w;
    const y = (i - x) / w;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
    if (x > 0 && !out[i - 1] && !bar[i - 1]) { out[i - 1] = 1; stack[sp++] = i - 1; }
    if (x < w - 1 && !out[i + 1] && !bar[i + 1]) { out[i + 1] = 1; stack[sp++] = i + 1; }
    if (y > 0 && !out[i - w] && !bar[i - w]) { out[i - w] = 1; stack[sp++] = i - w; }
    if (y < h - 1 && !out[i + w] && !bar[i + w]) { out[i + w] = 1; stack[sp++] = i + w; }
  }
  return { mask: out, area, touchesEdge: edge };
}

// rotula as áreas livres (uma passada só): label por pixel, área e se toca a borda da imagem
function labelFree(block, w, h) {
  const lab = new Int32Array(w * h).fill(-1);
  const area = [];
  const edge = [];
  const st = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (block[i] || lab[i] >= 0) continue;
    const L = area.length;
    let sp = 0;
    let a = 0;
    let e = false;
    st[sp++] = i;
    lab[i] = L;
    while (sp) {
      const j = st[--sp];
      a++;
      const x = j % w;
      const y = (j - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) e = true;
      if (x > 0 && lab[j - 1] < 0 && !block[j - 1]) { lab[j - 1] = L; st[sp++] = j - 1; }
      if (x < w - 1 && lab[j + 1] < 0 && !block[j + 1]) { lab[j + 1] = L; st[sp++] = j + 1; }
      if (y > 0 && lab[j - w] < 0 && !block[j - w]) { lab[j - w] = L; st[sp++] = j - w; }
      if (y < h - 1 && lab[j + w] < 0 && !block[j + w]) { lab[j + w] = L; st[sp++] = j + w; }
    }
    area.push(a);
    edge.push(e);
  }
  return { lab, area, edge };
}

// todas as áreas livres; devolve as "salas" (fechadas, nem minúsculas nem gigantes)
export function autoRooms(bar, w, h, ppgW) {
  const { lab, area, edge } = labelFree(bar, w, h);
  const minA = ppgW * ppgW * 2; // pelo menos ~2 quadrados
  const maxA = w * h * 0.3;
  const ok = area.map((a, i) => !edge[i] && a >= minA && a <= maxA);
  const M = new Uint8Array(w * h);
  let total = 0;
  for (let i = 0; i < M.length; i++) if (lab[i] >= 0 && ok[lab[i]]) M[i] = 1;
  ok.forEach((v, i) => v && (total += area[i]));
  return { mask: M, rooms: ok.filter(Boolean).length, area: total };
}

// contraste automático: o que fecha mais área de sala
export function autoThreshold(P, ppgW) {
  const res = [];
  for (const thr of [65, 80, 95, 110, 125, 140, 155]) {
    const B = buildBarrier(P, thr, ppgW);
    res.push({ thr, rooms: autoRooms(B.bar, P.w, P.h, ppgW).rooms });
  }
  const max = Math.max(...res.map((r) => r.rooms));
  if (max <= 0) return defaultThreshold(P);
  // o "joelho": o menor contraste em que já aparecem quase todas as salas. Acima disso, rachaduras e
  // texturas do chão começam a virar "parede" e as bordas ficam serrilhadas e para dentro da sala.
  return res.find((r) => r.rooms >= max * 0.8).thr;
}

// fecha buracos pequenos dentro da área (estalagmites, entulho, setas, móveis)
export function fillHoles(M, w, h, maxArea) {
  const { lab, area, edge } = labelFree(M, w, h);
  const out = M.slice();
  for (let i = 0; i < out.length; i++) {
    const L = lab[i];
    if (L >= 0 && !edge[L] && area[L] <= maxArea) out[i] = 1;
  }
  return out;
}

// contornos da área (cantos dos pixels), cada um um laço fechado
function traceLoops(M, w, h) {
  const W1 = w + 1;
  const next = new Map();
  const add = (x0, y0, x1, y1) => {
    const k = y0 * W1 + x0;
    const v = y1 * W1 + x1;
    const l = next.get(k);
    if (l) l.push(v);
    else next.set(k, [v]);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!M[y * w + x]) continue;
      if (y === 0 || !M[(y - 1) * w + x]) add(x, y, x + 1, y);
      if (x === w - 1 || !M[y * w + x + 1]) add(x + 1, y, x + 1, y + 1);
      if (y === h - 1 || !M[(y + 1) * w + x]) add(x + 1, y + 1, x, y + 1);
      if (x === 0 || !M[y * w + x - 1]) add(x, y + 1, x, y);
    }
  }
  const loops = [];
  for (const start of next.keys()) {
    let l = next.get(start);
    while (l && l.length) {
      const pts = [];
      let k = start;
      let guard = 0;
      do {
        pts.push([k % W1, Math.floor(k / W1)]);
        const lst = next.get(k);
        if (!lst || !lst.length) break;
        const v = lst.pop();
        k = v;
      } while (k !== start && guard++ < 5e6);
      if (pts.length >= 24) loops.push(pts); // ignora farelos
      l = next.get(start);
    }
  }
  return loops;
}

// Douglas-Peucker numa linha aberta
function simplify(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const L = Math.hypot(dx, dy) || 1;
    let best = -1;
    let bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / L;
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
  return pts.filter((_, i) => keep[i]);
}

// manchas vermelhas (portas): orientação pelo eixo principal dos pixels
function redBlobs(redMask, w, h, minArea, margin = 3) {
  const seen = new Uint8Array(w * h);
  const blobs = [];
  const st = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!redMask[i] || seen[i]) continue;
    let sp = 0;
    st[sp++] = i;
    seen[i] = 1;
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    const px = [];
    while (sp) {
      const j = st[--sp];
      const x = j % w;
      const y = (j - x) / w;
      n++;
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
      px.push(x, y);
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      for (const k of [j - 1, j + 1, j - w, j + w]) {
        if (k < 0 || k >= w * h || seen[k] || !redMask[k]) continue;
        if (Math.abs((k % w) - x) > 1) continue;
        seen[k] = 1;
        st[sp++] = k;
      }
    }
    if (n < minArea) continue;
    const mx = sx / n;
    const my = sy / n;
    const cxx = sxx / n - mx * mx;
    const cyy = syy / n - my * my;
    const cxy = sxy / n - mx * my;
    const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    let tmin = Infinity;
    let tmax = -Infinity;
    let wmax = 0;
    for (let k = 0; k < px.length; k += 2) {
      const t = (px[k] - mx) * ux + (px[k + 1] - my) * uy;
      const q = Math.abs(-(px[k] - mx) * uy + (px[k + 1] - my) * ux);
      if (t < tmin) tmin = t;
      if (t > tmax) tmax = t;
      if (q > wmax) wmax = q;
    }
    // porta é comprida e fina (e não muito grande)
    if (tmax - tmin < wmax * 2.2) continue;
    // a porta passa um pouco das pontas para não deixar fresta entre ela e a parede
    const ext = margin * 0.6;
    blobs.push({ ax: mx + ux * (tmin - ext), ay: my + uy * (tmin - ext), bx: mx + ux * (tmax + 1 + ext), by: my + uy * (tmax + 1 + ext), x0: x0 - margin, y0: y0 - margin, x1: x1 + margin, y1: y1 + margin });
  }
  return blobs;
}

/**
 * Transforma a área de chão em paredes (e portas vermelhas na borda em portas).
 * Devolve [{x1,y1,x2,y2,t}] em quadrados da imagem.
 */
export function maskToWalls(M, P, redMask, ppgImg, opts = {}) {
  const { w, h, s } = P;
  // filtros no tamanho do quadrado DESENHADO no mapa (cellPx); a saída é em quadrados de 1,5 m (ppgImg)
  const ppgW = (opts.cellPx || ppgImg) * s;
  // suaviza a área (tira serrilhado e farelos da textura) e fecha buracos pequenos
  const k = Math.max(1, Math.round(ppgW * 0.12));
  const smooth = morph(morph(morph(morph(M, w, h, k, false), w, h, k, true), w, h, k, true), w, h, k, false);
  const filled = opts.keepSmall ? smooth : fillHoles(smooth, w, h, ppgW * ppgW * 6);
  // laços curtos (menos de ~2 quadrados de contorno) são farelos: ficam de fora
  const loops = traceLoops(filled, w, h).filter((l) => l.length >= ppgW * 2);
  const blobs = redMask ? redBlobs(redMask, w, h, Math.max(6, ppgW * ppgW * 0.04), Math.max(4, Math.round(ppgW * 0.2))) : [];
  const inBlob = (x, y) => blobs.findIndex((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
  const used = new Set();
  const out = [];
  const eps = Math.max(2, ppgW * 0.2);
  const ppgYImg = opts.ppgY || ppgImg; // grade retangular: altura do quadrado diferente da largura
  const conv = (v) => Math.round((v / s / ppgImg) * 100) / 100;
  const convY = (v) => Math.round((v / s / ppgYImg) * 100) / 100;
  const pushRun = (run) => {
    // laço fechado (começa e termina no mesmo ponto): divide no ponto mais distante antes de simplificar
    let sp;
    const [fx, fy] = run[0];
    const [lx, ly] = run[run.length - 1];
    if (fx === lx && fy === ly && run.length > 3) {
      let far = 1;
      let fd = -1;
      for (let i = 1; i < run.length - 1; i++) {
        const d = (run[i][0] - fx) ** 2 + (run[i][1] - fy) ** 2;
        if (d > fd) {
          fd = d;
          far = i;
        }
      }
      sp = simplify(run.slice(0, far + 1), eps).concat(simplify(run.slice(far), eps).slice(1));
    } else sp = simplify(run, eps);
    for (let i = 0; i + 1 < sp.length; i++) {
      const [ax, ay] = sp[i];
      const [bx, by] = sp[i + 1];
      if (Math.hypot(bx - ax, by - ay) < 1) continue;
      out.push({ x1: conv(ax), y1: convY(ay), x2: conv(bx), y2: convY(by), t: 'wall' });
    }
  };
  for (const loop of loops) {
    const closed = loop.concat([loop[0]]);
    // separa os trechos que passam por uma porta
    let run = [];
    for (const p of closed) {
      const b = blobs.length ? inBlob(p[0], p[1]) : -1;
      if (b >= 0) {
        used.add(b);
        if (run.length > 1) pushRun(run);
        run = [];
      } else run.push(p);
    }
    if (run.length > 1) pushRun(run);
  }
  for (const i of used) {
    const b = blobs[i];
    out.push({ x1: conv(b.ax), y1: convY(b.ay), x2: conv(b.bx), y2: convY(b.by), t: 'door', open: false });
  }
  // emenda os trechos em cadeias e simplifica de novo (bem menos paredes = mesa leve)
  // fecha as frestas (pontas soltas e portas que não encostam na parede) e devolve sem ids
  const cell = (opts.cellPx || ppgImg) / ppgImg; // quadrado do mapa em quadrados de 1,5 m
  return closeGaps(simplifyWalls(out, opts.tol || 0.35), 0.5 * cell).map(({ id, ...w }) => w);
}

// tamanho do quadrado da grade desenhada no mapa (autocorrelação das linhas), em pixels da imagem; null se não achar
export function detectGrid(P) {
  const { w, h, s, lum } = P;
  const prof = (horiz) => {
    const n = horiz ? w : h;
    const a = new Float64Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[horiz ? x : y] += 255 - lum[y * w + x];
    // passa-alta: tira a média local, sobra o "pico" das linhas
    const hp = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let c = 0;
      for (let k = Math.max(0, i - 6); k <= Math.min(n - 1, i + 6); k++) {
        sum += a[k];
        c++;
      }
      hp[i] = a[i] - sum / c;
    }
    return hp;
  };
  const best = (hp) => {
    const n = hp.length;
    const lo = Math.max(8, Math.round(15 * s));
    const hi = Math.min(Math.floor(n / 3), Math.round(260 * s));
    const sc = [];
    let e0 = 0;
    for (let i = 0; i < n; i++) e0 += hp[i] * hp[i];
    for (let L = lo; L <= hi; L++) {
      let c = 0;
      for (let i = 0; i + L < n; i++) c += hp[i] * hp[i + L];
      sc.push([L, c / (e0 || 1)]);
    }
    const max = Math.max(...sc.map((x) => x[1]));
    if (max < 0.08) return null;
    // o menor período com pico forte (evita escolher 2x, 3x o quadrado)
    for (let i = 1; i < sc.length - 1; i++) if (sc[i][1] >= max * 0.8 && sc[i][1] >= sc[i - 1][1] && sc[i][1] >= sc[i + 1][1]) return sc[i][0];
    return null;
  };
  const a = best(prof(true));
  const b = best(prof(false));
  const L = a && b ? (Math.abs(a - b) <= 2 ? (a + b) / 2 : Math.min(a, b)) : a || b;
  return L ? Math.round((L / s) * 10) / 10 : null;
}
