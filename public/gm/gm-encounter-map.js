// Cenário dos encontros: posicionar tokens (criaturas e personagens) sobre um mapa vindo dos Locais.
import { $, $$, esc, icon, initials, toast } from '/shared/util.js';
import { FogMask, fogLook } from '/shared/fog.js';
import { addOpening } from '/shared/vision.js';
import { fogPrefs, renderFogPanel, fogKey, isBrush } from './fog-panel.js';
import { pickMonster, monsterArt, monsterSize } from './gm-compendium.js';
import { gridFromMeasure, snapTokenPos, refineMeasure } from '/shared/grid-measure.js';
import { startTour, SCENE_TOUR } from '/shared/tour.js';

// Lista de tokens do encontro: uma entrada por criatura (respeitando a quantidade) e, opcionalmente, os personagens.
export function encounterTokens(enc, mons, chars) {
  const out = [];
  (enc.monsters || []).forEach((e, ei) => {
    const m = mons.find((x) => x.id === e.monsterId) || { name: 'Criatura não instalada' };
    const art = m.id ? monsterArt(m) : { url: null };
    for (let n = 1; n <= e.count; n++) out.push({ key: `m:${ei}:${n}`, kind: 'mon', name: e.count > 1 ? `${m.name} ${n}` : m.name, color: '#8b2b1f', entry: ei, n, img: art.url, monsterId: m.id, hidden: !!e.hidden, size: m.id ? monsterSize(m) : 1 });
  });
  if (enc.placeParty !== false) for (const c of chars) out.push({ key: `c:${c.id}`, kind: 'pc', name: c.name, color: c.color || '#61afef', img: c.portrait || null, characterId: c.id });
  return out;
}

// Posições padrão para quem ainda não foi posicionado: personagens à esquerda, criaturas à direita.
export function defaultPositions(tokens, positions, cols = 20) {
  const pos = Object.assign({}, positions || {});
  let pc = 0;
  let mn = 0;
  // criaturas grandes ocupam mais quadrados: o espaçamento segue a maior delas
  const step = Math.max(1, ...tokens.filter((t) => t.kind !== 'pc').map((t) => Math.ceil(t.size || 1)));
  for (const t of tokens) {
    if (pos[t.key]) continue;
    if (t.kind === 'pc') {
      pos[t.key] = { x: 1 + (pc % 2), y: 1 + Math.floor(pc / 2) };
      pc++;
    } else {
      pos[t.key] = { x: Math.max(4, cols - 3 * step) + (mn % 3) * step, y: 1 + Math.floor(mn / 3) * step };
      mn++;
    }
  }
  return pos;
}

const loadImg = (url) =>
  new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });

