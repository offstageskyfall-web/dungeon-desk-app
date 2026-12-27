// Grade do mapa: "Medir quadrado" (o Mestre arrasta sobre um quadrado desenhado na imagem) e o ímã dos tokens.
// Coordenadas: o mundo da mesa tem `gs` px por quadrado de 1,5 m; a imagem do mapa é desenhada com
// `scale` na largura e `scale * aspect` na altura; `gridOff` é onde a malha começa, em fração de quadrado.

const r4 = (v) => Math.round(v * 10000) / 10000;
const frac = (v) => r4(v - Math.floor(v));

/**
 * A partir do retângulo medido (px do mundo) e de quantos quadrados ele cobre, calcula a nova escala do mapa,
 * a proporção (grade que não é quadrada) e o início da malha, para cada quadrado do mapa valer `gs`.
 * @returns {{ mapScale:number, mapAspect:number, gridOff:{x:number,y:number}, square:boolean }}
 */
export function gridFromMeasure(rect, nx, ny, gs, scale = 1, aspect = 1) {
  const left = Math.min(rect.x0, rect.x1);
  const top = Math.min(rect.y0, rect.y1);
  const w = Math.abs(rect.x1 - rect.x0) / Math.max(1, nx); // tamanho atual de um quadrado do mapa, no mundo
  const h = Math.abs(rect.y1 - rect.y0) / Math.max(1, ny);
  // medida quase quadrada (arrastar à mão nunca é exato): usa a média nos dois sentidos
  const square = Math.abs(w - h) / Math.max(w, h) < 0.06;
  const sq = (w + h) / 2;
  const kx = gs / (square ? sq : w);
  const ky = gs / (square ? sq : h);
  return {
    mapScale: r4(scale * kx),
    mapAspect: r4(aspect * (ky / kx)),
    // o canto medido é um cruzamento da grade; depois de reescalar, ele fica em left*kx, top*ky
    gridOff: { x: frac((left * kx) / gs), y: frac((top * ky) / gs) },
    square
  };
}

/** Ímã: posição (canto do token, em quadrados) encaixada na grade. Centro no meio do quadrado; tamanho par, no canto. */
export function snapTokenPos(x, y, size = 1, gridOff = null) {
  const o = gridOff || { x: 0, y: 0 };
  const half = size / 2;
  const even = Number.isInteger(size) && size % 2 === 0;
  const fit = (c, g) => (even ? Math.round(c - g) + g : Math.floor(c - g) + 0.5 + g);
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return { x: r3(fit(x + half, o.x) - half), y: r3(fit(y + half, o.y) - half) };
}

// ---------- Refinar a medida pela própria imagem ----------
// Medir à mão um quadrado sempre erra 1–2 px, e o erro se acumula: certo onde mediu, torto do outro lado do mapa.
// Aqui a medida do Mestre vira só o ponto de partida: somamos as bordas de cada coluna/linha da imagem e procuramos,
// perto do tamanho medido (±12%), o período que mais se repete no mapa inteiro (as linhas da grade desenhada).
// Se a textura também se repete (ex.: tijolos com meio quadrado), o canto medido escolhe qual linha é a da grade.

// tira a "tendência" do perfil (áreas mais claras ou escuras): valor menos a média móvel centrada
function highpass(p, win) {
  const n = p.length;
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + p[i];
  const h = Math.max(1, Math.floor(win / 2));
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - h);
    const b = Math.min(n, i + h + 1);
    out[i] = Math.max(0, p[i] - (pre[b] - pre[a]) / (b - a));
  }
  // suaviza (as duas bordas de uma linha grossa viram um pico só)
  for (let pass = 0; pass < 2; pass++) {
    let prev = out[0];
    for (let i = 1; i < n - 1; i++) {
      const cur = out[i];
      out[i] = (prev + 2 * cur + out[i + 1]) / 4;
      prev = cur;
    }
  }
  return out;
}

