// Editor de paredes de um mapa de combate: varinha mágica, detecção automática, ferramentas manuais e luzes.
// Guarda no próprio item de imagem do mapa: { ppg (px por 1,5 m), mapSq (quadrado do mapa em 1,5 m), gox, goy (início da malha, px), walls, lights, dark }.
import { esc, icon, toast, confirmDialog } from '/shared/util.js';
import { prepareImage, autoThreshold, buildBarrier, floodFill, autoRooms, maskToWalls } from './wall-detect.js';
import { simplifyWalls, closeGaps, addOpening } from '/shared/vision.js';

const TOOLS = [
  ['measure', 'Medir', 'ruler', 'Arraste de canto a canto por cima de UM quadrado da grade do mapa (ou de um bloco de vários, dizendo quantos na largura e na altura). A malha inteira se ajusta a ele.'],
  ['wand', 'Varinha', 'sparkles', 'Clique no chão de cada sala/caverna: a borda vira parede. Shift+clique tira a área.'],
  ['wall', 'Parede', 'brick-wall', 'Clique ponto a ponto; duplo clique ou Esc termina.'],
  ['door', 'Porta', 'door-closed', 'Dois cliques: um trecho de porta.'],
  ['window', 'Janela', 'app-window', 'Deixa ver, não deixa passar.'],
  ['light', 'Luz', 'flame', 'Clique para pôr uma tocha; clique numa luz para tirar.'],
  ['erase', 'Apagar', 'eraser', 'Clique sobre uma parede para apagar.']
];

const loadImg = (url) => new Promise((res) => {
  const i = new Image();
  i.onload = () => res(i);
  i.onerror = () => res(null);
  i.src = url;
});
const wid = () => 'w' + Math.random().toString(36).slice(2, 9);