// Abre o editor. Altera enc.scene / enc.positions / enc.placeParty. Resolve true se o mestre confirmou.
export async function editEncounterScene(enc, mons, chars) {
  const scene = Object.assign({ gridSize: 70, mapScale: 1 }, enc.scene);
  const img = await loadImg(scene.url);
  let placeParty = enc.placeParty !== false;
  let positions = Object.assign({}, enc.positions || {});
  let zoom = 0;
  // névoa de guerra do cenário: pintada aqui, carregada na mesa ao iniciar o encontro
  const W0 = img ? img.naturalWidth * scene.mapScale : scene.gridSize * 30;
  const H0 = img ? img.naturalHeight * scene.mapScale * (scene.mapAspect || 1) : scene.gridSize * 20;
  // pincel de névoa removido: a máscara antiga da cena não é mais mostrada nem salva
  let fog = null;
  // mesmo painel e mesmas opções do pincel da mesa virtual
  const fst = fogPrefs();
  let fogOn = false;
  const undo = [];
  // criaturas adicionadas aqui voltam ao que eram se o Mestre cancelar
  const monstersBefore = JSON.parse(JSON.stringify(enc.monsters || []));
  // paredes do cenário (névoa dinâmica): carregadas na mesa ao iniciar o encontro
  let walls = JSON.parse(JSON.stringify(scene.walls || []));
  let wallMode = null; // wall | door | window | erase
  let chain = null;
  const wallUndo = [];
  const wid = () => 'w' + Math.random().toString(36).slice(2, 9);
  let placing = null; // { keys, label }
  let measuring = null; // Medir quadrado: { nx, ny }
  let gridFlash = 0; // mostra a grade por alguns segundos depois de medir
  let hl = null; // token destacado pela lista

  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal scene-modal';
    dlg.innerHTML = `<form method="dialog">
      <div class="scene-top"><h3>${icon('map')} Cenário: ${esc(scene.name || 'mapa')}</h3><button type="button" class="help-btn" data-help title="Tutorial: o que dá para fazer aqui e como usar">${icon('info', 'sm')} Como usar</button><span class="spacer"></span>
        <label title="Tamanho de um token Médio (equivale a 1,5 m)">Tokens <input type="number" min="20" max="300" data-k="gridSize" value="${scene.gridSize}"> px</label>
        <label>Escala do mapa <input type="number" min="0.1" max="5" step="0.05" data-k="mapScale" value="${scene.mapScale}"></label>
        <button type="button" class="btn small" data-a="measure" title="Medir quadrado: arraste de canto a canto sobre um quadrado da grade desenhada no mapa (ou um bloco de vários). O mapa se ajusta para cada quadrado valer 1,5 m e os tokens passam a se encaixar na grade.">${icon('ruler', 'sm')} Medir quadrado</button>
        <button type="button" class="btn small icon ${scene.snap ? 'on' : ''}" data-a="snap" title="Ímã: tokens se encaixam na grade ao soltar">${icon('magnet', 'sm')}</button>
        <label>Zoom <input type="range" min="0.15" max="2" step="0.05" data-zoom></label>
        <label class="chk"><input type="checkbox" data-party ${placeParty ? 'checked' : ''}> Personagens</label>
        <button type="button" class="btn small" data-a="auto">${icon('refresh-cw', 'sm')} Reorganizar</button>
        <button type="button" class="btn small" data-a="walls" title="Paredes, portas e janelas para a névoa dinâmica">${icon('brick-wall', 'sm')} Paredes</button></div>
      <p class="muted small" style="margin:0 0 8px">Arraste os tokens ou use a lista à esquerda (<b>Posicionar</b> e depois clique no mapa). Em <b>Paredes</b> você desenha paredes e portas para a névoa dinâmica (visão e luz). <b>Segure Ctrl e arraste</b> (ou use o botão do meio) para mover o mapa; <b>Ctrl + roda</b> dá zoom.</p>
      <div class="scene-wrap"><aside class="scene-side"></aside><div class="scene-stage"><div class="scene-world"></div></div></div>
      <div class="modal-actions"><span class="muted small" data-count></span><span class="spacer"></span><button type="button" class="btn ghost" data-a="cancel">Cancelar</button><button type="button" class="btn primary" data-a="ok">${icon('save', 'sm')} Salvar posições</button></div></form>`;
    document.body.appendChild(dlg);
    const stage = dlg.querySelector('.scene-stage');
    const world = dlg.querySelector('.scene-world');
    const wrap = dlg.querySelector('.scene-wrap');
    const W = () => (img ? img.naturalWidth * scene.mapScale : scene.gridSize * 30);
    const H = () => (img ? img.naturalHeight * scene.mapScale * (scene.mapAspect || 1) : scene.gridSize * 20);
    const cols = () => Math.max(1, Math.floor(W() / scene.gridSize));

    function draw() {
      const toks = encounterTokens(Object.assign({}, enc, { placeParty }), mons, chars);
      positions = defaultPositions(toks, positions, cols());
      const gs = scene.gridSize * zoom;
      world.style.width = W() * zoom + 'px';
      world.style.height = H() * zoom + 'px';
      world.style.backgroundImage = `${img ? `url('${scene.url}'),` : ''} none`;
      world.style.setProperty('--gs', gs + 'px');
      world.innerHTML = toks.map((t) => {
        const p = positions[t.key];
        const style = `left:${p.x * gs}px;top:${p.y * gs}px;width:${gs * (t.size || 1)}px;height:${gs * (t.size || 1)}px;background:${esc(t.color)}${t.img ? ` url('${esc(t.img)}') center/cover` : ''};font-size:${Math.max(9, gs * 0.32)}px`;
        return `<div class="scene-tok ${t.kind} ${hl === t.key ? 'hl' : ''} ${t.hidden ? 'hid' : ''}" data-key="${esc(t.key)}" style="${style}" title="${esc(t.name)}">${t.img ? '' : esc(initials(t.name))}<span>${esc(t.name)}</span></div>`;
      }).join('');
      // camada da névoa (abaixo dos tokens) e superfície de pintura (acima, só com o pincel ligado)
      if (fog) placeFogCanvas();
      if (fogOn) {
        const pad = document.createElement('div');
        pad.className = 'scene-paint';
        pad.innerHTML = '<svg class="scene-sel"></svg><div class="scene-brush"></div>';
        world.appendChild(pad);
        bindPaint(pad);
      }
      // paredes: linhas por cima do mapa (só para ver) e, no modo paredes, uma superfície para desenhar
      const wsvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      wsvg.setAttribute('class', 'scene-walls');
      wsvg.style.width = W() * zoom + 'px';
      wsvg.style.height = H() * zoom + 'px';
      wsvg.innerHTML = walls.map((w) => `<line x1="${w.x1 * gs}" y1="${w.y1 * gs}" x2="${w.x2 * gs}" y2="${w.y2 * gs}" class="sw-${w.t || 'wall'}"/>`).join('') + walls.filter((w) => w.t === 'door').map((w) => `<circle cx="${((w.x1 + w.x2) / 2) * gs}" cy="${((w.y1 + w.y2) / 2) * gs}" r="6" class="sw-door-dot"/>`).join('') + '<line class="sw-preview" x1="0" y1="0" x2="0" y2="0" visibility="hidden"/><circle class="sw-cursor" r="4" visibility="hidden"/>';
      world.appendChild(wsvg);
      if (wallMode) {
        const pad = document.createElement('div');
        pad.className = 'scene-paint scene-wallpad';
        world.appendChild(pad);
        bindWalls(pad, wsvg);
      }
      if (gridFlash > Date.now()) {
        // grade (cada quadrado = 1,5 m) por cima do mapa, para conferir a medida
        const gd = document.createElement('div');
        gd.className = 'scene-grid';
        const o = scene.gridOff || { x: 0, y: 0 };
        gd.style.backgroundSize = `${gs}px ${gs}px`;
        gd.style.backgroundPosition = `${(o.x % 1) * gs}px ${(o.y % 1) * gs}px`;
        world.appendChild(gd);
        setTimeout(() => gd.classList.add('out'), Math.max(0, gridFlash - Date.now() - 600));
      }
      if (measuring) {
        const pad = document.createElement('div');
        pad.className = 'scene-paint scene-measure';
        pad.innerHTML = '<div class="scene-mrect" hidden></div>';
        world.appendChild(pad);
        bindMeasure(pad);
      }
      dlg.querySelector('[data-a=snap]').classList.toggle('on', !!scene.snap);
      dlg.querySelector('[data-a=measure]').classList.toggle('on', !!measuring);
      dlg.querySelector('[data-count]').textContent = `${toks.filter((t) => t.kind === 'mon').length} criatura(s)${placeParty ? ` • ${toks.filter((t) => t.kind === 'pc').length} personagem(ns)` : ''}`;
      $$('.scene-tok', world).forEach(bindDrag);
      if (placing) {
        const g = document.createElement('div');
        g.className = 'scene-ghost';
        g.style.width = g.style.height = gs + 'px';
        g.hidden = true;
        world.appendChild(g);
      }
      drawPanel();
      drawSide(toks);
    }

    // ---- lista lateral: tokens do encontro, adicionar criatura, posicionar com um clique no mapa ----
    function drawSide(toks) {
      const side = wrap.querySelector('.scene-side');
      const mons = toks.filter((t) => t.kind === 'mon');
      const pcs = toks.filter((t) => t.kind === 'pc');
      const row = (t) => `<div class="ss-row ${hl === t.key ? 'on' : ''}" data-key="${esc(t.key)}"><span class="ss-av ${t.kind}" style="background-color:${esc(t.color)}${t.img ? `;background-image:url('${esc(t.img)}')` : ''}">${t.img ? '' : esc(initials(t.name))}</span><span class="ss-name">${esc(t.name)}</span>
        <button type="button" data-place="${esc(t.key)}" title="Clique e depois clique no mapa onde ${esc(t.name)} começa">${icon('map-pin', 'sm')}</button></div>`;
      side.innerHTML = `<button type="button" class="btn small primary ss-add" data-a="addmon">${icon('plus', 'sm')} Criatura</button>
        <div class="ss-sec"><b>${icon('skull', 'sm')} Criaturas</b>${mons.length > 1 ? `<button type="button" class="linkish" data-place-all="mon" title="Posicionar todas de uma vez">todas</button>` : ''}</div>
        ${mons.map(row).join('') || '<p class="muted small">Nenhuma ainda.</p>'}
        ${placeParty ? `<div class="ss-sec"><b>${icon('users', 'sm')} Grupo</b>${pcs.length > 1 ? `<button type="button" class="linkish" data-place-all="pc">todos</button>` : ''}</div>${pcs.map(row).join('') || '<p class="muted small">Sem personagens na campanha.</p>'}` : ''}`;
      side.querySelector('[data-a=addmon]').onclick = addCreature;
      side.querySelectorAll('[data-place]').forEach((b) => (b.onclick = (e) => {
        e.stopPropagation();
        const t = toks.find((x) => x.key === b.dataset.place);
        startPlace([t.key], t.name);
      }));
      side.querySelectorAll('[data-place-all]').forEach((b) => (b.onclick = () => {
        const list = toks.filter((t) => t.kind === b.dataset.placeAll);
        startPlace(list.map((t) => t.key), b.dataset.placeAll === 'mon' ? 'as criaturas' : 'o grupo');
      }));
      side.querySelectorAll('.ss-row').forEach((r) => (r.onclick = () => {
        hl = hl === r.dataset.key ? null : r.dataset.key;
        draw();
        world.querySelector('.scene-tok.hl')?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
      }));
    }
    function startPlace(keys, label) {
      placing = { keys, label };
      stage.classList.add('placing');
      let hint = wrap.querySelector('.place-hint');
      if (!hint) {
        hint = document.createElement('div');
        hint.className = 'place-hint';
        wrap.appendChild(hint);
      }
      hint.innerHTML = `<b>Clique no mapa</b> onde ${esc(label)} ${keys.length > 1 ? 'vão começar' : 'vai começar'} <small>(Esc cancela)</small>`;
      draw();
    }
    function stopPlace() {
      placing = null;
      stage.classList.remove('placing');
      wrap.querySelector('.place-hint')?.remove();
      draw();
    }
    async function addCreature() {
      const r = await pickMonster({ simple: true });
      dlg.showModal && !dlg.open && dlg.showModal();
      if (!r) return;
      enc.monsters = enc.monsters || [];
      let ei = enc.monsters.findIndex((x) => x.monsterId === r.monster.id);
      let from = 1;
      if (ei >= 0) {
        from = enc.monsters[ei].count + 1;
        enc.monsters[ei].count += r.count;
      } else {
        enc.monsters.push({ monsterId: r.monster.id, count: r.count });
        ei = enc.monsters.length - 1;
      }
      const keys = [];
      for (let n = from; n < from + r.count; n++) keys.push(`m:${ei}:${n}`);
      startPlace(keys, r.count > 1 ? `os ${r.count} ${r.monster.name}` : r.monster.name);
    }
    // a névoa aparece com a textura de neblina (a máscara em si fica escondida)
    const look = document.createElement('canvas');
    let lookRaf = 0;
    const refreshLook = () => {
      if (lookRaf) return;
      lookRaf = requestAnimationFrame(() => {
        lookRaf = 0;
        if (fog) fogLook(fog, look);
      });
    };
    function placeFogCanvas() {
      fog.resize(Math.max(fog.worldW, W()), Math.max(fog.worldH, H()));
      fogLook(fog, look);
      const c = look;
      c.className = 'scene-fog';
      c.style.width = fog.worldW * zoom + 'px';
      c.style.height = fog.worldH * zoom + 'px';
      const pad = world.querySelector('.scene-paint');
      if (pad) world.insertBefore(c, pad);
      else world.appendChild(c);
    }
    const ensureFog = () => {
      if (!fog) {
        if (!fst.hide) return false;
        fog = new FogMask(W(), H());
        placeFogCanvas();
      }
      return true;
    };
    const pushUndo = () => {
      undo.push(fog ? fog.snapshot() : null);
      if (undo.length > 30) undo.shift();
    };
    const doUndo = () => {
      if (!undo.length) return;
      const s = undo.pop();
      if (s) {
        if (!fog) fog = new FogMask(W(), H());
        fog.restore(s);
      } else fog = null;
      draw();
    };

    // ---- paredes: clique a clique (Alt solta da grade); apagar clicando sobre a parede ----
    function setWalls(list) {
      wallUndo.push(JSON.stringify(walls));
      if (wallUndo.length > 50) wallUndo.shift();
      walls = list;
      draw();
    }
    function bindWalls(pad, svg) {
      const gsz = scene.gridSize;
      const toGrid = (ev, free) => {
        const r = world.getBoundingClientRect();
        const x = (ev.clientX - r.left) / zoom / gsz;
        const y = (ev.clientY - r.top) / zoom / gsz;
        return free ? { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 } : { x: Math.round(x), y: Math.round(y) };
      };
      const prev = svg.querySelector('.sw-preview');
      const cur = svg.querySelector('.sw-cursor');
      const gs = gsz * zoom;
      pad.addEventListener('pointermove', (ev) => {
        if (wallMode === 'erase') return;
        const p = toGrid(ev, ev.altKey);
        cur.setAttribute('cx', p.x * gs);
        cur.setAttribute('cy', p.y * gs);
        cur.setAttribute('visibility', 'visible');
        if (chain) {
          prev.setAttribute('x1', chain.x * gs);
          prev.setAttribute('y1', chain.y * gs);
          prev.setAttribute('x2', p.x * gs);
          prev.setAttribute('y2', p.y * gs);
          prev.setAttribute('visibility', 'visible');
        }
      });
      pad.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 || ev.ctrlKey) return;
        ev.preventDefault();
        if (wallMode === 'erase') {
          const r = world.getBoundingClientRect();
          const px = (ev.clientX - r.left) / zoom;
          const py = (ev.clientY - r.top) / zoom;
          let best = null;
          let bd = 10 / zoom;
          for (const w of walls) {
            const ax = w.x1 * gsz;
            const ay = w.y1 * gsz;
            const dx = w.x2 * gsz - ax;
            const dy = w.y2 * gsz - ay;
            const L = dx * dx + dy * dy || 1;
            const k = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
            const d = Math.hypot(px - (ax + k * dx), py - (ay + k * dy));
            if (d < bd) {
              bd = d;
              best = w;
            }
          }
          if (best) setWalls(walls.filter((w) => w !== best));
          return;
        }
        const p = toGrid(ev, ev.altKey);
        if (!chain) {
          chain = p;
          return;
        }
        if (p.x === chain.x && p.y === chain.y) return;
        const seg = { id: wid(), x1: chain.x, y1: chain.y, x2: p.x, y2: p.y, t: wallMode };
        if (wallMode === 'door') seg.open = false;
        chain = wallMode === 'door' ? null : p;
        setWalls(addOpening(walls, seg, wid));
      });
      pad.addEventListener('dblclick', () => {
        chain = null;
        draw();
      });
    }
    function drawWallPanel() {
      let p = wrap.querySelector('.vis-panel');
      dlg.querySelector('[data-a=walls]').classList.toggle('on', !!wallMode);
      if (!wallMode) return p && p.remove();
      if (!p) {
        p = document.createElement('div');
        p.className = 'fog-panel vis-panel';
        wrap.appendChild(p);
        p.addEventListener('pointerdown', (e) => e.stopPropagation());
      }
      const tools = [['wall', 'Parede', 'brick-wall'], ['door', 'Porta', 'door-closed'], ['window', 'Janela', 'app-window'], ['erase', 'Apagar', 'eraser']];
      p.innerHTML = `<div class="lp-head"><span>${icon('brick-wall', 'sm')} Paredes</span><span class="spacer"></span><button type="button" data-w="undo" title="Desfazer (Ctrl+Z)" ${wallUndo.length ? '' : 'disabled'}>${icon('rotate-ccw', 'sm')}</button><button type="button" data-w="close" title="Fechar">${icon('x', 'sm')}</button></div>
        <div class="fp-body"><div class="fp-shapes vp-tools">${tools.map(([v, l, ic]) => `<button type="button" data-wt="${v}" class="${wallMode === v ? 'on' : ''}">${icon(ic, 'sm')}<small>${l}</small></button>`).join('')}</div>
        <label class="fp-chk" title="Sem luz ninguém enxerga: só tochas, magias de luz e visão no escuro"><input type="checkbox" data-w="dark" ${scene.dark ? 'checked' : ''}> ${icon('moon', 'sm')} Cenário escuro</label>
        <p class="lp-tip">${walls.length} parede(s). Clique ponto a ponto; duplo clique ou Esc termina. <b>Alt</b> solta da grade. Ao iniciar o encontro, as paredes vão para a mesa e a névoa dinâmica liga.</p></div>`;
      p.querySelector('[data-w=close]').onclick = () => {
        wallMode = null;
        chain = null;
        draw();
      };
      p.querySelector('[data-w=undo]').onclick = () => {
        if (!wallUndo.length) return;
        walls = JSON.parse(wallUndo.pop());
        draw();
      };
      p.querySelector('[data-w=dark]').onchange = (e) => (scene.dark = e.target.checked);
      p.querySelectorAll('[data-wt]').forEach((b) => (b.onclick = () => {
        wallMode = b.dataset.wt;
        chain = null;
        draw();
      }));
    }

    // painel flutuante da névoa (igual ao da mesa virtual)
    function drawPanel() {
      drawWallPanel();
      let p = wrap.querySelector('.fog-panel:not(.vis-panel)');
      if (!fogOn) return p && p.remove();
      if (!p) {
        p = document.createElement('div');
        p.className = 'fog-panel';
        wrap.appendChild(p);
        p.addEventListener('pointerdown', (e) => e.stopPropagation());
      }
      renderFogPanel(p, fst, handlers);
    }
    const handlers = {
      tip: 'Os jogadores começam vendo a névoa preta onde você pintar.',
      undoCount: () => undo.length,
      onUndo: doUndo,
      onClose: () => {
        fogOn = false;
        draw();
      },
      onChange: (light) => (light ? updateBrush() : draw()),
      onCover: () => {
        pushUndo();
        if (!fog) fog = new FogMask(W(), H());
        fog.coverAll();
        draw();
      },
      onClear: () => {
        pushUndo();
        fog = null;
        draw();
      }
    };
    let lastMouse = null;
    function updateBrush() {
      const b = world.querySelector('.scene-brush');
      if (!b) return;
      const show = lastMouse && isBrush(fst);
      b.hidden = !show;
      if (!show) return;
      const s = fst.size * zoom;
      Object.assign(b.style, { width: s + 'px', height: s + 'px', left: lastMouse.x * zoom - s / 2 + 'px', top: lastMouse.y * zoom - s / 2 + 'px', borderRadius: fst.shape === 'square' ? '0' : '50%' });
      b.classList.toggle('smoke', fst.shape === 'smoke');
      b.classList.toggle('hide', fst.hide);
    }

    function bindPaint(pad) {
      const sel = pad.querySelector('.scene-sel');
      const pt = (ev) => {
        const r = world.getBoundingClientRect();
        return { x: (ev.clientX - r.left) / zoom, y: (ev.clientY - r.top) / zoom };
      };
      pad.addEventListener('pointermove', (ev) => {
        lastMouse = pt(ev);
        updateBrush();
      });
      pad.addEventListener('pointerleave', () => {
        lastMouse = null;
        updateBrush();
      });
      pad.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.ctrlKey) return;
        e.preventDefault();
        pad.setPointerCapture(e.pointerId);
        pushUndo();
        const hide = fst.hide;
        const o = { shape: fst.shape, soft: fst.soft };
        const start = pt(e);
        let last = start;
        const pts = [[start.x, start.y]];
        const drawSel = (p) => {
          sel.setAttribute('class', 'scene-sel ' + (hide ? 'hide' : 'reveal'));
          if (fst.shape === 'rect') sel.innerHTML = `<rect x="${Math.min(start.x, p.x) * zoom}" y="${Math.min(start.y, p.y) * zoom}" width="${Math.abs(p.x - start.x) * zoom}" height="${Math.abs(p.y - start.y) * zoom}"/>`;
          else sel.innerHTML = `<polygon points="${pts.map(([x, y]) => `${x * zoom},${y * zoom}`).join(' ')}"/>`;
        };
        if (isBrush(fst) && ensureFog()) {
          fog.paint(start.x, start.y, fst.size / 2, hide, o);
          refreshLook();
        }
        const move = (ev) => {
          const p = pt(ev);
          if (isBrush(fst)) {
            if (fog) {
              fog.stroke(last.x, last.y, p.x, p.y, fst.size / 2, hide, o);
              refreshLook();
            }
          } else {
            if (fst.shape === 'lasso' && Math.hypot(p.x - last.x, p.y - last.y) * zoom < 5) return;
            if (fst.shape === 'lasso') pts.push([p.x, p.y]);
            drawSel(p);
          }
          last = p;
        };
        const up = (ev) => {
          pad.removeEventListener('pointermove', move);
          pad.removeEventListener('pointerup', up);
          sel.innerHTML = '';
          if (!isBrush(fst) && ensureFog()) {
            const p = pt(ev);
            if (fst.shape === 'rect') {
              if (Math.abs(p.x - start.x) > 3 && Math.abs(p.y - start.y) > 3) fog.rect(start.x, start.y, p.x, p.y, hide);
            } else fog.poly(pts, hide);
            refreshLook();
          }
          drawPanel();
        };
        pad.addEventListener('pointermove', move);
        pad.addEventListener('pointerup', up);
      });
    }

    function bindDrag(el) {
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.ctrlKey) return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const gs = scene.gridSize * zoom;
        const r = world.getBoundingClientRect();
        const ox = e.clientX - el.offsetLeft - r.left;
        const oy = e.clientY - el.offsetTop - r.top;
        el.classList.add('drag');
        const move = (ev) => {
          el.style.left = ev.clientX - r.left - ox + 'px';
          el.style.top = ev.clientY - r.top - oy + 'px';
        };
        const up = (ev) => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.classList.remove('drag');
          let x = Math.round(Math.min(W() / scene.gridSize - 1, Math.max(0, (ev.clientX - r.left - ox) / gs)) * 100) / 100;
          let y = Math.round(Math.min(H() / scene.gridSize - 1, Math.max(0, (ev.clientY - r.top - oy) / gs)) * 100) / 100;
          if (scene.snap) ({ x, y } = snapTokenPos(x, y, 1, scene.gridOff)); // ímã: encaixa na grade
          positions[el.dataset.key] = { x, y };
          el.style.left = x * gs + 'px';
          el.style.top = y * gs + 'px';
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
      });
    }

    // mover o mapa: segurar Ctrl e arrastar (ou botão do meio); Ctrl + roda = zoom no ponto do mouse
    stage.addEventListener('pointermove', (e) => {
      if (!placing) return;
      const g = world.querySelector('.scene-ghost');
      if (!g) return;
      const r = world.getBoundingClientRect();
      const gs = scene.gridSize * zoom;
      g.hidden = false;
      g.style.left = e.clientX - r.left - gs / 2 + 'px';
      g.style.top = e.clientY - r.top - gs / 2 + 'px';
      g.dataset.n = placing.keys.length > 1 ? placing.keys.length : '';
    });
    stage.addEventListener('pointerdown', (e) => {
      if (placing && e.button === 0 && !e.ctrlKey) {
        e.preventDefault();
        e.stopPropagation();
        const r = world.getBoundingClientRect();
        const x0 = (e.clientX - r.left) / zoom / scene.gridSize - 0.5;
        const y0 = (e.clientY - r.top) / zoom / scene.gridSize - 0.5;
        const maxX = W() / scene.gridSize - 1;
        const maxY = H() / scene.gridSize - 1;
        placing.keys.forEach((k, i) => {
          const x = Math.max(0, Math.min(maxX, x0 + (i % 6) * 1.1));
          const y = Math.max(0, Math.min(maxY, y0 + Math.floor(i / 6) * 1.1));
          positions[k] = scene.snap ? snapTokenPos(x, y, 1, scene.gridOff) : { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
        });
        hl = placing.keys[0];
        stopPlace();
        return;
      }
      if (placing && e.button === 2) {
        e.preventDefault();
        stopPlace();
        return;
      }
      // clicar no mapa tira o foco dos campos (para Ctrl+Z, [ ] e Q funcionarem)
      const ae = document.activeElement;
      if (ae && /INPUT|SELECT/.test(ae.tagName) && ae.type !== 'range') ae.blur();
      if (!(e.ctrlKey || e.button === 1)) return;
      e.preventDefault();
      e.stopPropagation();
      stage.setPointerCapture(e.pointerId);
      const sx = e.clientX;
      const sy = e.clientY;
      const l0 = stage.scrollLeft;
      const t0 = stage.scrollTop;
      stage.classList.add('panning');
      const move = (ev) => {
        stage.scrollLeft = l0 - (ev.clientX - sx);
        stage.scrollTop = t0 - (ev.clientY - sy);
      };
      const up = () => {
        stage.classList.remove('panning');
        stage.removeEventListener('pointermove', move);
        stage.removeEventListener('pointerup', up);
      };
      stage.addEventListener('pointermove', move);
      stage.addEventListener('pointerup', up);
    }, true);
    stage.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = world.getBoundingClientRect();
      const wx = (e.clientX - r.left) / zoom;
      const wy = (e.clientY - r.top) / zoom;
      const z1 = Math.max(0.15, Math.min(2, zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      if (z1 === zoom) return;
      zoom = z1;
      dlg.querySelector('[data-zoom]').value = zoom;
      draw();
      const r2 = world.getBoundingClientRect();
      stage.scrollLeft += r2.left + wx * zoom - e.clientX;
      stage.scrollTop += r2.top + wy * zoom - e.clientY;
    }, { passive: false });
    const ctrlCursor = (e) => stage.classList.toggle('ctrl', e.ctrlKey);
    document.addEventListener('keydown', ctrlCursor);
    document.addEventListener('keyup', ctrlCursor);
    // atalhos do pincel (Ctrl+Z, [ ], Q)
    dlg.addEventListener('keydown', (e) => {
      if (fogOn) fogKey(e, fst, handlers);
      else if (wallMode && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && wallUndo.length) {
        e.preventDefault();
        walls = JSON.parse(wallUndo.pop());
        draw();
      }
    });

    const fit = () => {
      const sw = stage.clientWidth - 20;
      const sh = stage.clientHeight - 20;
      zoom = Math.max(0.15, Math.min(2, Math.min(sw / W(), sh / H())));
      dlg.querySelector('[data-zoom]').value = zoom;
    };
    $$('[data-k]', dlg).forEach((i) => (i.onchange = () => {
      scene[i.dataset.k] = Math.max(Number(i.min), Number(i.value) || scene[i.dataset.k]);
      draw();
    }));
    dlg.querySelector('[data-zoom]').oninput = (e) => {
      zoom = Number(e.target.value);
      draw();
    };
    dlg.querySelector('[data-party]').onchange = (e) => {
      placeParty = e.target.checked;
      draw();
    };
    dlg.querySelector('[data-a=auto]').onclick = () => {
      positions = {};
      draw();
    };
    // ---- Medir quadrado ----
    function stopMeasure() {
      measuring = null;
      wrap.querySelector('.grid-hint')?.remove();
      draw();
    }
    function startMeasure() {
      if (placing) stopPlace();
      fogOn = false;
      wallMode = null;
      measuring = { nx: 1, ny: 1 };
      wrap.querySelector('.grid-hint')?.remove();
      const hint = document.createElement('div');
      hint.className = 'place-hint grid-hint';
      hint.innerHTML = `<span><b>Arraste de canto a canto</b> sobre um quadrado da grade do mapa</span>
        <label title="Medir vários quadrados de uma vez deixa a grade mais precisa">Quadrados na medida <input type="number" min="1" max="60" value="1" data-n="x"> × <input type="number" min="1" max="60" value="1" data-n="y"></label>
        <button type="button" data-n="cancel">Cancelar</button>`;
      hint.querySelectorAll('input').forEach((inp) => (inp.onchange = () => measuring && (measuring['n' + inp.dataset.n] = Math.max(1, Math.min(60, Math.round(Number(inp.value) || 1))))));
      hint.querySelector('[data-n=cancel]').onclick = stopMeasure;
      wrap.appendChild(hint);
      draw();
    }
    function bindMeasure(pad) {
      const box = pad.querySelector('.scene-mrect');
      pad.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.ctrlKey) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          pad.setPointerCapture(e.pointerId);
        } catch {}
        const r = world.getBoundingClientRect();
        const p0 = { x: e.clientX - r.left, y: e.clientY - r.top };
        let p1 = p0;
        const show = () => {
          box.hidden = false;
          Object.assign(box.style, { left: Math.min(p0.x, p1.x) + 'px', top: Math.min(p0.y, p1.y) + 'px', width: Math.abs(p1.x - p0.x) + 'px', height: Math.abs(p1.y - p0.y) + 'px' });
          const nx = measuring ? measuring.nx : 1;
          const ny = measuring ? measuring.ny : 1;
          box.style.backgroundSize = `${100 / nx}% ${100 / ny}%`;
        };
        const move = (ev) => {
          p1 = { x: ev.clientX - r.left, y: ev.clientY - r.top };
          show();
        };
        const up = (ev) => {
          pad.removeEventListener('pointermove', move);
          pad.removeEventListener('pointerup', up);
          p1 = { x: ev.clientX - r.left, y: ev.clientY - r.top };
          if (!measuring || Math.abs(p1.x - p0.x) < 6 || Math.abs(p1.y - p0.y) < 6) return (box.hidden = true);
          applyMeasure({ x0: p0.x / zoom, y0: p0.y / zoom, x1: p1.x / zoom, y1: p1.y / zoom }, measuring.nx, measuring.ny);
        };
        pad.addEventListener('pointermove', move);
        pad.addEventListener('pointerup', up);
      });
    }
    function applyMeasure(rect, nx, ny) {
      const a0 = scene.mapAspect || 1;
      // refina pela grade desenhada na imagem (a medida à mão é só o ponto de partida)
      const ref = img ? refineMeasure(img, rect, nx, ny, scene.mapScale, a0) : null;
      const m = ref || { rect, nx, ny };
      const g = gridFromMeasure(m.rect, m.nx, m.ny, scene.gridSize, scene.mapScale, a0);
      // o mapa muda de tamanho: tokens e paredes acompanham (continuam no mesmo ponto do mapa)
      const f = g.mapScale / scene.mapScale;
      const fy = f * (g.mapAspect / a0);
      for (const k of Object.keys(positions)) {
        const p = positions[k];
        positions[k] = snapTokenPos((p.x + 0.5) * f - 0.5, (p.y + 0.5) * fy - 0.5, 1, g.gridOff);
      }
      walls = walls.map((w) => Object.assign({}, w, { x1: w.x1 * f, y1: w.y1 * fy, x2: w.x2 * f, y2: w.y2 * fy }));
      Object.assign(scene, { mapScale: g.mapScale, mapAspect: g.mapAspect, gridOff: g.gridOff, snap: true });
      dlg.querySelector('[data-k=mapScale]').value = g.mapScale;
      gridFlash = Date.now() + 3500;
      setTimeout(() => draw(), 3600);
      measuring = null;
      wrap.querySelector('.grid-hint')?.remove();
      fit();
      draw();
      toast(`Grade ajustada${g.square ? '' : ' (quadrados retangulares)'}: cada quadrado do mapa vale 1,5 m. Ímã ligado.`);
    }
    dlg.querySelector('[data-a=measure]').onclick = () => (measuring ? stopMeasure() : startMeasure());
    dlg.querySelector('[data-help]').onclick = () => startTour('scene-editor', SCENE_TOUR, { host: dlg });
    dlg.querySelector('[data-a=snap]').onclick = () => {
      scene.snap = !scene.snap;
      if (scene.snap) {
        for (const k of Object.keys(positions)) positions[k] = snapTokenPos(positions[k].x, positions[k].y, 1, scene.gridOff);
        gridFlash = Date.now() + 2500;
        setTimeout(() => draw(), 2600);
      }
      draw();
    };
    dlg.querySelector('[data-a=walls]').onclick = () => {
      wallMode = wallMode ? null : 'wall';
      chain = null;
      if (wallMode) fogOn = false;
      draw();
    };
    const finish = (ok) => {
      if (!ok) enc.monsters = monstersBefore;
      if (ok) {
        scene.fog = null;
        scene.walls = walls.length ? walls : undefined;
        enc.scene = scene;
        enc.placeParty = placeParty;
        enc.positions = positions;
      }
      document.removeEventListener('keydown', ctrlCursor);
      document.removeEventListener('keyup', ctrlCursor);
      dlg.close();
      dlg.remove();
      resolve(ok);
    };
    dlg.querySelector('[data-a=cancel]').onclick = () => finish(false);
    dlg.querySelector('[data-a=ok]').onclick = () => finish(true);
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (placing) return stopPlace();
      if (measuring) return stopMeasure();
      // Esc: termina a parede em andamento / desliga o modo paredes
      if (wallMode) {
        if (chain) chain = null;
        else wallMode = null;
        draw();
        return;
      }
      // Esc com o pincel ligado só desliga o pincel
      if (fogOn) {
        fogOn = false;
        draw();
        return;
      }
      finish(false);
    });
    dlg.showModal();
    if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
    fit();
    draw();
  });
}
