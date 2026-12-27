// Clima sobre o mapa: chuva, tempestade, granizo, neve, nevasca, cinzas, neblina, tempestade de areia, folhas ao vento,
// vaga-lumes e brasas, desenhados na tela em partículas (leve e sem imagens). Cada clima tem camadas de profundidade
// (perto, meio, longe), vento com rajadas e um tom de cor por cima da cena. Coordenadas em pixels do canvas.
// Personalizável: intensidade (quantidade), vento (força e lado), velocidade, cor das partículas, tom da cena e raios.
export const WEATHER = [
  ['', 'Nenhum'],
  ['rain', 'Chuva'],
  ['storm', 'Chuva forte'],
  ['hail', 'Granizo'],
  ['snow', 'Neve'],
  ['blizzard', 'Nevasca'],
  ['ash', 'Cinzas caindo'],
  ['fog', 'Neblina'],
  ['sand', 'Tempestade de areia'],
  ['leaves', 'Folhas ao vento'],
  ['fireflies', 'Vaga-lumes'],
  ['embers', 'Brasas']
];
export const WEATHER_TYPES = WEATHER.map((w) => w[0]).filter(Boolean);
// cor padrão das partículas de cada clima (para o seletor de cor começar nela)
export const WEATHER_COLOR = { rain: '#bcd2ea', storm: '#bcd2ea', hail: '#f2f6fb', snow: '#ffffff', blizzard: '#ffffff', ash: '#8a8682', fog: '#e2e6ec', sand: '#c89b5e', leaves: '#d0701e', fireflies: '#c6ff7a', embers: '#ffaa46' };
const RAINY = ['rain', 'storm', 'hail'];
const SNOWY = ['snow', 'blizzard', 'ash'];
// normaliza as opções do clima (valores fora da faixa voltam ao padrão)
export function wxOpts(w) {
  const n = (v, lo, hi, d) => (v === undefined || v === null || v === '' || !Number.isFinite(+v) ? d : Math.max(lo, Math.min(hi, +v)));
  const o = w || {};
  return {
    intensity: n(o.intensity, 0.2, 2.5, 1),
    wind: n(o.wind, -2, 2, 1),
    speed: n(o.speed, 0.25, 2.5, 1),
    tint: n(o.tint, 0, 2, 1),
    color: /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color.toLowerCase() : '',
    lightning: typeof o.lightning === 'boolean' ? o.lightning : o.type === 'storm'
  };
}
const rgbOf = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

const rnd = Math.random;
const TAU = Math.PI * 2;

// sprite redondo e macio (floco, brasa, brilho), desenhado uma vez e reaproveitado com drawImage
function softSprite(color, size = 64, core = 0.35) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, color);
  gr.addColorStop(core, color);
  gr.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}

// ruído suave em ladrilho (para a neblina)
function noiseTile(S, seed, rgb = [226, 230, 236]) {
  const N = 16;
  const grid = [];
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N * N; i++) grid.push(r());
  const at = (x, y) => grid[((y % N + N) % N) * N + ((x % N + N) % N)];
  const sm = (t) => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = sm(x - xi);
    const ty = sm(y - yi);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * tx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * tx;
    return a + (b - a) * ty;
  };
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      let v = 0;
      let amp = 0.55;
      let f = N / S;
      for (let o = 0; o < 4; o++) {
        // as oitavas usam múltiplos de N para continuar emendando no ladrilho
        v += noise(i * f + o * 3.7, j * f + o * 5.3) * amp;
        amp *= 0.5;
        f *= 2;
      }
      const a = Math.max(0, Math.min(1, (v - 0.38) * 1.9));
      const p = (j * S + i) * 4;
      img.data[p] = rgb[0];
      img.data[p + 1] = rgb[1];
      img.data[p + 2] = rgb[2];
      img.data[p + 3] = Math.round(a * a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// raio: linha quebrada com galhos, do alto até um ponto da tela
function boltPath(x0, y0, x1, y1, rough, depth = 0) {
  const pts = [[x0, y0]];
  const n = 14;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    pts.push([x0 + (x1 - x0) * t + (rnd() - 0.5) * rough, y0 + (y1 - y0) * t + (rnd() - 0.5) * rough * 0.3]);
  }
  pts.push([x1, y1]);
  const out = [{ pts, w: depth ? 1 : 2.2 }];
  if (depth < 2) {
    for (let k = 0; k < 3; k++) {
      if (rnd() < 0.6) {
        const [bx, by] = pts[2 + Math.floor(rnd() * (n - 5))];
        const ang = (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.6);
        const len = Math.hypot(x1 - x0, y1 - y0) * (0.2 + rnd() * 0.25);
        out.push(...boltPath(bx, by, bx + Math.sin(ang) * len, by + Math.cos(ang) * len, rough * 0.6, depth + 1).map((b) => ({ pts: b.pts, w: b.w * 0.7 })));
      }
    }
  }
  return out;
}