// melhor período perto de p0 e a fase (posição de uma linha da grade) mais perto de c0
function fitAxis(prof, p0, c0) {
  const n = prof.length;
  let best = null;
  const tryP = (P) => {
    const B = Math.max(12, Math.round(P * 1.5));
    const hist = new Float64Array(B);
    for (let i = 0; i < n; i++) {
      const ph = (i % P) / P;
      hist[Math.min(B - 1, Math.floor(ph * B))] += prof[i];
    }
    let mx = 0;
    let sum = 0;
    for (let b = 0; b < B; b++) {
      sum += hist[b];
      if (hist[b] > mx) mx = hist[b];
    }
    const mean = sum / B || 1e-9;
    return { P, B, hist, peak: mx / mean };
  };
  const lo = p0 * 0.88;
  const hi = p0 * 1.12;
  for (let P = lo; P <= hi; P += Math.max(0.02, p0 / 2500)) {
    const r = tryP(P);
    if (!best || r.peak > best.peak) best = r;
  }
  if (!best) return null;
  // refino fino em volta do melhor
  const step = Math.max(0.02, p0 / 2500);
  for (let P = best.P - step; P <= best.P + step; P += step / 10) {
    const r = tryP(P);
    if (r.peak > best.peak) best = r;
  }
  const { P, B, hist } = best;
  // fase: entre os picos claros (≥ 35% do maior e bem acima da média), o mais perto do canto que o Mestre marcou.
  // A linha da grade pode ser mais fraca que a textura (tijolos, lajotas); o canto medido decide qual é a da grade.
  let mx = 0;
  let tot = 0;
  for (let b = 0; b < B; b++) {
    mx = Math.max(mx, hist[b]);
    tot += hist[b];
  }
  const avg = tot / B;
  const userPh = (((c0 % P) + P) % P) / P;
  let pick = -1;
  let pickD = Infinity;
  for (let b = 0; b < B; b++) {
    const isPeak = hist[b] >= Math.max(mx * 0.35, avg * 1.5) && hist[b] >= hist[(b + B - 1) % B] && hist[b] >= hist[(b + 1) % B];
    if (!isPeak) continue;
    const ph = (b + 0.5) / B;
    let d = Math.abs(ph - userPh);
    d = Math.min(d, 1 - d);
    if (d < pickD) {
      pickD = d;
      pick = b;
    }
  }
  if (pick < 0 || pickD > 0.18) {
    // nenhuma linha detectada perto do canto marcado (grade fraca sob uma textura forte): o tamanho do quadrado
    // continua o detectado (é o que evita o erro acumulado) e a posição fica a do clique do Mestre
    return { P, phase: ((c0 % P) + P) % P, peak: best.peak, userDist: 0, fromUser: true };
  }
  // centro do pico: média ponderada (circular) dos bins em volta, acima da média (linhas grossas ou borradas)
  const win = Math.max(1, Math.round(B * 0.12));
  let sw = 0;
  let sx = 0;
  for (let o = -win; o <= win; o++) {
    const w = Math.max(0, hist[(pick + o + B) % B] - avg);
    sw += w;
    sx += w * o;
  }
  const off = sw ? sx / sw : 0;
  const phase = ((((pick + 0.5 + off) / B) % 1) + 1) % 1 * P;
  return { P, phase, peak: best.peak, userDist: pickD };
}

/**
 * Refina o retângulo medido usando a imagem do mapa. Devolve null se não achar uma grade confiável
 * (aí vale a medida à mão). rect em px do mundo; a imagem é desenhada com `scale` (largura) e `scale*aspect` (altura).
 * @returns {{ rect:{x0,y0,x1,y1}, nx:number, ny:number, confidence:number } | null}
 */
export function refineMeasure(img, rect, nx, ny, scale = 1, aspect = 1) {
  try {
    const iw = img && img.naturalWidth;
    const ih = img && img.naturalHeight;
    if (!iw || !ih) return null;
    const ds = Math.min(1, 2400 / Math.max(iw, ih));
    const W = Math.max(2, Math.round(iw * ds));
    const H = Math.max(2, Math.round(ih * ds));
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    const gray = new Float32Array(W * H);
    for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114;
    // perfis de borda
    const pxRaw = new Float64Array(W);
    const pyRaw = new Float64Array(H);
    for (let y = 0; y < H - 1; y++) {
      const r = y * W;
      for (let x = 0; x < W - 1; x++) {
        const v = gray[r + x];
        pxRaw[x] += Math.abs(gray[r + x + 1] - v);
        pyRaw[y] += Math.abs(gray[r + W + x] - v);
      }
    }
    // medida do Mestre na imagem reduzida
    const sy = scale * aspect;
    const p0x = (Math.abs(rect.x1 - rect.x0) / Math.max(1, nx) / scale) * ds;
    const p0y = (Math.abs(rect.y1 - rect.y0) / Math.max(1, ny) / sy) * ds;
    if (p0x < 6 || p0y < 6) return null; // quadrado pequeno demais na imagem para achar as linhas
    const c0x = (Math.min(rect.x0, rect.x1) / scale) * ds;
    const c0y = (Math.min(rect.y0, rect.y1) / sy) * ds;
    const fx = fitAxis(highpass(pxRaw, Math.round(p0x * 2)), p0x, c0x);
    const fy = fitAxis(highpass(pyRaw, Math.round(p0y * 2)), p0y, c0y);
    if (!fx || !fy) return null;
    // confiança: o pico da grade tem que se destacar e cair perto do canto medido
    const confidence = Math.min(fx.peak, fy.peak);
    if (confidence < 1.6) return null;
    // linha da grade mais perto do canto medido; um retângulo de 1 quadrado exato, de volta em px do mundo
    const kx = Math.round((c0x - fx.phase) / fx.P);
    const ky = Math.round((c0y - fy.phase) / fy.P);
    const left = (fx.phase + kx * fx.P) / ds;
    const top = (fy.phase + ky * fy.P) / ds;
    const Px = fx.P / ds;
    const Py = fy.P / ds;
    return {
      rect: { x0: left * scale, y0: top * sy, x1: (left + Px) * scale, y1: (top + Py) * sy },
      nx: 1,
      ny: 1,
      confidence: Math.round(confidence * 100) / 100
    };
  } catch {
    return null; // imagem de outro site (sem permissão de leitura), vídeo etc.
  }
}
