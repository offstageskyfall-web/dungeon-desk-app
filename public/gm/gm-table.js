// Ferramentas do mestre para a mesa virtual (mapa, tokens, áudio espacial).
import { $, esc, toast, formDialog, confirmDialog, icon } from '/shared/util.js';
import { openTokenPanel } from '/shared/token-panel.js';
import { cropImage } from '/shared/crop.js';
import { gridFromMeasure, refineMeasure, snapTokenPos } from '/shared/grid-measure.js';
import { showShortcuts } from '/shared/shortcuts.js';
import { initScenes, toggleScenes } from './gm-scenes.js';
import { ctx } from './gm.js';
import { getActionKeys, ACTIONS } from './gm-hotkeys.js';
import { addToCombat, combatantOfToken, tokenHpDelta, removeTokenFromCombat } from './gm-combat.js';
import { allMonsters, pickMonster, monsterArt, monsterSize } from './gm-compendium.js';
import { monsterCombatants } from './gm-combat.js';
import { FogMask } from '/shared/fog.js';
import { fogPrefs, renderFogPanel, fogKey } from './fog-panel.js';
import { renderVisionPanel, readUVTTFile, UVTT_ACCEPT } from './vision-panel.js';
import { addSoundPin, addMemoPin, openPin, togglePin, pinMenu, attachTokenSound, tokenSoundPanel } from './map-pins.js';
import { trapMenu, trapContext, editTrap, trapMapItems, initTraps } from './gm-traps.js';
import { phaseItem, initPhase } from './gm-phase.js';
import { dynOf, simplifyWalls } from '/shared/vision.js';
import { requestCheckDialog, showCheckResults } from '/shared/checks.js';

const uid = () => 'tk' + Math.random().toString(36).slice(2, 10);
const lid = () => 'ly' + Math.random().toString(36).slice(2, 9);

// ---------- Névoa de guerra na sessão: pincel para revelar (ou ocultar) áreas aos jogadores ----------
const fogState = fogPrefs({ on: false });
fogState.on = false; // pincel removido: nunca liga
const fogToolOf = () => ({ hide: fogState.hide, size: fogState.size, shape: fogState.shape, soft: fogState.soft });
let fogKeysBound = false;
function applyFogTool() {
  const map = ctx.session && ctx.session.map;
  if (fogState.on && visState.tool) {
    visState.tool = null;
    applyVisTool();
  }
  if (map) {
    map.setFogTool(fogState.on ? fogToolOf() : null);
    map.fogGmAlpha = fogState.gmAlpha;
    map.opts.onFogUndoChange = () => drawFogPanel();
    map.dirty = true;
  }
  const b = $('#fogBtn');
  if (b) b.classList.toggle('on', fogState.on || visState.open);
  drawFogPanel();
  // atalhos enquanto o pincel está ativo (Ctrl+Z, [ ], Q)
  if (!fogKeysBound) {
    fogKeysBound = true;
    document.addEventListener('keydown', (e) => {
      if (!fogState.on || document.querySelector('dialog[open]')) return;
      fogKey(e, fogState, fogHandlers());
    }, true);
  }
}
function fogHandlers() {
  const map = ctx.session && ctx.session.map;
  return {
    showAlpha: true,
    tip: 'Os jogadores veem a névoa preta e não enxergam tokens debaixo dela.',
    undoCount: () => (map ? map.fogUndo.length : 0),
    onUndo: () => {
      if (map && !map.undoFog()) toast('Nada para desfazer na névoa');
    },
    onClose: () => closeFogMenu(),
    onChange: (light) => {
      if (light && map) map.setFogTool(fogToolOf());
      else applyFogTool();
    },
    onAlpha: () => {
      if (!map) return;
      map.fogGmAlpha = fogState.gmAlpha;
      map.dirty = true;
    },
    onCover: () => {
      if (!map) return;
      map.pushFogUndo();
      const f = new FogMask(map.worldW, map.worldH);
      f.coverAll();
      map.fog = f;
      map.emitFog();
      map.dirty = true;
    },
    onClear: () => {
      if (!map) return;
      map.pushFogUndo();
      map.fog = null;
      map.fogKey = '';
      map.dirty = true;
      emit('fog:set', null);
    }
  };
}
// ---------- Névoa dinâmica: paredes, portas, visão e luz ----------
// visState.open = menu Névoa aberto (abas Pincel / Visão e paredes)
// (o pincel de névoa foi removido: o menu mostra só Visão e paredes)
const visState = { open: false, tab: 'vision', tool: null, half: false };
function openFogMenu() {
  visState.open = true;
  visState.tab = 'vision';
  fogState.on = false;
  applyVisTool();
  applyFogTool();
}
function closeFogMenu() {
  visState.open = false;
  visState.tool = null;
  fogState.on = false;
  applyVisTool();
  applyFogTool();
}
function applyVisTool() {
  const map = ctx.session && ctx.session.map;
  if (visState.tool && fogState.on) {
    fogState.on = false;
    applyFogTool();
  }
  if (map) {
    map.setWallTool(visState.tool ? { mode: visState.tool, half: visState.half } : null);
    map.opts.onWallUndoChange = () => drawVisPanel();
  }
  const b = $('#fogBtn');
  if (b) b.classList.toggle('on', fogState.on || visState.open);
  drawVisPanel();
}
function visHandlers() {
  const map = ctx.session && ctx.session.map;
  return {
    table: () => ctx.session && ctx.session.state.table,
    undoCount: () => (map ? map.wallUndo.length : 0),
    onUndo: () => {
      if (map && !map.undoWalls()) toast('Nada para desfazer nas paredes');
    },
    onTool: (mode) => {
      visState.tool = mode;
      if (mode && ctx.view !== 'table') ctx.go('table');
      applyVisTool();
    },
    onHalf: (on) => {
      visState.half = on;
      applyVisTool();
    },
    onDyn: (patch) => {
      const cur = dynOf(ctx.session.state.table);
      // ligar "Guardar o que já foi explorado" começa do zero (o que ficou guardado de antes, sem paredes, revelaria o mapa)
      if (patch.explored && !cur.explored) {
        if (map) map.resetExplored();
        ctx.session.state.table.explored = null;
        emit('explored:set', null);
      }
      emit('table:set', { dyn: Object.assign({}, cur, patch) });
      if (patch.on) toast('Névoa dinâmica ligada: personagens dos jogadores enxergam por padrão');
    },
    onBindWalls: (layerId) => {
      if (!map) return;
      map.setWalls((ctx.session.state.table.walls || []).map((w) => (w.layer ? w : Object.assign({}, w, { layer: layerId }))));
      toast('Paredes ligadas à camada ativa');
      drawVisPanel();
    },
    onResetExplored: () => {
      if (map) map.resetExplored();
      ctx.session.state.table.explored = null;
      emit('explored:set', null);
      toast('Área explorada zerada');
    },
    preview: () => !!(map && map.gmPreview),
    onPreview: (on) => {
      if (!map) return;
      map.gmPreview = on;
      map.dirty = true;
    },
    onImport: () => importUVTT(),
    onWeather: (w) => emit('table:set', { weather: w && w.type ? w : null }),
    rerender: () => drawVisPanel(),
    onClearWalls: (layerId) => map && map.setWalls(layerId ? (ctx.session.state.table.walls || []).filter((w) => w.layer !== layerId) : []),
    onClose: () => closeFogMenu()
  };
}
function drawVisPanel() {
  visBlocks.forEach((fn) => fn());
  drawFogMenu();
}
// menu Névoa flutuante sobre o mapa: abas Pincel e Visão e paredes (some quando há um bloco Névoa no apoio)
function drawFogMenu() {
  const host = $('#map');
  if (!host) return;
  let p = host.querySelector('.fog-menu');
  if (!visState.open || fogBlocks.size) return p && p.remove();
  if (!p) {
    p = document.createElement('div');
    p.className = 'fog-panel fog-menu';
    host.appendChild(p);
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
  }
  if (!p.querySelector('.fm-body')) p.innerHTML = `<div class="fm-body vis-panel"></div>`;
  renderVisionPanel(p.querySelector('.fm-body'), visState, visHandlers());
}
const visBlocks = new Set();

// Importa um mapa .uvtt/.dd2vtt: imagem, paredes, portas e luzes
async function importUVTT() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = UVTT_ACCEPT;
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    try {
      const data = await readUVTTFile(f);
      const table = ctx.session.state.table;
      if ((table.walls || []).length && !(await confirmDialog('Substituir o mapa e as paredes atuais pelos do arquivo?'))) return;
      toast('Importando mapa...');
      const gs = table.gridSize || 70;
      const patch = { dyn: Object.assign({}, dynOf(table), { on: true }), mapScale: Math.round((gs / data.ppg) * 1000) / 1000 };
      if (data.image) {
        const { url } = await ctx.api.upload(data.image);
        const id = lid();
        patch.maps = [{ id, url, name: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Mapa', visible: true }];
        patch.activeLayer = id;
      }
      emit('table:set', patch);
      emit('walls:set', simplifyWalls(data.walls, 0.05));
      // luzes do arquivo viram pequenos tokens de luz (travados, sem nome)
      for (const old of table.tokens.filter((x) => x.isLight)) emit('token:delete', old.id);
      for (const l of data.lights) emit('token:upsert', { id: uid(), name: 'Luz', x: l.x - 0.25, y: l.y - 0.25, size: 0.5, color: '#ffb74d', showName: false, locked: true, isLight: true, light: { bright: l.bright, dim: l.dim } });
      toast(`Mapa importado: ${data.walls.length} paredes/portas e ${data.lights.length} luz(es)`);
    } catch (err) {
      toast('Não consegui ler esse arquivo: ' + err.message, 'error');
    }
  };
  inp.click();
}

// menu da parede (botão direito sobre ela)
function wallMenu(w, e) {
  const map = ctx.session.map;
  const upd = (patch) => map.setWalls((ctx.session.state.table.walls || []).map((x) => (x.id === w.id ? Object.assign({}, x, patch) : x)));
  const items = [];
  if (w.t === 'door') {
    items.push([w.open ? 'door-closed' : 'door-open', w.open ? 'Fechar a porta' : 'Abrir a porta', () => emit('door:toggle', w.id)]);
    items.push([w.locked ? 'lock-open' : 'lock', w.locked ? 'Destrancar' : 'Trancar (só o Mestre abre)', () => upd({ locked: !w.locked })]);
  }
  if (w.t !== 'wall') items.push(['brick-wall', 'Virar parede', () => upd({ t: 'wall', open: undefined, locked: undefined })]);
  if (w.t !== 'door') items.push(['door-closed', 'Virar porta', () => upd({ t: 'door', open: false, one: undefined })]);
  if (w.t !== 'window') items.push(['app-window', 'Virar janela', () => upd({ t: 'window', open: undefined, locked: undefined })]);
  if (w.t === 'wall') {
    if (w.one) items.push(['arrow-left-right', 'Trocar o lado que bloqueia', () => upd({ one: -w.one })], ['brick-wall', 'Bloquear dos dois lados', () => upd({ one: undefined })]);
    else items.push(['spline', 'Bloquear só de um lado', () => upd({ one: 1 })]);
  }
  items.push(['trash-2', 'Apagar', () => map.setWalls((ctx.session.state.table.walls || []).filter((x) => x.id !== w.id))]);
  contextMenu(e.clientX, e.clientY, items);
}

