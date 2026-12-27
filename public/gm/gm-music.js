// Barra inferior do Mestre: sistema de som da mesa (músicas e playlists do YouTube, sincronizadas para todos).
// Cada botão (pad) tem uma lista de músicas (playlist criada no app); cada música pode ser um vídeo ou uma
// playlist do YouTube. A organização completa fica no menu "Sons" (gm-sounds.js).
import { $, $$, esc, toast, icon, formDialog, confirmDialog } from '/shared/util.js';
import { createMusicPlayer, parseYouTube } from '/shared/music.js';
import { createLayerManager } from '/shared/music-layers.js';
import { ctx } from './gm.js';

export const COLORS = [['#b8312f', 'Vermelho'], ['#d0791b', 'Laranja'], ['#c9a227', 'Dourado'], ['#2e9d4f', 'Verde'], ['#2f6fd6', 'Azul'], ['#8a3fc7', 'Roxo'], ['#5d6b78', 'Cinza']];
const fmtT = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const CKEY = 'mdm.musicCollapsed';

let music = null;
let bar = null;
let lastStatus = { state: 'idle' };
let layers = null; // camadas tocando junto com a música principal
const listeners = new Set();
const statusListeners = new Set();

// ---------- botões (pads): salvos por campanha; sem campanha, ficam como botões gerais neste computador ----------
const GKEY = 'mdm.soundPads';
const globalPads = () => {
  try {
    const v = JSON.parse(localStorage.getItem(GKEY));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
// formato atual: { id, name, color, loop, category, key, tracks: [{ url, title, nick }] } (versões antigas tinham só "url")
// nick = apelido curto da faixa, para achar rápido na lista flutuante (botão direito no botão)
export function normalizePad(p) {
  const tracks = Array.isArray(p.tracks) && p.tracks.length ? p.tracks : p.url ? [{ url: p.url, title: '' }] : [];
  return { id: p.id, name: p.name || 'Botão', color: p.color || '#b8312f', loop: p.loop !== false, layer: !!p.layer, category: p.category || '', key: p.key || '', tracks: tracks.map((t) => ({ url: t.url, title: t.title || '', nick: t.nick || '' })) };
}
export const getPads = () => (ctx.campaign ? (Array.isArray(ctx.campaign.soundPads) ? ctx.campaign.soundPads : []) : globalPads()).map(normalizePad);
export async function savePads(list) {
  list = list.map(normalizePad);
  if (!ctx.campaign) {
    try {
      localStorage.setItem(GKEY, JSON.stringify(list));
    } catch {}
  } else {
    ctx.campaign.soundPads = list;
    await ctx.api.save('campaigns', { id: ctx.campaign.id, soundPads: list });
  }
  listeners.forEach((fn) => fn());
}
export const onPadsChanged = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const onMusicStatus = (fn) => (statusListeners.add(fn), () => statusListeners.delete(fn));
export const newPadId = () => 'pad' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const send = (cmd) => ctx.session && ctx.session.socket.emit('music:set', cmd);
export const musicState = () => (music ? music.state : {});
export const stopMusic = () => send({ action: 'stop' });
export const activeLayers = () => (layers ? layers.list() : []);
export const stopLayers = () => activeLayers().forEach((l) => send({ action: 'stop', ch: l.ch }));
export function togglePause() {
  const m = music && music.state;
  if (!m || !m.kind) return;
  send(m.paused ? { action: 'resume', pos: m.pos } : { action: 'pause', pos: music.currentTime() });
}

// Toca um botão a partir da música `ti` (a lista do botão vira a fila de reprodução de todos)
export function playPad(p, ti = 0, fromTrack = false) {
  p = normalizePad(p);
  const queue = p.tracks.map((t) => Object.assign({ title: t.title }, parseYouTube(t.url))).filter((x) => x.kind);
  if (!queue.length) return toast(`O botão "${p.name}" não tem músicas. Adicione no menu Sons.`, 'error');
  ti = Math.max(0, Math.min(queue.length - 1, ti));
  // botão de camada: toca junto com a música principal; clicar de novo nele para a camada
  const ch = p.layer ? p.id : 'main';
  if (p.layer && layers && layers.has(ch) && !fromTrack) return send({ action: 'stop', ch });
  send(Object.assign({ action: 'play', ch, index: 0, padId: p.id, loop: p.loop, queue, qi: ti }, queue[ti], { title: queue[ti].title || p.name }));
}

export function initMusicBar(el) {
  bar = el;
  // estilo player: música à esquerda, controles e progresso no centro, volume à direita.
  // Os sons de fundo NÃO ficam aqui: têm o próprio mixer (bloco "Sons de fundo" do painel de apoio).
  bar.innerHTML = `
    <div class="mb-player">
      <div class="mb-left">
        <div class="mb-yt" title="Player do YouTube"><div class="mb-yt-host"></div><span class="mb-yt-empty">${icon('music')}</span></div>
        <div class="mb-info"><b class="mb-title">Nada tocando</b><small class="mb-sub">Escolha uma música nos botões abaixo</small></div>
      </div>
      <div class="mb-center">
        <div class="mb-btns">
          <button class="mb-b mb-loop" data-a="loop" title="Repetir a lista">${icon('repeat', 'sm')}</button>
          <button class="mb-b" data-a="prev" title="Música anterior">${icon('skip-back', 'sm')}</button>
          <button class="mb-b mb-play" data-a="play" title="Tocar / pausar">${icon('play')}</button>
          <button class="mb-b" data-a="next" title="Próxima música">${icon('skip-forward', 'sm')}</button>
          <button class="mb-b" data-a="stop" title="Parar a música para todos">${icon('square', 'sm')}</button>
        </div>
        <div class="mb-prog"><span class="mb-cur">0:00</span><div class="mb-track"><i></i></div><span class="mb-dur">0:00</span></div>
      </div>
      <div class="mb-right">
        <span class="mb-msg"></span>
        <label class="mb-vol" title="Volume da música para todos">${icon('volume-2', 'sm')}<input type="range" min="0" max="100" step="1" data-a="vol"></label>
        <button class="mb-collapse" data-a="collapse" title="Mostrar/esconder os botões de música"></button>
      </div>
    </div>
    <div class="mb-row mb-pads"></div>`;
  music = createMusicPlayer({ host: $('.mb-yt-host', bar), socket: ctx.session.socket, isGM: true, onStatus: drawStatus });
  // players dos sons de fundo: escondidos, fora da barra
  let hosts = document.getElementById('bgHosts');
  if (!hosts) {
    hosts = document.createElement('div');
    hosts.id = 'bgHosts';
    hosts.className = 'bg-hosts';
    document.body.appendChild(hosts);
  }
  layers = createLayerManager({ socket: ctx.session.socket, container: hosts, isGM: true, onChange: drawLayers });

  let collapsed = false;
  try {
    collapsed = localStorage.getItem(CKEY) === '1';
  } catch {}
  const setCollapsed = (on) => {
    collapsed = on;
    bar.classList.toggle('collapsed', on);
    $('[data-a=collapse]', bar).innerHTML = icon(on ? 'chevron-up' : 'chevron-down', 'sm');
    try {
      localStorage.setItem(CKEY, on ? '1' : '0');
    } catch {}
    window.dispatchEvent(new Event('resize'));
  };
  setCollapsed(collapsed);
  $('[data-a=collapse]', bar).onclick = () => setCollapsed(!collapsed);

  $('[data-a=play]', bar).onclick = () => {
    const m = music.state;
    if (!m.kind) {
      const first = getPads().find((p) => !p.layer);
      return first ? playPad(first) : toast('Adicione um botão de música com o + ou no menu Sons');
    }
    if (lastStatus.state === 'blocked') return music.unblock();
    togglePause();
  };
  $('[data-a=stop]', bar).onclick = stopMusic;
  $('[data-a=loop]', bar).onclick = () => send({ action: 'loop', loop: !music.state.loop });
  $('[data-a=prev]', bar).onclick = () => step(-1);
  $('[data-a=next]', bar).onclick = () => step(1);
  const vol = $('[data-a=vol]', bar);
  let vt = null;
  vol.oninput = () => {
    clearTimeout(vt);
    vt = setTimeout(() => send({ action: 'volume', volume: Number(vol.value) }), 120);
  };
  $('.mb-track', bar).onclick = (e) => {
    if (!music.state.kind || !lastStatus.duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    send({ action: 'seek', pos: ((e.clientX - r.left) / r.width) * lastStatus.duration });
  };
  onPadsChanged(drawPads);
  drawPads();
  return { refresh: drawPads, apply: (m) => music.apply(m), initLayers: (list) => layers.init(list) };
}

// Anterior/próxima: entre as músicas do botão; dentro de uma playlist do YouTube, entre as faixas dela
function step(dir) {
  const m = music.state;
  const q = Array.isArray(m.queue) ? m.queue : [];
  if (q.length > 1) {
    const i = ((m.qi || 0) + dir + q.length) % q.length;
    return send(Object.assign({ action: 'play', index: 0, queue: q, qi: i, padId: m.padId, loop: m.loop }, q[i]));
  }
  if (m.kind !== 'playlist') return toast('Este botão tem uma música só. Adicione mais no menu Sons.');
  const info = music.playlistInfo();
  const len = info ? info.length : 0;
  let idx = (m.index || 0) + dir;
  if (len) idx = (idx + len) % len;
  if (idx < 0) idx = 0;
  send({ action: 'index', index: idx });
}

// Criação rápida pela barra (o menu Sons tem a edição completa)
export async function quickAddPad() {
  const v = await formDialog({
    title: 'Novo botão de música',
    fields: [
      { key: 'name', label: 'Nome (ex.: Combate, Taverna, Chefe)', wide: true },
      { key: 'url', label: 'Link do YouTube (vídeo ou playlist)', wide: true },
      { key: 'color', label: 'Cor', type: 'color', options: COLORS, default: '#b8312f' }
    ],
    values: { color: '#b8312f' }
  });
  if (!v) return;
  const src = parseYouTube(v.url);
  if (!src) return toast('Não reconheci esse link do YouTube', 'error');
  await savePads([...getPads(), { id: newPadId(), name: (v.name || '').trim() || 'Música', color: v.color, loop: true, tracks: [{ url: v.url.trim(), title: '' }] }]);
  toast('Botão criado. Para pôr mais músicas nele, use o botão direito ou o menu Sons.');
}
export async function addTrackDialog(p) {
  const v = await formDialog({ title: `Adicionar música em "${p.name}"`, fields: [{ key: 'url', label: 'Link do YouTube (vídeo ou playlist)', wide: true }, { key: 'title', label: 'Nome da música (opcional)', wide: true }] });
  if (!v) return;
  if (!parseYouTube(v.url)) return toast('Não reconheci esse link do YouTube', 'error');
  const list = getPads().map((x) => (x.id === p.id ? Object.assign(x, { tracks: [...x.tracks, { url: v.url.trim(), title: (v.title || '').trim() }] }) : x));
  await savePads(list);
  toast(`Música adicionada em "${p.name}"`);
}

function drawPads() {
  if (!bar) return;
  const host = $('.mb-pads', bar);
  const m = music ? music.state : {};
  const list = getPads();
  const padHTML = (group) => {
    let lastCat = null;
    return group
      .map((p) => {
        const sep = '';
        const n = p.tracks.length;
        const ic = p.layer ? 'layers' : n > 1 || (p.tracks[0] && (parseYouTube(p.tracks[0].url) || {}).kind === 'playlist') ? 'list-music' : 'music';
        return `${sep}<button class="mb-pad ${m.padId === p.id ? 'on' : ''} ${p.layer ? 'is-layer' : ''} ${layers && layers.has(p.id) ? 'layer-on' : ''}" data-id="${esc(p.id)}" style="--pc:${esc(p.color)}" title="${esc(p.name)}: ${n} música${n === 1 ? '' : 's'}${p.layer ? ' (som de fundo: toca junto; clique de novo para parar)' : ''}${p.key ? `\nAtalho: ${esc(p.key)}` : ''}\nArraste para mudar de lugar • Botão direito: faixas e opções">${icon(ic, 'sm')}<span>${esc(p.name)}</span>${n > 1 ? `<small>${n}</small>` : ''}${p.key ? `<kbd>${esc(p.key)}</kbd>` : ''}</button>`;
      })
      .join('');
  };
  const main = list.filter((p) => !p.layer);
  host.innerHTML =
    (padHTML(main) || '<span class="mb-group-empty">Nenhum botão de música ainda.</span>') +
    `<button class="mb-pad mb-add" data-a="add" title="Novo botão (link de vídeo ou playlist do YouTube)">${icon('plus', 'sm')}<span>Adicionar</span></button>
     <button class="mb-pad mb-add" data-a="menu" title="Abrir o menu Sons para organizar botões e playlists">${icon('list-music', 'sm')}<span>Organizar</span></button>`;
  $$('.mb-pad[data-id]', host).forEach((b) => {
    const p = list.find((x) => x.id === b.dataset.id);
    b.onclick = (e) => {
      if (b.dataset.dragged) {
        delete b.dataset.dragged;
        return e.preventDefault();
      }
      playPad(p);
    };
    b.onpointerdown = (e) => padDragStart(e, b, host);
    b.oncontextmenu = (e) => {
      e.preventDefault();
      padPlaylist(p, e.clientX, e.clientY);
    };
  });
  $('[data-a=add]', host).onclick = quickAddPad;
  $('[data-a=menu]', host).onclick = () => ctx.go('sounds');
}

// Arrastar um botão de música para outro lugar da barra (segura, arrasta e solta). Um clique sem arrastar toca.
function padDragStart(e, b, host) {
  if (e.button !== 0) return;
  const x0 = e.clientX;
  const y0 = e.clientY;
  let on = false;
  const move = (ev) => {
    if (!on) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      on = true;
      b.classList.add('dragging');
      host.classList.add('reordering');
    }
    // o botão sob o ponteiro: entra antes ou depois dele conforme o lado
    const pads = $$('.mb-pad[data-id]', host).filter((x) => x !== b);
    const t = pads.find((x) => {
      const r = x.getBoundingClientRect();
      return ev.clientX >= r.left - 3 && ev.clientX <= r.right + 3 && ev.clientY >= r.top - 4 && ev.clientY <= r.bottom + 4;
    });
    if (!t) return;
    const r = t.getBoundingClientRect();
    const after = ev.clientX > r.left + r.width / 2;
    const ref = after ? t.nextElementSibling : t;
    if (ref !== b && b.nextElementSibling !== ref) host.insertBefore(b, ref);
  };
  const up = async () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    if (!on) return;
    b.classList.remove('dragging');
    host.classList.remove('reordering');
    b.dataset.dragged = '1'; // o clique que vem depois de soltar não toca a música
    setTimeout(() => delete b.dataset.dragged, 50);
    const order = $$('.mb-pad[data-id]', host).map((x) => x.dataset.id);
    const l = getPads();
    if (l.filter((q) => !q.layer).map((q) => q.id).join() === order.join()) return;
    // reordena só os botões de música; os sons de fundo (que ficam no mixer) continuam onde estavam
    const byId = new Map(l.map((q) => [q.id, q]));
    let k = 0;
    await savePads(l.map((q) => (q.layer ? q : byId.get(order[k++]) || q)));
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

// nome mostrado da faixa: apelido > nome > "Música N"
export const trackLabel = (t, i) => (t.nick || '').trim() || (t.title || '').trim() || `Música ${i + 1}`;

// Lista flutuante (botão direito num botão de música): escolher qual faixa tocar e dar apelidos às faixas.
// Embaixo ficam as opções do botão (adicionar música, editar, mover, excluir).
function padPlaylist(p, x, y) {
  document.querySelector('.mb-menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'mb-menu mb-plist';
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  document.body.appendChild(menu);
  let editing = -1;
  const close = () => {
    menu.remove();
    document.removeEventListener('pointerdown', away, true);
    document.removeEventListener('keydown', esc_, true);
  };
  const away = (e) => !menu.contains(e.target) && close();
  const esc_ = (e) => e.key === 'Escape' && editing < 0 && close();
  const place = () => {
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
    const r = menu.getBoundingClientRect();
    if (r.bottom > innerHeight - 6) menu.style.top = Math.max(6, y - r.height) + 'px';
    if (r.right > innerWidth - 6) menu.style.left = Math.max(6, x - r.width) + 'px';
  };
  const saveNick = async (i, val) => {
    const l = getPads();
    const q = l.find((z) => z.id === p.id);
    if (!q || !q.tracks[i]) return;
    q.tracks[i].nick = val.trim().slice(0, 40);
    p = q;
    await savePads(l);
  };
  const draw = () => {
    const cur = getPads().find((z) => z.id === p.id) || p;
    p = cur;
    const m = music ? music.state : {};
    const list = getPads();
    const i = list.findIndex((q) => q.id === p.id);
    const playing = (k) => !!m.kind && m.padId === p.id && (m.qi || 0) === k;
    menu.innerHTML = `<div class="mbp-head" style="--pc:${esc(p.color)}"><b>${esc(p.name)}</b><small>${p.tracks.length} faixa${p.tracks.length === 1 ? '' : 's'}</small></div>
      <div class="mbp-list">${p.tracks.length ? p.tracks.map((t, k) => editing === k
        ? `<div class="mbp-row editing"><span class="mbp-n">${k + 1}</span><input class="mbp-in" data-k="${k}" maxlength="40" value="${esc(t.nick || '')}" placeholder="${esc((t.title || '').trim() || 'Apelido da faixa')}"></div>`
        : `<div class="mbp-row ${playing(k) ? 'on' : ''}"><button type="button" class="mbp-play" data-play="${k}" title="Tocar esta faixa${t.title && t.nick ? `\n${esc(t.title)}` : ''}"><span class="mbp-n">${playing(k) ? icon('volume-2', 'sm') : k + 1}</span><span class="mbp-name">${esc(trackLabel(t, k))}</span>${t.nick && t.title ? `<small>${esc(t.title)}</small>` : ''}</button><button type="button" class="mbp-ed" data-nick="${k}" title="Dar um apelido a esta faixa">${icon('pencil', 'sm')}</button></div>`).join('')
        : '<div class="mbp-empty">Nenhuma música neste botão.</div>'}</div>
      <div class="mbp-acts"><button data-m="add">${icon('plus', 'sm')} Adicionar música neste botão</button>
      <button data-m="edit">${icon('list-music', 'sm')} Editar no menu Sons</button>
      <button data-m="del" class="danger">${icon('trash-2', 'sm')} Excluir</button></div>`;
    const inp = menu.querySelector('.mbp-in');
    if (inp) {
      inp.focus();
      inp.select();
      let done = false;
      const finish = async (ok) => {
        if (done) return;
        done = true;
        const k = editing;
        editing = -1;
        if (ok) await saveNick(k, inp.value);
        draw();
      };
      inp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      };
      inp.onblur = () => finish(true);
    }
    place();
  };
  draw();
  setTimeout(() => {
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc_, true);
  }, 0);
  menu.onclick = async (e) => {
    const pl = e.target.closest('[data-play]');
    if (pl) {
      playPad(p, Number(pl.dataset.play), true);
      setTimeout(() => menu.isConnected && draw(), 300);
      return;
    }
    const ed = e.target.closest('[data-nick]');
    if (ed) {
      editing = Number(ed.dataset.nick);
      return draw();
    }
    const a = e.target.closest('[data-m]')?.dataset.m;
    if (!a) return;
    close();
    if (a === 'add') return addTrackDialog(p);
    if (a === 'edit') {
      ctx.soundsSelect = p.id;
      return ctx.go('sounds');
    }
    const l = getPads();
    const k = l.findIndex((q) => q.id === p.id);
    if (a === 'del') {
      if (!(await confirmDialog(`Excluir o botão "${p.name}"?`))) return;
      l.splice(k, 1);
    } else return;
    await savePads(l);
  };
}

// sons de fundo (camadas): quem mostra é o mixer; aqui só avisamos quem está ouvindo
const layerListeners = new Set();
export function onLayersChanged(fn) {
  layerListeners.add(fn);
  return () => layerListeners.delete(fn);
}
export const setLayerVolume = (ch, volume) => send({ action: 'volume', ch, volume });
export const stopLayer = (ch) => send({ action: 'stop', ch });
function drawLayers(list) {
  layerListeners.forEach((fn) => fn(list));
  statusListeners.forEach((fn) => fn(lastStatus));
}

function drawStatus(st) {
  lastStatus = st;
  if (!bar) return;
  const m = st.music || {};
  const q = Array.isArray(m.queue) ? m.queue : [];
  $('.mb-title', bar).textContent = m.kind ? st.title || 'Carregando…' : 'Nada tocando';
  const pad = m.kind && getPads().find((x) => x.id === m.padId);
  $('.mb-sub', bar).textContent = m.kind ? [pad ? pad.name : '', q.length > 1 ? `música ${(m.qi || 0) + 1} de ${q.length}` : '', m.paused ? 'pausado' : ''].filter(Boolean).join(' • ') : 'Escolha uma música nos botões abaixo';
  $('.mb-play', bar).innerHTML = icon(m.kind && !m.paused && st.state !== 'blocked' ? 'pause' : 'play');
  $('.mb-loop', bar).classList.toggle('on', !!m.loop);
  const vol = $('[data-a=vol]', bar);
  if (document.activeElement !== vol && Number.isFinite(m.volume)) vol.value = m.volume;
  $('.mb-cur', bar).textContent = fmtT(st.current);
  $('.mb-dur', bar).textContent = fmtT(st.duration);
  $('.mb-track i', bar).style.width = st.duration ? Math.min(100, (st.current / st.duration) * 100) + '%' : '0%';
  bar.classList.toggle('has-music', !!m.kind);
  const msg = $('.mb-msg', bar);
  msg.textContent = st.state === 'error' ? st.error : st.state === 'blocked' ? (st.why === 'paused-here' ? 'A música parou neste aparelho. Clique em ▶ para voltar.' : 'Clique em ▶ para liberar o som') : '';
  msg.classList.toggle('err', st.state === 'error');
  $$('.mb-pad[data-id]', bar).forEach((b) => b.classList.toggle('on', b.dataset.id === m.padId && !!m.kind));
  statusListeners.forEach((fn) => fn(st));
}
