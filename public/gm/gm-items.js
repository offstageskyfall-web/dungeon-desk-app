// Itens mágicos: lista com busca e filtros (categoria, raridade, sintonização) e ficha do item.
// Mecânicas do SRD (server/data/packs/srd-items.json) e do conteúdo importado; descrições escritas com palavras próprias.
import { $, $$, esc, toast, icon } from '/shared/util.js';
import { loadCompendium } from '/shared/sheet.js';
import { ctx } from './gm.js';
import { RARITIES } from './gm-ref-data.js';

export const RARITY_ORDER = ['comum', 'incomum', 'raro', 'muito raro', 'lendário', 'artefato'];
export const RARITY_LABEL = { comum: 'Comum', incomum: 'Incomum', raro: 'Raro', 'muito raro': 'Muito raro', 'lendário': 'Lendário', artefato: 'Artefato' };
const CATS = ['Arma', 'Armadura', 'Anel', 'Bastão', 'Cajado', 'Varinha', 'Poção', 'Pergaminho', 'Item maravilhoso'];

const F = { q: '', cat: '', rar: '', att: '' };
let sel = null;

export async function allItems() {
  const c = await loadCompendium();
  return c.magicItems || [];
}

const rarClass = (r) => 'rar-' + String(r).replace(/\s+/g, '-').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const rarityTags = (it) => it.rarity.map((r) => `<span class="tag rar ${rarClass(r)}">${esc(RARITY_LABEL[r] || r)}</span>`).join(' ');

export function itemTypeLine(it) {
  const sub = it.subtype ? ` (${it.subtype})` : '';
  const att = it.attunement ? `, requer sintonização${typeof it.attunement === 'string' ? ' (' + it.attunement + ')' : ''}` : '';
  return `${it.category}${sub}, ${(it.rarityText || '').toLowerCase()}${att}`;
}

// Descrição: cada linha vira um parágrafo; "Rótulo: texto" ganha o rótulo em negrito.
export function itemDescHTML(desc) {
  return String(desc || '')
    .split('\n')
    .map((p) => {
      const m = /^([^:.]{2,48}):\s(.*)$/.exec(p);
      return m && !/\d/.test(m[1]) ? `<p><b>${esc(m[1])}:</b> ${esc(m[2])}</p>` : `<p>${esc(p)}</p>`;
    })
    .join('');
}

// sem preço próprio: a faixa de cada raridade do item
const priceRange = (it) => it.rarity.map((r) => RARITIES.find((x) => x.id === r)).filter(Boolean).map((r) => (it.rarity.length > 1 ? `${r.name}: ${r.price}` : r.price)).join(' • ') || 'Sem preço';

export function itemCardHTML(it, { actions = true } = {}) {
  const tags = [];
  if (it.attunement) tags.push(`<span class="tag red">Sintonização</span>`);
  if (it.sentient) tags.push(`<span class="tag">Inteligente</span>`);
  if (it.artifact) tags.push(`<span class="tag">Artefato</span>`);
  const price = it.prices
    ? `<table class="ref-table item-prices"><tbody>${it.prices.map(([l, p]) => `<tr><td>${esc(l)}</td><td>${esc(p)}</td></tr>`).join('')}</tbody></table>`
    : `<b>${esc(it.price || priceRange(it))}</b>`;
  return `<div class="card spell-card item-card"><div class="spell-head"><h2 style="margin:0">${esc(it.name)}</h2><span class="spacer"></span>
      ${actions ? `<button class="btn small" data-a="chat" title="Mostra o item a todos na mesa">${icon('send', 'sm')} Enviar ao chat</button>` : ''}</div>
    <p class="muted" style="margin:2px 0 0"><i>${esc(itemTypeLine(it))}</i></p>
    <div class="spell-tags" style="margin-top:8px">${rarityTags(it)} ${tags.join(' ')}</div>
    <div class="notes item-desc">${itemDescHTML(it.desc)}</div>
    <div class="item-price"><span>Preço sugerido</span>${price}</div>
    <p class="src-line">${it.source ? `Fonte: ${esc(it.source)}${it.pack === 'srd' ? ' (CC-BY-4.0), em palavras próprias' : ''}` : ''}</p></div>`;
}