// "Visível só para...": escolhe os personagens que enxergam este token
async function onlyForDialog(tok) {
  const chars = ctx.campaign ? await ctx.api.list('characters', ctx.campaign.id) : [];
  const v = await formDialog({
    title: `Quem vê "${tok.name || 'token'}"?`,
    fields: [{ key: 'ids', label: 'Só estes personagens veem o token (nenhum marcado = todos veem)', type: 'checks', wide: true, options: chars.map((c) => [c.id, c.name, [c.race, c.cls].filter(Boolean).join(' • ')]), empty: 'Nenhum personagem na campanha.' }],
    values: { ids: tok.onlyFor || [] },
    submitLabel: 'Salvar'
  });
  if (!v) return;
  emit('token:upsert', { id: tok.id, onlyFor: v.ids.length ? v.ids : null });
  toast(v.ids.length ? `Só ${v.ids.length} personagem(ns) veem este token` : 'Todos veem este token');
}

// blocos "Névoa" abertos no painel de apoio (quando há um, o painel flutuante sobre o mapa não aparece)
const fogBlocks = new Set();
export function fogBlock(body) {
  body.classList.add('rb-fog');
  const draw = () => {
    if (!body.isConnected) {
      fogBlocks.delete(draw);
      visBlocks.delete(draw);
      drawFogPanel();
      drawVisPanel();
      return;
    }
    if (!body.querySelector('.fog-inblock')) body.innerHTML = `<div class="fog-panel fog-inblock vis-panel"></div>`;
    renderVisionPanel(body.querySelector('.vis-panel'), visState, Object.assign(visHandlers(), { inBlock: true }));
  };
  fogBlocks.add(draw);
  visBlocks.add(draw);
  draw();
  drawVisPanel();
}
function drawFogPanel() {
  fogBlocks.forEach((fn) => fn());
  drawFogMenu();
}

