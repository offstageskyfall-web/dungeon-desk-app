// Mesa virtual: mapa em canvas, tokens movidos livremente (sem grade), zoom/pan, régua e "ping".
// gridSize = tamanho em px de um token de tamanho 1 (equivale a 1,5 m para a régua e o alcance de audição).
import { initials, icon, esc } from './util.js';
import { FogMask, fogLook } from './fog.js';
import { conditionInfo, iconImage } from './conditions.js';
import { Weather } from './weather.js';
import { getFxMode, getRingMode } from './fx-pref.js';
import { snapTokenPos } from './grid-measure.js';
import { playTrapSound, playPhaseSound } from './trap-sound.js';
import { drawTraps, drawTrapFx, drawTrapGround, trapFxDone, trapShake, makeTrapFx, trapAt, warmAll, fxTick } from './traps.js';
import { makePhaseFx, phaseDone, phaseFlying, phaseShake, drawPhaseGround, drawPhaseToken } from './phase-fx.js';
import { dynOf, buildVision, tokenVisible, pointVisible, paintVisible, Explored, wallSegs, moveBlocked, wallsAroundCells, distToSeg, lightOf, visionOf, activeWalls, isPCToken, addOpening } from './vision.js';

const wid = () => 'w' + Math.random().toString(36).slice(2, 9);

// Imagem ou vídeo (webm/mp4, em loop e sem som): o vídeo ganha naturalWidth/complete como uma imagem,
// então o resto da mesa desenha os dois do mesmo jeito. GIF também conta como animado.
export const isVideoUrl = (u) => /\.(webm|mp4)(\?|$)/i.test(u || '') || /^data:video\//.test(u || '');
function loadMedia(url, onReady) {
  if (isVideoUrl(url)) {
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.autoplay = true;
    v.playsInline = true;
    v.crossOrigin = 'anonymous';
    Object.defineProperty(v, 'naturalWidth', { get: () => v.videoWidth });
    Object.defineProperty(v, 'naturalHeight', { get: () => v.videoHeight });
    Object.defineProperty(v, 'complete', { get: () => v.readyState >= 2 });
    v.animated = true;
    v.addEventListener('loadeddata', () => {
      v.play().catch(() => {});
      onReady();
    });
    // o navegador pode bloquear o autoplay até o primeiro clique: tenta de novo quando houver interação
    window.addEventListener('pointerdown', () => v.paused && v.play().catch(() => {}), { once: true });
    v.src = url;
    return v;
  }
  const img = new Image();
  img.onload = onReady;
  img.src = url;
  if (/\.gif(\?|$)/i.test(url)) img.animated = true;
  return img;
}

