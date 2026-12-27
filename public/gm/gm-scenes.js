// Cenas da mesa virtual: a mesa inteira (mapas, tokens, paredes, desenhos, névoa, clima) guardada no servidor.
// Uma faixa de miniaturas embaixo do mapa troca de cena com um clique; a cena atual é guardada antes de trocar,
// e os jogadores vão junto (a mesa deles é a mesma).
import { esc, icon, toast, formDialog, confirmDialog } from '/shared/util.js';
import { ctx } from './gm.js';

let deps = null;
let open = false;
const info = () => (ctx.session && ctx.session.state.scenes) || { list: [], current: null };

export function initScenes(d) {
  deps = d;
  const sock = ctx.session && ctx.session.socket;
  if (!sock || sock.__scenes) return;
  sock.__scenes = true;
  sock.on('scenes', (s) => {
    ctx.session.state.scenes = s;
    render();
  });
  sock.on('scene:changed', ({ name, campaign } = {}) => {
    // desfazer não pode voltar tokens de outra cena
    if (ctx.history && ctx.history.clear) ctx.history.clear();
    if (ctx.session.map) setTimeout(() => ctx.session.map.fitView(), 60);
    toast(campaign ? `Mesa virtual da campanha${name ? ` ${name}` : ''}` : name ? `Cena: ${name}` : 'Cena vazia na mesa');
  });
}

export function toggleScenes(btn) {
  open = !open;
  if (btn) btn.classList.toggle('on', open);
  render();
}

function strip() {
  const host = document.querySelector('#map');
  if (!host) return null;
  let el = host.querySelector('.scene-strip');
  if (!el) {
    el = document.createElement('div');
    el.className = 'scene-strip';
    ['pointerdown', 'wheel', 'dblclick', 'contextmenu'].forEach((ev) => el.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' }));
    host.appendChild(el);
  }
  return el;
}

function render() {
  const el = strip();
  if (!el) return;
  el.hidden = !open;
  if (!open) return;
  const { list, current } = info();
  el.innerHTML = `<div class="ss-head"><b>${icon('clapperboard', 'sm')} Cenas</b><small>${list.length ? 'clique para trocar • a cena atual é guardada antes' : 'guarde a mesa como cena para trocar depois com um clique'}</small><span class="spacer"></span><button type="button" class="ss-x" data-a="close" title="Fechar">${icon('x', 'sm')}</button></div>
    <div class="ss-list">
      ${list.map((s, i) => `<div class="ss-card ${s.id === current ? 'on' : ''}" data-id="${esc(s.id)}" title="${s.id === current ? 'Na mesa agora' : `Trocar para "${esc(s.name)}"`}">
        <div class="ss-thumb" style="${s.thumb ? `background-image:url('${esc(s.thumb)}')` : ''}">${s.thumb ? '' : icon('image', 'sm')}${s.id === current ? '<span class="ss-now">Na mesa</span>' : ''}</div>
        <div class="ss-meta"><b>${esc(s.name || `Cena ${i + 1}`)}</b><small>${s.tokens} token(s)${s.layers > 1 ? ` • ${s.layers} camadas` : ''}</small></div>
        <button type="button" class="ss-more" data-more="${esc(s.id)}" title="Opções da cena">${icon('ellipsis', 'sm')}</button></div>`).join('')}
      <button type="button" class="ss-add" data-a="save">${icon('plus', 'sm')}<span>${current ? 'Guardar como cena nova' : 'Guardar a mesa como cena'}</span></button>
      <button type="button" class="ss-add" data-a="blank">${icon('image', 'sm')}<span>Cena vazia</span></button>
    </div>`;
  el.querySelector('[data-a=close]').onclick = () => toggleScenes(document.getElementById('railScenes'));
  el.querySelector('[data-a=save]').onclick = saveNew;
  el.querySelector('[data-a=blank]').onclick = () => {
    deps.emit('scene:load', { blank: true });
  };
  el.querySelectorAll('.ss-card').forEach((c) => {
    c.onclick = (e) => {
      if (e.target.closest('[data-more]')) return;
      if (c.dataset.id !== info().current) deps.emit('scene:load', { id: c.dataset.id });
    };
    c.oncontextmenu = (e) => {
      e.preventDefault();
      menu(c.dataset.id, e);
    };
  });
  el.querySelectorAll('[data-more]').forEach((b) => (b.onclick = (e) => {
    const r = b.getBoundingClientRect();
    menu(b.dataset.more, { clientX: r.left, clientY: r.top - 4 });
  }));
}

async function saveNew() {
  const v = await formDialog({ title: 'Guardar a mesa como cena', fields: [{ key: 'name', label: 'Nome da cena', wide: true }], values: { name: '' } });
  if (!v) return;
  deps.emit('scene:save', { name: v.name || '' });
  toast('Cena guardada');
}

function menu(id, e) {
  const { list, current } = info();
  const s = list.find((x) => x.id === id);
  if (!s) return;
  const i = list.indexOf(s);
  deps.contextMenu(e.clientX, e.clientY, [
    ...(id !== current ? [['clapperboard', 'Trocar para esta cena', () => deps.emit('scene:load', { id })]] : []),
    ['pencil', 'Renomear', async () => {
      const v = await formDialog({ title: 'Renomear cena', fields: [{ key: 'name', label: 'Nome', wide: true }], values: { name: s.name } });
      if (v && v.name) deps.emit('scene:rename', { id, name: v.name });
    }],
    ...(id === current ? [['refresh-cw', 'Guardar agora (a mesa como está)', () => {
      deps.emit('scene:save', { id });
      toast('Cena atualizada');
    }]] : []),
    ...(i > 0 ? [['chevron-left', 'Mover para a esquerda', () => deps.emit('scene:move', { id, dir: -1 })]] : []),
    ...(i < list.length - 1 ? [['chevron-right', 'Mover para a direita', () => deps.emit('scene:move', { id, dir: 1 })]] : []),
    '-',
    ['trash-2', 'Excluir a cena', async () => {
      if (await confirmDialog(`Excluir a cena "${s.name}"? ${id === current ? 'A mesa continua como está, só deixa de ser guardada nesta cena.' : 'O que estava guardado nela se perde.'}`)) deps.emit('scene:delete', { id });
    }]
  ]);
}
