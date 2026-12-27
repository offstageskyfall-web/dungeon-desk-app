// Página "Cenas" do menu lateral: cada cena guardada na mesa virtual (mapa, tokens, paredes, sons, névoa, clima)
// aparece aqui como um cartão próprio, para abrir na mesa, renomear, atualizar ou excluir.
// São as mesmas cenas da faixa de cenas da mesa (guardadas no servidor, uma lista por campanha).
import { esc, icon, toast, formDialog, confirmDialog } from '/shared/util.js';
import { ctx } from './gm.js';

const info = () => (ctx.session && ctx.session.state.scenes) || { list: [], current: null };
const emit = (ev, data) => ctx.session && ctx.session.socket.emit(ev, data);

function bind() {
  const sock = ctx.session && ctx.session.socket;
  if (!sock || sock.__scenesView) return;
  sock.__scenesView = true;
  sock.on('scenes', (s) => {
    ctx.session.state.scenes = s;
    if (ctx.view === 'scenes' && ctx.scenesEl) render(ctx.scenesEl);
  });
}

export async function scenesView(el) {
  bind();
  ctx.scenesEl = el;
  render(el);
}

function render(el) {
  const { list, current } = info();
  el.innerHTML = `<div class="view-head"><h2>${icon('clapperboard')} Cenas</h2><span class="tag">${list.length} cena(s)</span><span class="spacer"></span>
      <button class="btn" id="scBlank" title="Limpa a mesa virtual (a mesa atual é guardada antes na cena dela)">${icon('image', 'sm')} Cena vazia na mesa</button>
      <button class="btn primary" id="scSave" title="Guarda a mesa virtual como está agora numa cena nova">${icon('plus', 'sm')} Guardar a mesa como cena</button></div>
    <p class="muted small" style="margin:-4px 0 14px">Cada cena guarda a mesa inteira: mapas e camadas, tokens, paredes, desenhos, sons, névoa e clima. Abrir uma cena guarda antes a que está na mesa, e os jogadores vão junto.</p>
    <div class="grid-cards">${list.length ? list.map((s, i) => card(s, i, s.id === current)).join('') : `<div class="empty" style="grid-column:1/-1">Nenhuma cena ainda. Monte a mesa virtual e use "Guardar a mesa como cena" (aqui ou na faixa de cenas da mesa).</div>`}</div>`;
  el.querySelector('#scSave').onclick = async () => {
    const v = await formDialog({ title: 'Guardar a mesa como cena', fields: [{ key: 'name', label: 'Nome da cena', wide: true }], values: { name: '' } });
    if (!v) return;
    emit('scene:save', { name: v.name || '' });
    toast('Cena guardada');
  };
  el.querySelector('#scBlank').onclick = () => {
    emit('scene:load', { blank: true });
    toast('Mesa virtual vazia');
  };
  el.querySelectorAll('[data-sc]').forEach((c) => {
    const id = c.dataset.sc;
    const s = list.find((x) => x.id === id);
    const act = (a, fn) => {
      const b = c.querySelector(`[data-a=${a}]`);
      if (b) b.onclick = (e) => {
        e.stopPropagation();
        fn();
      };
    };
    act('open', () => {
      if (id !== info().current) emit('scene:load', { id });
      document.querySelector('.nav a[data-view="table"]').click();
    });
    act('rename', async () => {
      const v = await formDialog({ title: 'Renomear cena', fields: [{ key: 'name', label: 'Nome', wide: true }], values: { name: s.name } });
      if (v && v.name) emit('scene:rename', { id, name: v.name });
    });
    act('update', () => {
      emit('scene:save', { id });
      toast('Cena atualizada com a mesa atual');
    });
    act('left', () => emit('scene:move', { id, dir: -1 }));
    act('right', () => emit('scene:move', { id, dir: 1 }));
    act('del', async () => {
      if (await confirmDialog(`Excluir a cena "${s.name}"? ${id === info().current ? 'A mesa continua como está, só deixa de ser guardada nesta cena.' : 'O que estava guardado nela se perde.'}`)) emit('scene:delete', { id });
    });
  });
}

function card(s, i, on) {
  const n = info().list.length;
  return `<div class="card item-card scene-card ${on ? 'on' : ''}" data-sc="${esc(s.id)}">
    <div class="loc-card-img ${s.thumb ? '' : 'empty-map'}" style="${s.thumb ? `background-image:url('${esc(s.thumb)}')` : ''}">${s.thumb ? '' : icon('clapperboard', 'lg')}${on ? '<span class="sc-now">Na mesa</span>' : ''}</div>
    <h3>${esc(s.name || `Cena ${i + 1}`)}</h3>
    <div class="muted small">${s.tokens} token(s)${s.layers > 1 ? ` • ${s.layers} camadas` : ''}</div>
    <div class="sc-acts">
      <button type="button" class="btn small primary" data-a="open">${icon(on ? 'compass' : 'play', 'sm')} ${on ? 'Ver na mesa' : 'Abrir na mesa'}</button>
      <span class="spacer"></span>
      ${on ? `<button type="button" class="btn small ghost" data-a="update" title="Guardar agora: a cena passa a ser a mesa como está">${icon('refresh-cw', 'sm')}</button>` : ''}
      ${i > 0 ? `<button type="button" class="btn small ghost" data-a="left" title="Mover para antes">${icon('chevron-left', 'sm')}</button>` : ''}
      ${i < n - 1 ? `<button type="button" class="btn small ghost" data-a="right" title="Mover para depois">${icon('chevron-right', 'sm')}</button>` : ''}
      <button type="button" class="btn small ghost" data-a="rename" title="Renomear">${icon('pencil', 'sm')}</button>
      <button type="button" class="btn small ghost danger" data-a="del" title="Excluir a cena">${icon('trash-2', 'sm')}</button>
    </div></div>`;
}
