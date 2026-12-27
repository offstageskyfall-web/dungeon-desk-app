// Névoa dinâmica: visão de cada token bloqueada por paredes, luz em cenários escuros, visão no escuro
// e áreas exploradas. Toda a geometria é em pixels do mundo; as paredes são guardadas em quadrados.
//
// Parede: { id, x1, y1, x2, y2, t: 'wall'|'door'|'window', open, locked, one }
//   t='door': bloqueia visão e passagem quando fechada • t='window': deixa ver, não deixa passar
//   one = 0 (dos dois lados) | 1 | -1: só bloqueia a visão de quem está de um lado (o sinal escolhe o lado)
// Token: vision { on, range (m, 0 = ilimitado), dv (visão no escuro, m), cone (graus, 0 = em volta), shared }
//        light { bright (m), dim (m, raio total) }
// Cena:  table.dyn { on, explored, dark, playersDoors, gmPass }

export const M_PER_SQ = 1.5;
const EPS = 1e-4;

export const dynOf = (table) => Object.assign({ on: false, explored: true, dark: false, playersDoors: true, gmPass: true }, (table && table.dyn) || {});

// tokens de personagem enxergam por padrão; os demais só se a visão for ligada
export function visionOf(t) {
  const v = t.vision || {};
  const on = v.on !== undefined ? !!v.on : !!(t.owner || t.characterId);
  return { on, range: Number(v.range) || 0, dv: Number(v.dv) || 0, cone: Number(v.cone) || 0, shared: !!v.shared };
}
export const lightOf = (t) => {
  const l = t.light || {};
  const dim = Math.max(Number(l.dim) || 0, Number(l.bright) || 0);
  return dim > 0 ? { bright: Math.min(Number(l.bright) || 0, dim), dim, color: /^#[0-9a-f]{6}$/i.test(l.color || '') ? l.color : null, flicker: !!l.flicker } : null;
};

// ---------- segmentos ----------
// Cache por lista de paredes: a lista muda de identidade sempre que as paredes mudam (vem nova do servidor).
const segCache = new WeakMap();
function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
// ---------- camadas de mapa (andares) ----------
// Cada parede pode pertencer a uma camada (w.layer = id do mapa). Só valem as paredes das camadas visíveis.
// Paredes sem camada (de antes desta versão, ou mesa com um mapa só) valem em todas.
// Porta/janela desenhada por cima de uma parede: corta o trecho da parede que ela cobre
// (senão a porta aberta continua bloqueada pela parede de baixo). Unidades: quadrados.
export function addOpening(walls, seg, newId) {
  if (!seg || (seg.t !== 'door' && seg.t !== 'window')) return [...walls, seg];
  const EPS = 0.08;
  const out = [];
  for (const w of walls) {
    if (w.t === 'door' || (w.layer && seg.layer && w.layer !== seg.layer)) {
      out.push(w);
      continue;
    }
    const dx = w.x2 - w.x1;
    const dy = w.y2 - w.y1;
    const L = Math.hypot(dx, dy);
    if (L < 1e-6) {
      out.push(w);
      continue;
    }
    // os dois pontos da abertura precisam estar sobre a reta da parede
    const off = (x, y) => Math.abs((x - w.x1) * dy - (y - w.y1) * dx) / L;
    if (off(seg.x1, seg.y1) > EPS || off(seg.x2, seg.y2) > EPS) {
      out.push(w);
      continue;
    }
    const tp = (x, y) => ((x - w.x1) * dx + (y - w.y1) * dy) / (L * L);
    const lo = Math.max(0, Math.min(tp(seg.x1, seg.y1), tp(seg.x2, seg.y2)));
    const hi = Math.min(1, Math.max(tp(seg.x1, seg.y1), tp(seg.x2, seg.y2)));
    if ((hi - lo) * L < EPS) {
      out.push(w);
      continue;
    }
    const at = (k) => ({ x: Math.round((w.x1 + dx * k) * 100) / 100, y: Math.round((w.y1 + dy * k) * 100) / 100 });
    if (lo * L > EPS) {
      const b = at(lo);
      out.push(Object.assign({}, w, { id: newId(), x2: b.x, y2: b.y }));
    }
    if ((1 - hi) * L > EPS) {
      const a = at(hi);
      out.push(Object.assign({}, w, { id: newId(), x1: a.x, y1: a.y }));
    }
  }
  out.push(seg);
  return out;
}

const awCache = new WeakMap();
export function hiddenLayers(table) {
  const maps = Array.isArray(table && table.maps) ? table.maps : [];
  return new Set(maps.filter((m) => m.visible === false).map((m) => m.id));
}
export function activeWalls(table) {
  const walls = (table && table.walls) || [];
  const maps = Array.isArray(table && table.maps) ? table.maps : [];
  if (maps.length < 2 || !walls.length) return walls;
  const hidden = maps.filter((m) => m.visible === false).map((m) => m.id);
  const sig = hidden.join(',');
  const c = awCache.get(walls);
  if (c && c.sig === sig) return c.list;
  const hs = new Set(hidden);
  const list = hs.size ? walls.filter((w) => !w.layer || !hs.has(w.layer)) : walls;
  awCache.set(walls, { sig, list });
  return list;
}
// personagens dos jogadores não somem com a camada: eles acompanham o andar que estiver à mostra
export const isPCToken = (t) => !!(t && (t.characterId || t.owner));

export function wallSegs(walls, gs) {
  if (!walls || !walls.length) {
    const e = [];
    e.key = '0';
    return e;
  }
  const c = segCache.get(walls);
  if (c && c.gs === gs) return c.segs;
  // portas/janelas desenhadas por cima de uma parede (mapas antigos): a parede de baixo não vale no trecho delas
  let eff = walls;
  const openings = walls.filter((w) => w.t === 'door' || w.t === 'window');
  if (openings.length && openings.length < walls.length) {
    eff = walls.filter((w) => w.t !== 'door' && w.t !== 'window');
    for (const o of openings) eff = addOpening(eff, o, () => 'c');
  }
  const segs = eff.map((w) => ({ w, ax: w.x1 * gs, ay: w.y1 * gs, bx: w.x2 * gs, by: w.y2 * gs }));
  segs.key = walls.length + ':' + hashStr(walls.map((w) => `${w.x1},${w.y1},${w.x2},${w.y2},${w.t},${w.open ? 1 : 0},${w.one || 0}`).join('|'));
  segCache.set(walls, { gs, segs });
  return segs;
}
const blocksSight = (w) => (w.t === 'window' ? false : w.t === 'door' ? !w.open : true);
export const blocksMove = (w) => (w.t === 'door' ? !w.open : true);

const cross = (ax, ay, bx, by) => ax * by - ay * bx;

// Polígono de visibilidade a partir de (ox, oy) até o raio R.
// Raios só para os cantos das paredes (sem repetir cantos compartilhados), com números em arrays tipados.
export function visibilityPolygon(ox, oy, R, segs, ext = 2.5) {
  // paredes que bloqueiam a visão, dentro do quadrado do raio
  const S = [];
  for (const s of segs) {
    if (!blocksSight(s.w)) continue;
    if ((s.ax > s.bx ? s.ax : s.bx) < ox - R || (s.ax < s.bx ? s.ax : s.bx) > ox + R || (s.ay > s.by ? s.ay : s.by) < oy - R || (s.ay < s.by ? s.ay : s.by) > oy + R) continue;
    if (s.w.one) {
      const side = cross(s.bx - s.ax, s.by - s.ay, ox - s.ax, oy - s.ay);
      if (Math.sign(side) !== Math.sign(s.w.one)) continue;
    }
    S.push(s);
  }
  const n = S.length + 4;
  const ax = new Float64Array(n);
  const ay = new Float64Array(n);
  const ex = new Float64Array(n);
  const ey = new Float64Array(n);
  // cada parede avança `ext` px nas duas pontas: frestas menores que isso (pontas que quase se tocam) não vazam luz
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    let dx = s.bx - s.ax;
    let dy = s.by - s.ay;
    const L = Math.hypot(dx, dy) || 1;
    const kx = (dx / L) * ext;
    const ky = (dy / L) * ext;
    ax[i] = s.ax - kx - ox;
    ay[i] = s.ay - ky - oy;
    ex[i] = dx + 2 * kx;
    ey[i] = dy + 2 * ky;
  }
  // quadrado em volta do círculo (coordenadas relativas à origem)
  const box = [[-R, -R], [R, -R], [R, R], [-R, R]];
  for (let k = 0; k < 4; k++) {
    const i = S.length + k;
    const [x0, y0] = box[k];
    const [x1, y1] = box[(k + 1) % 4];
    ax[i] = x0;
    ay[i] = y0;
    ex[i] = x1 - x0;
    ey[i] = y1 - y0;
  }
  // ângulos dos cantos (cada canto uma vez), com um raio de cada lado para passar pelas frestas
  const seen = new Set();
  const angs = [];
  const addV = (x, y) => {
    const k = Math.round(x * 2) * 1000003 + Math.round(y * 2);
    if (seen.has(k)) return;
    seen.add(k);
    const a = Math.atan2(y, x);
    // raio de cada lado do canto, a ~1 px dele (não importa a distância): passa pelas aberturas de verdade
    const d = Math.max(1e-5, Math.min(0.05, 1 / (Math.hypot(x, y) || 1)));
    angs.push(a - d, a, a + d);
  };
  for (let i = 0; i < n; i++) {
    addV(ax[i], ay[i]);
    addV(ax[i] + ex[i], ay[i] + ey[i]);
  }
  const A = Float64Array.from(angs).sort();
  const out = [];
  let last = -Infinity;
  for (let r = 0; r < A.length; r++) {
    const a = A[r];
    if (a - last < 1e-9) continue;
    last = a;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const den = dx * ey[i] - dy * ex[i];
      if (den > -1e-12 && den < 1e-12) continue;
      const fx = ax[i];
      const fy = ay[i];
      const tt = (fx * ey[i] - fy * ex[i]) / den;
      if (tt < 0 || tt >= best) continue;
      const u = (fx * dy - fy * dx) / den;
      if (u >= -1e-7 && u <= 1 + 1e-7) best = tt;
    }
    if (best === Infinity) continue;
    out.push(ox + dx * best, oy + dy * best);
  }
  // polígono menor (desenho e testes mais rápidos), sem perder cantos:
  // 1) junta pontos repetidos (os 3 raios de cada canto caem quase no mesmo lugar)
  const q = [];
  for (let i = 0; i < out.length; i += 2) {
    const n2 = q.length;
    if (n2 && Math.abs(q[n2 - 2] - out[i]) < 0.5 && Math.abs(q[n2 - 1] - out[i + 1]) < 0.5) continue;
    q.push(out[i], out[i + 1]);
  }
  if (q.length > 4 && Math.abs(q[0] - q[q.length - 2]) < 0.5 && Math.abs(q[1] - q[q.length - 1]) < 0.5) q.length -= 2;
  const m = q.length / 2;
  if (m < 4) return out;
  // 2) tira só os pontos no meio de uma reta (comparando com o último ponto MANTIDO e o próximo)
  const pts = [];
  for (let i = 0; i < m; i++) {
    const px = pts.length ? pts[pts.length - 2] : q[(m - 1) * 2];
    const py = pts.length ? pts[pts.length - 1] : q[(m - 1) * 2 + 1];
    const cx = q[i * 2];
    const cy = q[i * 2 + 1];
    const nx = q[((i + 1) % m) * 2];
    const ny = q[((i + 1) % m) * 2 + 1];
    const L = Math.hypot(nx - px, ny - py);
    if (L > 0 && Math.abs((cx - px) * (ny - py) - (cy - py) * (nx - px)) / L < 0.25) continue;
    pts.push(cx, cy);
  }
  return pts.length >= 6 ? pts : q;
}

