// Névoa de guerra: uma máscara em baixa resolução sobre o mapa (1 pixel da máscara = `cell` pixels do mundo).
// Preto opaco = área oculta. É salva como PNG (dataURL), que fica pequeno e vai rápido para os jogadores.
export const FOG_CELL = 8;

// Textura de neblina (nuvens escuras e opacas, repetível sem emenda), gerada uma vez
let tex = null;
export function fogTexture() {
  if (tex) return tex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#101418';
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 160; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 10 + rnd() * 80;
    const a = 0.05 + rnd() * 0.12;
    const l = 45 + Math.floor(rnd() * 45);
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      gr.addColorStop(0, `rgba(${l},${l + 5},${l + 12},${a})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
  tex = c;
  return c;
}
// Desenha a aparência da névoa (textura de neblina recortada pela máscara, com bordas suaves) em `out`
export function fogLook(fog, out, scale = 2) {
  const w = fog.canvas.width * scale;
  const h = fog.canvas.height * scale;
  if (out.width !== w || out.height !== h) {
    out.width = w;
    out.height = h;
  }
  const g = out.getContext('2d');
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, w, h);
  g.fillStyle = g.createPattern(fogTexture(), 'repeat');
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(fog.canvas, 0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  return out;
}

export class FogMask {
  constructor(worldW, worldH, cell = FOG_CELL) {
    this.cell = cell;
    this.canvas = document.createElement('canvas');
    this.resize(worldW, worldH);
  }

  resize(worldW, worldH) {
    const w = Math.max(1, Math.ceil(worldW / this.cell));
    const h = Math.max(1, Math.ceil(worldH / this.cell));
    if (this.canvas.width === w && this.canvas.height === h) return;
    const old = this.canvas.width > 1 ? this.copy() : null;
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (old) this.ctx.drawImage(old, 0, 0);
    this._data = null;
    this.ver = (this.ver || 0) + 1;
  }

  copy() {
    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    c.getContext('2d').drawImage(this.canvas, 0, 0);
    return c;
  }

  get worldW() {
    return this.canvas.width * this.cell;
  }
  get worldH() {
    return this.canvas.height * this.cell;
  }

  // Pinta (ocultar) ou apaga (revelar) no formato do pincel; x, y, r em pixels do mundo
  // opts: { shape: 'round' | 'square', soft: borda suave }
  paint(x, y, r, hide, opts = {}) {
    const c = this.ctx;
    const px = x / this.cell;
    const py = y / this.cell;
    const pr = Math.max(0.5, r / this.cell);
    c.save();
    c.globalCompositeOperation = hide ? 'source-over' : 'destination-out';
    if (opts.shape === 'smoke') {
      // pincel esfumaçado: várias nuvenzinhas translúcidas em volta do ponto, com borda irregular
      for (let i = 0; i < 11; i++) {
        const ang = Math.random() * Math.PI * 2;
        const d = Math.pow(Math.random(), 0.7) * pr * 0.85;
        const sx = px + Math.cos(ang) * d;
        const sy = py + Math.sin(ang) * d;
        const rr = pr * (0.18 + Math.random() * 0.55);
        const a = 0.1 + Math.random() * 0.16;
        const g = c.createRadialGradient(sx, sy, 0, sx, sy, rr);
        g.addColorStop(0, `rgba(0,0,0,${a})`);
        g.addColorStop(0.55, `rgba(0,0,0,${a * 0.6})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(sx, sy, rr, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
      this._data = null;
      this.ver = (this.ver || 0) + 1;
      return;
    }
    if (opts.soft) {
      // borda suave: o centro pinta forte e as bordas vão sumindo
      const g = c.createRadialGradient(px, py, pr * 0.45, px, py, pr);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
    } else c.fillStyle = '#000';
    c.beginPath();
    if (opts.shape === 'square') c.rect(px - pr, py - pr, pr * 2, pr * 2);
    else c.arc(px, py, pr, 0, Math.PI * 2);
    c.fill();
    c.restore();
    this._data = null;
    this.ver = (this.ver || 0) + 1;
  }
  // Traço contínuo entre dois pontos (para o pincel não deixar falhas ao arrastar rápido)
  stroke(x0, y0, x1, y1, r, hide, opts = {}) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(d / Math.max(2, r * (opts.shape === 'smoke' ? 0.3 : opts.soft ? 0.25 : 0.4))));
    for (let i = 1; i <= steps; i++) this.paint(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, r, hide, opts);
  }
  // Retângulo (arrastar uma área) e polígono (laço livre), em pixels do mundo
  rect(x0, y0, x1, y1, hide) {
    this.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], hide);
  }
  poly(points, hide) {
    if (!points || points.length < 3) return;
    const c = this.ctx;
    c.save();
    c.globalCompositeOperation = hide ? 'source-over' : 'destination-out';
    c.fillStyle = '#000';
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x / this.cell, y / this.cell) : c.moveTo(x / this.cell, y / this.cell)));
    c.closePath();
    c.fill();
    c.restore();
    this._data = null;
    this.ver = (this.ver || 0) + 1;
  }
  // Cópia para desfazer / restaurar
  snapshot() {
    return { w: this.canvas.width, h: this.canvas.height, img: this.copy() };
  }
  restore(s) {
    this.canvas.width = s.w;
    this.canvas.height = s.h;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.ctx.drawImage(s.img, 0, 0);
    this._data = null;
    this.ver = (this.ver || 0) + 1;
  }

  coverAll() {
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this._data = null;
    this.ver = (this.ver || 0) + 1;
  }
  clearAll() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this._data = null;
    this.ver = (this.ver || 0) + 1;
  }

  // Área oculta neste ponto do mundo?
  isHidden(x, y) {
    if (!this._data) this._data = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;
    const cx = Math.floor(x / this.cell);
    const cy = Math.floor(y / this.cell);
    if (cx < 0 || cy < 0 || cx >= this.canvas.width || cy >= this.canvas.height) return false;
    return this._data[(cy * this.canvas.width + cx) * 4 + 3] > 127;
  }

  isEmpty() {
    if (!this._data) this._data = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;
    for (let i = 3; i < this._data.length; i += 4) if (this._data[i]) return false;
    return true;
  }

  toJSON() {
    return { cell: this.cell, w: this.canvas.width, h: this.canvas.height, mask: this.canvas.toDataURL('image/png') };
  }

  // Carrega { cell, w, h, mask } (assíncrono por causa da imagem)
  static load(data, worldW, worldH) {
    const f = new FogMask(data && data.w ? data.w * (data.cell || FOG_CELL) : worldW, data && data.h ? data.h * (data.cell || FOG_CELL) : worldH, (data && data.cell) || FOG_CELL);
    if (!data || !data.mask) return Promise.resolve(f);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        f.ctx.clearRect(0, 0, f.canvas.width, f.canvas.height);
        f.ctx.drawImage(img, 0, 0);
        f._data = null;
        f.ver = (f.ver || 0) + 1;
        resolve(f);
      };
      img.onerror = () => resolve(f);
      img.src = data.mask;
    });
  }
}
