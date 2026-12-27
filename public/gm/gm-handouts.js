// Folhetos (handouts): cartas, pistas, mapas e imagens que o Mestre mostra a todos ou só a alguns personagens.
// Quem recebe vê na hora (janela) e guarda na lista "Folhetos" da página inicial.
import { $, $$, esc, md, toast, confirmDialog, icon, formDialog } from '/shared/util.js';
import { ctx } from './gm.js';

const audience = (h, chars) => {
  if (h.shownTo === 'all') return `${icon('eye', 'sm')} todos veem`;
  if (Array.isArray(h.shownTo) && h.shownTo.length) return `${icon('eye', 'sm')} ${h.shownTo.map((id) => (chars.find((c) => c.id === id) || {}).name).filter(Boolean).join(', ') || h.shownTo.length + ' personagem(ns)'}`;
  return `${icon('eye-off', 'sm')} ninguém viu ainda`;
};

export async function handoutsView(el) {
  const [list, chars] = await Promise.all([ctx.api.list('handouts', ctx.campaign.id), ctx.api.list('characters', ctx.campaign.id)]);
  list.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  el.innerHTML = `<div class="view-head"><h2>${icon('sticker')} Folhetos</h2><input type="search" placeholder="Buscar..." id="q"><span class="spacer"></span>
      <button class="btn primary" id="add">${icon('plus', 'sm')} Novo folheto</button></div>
    <p class="loc-tab-info">${icon('info', 'sm')}<span>Cartas, pistas, ilustrações e documentos. Use <b>Mostrar</b> para entregar a todos ou só a alguns personagens: aparece na hora para eles e fica guardado na página inicial.</span></p>
    <div class="grid-cards" id="cards"></div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    const f = list.filter((h) => !q || JSON.stringify(h).toLowerCase().includes(q));
    $('#cards').innerHTML = f.length
      ? f.map((h) => `<div class="card item-card ho-card" data-id="${esc(h.id)}">${(h.images || []).length ? `<div class="loc-card-img" style="background-image:url('${esc(h.images[0].url)}')"></div>` : ''}
          <div class="title"><b>${esc(h.title || 'Folheto')}</b></div><div class="sub">${audience(h, chars)}</div><div class="body">${esc((h.text || '').slice(0, 160))}</div>
          <div class="row ho-act"><button class="btn small primary" data-show="${esc(h.id)}">${icon('send', 'sm')} Mostrar</button>${h.shownTo ? `<button class="btn small" data-hide="${esc(h.id)}" title="Tira da lista dos jogadores">${icon('eye-off', 'sm')} Recolher</button>` : ''}<span class="spacer"></span><button class="btn small ghost" data-edit="${esc(h.id)}">${icon('pencil', 'sm')}</button></div></div>`).join('')
      : `<div class="empty" style="grid-column:1/-1">${icon('sticker', 'xl')}<p>Nenhum folheto ainda. Crie cartas, pistas e imagens para entregar aos jogadores.</p></div>`;
    $$('[data-edit]', el).forEach((b) => (b.onclick = () => edit(list.find((h) => h.id === b.dataset.edit))));
    $$('[data-show]', el).forEach((b) => (b.onclick = () => show(list.find((h) => h.id === b.dataset.show), chars)));
    $$('[data-hide]', el).forEach((b) => (b.onclick = async () => {
      const h = list.find((x) => x.id === b.dataset.hide);
      ctx.session && ctx.session.socket.emit('handout:hide', { id: h.id });
      h.shownTo = null;
      draw();
      toast('Folheto recolhido');
    }));
  };
  $('#q').oninput = draw;
  $('#add').onclick = () => edit({ campaignId: ctx.campaign.id });
  draw();
}

async function edit(h) {
  const upload = async (dataUrl) => (await ctx.api.upload(dataUrl)).url;
  const extra = h.id ? [{ label: 'Excluir', cls: 'danger', action: 'delete' }] : [];
  const v = await formDialog({
    title: h.id ? 'Editar folheto' : 'Novo folheto',
    fields: [
      { key: 'title', label: 'Título (ex.: Carta do Barão, Mapa rasgado)', wide: true },
      { key: 'text', label: 'Texto que os jogadores leem (aceita **negrito** e listas)', type: 'textarea', wide: true, rows: 8 },
      { key: 'images', label: 'Imagens', type: 'images', wide: true, upload, hint: 'Ilustrações, mapas, a própria carta escaneada...' }
    ],
    values: h,
    extraButtons: extra
  });
  if (!v) return;
  if (v.__action === 'delete') {
    if (await confirmDialog(`Excluir o folheto "${h.title || 'Folheto'}"?`)) {
      await ctx.api.del('handouts', h.id);
      ctx.rerender();
    }
    return;
  }
  delete v.__action;
  await ctx.api.save('handouts', Object.assign({}, h, v, { campaignId: ctx.campaign.id }));
  ctx.rerender();
}

async function show(h, chars) {
  if (!ctx.session) return toast('Abra a mesa (sessão) para os jogadores receberem', 'error');
  const v = await formDialog({
    title: `Mostrar "${h.title || 'Folheto'}"`,
    fields: [{ key: 'to', label: 'Para quem? (nenhum marcado = todos os jogadores)', type: 'checks', wide: true, options: chars.map((c) => [c.id, c.name, [c.race, c.cls].filter(Boolean).join(' • ')]), empty: 'Nenhum personagem na campanha: vai para todos.' }],
    values: { to: Array.isArray(h.shownTo) ? h.shownTo : [] },
    submitLabel: 'Mostrar agora'
  });
  if (!v) return;
  ctx.session.socket.emit('handout:show', { id: h.id, to: v.to.length ? v.to : null });
  toast(v.to.length ? `Folheto entregue a ${v.to.length} personagem(ns)` : 'Folheto mostrado a todos');
  setTimeout(() => ctx.rerender(), 300);
}

// Janela do folheto (usada também na tela do jogador)
export function handoutHTML(h) {
  return `<h2 class="ho-title">${esc(h.title || 'Folheto')}</h2>${(h.images || []).map((im) => `<img class="ho-img" src="${esc(im.url)}" alt="">`).join('')}${h.text ? `<div class="ho-text notes">${md(h.text)}</div>` : ''}`;
}