// ---------- Camadas de mapa (andares), estilo camadas do Photoshop ----------
const mapsOf = (t) => (Array.isArray(t.maps) ? t.maps : t.mapUrl ? [{ id: 'm0', url: t.mapUrl, name: 'Mapa', visible: true }] : []);
const setMaps = (maps, extra = {}) => emit('table:set', Object.assign({ maps }, extra));
let layersOpen = true;
// "Mover entre camadas", dentro do próprio painel: de qual camada, para qual, e o que vai (null = tudo marcado)
let lpScroll = 0;
const lpMove = { open: false, from: null, to: null, off: new Set() };
const NO_LAYER = '__none';
function lpMoveItems(t, from) {
  const ids = new Set(mapsOf(t).map((m) => m.id));
  const inFrom = (ly) => (from === NO_LAYER ? !ly || !ids.has(ly) : ly === from);
  return [
    ...(t.tokens || []).filter((k) => inFrom(k.layer)).map((k) => ({ kind: 'token', id: k.id, name: k.name || 'Token', img: k.img || null, color: k.color || '#888' })),
    ...(t.pins || []).filter((p) => p.kind === 'sound' && inFrom(p.layer)).map((p) => ({ kind: 'pin', id: p.id, name: p.title || (p.sound && p.sound.name) || 'Som' }))
  ];
}
function lpMoveHTML(t, maps) {
  const rows = maps.slice().reverse();
  if (!lpMove.from || (lpMove.from !== NO_LAYER && !maps.some((m) => m.id === lpMove.from))) lpMove.from = t.activeLayer && maps.some((m) => m.id === t.activeLayer) ? t.activeLayer : rows[0].id;
  if (!lpMove.to || !maps.some((m) => m.id === lpMove.to) || lpMove.to === lpMove.from) lpMove.to = (rows.find((m) => m.id !== lpMove.from) || rows[0]).id;
  const items = lpMoveItems(t, lpMove.from);
  const on = items.filter((it) => !lpMove.off.has(it.kind + ':' + it.id));
  // nome numerado de cima para baixo e quanto há em cada camada (duas camadas podem ter o mesmo nome)
  const opt = (m, cur) => {
    const n = lpMoveItems(t, m.id).length;
    return `<option value="${esc(m.id)}" ${m.id === cur ? 'selected' : ''}>${rows.indexOf(m) + 1}. ${esc(m.name || 'Mapa')}${n ? ` (${n})` : ''}</option>`;
  };
  return `<div class="lp-move">
    <div class="lpm-sel"><label><span>De</span><select data-m="from">${rows.map((m) => opt(m, lpMove.from)).join('')}<option value="${NO_LAYER}" ${lpMove.from === NO_LAYER ? 'selected' : ''} title="Tokens e sons sem camada aparecem em todas">Sem camada${lpMoveItems(t, NO_LAYER).length ? ` (${lpMoveItems(t, NO_LAYER).length})` : ''}</option></select></label>
      ${icon('chevron-right', 'sm')}
      <label><span>Para</span><select data-m="to">${rows.filter((m) => m.id !== lpMove.from).map((m) => opt(m, lpMove.to)).join('')}</select></label></div>
    ${items.length ? `<div class="lpm-bar"><label class="lpm-all"><input type="checkbox" data-m="all" ${on.length === items.length ? 'checked' : ''}> Todos (${on.length}/${items.length})</label></div>
    <div class="lpm-list">${items.map((it) => `<label class="lpm-it"><input type="checkbox" data-it="${esc(it.kind + ':' + it.id)}" ${lpMove.off.has(it.kind + ':' + it.id) ? '' : 'checked'}>
      ${it.kind === 'pin' ? `<span class="lpm-ic snd">${icon('volume-2', 'sm')}</span>` : `<span class="lpm-ic" style="${it.img ? `background-image:url('${esc(it.img)}')` : `background:${esc(it.color)}`}"></span>`}
      <span class="lpm-n">${esc(it.name)}</span>${it.kind === 'pin' ? '<small>som</small>' : ''}</label>`).join('')}</div>` : '<p class="lp-tip">Nada nesta camada.</p>'}
    <button class="btn small primary lpm-go" data-m="go" ${on.length ? '' : 'disabled'}>${icon('layers', 'sm')} Mover ${on.length} para ${rows.findIndex((m) => m.id === lpMove.to) + 1}. "${esc((maps.find((m) => m.id === lpMove.to) || {}).name || 'Mapa')}"</button></div>`;
}
function bindLpMove(panel) {
  const box = panel.querySelector('.lp-move');
  if (!box) return;
  box.querySelector('[data-m=from]').onchange = (e) => {
    lpMove.from = e.target.value;
    lpMove.off.clear();
    drawLayers();
  };
  box.querySelector('[data-m=to]').onchange = (e) => {
    lpMove.to = e.target.value;
    drawLayers();
  };
  const t = ctx.session.state.table;
  const items = lpMoveItems(t, lpMove.from);
  const all = box.querySelector('[data-m=all]');
  if (all) all.onchange = () => {
    lpMove.off.clear();
    if (!all.checked) items.forEach((it) => lpMove.off.add(it.kind + ':' + it.id));
    drawLayers();
  };
  box.querySelectorAll('[data-it]').forEach((c) => (c.onchange = () => {
    if (c.checked) lpMove.off.delete(c.dataset.it);
    else lpMove.off.add(c.dataset.it);
    drawLayers();
  }));
  box.querySelector('[data-m=go]').onclick = () => {
    const on = items.filter((it) => !lpMove.off.has(it.kind + ':' + it.id));
    if (!on.length) return;
    emit('layer:move', { tokens: on.filter((x) => x.kind === 'token').map((x) => x.id), pins: on.filter((x) => x.kind === 'pin').map((x) => x.id), to: lpMove.to });
    const dest = mapsOf(t).find((m) => m.id === lpMove.to);
    toast(`${on.length} ${on.length > 1 ? 'itens movidos' : 'item movido'} para "${(dest && dest.name) || 'Mapa'}"`);
    lpMove.off.clear();
  };
}
function drawLayers() {
  const t = ctx.session && ctx.session.state.table;
  const host = $('#map');
  if (!t || !host) return;
  let panel = host.querySelector('.layers-panel');
  const maps = mapsOf(t);
  if (maps.length < 2) return panel && panel.remove();
  if (!panel) {
    panel = document.createElement('div');
    panel.className = 'layers-panel';
    host.appendChild(panel);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('dblclick', (e) => e.stopPropagation());
  }
  const rows = maps.slice().reverse(); // camada de cima primeiro, como no Photoshop
  panel.innerHTML = `<div class="lp-head"><span>${icon('layers', 'sm')} Camadas</span><span class="spacer"></span><button data-a="move" class="${lpMove.open ? 'on' : ''}" title="Mover tokens e sons do mapa de uma camada para outra">${icon('arrow-left-right', 'sm')}</button><button data-a="toggle" title="${layersOpen ? 'Recolher' : 'Expandir'}">${icon(layersOpen ? 'chevron-up' : 'chevron-down', 'sm')}</button></div>
    ${layersOpen ? `<div class="lp-list">${rows.map((m) => {
      const i = maps.indexOf(m);
      const count = t.tokens.filter((k) => k.layer === m.id).length;
      const sons = (t.pins || []).filter((p) => p.kind === 'sound' && p.layer === m.id).length;
      return `<div class="lp-row ${t.activeLayer === m.id ? 'active' : ''} ${m.visible === false ? 'off' : ''}" data-id="${esc(m.id)}">
        <button data-a="eye" title="${m.visible === false ? 'Mostrar camada' : 'Esconder camada (de todos)'}">${icon(m.visible === false ? 'eye-off' : 'eye', 'sm')}</button>
        <span class="lp-thumb" style="background-image:url('${esc(m.url)}')"></span>
        <span class="lp-name" title="Clique: camada ativa (tokens novos vão para ela). Duplo clique: renomear.">${lpMove.open ? `<i class="lp-num">${rows.indexOf(m) + 1}.</i> ` : ''}${esc(m.name || 'Mapa')}${count || sons ? ` <small>${[count ? `${count} token${count > 1 ? 's' : ''}` : '', sons ? `${sons} som${sons > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')}</small>` : ''}</span>
        <button data-a="solo" title="Ir para este andar: mostra só esta camada">${icon('focus', 'sm')}</button>
        <button data-a="up" title="Subir" ${i === maps.length - 1 ? 'disabled' : ''}>${icon('chevron-up', 'sm')}</button>
        <button data-a="down" title="Descer" ${i === 0 ? 'disabled' : ''}>${icon('chevron-down', 'sm')}</button>
        <button data-a="del" title="Remover camada">${icon('trash-2', 'sm')}</button></div>`;
    }).join('')}</div>${lpMove.open ? lpMoveHTML(t, maps) : `<p class="lp-tip">A camada ativa recebe os tokens e sons novos. Tokens e sons de um andar escondido somem da mesa (o Mestre os encontra no ⇄ Mover).</p>`}` : ''}`;
  const sc = lpScroll;
  if (sc && panel.querySelector('.lpm-list')) panel.querySelector('.lpm-list').scrollTop = sc;
  const lst = panel.querySelector('.lpm-list');
  if (lst) lst.onscroll = () => (lpScroll = lst.scrollTop);
  bindLpMove(panel);
  panel.querySelector('[data-a=move]').onclick = () => {
    lpMove.open = !lpMove.open;
    if (lpMove.open) layersOpen = true;
    lpMove.off.clear();
    drawLayers();
  };
  panel.querySelector('[data-a=toggle]').onclick = () => {
    layersOpen = !layersOpen;
    drawLayers();
  };
  panel.querySelectorAll('.lp-row').forEach((row) => {
    const id = row.dataset.id;
    const list = () => mapsOf(ctx.session.state.table).map((m) => Object.assign({}, m));
    row.querySelector('.lp-name').onclick = () => emit('table:set', { activeLayer: id });
    row.querySelector('.lp-name').ondblclick = async () => {
      const cur = list().find((m) => m.id === id);
      const v = await formDialog({ title: 'Renomear camada', fields: [{ key: 'name', label: 'Nome (ex.: Térreo, 1º andar, Porão)', wide: true }], values: { name: cur.name } });
      if (v && v.name) setMaps(list().map((m) => (m.id === id ? Object.assign(m, { name: v.name }) : m)));
    };
    row.querySelectorAll('button[data-a]').forEach((b) => (b.onclick = async () => {
      const l = list();
      const i = l.findIndex((m) => m.id === id);
      const a = b.dataset.a;
      if (a === 'eye') l[i].visible = l[i].visible === false;
      if (a === 'solo') {
        l.forEach((m) => (m.visible = m.id === id));
        return setMaps(l, { activeLayer: id });
      }
      if (a === 'up' && i < l.length - 1) [l[i], l[i + 1]] = [l[i + 1], l[i]];
      if (a === 'down' && i > 0) [l[i], l[i - 1]] = [l[i - 1], l[i]];
      if (a === 'del') {
        if (!(await confirmDialog(`Remover a camada "${l[i].name || 'Mapa'}"? Os tokens dela continuam na mesa; as paredes dela são apagadas.`))) return;
        l.splice(i, 1);
      }
      setMaps(l);
    }));
  });
}
const emit = (ev, data) => ctx.session.socket.emit(ev, data);
const COLORS = [['#e06c75', 'Vermelho'], ['#61afef', 'Azul'], ['#98c379', 'Verde'], ['#c678dd', 'Roxo'], ['#e5c07b', 'Amarelo'], ['#56b6c2', 'Ciano'], ['#ff9f68', 'Laranja'], ['#8b2b1f', 'Vinho (inimigo)'], ['#d0d0d0', 'Branco'], ['#555555', 'Cinza']];

function readFile(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

async function editToken(tok) {
  const v = await formDialog({
    title: tok.id ? 'Editar token' : 'Novo token',
    fields: [
      { key: 'name', label: 'Nome', wide: true },
      { key: 'color', label: 'Cor', type: 'color', options: COLORS, default: '#8b2b1f' },
      { key: 'size', label: 'Tamanho', type: 'select', options: [['0.5', '½ (Miúdo)'], ['1', '1 (Médio/Pequeno)'], ['2', '2 (Grande)'], ['3', '3 (Enorme)'], ['4', '4 (Imenso)'], ...(tok.size && ![0.5, 1, 2, 3, 4].includes(Number(tok.size)) ? [[String(tok.size), `${tok.size} (personalizado)`]] : [])], default: '1' },
      { key: 'hidden', label: 'Oculto dos jogadores', type: 'checkbox' },
      { key: 'imgFile', label: 'Imagem ou vídeo curto em loop (opcional; GIF, WEBM e MP4 ficam animados)', type: 'file' },
      { key: 'clearBg', label: 'Fundo transparente (só a imagem, sem círculo; ideal para PNG recortado)', type: 'checkbox' }
    ],
    values: Object.assign({}, tok, { size: String(tok.size || 1) }),
    extraButtons: tok.id ? [{ label: 'Excluir', cls: 'danger', action: 'delete' }] : []
  });
  if (!v) return;
  if (v.__action === 'delete') return emit('token:delete', tok.id);
  const out = { id: tok.id || uid(), name: v.name || 'Token', color: v.color, size: Number(v.size) || 1, hidden: !!v.hidden, clearBg: !!v.clearBg, x: tok.x ?? 1, y: tok.y ?? 1 };
  if (v.imgFile) {
    try {
      out.img = (await ctx.api.upload(await readFile(v.imgFile))).url;
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  emit('token:upsert', out);
}

// copia o token (nome numerado: "Goblin" -> "Goblin 2"), um pouco ao lado
function duplicateToken(tok) {
  const toks = ctx.session.state.table.tokens;
  const base = String(tok.name || 'Token').replace(/\s+\d+$/, '');
  let n = 2;
  while (toks.some((x) => x.name === `${base} ${n}`)) n++;
  const copy = JSON.parse(JSON.stringify(tok));
  delete copy.owner;
  delete copy.characterId;
  delete copy.locked;
  Object.assign(copy, { id: uid(), name: `${base} ${n}`, x: tok.x + (tok.size || 1) * 0.6, y: tok.y + 0.2 });
  emit('token:upsert', copy);
}

// ---------- copiar, colar e duplicar (Ctrl+C / Ctrl+V / Ctrl+D) ----------
// A cópia leva tudo (imagem, vida, condições, visibilidade, aura, luz); vira um token avulso (sem dono nem ficha).
// Fica guardada neste computador: dá para colar em outra cena.
const CLIP_KEY = 'mdm.tokenClip';
let clip = null;
function readClip() {
  if (clip) return clip;
  try {
    clip = JSON.parse(localStorage.getItem(CLIP_KEY)) || null;
  } catch {}
  return clip;
}
function copyTokens(toks) {
  if (!toks.length) return;
  clip = JSON.parse(JSON.stringify(toks));
  try {
    localStorage.setItem(CLIP_KEY, JSON.stringify(clip));
  } catch {}
  toast(toks.length > 1 ? `${toks.length} tokens copiados (Ctrl+V cola onde está o mouse)` : `"${toks[0].name || 'Token'}" copiado (Ctrl+V cola onde está o mouse)`);
}
// cria as cópias com o centro do grupo em (cx, cy) quadrados; tokens presos entre si continuam presos
function placeCopies(list, cx, cy) {
  const t = ctx.session.state.table;
  const names = new Set((t.tokens || []).map((x) => x.name));
  const ids = new Map(list.map((x) => [x.id, uid()]));
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const k of list) {
    x0 = Math.min(x0, k.x);
    y0 = Math.min(y0, k.y);
    x1 = Math.max(x1, k.x + (k.size || 1));
    y1 = Math.max(y1, k.y + (k.size || 1));
  }
  const dx = cx - (x0 + x1) / 2;
  const dy = cy - (y0 + y1) / 2;
  const out = list.map((k) => {
    const base = String(k.name || 'Token').replace(/\s+\d+$/, '');
    let n = 2;
    while (names.has(`${base} ${n}`)) n++;
    names.add(`${base} ${n}`);
    const c = JSON.parse(JSON.stringify(k));
    for (const f of ['owner', 'characterId', 'locked', 'portraitOf', 'onlyFor']) delete c[f];
    let x = Math.round((k.x + dx) * 100) / 100;
    let y = Math.round((k.y + dy) * 100) / 100;
    if (t.snap) ({ x, y } = snapTokenPos(x, y, k.size || 1, t.gridOff));
    Object.assign(c, { id: ids.get(k.id), name: `${base} ${n}`, x, y, attachTo: k.attachTo && ids.has(k.attachTo) ? ids.get(k.attachTo) : null });
    if (t.maps && t.maps.length > 1) c.layer = t.activeLayer || c.layer;
    return c;
  });
  // pais antes dos filhos (o servidor confere se o pai existe)
  out.sort((a, b) => (a.attachTo ? 1 : 0) - (b.attachTo ? 1 : 0));
  out.forEach((c) => emit('token:upsert', c));
  const m = map();
  if (m) m.select(out.map((c) => c.id));
  return out;
}
function pasteTokens() {
  const list = readClip();
  const m = map();
  if (!list || !list.length || !m) return toast('Nada copiado: selecione tokens e use Ctrl+C');
  const gs = ctx.session.state.table.gridSize || 70;
  const at = m.lastMouse || null;
  const c = at ? { x: at.x / gs, y: at.y / gs } : m.viewCenter();
  const out = placeCopies(list, c.x, c.y);
  toast(out.length > 1 ? `${out.length} tokens colados` : `"${out[0].name}" colado`);
}
function duplicateTokens(toks) {
  if (!toks.length) return;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const k of toks) {
    x0 = Math.min(x0, k.x);
    x1 = Math.max(x1, k.x + (k.size || 1));
    y0 = Math.min(y0, k.y);
    y1 = Math.max(y1, k.y + (k.size || 1));
  }
  // um quadrado ao lado (com o ímã ligado, continua alinhado à grade)
  placeCopies(toks, (x0 + x1) / 2 + 1, (y0 + y1) / 2);
}
// atalhos de copiar/colar/duplicar: só com a mesa na tela e fora de campos de texto
function bindClipboardKeys() {
  if (window.__tokClip) return;
  window.__tokClip = true;
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const k = e.key.toLowerCase();
    if (!['c', 'v', 'd'].includes(k)) return;
    const a = document.activeElement;
    if (a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    const m = map();
    if (!m || !m.el.isConnected || !m.el.offsetParent || m.wallTool || m.fogTool) return;
    if (k === 'c' && window.getSelection && String(window.getSelection())) return; // texto selecionado: copia o texto
    const sel = m.selectedTokens();
    if (k === 'c') {
      if (!sel.length) return;
      e.preventDefault();
      copyTokens(sel);
    } else if (k === 'v') {
      e.preventDefault();
      pasteTokens();
    } else {
      if (!sel.length) return;
      e.preventDefault();
      duplicateTokens(sel);
    }
  });
}

// ---------- prender um token a outro (montaria, marcador): o preso anda junto ----------
function nearTokens(tok, max = 8) {
  const t = ctx.session.state.table;
  const c = (k) => ({ x: k.x + (k.size || 1) / 2, y: k.y + (k.size || 1) / 2 });
  const a = c(tok);
  return (t.tokens || [])
    .filter((k) => k.id !== tok.id && k.attachTo !== tok.id)
    .map((k) => ({ k, d: Math.hypot(c(k).x - a.x, c(k).y - a.y) }))
    .filter((o) => o.d <= 6 + (o.k.size || 1))
    .sort((p, q) => p.d - q.d)
    .slice(0, max)
    .map((o) => o.k);
}
const tokName = (id) => {
  const k = (ctx.session.state.table.tokens || []).find((x) => x.id === id);
  return k ? k.name || 'token' : 'token';
};
function attachItems(tok) {
  if (tok.attachTo) return [['unlink', `Soltar de "${tokName(tok.attachTo)}"`, () => emit('token:upsert', { id: tok.id, attachTo: null })]];
  const near = nearTokens(tok);
  if (!near.length) return [];
  return [['link', 'Prender a outro token', near.map((k) => ['link', k.name || 'Token', () => {
    emit('token:upsert', { id: tok.id, attachTo: k.id });
    toast(`"${tok.name}" preso a "${k.name}": anda junto com ele`);
  }])]];
}

// fichas dos personagens (para PV/CA dos tokens fora do combate), recarregadas de tempos em tempos
let charCache = null;
let charAt = 0;
function charOf(id) {
  if (Date.now() - charAt > 15000 && ctx.campaign) {
    charAt = Date.now();
    ctx.api.list('characters', ctx.campaign.id).then((l) => {
      charCache = l;
      if (ctx.session && ctx.session.map) ctx.session.map.dirty = true;
    }).catch(() => {});
  }
  return charCache ? charCache.find((c) => c.id === id) : null;
}

// PV e CA de um token para o mini painel: combate > ficha do PJ > valores do token > bestiário
function tokenStats(t) {
  const cb = combatantOfToken(t.id);
  if (cb && (cb.maxHp || cb.ac != null)) return { hp: cb.hp ?? cb.maxHp, maxHp: cb.maxHp, ac: cb.ac, editable: true };
  if (t.characterId) {
    const ch = charOf(t.characterId);
    if (ch) return { hp: ch.hp ?? ch.maxHp, maxHp: ch.maxHp, ac: ch.ac, editable: true };
  }
  const mon = t.monsterId ? allMonsters().find((m) => m.id === t.monsterId) : null;
  const maxHp = t.maxHp || (mon && mon.hp) || null;
  const ac = t.ac ?? (mon ? mon.ac : null);
  if (!maxHp && ac == null) return null;
  return { hp: t.hp ?? maxHp, maxHp, ac, editable: true };
}
export async function tokenHpChange(t, delta) {
  if (tokenHpDelta(t.id, delta)) return;
  // ficha na hora: a vida guardada aqui pode estar velha (o jogador mexe nela pela ficha)
  if (t.characterId && ctx.campaign) {
    charCache = await ctx.api.list('characters', ctx.campaign.id).catch(() => charCache);
    charAt = Date.now();
  }
  const st = tokenStats(t);
  if (!st || !st.maxHp) return false;
  const hp = Math.max(0, Math.min(st.maxHp, (st.hp || 0) + delta));
  if (t.characterId && charOf(t.characterId)) {
    const ch = charOf(t.characterId);
    ch.hp = hp;
    await ctx.api.save('characters', { id: ch.id, hp });
    ctx.session.map.dirty = true;
    return;
  }
  emit('token:upsert', { id: t.id, hp, maxHp: st.maxHp });
}

// menu do botão direito com vários tokens selecionados
function groupMenu(toks, e) {
  const n = toks.length;
  const anyHidden = toks.some((t) => !t.hidden);
  const anyUnlocked = toks.some((t) => !t.locked);
  const maps = mapsOf(ctx.session.state.table);
  contextMenu(e.clientX, e.clientY, [
    [anyHidden ? 'eye-off' : 'eye', `${anyHidden ? 'Ocultar' : 'Revelar'} ${n} tokens`, () => toks.forEach((t) => emit('token:upsert', { id: t.id, hidden: anyHidden }))],
    ['layers', 'Organizar', [
      [anyUnlocked ? 'lock' : 'lock-open', `${anyUnlocked ? 'Travar' : 'Destravar'} ${n} tokens`, () => toks.forEach((t) => emit('token:upsert', { id: t.id, locked: anyUnlocked }))],
      ['copy', `Duplicar ${n} tokens (Ctrl+D)`, () => duplicateTokens(toks)],
      ['clipboard-paste', `Copiar ${n} tokens (Ctrl+C)`, () => copyTokens(toks)],
      ['link', 'Prender todos a...', toks.map((p) => ['link', p.name || 'Token', () => {
        toks.filter((t) => t.id !== p.id).forEach((t) => emit('token:upsert', { id: t.id, attachTo: p.id }));
        toast(`Os outros tokens agora andam junto com "${p.name}"`);
      }])],
      ...(toks.some((t) => t.attachTo) ? [['unlink', 'Soltar os presos', () => toks.forEach((t) => t.attachTo && emit('token:upsert', { id: t.id, attachTo: null }))]] : []),
      ...(maps.length > 1 ? ['-', ...maps.map((m) => ['layers', `Camada "${m.name || 'Mapa'}"`, () => toks.forEach((t) => emit('token:upsert', { id: t.id, layer: m.id }))])] : [])
    ]],
    '-',
    ['swords', `Adicionar ${n} ao combate`, () => {
      addToCombat(toks.map((t) => ({ name: t.name, init: null, initMod: 0, tokenId: t.id, color: t.color, isPlayer: !!t.owner, hidden: t.hidden, conditions: (t.conditions || []).slice() })));
      toast(`${n} tokens no combate`);
    }],
    '-',
    ['trash-2', `Excluir ${n} tokens`, () => deleteMany(toks)]
  ]);
}
async function deleteMany(toks) {
  if (!toks.length) return;
  if (!(await confirmDialog(toks.length === 1 ? `Excluir o token "${toks[0].name}"?` : `Excluir ${toks.length} tokens (${toks.map((t) => t.name).join(', ')})?`))) return;
  toks.forEach((t) => emit('token:delete', t.id));
  ctx.session.map.select([]);
}

// ---------- menus flutuantes da barra ----------
function popover(anchor, html, cls = '') {
  document.querySelectorAll('.tt-pop').forEach((m) => m.remove());
  const pop = document.createElement('div');
  pop.className = 'tt-pop ' + cls;
  pop.innerHTML = html;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  if (anchor.closest && anchor.closest('.table-rail')) {
    pop.style.left = Math.min(r.right + 8, window.innerWidth - pop.offsetWidth - 6) + 'px';
    pop.style.top = Math.max(6, Math.min(r.top, window.innerHeight - pop.offsetHeight - 6)) + 'px';
  } else {
    pop.style.left = Math.max(6, Math.min(r.left, window.innerWidth - pop.offsetWidth - 6)) + 'px';
    pop.style.top = Math.min(r.bottom + 6, window.innerHeight - pop.offsetHeight - 6) + 'px';
  }
  const off = (e) => {
    if (!pop.contains(e.target) && !anchor.contains(e.target)) close();
  };
  const close = () => {
    pop.remove();
    document.removeEventListener('pointerdown', off, true);
  };
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  pop.close = close;
  return pop;
}
const map = () => ctx.session && ctx.session.map;

// Arrastar imagens do computador direto para a mesa: cada uma vira token onde foi solta, ou mapa (camada nova)
function bindMapDrop() {
  const el = $('#map');
  if (!el || el.__drop) return;
  el.__drop = true;
  const isFiles = (e) => [...(e.dataTransfer && e.dataTransfer.types ? e.dataTransfer.types : [])].includes('Files');
  let hint = null;
  const showHint = (on) => {
    if (on && !hint) {
      hint = document.createElement('div');
      hint.className = 'drop-hint';
      hint.innerHTML = `${icon('image-up', 'lg')}<b>Solte a imagem na mesa</b><small>vira um token onde você soltar, ou um mapa</small>`;
      el.appendChild(hint);
    } else if (!on && hint) {
      hint.remove();
      hint = null;
    }
  };
  el.addEventListener('dragover', (e) => {
    if (!isFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    showHint(true);
  });
  el.addEventListener('dragleave', (e) => {
    if (!el.contains(e.relatedTarget)) showHint(false);
  });
  el.addEventListener('drop', async (e) => {
    if (!isFiles(e)) return;
    e.preventDefault();
    showHint(false);
    const files = [...e.dataTransfer.files].filter((f) => /^(image\/(png|jpe?g|webp|gif)|video\/(webm|mp4))$/.test(f.type));
    if (!files.length) return toast('Solte uma imagem (PNG, JPG, WEBP ou GIF) ou um vídeo curto (WEBM/MP4)', 'error');
    const m = map();
    if (!m) return;
    const gs = ctx.session.state.table.gridSize || 70;
    const w = m.toWorld(e);
    const at = { x: Math.round((w.x / gs - 0.5) * 100) / 100, y: Math.round((w.y / gs - 0.5) * 100) / 100 };
    // pergunta rápida no ponto solto
    const anchor = document.createElement('span');
    Object.assign(anchor.style, { position: 'fixed', left: e.clientX + 'px', top: e.clientY + 'px', width: '1px', height: '1px' });
    document.body.appendChild(anchor);
    const n = files.length;
    const pop = popover(anchor, `<div class="tt-pop-head"><b>${n > 1 ? `${n} imagens` : esc(files[0].name.slice(0, 40))}</b></div>
      <button data-k="tok">${icon('user', 'sm')}<span><b>${n > 1 ? 'Criar tokens aqui' : 'Criar token aqui'}</b><small>oculto dos jogadores até você revelar</small></span></button>
      <button data-k="tokv">${icon('eye', 'sm')}<span><b>${n > 1 ? 'Tokens visíveis' : 'Token visível'}</b><small>os jogadores já veem</small></span></button>
      <button data-k="map">${icon('map', 'sm')}<span><b>${n > 1 ? 'Usar como mapas' : 'Usar como mapa'}</b><small>vira uma camada nova da mesa</small></span></button>`, 'tt-menu');
    setTimeout(() => anchor.remove(), 0);
    const run = async (kind) => {
      pop.close();
      try {
        const urls = [];
        if (kind !== 'map' && n === 1 && /^image\//.test(files[0].type) && !/gif/.test(files[0].type)) {
          // um token só: o Mestre escolhe a parte da imagem que vai no círculo
          const data = await cropImage(files[0], { size: 400 });
          if (!data) return;
          toast('Enviando imagem…');
          urls.push((await ctx.api.upload(data)).url);
        } else {
          toast(n > 1 ? `Enviando ${n} imagens…` : 'Enviando imagem…');
          for (const f of files) urls.push((await ctx.api.upload(await readFile(f))).url);
        }
        if (kind === 'map') {
          const maps = mapsOf(ctx.session.state.table).map((x) => Object.assign({}, x));
          let id = null;
          urls.forEach((url, i) => {
            id = lid();
            maps.push({ id, url, name: files[i].name.replace(/\.[^.]+$/, '').slice(0, 40) || `Camada ${maps.length + 1}`, visible: true });
          });
          setMaps(maps, { activeLayer: id });
          toast(n > 1 ? `${n} mapas adicionados como camadas` : 'Mapa adicionado');
        } else {
          urls.forEach((url, i) => {
            const p = spread(at.x, at.y, i, 1);
            emit('token:upsert', { id: uid(), name: files[i].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 40) || 'Token', color: '#888888', size: 1, x: p.x, y: p.y, img: url, hidden: kind === 'tok' });
          });
          toast(kind === 'tok' ? `${n > 1 ? 'Tokens criados' : 'Token criado'} (oculto: clique direito › Revelar)` : n > 1 ? 'Tokens criados' : 'Token criado');
        }
      } catch (err) {
        toast(err.message || 'Falha ao enviar', 'error');
      }
    };
    pop.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => run(b.dataset.k)));
  });
}
// posições lado a lado a partir do ponto clicado
const spread = (x, y, i, size) => ({ x: Math.round((x + (i % 6) * size * 1.1) * 100) / 100, y: Math.round((y + Math.floor(i / 6) * size * 1.1) * 100) / 100 });

// Botão "Token": em branco, monstro do bestiário ou NPC da campanha
function tokenMenu(anchor) {
  const pop = popover(anchor, `<button data-k="blank">${icon('plus', 'sm')}<span><b>Token em branco</b><small>nome, cor e imagem à sua escolha</small></span></button>
    <button data-k="mon">${icon('skull', 'sm')}<span><b>Monstro do bestiário</b><small>com imagem, PV e CA da ficha</small></span></button>
    <button data-k="npc">${icon('drama', 'sm')}<span><b>NPC da campanha</b><small>com a imagem e a cor do NPC</small></span></button>`, 'tt-menu');
  pop.querySelector('[data-k=blank]').onclick = () => {
    pop.close();
    map().startPlacement({ label: 'o token vai aparecer' }, (x, y) => editToken({ x, y, color: '#8b2b1f', size: 1 }));
  };
  pop.querySelector('[data-k=mon]').onclick = async () => {
    pop.close();
    const r = await pickMonster({ forTokens: true });
    if (!r) return;
    const m = r.monster;
    const size = monsterSize(m);
    const list = monsterCombatants(m, r.count, { hpMode: r.hpMode, hidden: r.hidden });
    map().startPlacement({ label: r.count > 1 ? `os ${r.count} tokens de ${m.name} vão aparecer` : `o token de ${m.name} vai aparecer`, size, count: r.count }, (x, y) => {
      const art = monsterArt(m);
      list.forEach((cb, i) => {
        const p = spread(x, y, i, size);
        cb.tokenId = uid();
        emit('token:upsert', { id: cb.tokenId, name: cb.name, color: '#8b2b1f', size, x: p.x, y: p.y, monsterId: m.id, hidden: !!r.hidden, hp: cb.hp, maxHp: cb.maxHp, ac: cb.ac, ...(art.url ? { img: art.url, clearBg: art.clearBg } : {}) });
      });
      if (r.place) addToCombat(list.map((cb) => Object.assign({}, cb)), { placeTokens: false });
      toast(`${list.length} token(s) de ${m.name} na mesa${r.place ? ' e no combate' : ''}`);
    });
  };
  pop.querySelector('[data-k=npc]').onclick = async () => {
    const npcs = ctx.campaign ? await ctx.api.list('npcs', ctx.campaign.id) : [];
    pop.close();
    if (!npcs.length) return toast('Nenhum NPC cadastrado nesta campanha', 'error');
    const p2 = popover(anchor, `<div class="tt-pop-head"><b>Escolha o NPC</b><input type="search" placeholder="Buscar..."></div><div class="tt-list">${npcs.sort((a, b) => (a.name || '').localeCompare(b.name || '')).map((n) => {
      const img = (n.images || [])[0];
      return `<button data-id="${esc(n.id)}"><span class="tt-av" style="background:${esc(n.tokenColor || '#c678dd')}${img ? `;background-image:url('${esc(img.url)}')` : ''}">${img ? '' : esc((n.name || '?')[0])}</span><span><b>${esc(n.name || 'NPC')}</b><small>${esc(n.role || '')}</small></span></button>`;
    }).join('')}</div>`, 'tt-menu tt-pick');
    const q = p2.querySelector('input');
    q.focus();
    q.oninput = () => p2.querySelectorAll('[data-id]').forEach((b) => (b.hidden = !b.textContent.toLowerCase().includes(q.value.toLowerCase())));
    p2.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => {
      const n = npcs.find((x) => x.id === b.dataset.id);
      p2.close();
      map().startPlacement({ label: `o token de ${n.name} vai aparecer` }, (x, y) => {
        const img = (n.images || [])[0];
        emit('token:upsert', { id: uid(), name: n.name || 'NPC', color: n.tokenColor || '#c678dd', size: 1, x, y, npcId: n.id, hidden: !!n.hidden, clearBg: !!n.tokenClearBg, ...(img ? { img: img.token || img.url } : {}) });
        toast(`${n.name} na mesa`);
      });
    }));
  };
}

// Botão "Tokens do grupo": escolher personagens e depois o lugar
async function partyMenu(anchor) {
  if (!ctx.campaign) return toast('Escolha uma campanha primeiro', 'error');
  const chars = (await ctx.api.list('characters', ctx.campaign.id)).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  if (!chars.length) return toast('Nenhum personagem cadastrado nesta campanha', 'error');
  const toks = ctx.session.state.table.tokens;
  const onTable = (ch) => toks.some((t) => t.characterId === ch.id);
  const pop = popover(anchor, `<div class="tt-pop-head"><b>Personagens da campanha</b><button class="linkish" data-a="all">Marcar todos</button></div>
    <div class="tt-list">${chars.map((ch) => `<label class="tt-row"><input type="checkbox" value="${esc(ch.id)}" ${onTable(ch) ? '' : 'checked'}><span class="tt-av" style="background:${esc(ch.color || '#61afef')}${ch.portrait ? `;background-image:url('${esc(ch.portrait)}')` : ''}">${ch.portrait ? '' : esc((ch.name || '?')[0])}</span><span><b>${esc(ch.name || 'Sem nome')}</b><small>${esc([ch.cls, ch.player].filter(Boolean).join(' • '))}${onTable(ch) ? ' • já na mesa (vai ser movido)' : ''}</small></span></label>`).join('')}</div>
    <div class="tt-pop-foot"><button class="btn small primary" data-a="go">${icon('map-pin', 'sm')} Escolher onde colocar</button></div>`, 'tt-menu tt-pick');
  pop.querySelector('[data-a=all]').onclick = () => pop.querySelectorAll('input[type=checkbox]').forEach((c) => (c.checked = true));
  pop.querySelector('[data-a=go]').onclick = () => {
    const ids = [...pop.querySelectorAll('input:checked')].map((c) => c.value);
    pop.close();
    if (!ids.length) return toast('Marque pelo menos um personagem');
    const sel = chars.filter((c) => ids.includes(c.id));
    map().startPlacement({ label: sel.length > 1 ? `os ${sel.length} personagens vão aparecer` : `${sel[0].name} vai aparecer`, count: sel.length }, (x, y) => {
      sel.forEach((ch, i) => {
        const p = spread(x, y, i, 1);
        const ex = ctx.session.state.table.tokens.find((t) => t.characterId === ch.id);
        if (ex) emit('token:upsert', { id: ex.id, x: p.x, y: p.y });
        else emit('token:upsert', { id: uid(), name: ch.name, color: ch.color || '#61afef', size: 1, x: p.x, y: p.y, characterId: ch.id, clearBg: !!ch.tokenClearBg, ...(ch.portrait ? { img: ch.portrait, portraitOf: ch.portrait } : {}) });
      });
      toast(`${sel.length} personagem(ns) na mesa`);
    });
  };
}

// "Trazer o grupo para cá": os tokens dos jogadores ocupam as casas em volta do ponto clicado
function bringParty(toks, cx, cy) {
  const spots = [];
  for (let r = 0; spots.length < toks.length && r < 12; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) spots.push([cx + dx, cy + dy]);
  toks.forEach((t, i) => emit('token:upsert', { id: t.id, x: spots[i][0], y: spots[i][1] }));
  toast(`${toks.length} token(s) do grupo trazidos`);
}

// itens: [ícone, texto, função] • [ícone, texto, [subitens]] abre um submenu ao lado • '-' é um separador
function contextMenu(x, y, items) {
  document.querySelectorAll('.ctx-menu').forEach((m) => m.remove());
  const menu = document.createElement('div');
  menu.className = 'ctx-menu';
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  const fill = (box, list, level) => {
    list.filter(Boolean).forEach((it) => {
      if (it === '-') {
        if (box.lastElementChild && box.lastElementChild.tagName !== 'HR') box.appendChild(document.createElement('hr'));
        return;
      }
      const [ic, label, fn] = it;
      const b = document.createElement('button');
      b.type = 'button';
      if (Array.isArray(fn)) {
        // submenu: abre ao lado ao passar o mouse (ou ao tocar, no celular)
        b.className = 'ctx-parent';
        b.innerHTML = icon(ic) + `<span>${esc(label)}</span>` + icon('chevron-right', 'ctx-arrow');
        const open = () => {
          clearTimeout(box.__subT);
          box.querySelectorAll(':scope > .ctx-sub').forEach((s) => s.remove());
          box.querySelectorAll(':scope > .ctx-parent').forEach((p) => p.classList.toggle('on', p === b));
          const sub = document.createElement('div');
          sub.className = 'ctx-menu ctx-sub';
          fill(sub, fn, level + 1);
          sub.onpointerenter = () => clearTimeout(box.__subT);
          box.appendChild(sub);
          const r = b.getBoundingClientRect();
          const right = r.right + 2 + sub.offsetWidth <= window.innerWidth - 4;
          sub.style.left = (right ? r.right + 2 : Math.max(4, r.left - sub.offsetWidth - 2)) + 'px';
          sub.style.top = Math.max(4, Math.min(r.top - 4, window.innerHeight - sub.offsetHeight - 4)) + 'px';
        };
        b.onpointerenter = open;
        b.onclick = open;
      } else {
        b.innerHTML = icon(ic) + `<span>${esc(label)}</span>`;
        // fecha o submenu aberto só depois de um instante: dá tempo de levar o mouse na diagonal até ele
        b.onpointerenter = () => {
          clearTimeout(box.__subT);
          box.__subT = setTimeout(() => {
            box.querySelectorAll(':scope > .ctx-sub').forEach((s) => s.remove());
            box.querySelectorAll(':scope > .ctx-parent').forEach((p) => p.classList.remove('on'));
          }, 250);
        };
        b.onclick = () => {
          menu.remove();
          fn();
        };
      }
      box.appendChild(b);
    });
    if (box.lastElementChild && box.lastElementChild.tagName === 'HR') box.lastElementChild.remove();
  };
  fill(menu, items, 0);
  document.body.appendChild(menu);
  // não deixa o menu sair da tela
  menu.style.left = Math.max(4, Math.min(x, window.innerWidth - menu.offsetWidth - 4)) + 'px';
  menu.style.top = Math.max(4, Math.min(y, window.innerHeight - menu.offsetHeight - 4)) + 'px';
  // fecha ao clicar fora (na fase de captura: a faixa de cenas e o mapa param a propagação do clique) ou com Esc
  const close = () => {
    menu.remove();
    document.removeEventListener('pointerdown', off, true);
    document.removeEventListener('keydown', onKey, true);
  };
  const off = (e) => !menu.contains(e.target) && close();
  const onKey = (e) => e.key === 'Escape' && close();
  setTimeout(() => {
    document.addEventListener('pointerdown', off, true);
    document.addEventListener('keydown', onKey, true);
  }, 0);
}

export const initTableTools = {
  seatContext: (index, occ, e) =>
    contextMenu(e.clientX, e.clientY, [['user-x', `Liberar cadeira de ${occ.name}`, () => emit('seat:clear', index)]]),
  mapOpts: {
    boxSelect: true,
    tokenStats,
    // barra flutuante sobre a seleção: as ações mais usadas (o resto continua no botão direito)
    selectionActions: (toks) => {
      const one = toks.length === 1 ? toks[0] : null;
      const hid = toks.every((t) => t.hidden);
      const lck = toks.every((t) => t.locked);
      const inCb = toks.every((t) => combatantOfToken(t.id));
      const at = (b) => {
        const r = b.getBoundingClientRect();
        return { x: r.left, y: r.bottom + 8 };
      };
      const panel = (b, only) => {
        const p = at(b);
        openTokenPanel({ tok: one, x: p.x, y: p.y, full: true, only, colors: COLORS, send: (patch) => emit('token:upsert', Object.assign({ id: one.id }, patch)) });
      };
      return [
        { icon: hid ? 'eye-off' : 'eye', label: hid ? 'Oculto dos jogadores: clique para revelar' : 'Ocultar dos jogadores', on: hid, fn: () => toks.forEach((t) => emit('token:upsert', { id: t.id, hidden: !hid })) },
        ...(one ? [
          { icon: 'heart-pulse', label: 'Condições', fn: (e, b) => panel(b, 'conds') },
          { icon: 'palette', label: 'Aparência, aura, visão e luz', fn: (e, b) => panel(b, 'look') }
        ] : []),
        { icon: lck ? 'lock' : 'lock-open', label: lck ? 'Travado: clique para destravar' : 'Travar no lugar', on: lck, fn: () => toks.forEach((t) => emit('token:upsert', { id: t.id, locked: !lck })) },
        { icon: 'copy', label: 'Duplicar (Ctrl+D)', fn: () => duplicateTokens(toks) },
        { icon: 'bring-to-front', label: 'Trazer para frente', fn: () => toks.forEach((t) => emit('token:order', { id: t.id, dir: 'front' })) },
        { icon: 'swords', label: inCb ? 'No combate: clique para tirar' : 'Adicionar ao combate', on: inCb, fn: () => {
          if (inCb) {
            toks.forEach((t) => removeTokenFromCombat(t.id));
            toast(toks.length > 1 ? `${toks.length} tokens saíram do combate` : `${toks[0].name} saiu do combate`);
          } else {
            addToCombat(toks.filter((t) => !combatantOfToken(t.id)).map((t) => ({ name: t.name, init: null, initMod: 0, tokenId: t.id, color: t.color, isPlayer: !!(t.owner || t.characterId), characterId: t.characterId || undefined, hidden: t.hidden, conditions: (t.conditions || []).slice() })));
            toast(toks.length > 1 ? `${toks.length} tokens no combate` : `${toks[0].name} no combate`);
          }
        } },
        '-',
        { icon: 'ellipsis', label: 'Mais opções (botão direito)', fn: (e, b) => {
          const p = at(b);
          const ev = { clientX: p.x, clientY: p.y };
          if (one) initTableTools.mapOpts.onTokenContext(one, ev);
          else groupMenu(toks, ev);
        } },
        { icon: 'trash-2', label: 'Excluir (Delete)', danger: true, fn: () => deleteMany(toks) }
      ];
    },
    onRulerTool: (on) => $('#railRuler') && $('#railRuler').classList.toggle('on', on),
    onHpChange: tokenHpChange,
    onGroupContext: groupMenu,
    onDeleteSelected: deleteMany,
    onWallContext: wallMenu,
    // esferas do token selecionado: girar e mudar o tamanho direto no mapa
    onTokenEdit: (id, patch) => emit('token:upsert', Object.assign({ id }, patch)),
    onTokenContext: (tok, e) => {
      const panel = (only = null) => openTokenPanel({ tok, x: e.clientX, y: e.clientY, full: true, only, colors: COLORS, send: (patch) => emit('token:upsert', Object.assign({ id: tok.id }, patch)) });
      const maps = mapsOf(ctx.session.state.table);
      return contextMenu(e.clientX, e.clientY, [
        ['palette', 'Personalizar (condições, aura, tamanho...)', () => panel()],
        ['pencil', 'Editar nome e imagem', () => editToken(tok)],
        [tok.hidden ? 'eye' : 'eye-off', tok.hidden ? 'Revelar aos jogadores' : 'Ocultar dos jogadores', () => emit('token:upsert', { id: tok.id, hidden: !tok.hidden })],
        '-',
        ['eye', 'Visibilidade', [
          ['glasses', 'Visão e luz', () => panel('vision')],
          ['venetian-mask', tok.onlyFor && tok.onlyFor.length ? `Visível só para ${tok.onlyFor.length} personagem(ns)...` : 'Visível só para...', () => onlyForDialog(tok)]
        ]],
        ['layers', 'Organizar', [
          ['copy', 'Duplicar (Ctrl+D)', () => duplicateTokens([tok])],
          ['clipboard-paste', 'Copiar (Ctrl+C)', () => copyTokens([tok])],
          ...attachItems(tok),
          [tok.locked ? 'lock-open' : 'lock', tok.locked ? 'Destravar' : 'Travar no lugar', () => emit('token:upsert', { id: tok.id, locked: !tok.locked })],
          ['bring-to-front', 'Trazer para frente', () => emit('token:order', { id: tok.id, dir: 'front' })],
          ['send-to-back', 'Enviar para trás', () => emit('token:order', { id: tok.id, dir: 'back' })],
          ...(maps.length > 1 ? ['-', ...maps.map((m) => ['layers', `${tok.layer === m.id ? '✓ ' : ''}Camada "${m.name || 'Mapa'}"`, () => emit('token:upsert', { id: tok.id, layer: m.id })])] : [])
        ]],
        tok.sound && tok.sound.url
          ? ['volume-2', 'Áudio do token', [
              ['settings', `Ajustar "${tok.sound.name || 'áudio'}"...`, () => tokenSoundPanel(tok, e)],
              ['music', 'Trocar o áudio...', () => attachTokenSound(tok, e)],
              ['volume-x', 'Remover o áudio', () => emit('token:sound', { id: tok.id, set: null })]
            ]]
          : ['music', 'Anexar áudio ao token...', () => attachTokenSound(tok, e)],
        phaseItem(tok),
        '-',
        combatantOfToken(tok.id)
          ? ['swords', 'Tirar do combate', () => {
              removeTokenFromCombat(tok.id);
              toast(`${tok.name} saiu do combate`);
            }]
          : ['swords', 'Adicionar ao combate', () => {
              addToCombat([{ name: tok.name, init: null, initMod: 0, tokenId: tok.id, color: tok.color, isPlayer: !!(tok.owner || tok.characterId), characterId: tok.characterId || undefined, hidden: tok.hidden, conditions: (tok.conditions || []).slice() }]);
              toast(`${tok.name} no combate`);
            }],
        '-',
        ['trash-2', 'Excluir', async () => {
          if (await confirmDialog(`Excluir o token "${tok.name}"?`)) emit('token:delete', tok.id);
        }]
      ]);
    },
    onMapContext: (cx, cy, e) => {
      const party = (ctx.session.state.table.tokens || []).filter((t) => t.owner || t.characterId);
      return contextMenu(e.clientX, e.clientY, [
        ['radio', 'Pingar aqui (todos veem)', () => ctx.session.socket.emit('ping:map', { x: cx + 0.5, y: cy + 0.5 })],
        '-',
        ['plus', 'Criar token aqui', () => editToken({ x: cx, y: cy, color: '#8b2b1f', size: 1 })],
        ...(readClip() && readClip().length ? [['clipboard-paste', `Colar ${readClip().length > 1 ? readClip().length + ' tokens' : `"${readClip()[0].name || 'token'}"`} aqui`, () => placeCopies(readClip(), cx + 0.5, cy + 0.5)]] : []),
        ['sticky-note', 'Nota aqui (texto para revelar)', () => addMemoPin(cx, cy, e)],
        ...(party.length ? [['users', `Trazer o grupo para cá (${party.length})`, () => bringParty(party, cx, cy)]] : []),
        ['flame', 'Pôr uma luz aqui (tocha)', () => emit('token:upsert', { id: uid(), name: 'Tocha', x: cx + 0.25, y: cy + 0.25, size: 0.5, color: '#ffb74d', showName: false, isLight: true, light: { bright: 6, dim: 12 } })],
        ['volume-2', 'Som ambiente aqui (áudio)', () => addSoundPin(cx, cy)],
        ...trapMapItems(cx, cy, e),
        '-',
        ['circle-dashed', 'Área de efeito...', () => $('#railTpl') && $('#railTpl').click()],
        ['pencil', 'Desenhar...', () => $('#railDraw') && $('#railDraw').click()],
        ['scan', 'Centralizar a mesa', () => ctx.session.map && ctx.session.map.fitView()]
      ]);
    },
    // pinos: clique abre, arrastar move, botão direito tem o menu, botão de play/pause no som
    onPinClick: (p, e) => openPin(p, e),
    onPinMove: (id, x, y) => emit('pin:upsert', { id, x, y }),
    onPinContext: (p, e) => pinMenu(p, e, contextMenu),
    onPinToggle: (p) => togglePin(p),
    // armadilhas: o selo abre o editor, arrastar move, botão direito tem o menu
    onTrapClick: (t, e) => editTrap(t, e),
    onTrapMove: (t) => emit('trap:upsert', { id: t.id, x: t.x, y: t.y }),
    onTrapContext: (t, e) => trapContext(t, e, contextMenu)
  },
  refresh() {
    const t = ctx.session.state.table;
    const tools = $('#tableTools');
    if (!tools || !t) return;
    drawLayers();
    if ((visState.open && visState.tab === 'vision') || visBlocks.size) drawVisPanel();
    const fly = $('#railSet');
    if (tools.contains(document.activeElement) || (fly && fly.contains(document.activeElement))) return;
    $('#gsz').value = t.gridSize;
    $('#gszR').value = t.gridSize;
    $('#msc').value = t.mapScale || 1;
    $('#mscR').value = t.mapScale || 1;
    const mode = t.audioMode || (t.spatial ? 'tokens' : 'off');
    $('#am').value = mode;
    $('#hr').value = Math.round((t.hearingRange || 12) * 1.5 * 10) / 10;
    $('#hrWrap').hidden = mode !== 'tokens';
    const mf = t.voiceMuffle == null ? 0.7 : t.voiceMuffle;
    const opts = [0, 0.4, 0.7, 1];
    $('#vmf').value = String(opts.reduce((a, b) => (Math.abs(b - mf) < Math.abs(a - mf) ? b : a), 0.7));
    $('#flr').value = t.floorAudio === 'mute' ? 'mute' : 'muffle';
    $('#tcount').textContent = `${t.tokens.length} token(s)`;
    $('#msr').value = t.measure || 'cheb';
    const pm = t.perms || {};
    document.querySelectorAll('#railSet [data-perm]').forEach((c) => (c.checked = pm[c.dataset.perm] !== false));
    $('#snapBtn').classList.toggle('on', !!t.snap);
    tools.querySelector('#snapBtn').title = t.snap ? 'Ímã ligado: tokens se encaixam na grade ao soltar (clique para desligar)' : 'Ímã desligado: clique para os tokens se encaixarem na grade ao soltar';
  }
};

export async function tableView() {
  const tools = $('#tableTools');
  // legenda de baixo do mapa: mostra a tecla de centralizar (a que estiver configurada em Atalhos)
  {
    const hint = document.querySelector('#map .map-hint');
    const k = getActionKeys().center;
    let sp = hint && hint.querySelector('[data-hint=center]');
    if (hint && !sp) {
      sp = document.createElement('span');
      sp.dataset.hint = 'center';
      hint.appendChild(sp);
    }
    if (sp) {
      sp.hidden = !k;
      sp.innerHTML = k ? `<b>${esc(k)}</b> centralizar` : '';
    }
  }
  if (!tools.dataset.ready) {
    tools.dataset.ready = '1';
    // menu flutuante da mesa: pílula de ícones à esquerda que se abre (com os nomes) ao passar o mouse
    tools.className = 'table-rail';
    const tv = $('#tableView');
    if (tools.parentElement !== tv) tv.prepend(tools);
    const RB = (id, ic, label, tip, cls = '') => `<button class="rail-btn ${cls}" id="${id}" title="${esc(tip)}">${icon(ic, 'sm')}<span>${label}</span></button>`;
    tools.innerHTML = `
      <div class="rail-voice" id="railVoice"></div>
      <div class="rail-sess" id="railSess"></div>
      <div class="rail-grp">
        ${RB('mapUp', 'image-up', 'Mapa', 'Enviar mapa: imagem, ou vídeo WEBM/MP4 para mapa animado (cada mapa vira uma camada; bom para andares). Também dá para arrastar a imagem direto na mesa.')}<input type="file" id="mapFile" accept="image/*,video/webm,video/mp4" hidden>
        ${RB('railScenes', 'clapperboard', 'Cenas', 'Cenas: guarde a mesa inteira (mapa, tokens, paredes, névoa) e troque de cena com um clique; os jogadores vão junto')}
        ${RB('gridMeasure', 'square-dashed-bottom', 'Medir quadrado', 'Medir quadrado: arraste de canto a canto sobre um quadrado da grade desenhada no mapa (ou sobre um bloco de vários). O mapa se ajusta para cada quadrado valer 1,5 m e os tokens passam a se encaixar na grade.')}
        ${RB('snapBtn', 'magnet', 'Ímã', 'Ímã: tokens se encaixam na grade ao soltar')}
        ${RB('fogBtn', 'cloud-fog', 'Visão e luz', 'Névoa dinâmica: paredes, portas, visão e luz')}
      </div>
      <div class="rail-grp">
        ${RB('addTok', 'plus', 'Token', 'Criar token: em branco, de um monstro do bestiário ou de um NPC')}
        ${RB('addParty', 'users', 'Tokens do grupo', 'Escolher personagens da campanha e onde colocar')}
        ${RB('askCheck', 'dices', 'Pedir teste', 'Pedir um teste aos jogadores (perícia, atributo ou resistência); os resultados chegam numa lista')}
        <button class="rail-btn focus-btn" id="focusAll" data-focus-call title="Pedir atenção: avisa todos os jogadores, com som, para voltarem o foco à sessão (clique de novo para encerrar)">${icon('focus', 'sm')}<span>Pedir atenção</span></button>
      </div>
      <div class="rail-grp">
        ${RB('railTraps', 'octagon-alert', 'Armadilhas', 'Armadilhas: marque uma área no mapa; quando um token pisar nela, a armadilha dispara, a mesa vê a animação e só você vê a rolagem')}
        ${RB('railRuler', 'ruler', 'Medir distância', 'Medir distância: cada clique marca uma parada; Esc ou duplo clique termina, botão direito tira a última parada (ou Shift + arrastar a qualquer momento)')}
        ${RB('railTpl', 'circle-dashed', 'Área de efeito', 'Área de efeito (magias): cone, círculo, linha, cubo')}
        ${RB('railDraw', 'pencil', 'Desenho', 'Desenhar na mesa: traço livre, linha, seta, texto')}
        ${RB('centerMap', 'scan', 'Centralizar mesa', 'Centralizar a mesa: o mapa inteiro na tela')}
        ${RB('railKeys', 'keyboard', 'Atalhos', 'Todos os atalhos de teclado da mesa')}
      </div>
      <div class="rail-grp">
        ${RB('undoBtn', 'undo-2', 'Desfazer', 'Desfazer na mesa (Ctrl+Z): tokens, desenhos e áreas')}
        ${RB('redoBtn', 'redo-2', 'Refazer', 'Refazer (Ctrl+Y)')}
      </div>
      <span class="rail-space"></span>
      <div class="rail-grp">
        ${RB('tableSet', 'sliders-horizontal', 'Ajustes da mesa', 'Tamanho dos tokens, escala do mapa e áudio espacial')}
        ${RB('fsBtn', 'maximize', 'Tela cheia', 'Tela cheia: só mapa, dados e iniciativa', 'primary')}
      </div>
      <div class="rail-fly" id="railSet" hidden>
        <div class="rail-fly-head"><b>${icon('sliders-horizontal', 'sm')} Ajustes da mesa</b><small id="tcount"></small></div>
        <div class="rf-sec"><div class="rf-title">${icon('image', 'sm')} Mapa e grade</div>
        <label class="tt-slide" title="Tamanho dos tokens em relação ao mapa (os tokens continuam no mesmo lugar e as paredes não saem do lugar)"><span>Tokens</span><input type="range" id="gszR" min="10" max="300" step="1"><input type="number" id="gsz" min="10" max="600"> px</label>
        <label class="tt-slide" title="Tamanho do mapa em relação aos tokens (paredes e tokens acompanham o mapa)"><span>Escala</span><input type="range" id="mscR" min="0.1" max="5" step="0.01"><input type="number" id="msc" min="0.05" max="10" step="0.01"></label>
        <label class="tt-row" title="Como a régua conta as diagonais (vale para todos): 1,5 m cada, como no D&amp;D 5e; alternando 1,5 e 3 m; ou a distância real"><span>Régua</span><select id="msr"><option value="cheb">Diagonal 1,5 m (5e)</option><option value="alt">Alterna 1,5 / 3 m</option><option value="euclid">Distância real</option></select></label>
        <button type="button" class="rf-danger" id="mapClear" title="Tirar a(s) imagem(ns) de mapa da mesa">${icon('x', 'sm')} Remover o mapa da mesa…</button>
        </div>
        <div class="rf-sec"><div class="rf-title">${icon('user-cog', 'sm')} Jogadores podem</div>
        <label class="rf-chk" title="Lápis, linhas, formas, texto e névoa na mesa"><input type="checkbox" data-perm="draw"> Desenhar na mesa</label>
        <label class="rf-chk" title="Cone, círculo, linha e cubo das magias"><input type="checkbox" data-perm="tpl"> Pôr áreas de efeito</label>
        <label class="rf-chk" title="Duplo clique no mapa avisa todos"><input type="checkbox" data-perm="ping"> Pingar no mapa</label>
        <label class="rf-chk" title="A régua de um jogador aparece para os colegas e para você"><input type="checkbox" data-perm="rulers"> Mostrar a régua aos colegas</label>
        <label class="rf-chk" title="As esferas de girar e de tamanho no próprio token"><input type="checkbox" data-perm="tokenEdit"> Girar e redimensionar o próprio token</label>
        </div>
        <div class="rf-sec"><div class="rf-title">${icon('volume-2', 'sm')} Áudio</div>
        <label class="tt-row" title="De onde vem a voz de cada um no áudio espacial"><span>Voz</span>
          <select id="am"><option value="seats">Por cadeiras</option><option value="tokens">Por tokens</option><option value="off">Desligado</option></select></label>
        <span id="hrWrap" class="tt-group"><label class="tt-row" title="Até onde a voz chega no modo por tokens (a voz sai do token de cada um)"><span>Alcance</span><input type="number" id="hr" min="3" max="150" step="1.5"> m</label>
          <label class="tt-row" title="Quanto a voz fica abafada com a distância"><span>Abafar</span><select id="vmf"><option value="0">Nada</option><option value="0.4">Leve</option><option value="0.7">Médio</option><option value="1">Forte</option></select></label>
          <label class="tt-row" title="Tokens em andares diferentes (camadas do mapa)"><span>Andares</span><select id="flr"><option value="muffle">Abafado</option><option value="mute">Não se ouvem</option></select></label></span>
        <label class="tt-row" title="Volume dos sons colocados no mapa (só neste computador)"><span>Sons do mapa</span><input type="range" id="ambVol" min="0" max="1" step="0.05"></label>
        </div>
      </div>`;
    // painel de ajustes (abre ao lado do menu): fica direto na página, porque o menu (com transformação e
    // desfoque) prenderia e cortaria um painel fixo dentro dele
    const fly = $('#railSet');
    document.body.appendChild(fly);
    const closeFly = (e) => {
      if (fly.hidden || fly.contains(e.target) || $('#tableSet').contains(e.target)) return;
      fly.hidden = true;
      $('#tableSet').classList.remove('on');
      tools.classList.remove('pinned');
    };
    document.addEventListener('pointerdown', closeFly, true);
    $('#tableSet').onclick = () => {
      fly.hidden = !fly.hidden;
      $('#tableSet').classList.toggle('on', !fly.hidden);
      tools.classList.toggle('pinned', !fly.hidden); // o menu fica aberto enquanto o painel está aberto
      if (!fly.hidden) {
        const r = $('#tableSet').getBoundingClientRect();
        const tr = tools.getBoundingClientRect();
        fly.style.left = tr.left + 214 + 10 + 'px'; // ao lado do menu aberto
        fly.style.top = Math.max(8, Math.min(r.bottom - fly.offsetHeight, window.innerHeight - fly.offsetHeight - 8)) + 'px';
      }
    };
    // volume dos sons do mapa (neste computador)
    import('/shared/spatial-sound.js').then(({ getAmbientVolume, setAmbientVolume }) => {
      const av = $('#ambVol');
      av.value = getAmbientVolume();
      av.oninput = () => setAmbientVolume(Number(av.value));
    });
    // Área e Desenho: os botões do menu acionam as ferramentas do mapa (a mini barra separada fica escondida no Mestre)
    const mtBtn = (p) => document.querySelector(`#map .mt-bar [data-p=${p}]`);
    const syncMt = () => ['tpl', 'draw'].forEach((p) => {
      const b = mtBtn(p);
      $(p === 'tpl' ? '#railTpl' : '#railDraw').classList.toggle('on', !!(b && b.classList.contains('on')));
    });
    $('#railTpl').onclick = () => {
      const b = mtBtn('tpl');
      if (b) b.click();
      syncMt();
    };
    $('#railDraw').onclick = () => {
      const b = mtBtn('draw');
      if (b) b.click();
      syncMt();
    };
    const mtBar = document.querySelector('#map .mt-bar');
    if (mtBar) new MutationObserver(syncMt).observe(mtBar, { subtree: true, attributes: true, attributeFilter: ['class'] });
    // centralizar a mesa (enquadra o mapa inteiro)
    $('#centerMap').onclick = () => ctx.session && ctx.session.map && ctx.session.map.fitView();
    // escolheu uma ferramenta: o menu fecha (e só volta a abrir quando o mouse sair e entrar de novo)
    tools.addEventListener('click', (e) => {
      const b = e.target.closest('.rail-btn');
      if (!b || b.id === 'tableSet') return;
      tools.classList.add('shut');
      b.blur();
    });
    tools.addEventListener('mouseleave', () => tools.classList.remove('shut'));
    // desfazer / refazer
    $('#undoBtn').onclick = () => ctx.history && ctx.history.undo();
    $('#redoBtn').onclick = () => ctx.history && ctx.history.redo();
    const histBtns = (c) => {
      $('#undoBtn').disabled = !c.undo;
      $('#redoBtn').disabled = !c.redo;
    };
    ctx.onHistory = histBtns;
    if (ctx.history) histBtns(ctx.history.counts());
    $('#fogBtn').onclick = () => (visState.open ? closeFogMenu() : openFogMenu());
    $('#fsBtn').onclick = () => ctx.session.fullscreen && ctx.session.fullscreen.toggle();
    window.addEventListener('mdm:fullscreen', () => {
      const on = ctx.session && ctx.session.fullscreen && ctx.session.fullscreen.active;
      // "Sair" curto: o botão não fica mais largo que "Tela cheia" e a barra de cima não quebra em duas linhas
      const b = $('#fsBtn');
      b.innerHTML = `${icon(on ? 'minimize' : 'maximize', 'sm')}<span>${on ? 'Sair' : 'Tela cheia'}</span>`;
      b.dataset.tip = on ? 'Sair da tela cheia; Esc também sai' : 'Tela cheia: só mapa, dados e iniciativa';
      railKeyTips();
    });
    $('#am').onchange = (e) => emit('table:set', { audioMode: e.target.value, spatial: e.target.value !== 'off' });
    $('#gridMeasure').onclick = () => {
      const map = ctx.session && ctx.session.map;
      if (!map) return;
      if (map.gridTool) return map.stopGridMeasure();
      if (!mapsOf(ctx.session.state.table).length) toast('A mesa ainda não tem mapa: dá para medir, mas o normal é enviar a imagem antes', 'info');
      map.startGridMeasure((rect, nx, ny) => {
        const t = ctx.session.state.table;
        const scale = Number(t.mapScale) || 1;
        const aspect = Number(t.mapAspect) || 1;
        // a medida à mão é o ponto de partida: o app procura a grade desenhada na imagem (camada ativa) e acerta o tamanho
        const lay = map.layers().find((m) => m.id === t.activeLayer) || map.layers().find((m) => m.visible !== false);
        const img = lay ? map.mapImage(lay.url) : null;
        const ref = img && img.tagName === 'IMG' ? refineMeasure(img, rect, nx, ny, scale, aspect) : null;
        const m = ref || { rect, nx, ny };
        const g = gridFromMeasure(m.rect, m.nx, m.ny, Number(t.gridSize) || 70, scale, aspect);
        emit('table:set', { mapScale: g.mapScale, mapAspect: g.mapAspect, gridOff: g.gridOff, snap: true });
        setTimeout(() => map.flashGrid(), 150);
        toast(ref
          ? `Grade ajustada pela imagem do mapa${g.square ? '' : ' (quadrados retangulares)'}: cada quadrado vale 1,5 m. Ímã ligado.`
          : `Grade ajustada pela sua medida (não achei a grade desenhada na imagem; medir vários quadrados de uma vez deixa mais preciso). Ímã ligado.`);
      });
    };
    $('#snapBtn').onclick = () => {
      const on = !ctx.session.state.table.snap;
      emit('table:set', { snap: on });
      if (on && ctx.session.map) ctx.session.map.flashGrid(2500);
      toast(on ? 'Ímã ligado: os tokens se encaixam na grade' : 'Ímã desligado: tokens livres');
    };
    $('#mapUp').onclick = () => $('#mapFile').click();
    bindMapDrop();
    $('#mapFile').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        toast('Enviando mapa...');
        const { url } = await ctx.api.upload(await readFile(f));
        // cada mapa enviado vira uma camada nova (andares); a nova fica ativa
        const maps = mapsOf(ctx.session.state.table).map((m) => Object.assign({}, m));
        const id = lid();
        maps.push({ id, url, name: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || `Camada ${maps.length + 1}`, visible: true });
        setMaps(maps, { activeLayer: id });
        if (maps.length === 2) toast('Segundo mapa adicionado: use o painel Camadas no canto da mesa');
      } catch (err) {
        toast(err.message, 'error');
      }
      e.target.value = '';
    };
    $('#mapClear').onclick = async () => {
      const n = mapsOf(ctx.session.state.table).length;
      if (n && (await confirmDialog(n > 1 ? `Remover os ${n} mapas da mesa?` : 'Remover a imagem do mapa?'))) setMaps([]);
    };
    // Tokens e Escala: arrastar o controle já mostra na mesa (envio a cada ~120 ms)
    const live = (rangeSel, numSel, key, min, max, round) => {
      const R = $(rangeSel);
      const N = $(numSel);
      let tm = null;
      let last = 0;
      const send = (v) => {
        v = Math.max(min, Math.min(max, round(v)));
        if (v === Number(ctx.session.state.table[key])) return;
        emit('table:set', { [key]: v });
      };
      R.oninput = () => {
        N.value = R.value;
        clearTimeout(tm);
        const now = performance.now();
        if (now - last > 120) {
          last = now;
          send(Number(R.value));
        } else tm = setTimeout(() => send(Number(R.value)), 130);
      };
      R.onchange = () => send(Number(R.value));
      N.onchange = () => {
        const v = Number(N.value);
        if (!Number.isFinite(v) || v <= 0) return;
        R.value = v;
        send(v);
      };
    };
    live('#gszR', '#gsz', 'gridSize', 10, 600, (v) => Math.round(v));
    live('#mscR', '#msc', 'mapScale', 0.05, 10, (v) => Math.round(v * 1000) / 1000);
    $('#hr').onchange = (e) => emit('table:set', { hearingRange: Math.max(2, (Number(e.target.value) || 18) / 1.5) });
    $('#vmf').onchange = (e) => emit('table:set', { voiceMuffle: Number(e.target.value) });
    $('#flr').onchange = (e) => emit('table:set', { floorAudio: e.target.value });
    $('#addTok').onclick = (e) => tokenMenu(e.currentTarget);
    $('#askCheck').onclick = async () => requestCheckDialog(ctx.session.socket, ctx.campaign ? await ctx.api.list('characters', ctx.campaign.id) : []);
    if (!window.__chkBound && ctx.session) {
      window.__chkBound = true;
      ctx.session.socket.on('check:update', async (req) => showCheckResults(req, ctx.campaign ? await ctx.api.list('characters', ctx.campaign.id) : []));
    }
    $('#addParty').onclick = (e) => partyMenu(e.currentTarget);
    $('#msr').onchange = (e) => emit('table:set', { measure: e.target.value });
    document.querySelectorAll('#railSet [data-perm]').forEach((c) => (c.onchange = () => emit('table:set', { perms: { [c.dataset.perm]: c.checked } })));
    $('#railRuler').onclick = () => tableTool('ruler');
    $('#railTraps').onclick = (e) => trapMenu(e.currentTarget, popover);
    initTraps();
    initPhase();
    $('#railKeys').onclick = () => tableTool('help');
    $('#railScenes').onclick = (e) => toggleScenes(e.currentTarget);
    initScenes({ contextMenu, emit });
    bindClipboardKeys();
    window.addEventListener('mdm:table-tool', (e) => tableTool(e.detail));
  }
  railKeyTips();
  initTableTools.refresh();
}

