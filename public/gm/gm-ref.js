// Menus "Regras" e "Tabelas" do Mestre, rolador de tesouro e os 3 blocos de apoio do lado direito.
import { $, $$, esc, md, toast, icon, confirmDialog } from '/shared/util.js';
import { loadCompendium } from '/shared/sheet.js';
import { rollHTML, rollBonus } from '/shared/rollify.js';
import { RULES, PRICES, RARITIES, SCROLLS, GEMS, ART, INDIVIDUAL, COIN_RATE } from './gm-ref-data.js';
import { MAGIC_TABLES, HOARDS } from './gm-treasure-data.js';
import { allItems, itemCardHTML, sendItemToChat, openItem, RARITY_LABEL, RARITY_ORDER } from './gm-items.js';
import { statblockHTML, allMonsters, editMonster } from './gm-compendium.js';
import { ambienceBlock } from './gm-ambience.js';
import { initiativeBlock, encountersBlock } from './gm-combat.js';
import { fogBlock } from './gm-table.js';

let ctx = null;
export function initRef(context) {
  ctx = context;
}

const fmtN = (n) => n.toLocaleString('pt-BR');
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const roll = (expr) => {
  const m = /^(.+?)([+-]\d+)?$/.exec(expr);
  const base = window.Dice.roll(m[1]).total + Number(m[2] || 0);
  return Math.max(0, base);
};
const tableHTML = ({ head, rows }) => `<table class="ref-table"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
  .map((r) => (r.length === 1 ? `<tr><td colspan="${head.length}" class="ref-sub" style="margin:0;padding:8px 10px 4px">${esc(r[0])}</td></tr>` : `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`))
  .join('')}</tbody></table>`;

const ruleItemHTML = ([name, lines]) => `<div class="ref-item"><b>${esc(name)}</b>${lines.length === 1 ? `<div>${esc(lines[0])}</div>` : `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`}</div>`;