export class Weather {
  // degradê de tela cheia guardado por tamanho (criar um a cada quadro custa caro)
  grad(ctx, key, W, H, make) {
    const k = key + '|' + W + 'x' + H;
    if (!this.grads) this.grads = new Map();
    if (!this.grads.has(k)) {
      if (this.grads.size > 12) this.grads.clear();
      this.grads.set(k, make());
    }
    return this.grads.get(k);
  }
  constructor() {
    this.type = '';
    this.opt = null;
    this.o = wxOpts(null);
    this.parts = [];
    this.splashes = [];
    this.last = 0;
    this.t = 0;
    this.sprites = new Map();
    this.light = false; // efeitos leves: metade das partículas
  }
  set(type, W, H, dpr = 1) {
    // `made` = clima (e intensidade) para o qual as partículas foram criadas
    const key = (type || '') + '|' + this.o.intensity + '|' + (this.light ? 1 : 0);
    if (key === this.made && this.W === W && this.H === H) return;
    this.type = type || '';
    this.made = key;
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.splashes = [];
    this.bolt = null;
    this.flash = 0;
    const area = Math.min(2.5, Math.max(0.4, (W * H) / (1280 * 720 * dpr * dpr)));
    const n = { rain: 480, storm: 860, hail: 420, snow: 360, blizzard: 900, ash: 300, sand: 650, leaves: 70, fireflies: 70, embers: 130, fog: 0 }[this.type] || 0;
    this.parts = Array.from({ length: Math.round(n * area * this.o.intensity * (this.light ? 0.5 : 1)) }, () => this.spawn(true));
  }
  // sprite redondo na cor pedida (guardado por nome+cor)
  sprite(name, rgb) {
    const k = name + rgb.join(',');
    if (!this.sprites.has(k)) {
      if (this.sprites.size > 24) this.sprites.clear();
      const [r, g, b] = rgb;
      const spec = { flake: [`rgba(${r},${g},${b},0.95)`, 0.25], ember: [`rgba(${r},${g},${b},1)`, 0.15], glow: [`rgba(${r},${g},${b},0.55)`, 0.05] }[name];
      this.sprites.set(k, softSprite(spec[0], 64, spec[1]));
    }
    return this.sprites.get(k);
  }
  rgb(def) {
    return this.o.color ? rgbOf(this.o.color) : def;
  }
  // uma partícula nova (anywhere: em qualquer lugar da tela; senão entra pela borda)
  spawn(anywhere) {
    const { W, H } = this;
    const d = this.dpr || 1;
    const t = this.type;
    // profundidade: 0 = longe (pequena, lenta, apagada) … 1 = perto
    const z = Math.pow(rnd(), 1.6);
    if (t === 'embers') {
      return { x: rnd() * W, y: anywhere ? rnd() * H : H + 20 * d, z, vy: -(25 + z * 60 + rnd() * 25) * d, life: anywhere ? rnd() : 0, ttl: 4 + rnd() * 5, ph: rnd() * TAU, ph2: rnd() * TAU, s: (1.5 + z * 3.3) * d, px: 0, py: 0 };
    }
    if (t === 'fireflies') {
      return { x: rnd() * W, y: rnd() * H, z, ph: rnd() * TAU, ph2: rnd() * TAU, sp: 0.3 + rnd() * 0.7, blink: rnd() * TAU, bs: 0.6 + rnd() * 1.6, s: (1.4 + z * 2.6) * d };
    }
    if (t === 'leaves') {
      const w = this.wind();
      const side = !anywhere && rnd() < 0.5;
      return { x: side ? (w < 0 ? W + 30 * d : -30 * d) : rnd() * W, y: anywhere ? rnd() * H : side ? rnd() * H * 0.7 : -30 * d, z, vy: (30 + z * 55 + rnd() * 15) * d, s: (5 + z * 9) * d, ph: rnd() * TAU, sw: 0.8 + rnd() * 1.4, amp: (20 + rnd() * 40) * d, rot: rnd() * TAU, vr: (rnd() - 0.5) * 4, flip: rnd() * TAU, vf: 2 + rnd() * 4, c: Math.floor(rnd() * 6) };
    }
    if (t === 'sand') {
      const w = this.wind();
      return { x: anywhere ? rnd() * W : w < 0 ? W + rnd() * 80 * d : -rnd() * 80 * d, y: rnd() * H, z, vy: (rnd() - 0.4) * 30 * d, ph: rnd() * TAU, len: (10 + z * 26) * d };
    }
    if (SNOWY.includes(t)) {
      const bz = t === 'blizzard';
      const ash = t === 'ash';
      return { x: rnd() * (W + 200 * d) - 100 * d, y: anywhere ? rnd() * H : -20 * d, z, vy: ((bz ? 60 : ash ? 10 : 18) + z * (bz ? 90 : ash ? 30 : 55) + rnd() * 10) * d, s: (ash ? 0.9 + z * 2.6 : 1.2 + z * 4.2) * d, ph: rnd() * TAU, sw: 0.6 + rnd() * 1.2, amp: (bz ? 4 + rnd() * 8 : 8 + rnd() * 18) * d };
    }
    const storm = t === 'storm';
    const hail = t === 'hail';
    return {
      x: rnd() * (W + 400 * d) - 200 * d,
      y: anywhere ? rnd() * H : -30 * d - rnd() * 60 * d,
      z,
      vy: ((hail ? 1300 : storm ? 1150 : 820) * (0.55 + z * 0.65) + rnd() * 120) * d,
      len: (hail ? 7 * (0.6 + z) + rnd() * 4 : (storm ? 38 : 26) * (0.5 + z) + rnd() * 10) * d,
      // onde a gota "cai no chão" (para o respingo): só as de perto respingam
      land: z > 0.55 ? H * (0.15 + rnd() * 0.85) : H + 40 * d
    };
  }
  // vento: base + rajadas lentas (seno somado), vezes o vento escolhido (negativo = sopra para o outro lado).
  // Climas sem vento próprio (neblina, brasas, vaga-lumes) só derivam se o Mestre mudar o vento.
  wind() {
    const t = this.t;
    const m = this.o.wind;
    const gust = Math.sin(t * 0.35) * 0.6 + Math.sin(t * 0.13 + 1.7) * 0.4;
    const d = this.dpr || 1;
    const base = { storm: [-320, 180], rain: [-130, 70], hail: [-160, 90], snow: [-10, 35], blizzard: [-420, 200], ash: [-20, 30], sand: [-650, 250], leaves: [-90, 120] }[this.type];
    if (base) return (base[0] + gust * base[1]) * m * d;
    return (m - 1) * -60 * d;
  }
  // desenha em coordenadas de tela (ctx já sem transformação)
  draw(ctx, W, H, now, dpr = 1) {
    if (!this.type) return;
    this.o = wxOpts(Object.assign({ type: this.type }, this.opt || {}));
    this.set(this.type, W, H, dpr);
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016) * this.o.speed;
    this.last = now;
    this.t += dt;
    ctx.save();
    const T = this.type;
    if (T === 'fog') this.drawFog(ctx, W, H, dt);
    else if (RAINY.includes(T)) this.drawRain(ctx, W, H, dt, dpr);
    else if (SNOWY.includes(T)) this.drawSnow(ctx, W, H, dt, dpr);
    else if (T === 'embers') this.drawEmbers(ctx, W, H, dt, dpr);
    else if (T === 'sand') this.drawSand(ctx, W, H, dt, dpr);
    else if (T === 'leaves') this.drawLeaves(ctx, W, H, dt, dpr);
    else if (T === 'fireflies') this.drawFireflies(ctx, W, H, dt, dpr);
    ctx.restore();
  }
  // tom por cima da cena (multiplicado pelo "tom da cena" escolhido)
  tintFill(ctx, W, H, rgb, a) {
    const k = a * this.o.tint;
    if (k <= 0.002) return;
    ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(0.9, k)})`;
    ctx.fillRect(0, 0, W, H);
  }

  drawRain(ctx, W, H, dt, dpr) {
    const storm = this.type === 'storm';
    const hail = this.type === 'hail';
    const wind = this.wind();
    // tom da cena: mais escuro e frio (na tempestade, escurece mais entre os raios)
    if (storm) this.tintFill(ctx, W, H, [10, 16, 28], 0.28);
    else this.tintFill(ctx, W, H, hail ? [30, 40, 55] : [18, 28, 42], hail ? 0.18 : 0.14);
    const base = this.o.color ? rgbOf(this.o.color) : null;
    // gotas em 3 faixas de profundidade (traço mais grosso e claro quanto mais perto)
    const bands = [[0, 0.33], [0.33, 0.66], [0.66, 1.01]];
    for (let b = 0; b < 3; b++) {
      const [lo, hi] = bands[b];
      const c = base ? mix(base, [255, 255, 255], b * 0.12) : hail ? [215 + b * 14, 225 + b * 10, 235 + b * 7] : [175 + b * 25, 195 + b * 20, 220 + b * 12];
      ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(hail ? 0.45 : storm ? 0.28 : 0.24) + b * 0.17})`;
      ctx.lineWidth = (hail ? 1.8 + b * 0.9 : (0.8 + b * 0.6) * (storm ? 1.25 : 1)) * dpr;
      ctx.lineCap = hail ? 'round' : 'butt';
      ctx.beginPath();
      for (const p of this.parts) {
        if (p.z < lo || p.z >= hi) continue;
        const vx = wind * (0.6 + p.z * 0.6);
        p.x += vx * dt;
        p.y += p.vy * dt;
        if (p.y > p.land) {
          if (p.land < H) this.splash(p.x, p.land, p.z, dpr);
          Object.assign(p, this.spawn(false));
          continue;
        }
        const k = p.len / Math.hypot(vx, p.vy);
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * k, p.y - p.vy * k);
      }
      ctx.stroke();
    }
    // respingos: anel que abre e some + gotinhas que pulam
    ctx.lineWidth = 1 * dpr;
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.t += dt;
      const k = s.t / s.ttl;
      if (k >= 1) {
        this.splashes.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `rgba(200,220,240,${(1 - k) * 0.5})`;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.r * (0.3 + k), s.r * (0.3 + k) * 0.35, 0, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = `rgba(210,228,245,${(1 - k) * 0.7})`;
      for (const d of s.drops) {
        const x = s.x + d.vx * s.t;
        const y = s.y - d.vy * s.t + 900 * dpr * s.t * s.t;
        if (y <= s.y + 1) ctx.fillRect(x, y, 1.4 * dpr, 1.4 * dpr);
      }
    }
    if (this.o.lightning) this.drawLightning(ctx, W, H, dt, dpr);
  }
  splash(x, y, z, dpr) {
    if (this.splashes.length > 140) return;
    const drops = Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => ({ vx: (rnd() - 0.5) * 90 * dpr, vy: (60 + rnd() * 90) * dpr }));
    this.splashes.push({ x, y, r: (5 + z * 9) * dpr, t: 0, ttl: 0.35 + rnd() * 0.2, drops });
  }
  // raios: clarão duplo (pisca, apaga, pisca de novo) com o desenho do raio ramificado
  drawLightning(ctx, W, H, dt, dpr) {
    if (!this.bolt && rnd() < dt * 0.09) {
      const x0 = W * (0.15 + rnd() * 0.7);
      this.bolt = { paths: boltPath(x0, -10, x0 + (rnd() - 0.5) * W * 0.25, H * (0.45 + rnd() * 0.45), 90 * dpr), t: 0 };
    }
    if (!this.bolt) return;
    const b = this.bolt;
    b.t += dt;
    // intensidade ao longo do tempo: dois picos e um rastro
    const k = b.t < 0.07 ? 1 : b.t < 0.14 ? 0.15 : b.t < 0.24 ? 0.85 : Math.max(0, 0.85 - (b.t - 0.24) * 2.2);
    if (k <= 0 && b.t > 0.3) {
      this.bolt = null;
      return;
    }
    ctx.fillStyle = `rgba(215,228,255,${0.32 * k})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const glow of [true, false]) {
      for (const p of b.paths) {
        ctx.strokeStyle = glow ? `rgba(140,170,255,${0.35 * k})` : `rgba(245,248,255,${0.95 * k})`;
        ctx.lineWidth = p.w * (glow ? 7 : 1.6) * dpr;
        ctx.beginPath();
        p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawSnow(ctx, W, H, dt, dpr) {
    const wind = this.wind();
    const ash = this.type === 'ash';
    const bz = this.type === 'blizzard';
    if (ash) this.tintFill(ctx, W, H, [40, 35, 30], 0.2);
    else {
      // geada leve nas bordas (na nevasca, um véu branco por cima de tudo)
      if (bz) this.tintFill(ctx, W, H, [230, 238, 248], 0.16);
      ctx.globalAlpha = Math.min(1, this.o.tint);
      ctx.fillStyle = this.grad(ctx, 'frost', W, H, () => {
        const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
        g.addColorStop(0, 'rgba(225,238,250,0)');
        g.addColorStop(1, 'rgba(225,238,250,0.16)');
        return g;
      });
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    const fl = this.sprite('flake', this.rgb(ash ? [138, 134, 130] : [255, 255, 255]));
    for (const p of this.parts) {
      p.ph += dt * p.sw;
      p.x += (wind * (0.4 + p.z) + Math.sin(p.ph) * p.amp * 0.9) * dt;
      p.y += p.vy * dt;
      if (p.y > H + 20 * dpr || p.x < -120 * dpr || p.x > W + 120 * dpr) {
        Object.assign(p, this.spawn(false));
        if (wind < 0 && rnd() < 0.3) p.x = W + rnd() * 60 * dpr;
        continue;
      }
      // os de perto são maiores e mais macios; os de longe, pontinhos apagados
      const s = p.s * (p.z > 0.75 ? 2.2 : 1.6);
      ctx.globalAlpha = 0.35 + p.z * 0.6;
      ctx.drawImage(fl, p.x - s, p.y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  // neblina: camadas de ruído suave andando em direções diferentes e "respirando" devagar
  drawFog(ctx, W, H, dt, opt = {}) {
    const rgb = opt.rgb || this.rgb([226, 230, 236]);
    const key = rgb.join(',');
    if (this.fogKey !== key) {
      this.fogTiles = [noiseTile(256, 7, rgb), noiseTile(256, 91, rgb)];
      this.fogKey = key;
    }
    const t = this.t;
    // vento: as camadas andam juntas para o lado do vento (sem vento extra, cada uma vai para um lado)
    const wv = opt.drift !== undefined ? opt.drift : (this.o.wind - 1) * -30;
    const k = opt.alpha || 1;
    const layers = [
      { tile: 0, sc: 4.2, vx: 16 + wv, vy: 4, a: 0.34 * k, rot: 0.35 },
      { tile: 1, sc: 2.8, vx: -11 + wv * 1.3, vy: 6, a: 0.26 * k, rot: -0.6 },
      { tile: 0, sc: 1.9, vx: 7 + wv * 1.6, vy: -3, a: 0.18 * k, rot: 1.1 }
    ];
    const R = Math.hypot(W, H) / 2; // cada camada é girada em volta do centro (esconde o alinhamento da grade)
    for (const L of layers) {
      const S = 256 * L.sc * (this.dpr || 1);
      const ox = (((t * L.vx * (this.dpr || 1)) % S) + S) % S;
      const oy = (((t * L.vy * (this.dpr || 1)) % S) + S) % S;
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(L.rot);
      ctx.globalAlpha = L.a * (0.8 + Math.sin(t * 0.25 + L.sc) * 0.2);
      for (let x = ox - S - R; x < R; x += S) for (let y = oy - S - R; y < R; y += S) ctx.drawImage(this.fogTiles[L.tile], x, y, S, S);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // mais densa nas bordas
    ctx.globalAlpha = Math.min(1, this.o.tint);
    ctx.fillStyle = this.grad(ctx, 'fogedge' + key, W, H, () => {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
      const e = mix(rgb, [0, 0, 0], 0.07);
      g.addColorStop(0, `rgba(${e[0]},${e[1]},${e[2]},0)`);
      g.addColorStop(1, `rgba(${e[0]},${e[1]},${e[2]},0.3)`);
      return g;
    });
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  drawEmbers(ctx, W, H, dt, dpr) {
    const t = this.t;
    // brilho quente vindo de baixo, pulsando
    const ec = this.rgb([255, 170, 70]);
    const gc = this.o.color ? mix(ec, [0, 0, 0], 0.15) : [255, 120, 40];
    const drift = this.wind();
    ctx.fillStyle = this.grad(ctx, 'heat' + gc.join(','), W, H, () => {
      const g = ctx.createLinearGradient(0, H, 0, H * 0.45);
      g.addColorStop(0, `rgba(${gc[0]},${Math.round(gc[1] * 0.75)},${Math.round(gc[2] * 0.5)},0.17)`);
      g.addColorStop(1, `rgba(${gc[0]},${Math.round(gc[1] * 0.75)},${Math.round(gc[2] * 0.5)},0)`);
      return g;
    });
    ctx.globalAlpha = Math.min(1, (0.85 + Math.sin(t * 1.7) * 0.15) * this.o.tint); // pulsando
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    const em = this.sprite('ember', ec);
    const gl = this.sprite('glow', gc);
    for (const p of this.parts) {
      p.life += dt / p.ttl;
      p.ph += dt * 2.2;
      p.ph2 += dt * 0.9;
      // sobe com redemoinhos (dois senos com frequências diferentes)
      const vx = (Math.sin(p.ph) * 22 + Math.sin(p.ph2 * 1.7) * 14) * dpr * (0.5 + p.z) + drift * (0.5 + p.z);
      p.px = p.x;
      p.py = p.y;
      p.x += vx * dt;
      p.y += p.vy * dt;
      if (p.y < -20 * dpr || p.life >= 1 || p.x < -60 * dpr || p.x > W + 60 * dpr) {
        Object.assign(p, this.spawn(false));
        continue;
      }
      // esfria: amarelo → laranja → vermelho, e apaga no fim
      const heat = 1 - p.life;
      const flick = 0.75 + Math.sin(p.ph * 4.3) * 0.25;
      const a = Math.min(1, Math.sin(Math.min(1, p.life) * Math.PI) * 1.4) * flick * (0.5 + p.z * 0.5);
      const s = p.s * (0.7 + heat * 0.6);
      // rastro curto
      ctx.strokeStyle = this.o.color ? `rgba(${ec[0]},${ec[1]},${ec[2]},${a * 0.5})` : `rgba(255,${Math.round(90 + heat * 120)},${Math.round(20 + heat * 40)},${a * 0.5})`;
      ctx.lineWidth = s * 0.8;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - vx * 0.06, p.y - p.vy * 0.06);
      ctx.stroke();
      ctx.globalAlpha = a * 0.6;
      ctx.drawImage(gl, p.x - s * 5, p.y - s * 5, s * 10, s * 10);
      ctx.globalAlpha = a;
      ctx.drawImage(em, p.x - s * 1.6, p.y - s * 1.6, s * 3.2, s * 3.2);
    }
    ctx.globalAlpha = 1;
    // faíscas: de vez em quando um punhado de brasas sobe rápido de um ponto
    if (rnd() < dt * 0.4 && this.parts.length) {
      const x = rnd() * W;
      for (let k = 0; k < 6; k++) {
        const p = this.parts[Math.floor(rnd() * this.parts.length)];
        Object.assign(p, this.spawn(false), { x: x + (rnd() - 0.5) * 30 * dpr, vy: -(120 + rnd() * 120) * dpr, z: 0.8 + rnd() * 0.2, ttl: 1.5 + rnd() });
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // tempestade de areia: tom quente, nuvens de poeira correndo com o vento e grãos em riscos horizontais
  drawSand(ctx, W, H, dt, dpr) {
    const wind = this.wind();
    const c = this.rgb([200, 155, 94]);
    this.tintFill(ctx, W, H, mix(c, [0, 0, 0], 0.25), 0.2);
    this.drawFog(ctx, W, H, dt, { rgb: mix(c, [255, 255, 255], 0.15), drift: wind / (dpr || 1) * 0.35, alpha: 0.75 });
    const bands = [[0, 0.4], [0.4, 0.75], [0.75, 1.01]];
    for (let b = 0; b < 3; b++) {
      const [lo, hi] = bands[b];
      const k = mix(c, [255, 240, 210], b * 0.15);
      ctx.strokeStyle = `rgba(${k[0]},${k[1]},${k[2]},${0.18 + b * 0.16})`;
      ctx.lineWidth = (0.8 + b * 0.7) * dpr;
      ctx.beginPath();
      for (const p of this.parts) {
        if (p.z < lo || p.z >= hi) continue;
        p.ph += dt * 3;
        const vx = wind * (0.6 + p.z * 0.9);
        p.x += vx * dt;
        p.y += (p.vy + Math.sin(p.ph) * 26 * dpr) * dt;
        if (p.x < -100 * dpr || p.x > W + 100 * dpr || p.y < -20 * dpr || p.y > H + 20 * dpr) {
          Object.assign(p, this.spawn(false));
          continue;
        }
        const L = p.len * (vx < 0 ? -1 : 1);
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - L, p.y - Math.sin(p.ph) * 2 * dpr);
      }
      ctx.stroke();
    }
  }

  // folhas ao vento: caem girando e "virando" (achatam de um lado para o outro) e são levadas pelas rajadas
  drawLeaves(ctx, W, H, dt, dpr) {
    const wind = this.wind();
    this.tintFill(ctx, W, H, [120, 80, 20], 0.05);
    const pal = this.o.color
      ? [0, 1, 2, 3, 4, 5].map((i) => mix(rgbOf(this.o.color), i % 2 ? [0, 0, 0] : [255, 255, 255], [0, 0.18, 0.15, 0.3, 0.3, 0.08][i]))
      : [[200, 84, 28], [224, 138, 30], [184, 134, 11], [143, 59, 27], [210, 160, 60], [122, 143, 42]];
    for (const p of this.parts) {
      p.ph += dt * p.sw;
      p.rot += p.vr * dt;
      p.flip += p.vf * dt;
      p.x += (wind * (0.5 + p.z) + Math.sin(p.ph) * p.amp) * dt;
      p.y += p.vy * (0.7 + 0.3 * Math.sin(p.ph * 0.7)) * dt;
      if (p.y > H + 40 * dpr || p.x < -60 * dpr || p.x > W + 60 * dpr) {
        Object.assign(p, this.spawn(false));
        continue;
      }
      const L = p.s;
      const fx = Math.cos(p.flip);
      const cr = Math.cos(p.rot);
      const sr = Math.sin(p.rot);
      ctx.setTransform(cr * fx, sr * fx, -sr, cr, p.x, p.y);
      const col = pal[p.c];
      const shade = 0.75 + 0.25 * Math.abs(fx);
      ctx.fillStyle = `rgba(${Math.round(col[0] * shade)},${Math.round(col[1] * shade)},${Math.round(col[2] * shade)},${0.55 + p.z * 0.45})`;
      ctx.beginPath();
      ctx.moveTo(-L, 0);
      ctx.quadraticCurveTo(0, -L * 0.62, L, 0);
      ctx.quadraticCurveTo(0, L * 0.62, -L, 0);
      ctx.fill();
      if (p.z > 0.5) {
        ctx.strokeStyle = 'rgba(60,30,10,0.35)';
        ctx.lineWidth = 0.8 * dpr;
        ctx.beginPath();
        ctx.moveTo(-L * 1.25, 0);
        ctx.lineTo(L * 0.85, 0);
        ctx.stroke();
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // vaga-lumes: pontinhos de luz vagando devagar, piscando cada um no seu ritmo (a cena escurece um pouco)
  drawFireflies(ctx, W, H, dt, dpr) {
    const drift = this.wind();
    this.tintFill(ctx, W, H, [8, 14, 30], 0.18);
    const c = this.rgb([198, 255, 122]);
    const core = this.sprite('ember', mix(c, [255, 255, 255], 0.45));
    const glow = this.sprite('glow', c);
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      p.ph += dt * p.sp;
      p.ph2 += dt * p.sp * 0.7;
      p.blink += dt * p.bs;
      p.x += ((Math.cos(p.ph) * 18 + Math.sin(p.ph2 * 1.3) * 10) * dpr + drift * 0.5) * dt;
      p.y += (Math.sin(p.ph * 1.1) * 14 + Math.cos(p.ph2) * 8) * dpr * dt;
      if (p.x < -20 * dpr) p.x = W + 10 * dpr;
      if (p.x > W + 20 * dpr) p.x = -10 * dpr;
      if (p.y < -20 * dpr) p.y = H + 10 * dpr;
      if (p.y > H + 20 * dpr) p.y = -10 * dpr;
      const b = Math.max(0, Math.sin(p.blink));
      const a = b * b * (0.4 + p.z * 0.6);
      if (a < 0.02) continue;
      const s = p.s;
      ctx.globalAlpha = a * 0.7;
      ctx.drawImage(glow, p.x - s * 5, p.y - s * 5, s * 10, s * 10);
      ctx.globalAlpha = a;
      ctx.drawImage(core, p.x - s * 1.2, p.y - s * 1.2, s * 2.4, s * 2.4);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