// dica de cada botão do menu com a tecla de atalho (as teclas podem ser trocadas em Configurações › Atalhos)
const RAIL_KEYS = { railRuler: 'ruler', railDraw: 'draw', railTpl: 'tpl', fogBtn: 'fog', snapBtn: 'snap', railScenes: 'scenes', fsBtn: 'fullscreen', centerMap: 'center', railKeys: 'help' };
function railKeyTips() {
  const keys = getActionKeys();
  for (const [id, act] of Object.entries(RAIL_KEYS)) {
    const b = document.getElementById(id);
    if (!b) continue;
    if (!b.dataset.tip) b.dataset.tip = b.title.replace(/ \(tecla [^)]*\)$/, '');
    b.title = keys[act] ? `${b.dataset.tip} (tecla ${keys[act]})` : b.dataset.tip;
  }
}

// ferramentas da mesa pelo teclado (e pelos botões): uma ferramenta aberta fecha as outras
function tableTool(id) {
  const m = map();
  if (id === 'help') return showGmShortcuts();
  if (id === 'fullscreen') return $('#fsBtn') && $('#fsBtn').click();
  if (!m || !m.el.offsetParent) return;
  const closeMt = () => m.mt && m.mt.active() && m.mt.close();
  if (id === 'select') {
    closeMt();
    m.setRulerTool(false);
    if (visState.open) closeFogMenu();
    return;
  }
  if (id === 'ruler') {
    const on = !m.rulerTool;
    closeMt();
    m.setRulerTool(on);
    if (on) toast('Medir: clique para marcar paradas • duplo clique ou Esc termina', 'info', 2500);
    return;
  }
  if (id === 'draw' || id === 'tpl' || id === 'text') {
    m.setRulerTool(false);
    if (id === 'text') return m.mt && m.mt.open('draw', 'label');
    return $(id === 'draw' ? '#railDraw' : '#railTpl').click();
  }
  if (id === 'fog') return $('#fogBtn').click();
  if (id === 'snap') return $('#snapBtn').click();
  if (id === 'scenes') return toggleScenes($('#railScenes'));
}