/** Abre o editor. Resolve true se salvou (e altera `im`). */
export async function openWallEditor(im) {
  const img = await loadImg(im.url);
  if (!img) {
    toast('Não consegui abrir a imagem do mapa', 'error');
    return false;
  }
  const P = prepareImage(img);
  const st = {
    ppg: Number(im.ppg) || 70,
    ppgY: Number(im.ppgY) || Number(im.ppg) || 70, // altura do quadrado (grade que não é quadrada)
    mapSq: Number(im.mapSq) || 1, // 1 = cada quadrado do mapa vale 1,5 m; 2 = vale 3 m (10 pés)
    gox: Number(im.gox) || 0,
    goy: Number(im.goy) || 0,
    measureN: 1, // quadrados medidos na largura
    measureNY: 1, // e na altura
    walls: JSON.parse(JSON.stringify(im.walls || [])),
    lights: JSON.parse(JSON.stringify(im.lights || [])),
    dark: !!im.dark,
    snap: !!im.snap, // ímã: na mesa, os tokens se encaixam na grade deste mapa
    tool: 'wand',
    thr: 95,
    keepSmall: false,
    grid: true
  };
  // tamanho do quadrado desenhado no mapa, em px da imagem (média de largura e altura): base dos filtros da detecção
  const cellPx = () => ((st.ppg + st.ppgY) / 2) * st.mapSq;
  const gridGuess = !im.ppg;
  if (gridGuess) st.tool = 'measure'; // mapa novo: primeiro medir o quadrado
  st.thr = autoThreshold(P, cellPx() * P.s);
  let measuring = null; // { x0, y0, x1, y1 } enquanto arrasta
  // muda o tamanho do quadrado mantendo paredes e luzes no mesmo lugar da imagem
  const setPpg = (vx, vy = vx * (st.ppgY / st.ppg)) => {
    const kx = st.ppg / vx;
    const ky = st.ppgY / vy;
    if (Math.abs(kx - 1) < 1e-6 && Math.abs(ky - 1) < 1e-6) return;
    for (const w of st.walls) {
      w.x1 *= kx;
      w.y1 *= ky;
      w.x2 *= kx;
      w.y2 *= ky;
    }
    for (const l of st.lights) {
      l.x *= kx;
      l.y *= ky;
    }
    st.ppg = vx;
    st.ppgY = vy;
  };
  const sizeLabel = () => {
    const a = Math.round(st.ppg * st.mapSq * 10) / 10;
    const b = Math.round(st.ppgY * st.mapSq * 10) / 10;
    return Math.abs(a - b) < 0.15 ? '' : `× ${String(b).replace('.', ',')}`;
  };
  const session = 's' + Math.random().toString(36).slice(2, 6); // paredes geradas nesta edição (a varinha refaz só estas)
  let floor = new Uint8Array(P.w * P.h); // área de chão marcada pela varinha
  let barrier = null;
  let barrierKey = '';
  const undo = [];
  let chain = null;
  let view = { x: 0, y: 0, z: 1 };
  let mouse = null;

  const getBarrier = () => {
    const k = st.thr + ':' + cellPx();
    if (k !== barrierKey) {
      barrier = buildBarrier(P, st.thr, cellPx() * P.s);
      barrierKey = k;
    }
    return barrier;
  };
  const snapshot = () => {
    undo.push(JSON.stringify({ walls: st.walls, lights: st.lights, floor: Array.from(floor) }));
    if (undo.length > 30) undo.shift();
  };
  const regenerate = () => {
    const B = getBarrier();
    const gen = maskToWalls(floor, P, B.redMask, st.ppg, { keepSmall: st.keepSmall, ppgY: st.ppgY, cellPx: cellPx() }).map((w) => Object.assign({ id: wid(), g: session }, w));
    st.walls = st.walls.filter((w) => w.g !== session).concat(gen);
  };

  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal wall-ed';
    dlg.innerHTML = `<form method="dialog">
      <div class="we-top"><h3>${icon('brick-wall')} Paredes: ${esc(im.name || 'mapa')}</h3><span class="spacer"></span>
        <label title="Tamanho de um quadrado da grade do mapa, em pixels da imagem (use a ferramenta Medir para acertar)">Quadrado do mapa <input type="number" min="5" max="1200" step="0.1" data-k="ppg" value="${Math.round(st.ppg * st.mapSq * 10) / 10}"> <small data-k="ppgYLabel">${sizeLabel()}</small> px</label>
        <label title="Quanto vale cada quadrado desenhado no mapa (veja a legenda: 5 pés = 1,5 m, 10 pés = 3 m)">vale <select data-k="mapSq"><option value="1" ${st.mapSq === 1 ? 'selected' : ''}>1,5 m (5 pés)</option><option value="2" ${st.mapSq === 2 ? 'selected' : ''}>3 m (10 pés)</option></select></label>
        <button type="button" class="btn small ${gridGuess ? 'primary' : ''}" data-a="measure" title="Arraste por cima de um quadrado do mapa">${icon('ruler', 'sm')} Medir quadrado</button>
        <button type="button" class="btn small icon we-snap ${st.snap ? 'on' : ''}" data-a="snap" title="Ímã: quando este mapa for para a mesa, os tokens se encaixam na grade ao soltar">${icon('magnet', 'sm')}</button>
        <label class="chk"><input type="checkbox" data-k="showGrid" checked> Mostrar grade</label></div>
      <div class="we-wrap">
        <aside class="we-side"></aside>
        <div class="we-stage"><canvas></canvas></div>
      </div>
      <div class="modal-actions"><span class="muted small" data-count></span><span class="spacer"></span><button type="button" class="btn ghost" data-a="cancel">Cancelar</button><button type="button" class="btn primary" data-a="ok">${icon('save', 'sm')} Salvar paredes</button></div></form>`;
    document.body.appendChild(dlg);
    const stage = dlg.querySelector('.we-stage');
    const cv = stage.querySelector('canvas');
    const g = cv.getContext('2d');
    // camada da área marcada (tinta amarela)
    const floorC = document.createElement('canvas');
    floorC.width = P.w;
    floorC.height = P.h;
    const paintFloor = () => {
      const fg = floorC.getContext('2d');
      const id = fg.createImageData(P.w, P.h);
      for (let i = 0; i < floor.length; i++) {
        if (!floor[i]) continue;
        id.data[i * 4] = 255;
        id.data[i * 4 + 1] = 211;
        id.data[i * 4 + 2] = 107;
        id.data[i * 4 + 3] = 60;
      }
      fg.putImageData(id, 0, 0);
    };

    const side = () => {
      const el = dlg.querySelector('.we-side');
      const t = TOOLS.find((x) => x[0] === st.tool);
      el.innerHTML = `<div class="we-tools">${TOOLS.map(([v, l, ic, tip]) => `<button type="button" data-tool="${v}" class="${st.tool === v ? 'on' : ''}" title="${tip}">${icon(ic, 'sm')}<small>${l}</small></button>`).join('')}</div>
        <p class="lp-tip">${t[3]}</p>
        ${st.tool === 'measure' ? `<label class="we-range" title="Quantos quadrados o retângulo cobre na largura e na altura. Medir vários de uma vez deixa a malha mais precisa.">Quadrados na medida <span class="we-nn"><input type="number" min="1" max="60" step="1" data-k="measureN" value="${st.measureN}"> × <input type="number" min="1" max="60" step="1" data-k="measureNY" value="${st.measureNY}"></span><small>largura × altura</small></label>` : ''}
        <button type="button" class="btn small primary we-auto" data-a="auto" title="Acha sozinho as salas fechadas (funciona melhor em mapas com paredes escuras e grossas)">${icon('sparkles', 'sm')} Detectar automaticamente</button>
        <label class="we-range" title="Quão escuro um traço precisa ser para contar como parede. Se a varinha vazar para fora da sala, aumente; se não achar as paredes, diminua.">Contraste das paredes <input type="range" min="30" max="170" step="1" data-k="thr" value="${st.thr}"><small>${st.thr}</small></label>
        <label class="chk"><input type="checkbox" data-k="keepSmall" ${st.keepSmall ? 'checked' : ''}> Paredes em volta de objetos pequenos</label>
        <label class="chk" title="Sem luz ninguém enxerga: só tochas, magias de luz e visão no escuro"><input type="checkbox" data-k="dark" ${st.dark ? 'checked' : ''}> ${icon('moon', 'sm')} Cenário escuro</label>
        <div class="we-row"><button type="button" class="btn small" data-a="undo" ${undo.length ? '' : 'disabled'}>${icon('rotate-ccw', 'sm')} Desfazer</button><button type="button" class="btn small ghost" data-a="clear" ${st.walls.length || st.lights.length ? '' : 'disabled'}>${icon('trash-2', 'sm')} Limpar</button></div>
        <p class="lp-tip">Roda do mouse: zoom • botão direito ou do meio: mover • A grade amarela deve bater com a do mapa.</p>`;
      const mN = el.querySelector('[data-k=measureN]');
      if (mN) mN.onchange = () => (st.measureN = Math.max(1, Math.round(Number(mN.value) || 1)));
      const mNY = el.querySelector('[data-k=measureNY]');
      if (mNY) mNY.onchange = () => (st.measureNY = Math.max(1, Math.round(Number(mNY.value) || 1)));
      el.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => {
        st.tool = b.dataset.tool;
        chain = null;
        side();
        draw();
      }));
      el.querySelector('[data-a=auto]').onclick = () => {
        snapshot();
        const B = getBarrier();
        const r = autoRooms(B.bar, P.w, P.h, cellPx() * P.s);
        floor = r.mask;
        regenerate();
        paintFloor();
        toast(r.rooms ? `${r.rooms} área(s) fechada(s) encontrada(s). Ajuste com a varinha e as ferramentas.` : 'Nenhuma sala fechada encontrada: use a varinha clicando no chão.');
        side();
        draw();
      };
      const thr = el.querySelector('[data-k=thr]');
      thr.oninput = () => {
        st.thr = Number(thr.value);
        thr.nextElementSibling.textContent = st.thr;
      };
      thr.onchange = () => {
        // refaz a área marcada com o novo contraste
        if (floor.some((v) => v)) toast('Contraste mudou: clique de novo nas áreas com a varinha');
        floor = new Uint8Array(P.w * P.h);
        paintFloor();
        draw();
      };
      el.querySelector('[data-k=keepSmall]').onchange = (e) => {
        st.keepSmall = e.target.checked;
        if (floor.some((v) => v)) {
          snapshot();
          regenerate();
        }
        side();
        draw();
      };
      el.querySelector('[data-k=dark]').onchange = (e) => (st.dark = e.target.checked);
      el.querySelector('[data-a=undo]').onclick = doUndo;
      el.querySelector('[data-a=clear]').onclick = async () => {
        if (!(await confirmDialog('Apagar todas as paredes, portas e luzes deste mapa?'))) return;
        snapshot();
        st.walls = [];
        st.lights = [];
        floor = new Uint8Array(P.w * P.h);
        paintFloor();
        side();
        draw();
      };
      dlg.querySelector('[data-count]').textContent = `${st.walls.filter((w) => w.t !== 'door').length} parede(s) • ${st.walls.filter((w) => w.t === 'door').length} porta(s) • ${st.lights.length} luz(es)`;
    };
    const doUndo = () => {
      if (!undo.length) return;
      const s = JSON.parse(undo.pop());
      st.walls = s.walls;
      st.lights = s.lights;
      floor = Uint8Array.from(s.floor);
      paintFloor();
      side();
      draw();
    };

    // ---------- desenho ----------
    const resize = () => {
      const r = stage.getBoundingClientRect();
      cv.width = Math.max(1, r.width);
      cv.height = Math.max(1, r.height);
      draw();
    };
    const fit = () => {
      const r = stage.getBoundingClientRect();
      const z = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight) * 0.96;
      view = { z, x: (r.width - img.naturalWidth * z) / 2, y: (r.height - img.naturalHeight * z) / 2 };
    };
    const toImg = (e) => {
      const r = cv.getBoundingClientRect();
      return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z };
    };
    // encaixa nos cantos da malha medida (que pode não começar no canto da imagem)
    const snap = (p, free) => {
      if (free) return { x: Math.round((p.x / st.ppg) * 100) / 100, y: Math.round((p.y / st.ppgY) * 100) / 100 };
      const ox = st.gox % st.ppg;
      const oy = st.goy % st.ppgY;
      return { x: Math.round(((Math.round((p.x - ox) / st.ppg) * st.ppg + ox) / st.ppg) * 1000) / 1000, y: Math.round(((Math.round((p.y - oy) / st.ppgY) * st.ppgY + oy) / st.ppgY) * 1000) / 1000 };
    };
    function draw() {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#0b0f12';
      g.fillRect(0, 0, cv.width, cv.height);
      g.setTransform(view.z, 0, 0, view.z, view.x, view.y);
      g.drawImage(img, 0, 0);
      g.imageSmoothingEnabled = false;
      g.drawImage(floorC, 0, 0, img.naturalWidth, img.naturalHeight);
      g.imageSmoothingEnabled = true;
      const z = view.z;
      const u = st.ppg;
      const uy = st.ppgY;
      if (st.grid) {
        // malha do mapa (quadrado do mapa = ppg × mapSq), começando onde foi medida
        const U = u * st.mapSq;
        const UY = uy * st.mapSq;
        const ox = ((st.gox % U) + U) % U;
        const oy = ((st.goy % UY) + UY) % UY;
        g.beginPath();
        for (let x = ox; x <= img.naturalWidth; x += U) {
          g.moveTo(x, 0);
          g.lineTo(x, img.naturalHeight);
        }
        for (let y = oy; y <= img.naturalHeight; y += UY) {
          g.moveTo(0, y);
          g.lineTo(img.naturalWidth, y);
        }
        g.strokeStyle = 'rgba(255,211,107,0.45)';
        g.lineWidth = 1 / z;
        g.stroke();
      }
      g.lineCap = 'round';
      for (const w of st.walls) {
        g.beginPath();
        g.moveTo(w.x1 * u, w.y1 * uy);
        g.lineTo(w.x2 * u, w.y2 * uy);
        g.strokeStyle = 'rgba(0,0,0,0.8)';
        g.lineWidth = 6 / z;
        g.setLineDash([]);
        g.stroke();
        g.lineWidth = 3 / z;
        if (w.t === 'door') g.strokeStyle = '#ffb74d';
        else if (w.t === 'window') {
          g.strokeStyle = '#7fd3ff';
          g.setLineDash([7 / z, 5 / z]);
        } else g.strokeStyle = w.g === session ? '#69f0ae' : '#f2f2f2';
        g.stroke();
        g.setLineDash([]);
      }
      for (const l of st.lights) {
        const R = (l.dim / 1.5) * u;
        g.beginPath();
        g.arc(l.x * u, l.y * uy, R, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,183,77,0.12)';
        g.fill();
        g.strokeStyle = 'rgba(255,183,77,0.8)';
        g.setLineDash([6 / z, 5 / z]);
        g.lineWidth = 1.5 / z;
        g.stroke();
        g.setLineDash([]);
        g.beginPath();
        g.arc(l.x * u, l.y * uy, 7 / z, 0, Math.PI * 2);
        g.fillStyle = '#ffb74d';
        g.fill();
      }
      if (mouse && ['wall', 'door', 'window'].includes(st.tool)) {
        const p = snap(mouse, mouse.free);
        g.beginPath();
        g.arc(p.x * u, p.y * uy, 4 / z, 0, Math.PI * 2);
        g.fillStyle = '#ffd36b';
        g.fill();
        if (chain) {
          g.beginPath();
          g.moveTo(chain.x * u, chain.y * uy);
          g.lineTo(p.x * u, p.y * uy);
          g.strokeStyle = '#ffd36b';
          g.setLineDash([6 / z, 5 / z]);
          g.lineWidth = 2.5 / z;
          g.stroke();
          g.setLineDash([]);
        }
      }
    }

    // lados do quadrado a partir do retângulo arrastado e de quantos quadrados ele cobre (largura × altura)
    function measureSides(m) {
      const nx = st.measureN;
      const ny = st.measureNY;
      return { x: Math.abs(m.x1 - m.x0) / nx, y: Math.abs(m.y1 - m.y0) / ny, nx, ny };
    }
    function drawMeasure() {
      if (!measuring) return;
      const m = measuring;
      g.setTransform(view.z, 0, 0, view.z, view.x, view.y);
      g.fillStyle = 'rgba(255,211,107,0.18)';
      g.strokeStyle = '#ffd36b';
      g.lineWidth = 2 / view.z;
      g.setLineDash([6 / view.z, 4 / view.z]);
      g.fillRect(Math.min(m.x0, m.x1), Math.min(m.y0, m.y1), Math.abs(m.x1 - m.x0), Math.abs(m.y1 - m.y0));
      g.strokeRect(Math.min(m.x0, m.x1), Math.min(m.y0, m.y1), Math.abs(m.x1 - m.x0), Math.abs(m.y1 - m.y0));
      g.setLineDash([]);
      const ms = measureSides(m);
      const side = ms.x;
      g.font = `600 ${13 / view.z}px Segoe UI, sans-serif`;
      g.fillStyle = '#ffd36b';
      g.fillText(`${Math.round(side * 10) / 10}${Math.abs(ms.x - ms.y) > 0.3 ? ' × ' + Math.round(ms.y * 10) / 10 : ''} px por quadrado (${ms.nx}×${ms.ny})`, Math.max(m.x0, m.x1) + 6 / view.z, Math.min(m.y0, m.y1) - 6 / view.z);
    }

    // ---------- interação ----------
    let pan = null;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (e.button === 1 || e.button === 2) {
        pan = { sx: e.clientX, sy: e.clientY, x: view.x, y: view.y };
        cv.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button !== 0) return;
      const p = toImg(e);
      if (st.tool === 'measure') {
        measuring = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
        cv.setPointerCapture(e.pointerId);
        return;
      }
      if (st.tool === 'wand') {
        const B = getBarrier();
        const wx = p.x * P.s;
        const wy = p.y * P.s;
        const f = floodFill(B.bar, P.w, P.h, wx, wy);
        if (!f.area) return toast('Aí é parede: clique no chão da sala');
        if (f.area > P.w * P.h * 0.35 || (f.touchesEdge && f.area > P.w * P.h * 0.15)) return toast('A área vazou para fora da sala. Aumente o "Contraste das paredes" ou feche a falha com a ferramenta Parede.', 'error');
        snapshot();
        for (let i = 0; i < floor.length; i++) if (f.mask[i]) floor[i] = e.shiftKey ? 0 : 1;
        regenerate();
        paintFloor();
        side();
        draw();
        return;
      }
      if (st.tool === 'light') {
        const q = { x: p.x / st.ppg, y: p.y / st.ppgY };
        const hitL = st.lights.findIndex((l) => Math.hypot((l.x - q.x) * st.ppg, (l.y - q.y) * st.ppgY) * view.z < 12);
        snapshot();
        if (hitL >= 0) st.lights.splice(hitL, 1);
        else st.lights.push({ x: Math.round(q.x * 100) / 100, y: Math.round(q.y * 100) / 100, bright: 6, dim: 12 });
        side();
        draw();
        return;
      }
      if (st.tool === 'erase') {
        let best = -1;
        let bd = 10 / view.z;
        st.walls.forEach((w, i) => {
          const ax = w.x1 * st.ppg;
          const ay = w.y1 * st.ppgY;
          const dx = w.x2 * st.ppg - ax;
          const dy = w.y2 * st.ppgY - ay;
          const L = dx * dx + dy * dy || 1;
          const k = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / L));
          const d = Math.hypot(p.x - (ax + k * dx), p.y - (ay + k * dy));
          if (d < bd) {
            bd = d;
            best = i;
          }
        });
        if (best >= 0) {
          snapshot();
          st.walls.splice(best, 1);
          side();
          draw();
        }
        return;
      }
      const q = snap(p, e.altKey);
      if (!chain) {
        chain = q;
        draw();
        return;
      }
      if (q.x === chain.x && q.y === chain.y) return;
      snapshot();
      const seg = { id: wid(), x1: chain.x, y1: chain.y, x2: q.x, y2: q.y, t: st.tool };
      if (st.tool === 'door') seg.open = false;
      st.walls = addOpening(st.walls, seg, wid);
      chain = st.tool === 'door' ? null : q;
      side();
      draw();
    });
    cv.addEventListener('pointermove', (e) => {
      if (pan) {
        view.x = pan.x + e.clientX - pan.sx;
        view.y = pan.y + e.clientY - pan.sy;
        draw();
        return;
      }
      mouse = Object.assign(toImg(e), { free: e.altKey });
      if (measuring) {
        measuring.x1 = mouse.x;
        measuring.y1 = mouse.y;
        draw();
        drawMeasure();
        return;
      }
      if (['wall', 'door', 'window'].includes(st.tool)) draw();
    });
    cv.addEventListener('pointerup', () => {
      pan = null;
      if (!measuring) return;
      const m = measuring;
      measuring = null;
      const w = Math.abs(m.x1 - m.x0);
      const h = Math.abs(m.y1 - m.y0);
      if (Math.max(w, h) < 6) return draw();
      // largura e altura do quadrado do mapa (podem ser diferentes em mapas esticados)
      const ms = measureSides(m);
      const sideMap = ms.x;
      snapshot();
      setPpg(ms.x / st.mapSq, ms.y / st.mapSq);
      st.gox = Math.min(m.x0, m.x1);
      st.goy = Math.min(m.y0, m.y1);
      ppgIn.value = Math.round(sideMap * 10) / 10;
      dlg.querySelector('[data-k=ppgYLabel]').textContent = sizeLabel();
      st.thr = autoThreshold(P, cellPx() * P.s); // o contraste ideal depende do tamanho do quadrado
      floor = new Uint8Array(P.w * P.h);
      paintFloor();
      side();
      draw();
      // mediu a grade: liga o ímã (os tokens se encaixam nela na mesa)
      st.snap = true;
      dlg.querySelector('[data-a=snap]').classList.add('on');
      toast(`Malha ajustada: ${String(Math.round(ms.x * 10) / 10).replace('.', ',')}${Math.abs(ms.x - ms.y) > 0.3 ? ' × ' + String(Math.round(ms.y * 10) / 10).replace('.', ',') : ''} px por quadrado do mapa. Ímã ligado.`);
    });
    cv.addEventListener('dblclick', () => {
      chain = null;
      draw();
    });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const z1 = Math.max(0.05, Math.min(6, view.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      view.x = mx - ((mx - view.x) * z1) / view.z;
      view.y = my - ((my - view.y) * z1) / view.z;
      view.z = z1;
      draw();
    }, { passive: false });
    dlg.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        doUndo();
      }
    });
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (chain) {
        chain = null;
        draw();
        return;
      }
      finish(false);
    });
    const ppgIn = dlg.querySelector('[data-k=ppg]');
    ppgIn.onchange = () => {
      const v = Number(ppgIn.value);
      if (!(v >= 5)) return;
      setPpg(v / st.mapSq);
      floor = new Uint8Array(P.w * P.h);
      paintFloor();
      draw();
    };
    dlg.querySelector('[data-k=mapSq]').onchange = (e) => {
      // o quadrado do mapa continua do mesmo tamanho; muda quanto ele vale
      const sx = st.ppg * st.mapSq;
      const sy = st.ppgY * st.mapSq;
      st.mapSq = Number(e.target.value) || 1;
      setPpg(sx / st.mapSq, sy / st.mapSq);
      floor = new Uint8Array(P.w * P.h);
      paintFloor();
      draw();
    };
    dlg.querySelector('[data-a=measure]').onclick = () => {
      st.tool = 'measure';
      chain = null;
      side();
      draw();
    };
    dlg.querySelector('[data-a=snap]').onclick = (e) => {
      st.snap = !st.snap;
      e.currentTarget.classList.toggle('on', st.snap);
    };
    dlg.querySelector('[data-k=showGrid]').onchange = (e) => {
      st.grid = e.target.checked;
      draw();
    };
    const finish = (ok) => {
      if (ok) {
        im.ppg = st.ppg;
        im.ppgY = Math.abs(st.ppgY - st.ppg) > 0.05 ? Math.round(st.ppgY * 1000) / 1000 : undefined;
        im.mapSq = st.mapSq;
        im.gox = Math.round(st.gox * 10) / 10;
        im.goy = Math.round(st.goy * 10) / 10;
        im.walls = closeGaps(simplifyWalls(st.walls.map(({ g: _g, ...w }) => w), 0.06), 0.2 * st.mapSq);
        im.lights = st.lights;
        im.dark = st.dark;
        im.snap = st.snap || undefined;
      }
      ro.disconnect();
      dlg.close();
      dlg.remove();
      resolve(ok);
    };
    dlg.querySelector('[data-a=cancel]').onclick = () => finish(false);
    dlg.querySelector('[data-a=ok]').onclick = () => finish(true);
    const ro = new ResizeObserver(resize);
    dlg.showModal();
    ro.observe(stage);
    paintFloor();
    side();
    requestAnimationFrame(() => {
      fit();
      resize();
    });
  });
}