export function pointInPoly(x, y, p) {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i];
    const yi = p[i + 1];
    const xj = p[j];
    const yj = p[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// caixa em volta do polígono (teste rápido antes do ponto-no-polígono)
function bboxOf(p) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    if (p[i] < x0) x0 = p[i];
    if (p[i] > x1) x1 = p[i];
    if (p[i + 1] < y0) y0 = p[i + 1];
    if (p[i + 1] > y1) y1 = p[i + 1];
  }
  return [x0, y0, x1, y1];
}
const inPolyFast = (x, y, p, bb) => x >= bb[0] && x <= bb[2] && y >= bb[1] && y <= bb[3] && pointInPoly(x, y, p);

// o movimento de A para B atravessa alguma parede que bloqueia passagem?
export function moveBlocked(ax, ay, bx, by, segs) {
  const dx = bx - ax;
  const dy = by - ay;
  const minx = Math.min(ax, bx);
  const maxx = Math.max(ax, bx);
  const miny = Math.min(ay, by);
  const maxy = Math.max(ay, by);
  for (const s of segs) {
    if (Math.max(s.ax, s.bx) < minx || Math.min(s.ax, s.bx) > maxx || Math.max(s.ay, s.by) < miny || Math.min(s.ay, s.by) > maxy) continue;
    if (!blocksMove(s.w)) continue;
    const ex = s.bx - s.ax;
    const ey = s.by - s.ay;
    const den = cross(dx, dy, ex, ey);
    if (Math.abs(den) < 1e-12) continue;
    const fx = s.ax - ax;
    const fy = s.ay - ay;
    const t = cross(fx, fy, ex, ey) / den;
    const u = cross(fx, fy, dx, dy) / den;
    if (t > EPS && t <= 1 && u >= 0 && u <= 1) return true;
  }
  return false;
}