function showGmShortcuts() {
  const k = getActionKeys();
  const tool = (id) => {
    if (!k[id]) return null;
    const l = ((ACTIONS.find((a) => a.id === id) || {}).label || id).replace(/^Mesa: /, '');
    return [k[id], l[0].toUpperCase() + l.slice(1)];
  };
  showShortcuts([
    ['Ferramentas', [tool('select'), tool('ruler'), tool('draw'), tool('text'), tool('tpl'), tool('fog'), tool('snap'), tool('scenes'), tool('fullscreen'), tool('center'), tool('help')].filter(Boolean)],
    ['Tokens', [['Ctrl+C', 'Copiar os tokens selecionados'], ['Ctrl+V', 'Colar onde está o mouse'], ['Ctrl+D', 'Duplicar a seleção ao lado'], ['Delete', 'Excluir a seleção'], ['Ctrl+clique', 'Pôr/tirar da seleção'], ['Arrastar no vazio', 'Selecionar vários'], ['Esc', 'Limpar a seleção'], ['Segurar o clique', 'Mostrar a arte do token para todos']]],
    ['Régua', [['Shift+arrastar', 'Medir'], ['Shift+clique', 'Marcar uma parada (com o Shift seguro)'], ['Botão direito', 'Tirar a última parada'], ['Ctrl', 'Medir livre (sem o centro do quadrado)'], ['Esc', 'Terminar a régua']]],
    ['Mapa', [['Duplo clique', 'Pingar (todos veem)'], ['Botão direito + arrastar', 'Mover o mapa'], ['Espaço+arrastar', 'Mover o mapa'], ['Roda do mouse', 'Zoom'], ['Ctrl+Z / Ctrl+Y', 'Desfazer / refazer']]]
  ], 'Pode trocar as teclas das ferramentas em Configurações › Atalhos.');
}