// Índice lateral + seções roláveis
// As seções só são montadas quando chegam perto da tela (ou ao usar o índice ou a busca): as Tabelas têm
// milhares de linhas e montar tudo de uma vez travava a abertura em computadores mais fracos.
// onRender(sec): chamado quando uma seção é montada (para ligar os botões dela).
function refLayout(el, title, iconName, sections, onRender) {
  el.innerHTML = `<div class="view-head"><h2>${icon(iconName)} ${title}</h2><input type="search" placeholder="Buscar..." id="refQ"></div>
    <div class="ref-layout"><nav class="ref-toc">${sections.map((s) => `<a data-sec="${s.id}">${esc(s.title)}</a>`).join('')}</nav><div id="refBody">${sections.map((s) => `<section class="ref-sec lazy" id="sec-${s.id}"><h3>${esc(s.title)}</h3></section>`).join('')}</div></div>`;
  const secEl = (s) => el.querySelector('#sec-' + s.id);
  const fill = (s) => {
    const sec = secEl(s);
    if (!sec || !sec.classList.contains('lazy')) return;
    sec.classList.remove('lazy');
    sec.innerHTML = typeof s.html === 'function' ? s.html() : s.html;
    if (onRender) onRender(sec);
  };
  const obs = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    obs.unobserve(e.target);
    const s = sections.find((x) => 'sec-' + x.id === e.target.id);
    if (s) fill(s);
  }), { rootMargin: '900px 0px' });
  fill(sections[0]);
  sections.slice(1).forEach((s) => obs.observe(secEl(s)));
  const fillAll = (upTo = sections.length) => sections.slice(0, upTo).forEach(fill);
  $$('.ref-toc a', el).forEach((a) => (a.onclick = () => {
    $$('.ref-toc a', el).forEach((x) => x.classList.toggle('sel', x === a));
    // monta as seções de antes para a posição de destino não mudar depois da rolagem
    fillAll(sections.findIndex((s) => s.id === a.dataset.sec) + 1);
    $('#sec-' + a.dataset.sec).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  $('#refQ').oninput = (e) => {
    fillAll();
    const q = e.target.value.trim().toLowerCase();
    $$('.ref-item, .ref-table tbody tr', el).forEach((it) => (it.hidden = !!q && !it.textContent.toLowerCase().includes(q)));
    $$('.ref-sec', el).forEach((s) => (s.hidden = !!q && !$$('.ref-item:not([hidden]), .ref-table tbody tr:not([hidden])', s).length));
  };
}

// ---------------- Regras ----------------
export function rulesView(el) {
  refLayout(el, 'Regras', 'scale', RULES.map((s) => ({ id: s.id, title: s.title, html: `<h3>${esc(s.title)}</h3><div class="ref-grid">${s.items.map(ruleItemHTML).join('')}</div>` })));
}

// ---------------- Tesouro ----------------
// Tabelas de tesouro: individual, pilhas por ND e tabelas de itens mágicos.
let ITEMS = [];
const itemById = (id) => ITEMS.find((i) => i.id === id);
const range = (rows, i, w = 2) => {
  const lo = (i ? rows[i - 1][0] : 0) + 1;
  const hi = rows[i][0];
  const f = (n) => (n === 100 ? '00' : String(n).padStart(w, '0'));
  return lo === hi ? f(hi) : `${f(lo)}–${f(hi)}`;
};

// O app usa só peças de ouro: as moedas das tabelas são convertidas (1 po = 10 pp = 100 pc; 1 pe = 0,5 po; 1 pl = 10 po)
const fmtPO = (v) => (Math.round(v * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const poMult = (mult, coin) => mult * COIN_RATE[coin];
const coinExpr = ([d, m, c]) => {
  const k = poMult(m, c);
  return k === 1 ? `${d} po` : k > 1 ? `${d} × ${fmtN(k)} po` : `${d} ÷ ${fmtN(Math.round(1 / k))} po`;
};
function coinsText(parts) {
  const total = parts.reduce((s, [dice, mult, coin]) => s + roll(dice) * poMult(mult, coin), 0);
  return [`${fmtPO(total)} po`];
}
function rollIndividual(t) {
  const d = roll('1d100');
  const row = t.rows.find(([max]) => d <= max);
  return { title: t.title, lines: [`d100 = ${d}`, ...coinsText(row[1])] };
}
// Uma rolagem numa tabela de itens mágicos (resolve sub-tabelas como a das estátuas e a de armaduras)
function rollMagicTable(letter) {
  const d = roll('1d100');
  let row = MAGIC_TABLES[letter].find(([max]) => d <= max);
  let label = row[1];
  let id = row[2];
  if (row[3]) {
    const s = roll(row[3].die);
    const sub = row[3].rows.find(([max]) => s <= max);
    label = sub[1];
    id = sub[2];
  }
  return { text: `Tabela ${letter} (d100 = ${d}): ${label}`, id };
}
function valuablesLine([dice, kind, value]) {
  const n = roll(dice);
  const list = kind === 'gem' ? GEMS[value] : ART[value];
  const counts = {};
  for (let i = 0; i < n; i++) {
    const nm = pick(list);
    counts[nm] = (counts[nm] || 0) + 1;
  }
  return `${n} ${kind === 'gem' ? (n === 1 ? 'gema' : 'gemas') : n === 1 ? 'objeto de arte' : 'objetos de arte'} de ${fmtN(value)} po (total ${fmtN(n * value)} po): ${Object.entries(counts).map(([k, c]) => (c > 1 ? `${c}× ${k}` : k)).join(', ')}`;
}
function rollHoard(t) {
  const lines = coinsText(t.coins);
  const d = roll('1d100');
  const [, val, mag] = t.rows.find(([max]) => d <= max);
  lines.unshift(`d100 = ${d}`);
  if (val) lines.push(valuablesLine(val));
  let n = 0;
  for (const [dice, letter] of mag) {
    const times = dice === '1' ? 1 : roll(dice);
    for (let i = 0; i < times; i++, n++) lines.push(rollMagicTable(letter));
  }
  if (!val && !n) lines.push('Só as peças de ouro');
  else if (!n) lines.push('Nenhum item mágico');
  return { title: t.title, lines };
}
export function randomItem(rarity) {
  const pool = ITEMS.filter((i) => i.rarity.includes(rarity) && !i.artifact && !i.sentient);
  const it = pick(pool);
  if (!it) return 'Nenhum item desta raridade no compêndio';
  return { text: `${it.name} (${RARITY_LABEL[rarity].toLowerCase()}${it.attunement ? ', sintonização' : ''})`, id: it.id };
}

const lineText = (l) => (typeof l === 'string' ? l : l.text);
function lootBox(host, res, again) {
  host.innerHTML = `<div class="loot-out"><h4>${icon('coins', 'sm')} ${esc(res.title)}</h4><ul>${res.lines
    .map((l) => (typeof l === 'string' || !l.id ? `<li>${esc(lineText(l))}</li>` : `<li>${esc(l.text)} <a class="item-link" data-item-id="${esc(l.id)}">ver item</a></li>`))
    .join('')}</ul>
    <div class="row"><button class="btn small" data-a="again">${icon('refresh-cw', 'sm')} Rolar de novo</button><button class="btn small" data-a="chat">${icon('send', 'sm')} Enviar ao chat</button>
    <button class="btn small" data-a="gm" title="Só você vê">${icon('lock', 'sm')} Só para mim</button><button class="btn small ghost" data-a="x">${icon('x', 'sm')}</button></div></div>`;
  const send = (toGM) => {
    if (!ctx.session) return toast('Sem conexão com a mesa', 'error');
    ctx.session.socket.emit('chat:send', { text: `${res.title}\n• ${res.lines.map(lineText).join('\n• ')}`, toGM });
    toast(toGM ? 'Enviado só para você' : 'Enviado ao chat');
  };
  host.querySelector('[data-a=again]').onclick = again;
  host.querySelector('[data-a=chat]').onclick = () => send(false);
  host.querySelector('[data-a=gm]').onclick = () => send(true);
  host.querySelector('[data-a=x]').onclick = () => (host.innerHTML = '');
  bindItemLinks(host);
}

// Clique num item abre um painel com a ficha dele
function bindItemLinks(root) {
  $$('[data-item-id]', root).forEach((a) => (a.onclick = (e) => {
    e.preventDefault();
    const it = itemById(a.dataset.itemId);
    if (it) showItemPopup(it);
  }));
}
function showItemPopup(it) {
  document.querySelector('.item-pop')?.remove();
  const pop = document.createElement('div');
  pop.className = 'item-pop';
  pop.innerHTML = `<div class="item-pop-box">${itemCardHTML(it)}<div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn small" data-a="open">${icon('gem', 'sm')} Abrir em Itens mágicos</button><button class="btn small primary" data-a="close">Fechar</button></div></div>`;
  document.body.appendChild(pop);
  const close = () => pop.remove();
  pop.onclick = (e) => e.target === pop && close();
  pop.querySelector('[data-a=close]').onclick = close;
  pop.querySelector('[data-a=open]').onclick = () => {
    close();
    openItem(it.id);
  };
  pop.querySelector('[data-a=chat]').onclick = () => sendItemToChat(it);
}

const rollBtn = (id, label = 'Rolar loot') => `<button class="btn primary small" data-roll="${id}">${icon('dices', 'sm')} ${label}</button>`;
const itemCell = (label, id) => (id ? `<a class="item-link" data-item-id="${esc(id)}">${esc(label)}</a>` : esc(label));

// ---------------- Tabelas ----------------
export async function tablesView(el) {
  ITEMS = await allItems();
  const indTable = (t) => `<table class="ref-table"><thead><tr><th>d100</th><th>Peças de ouro</th></tr></thead><tbody>${t.rows
    .map(([max, parts], i) => `<tr><td>${range(t.rows, i)}</td><td>${parts.map(coinExpr).join(' + ')}</td></tr>`)
    .join('')}</tbody></table>`;
  const valText = (v) => (v ? `${v[0]} ${v[1] === 'gem' ? 'gemas' : 'objetos de arte'} de ${fmtN(v[2])} po` : '—');
  const magText = (m) => (m.length ? m.map(([d, l]) => `${d === '1' ? '1 vez' : d + ' vezes'} na tabela ${l}`).join(' e ') : '—');
  const hoardTable = (t) => `<p class="intro" style="margin:4px 0"><b>Peças de ouro:</b> ${t.coins.map(coinExpr).join(' + ')}</p>
    <table class="ref-table"><thead><tr><th>d100</th><th>Gemas ou objetos de arte</th><th>Itens mágicos</th></tr></thead><tbody>${t.rows
      .map((r, i) => `<tr><td>${range(t.rows, i)}</td><td>${valText(r[1])}</td><td>${magText(r[2])}</td></tr>`)
      .join('')}</tbody></table>`;
  const magicTable = (letter) => `<table class="ref-table"><thead><tr><th>d100</th><th>Item mágico</th></tr></thead><tbody>${MAGIC_TABLES[letter]
    .map((r, i) => `<tr><td>${range(MAGIC_TABLES[letter], i)}</td><td>${itemCell(r[1], r[2])}${r[3] ? `<div class="sub-roll">${r[3].rows.map((s, j) => `${range(r[3].rows, j, 1)}: ${itemCell(s[1].replace(/^.*\((.*)\)$/, '$1'), s[2])}`).join(' • ')}</div>` : ''}</td></tr>`)
    .join('')}</tbody></table>`;

  const priceOf = (it) => it.price || RARITIES.find((r) => r.id === it.rarity[0])?.price || '—';
  const magicHTML = `<h3>${icon('sparkles')} Itens mágicos</h3>
    <div class="ref-sub">Preço por raridade</div>${tableHTML({ head: ['Raridade', 'Faixa de preço', 'Nível sugerido do grupo'], rows: RARITIES.map((r) => [r.name, r.price, r.level]) })}
    <div class="ref-sub">Item aleatório ${RARITIES.map((r) => `<button class="btn small" data-item="${r.id}">${r.name}</button>`).join('')}</div><div id="itemOut"></div>
    <div class="ref-sub">Lista completa (${ITEMS.length} itens) — clique no nome para ver a ficha</div>
    <table class="ref-table"><thead><tr><th>Item</th><th>Categoria</th><th>Raridade</th><th>Sintonização</th><th>Preço sugerido</th></tr></thead><tbody>${RARITY_ORDER.flatMap((r) => {
      const group = ITEMS.filter((i) => i.rarity[0] === r).sort((a, b) => a.name.localeCompare(b.name));
      if (!group.length) return [];
      return [`<tr><td colspan="5" class="ref-sub" style="margin:0;padding:8px 10px 4px">${esc(RARITY_LABEL[r])}</td></tr>`,
        ...group.map((i) => `<tr><td>${itemCell(i.name, i.id)}</td><td>${esc(i.category)}</td><td>${esc(i.rarityText)}</td><td>${i.attunement ? 'Sim' : '—'}</td><td>${esc(priceOf(i))}</td></tr>`)];
    }).join('')}</tbody></table>`;

  const rewardsHTML = `<h3>${icon('coins')} Tabelas de recompensa</h3>
    <p class="intro">Clique em <b>Rolar loot</b> ao lado de cada título para sortear o tesouro. O app usa só peças de ouro (moedas de cobre, prata, electro e platina já vêm convertidas). As pilhas de tesouro rolam o ouro, os valiosos e os itens nas tabelas A–I; clique em <b>ver item</b> para abrir a ficha.</p>
    ${INDIVIDUAL.map((t) => `<div class="ref-sub">${esc(t.title)} ${rollBtn(t.id)}</div><div class="loot-host" id="out-${t.id}"></div>${indTable(t)}`).join('')}
    ${HOARDS.map((t) => `<div class="ref-sub">${esc(t.title)} ${rollBtn(t.id)}</div><div class="loot-host" id="out-${t.id}"></div>${hoardTable(t)}`).join('')}
    <div class="ref-sub">Gemas</div>${tableHTML({ head: ['Valor', 'Exemplos'], rows: Object.entries(GEMS).map(([v, l]) => [`${fmtN(Number(v))} po`, l.join(', ')]) })}
    <div class="ref-sub">Objetos de arte</div>${tableHTML({ head: ['Valor', 'Exemplos'], rows: Object.entries(ART).map(([v, l]) => [`${fmtN(Number(v))} po`, l.join('; ')]) })}`;
  const tablesHTML = `<h3>${icon('dices')} Tabelas de itens mágicos</h3>
    <p class="intro">As pilhas de tesouro indicam em qual tabela rolar.</p>
    ${Object.keys(MAGIC_TABLES).map((l, n) => `<div class="ref-sub">Tabela ${l} ${rollBtn('mt-' + n, 'Rolar item')}</div><div class="loot-host" id="out-mt-${n}"></div>${magicTable(l)}`).join('')}`;

  const all = [
    ...INDIVIDUAL.map((t) => [t.id, () => rollIndividual(t)]),
    ...HOARDS.map((t) => [t.id, () => rollHoard(t)]),
    ...Object.keys(MAGIC_TABLES).map((l, n) => ['mt-' + n, () => ({ title: `Tabela de itens mágicos ${l}`, lines: [rollMagicTable(l)] })])
  ];
  const bindSec = (sec) => {
    $$('[data-roll]', sec).forEach((b) => {
      const [id, fn] = all.find(([x]) => x === b.dataset.roll);
      const host = $('#out-' + id);
      const go = () => lootBox(host, fn(), go);
      b.onclick = go;
    });
    $$('[data-item]', sec).forEach((b) => {
      const go = () => lootBox($('#itemOut'), { title: 'Item mágico aleatório', lines: [randomItem(b.dataset.item)] }, go);
      b.onclick = go;
    });
    bindItemLinks(sec);
  };
  refLayout(el, 'Tabelas', 'table-2', [
    { id: 'recompensas', title: 'Recompensas', html: rewardsHTML },
    { id: 'tabelas-itens', title: 'Tabelas de itens', html: tablesHTML },
    { id: 'magicos', title: 'Itens mágicos', html: magicHTML },
    { id: 'armaduras', title: 'Armaduras', html: `<h3>${icon('shield')} Armaduras</h3>${tableHTML(PRICES.armor)}` },
    { id: 'armas', title: 'Armas', html: `<h3>${icon('sword')} Armas</h3>${tableHTML(PRICES.weapons)}` },
    { id: 'itens', title: 'Itens e equipamento', html: `<h3>${icon('house')} Itens e equipamento</h3>${tableHTML(PRICES.gear)}` },
    { id: 'servicos', title: 'Serviços e montarias', html: `<h3>${icon('users')} Serviços e montarias</h3>${tableHTML(PRICES.services)}` },
    { id: 'pergaminhos', title: 'Pergaminhos', html: `<h3>${icon('scroll-text')} Pergaminhos de magia</h3><p class="intro">Quem não tem a magia na sua lista precisa de um teste de atributo de conjuração (CD 10 + nível da magia) para usar um pergaminho de nível maior do que consegue conjurar.</p>${tableHTML(SCROLLS)}` }
  ], bindSec);
}

// ---------------- Blocos do lado direito ----------------
const BLOCK_TYPES = [
  { id: 'rules', label: 'Referências rápidas de regras', icon: 'scale' },
  { id: 'sheet', label: 'Ficha de personagem / NPC / monstro', icon: 'id-card' },
  { id: 'notes', label: 'Anotações da sessão', icon: 'pencil' },
  { id: 'chat', label: 'Chat e rolagens', icon: 'message-square' },
  { id: 'ambience', label: 'Sons de fundo (mixer)', icon: 'layers' },
  { id: 'initiative', label: 'Iniciativa', icon: 'swords' },
  { id: 'encounters', label: 'Encontros', icon: 'skull' },
  { id: 'fog', label: 'Visão e paredes', icon: 'cloud-fog' }
];

// Chat e rolagens dentro do bloco (aparece também na tela cheia). Espera a conexão com a mesa.
function chatBlock(body, b, update, host) {
  body.classList.add('rb-chat');
  const attach = () => {
    if (!body.isConnected) return;
    if (!ctx.session || !ctx.session.attachPanel) return setTimeout(attach, 400);
    host._detach = ctx.session.attachPanel(body);
  };
  attach();
}

async function itemsBlock(body, b, update) {
  const items = await allItems();
  body.innerHTML = `<input type="search" placeholder="Buscar item mágico..." value="${esc(b.q || '')}"><div class="rb-list" style="margin-top:6px"></div>`;
  const list = body.querySelector('.rb-list');
  const draw = () => {
    const q = (b.q || '').toLowerCase();
    const found = q ? items.filter((i) => (i.name + ' ' + i.desc).toLowerCase().includes(q)).slice(0, 40) : [];
    list.innerHTML = !q
      ? '<p class="muted">Digite o nome ou um trecho do efeito.</p>'
      : found.map((i) => `<details data-id="${esc(i.id)}"><summary>${esc(i.name)} <small class="muted">${esc(RARITY_LABEL[i.rarity[0]])}</small></summary><p class="muted" style="margin:4px 0"><i>${esc(i.category)}${i.attunement ? ', sintonização' : ''}</i></p><div class="item-desc">${i.desc.split('\n').map((p) => `<p>${esc(p)}</p>`).join('')}</div><p class="muted">Preço: ${esc(i.price || '—')}</p></details>`).join('') || '<p class="muted">Nada encontrado.</p>';
  };
  body.querySelector('input').oninput = (e) => {
    update({ q: e.target.value });
    draw();
  };
  draw();
}
const loadJSON = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
};
const saveJSON = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};
// ---------- Blocos flutuantes: qualquer bloco do apoio pode virar uma janela solta sobre o app ----------
const COLUMNS = []; // colunas do apoio (a 1ª recebe os blocos que voltam)
const FKEY = 'mdm.floatBlocks';
let floats = null; // [{ b, x, y, w, h }]
const saveFloats = () => saveJSON(FKEY, floats.map((f) => ({ b: f.b, x: f.x, y: f.y, w: f.w, h: f.h })));
let floatZ = 400;
function renderBlock(b, body, update, host) {
  const fn = { rules: rulesBlock, sheet: sheetBlock, chat: chatBlock, ambience: ambienceBlock, initiative: initiativeBlock, encounters: encountersBlock, fog: fogBlock, notes: notesBlock }[b.type];
  if (fn) fn(body, b, update, host);
}
function openFloat(b, pos) {
  const type = BLOCK_TYPES.find((x) => x.id === b.type);
  if (!type) return;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const f = Object.assign({ b, w: 360, h: 420, x: Math.round(W / 2 - 180), y: Math.round(H / 2 - 210) }, pos || {});
  // dentro da tela
  f.w = Math.max(240, Math.min(f.w, W - 20));
  f.h = Math.max(160, Math.min(f.h, H - 20));
  f.x = Math.max(4, Math.min(f.x, W - 80));
  f.y = Math.max(4, Math.min(f.y, H - 40));
  const el = document.createElement('div');
  el.className = 'rb-float';
  el.style.cssText = `left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px;z-index:${++floatZ}`;
  el.innerHTML = `<div class="rb-head rbf-head">${icon(type.icon, 'sm')} <span>${type.label}</span><span class="spacer"></span><button data-a="dock" title="Anexar de volta ao painel de apoio">${icon('panel-right-close', 'sm')}</button><button data-a="close" title="Fechar esta janela">${icon('x', 'sm')}</button></div><div class="rb-body"></div><div class="rbf-grip" title="Arraste para redimensionar"></div>`;
  document.body.appendChild(el);
  f.el = el;
  floats.push(f);
  saveFloats();
  const body = el.querySelector('.rb-body');
  renderBlock(b, body, (patch) => {
    Object.assign(b, patch);
    saveFloats();
  }, el);
  const front = () => (el.style.zIndex = ++floatZ);
  el.addEventListener('pointerdown', front, true);
  const remove = () => {
    if (el._detach) el._detach();
    el.remove();
    floats = floats.filter((x) => x !== f);
    saveFloats();
  };
  el.querySelector('[data-a=close]').onclick = remove;
  el.querySelector('[data-a=dock]').onclick = () => {
    const col = COLUMNS.find((c) => c.root.isConnected);
    if (!col || !col.addBlockOf(Object.assign({}, b))) return toast('O painel de apoio está cheio: feche um bloco antes', 'error');
    remove();
  };
  // arrastar pela barra de título / redimensionar pelo canto
  const drag = (handle, onMove) => handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {}
    const s = { x: e.clientX, y: e.clientY, fx: f.x, fy: f.y, fw: f.w, fh: f.h };
    const mv = (ev) => {
      onMove(ev.clientX - s.x, ev.clientY - s.y, s);
      el.style.left = f.x + 'px';
      el.style.top = f.y + 'px';
      el.style.width = f.w + 'px';
      el.style.height = f.h + 'px';
    };
    const up = () => {
      handle.removeEventListener('pointermove', mv);
      handle.removeEventListener('pointerup', up);
      saveFloats();
      window.dispatchEvent(new Event('resize'));
    };
    handle.addEventListener('pointermove', mv);
    handle.addEventListener('pointerup', up);
  });
  drag(el.querySelector('.rbf-head'), (dx, dy, s) => {
    f.x = Math.max(-f.w + 80, Math.min(window.innerWidth - 80, s.fx + dx));
    f.y = Math.max(0, Math.min(window.innerHeight - 30, s.fy + dy));
  });
  drag(el.querySelector('.rbf-grip'), (dx, dy, s) => {
    f.w = Math.max(240, s.fw + dx);
    f.h = Math.max(160, s.fh + dy);
  });
  return f;
}
function restoreFloats() {
  if (floats) return;
  floats = [];
  for (const f of loadJSON(FKEY) || []) if (f && f.b && f.b.type) openFloat(f.b, f);
}
// ficha/monstro nos blocos flutuantes acompanha as mudanças (igual aos da coluna)
function refreshFloats() {
  for (const f of floats || []) {
    if (f.b.type !== 'sheet') continue;
    const body = f.el.querySelector('.rb-body');
    body.innerHTML = '';
    renderBlock(f.b, body, (patch) => {
      Object.assign(f.b, patch);
      saveFloats();
    }, f.el);
  }
}