// ---------- quem enxerga o quê ----------
const centerOf = (t, gs) => {
  const s = (t.size || 1) * gs;
  return { x: t.x * gs + s / 2, y: t.y * gs + s / 2, r: s / 2 };
};

/**
 * Monta as fontes de visão e de luz (com os polígonos já calculados).
 * viewers(t) decide quais tokens contam como "olhos" de quem está olhando.
 * cache: Map reaproveitado entre quadros. Se nada mudou, devolve o MESMO resultado do quadro anterior
 * (e com ele as respostas de "este token está à vista?" já calculadas).
 */
export function buildVision(table, gs, viewers, cache, worldDiag) {
  const segs = wallSegs(activeWalls(table), gs);
  const hidLy = hiddenLayers(table);
  const dark = !!(table.dyn && table.dyn.dark);
  let key = segs.key + '|' + gs + '|' + (dark ? 1 : 0) + '|' + Math.round(worldDiag);
  for (const t of table.tokens || []) {
    if (!t.light && !t.vision && !t.owner && !t.characterId) continue;
    if (t.layer && hidLy.has(t.layer) && !isPCToken(t)) continue; // luzes e olhos de um andar escondido não contam
    key += `|${t.id}:${t.x},${t.y},${t.size || 1},${t.rotation || 0},${t.owner || ''}`;
    if (t.light) key += `L${t.light.bright},${t.light.dim},${t.light.color || ''},${t.light.flicker ? 1 : 0}`;
    if (t.vision) key += `V${t.vision.on},${t.vision.range},${t.vision.dv},${t.vision.cone},${t.vision.shared}`;
  }
  if (cache.lastKey === key && cache.lastVis) return cache.lastVis;
  const poly = (k0, x, y, R) => {
    const k = `${Math.round(x)},${Math.round(y)},${Math.round(R)}|${gs}|${segs.key}`;
    let p = cache.get(k0);
    if (!p || p.k !== k) {
      const pts = visibilityPolygon(x, y, R, segs, Math.max(2, gs * 0.04));
      p = { k, pts, bb: bboxOf(pts) };
      cache.set(k0, p);
    }
    return p;
  };
  const sources = [];
  const lights = [];
  for (const t of table.tokens || []) {
    if (t.layer && hidLy.has(t.layer) && !isPCToken(t)) continue;
    const c = centerOf(t, gs);
    const L = lightOf(t);
    if (L) {
      const R = (L.dim / M_PER_SQ) * gs + c.r;
      const pp = poly('L' + t.id, c.x, c.y, R);
      lights.push({ id: t.id, x: c.x, y: c.y, R, bright: (L.bright / M_PER_SQ) * gs + c.r, pts: pp.pts, bb: pp.bb, color: L.color, flicker: L.flicker });
    }
    const v = visionOf(t);
    if (!v.on || !viewers(t, v)) continue;
    const R = v.range ? (v.range / M_PER_SQ) * gs + c.r : worldDiag;
    const pp = poly('V' + t.id, c.x, c.y, R);
    sources.push({
      id: t.id,
      x: c.x,
      y: c.y,
      R,
      soft: v.range ? Math.min(gs * 0.8, R * 0.25) : 0,
      dv: v.dv ? (v.dv / M_PER_SQ) * gs + c.r : 0,
      cone: v.cone > 0 && v.cone < 360 ? v.cone : 0,
      dir: (((Number(t.rotation) || 0) - 90) * Math.PI) / 180, // rotação 0 = olhando para cima
      pts: pp.pts,
      bb: pp.bb
    });
  }
  // limpa do cache quem saiu da mesa
  if (cache.size > (sources.length + lights.length) * 2 + 20) cache.clear();
  const vis = { sources, lights, segs, dark, tokMemo: new Map() };
  cache.lastKey = key;
  cache.lastVis = vis;
  return vis;
}