export { esc };

// ---------- Paredes desenhadas na mesa voltam para o mapa de origem (cena do encontro ou mapa do local) ----------
// As paredes ficam em quadrados da mesa; a origem guarda em quadrados do próprio mapa. Se a escala da mesa mudou
// depois de abrir o mapa, converte pelo tamanho em pixels da imagem.
let wallSaveTimer = null;
window.addEventListener('mdm:walls-edited', (e) => {
  const t = ctx.session && ctx.session.state.table;
  const src = t && t.source;
  if (!src || !ctx.campaign) return;
  const walls = e.detail || [];
  clearTimeout(wallSaveTimer);
  wallSaveTimer = setTimeout(() => saveWallsToSource(src, walls, t).catch(() => toast('Não consegui salvar as paredes no mapa de origem', 'error')), 900);
});
async function saveWallsToSource(src, walls, t) {
  const kx = ((Number(t.gridSize) || 70) * (src.mapScale || 1)) / ((Number(t.mapScale) || 1) * (src.gridSize || 70));
  const ky = kx * ((src.mapAspect || 1) / (Number(t.mapAspect) || 1));
  const r = (v) => Math.round(v * 1000) / 1000;
  const conv = walls.map((w) => Object.assign({}, w, { x1: r(w.x1 * kx), y1: r(w.y1 * ky), x2: r(w.x2 * kx), y2: r(w.y2 * ky) }));
  if (src.kind === 'encounter') {
    const enc = (await ctx.api.list('encounters', ctx.campaign.id)).find((x) => x.id === src.id);
    if (!enc || !enc.scene) return;
    enc.scene.walls = conv.length ? conv : undefined;
    await ctx.api.save('encounters', enc);
  } else if (src.kind === 'location') {
    const loc = (await ctx.api.list('locations', ctx.campaign.id)).find((x) => x.id === src.id);
    const im = loc && (loc.images || []).find((x) => x.id === src.imageId);
    if (!im) return;
    im.walls = conv;
    await ctx.api.save('locations', loc);
  }
}