// Painel de apoio: cada coluna tem 3 blocos com alturas ajustáveis (arrastar as divisórias) e largura
// ajustável (borda esquerda). A 1ª coluna usa as chaves 'mdm.right*'; a 2ª coluna, 'mdm.right2*'.
// cfg: { id, widthVar, widthClass, addColumn (função; mostra "+ Coluna"), removeColumn (função; mostra "Remover coluna") }
export function initRightBlocks(root, cfg = {}) {
  const id = cfg.id || 'right';
  const BKEY = `mdm.${id}Blocks`;
  const SKEY = `mdm.${id}Sizes`;
  const WKEY = `mdm.${id}W`;
  const widthVar = cfg.widthVar || '--right-w-user';
  const widthClass = cfg.widthClass || 'custom-w';
  const saved = loadJSON(BKEY);
  // quantidade livre de blocos por coluna (1 a 6); antes eram sempre 3
  const MAX_BLOCKS = 6;
  const blocks = Array.isArray(saved) && saved.length >= 1 ? saved.slice(0, MAX_BLOCKS) : [null, null, null];
  const saveBlocks = (b) => saveJSON(BKEY, b);
  let sizes = loadJSON(SKEY);
  const okSizes = () => Array.isArray(sizes) && sizes.length === blocks.length && sizes.every((x) => x > 0);
  if (!okSizes()) sizes = blocks.map(() => 1);
  // proporções sempre com média 1: se a soma ficar abaixo de 1 (ex.: sobrou só um bloco pequeno),
  // a grade não preenche a coluna e sobra um vazio embaixo que não dá para aumentar
  const normalize = () => {
    sizes = sizes.map((x) => (x > 0 && Number.isFinite(x) ? x : 1));
    const sum = sizes.reduce((a, b) => a + b, 0) || 1;
    sizes = sizes.map((x) => (x * sizes.length) / sum);
  };
  const applySizes = () => {
    normalize();
    root.style.gridTemplateRows = sizes.map((s) => `minmax(0, ${s}fr)`).join(' 6px ') + ' auto';
  };
  const saveSizes = () => {
    try {
      localStorage.setItem(SKEY, JSON.stringify(sizes));
    } catch {}
  };
  // adiciona um bloco vazio no fim da coluna / remove um bloco (a coluna fica com pelo menos 1)
  function addBlock() {
    if (blocks.length >= MAX_BLOCKS) return;
    blocks.push(null);
    sizes.push(sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 1);
    saveBlocks(blocks);
    saveSizes();
    layout();
  }
  function removeBlock(i) {
    if (blocks.length <= 1) {
      blocks[0] = null;
      saveBlocks(blocks);
      return layout();
    }
    const host = root.querySelector(`[data-b="${i}"]`);
    if (host && host._detach) host._detach();
    blocks.splice(i, 1);
    sizes.splice(i, 1);
    saveBlocks(blocks);
    saveSizes();
    layout();
  }

  function layout() {
    root.querySelectorAll('.rblock').forEach((h) => h._detach && h._detach());
    root.innerHTML = `<div class="rb-wresize" title="Arraste para mudar a largura do painel"></div>` +
      blocks.map((_, i) => `<div class="rblock" data-b="${i}"></div>` + (i < blocks.length - 1 ? `<div class="rb-split" data-s="${i}" title="Arraste para mudar a altura (duplo clique iguala)"></div>` : '')).join('') +
      `<div class="rb-foot">${blocks.length < MAX_BLOCKS ? `<button class="rb-addblock" title="Adicionar mais um bloco no fim desta coluna (máximo ${MAX_BLOCKS})">${icon('plus', 'sm')} Adicionar bloco</button>` : `<small>Máximo de ${MAX_BLOCKS} blocos</small>`}</div>`;
    const ab = root.querySelector('.rb-addblock');
    if (ab) ab.onclick = addBlock;
    applySizes();
    bindSplits();
    bindWidth();
    blocks.forEach((_, i) => draw(i));
  }

  // Divisórias entre blocos: redistribuem a altura entre o bloco de cima e o de baixo
  function bindSplits() {
    $$('.rb-split', root).forEach((sp) => {
      const i = Number(sp.dataset.s);
      sp.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try {
          sp.setPointerCapture(e.pointerId);
        } catch {}
        const top = root.querySelector(`[data-b="${i}"]`);
        const bot = root.querySelector(`[data-b="${i + 1}"]`);
        const h0 = top.getBoundingClientRect().height;
        const h1 = bot.getBoundingClientRect().height;
        const pair = sizes[i] + sizes[i + 1];
        if (!(h0 + h1 > 0)) return;
        const y0 = e.clientY;
        sp.classList.add('drag');
        const move = (ev) => {
          const min = 60;
          const nh0 = Math.max(min, Math.min(h0 + h1 - min, h0 + ev.clientY - y0));
          sizes[i] = (pair * nh0) / (h0 + h1);
          sizes[i + 1] = pair - sizes[i];
          applySizes();
        };
        const up = () => {
          sp.classList.remove('drag');
          sp.removeEventListener('pointermove', move);
          sp.removeEventListener('pointerup', up);
          saveJSON(SKEY, sizes);
        };
        sp.addEventListener('pointermove', move);
        sp.addEventListener('pointerup', up);
      });
      sp.ondblclick = () => {
        sizes = blocks.map(() => 1);
        applySizes();
        saveJSON(SKEY, sizes);
      };
    });
  }

  // Largura do painel (variável --right-w do layout)
  const app = root.closest('.gm-app') || document.documentElement;
  let curW = 0;
  const setW = (w) => {
    curW = Math.round(w);
    app.style.setProperty(widthVar, Math.round(w) + 'px');
    app.classList.add(widthClass);
  };
  const savedW = Number(localStorage.getItem(WKEY));
  if (savedW >= 220) setW(Math.min(savedW, window.innerWidth * 0.6));
  function bindWidth() {
    const wr = root.querySelector('.rb-wresize');
    wr.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        wr.setPointerCapture(e.pointerId);
      } catch {}
      const w0 = root.getBoundingClientRect().width;
      const x0 = e.clientX;
      app.classList.add('resizing');
      const move = (ev) => {
        // coluna do lado esquerdo: a borda de arrastar fica à direita (sentido invertido)
        const dx = root.closest('.col2-left') && id === 'right2' ? ev.clientX - x0 : x0 - ev.clientX;
        setW(Math.max(220, Math.min(window.innerWidth * 0.6, w0 + dx)));
        window.dispatchEvent(new Event('resize'));
      };
      const up = () => {
        app.classList.remove('resizing');
        wr.removeEventListener('pointermove', move);
        wr.removeEventListener('pointerup', up);
        try {
          if (curW) localStorage.setItem(WKEY, String(curW));
        } catch {}
      };
      wr.addEventListener('pointermove', move);
      wr.addEventListener('pointerup', up);
    });
    wr.ondblclick = () => {
      app.style.removeProperty(widthVar);
      app.classList.remove(widthClass);
      try {
        localStorage.removeItem(WKEY);
      } catch {}
      window.dispatchEvent(new Event('resize'));
    };
  }

  const set = (i, v) => {
    blocks[i] = v;
    saveBlocks(blocks);
    draw(i);
  };
  function draw(i) {
    const host = root.querySelector(`[data-b="${i}"]`);
    if (!host) return;
    if (host._detach) {
      host._detach();
      host._detach = null;
    }
    const b = blocks[i];
    host.className = 'rblock' + (b ? '' : ' empty-block');
    if (!b) {
      host.innerHTML = `<div class="rb-pick"><div class="rb-pick-head"><b>${icon('plus', 'sm')} O que mostrar aqui?</b><span class="spacer"></span>${blocks.length > 1 ? `<button class="rb-del" title="Remover este espaço da coluna">${icon('x', 'sm')}</button>` : ''}</div>
        <div class="rb-pick-list">${BLOCK_TYPES.map((t) => `<button data-t="${t.id}">${icon(t.icon, 'sm')}<span>${t.label}</span></button>`).join('')}</div></div>`;
      const del = host.querySelector('.rb-del');
      if (del) del.onclick = () => removeBlock(i);
      $$('[data-t]', host).forEach((x) => (x.onclick = () => set(i, { type: x.dataset.t })));
      return;
    }
    const type = BLOCK_TYPES.find((t) => t.id === b.type);
    if (!type) return set(i, null);
    host.innerHTML = `<div class="rb-head">${icon(type.icon, 'sm')} <span>${type.label}</span><span class="spacer"></span><button data-a="float" title="Desanexar: virar uma janela flutuante que você move e redimensiona">${icon('picture-in-picture-2', 'sm')}</button><button data-a="swap" title="Trocar o conteúdo deste bloco">${icon('refresh-cw', 'sm')}</button><button data-a="close" title="${blocks.length > 1 ? 'Remover este bloco da coluna' : 'Esvaziar este bloco'}">${icon('x', 'sm')}</button></div><div class="rb-body"></div>`;
    host.querySelector('[data-a=swap]').onclick = () => set(i, null);
    host.querySelector('[data-a=float]').onclick = () => {
      const r2 = host.getBoundingClientRect();
      const conf = JSON.parse(JSON.stringify(b));
      removeBlock(i);
      // a janela nasce um pouco à esquerda de onde o bloco estava
      openFloat(conf, { x: Math.round(r2.left - Math.max(360, r2.width) - 16), y: Math.round(r2.top), w: Math.max(320, Math.round(r2.width)), h: Math.max(280, Math.round(r2.height)) });
    };
    host.querySelector('[data-a=close]').onclick = () => removeBlock(i);
    const body = host.querySelector('.rb-body');
    const update = (patch) => {
      Object.assign(b, patch);
      saveBlocks(blocks);
    };
    renderBlock(b, body, update, host);
  }
  // bloco que volta de uma janela flutuante: primeiro espaço vazio ou um bloco novo no fim
  function addBlockOf(conf) {
    const empty = blocks.findIndex((x) => !x);
    if (empty >= 0) {
      set(empty, conf);
      return true;
    }
    if (blocks.length >= MAX_BLOCKS) return false;
    blocks.push(conf);
    sizes.push(sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 1);
    saveBlocks(blocks);
    saveSizes();
    layout();
    return true;
  }
  layout();
  COLUMNS.push({ root, id, addBlockOf });
  if (id === 'right') setTimeout(restoreFloats, 300);
  return {
    refresh: () => {
      blocks.forEach((b, i) => b && b.type === 'sheet' && draw(i));
      if (id === 'right') refreshFloats();
    }
  };
}
// Anotações da sessão: duas versões
//  • Livres: uma caixa de texto em branco (fica guardada neste bloco)
//  • Sessão: os blocos de anotação criados na sessão (Sessões › editar › Blocos de anotação), editáveis aqui
function notesBlock(body, b, update) {
  body.classList.add('rb-notes');
  const grow = (ta) => {
    ta.style.height = 'auto';
    ta.style.height = Math.max(90, ta.scrollHeight + 2) + 'px';
  };
  const nid = () => Math.random().toString(36).slice(2, 9);
  const head = (label) => `<div class="nb-head"><span class="nb-mode">${label}</span><span class="spacer"></span><button class="nb-add" data-a="mode" title="Trocar entre anotações livres e de uma sessão">${icon('refresh-cw', 'sm')} Trocar</button></div>`;
  const bindMode = () => {
    const m = body.querySelector('[data-a=mode]');
    if (m) m.onclick = () => {
      update({ mode: null });
      b.mode = null;
      render();
    };
  };

  function choose() {
    body.innerHTML = `<div class="nb-choose"><b>Que tipo de anotação?</b>
      <button data-m="free">${icon('pencil', 'sm')}<span><b>Anotações livres</b><small>Uma caixa de texto em branco</small></span></button>
      <button data-m="session">${icon('scroll-text', 'sm')}<span><b>Sessão</b><small>Os blocos de anotação de uma sessão</small></span></button></div>`;
    body.querySelectorAll('[data-m]').forEach((x) => (x.onclick = () => {
      b.mode = x.dataset.m;
      update({ mode: b.mode });
      render();
    }));
  }

  function free() {
    body.innerHTML = `${head(`${icon('pencil', 'sm')} Anotações livres`)}<textarea class="nb-free" placeholder="Escreva aqui...">${esc(b.text || '')}</textarea>`;
    bindMode();
    const ta = body.querySelector('.nb-free');
    let tm = null;
    ta.oninput = () => {
      b.text = ta.value;
      clearTimeout(tm);
      tm = setTimeout(() => update({ text: b.text }), 400);
    };
  }

  async function session() {
    body.innerHTML = `${head(`${icon('scroll-text', 'sm')} Sessão`)}<p class="muted small">Carregando…</p>`;
    bindMode();
    const camp = ctx.campaign;
    const list = camp ? (await ctx.api.list('sessions', camp.id)).sort((a, x) => (x.date || '').localeCompare(a.date || '') || (x.number || 0) - (a.number || 0)) : [];
    if (!body.isConnected) return;
    const live = ctx.session && ctx.session.state.activeSession;
    let s = list.find((x) => x.id === b.sessionId) || (live && list.find((x) => x.id === live.id)) || list[0];
    if (!s) {
      body.innerHTML = `${head(`${icon('scroll-text', 'sm')} Sessão`)}<p class="muted small">Nenhuma sessão criada ainda. Crie no <b>Caderno</b> (+ Bloco › Sessão planejada) e escreva os blocos de anotação no painel ao lado dela.</p>`;
      return bindMode();
    }
    let tm = null;
    const persist = () => {
      clearTimeout(tm);
      tm = setTimeout(() => ctx.api.save('sessions', { id: s.id, noteBlocks: s.noteBlocks })
        .then(() => window.dispatchEvent(new CustomEvent('mdm:session-saved', { detail: { id: s.id, from: 'panel', patch: { noteBlocks: s.noteBlocks } } })))
        .catch(() => toast('Não consegui salvar as anotações', 'error')), 500);
    };
    const draw = (focus) => {
      const blocks = s.noteBlocks || [];
      body.innerHTML = `${head(`${icon('scroll-text', 'sm')} Sessão`)}
        <div class="nb-sess"><select class="nb-pick" title="Escolher a sessão">${list.map((x) => `<option value="${esc(x.id)}" ${x.id === s.id ? 'selected' : ''}>${esc(x.title || 'Sessão')}${x.number ? ` (#${x.number})` : ''}${live && live.id === x.id ? ' • em andamento' : ''}</option>`).join('')}</select>
          <button class="nb-add" data-a="add" title="Novo bloco nesta sessão">${icon('plus', 'sm')} Bloco</button></div>
        <div class="nb-list">${blocks.map((n, i) => `<div class="nb-card ${n.open === false ? 'closed' : ''} ${n.done ? 'done' : ''}">
            <div class="nb-top"><button class="nb-tg" data-tg="${i}" title="${n.open === false ? 'Abrir' : 'Recolher'}">${icon(n.open === false ? 'chevron-right' : 'chevron-down', 'sm')}</button>
              <input class="nb-title" data-title="${i}" value="${esc(n.title || '')}" placeholder="Título do bloco">
              <button class="nb-ic nb-ok ${n.done ? 'on' : ''}" data-done="${i}" title="${n.done ? 'Desmarcar (ainda não aconteceu)' : 'Confirmar: já aconteceu na sessão (fecha este e abre o próximo)'}">${icon('check', 'sm')}</button>
              <button class="nb-ic" data-del="${i}" title="Apagar este bloco">${icon('trash-2', 'sm')}</button></div>
            ${n.open === false ? (n.text ? `<p class="nb-peek">${esc(n.text.split('\n')[0].slice(0, 80))}</p>` : '') : `<textarea data-text="${i}" placeholder="Escreva aqui...">${esc(n.text || '')}</textarea>`}
          </div>`).join('') || '<p class="muted small">Esta sessão não tem blocos de anotação. Clique em <b>+ Bloco</b> ou crie na edição da sessão.</p>'}</div>`;
      bindMode();
      body.querySelector('.nb-pick').onchange = (e) => {
        s = list.find((x) => x.id === e.target.value);
        b.sessionId = s.id;
        update({ sessionId: s.id });
        draw();
      };
      body.querySelector('[data-a=add]').onclick = () => {
        s.noteBlocks = [...(s.noteBlocks || []), { id: nid(), title: '', text: '' }];
        persist();
        draw(s.noteBlocks.length - 1);
      };
      body.querySelectorAll('[data-title]').forEach((inp) => (inp.oninput = () => {
        s.noteBlocks[inp.dataset.title].title = inp.value;
        persist();
      }));
      body.querySelectorAll('[data-text]').forEach((ta) => {
        grow(ta);
        ta.oninput = () => {
          s.noteBlocks[ta.dataset.text].text = ta.value;
          grow(ta);
          persist();
        };
      });
      // confirmado: a lingueta fica vermelha, este bloco fecha e o próximo abre (progressão da sessão)
      body.querySelectorAll('[data-done]').forEach((x) => (x.onclick = () => {
        const i = Number(x.dataset.done);
        const n = s.noteBlocks[i];
        n.done = !n.done;
        if (n.done) {
          n.open = false;
          const next = s.noteBlocks.slice(i + 1).find((b2) => !b2.done);
          if (next) next.open = true;
        }
        persist();
        draw();
        if (n.done) body.querySelector('.nb-card:not(.done):not(.closed)')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }));
      body.querySelectorAll('[data-tg]').forEach((x) => (x.onclick = () => {
        const n = s.noteBlocks[x.dataset.tg];
        n.open = n.open === false;
        persist();
        draw();
      }));
      body.querySelectorAll('[data-del]').forEach((x) => (x.onclick = async () => {
        const n = s.noteBlocks[x.dataset.del];
        if ((n.text || '').trim() && !(await confirmDialog(`Apagar o bloco "${n.title || 'sem título'}" desta sessão?`))) return;
        s.noteBlocks.splice(Number(x.dataset.del), 1);
        persist();
        draw();
      }));
      if (focus != null) body.querySelector(`[data-title="${focus}"]`)?.focus();
    };
    draw();
    // blocos criados/editados no Caderno aparecem aqui sem precisar reabrir o painel
    const onSaved = (e) => {
      const d = e.detail || {};
      if (!body.isConnected) return window.removeEventListener('mdm:session-saved', onSaved);
      if (d.from === 'panel' || b.mode !== 'session') return;
      if (body.contains(document.activeElement)) return;
      if (d.id === s.id && d.patch && d.patch.noteBlocks) {
        s.noteBlocks = JSON.parse(JSON.stringify(d.patch.noteBlocks));
        draw();
      } else if (!list.some((x) => x.id === d.id)) {
        window.removeEventListener('mdm:session-saved', onSaved);
        session();
      }
    };
    window.addEventListener('mdm:session-saved', onSaved);
  }

  const render = () => (b.mode === 'free' ? free() : b.mode === 'session' ? session() : choose());
  render();
}