const inCone = (s, x, y) => {
  if (!s.cone) return true;
  let d = Math.atan2(y - s.y, x - s.x) - s.dir;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return Math.abs(d) <= (s.cone * Math.PI) / 360;
};
const litAt = (vis, x, y) => vis.lights.some((l) => Math.hypot(x - l.x, y - l.y) <= l.R && inPolyFast(x, y, l.pts, l.bb || bboxOf(l.pts)));

// um ponto do mundo está à vista agora?
export function pointVisible(vis, x, y) {
  for (const s of vis.sources) {
    const d = Math.hypot(x - s.x, y - s.y);
    if (d > s.R || !inCone(s, x, y) || !inPolyFast(x, y, s.pts, s.bb || (s.bb = bboxOf(s.pts)))) continue;
    if (!vis.dark || d <= s.dv || litAt(vis, x, y)) return true;
  }
  return false;
}
// token à vista: o centro ou um dos pontos na borda (tokens grandes aparecem quando metade está à vista)
export function tokenVisible(vis, t, gs) {
  const mk = `${t.id}:${t.x},${t.y},${t.size || 1}`;
  if (vis.tokMemo && vis.tokMemo.has(mk)) return vis.tokMemo.get(mk);
  const c = centerOf(t, gs);
  let ok = pointVisible(vis, c.x, c.y);
  if (!ok) {
    const k = c.r * 0.7;
    ok = [[k, 0], [-k, 0], [0, k], [0, -k]].some(([dx, dy]) => pointVisible(vis, c.x + dx, c.y + dy));
  }
  if (vis.tokMemo) vis.tokMemo.set(mk, ok);
  return ok;
}