export function sendItemToChat(it) {
  if (!ctx.session) return toast('Sem conexão com a mesa', 'error');
  ctx.session.socket.emit('chat:send', { text: `${it.name} — ${itemTypeLine(it)}\n${it.desc}` });
  toast('Item enviado ao chat');
}

function matches(it) {
  if (F.q && !(it.name + ' ' + it.desc).toLowerCase().includes(F.q.toLowerCase())) return false;
  if (F.cat && it.category !== F.cat) return false;
  if (F.rar && !it.rarity.includes(F.rar)) return false;
  if (F.att === 'sim' && !it.attunement) return false;
  if (F.att === 'nao' && it.attunement) return false;
  return true;
}
const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;

export async function itemsView(el) {
  const all = await allItems();
  el.innerHTML = `<div class="view-head"><h2>${icon('gem')} Itens mágicos</h2><input type="search" id="q" placeholder="Buscar nome ou texto..." value="${esc(F.q)}"><span class="tag" id="count"></span></div>
    <div class="spell-filters">
      <select data-f="cat"><option value="">Categoria</option>${CATS.map((c) => opt(c, c, F.cat)).join('')}</select>
      <select data-f="rar"><option value="">Raridade</option>${RARITY_ORDER.map((r) => opt(r, RARITY_LABEL[r], F.rar)).join('')}</select>
      <select data-f="att"><option value="">Sintonização</option>${opt('sim', 'Requer sintonização', F.att)}${opt('nao', 'Sem sintonização', F.att)}</select>
      <button class="btn small ghost" id="clr">${icon('x', 'sm')} Limpar</button>
    </div>
    <div class="split"><div class="list" id="list"></div><div id="detail"></div></div>`;

  const minRar = (it) => RARITY_ORDER.indexOf(it.rarity[0]);
  const draw = () => {
    const list = all.filter(matches).sort((a, b) => minRar(a) - minRar(b) || a.name.localeCompare(b.name));
    $('#count').textContent = `${list.length} ite${list.length === 1 ? 'm' : 'ns'}`;
    let last = null;
    $('#list').innerHTML =
      list
        .map((it) => {
          const r = it.rarity[0];
          const head = r !== last ? `<div class="li-group">${esc(RARITY_LABEL[r])}${r === 'artefato' ? 's' : ''}</div>` : '';
          last = r;
          return `${head}<div class="li ${sel === it.id ? 'sel' : ''}" data-id="${esc(it.id)}">${esc(it.name)}${it.attunement ? '<small title="Requer sintonização">S</small>' : ''}</div>`;
        })
        .join('') || '<div class="empty">Nenhum item com esses filtros.</div>';
    $$('#list .li').forEach((li) => (li.onclick = () => {
      sel = li.dataset.id;
      draw();
    }));
    const it = all.find((x) => x.id === sel);
    $('#detail').innerHTML = it ? itemCardHTML(it) : '<div class="empty">Selecione um item.</div>';
    if (it) $('#detail [data-a=chat]').onclick = () => sendItemToChat(it);
  };
  $('#q').oninput = (e) => {
    F.q = e.target.value;
    draw();
  };
  $$('.spell-filters [data-f]', el).forEach((c) => (c.onchange = () => {
    F[c.dataset.f] = c.value;
    draw();
  }));
  $('#clr').onclick = () => {
    Object.assign(F, { q: '', cat: '', rar: '', att: '' });
    itemsView(el);
  };
  draw();
}

// Abre a ficha de um item em qualquer tela (usado pelo rolador de tesouro)
export function openItem(id) {
  sel = id;
  ctx.go('items');
}