function rulesBlock(body, b, update) {
  body.innerHTML = `<input type="search" placeholder="Buscar regra ou condição..." value="${esc(b.q || '')}"><div class="rb-list" style="margin-top:6px"></div>`;
  const list = body.querySelector('.rb-list');
  const draw = () => {
    const q = (b.q || '').toLowerCase();
    list.innerHTML = RULES.map((s) => {
      const items = s.items.filter(([n, l]) => !q || (n + ' ' + l.join(' ')).toLowerCase().includes(q));
      if (!items.length) return '';
      return `<details ${q || (b.open || []).includes(s.id) ? 'open' : ''} data-s="${s.id}"><summary>${esc(s.title)}</summary>${items.map(ruleItemHTML).join('')}</details>`;
    }).join('') || '<p class="muted">Nada encontrado.</p>';
    $$('details', list).forEach((d) => d.addEventListener('toggle', () => {
      if (q) return;
      update({ open: $$('details[open]', list).map((x) => x.dataset.s) });
    }));
  };
  body.querySelector('input').oninput = (e) => {
    update({ q: e.target.value });
    draw();
  };
  draw();
}

// Fichas: várias no mesmo bloco, lado a lado com rolagem lateral; as abas no topo levam a cada uma.
async function sheetBlock(body, b, update) {
  body.innerHTML = '<p class="muted">Carregando...</p>';
  const camp = ctx.campaign;
  const [chars, npcs] = camp ? await Promise.all([ctx.api.list('characters', camp.id), ctx.api.list('npcs', camp.id)]) : [[], []];
  let mons = allMonsters().filter((m) => !m.alias);
  if (!Array.isArray(b.sels)) b.sels = b.sel ? [b.sel] : [];
  const label = (sel) => {
    const [kind, id] = sel.split(/:(.*)/s);
    if (kind === 'mon') return id;
    const x = (kind === 'npc' ? npcs : chars).find((y) => y.id === id);
    return x ? x.name || 'Sem nome' : '?';
  };
  const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
  const options = () => `${opt('', '+ Adicionar ficha')}${opt('__newmon', '+ Criar monstro novo…')}
    ${chars.length ? `<optgroup label="Personagens">${chars.map((c) => opt('char:' + c.id, c.name || 'Sem nome')).join('')}</optgroup>` : ''}
    ${npcs.length ? `<optgroup label="NPCs">${npcs.map((n) => opt('npc:' + n.id, n.name || 'Sem nome')).join('')}</optgroup>` : ''}
    ${mons.some((m) => !m.srd && !m.builtin) ? `<optgroup label="Meus monstros">${mons.filter((m) => !m.srd && !m.builtin).map((m) => opt('mon:' + m.name, m.name)).join('')}</optgroup>` : ''}
    <optgroup label="Monstros">${mons.filter((m) => m.srd || m.builtin).map((m) => opt('mon:' + m.name, m.name)).join('')}</optgroup>`;

  async function entryHTML(sel) {
    const [kind, id] = sel.split(/:(.*)/s);
    if (kind === 'mon') {
      const m = mons.find((x) => x.name === id);
      const own = m && !m.srd && !m.builtin;
      return m
        ? `<div class="ms-tools"><button class="btn small" data-medit="${esc(m.name)}">${icon('pencil', 'sm')} ${own ? 'Editar ficha' : 'Criar variante editável'}</button></div>${statblockHTML(m)}`
        : '<p class="muted">Monstro não encontrado.</p>';
    }
    if (kind === 'npc') {
      const n = npcs.find((x) => x.id === id);
      return n ? `<div class="mini-sheet"><h3 style="margin:0">${esc(n.name)}</h3><div class="muted">${esc([n.role, n.attitude, n.location].filter(Boolean).join(' • '))}</div>
        ${n.appearance ? `<h4>Aparência</h4><div class="notes">${rollHTML(md(n.appearance), n.name)}</div>` : ''}${n.notes ? `<h4>Notas do mestre</h4><div class="notes">${rollHTML(md(n.notes), n.name)}</div>` : ''}</div>` : '<p class="muted">NPC não encontrado.</p>';
    }
    const c = chars.find((x) => x.id === id);
    if (!c) return '<p class="muted">Personagem não encontrado.</p>';
    let extra = '';
    // atributos e perícias só de ficha completa (com classe); ficha em branco mostraria tudo 8
    if (c.sheet && c.sheet.classId && window.Rules) {
      try {
        const comp = await loadCompendium();
        const r = window.Rules.compute(c.sheet, comp);
        const f = (n) => (n >= 0 ? '+' : '') + n;
        const N = c.name || 'Personagem';
        extra = `<h4>Atributos</h4><div class="abil6">${window.Rules.ABILITIES.map((a) => `<div><small>${a.short}</small><b>${r.scores[a.key]}</b><br><small>${rollBonus(String(r.mods[a.key]), `${N}: teste de ${a.short}`, f(r.mods[a.key]))}</small></div>`).join('')}</div>
          <h4>Resistências</h4><div class="stats">${r.saves.map((s) => `<span class="stat">${esc(s.name.slice(0, 3))} ${rollBonus(String(s.bonus), `${N}: resistência de ${s.name}`, f(s.bonus))}${s.prof ? ' •' : ''}</span>`).join('')}</div>
          <h4>Perícias treinadas</h4><div class="stats">${r.skills.filter((s) => s.prof).map((s) => `<span class="stat">${esc(s.name)} ${rollBonus(String(s.bonus), `${N}: ${s.name}`, f(s.bonus))}</span>`).join('') || '<span class="muted">—</span>'}</div>
          ${r.spellcasting ? `<h4>Magia</h4><div class="stats"><span class="stat">CD <b>${r.spellcasting.dc}</b></span><span class="stat">Ataque ${rollBonus(String(r.spellcasting.attack), `${N}: ataque mágico`, f(r.spellcasting.attack))}</span></div>` : ''}`;
      } catch {}
    }
    return `<div class="mini-sheet"><h3 style="margin:0;display:flex;align-items:center;gap:6px"><span class="dot" style="background:${esc(c.color || '#888')}"></span>${esc(c.name)}</h3>
      <div class="muted">${esc([c.race, c.cls, c.level ? 'nível ' + c.level : '', c.player].filter(Boolean).join(' • '))}</div>
      <div class="stats" style="margin-top:6px"><span class="stat">CA <b>${c.ac ?? '–'}</b></span><span class="stat">PV <b>${c.hp ?? '–'}/${c.maxHp ?? '–'}</b></span><span class="stat">Inic. ${rollBonus(String(c.initMod ?? 0), `${c.name || 'Personagem'}: iniciativa`, `${c.initMod >= 0 ? '+' : ''}${c.initMod ?? 0}`)}</span><span class="stat">PP <b>${c.passive ?? '–'}</b></span><span class="stat">Desl. <b>${esc(c.speed || '–')}</b></span></div>${extra}</div>`;
  }

  body.classList.add('rb-sheets');
  async function draw(focus) {
    const sels = b.sels;
    body.innerHTML = `<div class="ms-bar"><div class="ms-tabs">${sels.map((s, i) => `<button class="ms-tab" data-i="${i}" title="${esc(label(s))}"><span>${esc(label(s))}</span><i data-x="${i}" title="Fechar ficha">${icon('x', 'sm')}</i></button>`).join('')}</div>
      <select class="ms-add" title="Adicionar outra ficha neste bloco">${options()}</select></div>
      <div class="ms-strip">${sels.length ? sels.map((s, i) => `<div class="ms-card" data-i="${i}"><p class="muted">Carregando…</p></div>`).join('') : '<p class="muted ms-empty">Escolha um personagem, NPC ou monstro em "+ Adicionar ficha". Dá para ter várias fichas aqui: role para o lado para passar de uma para outra.</p>'}</div>`;
    const strip = body.querySelector('.ms-strip');
    const tabs = $$('.ms-tab', body);
    const cards = $$('.ms-card', body);
    for (const card of cards) card.innerHTML = await entryHTML(sels[Number(card.dataset.i)]);
    // criar/editar ficha de monstro direto do painel: a ficha aberta passa a mostrar a versão salva
    const afterSave = (saved, idx) => {
      if (!saved) return;
      mons = allMonsters().filter((m) => !m.alias);
      const v = 'mon:' + saved.name;
      let i;
      if (idx != null) {
        b.sels = b.sels.filter((s, k) => k === idx || s !== v);
        i = Math.min(idx, b.sels.length - 1);
        b.sels[i] = v;
      } else {
        i = b.sels.indexOf(v);
        if (i < 0) {
          b.sels.push(v);
          i = b.sels.length - 1;
        }
      }
      update({ sels: b.sels, sel: undefined });
      draw(i);
    };
    $$('[data-medit]', body).forEach((btn) => (btn.onclick = async () => {
      const m = mons.find((x) => x.name === btn.dataset.medit);
      const idx = Number(btn.closest('.ms-card').dataset.i);
      afterSave(await editMonster(m), idx);
    }));
    const mark = () => {
      const i = Math.round(strip.scrollLeft / Math.max(1, strip.clientWidth));
      tabs.forEach((t) => t.classList.toggle('on', Number(t.dataset.i) === i));
      const on = tabs[i];
      if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    const goTo = (i, smooth = true) => strip.scrollTo({ left: i * strip.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    strip.addEventListener('scroll', () => requestAnimationFrame(mark), { passive: true });
    // roda do mouse com Shift (ou trackpad lateral) passa entre as fichas; a roda normal rola a ficha
    tabs.forEach((t) => (t.onclick = (e) => {
      const x = e.target.closest('[data-x]');
      if (x) {
        b.sels.splice(Number(x.dataset.x), 1);
        update({ sels: b.sels, sel: undefined });
        return draw(Math.max(0, Number(x.dataset.x) - 1));
      }
      goTo(Number(t.dataset.i));
    }));
    body.querySelector('.ms-add').onchange = (e) => {
      const v = e.target.value;
      if (!v) return;
      if (v === '__newmon') {
        e.target.value = '';
        editMonster(null).then((s) => afterSave(s));
        return;
      }
      let i = b.sels.indexOf(v);
      if (i < 0) {
        b.sels.push(v);
        i = b.sels.length - 1;
        update({ sels: b.sels, sel: undefined });
      }
      draw(i);
    };
    if (focus != null) goTo(focus, false);
    mark();
  }
  draw(0);
}
const CONVERSIONS = [
  { id: 'ft-m', label: 'Pés → metros', fn: (v) => [`${fmt(v * 0.3)} m`, `exato: ${fmt(v * 0.3048)} m`], hint: 'Regra de mesa: 5 pés = 1,5 m (1 quadrado)' },
  { id: 'm-ft', label: 'Metros → pés', fn: (v) => [`${fmt(v / 0.3)} pés`, `exato: ${fmt(v / 0.3048)} pés`], hint: 'Regra de mesa: 1,5 m = 5 pés' },
  { id: 'sq', label: 'Pés → quadrados', fn: (v) => [`${fmt(v / 5)} quadrados`, `${fmt((v / 5) * 1.5)} m`], hint: '1 quadrado = 5 pés = 1,5 m' },
  { id: 'mi-km', label: 'Milhas → km', fn: (v) => [`${fmt(v * 1.5)} km`, `exato: ${fmt(v * 1.609)} km`], hint: 'Regra de mesa: 1 milha ≈ 1,5 km' },
  { id: 'lb-kg', label: 'Libras → kg', fn: (v) => [`${fmt(v / 2)} kg`, `exato: ${fmt(v * 0.4536)} kg`], hint: 'Regra de mesa: 1 libra ≈ 0,5 kg' },
  { id: 'in-cm', label: 'Polegadas → cm', fn: (v) => [`${fmt(v * 2.5)} cm`, `exato: ${fmt(v * 2.54)} cm`], hint: '1 polegada = 2,54 cm' },
  { id: 'gal-l', label: 'Galões → litros', fn: (v) => [`${fmt(v * 4)} L`, `exato: ${fmt(v * 3.785)} L`], hint: 'Regra de mesa: 1 galão ≈ 4 litros' },
  { id: 'f-c', label: '°F → °C', fn: (v) => [`${fmt(((v - 32) * 5) / 9)} °C`], hint: '' }
];
function fmt(n) {
  return (Math.round(n * 100) / 100).toLocaleString('pt-BR');
}
// Página "Conversor" da aba Consulta (usa o mesmo conversor; lembra a última conversão)
export function convertView(el) {
  let st = {};
  try {
    st = JSON.parse(localStorage.getItem('mdm.convertView')) || {};
  } catch {}
  el.innerHTML = `<div class="view-head"><h2>${icon('arrow-left-right')} Conversor de unidades</h2></div><div class="card conv-page"></div>`;
  convertBlock(el.querySelector('.conv-page'), st, (patch) => {
    Object.assign(st, patch);
    try {
      localStorage.setItem('mdm.convertView', JSON.stringify(st));
    } catch {}
  });
}

function convertBlock(body, b, update) {
  const cur = () => CONVERSIONS.find((c) => c.id === (b.conv || 'ft-m'));
  body.innerHTML = `<div class="conv-row"><input type="number" step="any" value="${esc(b.val ?? 30)}"><select>${CONVERSIONS.map((c) => `<option value="${c.id}" ${c.id === (b.conv || 'ft-m') ? 'selected' : ''}>${c.label}</option>`).join('')}</select></div>
    <div class="conv-out"></div><div class="ref-sub" style="margin-top:12px">Distâncias comuns</div>
    <div class="conv-quick">${[5, 10, 15, 20, 30, 40, 60, 90, 120, 150, 300, 500].map((f) => `<span>${f} pés = ${fmt(f * 0.3)} m</span>`).join('')}</div>`;
  const inp = body.querySelector('input');
  const sel = body.querySelector('select');
  const out = body.querySelector('.conv-out');
  const draw = () => {
    const v = parseFloat(String(inp.value).replace(',', '.'));
    const c = cur();
    out.innerHTML = isNaN(v) ? '<span class="muted">Digite um valor</span>' : `<b>${c.fn(v)[0]}</b>${c.fn(v).slice(1).map((x) => `<small>${x}</small>`).join('')}${c.hint ? `<small>${c.hint}</small>` : ''}`;
  };
  inp.oninput = () => {
    update({ val: inp.value });
    draw();
  };
  sel.onchange = () => {
    update({ conv: sel.value });
    draw();
  };
  draw();
}