// ---------- fechar frestas ----------
// Pontas soltas (que não encostam em nenhuma outra parede) grudam no ponto mais próximo de outra parede ou
// porta, se estiver a menos de `r` quadrados. Evita a luz vazando pelos cantos e em volta das portas.
export function closeGaps(walls, r = 0.25) {
  const list = (walls || []).map((w) => Object.assign({}, w));
  const key = (x, y) => Math.round(x * 50) + ',' + Math.round(y * 50);
  const deg = new Map();
  for (const w of list) for (const k of [key(w.x1, w.y1), key(w.x2, w.y2)]) deg.set(k, (deg.get(k) || 0) + 1);
  const near = (px, py, self) => {
    let best = null;
    let bd = r;
    for (const o of list) {
      if (o === self) continue;
      const { d, t } = distToSeg(px, py, o.x1, o.y1, o.x2, o.y2);
      if (d >= bd || d < 1e-6) continue;
      bd = d;
      // perto de uma ponta da outra parede: usa a ponta exata
      const qx = o.x1 + (o.x2 - o.x1) * t;
      const qy = o.y1 + (o.y2 - o.y1) * t;
      const e1 = Math.hypot(px - o.x1, py - o.y1);
      const e2 = Math.hypot(px - o.x2, py - o.y2);
      best = e1 < r * 0.6 && e1 <= e2 ? [o.x1, o.y1] : e2 < r * 0.6 ? [o.x2, o.y2] : [qx, qy];
    }
    return best;
  };
  const r3 = (v) => Math.round(v * 1000) / 1000;
  for (const w of list) {
    for (const end of [1, 2]) {
      const x = end === 1 ? w.x1 : w.x2;
      const y = end === 1 ? w.y1 : w.y2;
      if ((deg.get(key(x, y)) || 0) > 1) continue; // já encosta em outra
      const q = near(x, y, w);
      if (!q) continue;
      if (end === 1) {
        w.x1 = r3(q[0]);
        w.y1 = r3(q[1]);
      } else {
        w.x2 = r3(q[0]);
        w.y2 = r3(q[1]);
      }
      deg.set(key(q[0], q[1]), (deg.get(key(q[0], q[1])) || 0) + 1);
    }
  }
  return list.filter((w) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1) > 1e-3);
}

