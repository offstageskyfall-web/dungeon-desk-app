// Janela de corte para a imagem do token: o Mestre/jogador escolhe a parte da foto que vai no círculo.
// Arraste para posicionar, roda do mouse (ou a barra) para aproximar. Devolve um dataURL quadrado ou null se cancelar.
import { esc, icon } from './util.js';

const V = 300; // tamanho da área de corte na tela (px)

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const isFile = typeof src !== 'string';
    const url = isFile ? URL.createObjectURL(src) : src;
    const img = new Image();
    img.onload = () => {
      if (isFile) URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      if (isFile) URL.revokeObjectURL(url);
      reject(new Error('Não foi possível ler a imagem'));
    };
    img.src = url;
  });
}

// src: File/Blob ou URL. size: lado da imagem final (px).
export async function cropImage(src, { size = 256, title = 'Ajustar imagem do token', hint = 'Arraste a imagem para posicionar e use a roda do mouse (ou a barra) para aproximar. O círculo mostra como o token vai ficar na mesa.' } = {}) {
  const img = await loadImage(src);
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const fit = Math.min(V / iw, V / ih); // imagem inteira cabe
  const cover = Math.max(V / iw, V / ih); // preenche o quadro todo
  const minS = fit;
  const maxS = cover * 6;
  let s = cover;
  let ox = (V - iw * s) / 2;
  let oy = (V - ih * s) / 2;

  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal crop-dlg';
    dlg.innerHTML = `<form method="dialog"><h3>${icon('crop')} ${esc(title)}</h3>
      <p class="muted crop-hint">${esc(hint)}</p>
      <div class="crop-wrap"><div class="crop-stage" style="width:${V}px;height:${V}px"><canvas width="${V * 2}" height="${V * 2}" style="width:${V}px;height:${V}px"></canvas><div class="crop-ring"></div></div></div>
      <div class="crop-zoom">${icon('zoom-out', 'sm')}<input type="range" min="0" max="1000" value="0" aria-label="Zoom">${icon('zoom-in', 'sm')}</div>
      <div class="crop-quick"><button type="button" class="btn small ghost" data-q="cover">Preencher o círculo</button><button type="button" class="btn small ghost" data-q="fit">Imagem inteira</button></div>
      <div class="modal-actions"><span class="spacer"></span><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok" data-ok>Usar imagem</button></div></form>`;
    document.body.appendChild(dlg);
    const cv = dlg.querySelector('canvas');
    const g = cv.getContext('2d');
    const range = dlg.querySelector('input[type=range]');
    const stage = dlg.querySelector('.crop-stage');
    // barra de zoom em escala logarítmica (fica natural entre "inteira" e 6×)
    const toRange = (v) => Math.round((Math.log(v / minS) / Math.log(maxS / minS)) * 1000);
    const fromRange = (r) => minS * Math.pow(maxS / minS, r / 1000);
    const clamp = () => {
      const w = iw * s;
      const h = ih * s;
      ox = w >= V ? Math.min(0, Math.max(V - w, ox)) : Math.max(0, Math.min(V - w, ox));
      oy = h >= V ? Math.min(0, Math.max(V - h, oy)) : Math.max(0, Math.min(V - h, oy));
    };
    const draw = () => {
      clamp();
      g.setTransform(2, 0, 0, 2, 0, 0);
      g.clearRect(0, 0, V, V);
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, ox, oy, iw * s, ih * s);
      range.value = toRange(s);
    };
    // zoom mantendo fixo o ponto (px, py) da área de corte
    const zoomTo = (ns, px = V / 2, py = V / 2) => {
      ns = Math.max(minS, Math.min(maxS, ns));
      ox = px - ((px - ox) * ns) / s;
      oy = py - ((py - oy) * ns) / s;
      s = ns;
      draw();
    };
    range.oninput = () => zoomTo(fromRange(Number(range.value)));
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      zoomTo(s * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    // arrastar (mouse, caneta ou dedo); dois dedos = pinça
    const pts = new Map();
    let pinch = null;
    stage.onpointerdown = (e) => {
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {}
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s };
      }
    };
    stage.onpointermove = (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const nx = e.clientX;
      const ny = e.clientY;
      if (pts.size === 2 && pinch) {
        pts.set(e.pointerId, { x: nx, y: ny });
        const [a, b] = [...pts.values()];
        const r = stage.getBoundingClientRect();
        zoomTo((pinch.s * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
        return;
      }
      ox += nx - p.x;
      oy += ny - p.y;
      pts.set(e.pointerId, { x: nx, y: ny });
      draw();
    };
    stage.onpointerup = stage.onpointercancel = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
    };
    dlg.querySelector('[data-q=cover]').onclick = () => {
      s = cover;
      ox = (V - iw * s) / 2;
      oy = (V - ih * s) / 2;
      draw();
    };
    dlg.querySelector('[data-q=fit]').onclick = () => {
      s = fit;
      ox = (V - iw * s) / 2;
      oy = (V - ih * s) / 2;
      draw();
    };
    // setas do teclado movem a imagem um pouco
    dlg.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
      if (!d || e.target === range) return;
      e.preventDefault();
      ox += d[0];
      oy += d[1];
      draw();
    });
    const finish = (ok) => {
      let out = null;
      if (ok) {
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const k = size / V;
        const cg = c.getContext('2d');
        cg.imageSmoothingQuality = 'high';
        cg.drawImage(img, ox * k, oy * k, iw * s * k, ih * s * k);
        out = c.toDataURL('image/webp', 0.88);
        if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/png');
      }
      dlg.remove();
      resolve(out);
    };
    dlg.addEventListener('close', () => finish(dlg.returnValue === 'ok'));
    draw();
    dlg.showModal();
    dlg.querySelector('[data-ok]').focus();
  });
}