export class MapView {
  constructor(container, opts = {}) {
    this.opts = opts;
    this.el = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'map-canvas';
    this.el.appendChild(this.canvas);
    this.canvas.__map = this; // acesso p/ testes e depuração
    this.ctx = this.canvas.getContext('2d');
    // clima numa camada própria por cima do mapa: anima sozinha (em resolução reduzida) sem obrigar o mapa
    // inteiro (imagem, tokens, névoa, luzes) a ser redesenhado a cada quadro
    this.wxCanvas = document.createElement('canvas');
    this.wxCanvas.className = 'weather-canvas';
    this.el.appendChild(this.wxCanvas);
    this.wxCtx = this.wxCanvas.getContext('2d');
    this.table = { tokens: [], gridSize: 70, showGrid: true };
    this.img = null;
    this.imgUrl = '';
    this.view = { x: 40, y: 40, zoom: 1 };
    this.drag = null;
    this.pings = [];
    this.trapFx = []; // animações de armadilhas em andamento
    this.flips = new Map(); // tokens saltando para a segunda fase (id -> animação)
    warmAll(() => this.fxLight);
    this.trapTool = null; // Mestre marcando a área de uma armadilha
    this.speaking = new Set();
    this.activeTokenId = null;
    this.selectedId = null;
    this.selected = new Set(); // seleção múltipla (arrastar no vazio desenha a caixa)
    this.box = null;
    this.hoverId = null;
    // mini painel sob o token: vida e CA
    this.hud = document.createElement('div');
    this.hud.className = 'tok-hud';
    this.hud.hidden = true;
    this.el.appendChild(this.hud);
    // barra flutuante sobre os tokens selecionados: as ações mais usadas, sem abrir o botão direito
    this.selBar = document.createElement('div');
    this.selBar.className = 'sel-bar';
    this.selBar.hidden = true;
    this.selBar.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.selBar.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    this.el.appendChild(this.selBar);
    this.selKey = '';
    // barra da régua (ferramenta Medir): distância total e botões grandes para desfazer, apagar e sair (bom no celular)
    this.rulerBar = document.createElement('div');
    this.rulerBar.className = 'ruler-bar';
    this.rulerBar.hidden = true;
    for (const ev of ['pointerdown', 'pointerup', 'click', 'dblclick', 'contextmenu']) this.rulerBar.addEventListener(ev, (e) => e.stopPropagation());
    this.rulerBar.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    this.rulerBar.innerHTML = `<span class="rb-ic">${icon('ruler', 'sm')}</span><span class="rb-txt"><b class="rb-total">0 m</b><small class="rb-hint"></small></span>
      <button type="button" data-rb="undo" title="Tirar a última parada (Backspace)">${icon('undo-2', 'sm')}<span>Desfazer</span></button>
      <button type="button" data-rb="clear" title="Apagar a medição e começar outra">${icon('eraser', 'sm')}<span>Apagar</span></button>
      <button type="button" data-rb="exit" class="rb-exit" title="Sair da régua (Esc)">${icon('x', 'sm')}<span>Sair</span></button>`;
    this.rulerBar.querySelector('[data-rb=undo]').onclick = () => {
      if (!this.ruler) return;
      if (this.ruler.pts.length > 1) {
        this.ruler.pts.pop();
        this.ruler.cur = this.ruler.pts[this.ruler.pts.length - 1];
        this.rulerSend();
      } else this.endRuler();
      this.dirty = true;
      this.rulerBarUpd();
    };
    this.rulerBar.querySelector('[data-rb=clear]').onclick = () => {
      this.endRuler();
      this.rulerBarUpd();
    };
    this.rulerBar.querySelector('[data-rb=exit]').onclick = () => this.setRulerTool(false);
    this.el.appendChild(this.rulerBar);
    this.rulerKey = '';
    this.rangeTokenId = null;
    // régua: { pts: [[x,y],...] paradas já marcadas (px do mundo), cur: [x,y] ponta que segue o mouse }
    this.ruler = null;
    this.rulerTool = false; // ferramenta Medir ligada (cada clique marca uma parada; Esc ou botão direito termina)
    this.remoteRulers = new Map(); // réguas dos colegas: id -> { name, color, pts (quadrados), t }
    this.tokenImgs = new Map();
    this.dirty = true;
    this.fog = null; // névoa de guerra (FogMask)
    this.fogKey = '';
    this.fogTool = null; // pincel da névoa do Mestre: { hide, size (px do mundo), shape: round|square|rect|lasso, soft }
    this.fogUndo = []; // estados anteriores da névoa (Ctrl+Z)
    this.fogGmAlpha = 0.55; // quão escura o Mestre vê a névoa
    this.worldW = 2100;
    this.worldH = 1400;
    // névoa dinâmica (paredes, visão, luz, explorado)
    this.visCache = new Map();
    this.explored = new Explored();
    this.exploredKey = '';
    this.mapsKey = '';
    this.wallTool = null; // { mode: wall|door|window|oneway|room|erase|gap }
    this.wallChain = null;
    this.wallUndo = [];
    this.gmPreview = false; // Mestre vendo como os jogadores

    new ResizeObserver(() => this.resize()).observe(this.el);
    // toque: dois dedos dão zoom e movem o mapa (como num app de mapas)
    this.touches = new Map();
    const pinchStart = () => {
      const [a, b] = [...this.touches.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, z: this.view.zoom, vx: this.view.x, vy: this.view.y };
      // um gesto de dois dedos cancela o que o primeiro dedo começou (arrastar token, desenhar...)
      this.cancelHold();
      if (this.drag && this.drag.type === 'token') {
        for (const id of this.drag.ids) {
          const tk = this.tokById(id);
          if (tk && this.drag.orig[id]) {
            tk.x = this.drag.orig[id].x;
            tk.y = this.drag.orig[id].y;
          }
        }
      }
      this.drag = null;
      this.box = null;
    };
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        const r = this.canvas.getBoundingClientRect();
        this.touches.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
        if (this.touches.size === 2) return pinchStart();
        if (this.touches.size > 2) return;
      }
      this.onDown(e);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) {
        const r = this.canvas.getBoundingClientRect();
        this.touches.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
        if (this.pinch && this.touches.size >= 2) {
          const [a, b] = [...this.touches.values()];
          const p = this.pinch;
          const z1 = Math.min(4, Math.max(0.15, p.z * ((Math.hypot(a.x - b.x, a.y - b.y) || 1) / p.d)));
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          // o ponto do mapa sob o meio dos dedos acompanha os dedos
          this.view.zoom = z1;
          this.view.x = mx - ((p.mx - p.vx) * z1) / p.z;
          this.view.y = my - ((p.my - p.vy) * z1) / p.z;
          this.dirty = true;
          return;
        }
      }
      this.onMove(e);
    });
    const end = (e) => {
      if (e.pointerType === 'touch') {
        this.touches.delete(e.pointerId);
        if (this.pinch) {
          if (this.touches.size < 2) this.pinch = null;
          return;
        }
      }
      this.onUp(e);
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    this.canvas.addEventListener('dblclick', (e) => {
      const w = this.toWorld(e);
      const gs = this.table.gridSize;
      if (this.rulerTool || this.ruler) {
        this.endRuler();
        return;
      }
      if (this.wallTool) {
        this.wallChain = null;
        this.dirty = true;
        return;
      }
      const door = this.doorAt(e);
      if (door && this.canOpenDoor(door)) {
        if (this.opts.onDoorToggle) this.opts.onDoorToggle(door.id);
        return;
      }
      if (this.opts.onPing) this.opts.onPing(w.x / gs, w.y / gs);
    });
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      // botão direito arrastado moveu o mapa: não abre menu
      if (this.rightPanned) {
        this.rightPanned = false;
        return;
      }
      // medindo: o botão direito tira a última parada (sem parada, termina a régua)
      if (this.ruler) {
        if (this.ruler.pts.length > 1) this.ruler.pts.pop();
        else this.endRuler();
        this.rulerSend();
        this.dirty = true;
        return;
      }
      const pin = this.opts.isGM ? this.pinAt(e) : null;
      if (pin && this.opts.onPinContext) return this.opts.onPinContext(pin, e);
      const tok = this.hit(e);
      const trap = !tok && this.opts.onTrapContext ? trapAt(this, this.toWorld(e)) : null;
      if (trap) return this.opts.onTrapContext(trap, e);
      if (tok && this.selected.size > 1 && this.selected.has(tok.id) && this.opts.onGroupContext) {
        this.opts.onGroupContext(this.selectedTokens(), e);
        return;
      }
      const wall = !tok && this.opts.isGM && (this.wallTool || dynOf(this.table).on) ? this.wallAt(e) : null;
      if (wall && this.opts.onWallContext) this.opts.onWallContext(wall, e);
      else if (tok && this.opts.onTokenContext) this.opts.onTokenContext(tok, e);
      else if (!tok && this.opts.onMapContext) {
        const w = this.toWorld(e);
        this.opts.onMapContext(Math.floor(w.x / this.table.gridSize), Math.floor(w.y / this.table.gridSize), e);
      }
    });
    // Esc limpa a seleção; Delete apaga os selecionados (Mestre)
    window.addEventListener('keydown', (e) => {
      if (!this.el.isConnected || !this.el.offsetParent) return;
      const a = document.activeElement;
      if (a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable)) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.code === 'Space') this.spaceDown = true;
      if (e.key === 'Escape' && (this.ruler || this.rulerTool)) {
        if (this.ruler) this.endRuler();
        else this.setRulerTool(false);
        return;
      }
      if (e.key === 'Backspace' && this.ruler && this.ruler.pts.length > 1) {
        e.preventDefault();
        this.ruler.pts.pop();
        this.rulerSend();
        this.dirty = true;
        return;
      }
      if (this.mt && this.mt.key(e)) return;
      if (this.wallTool) {
        if (e.key === 'Escape' || e.key === 'Enter') {
          if (this.wallChain) {
            this.wallChain = null;
            this.dirty = true;
            return;
          }
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          this.undoWalls();
          return;
        }
      }
      if (e.key === 'Escape' && this.selected.size) {
        this.select([]);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected.size && this.opts.onDeleteSelected) {
        e.preventDefault();
        this.opts.onDeleteSelected(this.selectedTokens());
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.spaceDown = false;
      // Shift solto: a régua do Shift termina (a ferramenta Medir continua até Esc)
      if (e.key === 'Shift' && this.ruler && !this.rulerTool && !(this.drag && this.drag.type === 'ruler')) this.endRuler();
    });
    this.weather = new Weather();
    // Efeitos leves (metade das partículas de clima, clima a 30 quadros e luz tremulando a 15): no automático,
    // ligam no celular/tablet e quando o computador passa uns segundos sem dar conta dos quadros.
    let autoSlow = false;
    const applyFx = () => {
      const m = getFxMode();
      this.fxLight = m === 'light' || (m === 'auto' && (autoSlow || matchMedia('(pointer: coarse)').matches));
      this.weather.light = this.fxLight;
    };
    applyFx();
    window.addEventListener('mdm:fx', () => {
      applyFx();
      this.dirty = true;
    });
    let wxFrame = 0;
    const wxLoop = (now) => {
      wxFrame++;
      if (!(this.fxLight && wxFrame % 2)) this.drawWeather(now, this.fxLight ? wxFrame / 2 : wxFrame);
      requestAnimationFrame(wxLoop);
    };
    requestAnimationFrame(wxLoop);
    let lastT = 0;
    let slowMs = 0;
    let lastAnim = 0;
    const loop = (now) => {
      // quadros lentos seguidos com o mapa animando (clima ou luz) = computador sem fôlego: passa para efeitos leves
      if (lastT && !autoSlow && (this.animating || this.wxOn)) {
        const dt = now - lastT;
        if (dt > 40 && dt < 400) slowMs += dt;
        else if (dt < 26) slowMs = Math.max(0, slowMs - dt);
        if (slowMs > 4000) {
          autoSlow = true;
          applyFx();
        }
      }
      lastT = now;
      // o que mexe com a mão (arrastar, zoom, ping, quem fala) redesenha na hora; a luz tremulando e imagens
      // animadas, sozinhas, não precisam de 60 quadros: 30 (ou 15 nos efeitos leves) bastam e gastam bem menos
      const urgent = this.dirty || this.pings.length || this.trapFx.length || this.flips.size || this.speaking.size || this.hold || (this.gridFlash && now < this.gridFlash + 50);
      if (urgent || (this.animating && now - lastAnim >= (this.fxLight ? 62 : 31))) {
        this.render();
        lastAnim = now;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // desenha o clima na camada própria. Resolução: ~3/4 dos pixels da tela (partículas macias não perdem nada)
  // e a neblina, que é só nuvem borrada, em 1/3 e a 30 quadros por segundo
  drawWeather(now, frame) {
    const wt = (this.table.weather && this.table.weather.type) || '';
    const c = this.wxCanvas;
    if (!wt) {
      if (this.wxOn) {
        this.wxCtx.clearRect(0, 0, c.width, c.height);
        c.style.display = 'none';
        this.wxOn = false;
      }
      return;
    }
    if (wt === 'fog' && frame % 2) return;
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const scale = wt === 'fog' ? 0.34 : Math.min(window.devicePixelRatio || 1, 1.25) * 0.75;
    const w = Math.max(1, Math.round(r.width * scale));
    const h = Math.max(1, Math.round(r.height * scale));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    if (!this.wxOn) {
      c.style.display = 'block';
      this.wxOn = true;
    }
    this.weather.type = wt;
    this.weather.opt = this.table.weather;
    const ctx = this.wxCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    this.weather.draw(ctx, w, h, now, scale);
  }

  resize() {
    const r = this.el.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, r.width * dpr);
    this.canvas.height = Math.max(1, r.height * dpr);
    this.canvas.style.width = r.width + 'px';
    this.canvas.style.height = r.height + 'px';
    this.dpr = dpr;
    this.dirty = true;
  }

  setTable(table) {
    this.table = table;
    const hd = this.drag;
    if (hd && (hd.type === 'tokRot' || hd.type === 'tokSize') && hd.patch) {
      const tk = table.tokens.find((x) => x.id === hd.id);
      if (tk) Object.assign(tk, hd.patch);
    }
    this.setFog(table.fog);
    // mapa trocou: o explorado começa do zero
    const mk = this.layers().map((m) => m.url).join('|');
    if (mk !== this.mapsKey) {
      if (this.mapsKey) this.explored.clear();
      this.mapsKey = mk;
    }
    this.setExplored(table.explored);
    if (this.mt) this.mt.refresh();
    this.dirty = true;
  }
  // área explorada salva no servidor (junta com a local) ou null (zerada)
  setExplored(data) {
    const key = data && data.mask ? data.mask.length + ':' + data.mask.slice(-32) : '';
    if (key === this.exploredKey) return;
    this.exploredKey = key;
    if (!key) {
      this.explored.clear();
      this.dirty = true;
      return;
    }
    this.explored.merge(data).then(() => (this.dirty = true));
  }

  // ---------- névoa dinâmica ----------
  dynActive() {
    const d = dynOf(this.table);
    return d.on && (!this.opts.isGM || this.gmPreview);
  }
  // quais tokens são os "olhos" de quem está olhando
  viewerFn(all) {
    if (all || this.opts.isGM) return (t, v) => !!(t.owner || t.characterId || v.shared);
    return (t, v) => (this.opts.isMine && this.opts.isMine(t)) || v.shared;
  }
  computeVis(all = false) {
    const gs = this.table.gridSize || 70;
    const diag = Math.hypot(this.worldW, this.worldH) + gs * 4;
    return buildVision(this.table, gs, this.viewerFn(all), all ? (this.visCacheAll || (this.visCacheAll = new Map())) : this.visCache, diag);
  }
  canOpenDoor(w) {
    if (this.opts.isGM) return true;
    const d = dynOf(this.table);
    if (!d.on || !d.playersDoors || w.locked) return false;
    // só portas que o jogador está vendo
    return this.doorSeen(w, this.lastVis);
  }
  // a porta está à vista? (testa um pouquinho de cada lado: o meio dela fica bem em cima da linha)
  doorSeen(w, vis) {
    if (!vis) return false;
    const gs = this.table.gridSize || 70;
    const mx = ((w.x1 + w.x2) / 2) * gs;
    const my = ((w.y1 + w.y2) / 2) * gs;
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
    const nx = (-(w.y2 - w.y1) / L) * gs * 0.2;
    const ny = ((w.x2 - w.x1) / L) * gs * 0.2;
    return pointVisible(vis, mx + nx, my + ny) || pointVisible(vis, mx - nx, my - ny);
  }
  doorAt(e) {
    const w = this.toWorld(e);
    const gs = this.table.gridSize || 70;
    const r = 14 / this.view.zoom;
    return activeWalls(this.table).find((d) => d.t === 'door' && Math.hypot(((d.x1 + d.x2) / 2) * gs - w.x, ((d.y1 + d.y2) / 2) * gs - w.y) <= r) || null;
  }
  wallAt(e) {
    const w = this.toWorld(e);
    const gs = this.table.gridSize || 70;
    let best = null;
    let bd = 9 / this.view.zoom;
    for (const s of activeWalls(this.table)) {
      const { d } = distToSeg(w.x, w.y, s.x1 * gs, s.y1 * gs, s.x2 * gs, s.y2 * gs);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }
  // colisão: jogadores (e o Mestre, se quiser) não atravessam paredes
  collides() {
    const d = dynOf(this.table);
    return d.on && activeWalls(this.table).length && (!this.opts.isGM || !d.gmPass);
  }

  // ---------- ferramenta de paredes (Mestre) ----------
  setWallTool(tool) {
    this.wallTool = tool;
    this.wallChain = null;
    this.roomCells = null;
    this.gapStart = null;
    this.canvas.style.cursor = tool ? 'crosshair' : '';
    this.dirty = true;
  }
  snapPt(w, free) {
    const gs = this.table.gridSize || 70;
    if (free) return { x: Math.round((w.x / gs) * 100) / 100, y: Math.round((w.y / gs) * 100) / 100 };
    // encaixa nos cantos da grade do mapa (com o início medido no editor) e, se pedido, no meio do lado
    const step = this.wallTool && this.wallTool.half ? 0.5 : 1;
    const o = this.table.gridOff || { x: 0, y: 0 };
    const r3 = (v) => Math.round(v * 1000) / 1000;
    return { x: r3(Math.round((w.x / gs - o.x) / step) * step + o.x), y: r3(Math.round((w.y / gs - o.y) / step) * step + o.y) };
  }
  setWalls(list, undo = true) {
    if (undo) {
      this.wallUndo.push(JSON.stringify(this.table.walls || []));
      if (this.wallUndo.length > 50) this.wallUndo.shift();
    }
    // parede nova numa mesa com várias camadas: pertence à camada ativa (some junto quando ela é escondida)
    const maps = this.layers();
    if (maps.length > 1 && this.table.activeLayer) {
      const old = new Set((this.table.walls || []).map((w) => w.id));
      list = list.map((w) => (old.has(w.id) || 'layer' in w ? w : Object.assign({}, w, { layer: this.table.activeLayer })));
    }
    this.table.walls = list;
    this.dirty = true;
    if (this.opts.onWallsChange) this.opts.onWallsChange(list);
    if (this.opts.onWallUndoChange) this.opts.onWallUndoChange(this.wallUndo.length);
  }
  undoWalls() {
    if (!this.wallUndo.length) return false;
    this.wallChain = null;
    this.setWalls(JSON.parse(this.wallUndo.pop()), false);
    if (this.opts.onWallUndoChange) this.opts.onWallUndoChange(this.wallUndo.length);
    return true;
  }
  wallDown(e, w) {
    const mode = this.wallTool.mode;
    const gs = this.table.gridSize || 70;
    if (mode === 'room') {
      this.roomCells = new Set();
      this.drag = { type: 'room' };
      this.roomAdd(w);
      return;
    }
    if (mode === 'erase') {
      this.drag = { type: 'erase', first: true };
      this.eraseAt(e);
      return;
    }
    if (mode === 'gap') {
      const s = this.wallAt(e);
      if (!s) return;
      const { t: k } = distToSeg(w.x, w.y, s.x1 * gs, s.y1 * gs, s.x2 * gs, s.y2 * gs);
      if (!this.gapStart || this.gapStart.id !== s.id) {
        this.gapStart = { id: s.id, k };
        this.dirty = true;
        return;
      }
      const [k1, k2] = [Math.min(this.gapStart.k, k), Math.max(this.gapStart.k, k)];
      this.gapStart = null;
      const at = (q) => ({ x: Math.round((s.x1 + (s.x2 - s.x1) * q) * 100) / 100, y: Math.round((s.y1 + (s.y2 - s.y1) * q) * 100) / 100 });
      const a = at(k1);
      const b = at(k2);
      const rest = (this.table.walls || []).filter((x) => x.id !== s.id);
      const parts = [];
      if (k1 > 0.01) parts.push(Object.assign({}, s, { id: wid(), x2: a.x, y2: a.y }));
      if (k2 < 0.99) parts.push(Object.assign({}, s, { id: wid(), x1: b.x, y1: b.y }));
      this.setWalls([...rest, ...parts]);
      return;
    }
    // parede, porta, janela, parede de um lado: clique a clique
    const p = this.snapPt(w, e.ctrlKey || e.metaKey);
    if (!this.wallChain) {
      this.wallChain = { last: p };
      this.dirty = true;
      return;
    }
    const a = this.wallChain.last;
    if (Math.abs(a.x - p.x) < 0.01 && Math.abs(a.y - p.y) < 0.01) return;
    const seg = { id: wid(), x1: a.x, y1: a.y, x2: p.x, y2: p.y, t: mode === 'door' ? 'door' : mode === 'window' ? 'window' : 'wall' };
    if (mode === 'oneway') seg.one = 1;
    if (mode === 'door') seg.open = false;
    if (this.layers().length > 1 && this.table.activeLayer) seg.layer = this.table.activeLayer;
    this.setWalls(addOpening(this.table.walls || [], seg, wid));
    // porta é um trecho só; os outros continuam do último ponto
    this.wallChain = mode === 'door' ? null : { last: p };
  }
  roomAdd(w) {
    const gs = this.table.gridSize || 70;
    const k = Math.floor(w.x / gs) + ',' + Math.floor(w.y / gs);
    if (!this.roomCells.has(k)) {
      this.roomCells.add(k);
      this.dirty = true;
    }
  }
  eraseAt(e) {
    const s = this.wallAt(e);
    if (!s) return;
    const d = this.drag;
    this.setWalls((this.table.walls || []).filter((x) => x.id !== s.id), !d || d.first);
    if (d) d.first = false;
  }

  // Névoa vinda do servidor ({ cell, w, h, mask } ou null)
  setFog(data) {
    // o pincel de névoa foi removido: a mesa usa só a névoa dinâmica (visão, paredes e luz). Máscara antiga é ignorada.
    data = null;
    const key = data && data.mask ? data.mask.length + ':' + data.mask.slice(-40) : '';
    if (key === this.fogKey) return;
    this.fogKey = key;
    if (!key) {
      this.fog = null;
      this.dirty = true;
      return;
    }
    if (this.fogPainting) return; // o Mestre está pintando: a versão local é a mais nova
    FogMask.load(data, this.worldW, this.worldH).then((f) => {
      if (this.fogKey !== key) return;
      this.fog = f;
      this.dirty = true;
    });
  }
  setFogTool(tool) {
    this.fogTool = tool;
    this.canvas.style.cursor = tool ? 'crosshair' : '';
    this.dirty = true;
  }
  ensureFog() {
    if (!this.fog) {
      if (!this.fogTool.hide) return false;
      this.fog = new FogMask(this.worldW, this.worldH);
    }
    this.fog.resize(Math.max(this.fog.worldW, this.worldW), Math.max(this.fog.worldH, this.worldH));
    return true;
  }
  fogPaintAt(w, last) {
    if (!this.ensureFog()) return;
    const r = this.fogTool.size / 2;
    const o = { shape: this.fogTool.shape, soft: this.fogTool.soft };
    if (last) this.fog.stroke(last.x, last.y, w.x, w.y, r, this.fogTool.hide, o);
    else this.fog.paint(w.x, w.y, r, this.fogTool.hide, o);
    this.dirty = true;
  }
  // guarda o estado antes de cada pincelada (até 30) para poder desfazer
  pushFogUndo() {
    this.fogUndo.push(this.fog ? this.fog.snapshot() : null);
    if (this.fogUndo.length > 30) this.fogUndo.shift();
    if (this.opts.onFogUndoChange) this.opts.onFogUndoChange(this.fogUndo.length);
  }
  undoFog() {
    if (!this.fogUndo.length) return false;
    const s = this.fogUndo.pop();
    if (s) {
      if (!this.fog) this.fog = new FogMask(this.worldW, this.worldH);
      this.fog.restore(s);
      this.emitFog();
    } else {
      this.fog = null;
      this.fogKey = '';
      if (this.opts.onFogChange) this.opts.onFogChange(null);
    }
    this.dirty = true;
    if (this.opts.onFogUndoChange) this.opts.onFogUndoChange(this.fogUndo.length);
    return true;
  }
  emitFog() {
    if (!this.fog || !this.opts.onFogChange) return;
    const data = this.fog.toJSON();
    this.fogKey = data.mask.length + ':' + data.mask.slice(-40);
    this.opts.onFogChange(data);
  }

  // Camadas de mapa (andares). Versões antigas mandavam só mapUrl.
  layers() {
    const t = this.table;
    if (Array.isArray(t.maps)) return t.maps;
    return t.mapUrl ? [{ id: 'm0', url: t.mapUrl, visible: true }] : [];
  }
  layerHidden(id) {
    return !!id && this.layers().some((m) => m.id === id && m.visible === false);
  }
  // token num andar escondido (personagens dos jogadores acompanham o andar à mostra)
  tokLayerHidden(t) {
    return !isPCToken(t) && this.layerHidden(t.layer);
  }
  mapImage(url) {
    if (!url) return null;
    if (!this.mapImgs) this.mapImgs = new Map();
    let img = this.mapImgs.get(url);
    if (!img) {
      img = loadMedia(url, () => (this.dirty = true));
      this.mapImgs.set(url, img);
    }
    return img.complete && img.naturalWidth ? img : null;
  }

  updateTokenPos(id, x, y) {
    if (this.drag && this.drag.type === 'token' && this.drag.ids.includes(id)) return;
    const t = this.table.tokens.find((t) => t.id === id);
    if (t) {
      t.x = x;
      t.y = y;
      this.dirty = true;
    }
  }

  setSpeaking(set) {
    this.speaking = set;
    this.dirty = true;
  }

  ping(x, y, color) {
    this.pings.push({ x, y, color, t: performance.now() });
  }

  // centraliza a mesa: o mapa inteiro cabe na tela, no meio (com uma margem)
  fitView() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const w = this.worldW || 2100;
    const h = this.worldH || 1400;
    const z = Math.min(4, Math.max(0.15, Math.min(r.width / w, r.height / h) * 0.94));
    this.view.zoom = z;
    this.view.x = (r.width - w * z) / 2;
    this.view.y = (r.height - h * z) / 2;
    this.dirty = true;
  }

  centerOn(tokenId) {
    const t = this.table.tokens.find((t) => t.id === tokenId);
    if (!t) return;
    const gs = this.table.gridSize;
    const r = this.el.getBoundingClientRect();
    this.view.x = r.width / 2 - (t.x + 0.5) * gs * this.view.zoom;
    this.view.y = r.height / 2 - (t.y + 0.5) * gs * this.view.zoom;
    this.dirty = true;
  }

  // ---- pinos no mapa: marcadores do Caderno (kind 'note') e sons posicionais (kind 'sound') ----
  pinVisible(p) {
    return this.opts.isGM || ((p.kind === 'note' || p.kind === 'memo') && p.visible);
  }
  pinAt(e) {
    const pins = this.table.pins || [];
    if (!pins.length) return null;
    const w = this.toWorld(e);
    const gs = this.table.gridSize || 70;
    const r = 16 / this.view.zoom;
    for (let i = pins.length - 1; i >= 0; i--) {
      const p = pins[i];
      if (this.pinVisible(p) && !(p.kind === 'sound' && this.layerHidden(p.layer)) && Math.hypot(w.x - p.x * gs, w.y - p.y * gs) <= r) return p;
    }
    return null;
  }
  // ---- condição em foco: o selo se estica mostrando o nome (para o lado de fora do token) ----
  drawCondPill(ctx, h) {
    const { it, bx, by, br, right, label } = h;
    const k = Math.min(1, (performance.now() - (this.hoverCondT || 0)) / 140);
    const ease = 1 - Math.pow(1 - k, 3);
    if (k < 1) this.dirty = true; // continua animando
    const fs = Math.max(9, br * 1.05);
    ctx.save();
    ctx.font = `700 ${fs}px 'Roboto Condensed', Segoe UI, sans-serif`;
    const tw = ctx.measureText(label).width;
    const full = tw + br * 0.9;
    const w = full * ease;
    const x0 = right ? bx - br : bx + br - (2 * br + w);
    const pw = 2 * br + w;
    this.condPillRect = { x: x0, y: by - br, w: pw, h: br * 2 };
    ctx.beginPath();
    ctx.roundRect(x0, by - br, pw, br * 2, br);
    ctx.fillStyle = it.more ? '#263238' : it.c.color;
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = br * 0.8;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.stroke();
    // ícone fica na ponta do lado do token; o nome aparece conforme a pílula abre
    const icx = right ? bx : bx;
    if (it.more) {
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+' + it.more, icx, by + 0.5);
    } else {
      const ic = iconImage(it.c.icon, () => (this.dirty = true));
      if (ic) ctx.drawImage(ic, icx - br * 0.62, by - br * 0.62, br * 1.24, br * 1.24);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, by - br, pw, br * 2);
    ctx.clip();
    ctx.globalAlpha = ease;
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = right ? 'left' : 'right';
    ctx.fillText(label, right ? bx + br * 0.95 : bx - br * 0.95, by + 0.5);
    ctx.restore();
    ctx.restore();
  }
  condPillAt(e) {
    const r = this.condPillRect;
    if (!r) return false;
    const w = this.toWorld(e);
    return w.x >= r.x && w.x <= r.x + r.w && w.y >= r.y && w.y <= r.y + r.h;
  }
  condAt(e) {
    const w = this.toWorld(e);
    const list = this.condHits || [];
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      if (Math.hypot(w.x - c.x, w.y - c.y) <= c.r * 1.1) return c;
    }
    return null;
  }

  // ---- áudio anexado ao token: botãozinho de play embaixo do token (Mestre e o dono do token) ----
  canTokenSound(t) {
    return !!(t && t.sound && t.sound.url && (this.opts.isGM || (this.opts.isMine && this.opts.isMine(t))));
  }
  tokenSoundButton(t) {
    const gs = this.table.gridSize || 70;
    const sz = (t.size || 1) * gs;
    const r = Math.max(7 / this.view.zoom, Math.min(sz * 0.2, 13 / this.view.zoom));
    return { x: t.x * gs + sz / 2, y: t.y * gs + sz - r * 0.95, r };
  }
  tokenSoundAt(e) {
    const w = this.toWorld(e);
    for (const t of this.table.tokens) {
      if (!this.canTokenSound(t) || this.layerHidden(t.layer) || (this.isTokenHidden && this.isTokenHidden(t))) continue;
      const b = this.tokenSoundButton(t);
      if (Math.hypot(w.x - b.x, w.y - b.y) <= b.r * 1.15) return t;
    }
    return null;
  }
  drawTokenSounds(ctx) {
    const z = this.view.zoom;
    for (const t of this.table.tokens) {
      if (!this.canTokenSound(t) || this.layerHidden(t.layer) || (this.isTokenHidden && this.isTokenHidden(t))) continue;
      const b = this.tokenSoundButton(t);
      const playing = this.opts.pinPlaying ? this.opts.pinPlaying({ id: 'tk:' + t.id, sound: t.sound }) : false;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 5 / z;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = playing ? '#1f7a3d' : '#111416';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.5 / z;
      ctx.strokeStyle = this.hoverTokSound === t.id ? '#ffd36b' : '#fff';
      ctx.stroke();
      const bi = iconImage(playing ? (t.sound.loop === false ? 'square' : 'pause') : 'play', () => (this.dirty = true));
      if (bi) ctx.drawImage(bi, b.x - b.r * 0.55, b.y - b.r * 0.55, b.r * 1.1, b.r * 1.1);
      ctx.restore();
    }
  }
  // posição do botão de play/pause (à direita do pino)
  pinButton(p) {
    const gs = this.table.gridSize || 70;
    const r = 13 / this.view.zoom;
    return { x: p.x * gs + r * 2.05, y: p.y * gs, r: r * 0.78 };
  }
  pinButtonAt(e) {
    if (!this.hoverPin) return null;
    const p = (this.table.pins || []).find((x) => x.id === this.hoverPin);
    if (!p || p.kind !== 'sound') return null;
    const b = this.pinButton(p);
    const w = this.toWorld(e);
    return Math.hypot(w.x - b.x, w.y - b.y) <= b.r * 1.25 ? p : null;
  }
  drawPins(ctx, gs) {
    const pins = this.table.pins || [];
    if (!pins.length) return;
    const z = this.view.zoom;
    const r = 13 / z;
    for (const p of pins) {
      if (!this.pinVisible(p)) continue;
      const x = p.x * gs;
      const y = p.y * gs;
      const snd = p.kind === 'sound';
      if (snd && this.layerHidden(p.layer)) continue; // som de um andar escondido: não toca e some do mapa
      const lyOff = false;
      const off = snd && ((p.sound && p.sound.on === false) || lyOff);
      // som: o alcance aparece (só para o Mestre)
      if (snd && p.sound && !lyOff) {
        ctx.beginPath();
        ctx.arc(x, y, (p.sound.radius || 8) * gs, 0, Math.PI * 2);
        ctx.fillStyle = off ? 'rgba(140,140,140,0.05)' : 'rgba(80,160,230,0.07)';
        ctx.fill();
        ctx.setLineDash([6 / z, 6 / z]);
        ctx.strokeStyle = off ? 'rgba(160,160,160,0.35)' : 'rgba(110,180,240,0.5)';
        ctx.lineWidth = 1.5 / z;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const hiddenNote = !snd && !p.visible; // marcador ainda não revelado aos jogadores
      ctx.save();
      ctx.globalAlpha = lyOff ? 0.22 : hiddenNote || off ? 0.6 : 1;
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 6 / z;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = snd ? '#2f7fc4' : p.color || (p.kind === 'memo' ? '#c9a227' : '#c62828');
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2 / z;
      ctx.strokeStyle = '#fff';
      if (hiddenNote) ctx.setLineDash([3 / z, 3 / z]);
      ctx.stroke();
      ctx.setLineDash([]);
      const playing = snd && this.opts.pinPlaying ? this.opts.pinPlaying(p) : !off;
      const ic = iconImage(snd ? (playing ? 'volume-2' : 'volume-x') : p.kind === 'memo' ? 'sticky-note' : 'notebook-pen', () => (this.dirty = true));
      if (ic) ctx.drawImage(ic, x - r * 0.6, y - r * 0.6, r * 1.2, r * 1.2);
      // play/pause ao passar o mouse (Mestre)
      if (snd && this.opts.isGM && this.hoverPin === p.id) {
        const b = this.pinButton(p);
        ctx.globalAlpha = 1;
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 5 / z;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fillStyle = '#111416';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 1.5 / z;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        const bi = iconImage(playing ? 'pause' : 'play', () => (this.dirty = true));
        if (bi) ctx.drawImage(bi, b.x - b.r * 0.55, b.y - b.r * 0.55, b.r * 1.1, b.r * 1.1);
      }
      // nome embaixo (quando dá para ler)
      if (p.title && z > 0.35) {
        const fs = 11 / z;
        ctx.font = '700 ' + fs + "px 'Roboto Condensed', Segoe UI, sans-serif";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const tw = ctx.measureText(p.title).width;
        ctx.fillStyle = 'rgba(12,14,16,0.82)';
        ctx.fillRect(x - tw / 2 - 4 / z, y + r + 3 / z, tw + 8 / z, fs * 1.35);
        ctx.fillStyle = '#fff';
        ctx.fillText(p.title, x, y + r + 4 / z);
      }
      ctx.restore();
    }
  }
  // centro da tela, em quadrados (quem ouve os sons quando não há token)
  viewCenter() {
    const gs = this.table.gridSize || 70;
    const r = this.canvas.getBoundingClientRect();
    return { x: (r.width / 2 - this.view.x) / this.view.zoom / gs, y: (r.height / 2 - this.view.y) / this.view.zoom / gs };
  }

  toWorld(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.view.x) / this.view.zoom, y: (e.clientY - r.top - this.view.y) / this.view.zoom };
  }

  hit(e) {
    const w = this.toWorld(e);
    const gs = this.table.gridSize;
    const hide = this.dynActive() && this.lastVis && !this.opts.isGM;
    const toks = [...this.table.tokens].reverse().filter((t) => !hide || (this.opts.isMine && this.opts.isMine(t)) || tokenVisible(this.lastVis, t, gs));
    const pad = e.pointerType === 'touch' ? 14 / this.view.zoom : 0;
    const dist = (t) => {
      const s = (t.size || 1) * gs;
      return Math.hypot(w.x - (t.x * gs + s / 2), w.y - (t.y * gs + s / 2)) - s / 2;
    };
    const exact = toks.find((t) => dist(t) <= 0);
    if (exact || !pad) return exact;
    // fora de todos: o mais perto dentro da folga
    let best = null;
    for (const t of toks) if (dist(t) <= pad && (!best || dist(t) < dist(best))) best = t;
    return best || undefined;
  }

  // ---- Medir quadrado: arrastar de canto a canto sobre um quadrado (ou bloco) da grade desenhada no mapa ----
  // cb({ x0, y0, x1, y1 } em px do mundo, nx, ny). Esc ou "Cancelar" desiste.
  startGridMeasure(cb) {
    this.stopGridMeasure();
    this.cancelPlacement();
    const hint = document.createElement('div');
    hint.className = 'place-hint grid-hint';
    hint.innerHTML = `<span><b>Arraste de canto a canto</b> sobre um quadrado da grade do mapa</span>
      <label title="Medir vários quadrados de uma vez deixa a grade mais precisa">Quadrados na medida <input type="number" min="1" max="60" value="1" data-n="x"> × <input type="number" min="1" max="60" value="1" data-n="y"></label>
      <button type="button" data-n="cancel">Cancelar</button>`;
    (this.canvas.parentElement || this.el).appendChild(hint);
    const g = { cb, hint, nx: 1, ny: 1 };
    hint.querySelectorAll('input').forEach((inp) => (inp.onchange = () => (g['n' + inp.dataset.n] = Math.max(1, Math.min(60, Math.round(Number(inp.value) || 1))))));
    hint.querySelector('[data-n=cancel]').onclick = () => this.stopGridMeasure();
    hint.onpointerdown = (e) => e.stopPropagation();
    g.onKey = (e) => {
      if (e.key === 'Escape') this.stopGridMeasure();
    };
    document.addEventListener('keydown', g.onKey);
    this.gridTool = g;
    this.canvas.style.cursor = 'crosshair';
    this.dirty = true;
  }
  stopGridMeasure() {
    const g = this.gridTool;
    if (!g) return;
    g.hint.remove();
    document.removeEventListener('keydown', g.onKey);
    this.gridTool = null;
    if (this.drag && this.drag.type === 'gridMeasure') this.drag = null;
    this.canvas.style.cursor = '';
    this.dirty = true;
  }
  // mostra a grade por alguns segundos (para conferir depois de medir ou ao ligar o ímã)
  flashGrid(ms = 4000) {
    this.gridFlash = performance.now() + ms;
    this.dirty = true;
  }
  drawGridOverlay(ctx, gs) {
    const d = this.drag;
    const now = performance.now();
    // retângulo sendo medido, já dividido nos quadrados informados
    if (this.gridTool && d && d.type === 'gridMeasure') {
      const z = this.view.zoom;
      const x0 = Math.min(d.x0, d.x1);
      const y0 = Math.min(d.y0, d.y1);
      const w = Math.abs(d.x1 - d.x0);
      const h = Math.abs(d.y1 - d.y0);
      ctx.save();
      ctx.fillStyle = 'rgba(79,195,247,0.18)';
      ctx.fillRect(x0, y0, w, h);
      ctx.strokeStyle = '#4fc3f7';
      ctx.lineWidth = 2 / z;
      ctx.strokeRect(x0, y0, w, h);
      ctx.lineWidth = 1 / z;
      ctx.setLineDash([4 / z, 3 / z]);
      ctx.beginPath();
      for (let i = 1; i < this.gridTool.nx; i++) {
        ctx.moveTo(x0 + (w * i) / this.gridTool.nx, y0);
        ctx.lineTo(x0 + (w * i) / this.gridTool.nx, y0 + h);
      }
      for (let i = 1; i < this.gridTool.ny; i++) {
        ctx.moveTo(x0, y0 + (h * i) / this.gridTool.ny);
        ctx.lineTo(x0 + w, y0 + (h * i) / this.gridTool.ny);
      }
      ctx.stroke();
      ctx.restore();
    }
    if (!this.gridFlash || now > this.gridFlash) return;
    // grade da mesa (cada quadrado = 1,5 m), com o início medido no mapa
    const left = this.gridFlash - now;
    const o = this.table.gridOff || { x: 0, y: 0 };
    const W = this.worldW || gs * 30;
    const H = this.worldH || gs * 20;
    ctx.save();
    ctx.globalAlpha = Math.min(1, left / 600);
    ctx.strokeStyle = 'rgba(79,195,247,0.75)';
    ctx.lineWidth = 1.5 / this.view.zoom;
    ctx.beginPath();
    for (let x = (o.x % 1) * gs; x <= W; x += gs) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = (o.y % 1) * gs; y <= H; y += gs) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // ---- esferas de edição do token selecionado (Mestre): girar, tamanho e endireitar ----
  handleToken() {
    if (!this.opts.onTokenEdit || this.selected.size !== 1 || this.fogTool || this.wallTool || this.placing || this.gridTool || this.trapTool) return null;
    const t = this.tokById([...this.selected][0]);
    if (!t || t.locked || this.tokLayerHidden(t)) return null;
    // o Mestre edita qualquer token; o jogador, só o próprio
    if (!this.opts.isGM && !(this.opts.isMine && this.opts.isMine(t))) return null;
    return t;
  }
  handlesFor(t) {
    const gs = this.table.gridSize;
    const z = this.view.zoom;
    const s = (t.size || 1) * gs;
    const cx = t.x * gs + s / 2;
    const cy = t.y * gs + s / 2;
    const r = s / 2;
    // em volta do token, com um respiro da borda: girar em cima, tamanho à direita e endireitar à esquerda
    const off = r + (13 + 8) / z; // raio da esfera + 8 px de espaço
    return {
      cx, cy, r,
      list: [
        { k: 'rot', x: cx, y: cy - off, icon: 'rotate-cw', tip: 'Arraste em volta do token para girar (Shift: livre, sem os passos de 15°)' },
        { k: 'size', x: cx + off, y: cy, icon: 'scaling', tip: 'Arraste para fora ou para dentro para mudar o tamanho (Shift: ajuste fino)' },
        { k: 'reset', x: cx - off, y: cy, icon: 'navigation-2', tip: 'Endireitar: o token volta a olhar para cima (0°)' }
      ]
    };
  }
  handleAt(e) {
    const t = this.handleToken();
    if (!t) return null;
    const w = this.toWorld(e);
    const hs = this.handlesFor(t);
    const R = 17 / this.view.zoom;
    const h = hs.list.find((h) => Math.hypot(w.x - h.x, w.y - h.y) <= R);
    return h ? { t, h, hs } : null;
  }
  drawHandles(ctx) {
    const t = this.handleToken();
    if (!t) return;
    const z = this.view.zoom;
    const hs = this.handlesFor(t);
    const R = 13 / z;
    const d = this.drag;
    const active = d && (d.type === 'tokRot' || d.type === 'tokSize') ? (d.type === 'tokRot' ? 'rot' : 'size') : null;
    ctx.save();
    if (active === 'rot') {
      // enquanto gira: círculo-guia e um traço mostrando para onde o token olha (0° = para cima)
      ctx.beginPath();
      ctx.arc(hs.cx, hs.cy, hs.r + 6 / z, 0, Math.PI * 2);
      ctx.setLineDash([5 / z, 5 / z]);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.5 / z;
      ctx.stroke();
      ctx.setLineDash([]);
      const fa = (((Number(t.rotation) || 0) - 90) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(hs.cx + Math.cos(fa) * hs.r, hs.cy + Math.sin(fa) * hs.r);
      ctx.lineTo(hs.cx + Math.cos(fa) * (hs.r + 14 / z), hs.cy + Math.sin(fa) * (hs.r + 14 / z));
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3 / z;
      ctx.stroke();
    }
    for (const h of hs.list) {
      const on = active === h.k || this.hoverHandle === h.k;
      const rr = on ? R * 1.18 : R;
      // esfera: gradiente com brilho no alto à esquerda
      const g = ctx.createRadialGradient(h.x - rr * 0.35, h.y - rr * 0.4, rr * 0.1, h.x, h.y, rr);
      g.addColorStop(0, 'rgba(255,255,255,0.32)');
      g.addColorStop(0.4, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 6 / z;
      ctx.beginPath();
      ctx.arc(h.x, h.y, rr, 0, Math.PI * 2);
      ctx.fillStyle = on ? '#2e3337' : '#141618'; // quase preto
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 1.5 / z;
      ctx.strokeStyle = on ? '#ffffff' : 'rgba(255,255,255,0.4)'; // borda clara: aparece em mapa escuro
      ctx.stroke();
      const ic = iconImage(h.icon, () => (this.dirty = true));
      if (ic) ctx.drawImage(ic, h.x - rr * 0.55, h.y - rr * 0.55, rr * 1.1, rr * 1.1);
    }
    // valor enquanto arrasta (ângulo ou tamanho)
    if (active) {
      const num = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
      const txt = active === 'rot' ? Math.round(Number(t.rotation) || 0) + '°' : num(t.size || 1) + ' quadrado(s) • ' + num((t.size || 1) * 1.5) + ' m';
      const fs = 12 / z;
      ctx.font = '700 ' + fs + "px 'Roboto Condensed', Segoe UI, sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(txt).width;
      const ly = hs.cy - hs.r - 28 / z;
      ctx.fillStyle = 'rgba(18,24,28,0.9)';
      ctx.fillRect(hs.cx - tw / 2 - 6 / z, ly - fs * 0.8, tw + 12 / z, fs * 1.6);
      ctx.fillStyle = '#fff';
      ctx.fillText(txt, hs.cx, ly);
    }
    ctx.restore();
  }
  // teclado (WASD): anda um quadrado em relação à frente do token. A frente é a rotação arredondada
  // para 45°, então com o token virado na diagonal o W anda na diagonal.
  // fwd: 1 frente / -1 trás; side: 1 direita / -1 esquerda. Devolve false se uma parede bloqueou.
  stepToken(id, fwd, side) {
    const tk = this.tokById(id);
    if (!tk || tk.locked) return false;
    const a = ((Math.round((Number(tk.rotation) || 0) / 45) * 45) * Math.PI) / 180;
    const fx = Math.round(Math.sin(a));
    const fy = -Math.round(Math.cos(a));
    // direita = frente girada 90° no sentido horário
    const dx = fx * fwd + -fy * side;
    const dy = fy * fwd + fx * side;
    if (!dx && !dy) return false;
    const gs = this.table.gridSize;
    if (this.collides()) {
      const h = ((tk.size || 1) * gs) / 2;
      if (moveBlocked(tk.x * gs + h, tk.y * gs + h, (tk.x + dx) * gs + h, (tk.y + dy) * gs + h, wallSegs(activeWalls(this.table), gs))) return false;
    }
    tk.x = Math.round((tk.x + dx) * 1000) / 1000;
    tk.y = Math.round((tk.y + dy) * 1000) / 1000;
    if (this.opts.onMove) this.opts.onMove(id, tk.x, tk.y, true);
    this.dirty = true;
    return true;
  }
  // teclado (Q/E): gira o token 45° (de 45 em 45; vindo de um ângulo solto, encaixa no próximo)
  turnToken(id, dir) {
    const tk = this.tokById(id);
    if (!tk || !this.opts.onTokenEdit) return;
    const r = Number(tk.rotation) || 0;
    const n = dir > 0 ? Math.floor(r / 45 + 1e-6) * 45 + 45 : Math.ceil(r / 45 - 1e-6) * 45 - 45;
    tk.rotation = ((n % 360) + 360) % 360;
    this.opts.onTokenEdit(id, { rotation: tk.rotation }, true);
    this.dirty = true;
  }

  // envia a mudança (no máximo a cada 90 ms enquanto arrasta; sempre no fim)
  sendTokenEdit(d, patch, final) {
    d.patch = Object.assign(d.patch || {}, patch);
    const now = performance.now();
    if (!final && now - (d.sent || 0) < 90) return;
    d.sent = now;
    this.opts.onTokenEdit(d.id, final ? d.patch : patch, final);
  }

  selectedTokens() {
    return this.table.tokens.filter((t) => this.selected.has(t.id));
  }
  select(ids) {
    this.selected = new Set(ids);
    this.selectedId = ids.length ? ids[ids.length - 1] : null;
    this.dirty = true;
  }
  tokById(id) {
    return this.table.tokens.find((t) => t.id === id);
  }

  onDown(e) {
    const w = this.toWorld(e);
    if (this.placing && e.button === 0) {
      const p = this.placing;
      const gs = this.table.gridSize;
      const size = (p.opts && p.opts.size) || 1;
      this.cancelPlacement();
      p.cb(Math.round((w.x / gs - size / 2) * 100) / 100, Math.round((w.y / gs - size / 2) * 100) / 100);
      return;
    }
    if (this.placing && e.button === 2) {
      this.cancelPlacement();
      return;
    }
    if (this.trapTool && e.button === 0 && !this.spaceDown) {
      try { this.canvas.setPointerCapture(e.pointerId); } catch {}
      const c = this.cellAt(w);
      this.drag = { type: 'trapArea', a: c, b: c };
      this.dirty = true;
      return;
    }
    if (this.trapTool && e.button === 2) {
      this.cancelTrapArea();
      return;
    }
    // botão direito: pode arrastar o mapa (se soltar sem mover, abre o menu)
    if (e.button === 2) {
      try { this.canvas.setPointerCapture(e.pointerId); } catch {}
      this.drag = { type: 'pan', right: true, sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y };
      return;
    }
    try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    // áreas de efeito e desenho (Mestre e jogadores)
    if (this.mt && (this.mt.tryDelete(e, w) || this.mt.down(e, w))) return;
    if (this.wallTool && e.button === 0 && !this.spaceDown) {
      this.wallDown(e, w);
      return;
    }
    // pincel da névoa (só o Mestre): arrastar pinta/revela; o botão do meio continua movendo o mapa
    if (this.fogTool && e.button === 0) {
      this.pushFogUndo();
      this.fogPainting = true;
      const shape = this.fogTool.shape;
      if (shape === 'rect') this.drag = { type: 'fogRect', x0: w.x, y0: w.y, x1: w.x, y1: w.y };
      else if (shape === 'lasso') this.drag = { type: 'fogLasso', pts: [[w.x, w.y]] };
      else {
        this.drag = { type: 'fog', last: w, sent: performance.now() };
        this.fogPaintAt(w, null);
      }
      return;
    }
    // régua: Shift + arrastar (ou a ferramenta Medir). Com o Shift seguro, cada clique marca uma parada
    if ((e.shiftKey || this.rulerTool) && e.button === 0 && !this.spaceDown) {
      const p = this.rulerPoint(w, e.ctrlKey || e.metaKey);
      if (this.ruler) {
        const last = this.ruler.pts[this.ruler.pts.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 2 && this.ruler.pts.length < 23) this.ruler.pts.push(p);
        this.ruler.cur = p;
      } else this.ruler = { pts: [p], cur: p };
      this.drag = { type: 'ruler', sx: e.clientX, sy: e.clientY };
      this.rulerSend();
      this.dirty = true;
      return;
    }
    const pan = () => (this.drag = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y });
    if (e.button !== 0 || this.spaceDown) {
      pan();
      return;
    }
    if (this.gridTool) {
      this.drag = { type: 'gridMeasure', x0: w.x, y0: w.y, x1: w.x, y1: w.y };
      this.dirty = true;
      return;
    }
    // play do áudio anexado ao token (Mestre e o dono do token)
    const ts = this.opts.onTokenSound ? this.tokenSoundAt(e) : null;
    if (ts) {
      this.opts.onTokenSound(ts);
      this.dirty = true;
      return;
    }
    // botão de play/pause do pino de som (aparece ao passar o mouse, só para o Mestre)
    const pb = this.opts.isGM ? this.pinButtonAt(e) : null;
    if (pb) {
      if (this.opts.onPinToggle) this.opts.onPinToggle(pb);
      return;
    }
    // pinos (marcadores do Caderno / sons): clique abre, o Mestre arrasta para mover
    const pin = this.pinAt(e);
    if (pin) {
      this.drag = { type: 'pin', id: pin.id, sx: e.clientX, sy: e.clientY, ox: pin.x, oy: pin.y, w0: w, moved: false };
      return;
    }
    const hh = this.handleAt(e);
    if (hh) {
      const { t: ht, h } = hh;
      if (h.k === 'reset') {
        ht.rotation = 0;
        this.opts.onTokenEdit(ht.id, { rotation: 0 }, true);
      } else if (h.k === 'rot') this.drag = { type: 'tokRot', id: ht.id, rot0: Number(ht.rotation) || 0, a0: Math.atan2(w.y - hh.hs.cy, w.x - hh.hs.cx) };
      else {
        const s0 = ht.size || 1;
        const gcx = ht.x + s0 / 2;
        const gcy = ht.y + s0 / 2;
        // centro no meio de um quadrado ou num canto da grade: o token está alinhado
        const go = this.table.gridOff || { x: 0, y: 0 };
        const grid = !!this.table.snap || (Number.isInteger(Math.round((gcx - go.x) * 200) / 100) && Number.isInteger(Math.round((gcy - go.y) * 200) / 100));
        this.drag = { type: 'tokSize', id: ht.id, s0, d0: Math.hypot(w.x - hh.hs.cx, w.y - hh.hs.cy), gcx, gcy, grid, x0: ht.x, y0: ht.y };
      }
      this.dirty = true;
      return;
    }
    const tok = this.hit(e);
    // selo de uma armadilha (Mestre): clique abre, arrastar move
    const trap = !tok && this.opts.onTrapClick ? trapAt(this, w) : null;
    if (trap) {
      this.drag = { type: 'trap', id: trap.id, sx: e.clientX, sy: e.clientY, ox: trap.x, oy: trap.y, w0: w, moved: false };
      return;
    }
    const add = e.ctrlKey || e.metaKey;
    // segurar o clique no token (sem arrastar) projeta a arte dele
    if (tok && !add && this.opts.onTokenHold) this.startHold(tok, e);
    if (tok) {
      if (add && this.opts.boxSelect) {
        // Ctrl+clique: põe/tira da seleção
        const ids = [...this.selected];
        this.select(this.selected.has(tok.id) ? ids.filter((x) => x !== tok.id) : [...ids, tok.id]);
      } else if (!this.selected.has(tok.id)) this.select([tok.id]);
      if (this.opts.onSelect) this.opts.onSelect(tok);
      // arrasta todos os selecionados que esta pessoa pode mover
      const gs = this.table.gridSize;
      let group = this.selectedTokens().filter((x) => !x.locked && this.opts.canMove && this.opts.canMove(x));
      if (group.some((x) => x.id === tok.id)) {
        // tokens presos a um dos arrastados não são enviados (o servidor os leva junto); só acompanham na tela
        const ids = new Set(group.map((x) => x.id));
        const rootOf = (t) => {
          let c = t.attachTo ? this.tokById(t.attachTo) : null;
          for (let i = 0; c && i < 30; i++) {
            if (ids.has(c.id)) return c.id;
            c = c.attachTo ? this.tokById(c.attachTo) : null;
          }
          return null;
        };
        group = group.filter((x) => x.id === tok.id || !rootOf(x));
        const gIds = new Set(group.map((x) => x.id));
        const kids = {};
        ids.clear();
        gIds.forEach((i) => ids.add(i));
        for (const k of this.table.tokens) {
          if (gIds.has(k.id) || !k.attachTo) continue;
          const r = rootOf(k);
          if (r) kids[k.id] = { x: k.x, y: k.y, root: r };
        }
        this.drag = { type: 'token', ids: group.map((x) => x.id), start: { x: w.x, y: w.y }, orig: Object.fromEntries(group.map((x) => [x.id, { x: x.x, y: x.y }])), kids, last: 0, gs };
      } else pan();
    } else if (this.opts.boxSelect) {
      this.drag = { type: 'box', add, base: add ? [...this.selected] : [] };
      this.box = { x0: w.x, y0: w.y, x1: w.x, y1: w.y };
    } else {
      // jogador: arrastar o vazio move o mapa; um clique (sem arrastar) no vazio tira a seleção do token
      pan();
      this.drag.empty = true;
    }
    this.dirty = true;
  }

  // ---- armadilhas ----
  // quadrado da grade sob um ponto do mundo
  cellAt(w) {
    const gs = this.table.gridSize || 70;
    const o = this.table.gridOff || { x: 0, y: 0 };
    return { x: Math.floor(w.x / gs - o.x + 1e-9) + o.x, y: Math.floor(w.y / gs - o.y + 1e-9) + o.y };
  }
  // marcar a área: clique = um quadrado, arrastar = retângulo. cb({ x, y, w, h }) em quadrados
  startTrapArea(label, cb) {
    this.cancelTrapArea();
    this.cancelPlacement();
    this.select([]);
    const hint = document.createElement('div');
    hint.className = 'place-hint';
    hint.innerHTML = `<b>${esc(label)}</b>: clique num quadrado ou arraste para cobrir vários <small>(Esc cancela)</small>`;
    (this.canvas.parentElement || this.el).appendChild(hint);
    const onKey = (e) => e.key === 'Escape' && this.cancelTrapArea();
    document.addEventListener('keydown', onKey);
    this.trapTool = { cb, hint, onKey };
    this.canvas.style.cursor = 'crosshair';
    this.dirty = true;
  }
  cancelTrapArea() {
    const t = this.trapTool;
    if (!t) return;
    t.hint.remove();
    document.removeEventListener('keydown', t.onKey);
    this.trapTool = null;
    if (this.drag && this.drag.type === 'trapArea') this.drag = null;
    this.canvas.style.cursor = '';
    this.dirty = true;
  }
  // onde o token está na tela agora: centro e diâmetro em pixels (null se não está à vista)
  tokenScreen(id) {
    const t = this.tokById(id);
    if (!t) return null;
    const gs = this.table.gridSize || 70;
    const c = [(t.x + (t.size || 1) / 2) * gs, (t.y + (t.size || 1) / 2) * gs];
    if (!this.opts.isGM && ((this.fog && this.fog.isHidden(...c)) || (this.dynActive() && this.lastVis && !pointVisible(this.lastVis, ...c)))) return null;
    const r = this.canvas.getBoundingClientRect();
    const x = r.left + this.view.x + c[0] * this.view.zoom;
    const y = r.top + this.view.y + c[1] * this.view.zoom;
    return r.width && x > r.left && x < r.right && y > r.top && y < r.bottom ? { x, y, d: (t.size || 1) * gs * this.view.zoom } : null;
  }
  // o monstro voltou na segunda fase: o token salta, gira e cai (chega antes da mesa com a forma nova)
  playPhase(d) {
    if (!d || !d.id || !d.from) return;
    const f = makePhaseFx(d, this.fxLight);
    this.flips.set(d.id, f);
    // quem não enxerga o monstro (névoa ou fora da visão) também não ouve: o som entregaria que ele está ali
    const t = this.tokById(d.id) || d.from;
    const gs = this.table.gridSize || 70;
    const c = [(t.x + (t.size || 1) / 2) * gs, (t.y + (t.size || 1) / 2) * gs];
    const blind = !this.opts.isGM && ((this.fog && this.fog.isHidden(...c)) || (this.dynActive() && this.lastVis && !pointVisible(this.lastVis, ...c)));
    if (!blind) playPhaseSound(f);
    this.dirty = true;
  }
  // a armadilha disparou: animação no mapa. Devolve true se a área está à vista na tela
  playTrap(d) {
    this.trapFx = this.trapFx.slice(-5);
    // o anel de "atingido" não entrega a posição de quem está fora da visão do jogador
    if (this.dynActive() && this.lastVis && d.hits) {
      const g = this.table.gridSize || 70;
      d = Object.assign({}, d, { hits: d.hits.filter((q) => pointVisible(this.lastVis, q.x * g, q.y * g)) });
    }
    const fx = makeTrapFx(d, this.table, this.fxLight);
    this.trapFx.push(fx);
    this.dirty = true;
    const gs = this.table.gridSize || 70;
    const r = this.canvas.getBoundingClientRect();
    const sx = (d.x + d.w / 2) * gs * this.view.zoom + this.view.x;
    const sy = (d.y + d.h / 2) * gs * this.view.zoom + this.view.y;
    const seen = r.width > 0 && sx > 0 && sy > 0 && sx < r.width && sy < r.height;
    playTrapSound(fx, seen ? 1 : 0.5);
    return seen;
  }

  // ---- colocar tokens: o próximo clique no mapa escolhe o lugar (Esc cancela) ----
  // opts: { label, size (quadrados de cada token), count }  cb(x, y) em quadrados
  startPlacement(opts, cb) {
    this.cancelPlacement();
    const hint = document.createElement('div');
    hint.className = 'place-hint';
    hint.innerHTML = `<b>Clique no mapa</b> onde ${opts.label || 'o token vai aparecer'} <small>(Esc cancela)</small>`;
    (this.canvas.parentElement || this.el).appendChild(hint);
    const onKey = (e) => {
      if (e.key === 'Escape') this.cancelPlacement();
    };
    document.addEventListener('keydown', onKey);
    this.placing = { opts, cb, hint, onKey };
    this.canvas.style.cursor = 'crosshair';
    this.dirty = true;
  }
  cancelPlacement() {
    const p = this.placing;
    if (!p) return;
    p.hint.remove();
    document.removeEventListener('keydown', p.onKey);
    this.placing = null;
    this.canvas.style.cursor = '';
    this.dirty = true;
  }

  // ---- segurar o clique: projeção da arte do token ----
  startHold(tok, e) {
    this.cancelHold();
    const HOLD_MS = 600;
    const hold = (this.hold = { id: tok.id, t0: performance.now(), ms: HOLD_MS, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' });
    // decide só no quadro seguinte: com a página ocupada (celular fraco, mapa grande carregando), um movimento feito
    // logo depois de apertar chega atrasado; ele é entregue antes do quadro e cancela o segurar. Sem isso, o arrasto
    // virava "segurar": abria a arte e o token não saía do lugar.
    hold.timer = setTimeout(() => requestAnimationFrame(() => {
      if (this.hold !== hold) return;
      // no toque é comum encostar o dedo, esperar e só então arrastar: o arrasto continua valendo,
      // e a arte só abre se o dedo sair do token sem ter arrastado (ver onUp)
      if (hold.touch) {
        hold.ready = true;
        this.dirty = true;
        return;
      }
      this.hold = null;
      // desfaz um arrasto mínimo que tenha começado e solta o token no lugar
      const d = this.drag;
      if (d && d.type === 'token') {
        for (const id of d.ids) {
          const tk = this.tokById(id);
          if (tk && d.orig[id]) {
            tk.x = d.orig[id].x;
            tk.y = d.orig[id].y;
          }
        }
      }
      this.drag = null;
      this.dirty = true;
      const cur = this.tokById(tok.id);
      if (cur) this.opts.onTokenHold(cur);
    }), HOLD_MS);
  }
  cancelHold() {
    if (this.hold) clearTimeout(this.hold.timer);
    if (this.hold) this.dirty = true;
    this.hold = null;
  }

  onMove(e) {
    const mw = this.toWorld(e);
    this.lastMouse = mw; // último ponto do mouse no mapa (colar tokens, notas...)
    if (this.ruler) {
      this.ruler.cur = this.rulerPoint(mw, e.ctrlKey || e.metaKey);
      this.rulerSend();
      this.dirty = true;
      if (!this.drag || this.drag.type === 'ruler') return;
    }
    if (this.mt && this.mt.move(e, mw)) return;
    if (this.placing) {
      this.mouseWorld = this.toWorld(e);
      this.dirty = true;
    }
    if (this.hold && Math.hypot(e.clientX - this.hold.x, e.clientY - this.hold.y) > 6) this.cancelHold();
    if (this.fogTool || this.wallTool) {
      this.mouseWorld = this.toWorld(e);
      this.mouseFree = e.ctrlKey || e.metaKey;
      this.dirty = true;
    }
    if (this.trapTool && !this.drag) {
      this.mouseWorld = mw;
      this.dirty = true;
      return;
    }
    if (!this.drag) {
      const hh = this.handleAt(e);
      const hk = hh ? hh.h.k : null;
      if (hk !== this.hoverHandle) {
        this.hoverHandle = hk;
        this.dirty = true;
      }
      if (hh) {
        this.canvas.style.cursor = hk === 'size' ? 'nwse-resize' : hk === 'rot' ? 'grab' : 'pointer';
        if (this.canvas.title !== hh.h.tip) this.canvas.title = hh.h.tip;
        return;
      }
      if (!this.fogTool && !this.wallTool && !this.gridTool) {
        const tsb = this.opts.onTokenSound ? this.tokenSoundAt(e) : null;
        if ((tsb ? tsb.id : null) !== (this.hoverTokSound || null)) {
          this.hoverTokSound = tsb ? tsb.id : null;
          this.dirty = true;
        }
        if (tsb) {
          this.canvas.style.cursor = 'pointer';
          const on = this.opts.pinPlaying && this.opts.pinPlaying({ id: 'tk:' + tsb.id, sound: tsb.sound });
          const tip = `${on ? (tsb.sound.loop === false ? 'Parar' : 'Pausar') : 'Tocar'}: ${tsb.sound.name || 'áudio do token'}`;
          if (this.canvas.title !== tip) this.canvas.title = tip;
          return;
        }
        const pbt = this.opts.isGM ? this.pinButtonAt(e) : null;
        const pin = pbt || this.pinAt(e);
        const hp = pin && pin.kind === 'sound' ? pin.id : null;
        if (hp !== this.hoverPin) {
          // o botão continua visível enquanto o mouse está no pino ou no botão
          if (hp || !this.pinButtonAt(e)) {
            this.hoverPin = hp;
            this.dirty = true;
          }
        }
        if (pbt) {
          this.canvas.style.cursor = 'pointer';
          const tip = this.opts.pinPlaying && this.opts.pinPlaying(pbt) ? 'Pausar' : 'Tocar';
          if (this.canvas.title !== tip) this.canvas.title = tip;
          return;
        }
        if (pin) {
          this.canvas.style.cursor = 'pointer';
          const tip = pin.title || (pin.kind === 'sound' ? 'Som ambiente' : 'Marcador');
          if (this.canvas.title !== tip) this.canvas.title = tip;
          return;
        }
        const ch = this.condAt(e);
        // a pílula aberta continua em foco enquanto o mouse passa por cima dela
        const keep = !ch && this.hoverCondKey && this.condPillAt && this.condPillAt(e);
        const ck = ch ? ch.key : keep ? this.hoverCondKey : null;
        if (ck !== this.hoverCondKey) {
          this.hoverCondKey = ck;
          this.hoverCondT = performance.now();
          this.dirty = true;
        }
        const h = this.hit(e);
        const tr = !h && this.opts.onTrapClick ? trapAt(this, mw) : null;
        if ((tr ? tr.id : null) !== (this.hoverTrap || null)) {
          this.hoverTrap = tr ? tr.id : null;
          this.dirty = true;
        }
        if (tr) {
          this.canvas.style.cursor = 'pointer';
          const tip = `Armadilha: ${tr.name} (clique para editar, arraste para mover)`;
          if (this.canvas.title !== tip) this.canvas.title = tip;
          return;
        }
        this.canvas.style.cursor = h ? (h.locked ? 'default' : 'pointer') : this.opts.boxSelect ? 'crosshair' : 'grab';
        const tip = h ? [h.showName === false && !this.opts.isGM ? '' : h.name, ...(h.conditions || [])].filter(Boolean).join(' • ') : '';
        if (this.canvas.title !== tip) this.canvas.title = tip;
        const hid = h ? h.id : null;
        if (hid !== this.hoverId) {
          this.hoverId = hid;
          this.dirty = true;
        }
      }
      return;
    }
    const d = this.drag;
    if (d.type === 'trapArea') {
      d.b = this.cellAt(mw);
      this.dirty = true;
      return;
    }
    if (d.type === 'trap') {
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
      d.moved = true;
      const t = (this.table.traps || []).find((x) => x.id === d.id);
      if (!t) return;
      // anda de quadrado em quadrado
      t.x = Math.round((d.ox + Math.round((mw.x - d.w0.x) / this.table.gridSize)) * 1000) / 1000;
      t.y = Math.round((d.oy + Math.round((mw.y - d.w0.y) / this.table.gridSize)) * 1000) / 1000;
      this.dirty = true;
      return;
    }
    if (d.type === 'pin') {
      if (!this.opts.isGM) return;
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
      d.moved = true;
      const p = (this.table.pins || []).find((x) => x.id === d.id);
      if (!p) return;
      const w = this.toWorld(e);
      const gs = this.table.gridSize;
      p.x = Math.round((d.ox + (w.x - d.w0.x) / gs) * 100) / 100;
      p.y = Math.round((d.oy + (w.y - d.w0.y) / gs) * 100) / 100;
      this.dirty = true;
      return;
    }
    if (d.type === 'gridMeasure') {
      const w = this.toWorld(e);
      d.x1 = w.x;
      d.y1 = w.y;
      this.dirty = true;
      return;
    }
    if (d.type === 'tokRot' || d.type === 'tokSize') {
      const tk = this.tokById(d.id);
      if (!tk) return;
      const w = this.toWorld(e);
      const gs = this.table.gridSize;
      if (d.type === 'tokRot') {
        const s = (tk.size || 1) * gs;
        let deg = d.rot0 + ((Math.atan2(w.y - (tk.y * gs + s / 2), w.x - (tk.x * gs + s / 2)) - d.a0) * 180) / Math.PI;
        deg = e.shiftKey ? Math.round(deg) : Math.round(deg / 15) * 15;
        deg = ((deg % 360) + 360) % 360;
        this.canvas.style.cursor = 'grabbing';
        if (deg !== (Number(tk.rotation) || 0)) {
          tk.rotation = deg;
          this.sendTokenEdit(d, { rotation: deg }, false);
        }
      } else {
        const dist = Math.hypot(w.x - d.gcx * gs, w.y - d.gcy * gs);
        const step = e.shiftKey ? 0.05 : 0.25;
        const size = Math.round(Math.max(0.25, Math.min(12, Math.round((d.s0 * dist) / Math.max(1, d.d0) / step) * step)) * 100) / 100;
        if (size !== (tk.size || 1)) {
          // o centro fica no lugar
          tk.size = size;
          tk.x = Math.round((d.gcx - size / 2) * 100) / 100;
          tk.y = Math.round((d.gcy - size / 2) * 100) / 100;
          this.sendTokenEdit(d, { size, x: tk.x, y: tk.y }, false);
        }
      }
      this.dirty = true;
      return;
    }
    if (d.type === 'room') {
      this.roomAdd(this.toWorld(e));
      return;
    }
    if (d.type === 'erase') {
      this.eraseAt(e);
      return;
    }
    if (d.type === 'fogRect') {
      const w = this.toWorld(e);
      d.x1 = w.x;
      d.y1 = w.y;
      this.dirty = true;
      return;
    }
    if (d.type === 'fogLasso') {
      const w = this.toWorld(e);
      const [lx, ly] = d.pts[d.pts.length - 1];
      if (Math.hypot(w.x - lx, w.y - ly) > 6 / this.view.zoom) d.pts.push([w.x, w.y]);
      this.dirty = true;
      return;
    }
    if (d.type === 'fog') {
      const w = this.toWorld(e);
      this.fogPaintAt(w, d.last);
      d.last = w;
      // envia aos jogadores enquanto revela (a cada ~0,3 s), para a revelação aparecer ao vivo
      if (performance.now() - d.sent > 300) {
        d.sent = performance.now();
        this.emitFog();
      }
      return;
    }
    if (d.type === 'pan') {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) d.moved = true;
      if (d.right && !d.moved) return;
      this.view.x = d.vx + (e.clientX - d.sx);
      this.view.y = d.vy + (e.clientY - d.sy);
    } else if (d.type === 'token') {
      const w = this.toWorld(e);
      const dx = (w.x - d.start.x) / d.gs;
      const dy = (w.y - d.start.y) / d.gs;
      const now = performance.now();
      const send = now - d.last > 70 && this.opts.onMove;
      if (send) d.last = now;
      const segs = this.collides() ? wallSegs(activeWalls(this.table), d.gs) : null;
      for (const id of d.ids) {
        const tk = this.tokById(id); // relê da mesa atual (pode ter sido trocada pelo servidor durante o arrasto)
        if (!tk) continue;
        let nx = d.orig[id].x + dx;
        let ny = d.orig[id].y + dy;
        if (segs) {
          // parede no caminho: o token avança até a última posição livre antes dela
          const h = ((tk.size || 1) * d.gs) / 2;
          const blocked = (x, y) => moveBlocked(tk.x * d.gs + h, tk.y * d.gs + h, x * d.gs + h, y * d.gs + h, segs);
          if (blocked(nx, ny)) {
            let lo = 0;
            let hi = 1;
            for (let k = 0; k < 10; k++) {
              const m = (lo + hi) / 2;
              if (blocked(tk.x + (nx - tk.x) * m, tk.y + (ny - tk.y) * m)) hi = m;
              else lo = m;
            }
            const f = Math.max(0, lo - 0.05 / Math.max(0.01, Math.hypot(nx - tk.x, ny - tk.y)));
            if (f <= 0) continue;
            nx = tk.x + (nx - tk.x) * f;
            ny = tk.y + (ny - tk.y) * f;
          }
        }
        tk.x = nx;
        tk.y = ny;
        if (send) this.opts.onMove(id, tk.x, tk.y, false);
      }
      for (const [kid, o] of Object.entries(d.kids || {})) {
        const k = this.tokById(kid);
        const rt = this.tokById(o.root);
        if (!k || !rt || !d.orig[o.root]) continue;
        k.x = o.x + (rt.x - d.orig[o.root].x);
        k.y = o.y + (rt.y - d.orig[o.root].y);
      }
    } else if (d.type === 'box') {
      const w = this.toWorld(e);
      this.box.x1 = w.x;
      this.box.y1 = w.y;
    }
    this.dirty = true;
  }

  onUp(e) {
    const ready = this.hold && this.hold.ready ? this.hold : null;
    this.cancelHold();
    if (ready) {
      // toque: segurou e soltou sem arrastar → mostra a arte (o token fica onde estava)
      const d = this.drag;
      if (d && d.type === 'token') {
        for (const id of d.ids) {
          const tk = this.tokById(id);
          if (tk && d.orig[id]) {
            tk.x = d.orig[id].x;
            tk.y = d.orig[id].y;
          }
        }
      }
      this.drag = null;
      this.dirty = true;
      const cur = this.tokById(ready.id);
      if (cur) this.opts.onTokenHold(cur);
      return;
    }
    if (this.mt && this.mt.up(e)) return;
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.type === 'trapArea') {
      const tool = this.trapTool;
      this.cancelTrapArea();
      const x = Math.min(d.a.x, d.b.x);
      const y = Math.min(d.a.y, d.b.y);
      if (tool && e.type !== 'pointercancel') tool.cb({ x, y, w: Math.round(Math.abs(d.b.x - d.a.x)) + 1, h: Math.round(Math.abs(d.b.y - d.a.y)) + 1 }, e);
      this.dirty = true;
      return;
    }
    if (d.type === 'trap') {
      const t = (this.table.traps || []).find((x) => x.id === d.id);
      if (t) {
        if (d.moved) this.opts.onTrapMove && this.opts.onTrapMove(t);
        else this.opts.onTrapClick(t, e);
      }
      this.dirty = true;
      return;
    }
    if (d.type === 'pin') {
      const p = (this.table.pins || []).find((x) => x.id === d.id);
      if (p) {
        if (d.moved) this.opts.onPinMove && this.opts.onPinMove(p.id, p.x, p.y);
        else this.opts.onPinClick && this.opts.onPinClick(p, e);
      }
      this.dirty = true;
      return;
    }
    if (d.type === 'room') {
      const add = wallsAroundCells(this.roomCells).map((s) => Object.assign({ id: wid(), t: 'wall' }, s));
      this.roomCells = null;
      if (add.length) this.setWalls([...(this.table.walls || []), ...add]);
      this.dirty = true;
      return;
    }
    if (d.type === 'erase') return;
    if (d.type === 'gridMeasure') {
      const g = this.gridTool;
      const z = this.view.zoom;
      if (g && Math.abs(d.x1 - d.x0) * z > 6 && Math.abs(d.y1 - d.y0) * z > 6) {
        this.stopGridMeasure();
        g.cb({ x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1 }, g.nx, g.ny);
      }
      this.dirty = true;
      return;
    }
    if (d.type === 'tokRot' || d.type === 'tokSize') {
      const tk = this.tokById(d.id);
      if (tk && d.type === 'tokSize' && d.grid && Number.isInteger(tk.size)) {
        // estava alinhado à grade e o tamanho é inteiro: continua alinhado. No empate (meio quadrado),
        // fica do lado mais perto de onde estava, para aumentar e diminuir não ir arrastando o token.
        const go = this.table.gridOff || { x: 0, y: 0 };
        const fit = (c, o, g) => {
          const f = Math.round((c - tk.size / 2 - g) * 100) / 100;
          if (Number.isInteger(f)) return Math.round((f + g) * 1000) / 1000;
          const pick = Math.abs(Math.floor(f) + g - o) <= Math.abs(Math.ceil(f) + g - o) ? Math.floor(f) : Math.ceil(f);
          return Math.round((pick + g) * 1000) / 1000;
        };
        tk.x = fit(d.gcx, d.x0, go.x);
        tk.y = fit(d.gcy, d.y0, go.y);
        d.patch = Object.assign(d.patch || {}, { x: tk.x, y: tk.y });
      }
      if (tk && d.patch) this.sendTokenEdit(d, {}, true);
      this.dirty = true;
      return;
    }
    if (d.type === 'fogRect' || d.type === 'fogLasso') {
      this.fogPainting = false;
      if (this.ensureFog()) {
        if (d.type === 'fogRect') {
          if (Math.abs(d.x1 - d.x0) > 3 && Math.abs(d.y1 - d.y0) > 3) this.fog.rect(d.x0, d.y0, d.x1, d.y1, this.fogTool.hide);
        } else this.fog.poly(d.pts, this.fogTool.hide);
        this.emitFog();
      }
      this.dirty = true;
      return;
    }
    if (d.type === 'fog') {
      this.fogPainting = false;
      this.emitFog();
      return;
    }
    if (d.type === 'pan' && d.right && d.moved) this.rightPanned = true;
    if (d.type === 'pan' && d.empty && !d.moved && this.selected.size) this.select([]);
    if (d.type === 'token') {
      for (const id of d.ids) {
        const tk = this.tokById(id);
        if (!tk) continue;
        if (this.table.snap) {
          // ímã: encaixa na grade (centro no meio do quadrado; tamanho par, no canto)
          Object.assign(tk, snapTokenPos(tk.x, tk.y, tk.size || 1, this.table.gridOff));
        } else {
          tk.x = Math.round(tk.x * 100) / 100;
          tk.y = Math.round(tk.y * 100) / 100;
        }
        if (this.opts.onMove) this.opts.onMove(id, tk.x, tk.y, true);
      }
    }
    if (d.type === 'box') {
      const b = this.box;
      this.box = null;
      const gs = this.table.gridSize;
      const [x0, x1] = [Math.min(b.x0, b.x1), Math.max(b.x0, b.x1)];
      const [y0, y1] = [Math.min(b.y0, b.y1), Math.max(b.y0, b.y1)];
      if (x1 - x0 < 4 && y1 - y0 < 4) {
        if (!d.add) this.select([]); // clique no vazio: limpa a seleção
      } else {
        const inside = this.table.tokens
          .filter((t) => {
            const s = (t.size || 1) * gs;
            const cx = t.x * gs + s / 2;
            const cy = t.y * gs + s / 2;
            return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1 && !this.tokLayerHidden(t);
          })
          .map((t) => t.id);
        this.select([...new Set([...d.base, ...inside])]);
      }
    }
    if (d.type === 'ruler' && this.ruler) {
      // soltou o botão: com o Shift (ou a ferramenta Medir) a régua continua e o ponto vira parada; sem, termina
      const moved = Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6;
      if (!(e.shiftKey || this.rulerTool)) this.endRuler();
      else if (moved && this.ruler.pts.length < 23) {
        this.ruler.pts.push(this.ruler.cur);
        this.rulerSend();
      }
    }
    this.dirty = true;
  }

  onWheel(e) {
    e.preventDefault();
    const r = this.canvas.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const z0 = this.view.zoom;
    const z1 = Math.min(4, Math.max(0.15, z0 * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    this.view.x = mx - ((mx - this.view.x) * z1) / z0;
    this.view.y = my - ((my - this.view.y) * z1) / z0;
    this.view.zoom = z1;
    this.dirty = true;
  }

  tokenImage(url) {
    if (!url) return null;
    let img = this.tokenImgs.get(url);
    if (!img) {
      // cache limitado: com muitas trocas de cena, solta as imagens que nenhum token usa mais
      if (this.tokenImgs.size > 120) {
        const used = new Set((this.table.tokens || []).map((t) => t.img).filter(Boolean));
        for (const [u, im] of this.tokenImgs) {
          if (used.has(u)) continue;
          if (im.pause) im.pause(); // vídeo (token animado)
          im.src = '';
          this.tokenImgs.delete(u);
        }
      }
      img = loadMedia(url, () => (this.dirty = true));
      this.tokenImgs.set(url, img);
    }
    if (img.animated && img.complete) this.animSeen = true;
    return img.complete && img.naturalWidth ? img : null;
  }

  // Mini painel sob o token (passando o mouse ou com um token selecionado): barra de vida e CA.
  // O Mestre (ou quem pode editar) aplica dano/cura direto por ele.
  updateHud(gs) {
    const hud = this.hud;
    const single = this.selected.size === 1 ? [...this.selected][0] : null;
    const id = (!this.drag || this.drag.type === 'token') && this.hoverId ? this.hoverId : single;
    const t = id && this.opts.tokenStats ? this.tokById(id) : null;
    const flip = t && this.flips.get(t.id);
    const st = t && !this.tokLayerHidden(t) && !(flip && phaseFlying(flip, performance.now())) ? this.opts.tokenStats(t) : null;
    if (!st || (st.hp == null && st.ac == null && !st.status)) {
      if (!hud.hidden) hud.hidden = true;
      this.hudKey = '';
      return;
    }
    const interactive = id === single && !!st.editable;
    const key = [id, st.hp, st.maxHp, st.temp, st.ac, interactive].join('|');
    if (key !== this.hudKey) {
      this.hudKey = key;
      const has = st.hp != null && st.maxHp;
      const pct = has ? Math.max(0, Math.min(1, st.hp / st.maxHp)) : 0;
      const cls = pct > 0.5 ? 'ok' : pct > 0.25 ? 'mid' : 'low';
      hud.innerHTML = `<div class="th-row">${st.ac != null ? `<span class="th-ac" title="Classe de Armadura">${icon('shield', 'sm')}<b>${esc(st.ac)}</b></span>` : ''}
        ${has ? `<div class="th-bar th-${cls}" title="Pontos de vida"><i style="width:${Math.round(pct * 100)}%"></i><b>${esc(st.hp)}/${esc(st.maxHp)}${st.temp ? ` +${esc(st.temp)}` : ''}</b></div>` : st.status ? `<span class="th-status">${esc(st.status)}</span>` : ''}</div>
        ${interactive && has ? `<div class="th-edit"><input type="number" min="0" placeholder="valor"><button data-d="-1" title="Dano (Enter)">Dano</button><button data-d="1" title="Cura (Shift+Enter)">Cura</button></div>` : ''}`;
      hud.classList.toggle('interactive', interactive);
      if (interactive && has) {
        const inp = hud.querySelector('input');
        const go = (sign) => {
          const v = Math.abs(Number(inp.value));
          if (!v || !this.opts.onHpChange) return;
          this.opts.onHpChange(t, sign * v);
          inp.value = '';
        };
        hud.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => go(Number(b.dataset.d))));
        inp.onkeydown = (e) => {
          e.stopPropagation();
          if (e.key === 'Enter') go(e.shiftKey ? 1 : -1);
          if (e.key === 'Escape') inp.blur();
        };
        hud.onpointerdown = (e) => e.stopPropagation();
      }
    }
    // o canvas pode ficar dentro da moldura das cadeiras: o painel acompanha o mesmo pai
    const par = this.canvas.parentElement;
    if (par && hud.parentElement !== par) {
      if (getComputedStyle(par).position === 'static') par.style.position = 'relative';
      par.appendChild(hud);
    }
    if (hud.hidden) hud.hidden = false;
    const s = (t.size || 1) * gs;
    const cx = t.x * gs + s / 2;
    const cy = t.y * gs + s / 2;
    const below = cy + s / 2 - 3 + (t.showName !== false || this.opts.isGM ? Math.max(11, gs * 0.18) + 10 : 4);
    hud.style.left = Math.round(this.view.x + cx * this.view.zoom - hud.offsetWidth / 2) + 'px';
    hud.style.top = Math.round(this.view.y + below * this.view.zoom + 2) + 'px';
  }

  render() {
    // armadilha forte: a câmera treme junto (a posição verdadeira do mapa não muda)
    const a = this.trapFx.length ? trapShake(this.trapFx, performance.now()) : null;
    const b = this.flips.size ? phaseShake(this.flips.values(), performance.now()) : null;
    if (!a && !b) return this.paint();
    const s = { x: (a ? a.x : 0) + (b ? b.x : 0), y: (a ? a.y : 0) + (b ? b.y : 0) };
    const v = this.view;
    const { x, y } = v;
    v.x += s.x;
    v.y += s.y;
    try {
      this.paint();
    } finally {
      v.x = x;
      v.y = y;
    }
  }
  paint() {
    this.dirty = false;
    const { ctx, canvas } = this;
    const dpr = this.dpr || 1;
    const gs = this.table.gridSize || 70;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0f12';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * this.view.zoom, 0, 0, dpr * this.view.zoom, dpr * this.view.x, dpr * this.view.y);

    const scale = this.table.mapScale || 1;
    // grade do mapa que não é quadrada: a altura usa a proporção medida no editor de paredes
    const scaleY = scale * (this.table.mapAspect || 1);
    // camadas visíveis, de baixo para cima
    const imgs = this.layers().filter((m) => m.visible !== false).map((m) => this.mapImage(m.url)).filter(Boolean);
    const mw = imgs.length ? Math.max(...imgs.map((i) => i.naturalWidth)) * scale : gs * 30;
    const mh = imgs.length ? Math.max(...imgs.map((i) => i.naturalHeight)) * scaleY : gs * 20;
    if (!imgs.length) {
      ctx.fillStyle = '#1a2127';
      ctx.fillRect(0, 0, mw, mh);
    }
    for (const img of imgs) ctx.drawImage(img, 0, 0, img.naturalWidth * scale, img.naturalHeight * scaleY);
    this.animSeen = imgs.some((i) => i.animated);
    this.worldW = mw;
    this.worldH = mh;

    // névoa de guerra: opaca para os jogadores, translúcida para o Mestre
    if (this.fog) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.globalAlpha = this.opts.isGM ? this.fogGmAlpha : 1;
      // aparência de neblina: recalculada só quando a máscara muda
      if (!this.fogLookCanvas) this.fogLookCanvas = document.createElement('canvas');
      if (this.fogLookFor !== this.fog || this.fogLookVer !== this.fog.ver) {
        fogLook(this.fog, this.fogLookCanvas);
        this.fogLookFor = this.fog;
        this.fogLookVer = this.fog.ver;
      }
      ctx.drawImage(this.fogLookCanvas, 0, 0, this.fog.worldW, this.fog.worldH);
      ctx.restore();
    }

    // névoa dinâmica: o que os olhos dos tokens alcançam (paredes bloqueiam; no escuro, só com luz ou visão no escuro)
    const dyn = dynOf(this.table);
    const dynView = this.dynActive();
    let vis = null;
    if (dyn.on) {
      vis = this.computeVis();
      this.lastVis = vis;
      if (dyn.explored) this.updateExplored(vis);
      if (dynView) this.paintDynMasks(vis, imgs, scale, ctx);
      this.drawLightTints(vis, ctx);
    } else this.lastVis = null;
    const tokHidden = (t) => dynView && vis && !(this.opts.isMine && this.opts.isMine(t)) && !tokenVisible(vis, t, gs);

    // Alcance de audição (áudio espacial)
    const audioMode = this.table.audioMode || (this.table.spatial ? 'tokens' : 'off');
    // jogador: o próprio token • Mestre: o token selecionado (para conferir até onde a voz dele chega)
    // (no jogador, o anel é opcional: por padrão só aparece com o token selecionado, para não quebrar a imersão)
    const rm = getRingMode();
    const myRing = this.rangeTokenId && (rm === 'always' || (rm === 'select' && (this.selected.has(this.rangeTokenId) || (this.drag && this.drag.type === 'token' && this.drag.ids.includes(this.rangeTokenId))))) ? this.rangeTokenId : null;
    const ringId = this.rangeTokenId ? myRing : this.opts.isGM && this.selected.size === 1 ? [...this.selected][0] : null;
    if (ringId && audioMode === 'tokens') {
      const t = this.table.tokens.find((t) => t.id === ringId);
      if (t) {
        const s = (t.size || 1) * gs;
        const cx = t.x * gs + s / 2;
        const cy = t.y * gs + s / 2;
        // faixas: voz clara até ~3 m, vai baixando e abafando, some no alcance
        const rangeSq = Math.max(2, this.table.hearingRange || 12);
        const R = rangeSq * gs;
        const nearR = (Math.min(3, rangeSq * 1.5 * 0.3) / 1.5) * gs;
        const g = ctx.createRadialGradient(cx, cy, nearR, cx, cy, R);
        g.addColorStop(0, 'rgba(27,154,240,0.10)');
        g.addColorStop(1, 'rgba(27,154,240,0.0)');
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, cy, nearR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(27,154,240,0.10)';
        ctx.fill();
        ctx.setLineDash([8 / this.view.zoom, 8 / this.view.zoom]);
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(27,154,240,0.45)';
        ctx.lineWidth = 1.5 / this.view.zoom;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = `600 ${12 / this.view.zoom}px Segoe UI, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(120,190,245,0.85)';
        ctx.fillText(`voz até ${(Math.round(rangeSq * 1.5 * 10) / 10).toLocaleString('pt-BR')} m`, cx, cy - R - 4 / this.view.zoom);
      }
    }
    // Alcance do áudio anexado ao token (mesmo token do anel da voz; vale com o áudio espacial ligado ou não)
    const sndTok = ringId && this.table.tokens.find((t) => t.id === ringId);
    if (sndTok && this.canTokenSound(sndTok) && !this.tokLayerHidden(sndTok)) {
      const s = (sndTok.size || 1) * gs;
      const cx = sndTok.x * gs + s / 2;
      const cy = sndTok.y * gs + s / 2;
      const rsq = Math.max(1, Number(sndTok.sound.radius) || 8);
      const R = rsq * gs;
      const z = this.view.zoom;
      // o volume cai com o quadrado da distância: mais forte perto, some na borda
      const g = ctx.createRadialGradient(cx, cy, s / 2, cx, cy, R);
      g.addColorStop(0, 'rgba(240,170,40,0.14)');
      g.addColorStop(1, 'rgba(240,170,40,0.0)');
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.setLineDash([3 / z, 6 / z]);
      ctx.strokeStyle = 'rgba(240,170,40,0.6)';
      ctx.lineWidth = 1.5 / z;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `600 ${12 / z}px Segoe UI, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(245,190,90,0.9)';
      ctx.fillText(`áudio até ${(Math.round(rsq * 1.5 * 10) / 10).toLocaleString('pt-BR')} m`, cx, cy + R + 4 / z);
    }

    drawTraps(this, ctx, gs);

    const now = performance.now();
    for (const f of this.trapFx) drawTrapGround(this, ctx, gs, f, now); // chão queimado, gelo, buraco: embaixo dos tokens
    // tokens mudando de fase: só os que quem olha enxerga
    const flying = [];
    for (const [id, f] of this.flips) {
      const t = this.tokById(id);
      if (!t || phaseDone(f, now)) {
        this.flips.delete(id);
        this.dirty = true;
        continue;
      }
      const c = [(t.x + (t.size || 1) / 2) * gs, (t.y + (t.size || 1) / 2) * gs];
      f.seen = !(tokHidden(t) || this.tokLayerHidden(t) || (this.fog && !this.opts.isGM && !(this.opts.isMine && this.opts.isMine(t)) && this.fog.isHidden(...c)));
      if (!f.seen) continue;
      flying.push([f, t]);
      drawPhaseGround(this, ctx, gs, f, t, now);
    }
    // auras (raio em metros a partir da borda do token)
    for (const t of this.table.tokens) {
      if (!t.aura || !t.aura.r) continue;
      const s = (t.size || 1) * gs;
      const cx = t.x * gs + s / 2;
      const cy = t.y * gs + s / 2;
      if (this.fog && !this.opts.isGM && !(this.opts.isMine && this.opts.isMine(t)) && this.fog.isHidden(cx, cy)) continue;
      if (tokHidden(t) || this.tokLayerHidden(t)) continue; // andar escondido some também para o Mestre
      const rad = s / 2 + (t.aura.r / 1.5) * gs;
      const col = t.aura.color || '#fdd835';
      ctx.save();
      ctx.globalAlpha = this.tokLayerHidden(t) ? 0.1 : t.hidden ? 0.3 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = col + '22';
      ctx.fill();
      ctx.strokeStyle = col + 'aa';
      ctx.lineWidth = 2 / this.view.zoom;
      ctx.stroke();
      ctx.restore();
    }
    this.condHits = [];
    let condHover = null;
    for (const t of this.table.tokens) {
      const s = (t.size || 1) * gs;
      const cx = t.x * gs + s / 2;
      const cy = t.y * gs + s / 2;
      // jogadores não veem tokens debaixo da névoa (exceto o próprio)
      if (this.fog && !this.opts.isGM && !(this.opts.isMine && this.opts.isMine(t)) && this.fog.isHidden(cx, cy)) continue;
      if (tokHidden(t) || this.tokLayerHidden(t)) continue; // andar escondido some também para o Mestre
      const flip = this.flips.get(t.id);
      if (flip && phaseFlying(flip, now)) continue; // está no ar: desenhado por último
      const r = s / 2 - 3;
      ctx.save();
      // oculto ou num andar escondido (só o Mestre recebe esses tokens)
      ctx.globalAlpha = this.tokLayerHidden(t) ? 0.22 : t.hidden ? 0.45 : 1;
      if (t.id === this.activeTokenId) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
        ctx.strokeStyle = '#e40712';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      if (t.owner && this.speaking.has(t.owner)) {
        const pulse = 4 + Math.sin(now / 120) * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 4 + pulse, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(120,230,140,0.85)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      (t.rings || []).forEach((col, k) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r + 3 + k * 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = col;
        ctx.lineWidth = 3.5;
        ctx.stroke();
      });
      const img = this.tokenImage(t.img);
      // fundo transparente: só a imagem (PNG recortado), inteira, sem círculo, cor ou borda
      const clear = !!(t.clearBg && img);
      if (clear) {
        const k = Math.min((r * 2 + 6) / img.naturalWidth, (r * 2 + 6) / img.naturalHeight);
        const w = img.naturalWidth * k;
        const h = img.naturalHeight * k;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        if (t.rotation) {
          ctx.translate(cx, cy);
          ctx.rotate((t.rotation * Math.PI) / 180);
          ctx.translate(-cx, -cy);
        }
        ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
        ctx.restore();
      } else {
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = t.color || '#888';
        ctx.fill();
        ctx.shadowBlur = 0;
      }
      if (clear) {
        // nada: a imagem já foi desenhada sem fundo
      } else if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
        ctx.clip();
        if (t.rotation) {
          ctx.translate(cx, cy);
          ctx.rotate((t.rotation * Math.PI) / 180);
          ctx.translate(-cx, -cy);
        }
        // preenche o círculo sem achatar: imagens retangulares são recortadas no centro
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const kk = (r * 2) / Math.min(iw, ih);
        ctx.drawImage(img, cx - (iw * kk) / 2, cy - (ih * kk) / 2, iw * kk, ih * kk);
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.font = `700 ${Math.round(r * 0.8)}px 'Roboto Condensed', Segoe UI, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials(t.name), cx, cy + 1);
      }
      const sel = this.selected.has(t.id);
      if (!clear) {
        ctx.lineWidth = sel ? 3 : 2;
        ctx.strokeStyle = sel ? '#fff' : 'rgba(0,0,0,0.6)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (sel) {
        // sem fundo: a seleção aparece como um círculo tracejado
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // nome (pode ser escondido; o Mestre ainda vê, mais apagado)
      const showName = t.showName !== false || this.opts.isGM;
      if (showName && t.name) {
      if (t.showName === false) ctx.globalAlpha *= 0.5;
      ctx.font = `700 ${Math.max(11, gs * 0.18)}px 'Roboto Condensed', Segoe UI, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const label = t.name || '';
      // largura do nome guardada (medir texto a cada quadro pesava no arraste em computadores fracos)
      const twk = ctx.font + '|' + label;
      const twc = this.twCache || (this.twCache = new Map());
      let tw = twc.get(twk);
      if (tw == null) {
        if (twc.size > 600) twc.clear();
        tw = ctx.measureText(label).width;
        twc.set(twk, tw);
      }
      ctx.fillStyle = 'rgba(18,24,28,0.85)';
      ctx.fillRect(cx - tw / 2 - 5, cy + r + 3, tw + 10, Math.max(11, gs * 0.18) + 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, cx, cy + r + 5);
      if (t.showName === false) ctx.globalAlpha *= 2;
      }
      // condições: bolinhas com ícone em volta do token, começando no alto à direita
      const conds = t.conditions || [];
      if (conds.length) {
        const br = Math.max(7, Math.min(14, s * 0.15));
        const orbit = r + br * 0.3;
        const step = (br * 2.15) / orbit;
        // vagas: lado direito (de cima para baixo) e depois lado esquerdo, sem cobrir o nome nem a barra de vida
        const slots = [];
        for (let a = -Math.PI * 0.3; a <= Math.PI * 0.3; a += step) slots.push(a);
        for (let a = -Math.PI * 0.7; a >= -Math.PI * 1.12; a -= step) slots.push(a);
        const max = Math.max(1, slots.length);
        const shown = conds.length > max ? conds.slice(0, max - 1) : conds;
        const items = shown.map((c) => ({ c: conditionInfo(c) }));
        if (conds.length > max) items.push({ more: conds.length - shown.length });
        items.forEach((it, k) => {
          const a = slots[k];
          const bx = cx + Math.cos(a) * orbit;
          const by = cy + Math.sin(a) * orbit;
          const label = it.more ? conds.slice(shown.length).join(', ') : it.c.id;
          this.condHits.push({ key: t.id + '|' + k, x: bx, y: by, r: br });
          if (this.hoverCondKey === t.id + '|' + k) condHover = { it, bx, by, br, right: Math.cos(a) >= 0, label };
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fillStyle = it.more ? '#263238' : it.c.color;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = 'rgba(0,0,0,0.75)';
          ctx.stroke();
          if (it.more) {
            ctx.fillStyle = '#fff';
            ctx.font = `700 ${Math.round(br)}px 'Roboto Condensed', Segoe UI, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('+' + it.more, bx, by + 0.5);
          } else {
            const ic = iconImage(it.c.icon, () => (this.dirty = true));
            if (ic) ctx.drawImage(ic, bx - br * 0.62, by - br * 0.62, br * 1.24, br * 1.24);
          }
        });
      }
      // olho: visível só para alguns jogadores (Mestre)
      if (this.opts.isGM && Array.isArray(t.onlyFor) && t.onlyFor.length) {
        const ic = iconImage('venetian-mask', () => (this.dirty = true));
        if (ic) {
          const lr = Math.max(6, s * 0.1);
          const lx = cx + r * 0.72;
          const ly = cy + r * 0.72;
          ctx.beginPath();
          ctx.arc(lx, ly, lr, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(103,58,183,0.95)';
          ctx.fill();
          ctx.drawImage(ic, lx - lr * 0.6, ly - lr * 0.6, lr * 1.2, lr * 1.2);
        }
      }
      // cadeado discreto para o Mestre saber que está travado
      if (t.locked && this.opts.isGM) {
        const ic = iconImage('lock', () => (this.dirty = true));
        if (ic) {
          const lr = Math.max(6, s * 0.1);
          const lx = cx - r * 0.72;
          const ly = cy + r * 0.72;
          ctx.beginPath();
          ctx.arc(lx, ly, lr, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(18,24,28,0.9)';
          ctx.fill();
          ctx.drawImage(ic, lx - lr * 0.6, ly - lr * 0.6, lr * 1.2, lr * 1.2);
        }
      }
      // (a "Barra de vida" não desenha nada em cima do token: ela libera para os jogadores o mini painel de PV e CA sob o token)
      ctx.restore();
    }
    if (condHover) this.drawCondPill(ctx, condHover);
    if (flying.length) {
      if (!this.trapFx.length) fxTick(now);
      for (const [f, t] of flying) drawPhaseToken(this, ctx, gs, f, t, now);
    }

    // escuridão por cima (fora da visão; o explorado aparece mais escuro)
    if (dynView && vis) this.drawDarkness();
    // o clima é desenhado na camada própria (drawWeather), sem redesenhar o mapa a cada quadro
    this.animating = !!(vis && vis.lights.some((l) => l.flicker)) || !!this.animSeen;
    // paredes, portas e luzes
    if (dyn.on || this.wallTool) this.drawWalls(vis, dynView);
    if (this.flips.size) this.dirty = true; // mais um quadro (o último devolve o token parado)
    // desenhos e áreas de efeito (todos veem, por cima da névoa)
    this.isTokenHidden = tokHidden;
    if (this.mt) this.mt.render(ctx, gs);

    // armadilhas disparando: por cima da névoa, para a mesa inteira ver
    if (this.trapFx.length) {
      fxTick(now);
      this.trapFx = this.trapFx.filter((f) => !trapFxDone(f, now));
      for (const f of this.trapFx) drawTrapFx(this, ctx, gs, f, now);
      this.dirty = true; // mais um quadro (o último limpa a tela)
    }
    if (this.trapTool) {
      const c = this.drag && this.drag.type === 'trapArea' ? this.drag : this.mouseWorld ? { a: this.cellAt(this.mouseWorld), b: this.cellAt(this.mouseWorld) } : null;
      if (c) {
        const [x, y] = [Math.min(c.a.x, c.b.x) * gs, Math.min(c.a.y, c.b.y) * gs];
        const [w, h] = [(Math.abs(c.b.x - c.a.x) + 1) * gs, (Math.abs(c.b.y - c.a.y) + 1) * gs];
        ctx.fillStyle = 'rgba(255,170,60,0.22)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#ffb347';
        ctx.lineWidth = 2 / this.view.zoom;
        ctx.strokeRect(x, y, w, h);
      }
    }

    this.drawPins(ctx, gs);
    this.drawTokenSounds(ctx);

    // pings
    this.pings = this.pings.filter((p) => now - p.t < 1600);
    for (const p of this.pings) {
      const k = (now - p.t) / 1600;
      ctx.beginPath();
      ctx.arc(p.x * gs, p.y * gs, 10 + k * gs * 1.6, 0, Math.PI * 2);
      ctx.strokeStyle = p.color || '#ffd36b';
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = 4 / this.view.zoom;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    this.drawGridOverlay(ctx, gs);
    this.drawHandles(ctx);

    // contorno do pincel da névoa (ou da área sendo marcada)
    const fd = this.drag;
    if (this.fogTool && fd && (fd.type === 'fogRect' || fd.type === 'fogLasso')) {
      ctx.save();
      ctx.beginPath();
      if (fd.type === 'fogRect') ctx.rect(Math.min(fd.x0, fd.x1), Math.min(fd.y0, fd.y1), Math.abs(fd.x1 - fd.x0), Math.abs(fd.y1 - fd.y0));
      else {
        fd.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
      }
      ctx.fillStyle = this.fogTool.hide ? 'rgba(0,0,0,0.35)' : 'rgba(255,211,107,0.15)';
      ctx.fill();
      ctx.strokeStyle = this.fogTool.hide ? 'rgba(255,255,255,0.85)' : 'rgba(255,211,107,0.95)';
      ctx.lineWidth = 2 / this.view.zoom;
      ctx.setLineDash([6 / this.view.zoom, 4 / this.view.zoom]);
      ctx.stroke();
      ctx.restore();
    } else if (this.fogTool && this.mouseWorld && !['rect', 'lasso'].includes(this.fogTool.shape)) {
      ctx.beginPath();
      const hr = this.fogTool.size / 2;
      if (this.fogTool.shape === 'square') ctx.rect(this.mouseWorld.x - hr, this.mouseWorld.y - hr, hr * 2, hr * 2);
      else ctx.arc(this.mouseWorld.x, this.mouseWorld.y, hr, 0, Math.PI * 2);
      ctx.strokeStyle = this.fogTool.hide ? 'rgba(255,255,255,0.85)' : 'rgba(255,211,107,0.95)';
      ctx.lineWidth = 2 / this.view.zoom;
      ctx.setLineDash([6 / this.view.zoom, 4 / this.view.zoom]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // prévia de onde os tokens vão aparecer
    if (this.placing && this.mouseWorld) {
      const size = (this.placing.opts && this.placing.opts.size) || 1;
      const n = Math.min(12, (this.placing.opts && this.placing.opts.count) || 1);
      const s = size * gs;
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.setLineDash([6 / this.view.zoom, 4 / this.view.zoom]);
      ctx.strokeStyle = '#ffd36b';
      ctx.fillStyle = 'rgba(255,211,107,0.15)';
      ctx.lineWidth = 2 / this.view.zoom;
      for (let k = 0; k < n; k++) {
        const cx = this.mouseWorld.x + (k % 6) * s * 1.1;
        const cy = this.mouseWorld.y + Math.floor(k / 6) * s * 1.1;
        ctx.beginPath();
        ctx.arc(cx, cy, s / 2 - 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
    // anel enchendo enquanto o clique é segurado no token
    if (this.hold) {
      const ht = this.tokById(this.hold.id);
      if (ht) {
        const k = Math.min(1, (performance.now() - this.hold.t0) / this.hold.ms);
        const hs = (ht.size || 1) * gs;
        if (k > 0.12) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(ht.x * gs + hs / 2, ht.y * gs + hs / 2, hs / 2 + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
          ctx.strokeStyle = 'rgba(255,211,107,0.95)';
          ctx.lineWidth = 4 / this.view.zoom;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    // caixa de seleção
    if (this.box) {
      const b = this.box;
      ctx.save();
      ctx.fillStyle = 'rgba(97,175,239,0.12)';
      ctx.strokeStyle = 'rgba(97,175,239,0.9)';
      ctx.lineWidth = 1.5 / this.view.zoom;
      ctx.setLineDash([6 / this.view.zoom, 4 / this.view.zoom]);
      ctx.fillRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      ctx.strokeRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      ctx.restore();
    }
    this.updateHud(gs);
    this.updateSelBar(gs);

    // tokens presos a outro: um traço tracejado até o "pai" quando um dos dois está selecionado
    for (const t of this.table.tokens) {
      if (!t.attachTo || !(this.selected.has(t.id) || this.selected.has(t.attachTo))) continue;
      const p = this.tokById(t.attachTo);
      if (!p || this.tokLayerHidden(t) || this.tokLayerHidden(p)) continue;
      const z = this.view.zoom;
      ctx.save();
      ctx.setLineDash([5 / z, 4 / z]);
      ctx.strokeStyle = 'rgba(255,211,107,0.85)';
      ctx.lineWidth = 2 / z;
      ctx.beginPath();
      ctx.moveTo((t.x + (t.size || 1) / 2) * gs, (t.y + (t.size || 1) / 2) * gs);
      ctx.lineTo((p.x + (p.size || 1) / 2) * gs, (p.y + (p.size || 1) / 2) * gs);
      ctx.stroke();
      ctx.restore();
    }

    // réguas: a minha (Shift + arrastar ou a ferramenta Medir) e as dos colegas
    const rnow = performance.now();
    for (const [id, r] of this.remoteRulers) {
      if (rnow - r.t > 8000) {
        this.remoteRulers.delete(id);
        continue;
      }
      this.drawRuler(ctx, gs, r.pts.map(([x, y]) => [x * gs, y * gs]), r.color || '#61afef', r.name);
    }
    if (this.ruler) this.drawRuler(ctx, gs, [...this.ruler.pts, this.ruler.cur], '#ffd36b');
    this.rulerBarUpd();
  }
  // mostra/atualiza a barra da régua (só com a ferramenta Medir ligada)
  rulerBarUpd() {
    const b = this.rulerBar;
    if (!b) return;
    const on = !!this.rulerTool;
    const gs = this.table.gridSize || 70;
    const total = on && this.ruler ? this.measurePath([...this.ruler.pts, this.ruler.cur], gs).total : 0;
    const stops = on && this.ruler ? this.ruler.pts.length : 0;
    const key = `${on}|${stops}|${total.toFixed(1)}`;
    if (key === this.rulerKey) return;
    this.rulerKey = key;
    b.hidden = !on;
    if (!on) return;
    const touch = matchMedia('(pointer: coarse)').matches;
    b.querySelector('.rb-total').textContent = this.ruler ? `${(Math.round(total * 10) / 10).toLocaleString('pt-BR')} m` : 'Régua';
    b.querySelector('.rb-hint').textContent = this.ruler
      ? `${stops} parada${stops > 1 ? 's' : ''} • ${touch ? 'toque para marcar outra' : 'clique para marcar outra'}`
      : touch ? 'Toque no mapa para começar a medir' : 'Clique no mapa para começar a medir';
    b.querySelector('[data-rb=undo]').disabled = !this.ruler;
    b.querySelector('[data-rb=clear]').disabled = !this.ruler;
  }

  // ---------- régua ----------
  // Distância em metros entre pontos (px do mundo), pela regra da mesa: 'cheb' = diagonal vale 1 quadrado (padrão da quinta edição),
  // 'alt' = diagonais alternam 1,5 m e 3 m (5-10-5), 'euclid' = distância real. Devolve o total e o de cada trecho.
  measurePath(pts, gs) {
    const rule = this.table.measure || 'cheb';
    let diag = 0; // diagonais já contadas (a alternância continua entre as paradas)
    const segs = [];
    for (let i = 1; i < pts.length; i++) {
      const dx = Math.abs(pts[i][0] - pts[i - 1][0]) / gs;
      const dy = Math.abs(pts[i][1] - pts[i - 1][1]) / gs;
      let q;
      if (rule === 'euclid') q = Math.hypot(dx, dy);
      else if (rule === 'alt') {
        const d = Math.min(dx, dy);
        const nd = Math.round(d * 100) / 100;
        q = Math.max(dx, dy) - d + nd + Math.floor((diag + nd) / 2) - Math.floor(diag / 2);
        diag += nd;
      } else q = Math.max(dx, dy);
      segs.push(q * 1.5);
    }
    return { segs, total: segs.reduce((a, b) => a + b, 0) };
  }
  // ponto da régua: com o ímã ligado, vai para o centro do quadrado (Ctrl solta)
  rulerPoint(w, free) {
    if (!this.table.snap || free) return [w.x, w.y];
    const gs = this.table.gridSize || 70;
    const go = this.table.gridOff || { x: 0, y: 0 };
    return [(Math.floor(w.x / gs - go.x) + 0.5 + go.x) * gs, (Math.floor(w.y / gs - go.y) + 0.5 + go.y) * gs];
  }
  rulerSend() {
    if (!this.opts.onRuler) return;
    const now = performance.now();
    const r = this.ruler;
    if (r && now - (this.rulerSent || 0) < 70) return;
    this.rulerSent = now;
    const gs = this.table.gridSize || 70;
    this.opts.onRuler(r ? [...r.pts, r.cur].map(([x, y]) => [x / gs, y / gs]) : null);
  }
  endRuler() {
    if (!this.ruler) return;
    this.ruler = null;
    this.rulerSend();
    this.dirty = true;
  }
  setRulerTool(on) {
    this.rulerTool = !!on;
    if (!on) this.endRuler();
    this.canvas.style.cursor = on ? 'crosshair' : '';
    if (this.opts.onRulerTool) this.opts.onRulerTool(this.rulerTool);
    this.dirty = true;
    this.rulerBarUpd();
  }
  setRemoteRuler(r) {
    if (!r || !r.id) return;
    if (!r.pts) this.remoteRulers.delete(r.id);
    else this.remoteRulers.set(r.id, { name: r.name, color: r.color, pts: r.pts, t: performance.now() });
    this.dirty = true;
  }
  drawRuler(ctx, gs, pts, color, who) {
    if (pts.length < 2) return;
    const z = this.view.zoom;
    const { segs, total } = this.measurePath(pts, gs);
    const fmt = (m) => `${(Math.round(m * 10) / 10).toLocaleString('pt-BR')} m`;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 5 / z;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3 / z;
    ctx.stroke();
    // paradas
    for (let i = 0; i < pts.length - 1; i++) {
      ctx.beginPath();
      ctx.arc(pts[i][0], pts[i][1], (i ? 4.5 : 5.5) / z, 0, Math.PI * 2);
      ctx.fillStyle = i ? '#141618' : color;
      ctx.fill();
      ctx.lineWidth = 2 / z;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    const tag = (x, y, txt, big) => {
      const fs = (big ? 14 : 11) / z;
      ctx.font = `700 ${fs}px 'Roboto Condensed', Segoe UI, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(txt).width;
      ctx.fillStyle = 'rgba(12,14,16,0.82)';
      ctx.fillRect(x, y - fs * 0.85, tw + 10 / z, fs * 1.7);
      ctx.fillStyle = big ? color : '#e8e8e8';
      ctx.fillText(txt, x + 5 / z, y);
    };
    // distância de cada trecho no meio dele (só com mais de um trecho)
    if (segs.length > 1)
      segs.forEach((m, i) => {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        tag((ax + bx) / 2 + 6 / z, (ay + by) / 2, fmt(m), false);
      });
    const [ex, ey] = pts[pts.length - 1];
    tag(ex + 12 / z, ey - 14 / z, (who ? who + ': ' : '') + fmt(total), true);
    ctx.restore();
  }

  // ---------- barra flutuante da seleção ----------
  updateSelBar(gs) {
    const bar = this.selBar;
    const busy = this.drag || this.wallTool || this.fogTool || this.gridTool || this.placing || this.trapTool || this.rulerTool || (this.mt && this.mt.active());
    const toks = this.opts.selectionActions && !busy ? this.selectedTokens().filter((t) => !this.tokLayerHidden(t)) : [];
    const acts = toks.length ? this.opts.selectionActions(toks) : null;
    if (!acts || !acts.length) {
      if (!bar.hidden) bar.hidden = true;
      this.selKey = '';
      return;
    }
    const key = toks.map((t) => t.id).join(',') + '|' + acts.map((a) => (a === '-' ? '-' : a.icon + (a.on ? 1 : 0) + a.label)).join(';');
    if (key !== this.selKey) {
      this.selKey = key;
      bar.innerHTML = acts.map((a, i) => (a === '-' ? '<i class="sb-sep"></i>' : `<button type="button" data-i="${i}" class="${a.on ? 'on' : ''}${a.danger ? ' danger' : ''}" data-tip="${esc(a.label)}" aria-label="${esc(a.label)}">${icon(a.icon, 'sm')}</button>`)).join('');
      bar.querySelectorAll('[data-i]').forEach((b) => {
        b.onclick = (e) => {
          const a = acts[Number(b.dataset.i)];
          this.selKey = '';
          a.fn(e, b);
          this.dirty = true;
        };
      });
    }
    const par = this.canvas.parentElement;
    if (par && bar.parentElement !== par) {
      if (getComputedStyle(par).position === 'static') par.style.position = 'relative';
      par.appendChild(bar);
    }
    if (bar.hidden) bar.hidden = false;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    for (const t of toks) {
      const s = (t.size || 1) * gs;
      minX = Math.min(minX, t.x * gs);
      maxX = Math.max(maxX, t.x * gs + s);
      minY = Math.min(minY, t.y * gs);
    }
    const z = this.view.zoom;
    const pw = par ? par.clientWidth : 9999;
    // acima dos tokens e da esfera de girar
    const left = this.view.x + ((minX + maxX) / 2) * z - bar.offsetWidth / 2;
    const top = this.view.y + minY * z - 44 - bar.offsetHeight;
    bar.style.left = Math.round(Math.max(4, Math.min(pw - bar.offsetWidth - 4, left))) + 'px';
    bar.style.top = Math.round(Math.max(4, top)) + 'px';
  }

  // luzes coloridas: tingem o mapa em volta (presas às paredes), com tremular opcional
  drawLightTints(vis, ctx) {
    const list = vis.lights.filter((l) => l.color);
    if (!list.length) return;
    const now = performance.now() / 1000;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const l of list) {
      const fl = l.flicker ? 0.92 + Math.sin(now * 9 + l.x) * 0.04 + Math.sin(now * 23 + l.y) * 0.03 : 1;
      const R = l.R * fl;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < l.pts.length; i += 2) (i ? ctx.lineTo(l.pts[i], l.pts[i + 1]) : ctx.moveTo(l.pts[i], l.pts[i + 1]));
      ctx.closePath();
      ctx.clip();
      const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, R);
      const hex = l.color;
      const rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)).join(',');
      g.addColorStop(0, `rgba(${rgb},${0.55 * fl})`);
      g.addColorStop(Math.min(0.95, l.bright / l.R), `rgba(${rgb},${0.32 * fl})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(l.x - R, l.y - R, R * 2, R * 2);
      ctx.restore();
    }
    ctx.restore();
  }

  // explorado: soma a visão de agora (só quando a visão muda). O Mestre enxerga pelos olhos do grupo todo
  // e guarda no servidor, de tempos em tempos, o que já foi visto.
  updateExplored(vis) {
    const key = vis.sources.map((s) => `${s.id}:${Math.round(s.x)},${Math.round(s.y)},${Math.round(s.R)}`).join('|') + '#' + vis.lights.map((l) => `${Math.round(l.x)},${Math.round(l.y)},${Math.round(l.R)}`).join('|') + '#' + activeWalls(this.table).length + (vis.dark ? 'd' : '') + (this.wallTool ? 'w' : '');
    if (key === this.exploreSeen) return;
    this.exploreSeen = key;
    if (!vis.sources.length) return;
    // sem paredes (e com luz) a visão alcança o mapa inteiro: guardar isso revelaria tudo antes de as paredes existirem.
    // Enquanto o Mestre desenha paredes, também não guarda (a sala ainda está aberta).
    if (this.wallTool || (!activeWalls(this.table).length && !vis.dark)) return;
    this.explored.add(vis, this.worldW, this.worldH);
    if (this.opts.isGM && this.opts.onExplored) {
      clearTimeout(this.exploreTimer);
      this.exploreTimer = setTimeout(() => {
        const data = this.explored.toJSON();
        this.exploredKey = data.mask.length + ':' + data.mask.slice(-32);
        this.opts.onExplored(data);
      }, 2500);
    }
  }
  resetExplored() {
    this.explored.clear();
    clearTimeout(this.exploreTimer);
    this.exploreSeen = '';
    this.exploredKey = '';
    this.dirty = true;
  }
  // máscaras da área visível na tela (e o cinza da visão no escuro, desenhado logo sobre o mapa)
  paintDynMasks(vis, imgs, scale, ctx) {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const dpr = this.dpr || 1;
    const xf = [dpr * this.view.zoom, 0, 0, dpr * this.view.zoom, dpr * this.view.x, dpr * this.view.y];
    const mk = (k) => {
      let c = this[k];
      if (!c) c = this[k] = document.createElement('canvas');
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
      }
      return c;
    };
    const mask = mk('visMaskC');
    const grey = vis.dark ? mk('greyMaskC') : null;
    paintVisible(mask, vis, xf, grey);
    if (grey && vis.sources.some((s) => s.dv)) {
      const gc = mk('greyMapC');
      const g = gc.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, W, H);
      g.setTransform(...xf);
      g.filter = 'grayscale(1) brightness(0.85)';
      const sy = scale * (this.table.mapAspect || 1);
      for (const img of imgs) g.drawImage(img, 0, 0, img.naturalWidth * scale, img.naturalHeight * sy);
      g.filter = 'none';
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(grey, 0, 0);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(gc, 0, 0);
      ctx.restore();
    }
  }
  drawDarkness() {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const dpr = this.dpr || 1;
    let c = this.darkC;
    if (!c) c = this.darkC = document.createElement('canvas');
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#05080a';
    g.fillRect(0, 0, W, H);
    const d = dynOf(this.table);
    if (d.explored) {
      // o que já foi explorado: aparece, mas bem mais escuro
      g.globalCompositeOperation = 'destination-out';
      g.globalAlpha = 0.42;
      g.imageSmoothingEnabled = true;
      g.setTransform(dpr * this.view.zoom, 0, 0, dpr * this.view.zoom, dpr * this.view.x, dpr * this.view.y);
      g.drawImage(this.explored.canvas, 0, 0, this.explored.canvas.width * 6, this.explored.canvas.height * 6);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
    }
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(this.visMaskC, 0, 0);
    g.globalCompositeOperation = 'source-over';
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = this.opts.isGM ? 0.78 : 1; // Mestre "vendo como os jogadores" ainda enxerga um pouco
    ctx.drawImage(c, 0, 0);
    ctx.restore();
  }
  drawWalls(vis, dynView) {
    const ctx = this.ctx;
    const gs = this.table.gridSize || 70;
    const z = this.view.zoom;
    const walls = activeWalls(this.table);
    const gm = this.opts.isGM;
    const showLines = gm && !(dynView && !this.wallTool);
    ctx.save();
    ctx.lineCap = 'round';
    if (showLines) {
      for (const s of walls) {
        const ax = s.x1 * gs;
        const ay = s.y1 * gs;
        const bx = s.x2 * gs;
        const by = s.y2 * gs;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.lineWidth = 6 / z;
        ctx.setLineDash([]);
        ctx.stroke();
        ctx.lineWidth = 3 / z;
        if (s.t === 'window') {
          ctx.strokeStyle = '#7fd3ff';
          ctx.setLineDash([7 / z, 5 / z]);
        } else if (s.t === 'door') ctx.strokeStyle = s.open ? 'rgba(255,183,77,0.55)' : '#ffb74d';
        else ctx.strokeStyle = s.one ? '#ce93d8' : '#f2f2f2';
        ctx.stroke();
        ctx.setLineDash([]);
        // parede de um lado: tracinhos do lado que bloqueia
        if (s.one) {
          const L = Math.hypot(bx - ax, by - ay) || 1;
          const nx = (-(by - ay) / L) * Math.sign(s.one);
          const ny = ((bx - ax) / L) * Math.sign(s.one);
          ctx.strokeStyle = '#ce93d8';
          ctx.lineWidth = 2 / z;
          const n = Math.max(1, Math.floor(L / (gs * 0.5)));
          for (let i = 0; i <= n; i++) {
            const px = ax + ((bx - ax) * i) / n;
            const py = ay + ((by - ay) * i) / n;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + nx * 7 / z, py + ny * 7 / z);
            ctx.stroke();
          }
        }
        if (this.gapStart && this.gapStart.id === s.id) {
          ctx.beginPath();
          ctx.arc(ax + (bx - ax) * this.gapStart.k, ay + (by - ay) * this.gapStart.k, 5 / z, 0, Math.PI * 2);
          ctx.fillStyle = '#ff5252';
          ctx.fill();
        }
      }
    }
    // portas: ícone no meio (Mestre sempre; jogadores só as que estão vendo, se puderem abrir)
    const d = dynOf(this.table);
    for (const s of walls) {
      if (s.t !== 'door') continue;
      const mx = ((s.x1 + s.x2) / 2) * gs;
      const my = ((s.y1 + s.y2) / 2) * gs;
      if (!gm && !(d.playersDoors && this.doorSeen(s, vis))) continue;
      const r = 11 / z;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fillStyle = s.locked ? 'rgba(120,20,20,0.95)' : 'rgba(30,22,12,0.92)';
      ctx.fill();
      ctx.lineWidth = 1.5 / z;
      ctx.strokeStyle = '#ffb74d';
      ctx.stroke();
      const ic = iconImage(s.locked && !s.open ? 'lock' : s.open ? 'door-open' : 'door-closed', () => (this.dirty = true));
      if (ic) ctx.drawImage(ic, mx - r * 0.62, my - r * 0.62, r * 1.24, r * 1.24);
    }
    // Mestre: alcance da luz e da visão do token selecionado
    if (gm && d.on && this.selected.size === 1) {
      const t = this.tokById([...this.selected][0]);
      if (t && vis) {
        const src = vis.sources.find((x) => x.id === t.id);
        if (src && src.pts.length) {
          ctx.beginPath();
          for (let i = 0; i < src.pts.length; i += 2) (i ? ctx.lineTo(src.pts[i], src.pts[i + 1]) : ctx.moveTo(src.pts[i], src.pts[i + 1]));
          ctx.closePath();
          ctx.save();
          ctx.clip();
          ctx.beginPath();
          ctx.arc(src.x, src.y, src.R, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(97,175,239,0.10)';
          ctx.fill();
          ctx.restore();
        }
        const L = lightOf(t);
        if (L) {
          const s2 = (t.size || 1) * gs;
          ctx.beginPath();
          ctx.arc(t.x * gs + s2 / 2, t.y * gs + s2 / 2, (L.dim / 1.5) * gs + s2 / 2, 0, Math.PI * 2);
          ctx.setLineDash([6 / z, 5 / z]);
          ctx.strokeStyle = 'rgba(255,200,90,0.8)';
          ctx.lineWidth = 1.5 / z;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    // prévia da ferramenta
    if (this.wallTool && this.mouseWorld) {
      const m = this.wallTool.mode;
      if (['wall', 'door', 'window', 'oneway'].includes(m)) {
        const p = this.snapPt(this.mouseWorld, this.mouseFree);
        ctx.beginPath();
        ctx.arc(p.x * gs, p.y * gs, 4 / z, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd36b';
        ctx.fill();
        if (this.wallChain) {
          ctx.beginPath();
          ctx.moveTo(this.wallChain.last.x * gs, this.wallChain.last.y * gs);
          ctx.lineTo(p.x * gs, p.y * gs);
          ctx.setLineDash([6 / z, 5 / z]);
          ctx.strokeStyle = '#ffd36b';
          ctx.lineWidth = 2.5 / z;
          ctx.stroke();
          ctx.setLineDash([]);
          const meters = Math.hypot(p.x - this.wallChain.last.x, p.y - this.wallChain.last.y) * 1.5;
          ctx.font = `600 ${12 / z}px Segoe UI, sans-serif`;
          ctx.fillStyle = '#ffd36b';
          ctx.textAlign = 'left';
          ctx.fillText(`${(Math.round(meters * 10) / 10).toLocaleString('pt-BR')} m`, p.x * gs + 8 / z, p.y * gs - 8 / z);
        }
      }
      if (m === 'room' && this.roomCells) {
        ctx.fillStyle = 'rgba(255,211,107,0.25)';
        for (const k of this.roomCells) {
          const [x, y] = k.split(',').map(Number);
          ctx.fillRect(x * gs, y * gs, gs, gs);
        }
      } else if (m === 'room') {
        ctx.strokeStyle = 'rgba(255,211,107,0.8)';
        ctx.lineWidth = 1.5 / z;
        ctx.strokeRect(Math.floor(this.mouseWorld.x / gs) * gs, Math.floor(this.mouseWorld.y / gs) * gs, gs, gs);
      }
    }
    ctx.restore();
  }
}