// ---------- simplificar paredes ----------
// Solda pontas próximas, emenda paredes em cadeias e simplifica cada cadeia (Douglas-Peucker com tolerância
// em quadrados). Portas, janelas e paredes de um lado ficam como estão.
export function simplifyWalls(walls, tol = 0.12) {
  const keep = [];
  const chain = [];
  for (const w of walls || []) (w.t === 'wall' && !w.one ? chain : keep).push(w);
  const q = Math.max(0.01, tol / 2);
  const verts = new Map();
  const V = (x, y) => {
    const k = Math.round(x / q) + ',' + Math.round(y / q);
    let v = verts.get(k);
    if (!v) verts.set(k, (v = { x, y, adj: [] }));
    return v;
  };
  const edges = [];
  for (const w of chain) {
    const a = V(w.x1, w.y1);
    const b = V(w.x2, w.y2);
    if (a === b) continue;
    const e = { a, b, used: false };
    edges.push(e);
    a.adj.push(e);
    b.adj.push(e);
  }
  const other = (e, v) => (e.a === v ? e.b : e.a);
  const runs = [];
  const walk = (v0, e0) => {
    const pts = [v0];
    let v = v0;
    let e = e0;
    while (e && !e.used) {
      e.used = true;
      v = other(e, v);
      pts.push(v);
      if (v.adj.length !== 2) break;
      e = v.adj.find((x) => !x.used);
    }
    runs.push(pts);
  };
  for (const v of verts.values()) if (v.adj.length !== 2) for (const e of v.adj) if (!e.used) walk(v, e);
  for (const e of edges) if (!e.used) walk(e.a, e); // laços fechados
  const dp = (pts) => {
    if (pts.length < 3) return pts;
    const keepIdx = new Uint8Array(pts.length);
    keepIdx[0] = keepIdx[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [i0, i1] = st.pop();
      const A = pts[i0];
      const B = pts[i1];
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const L = Math.hypot(dx, dy);
      let best = -1;
      let bi = -1;
      for (let i = i0 + 1; i < i1; i++) {
        const P = pts[i];
        const d = L ? Math.abs(dy * P.x - dx * P.y + B.x * A.y - B.y * A.x) / L : Math.hypot(P.x - A.x, P.y - A.y);
        if (d > best) {
          best = d;
          bi = i;
        }
      }
      if (best > tol) {
        keepIdx[bi] = 1;
        st.push([i0, bi], [bi, i1]);
      }
    }
    return pts.filter((_, i) => keepIdx[i]);
  };
  const out = keep.slice();
  const r2 = (v) => Math.round(v * 100) / 100;
  for (const pts of runs) {
    let sp;
    if (pts.length > 3 && pts[0] === pts[pts.length - 1]) {
      // laço: divide no ponto mais longe do início
      let far = 1;
      let fd = -1;
      for (let i = 1; i < pts.length - 1; i++) {
        const d = (pts[i].x - pts[0].x) ** 2 + (pts[i].y - pts[0].y) ** 2;
        if (d > fd) {
          fd = d;
          far = i;
        }
      }
      sp = dp(pts.slice(0, far + 1)).concat(dp(pts.slice(far)).slice(1));
    } else sp = dp(pts);
    for (let i = 0; i + 1 < sp.length; i++) {
      const A = sp[i];
      const B = sp[i + 1];
      if (Math.hypot(B.x - A.x, B.y - A.y) < tol * 0.5) continue;
      out.push({ id: 'w' + Math.random().toString(36).slice(2, 9), x1: r2(A.x), y1: r2(A.y), x2: r2(B.x), y2: r2(B.y), t: 'wall' });
    }
  }
  return out;
}

// ---------- pintura da área visível ----------
const scratch = new Map();
let pool = 's'; // tela e máscara de explorado têm tamanhos diferentes: cada uma com seus rascunhos
function scratchCanvas(i, w, h) {
  const key = pool + i;
  let c = scratch.get(key);
  if (!c) scratch.set(key, (c = document.createElement('canvas')));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.clearRect(0, 0, w, h);
  return { c, g };
}
const tracePoly = (g, p) => {
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) (i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]));
  g.closePath();
};
const coneClip = (g, s) => {
  if (!s.cone) return;
  const half = (s.cone * Math.PI) / 360;
  g.beginPath();
  g.moveTo(s.x, s.y);
  g.arc(s.x, s.y, s.R, s.dir - half, s.dir + half);
  g.closePath();
  g.clip();
};
const DV_ALPHA = 0.8; // visão no escuro: enxerga, mas sem a força da luz
const DIM_ALPHA = 0.6; // penumbra

// luz de cada fonte (claro até "bright", penumbra até R)
function paintLights(g, vis) {
  for (const l of vis.lights) {
    g.save();
    tracePoly(g, l.pts);
    g.clip();
    const gr = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.R);
    const kb = Math.min(0.98, l.bright / l.R);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    if (kb > 0) gr.addColorStop(kb, 'rgba(255,255,255,1)');
    gr.addColorStop(Math.min(0.99, kb + 0.02), `rgba(255,255,255,${DIM_ALPHA})`);
    gr.addColorStop(0.92, `rgba(255,255,255,${DIM_ALPHA})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(l.x - l.R, l.y - l.R, l.R * 2, l.R * 2);
    g.restore();
  }
}

/**
 * Pinta em `out` (canvas) a área visível: alfa 1 = bem visível, menor = penumbra/escuro.
 * xf = [a, b, c, d, e, f] transforma mundo → pixels de `out`.
 * greyOut (opcional): recebe a parte vista só pela visão no escuro (fica em tons de cinza).
 */
export function paintVisible(out, vis, xf, greyOut = null) {
  const W = out.width;
  const H = out.height;
  const og = out.getContext('2d');
  og.setTransform(1, 0, 0, 1, 0, 0);
  og.globalCompositeOperation = 'source-over';
  og.clearRect(0, 0, W, H);
  let gg = null;
  if (greyOut) {
    gg = greyOut.getContext('2d');
    gg.setTransform(1, 0, 0, 1, 0, 0);
    gg.globalCompositeOperation = 'source-over';
    gg.clearRect(0, 0, W, H);
  }
  if (!vis.sources.length) return;
  // luzes uma vez só (são as mesmas para todas as fontes)
  let lit = null;
  if (vis.dark) {
    lit = scratchCanvas(2, W, H);
    lit.g.setTransform(...xf);
    paintLights(lit.g, vis);
  }
  for (const s of vis.sources) {
    const A = scratchCanvas(0, W, H);
    const g = A.g;
    g.setTransform(...xf);
    g.save();
    tracePoly(g, s.pts);
    g.clip();
    coneClip(g, s);
    if (s.soft) {
      const gr = g.createRadialGradient(s.x, s.y, Math.max(0, s.R - s.soft), s.x, s.y, s.R);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
    } else g.fillStyle = '#fff';
    g.fillRect(s.x - s.R, s.y - s.R, s.R * 2, s.R * 2);
    g.restore();
    if (vis.dark) {
      // no escuro: só o que está iluminado ou ao alcance da visão no escuro
      const B = scratchCanvas(1, W, H);
      B.g.drawImage(lit.c, 0, 0);
      if (s.dv) {
        B.g.setTransform(...xf);
        B.g.globalAlpha = DV_ALPHA;
        B.g.beginPath();
        B.g.arc(s.x, s.y, s.dv, 0, Math.PI * 2);
        B.g.fillStyle = '#fff';
        B.g.fill();
        B.g.globalAlpha = 1;
        if (gg) {
          // parte vista só no escuro: cinza (visão no escuro não enxerga cores)
          const C = scratchCanvas(3, W, H);
          C.g.setTransform(...xf);
          C.g.beginPath();
          C.g.arc(s.x, s.y, s.dv, 0, Math.PI * 2);
          C.g.fillStyle = '#fff';
          C.g.fill();
          C.g.setTransform(1, 0, 0, 1, 0, 0);
          C.g.globalCompositeOperation = 'destination-in';
          C.g.drawImage(A.c, 0, 0);
          C.g.globalCompositeOperation = 'destination-out';
          C.g.drawImage(lit.c, 0, 0);
          gg.drawImage(C.c, 0, 0);
        }
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(B.c, 0, 0);
      g.globalCompositeOperation = 'source-over';
    }
    og.drawImage(A.c, 0, 0);
  }
}

// ---------- área explorada (o que já foi visto continua à mostra, mais escuro) ----------
export const EXPLORE_CELL = 6;
export class Explored {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ver = 0;
    this.worldW = 0;
    this.worldH = 0;
  }
  ensure(worldW, worldH) {
    const w = Math.max(1, Math.ceil(worldW / EXPLORE_CELL));
    const h = Math.max(1, Math.ceil(worldH / EXPLORE_CELL));
    if (this.canvas.width >= w && this.canvas.height >= h) return;
    const old = this.canvas;
    const c = document.createElement('canvas');
    c.width = Math.max(w, old.width);
    c.height = Math.max(h, old.height);
    c.getContext('2d').drawImage(old, 0, 0);
    this.canvas = c;
    this.worldW = c.width * EXPLORE_CELL;
    this.worldH = c.height * EXPLORE_CELL;
  }
  clear() {
    this.canvas.getContext('2d').clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ver++;
  }
  // soma a área visível de agora
  add(vis, worldW, worldH) {
    this.ensure(worldW, worldH);
    pool = 'e';
    const tmp = scratchCanvas(4, this.canvas.width, this.canvas.height).c;
    paintVisible(tmp, vis, [1 / EXPLORE_CELL, 0, 0, 1 / EXPLORE_CELL, 0, 0]);
    pool = 's';
    const g = this.canvas.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.drawImage(tmp, 0, 0);
    this.ver++;
  }
  // junta uma máscara salva (PNG) com a local
  async merge(data) {
    if (!data || !data.mask) return;
    const img = await new Promise((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = data.mask;
    });
    if (!img) return;
    this.ensure(img.width * EXPLORE_CELL, img.height * EXPLORE_CELL);
    this.canvas.getContext('2d').drawImage(img, 0, 0);
    this.ver++;
  }
  toJSON() {
    return { cell: EXPLORE_CELL, w: this.canvas.width, h: this.canvas.height, mask: this.canvas.toDataURL('image/png') };
  }
}

// ---------- paredes a partir de quadrados pintados (pincel de sala) ----------
// cells: Set de "cx,cy". Devolve paredes em volta da área, emendando as que estão na mesma linha.
export function wallsAroundCells(cells) {
  const has = (x, y) => cells.has(x + ',' + y);
  const hEdges = new Map(); // y -> [x...] (aresta de (x,y) a (x+1,y))
  const vEdges = new Map(); // x -> [y...]
  for (const k of cells) {
    const [x, y] = k.split(',').map(Number);
    if (!has(x, y - 1)) push(hEdges, y, x);
    if (!has(x, y + 1)) push(hEdges, y + 1, x);
    if (!has(x - 1, y)) push(vEdges, x, y);
    if (!has(x + 1, y)) push(vEdges, x + 1, y);
  }
  const out = [];
  for (const [y, xs] of hEdges) runs(xs).forEach(([a, b]) => out.push({ x1: a, y1: y, x2: b + 1, y2: y }));
  for (const [x, ys] of vEdges) runs(ys).forEach(([a, b]) => out.push({ x1: x, y1: a, x2: x, y2: b + 1 }));
  return out;
}
function push(m, k, v) {
  if (!m.has(k)) m.set(k, []);
  m.get(k).push(v);
}
function runs(list) {
  const s = [...new Set(list)].sort((a, b) => a - b);
  const out = [];
  let a = s[0];
  let p = s[0];
  for (let i = 1; i <= s.length; i++) {
    if (i < s.length && s[i] === p + 1) {
      p = s[i];
      continue;
    }
    out.push([a, p]);
    a = p = s[i];
  }
  return out;
}

// distância de um ponto a um segmento (para escolher a parede sob o mouse)
export function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return { d: Math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t };
}
