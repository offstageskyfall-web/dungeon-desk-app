// Caderno da campanha (estilo Obsidian): blocos de texto em camadas. Cada bloco pode ter blocos dentro dele
// (Campanha → Arco → Capítulo → Cena...), aparece numa árvore à esquerda e pode ser visto de três jeitos:
//   Texto  — markdown com [[links]] entre blocos (e para NPCs, locais...), #etiquetas, tarefas e rolagens;
//   Quadro — os sub-blocos viram cartões soltos num quadro infinito, ligados por setas e reunidos em grupos;
//   Mapa   — o grafo de todos os blocos e das ligações entre eles.
// Os blocos ficam na coleção "notes" da campanha: { parentId, title, text, order, color, bx, by, bw, bh, edges, groups }.
// Sessões de jogo também moram aqui: um bloco "Sessão planejada" tem sessionId (o registro em "sessions", que os
// jogadores veem e que é iniciado/encerrado); o texto do bloco são as anotações da sessão e o painel ao lado traz
// início/fim, número, data, resumo para os jogadores, encontros planejados e os blocos de anotação da sessão.
import { $, $$, esc, toast, confirmDialog, icon, formDialog } from '/shared/util.js';
import { rollHTML } from '/shared/rollify.js';
import { ctx, sessPlayed, sessLastNext, sessSeqHTML } from './gm.js';
import { startTour, NOTEBOOK_TOUR } from '/shared/tour.js';
import { labelChips, labelEditor, collectLabels, labelStyle, cleanLabels } from '/shared/labels.js';

const COLORS = ['', '#e53935', '#fb8c00', '#fdd835', '#43a047', '#26a69a', '#1e88e5', '#8e24aa', '#8d6e63'];
const CARD_W = 260;
const CARD_H = 180;
const uid = () => Math.random().toString(36).slice(2, 10);
// (o Electron não tem prompt(): pergunta numa janela do app)
const ask = async (title, label, value = '') => {
  const v = await formDialog({ title, fields: [{ key: 'v', label, wide: true }], values: { v: value }, submitLabel: 'OK' });
  return v ? String(v.v || '') : null;
};
const norm = (s) => String(s || '').trim().toLowerCase();

// ---------- modelos de bloco (textos nossos) ----------
const TEMPLATES = [
  { id: 'blank', icon: 'file-text', label: 'Em branco', title: 'Novo bloco', text: '' },
  { id: 'arc', icon: 'book-marked', label: 'Arco / aventura', title: 'Novo arco', text: '## Resumo\n\n\n## Gancho inicial\n\n\n## O que os personagens querem\n\n\n## Ameaça principal\n\n\n## Locais importantes\n- \n\n## Como pode terminar\n- \n', children: ['Começo', 'Meio', 'Clímax'] },
  { id: 'session', icon: 'calendar-days', label: 'Sessão planejada (de jogo)', title: 'Sessão', session: true, text: '## Objetivo da sessão\n\n\n## Cenas\n- [ ] \n- [ ] \n\n## Quem aparece\n- \n\n## Tesouro e recompensas\n\n\n## O que aconteceu\n' },
  { id: 'chapter', icon: 'scroll-text', label: 'Capítulo', title: 'Novo capítulo', text: '## Objetivo\n\n\n## Cenas\n- [ ] \n- [ ] \n\n## Quem aparece\n- \n\n## Tesouro e recompensas\n\n\n## Depois da sessão\n' },
  { id: 'scene', icon: 'swords', label: 'Cena / encontro', title: 'Nova cena', text: '**Onde:** \n**Quem está lá:** \n\n## Para ler em voz alta\n> \n\n## O que acontece\n\n\n## Se os jogadores...\n- \n' },
  { id: 'faction', icon: 'flag', label: 'Facção', title: 'Nova facção', text: '**Líder:** \n**Objetivo:** \n**Recursos:** \n\n## Membros\n- \n\n## Relação com o grupo\n\n\n## Segredos\n' },
  { id: 'npc', icon: 'drama', label: 'Personagem importante', title: 'Novo personagem', text: '**Papel:** \n**Aparência:** \n**Jeito de falar:** \n\n## O que quer\n\n\n## O que sabe\n- \n\n## Segredo\n' },
  { id: 'place', icon: 'map-pin', label: 'Local', title: 'Novo local', text: '**Região:** \n\n## Primeira impressão\n> \n\n## Pontos de interesse\n- \n\n## Perigos\n- \n' },
  { id: 'mystery', icon: 'search', label: 'Mistério / gancho', title: 'Novo mistério', text: '## A verdade\n\n\n## Pistas\n- [ ] \n- [ ] \n- [ ] \n\n## Onde cada pista está\n\n\n## Se ninguém investigar\n' },
  { id: 'item', icon: 'gem', label: 'Item / artefato', title: 'Novo item', text: '**Raridade:** \n**Com quem está:** \n\n## Descrição\n\n\n## Poderes\n\n\n## História\n' }
];
const rootText = (name) => `# ${name || 'Campanha'}\n\nEste é o caderno da campanha. Cada bloco pode ter **blocos dentro dele** (camadas): arcos, capítulos, cenas, facções, mistérios...\n\n- Crie blocos no botão **+ Bloco** ou com o botão direito na árvore.\n- Arraste os blocos na árvore para mudar a ordem ou colocar um dentro do outro.\n- Ligue blocos escrevendo \`[[Nome do bloco]]\`. Também funciona com NPCs, locais, personagens e sessões.\n- Use \`#etiquetas\` para juntar ideias.\n- Na aba **Quadro**, os sub-blocos viram cartões que você arruma, liga com setas e agrupa.\n- Rolagens como 2d6+3 viram botões.\n`;

// ---------- estado da tela ----------
let S = null;
const viewKey = () => 'mdm.notebook.' + (ctx.campaign ? ctx.campaign.id : '');
const loadUI = () => {
  try {
    return JSON.parse(localStorage.getItem(viewKey()) || '{}');
  } catch {
    return {};
  }
};
const saveUI = () => {
  try {
    localStorage.setItem(viewKey(), JSON.stringify({ cur: S.curId, open: [...S.open], mode: S.mode, tmode: S.tmode, cams: S.cams }));
  } catch {}
};

export async function notebookView(el) {
  const cid = ctx.campaign.id;
  const [notes, npcs, locations, characters, sessions, encounters, handouts] = await Promise.all(
    ['notes', 'npcs', 'locations', 'characters', 'sessions', 'encounters', 'handouts'].map((c) => ctx.api.list(c, cid).catch(() => []))
  );
  const ui = loadUI();
  S = {
    el,
    notes,
    npcs, // etiquetas dos NPCs entram nas sugestões
    lbl: null,
    ents: [
      ...npcs.map((x) => ({ col: 'npcs', view: 'npcs', ic: 'drama', kind: 'NPC', id: x.id, name: x.name, info: [x.role, x.attitude].filter(Boolean).join(' • '), text: x.appearance || x.notes || '' })),
      ...locations.filter((x) => x.category !== 'battlemap').map((x) => ({ col: 'locations', view: 'locations', ic: 'map-pin', kind: 'Local', id: x.id, name: x.name, info: [x.kind, x.region].filter(Boolean).join(' • '), text: x.description || '' })),
      ...characters.map((x) => ({ col: 'characters', view: 'characters', ic: 'shield', kind: 'Personagem', id: x.id, name: x.name, info: [x.race, x.cls].filter(Boolean).join(' • '), text: '' })),
      ...encounters.map((x) => ({ col: 'encounters', view: 'encounters', ic: 'swords', kind: 'Encontro', id: x.id, name: x.name || x.title, info: '', text: x.notes || '' })),
      ...handouts.map((x) => ({ col: 'handouts', view: 'handouts', ic: 'sticker', kind: 'Folheto', id: x.id, name: x.title, info: '', text: x.text || '' }))
    ].filter((e) => e.name),
    open: new Set(ui.open || []),
    curId: ui.cur || null,
    mode: ui.mode || 'text', // text | board | graph
    tmode: ui.tmode || 'split', // edit | read | split
    cams: ui.cams || {},
    q: '',
    tag: null,
    timers: {},
    sessions,
    encounters,
    characters
  };
  // bloco raiz = a visão geral da campanha
  let root = notes.find((n) => n.root);
  if (!root) {
    root = await ctx.api.save('notes', { campaignId: cid, root: true, parentId: null, title: 'Visão geral', text: rootText(ctx.campaign.name), order: 0 });
    notes.push(root);
  }
  S.root = root;
  await syncSessions();
  // aberto de fora (rodapé "sessão em andamento", Painel...): vai direto para a sessão ou para a pasta Sessões
  const tg = ctx.notebookTarget;
  ctx.notebookTarget = null;
  if (tg && tg.label) {
    const b = await labelBlock(tg.label);
    if (b) tg.noteId = b.id;
  }
  if (tg) {
    const n = tg.noteId ? S.notes.find((x) => x.id === tg.noteId) : tg.sessionId ? S.notes.find((x) => x.sessionId === tg.sessionId) : S.notes.find((x) => x.sessionsFolder);
    if (n) {
      S.curId = n.id;
      S.mode = 'text';
      for (const a of chain(n).slice(0, -1)) S.open.add(a.id);
      if (tg.folder) S.open.add(n.id); // a pasta já abre mostrando as sessões
    }
  }
  if (!byId(S.curId)) S.curId = root.id;
  // a sessão começou ou terminou (em qualquer lugar): atualiza o painel da sessão aberta
  ctx.notebookRefresh = () => {
    if (S && S.el.isConnected && byId(S.curId) && byId(S.curId).sessionId) drawMain();
    drawTree();
  };
  el.innerHTML = `<div class="cdn">
    <aside class="cdn-left">
      <div class="cdn-lhead"><b>${icon('notebook-pen', 'sm')} Caderno</b><span class="spacer"></span>
        <button class="btn small primary" data-new title="Novo bloco dentro do bloco aberto">${icon('plus', 'sm')} Bloco</button></div>
      <input type="search" class="cdn-q" placeholder="Buscar nos blocos...">
      <div class="cdn-tree"></div>
      <div class="cdn-tags"></div>
    </aside>
    <section class="cdn-main"></section>
  </div>`;
  $('.cdn-q', el).oninput = (e) => {
    S.q = e.target.value.trim().toLowerCase();
    drawTree();
  };
  $('[data-new]', el).onclick = (e) => newMenu(e.currentTarget, S.curId);
  drawTree();
  drawMain();
}

// ---------- dados ----------
const byId = (id) => S.notes.find((n) => n.id === id);
const kids = (id) => S.notes.filter((n) => n.parentId === id && !n.root).sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.title).localeCompare(b.title));
const parentOf = (n) => (n && n.parentId ? byId(n.parentId) : null);
const chain = (n) => {
  const out = [];
  for (let x = n; x; x = parentOf(x)) out.unshift(x);
  return out;
};
const descendants = (id) => kids(id).flatMap((k) => [k, ...descendants(k.id)]);
const noteByTitle = (t) => S.notes.find((n) => norm(n.title) === norm(t));
const entByName = (t) => S.ents.find((e) => norm(e.name) === norm(t));
const LINK_RE = /\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]/g;
const plain = (s) => String(s || '').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
const linksOf = (n) => [...plain(n.text).matchAll(LINK_RE)].map((m) => m[1].trim());
const TAG_RE = /(^|[\s(])#([\p{L}\d_\-/]+)/gu;
const tagsOf = (n) => [...plain(n.text).matchAll(TAG_RE)].map((m) => m[2].toLowerCase());
// etiquetas coloridas do bloco (campo "labels"), em minúsculas para filtrar
const lblsOf = (n) => cleanLabels(n.labels).map((l) => l.t.toLowerCase());
const backlinks = (n) => S.notes.filter((x) => x.id !== n.id && linksOf(x).some((t) => norm(t) === norm(n.title)));

// ---------- sessões de jogo ----------
const sessOf = (n) => (n && n.sessionId ? S.sessions.find((s) => s.id === n.sessionId) : null);
const liveSess = () => (ctx.session && ctx.session.state.activeSession) || null;
// toda sessão tem um bloco: as que ainda não têm entram na pasta "Sessões" (no topo do caderno)
async function syncSessions() {
  const orphan = S.sessions.filter((s) => !S.notes.some((n) => n.sessionId === s.id));
  let folder = S.notes.find((n) => n.sessionsFolder);
  if (!orphan.length) return;
  if (!folder) {
    let title = 'Sessões';
    for (let i = 2; noteByTitle(title); i++) title = `Sessões ${i}`;
    folder = await ctx.api.save('notes', { campaignId: ctx.campaign.id, parentId: S.root.id, title, sessionsFolder: true, color: '#e53935', order: 0, text: '# Sessões de jogo\n\nCada sessão é um bloco aqui dentro (crie novas em **+ Bloco › Sessão planejada**, aqui ou dentro de um arco). No painel ao lado de cada uma: iniciar e encerrar a sessão, número, data, resumo para os jogadores, encontros planejados e os blocos de anotação.' });
    S.notes.push(folder);
  }
  const sorted = orphan.slice().sort((a, b) => (a.number || 0) - (b.number || 0) || (a.date || '').localeCompare(b.date || ''));
  let o = kids(folder.id).length;
  for (const s of sorted) {
    let title = s.title || `Sessão ${s.number || ''}`.trim();
    for (let i = 2; noteByTitle(title); i++) title = `${s.title || 'Sessão'} (${i})`;
    S.notes.push(await ctx.api.save('notes', { campaignId: ctx.campaign.id, parentId: folder.id, title, text: s.notes || '', sessionId: s.id, order: ++o }));
  }
}
let sessTimer = null;
function saveSession(s, patch, delay = 500) {
  Object.assign(s, patch);
  clearTimeout(sessTimer);
  const pending = Object.assign(saveSession.pending || {}, patch);
  saveSession.pending = pending;
  sessTimer = setTimeout(() => {
    saveSession.pending = null;
    ctx.api.save('sessions', Object.assign({ id: s.id }, pending))
      .then(() => window.dispatchEvent(new CustomEvent('mdm:session-saved', { detail: { id: s.id, from: 'notebook', patch: pending } })))
      .catch((e) => toast('Não consegui salvar a sessão: ' + e.message, 'error'));
  }, delay);
}

function persist(n, delay = 600) {
  clearTimeout(S.timers[n.id]);
  S.timers[n.id] = setTimeout(async () => {
    try {
      const saved = await ctx.api.save('notes', n);
      n.updated = saved.updated;
      // bloco de sessão: título e texto também são o título e as anotações da sessão
      const s = sessOf(n);
      if (s && (s.title !== n.title || s.notes !== n.text)) {
        s.title = n.title;
        s.notes = n.text;
        await ctx.api.save('sessions', { id: s.id, title: n.title, notes: n.text });
      }
    } catch (e) {
      toast('Não foi possível salvar: ' + e.message, 'error');
    }
  }, delay);
}
async function createBlock(parentId, tpl = TEMPLATES[0], extra = {}) {
  const sib = kids(parentId);
  let title = extra.title || tpl.title;
  if (tpl.session && !extra.title) {
    const num = Math.max(0, ...S.sessions.map((s) => Number(s.number) || 0)) + 1;
    title = `Sessão ${num}`;
    for (let i = 2; noteByTitle(title); i++) title = `Sessão ${num} (${i})`;
    const s = await ctx.api.save('sessions', { campaignId: ctx.campaign.id, title, number: num, date: new Date().toISOString().slice(0, 10), notes: tpl.text, hidden: false });
    S.sessions.push(s);
    extra = Object.assign({}, extra, { sessionId: s.id, title });
  }
  if (!extra.title) for (let i = 2; noteByTitle(title); i++) title = `${tpl.title} ${i}`;
  const n = await ctx.api.save('notes', Object.assign({ campaignId: ctx.campaign.id, parentId, title, text: tpl.text, order: sib.length ? Math.max(...sib.map((x) => x.order || 0)) + 1 : 1 }, extra, { title }));
  S.notes.push(n);
  if (tpl.children) {
    let o = 1;
    for (const c of tpl.children) {
      let ct = c;
      for (let i = 2; noteByTitle(ct); i++) ct = `${c} ${i}`;
      S.notes.push(await ctx.api.save('notes', { campaignId: ctx.campaign.id, parentId: n.id, title: ct, text: '', order: o++ }));
    }
  }
  S.open.add(parentId);
  return n;
}
async function removeBlock(n) {
  if (n.root) return toast('A visão geral não pode ser excluída', 'error');
  const all = [n, ...descendants(n.id)];
  const sess = all.filter((x) => x.sessionId);
  if (sess.some((x) => liveSess() && liveSess().id === x.sessionId)) return toast('Essa sessão está em andamento: encerre antes de excluir', 'error');
  const sessTxt = sess.length ? ` ${sess.length > 1 ? `As ${sess.length} sessões` : 'A sessão'} também ${sess.length > 1 ? 'serão excluídas' : 'será excluída'} (some da lista dos jogadores).` : '';
  if (!(await confirmDialog((all.length > 1 ? `Excluir "${n.title}" e os ${all.length - 1} blocos dentro dele?` : `Excluir o bloco "${n.title}"?`) + sessTxt))) return;
  for (const x of all) await ctx.api.del('notes', x.id);
  for (const x of sess) {
    await ctx.api.del('sessions', x.sessionId).catch(() => {});
    S.sessions = S.sessions.filter((s) => s.id !== x.sessionId);
  }
  S.notes = S.notes.filter((x) => !all.includes(x));
  // tira as setas que apontavam para eles
  const gone = new Set(all.map((x) => x.id));
  for (const p of S.notes) if ((p.edges || []).some((e) => gone.has(e.from) || gone.has(e.to))) {
    p.edges = p.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to));
    persist(p, 0);
  }
  if (gone.has(S.curId)) S.curId = n.parentId || S.root.id;
  saveUI();
  drawTree();
  drawMain();
}
// renomear: os [[links]] que apontavam para o nome antigo passam a apontar para o novo
function renameBlock(n, title) {
  title = String(title || '').trim();
  if (!title || title === n.title) return;
  if (S.notes.some((x) => x !== n && norm(x.title) === norm(title))) return toast('Já existe um bloco com esse nome', 'error');
  const old = n.title;
  n.title = title;
  persist(n, 0);
  const re = new RegExp(`\\[\\[\\s*${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(\\||\\]\\])`, 'gi');
  let changed = 0;
  for (const x of S.notes) {
    if (!x.text || !re.test(x.text)) continue;
    re.lastIndex = 0;
    x.text = x.text.replace(re, (all, end) => `[[${title}${end}`);
    persist(x, 0);
    changed++;
  }
  if (changed) toast(`Links atualizados em ${changed} bloco(s)`);
}
function moveBlock(n, parentId, beforeId) {
  if (n.root || n.id === parentId || descendants(n.id).some((d) => d.id === parentId)) return;
  n.parentId = parentId;
  const sib = kids(parentId).filter((x) => x !== n);
  const at = beforeId ? sib.findIndex((x) => x.id === beforeId) : sib.length;
  sib.splice(at < 0 ? sib.length : at, 0, n);
  sib.forEach((x, i) => {
    if (x.order !== i + 1 || x === n) {
      x.order = i + 1;
      persist(x, 0);
    }
  });
  S.open.add(parentId);
  saveUI();
}
function open(id, mode) {
  if (!byId(id)) return;
  S.curId = id;
  if (mode) S.mode = mode;
  for (const a of chain(byId(id)).slice(0, -1)) S.open.add(a.id);
  saveUI();
  drawTree();
  drawMain();
}

// ---------- menus ----------
function contextMenu(x, y, items) {
  document.querySelectorAll('.ctx-menu').forEach((m) => m.remove());
  const menu = document.createElement('div');
  menu.className = 'ctx-menu';
  items.filter(Boolean).forEach((it) => {
    if (it === '-') return menu.insertAdjacentHTML('beforeend', '<hr>');
    const [ic, label, fn] = it;
    const b = document.createElement('button');
    b.innerHTML = icon(ic) + esc(label);
    b.onclick = () => {
      menu.remove();
      fn();
    };
    menu.appendChild(b);
  });
  document.body.appendChild(menu);
  menu.style.left = Math.max(4, Math.min(x, window.innerWidth - menu.offsetWidth - 4)) + 'px';
  menu.style.top = Math.max(4, Math.min(y, window.innerHeight - menu.offsetHeight - 4)) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', function off(e) {
    if (!menu.contains(e.target)) {
      menu.remove();
      document.removeEventListener('pointerdown', off);
    }
  }), 0);
}
function newMenu(anchor, parentId, at) {
  const r = anchor.getBoundingClientRect();
  contextMenu(r.left, r.bottom + 4, TEMPLATES.map((t) => [t.icon, t.label, async () => {
    const n = await createBlock(parentId, t, at || {});
    if (at) {
      drawTree();
      drawMain();
    } else open(n.id, 'text');
    focusTitle();
  }]));
}
const focusTitle = () => setTimeout(() => {
  const t = $('.cdn-title', S.el);
  if (t) {
    t.focus();
    t.select();
  }
}, 30);
function blockMenu(n, x, y) {
  contextMenu(x, y, [
    ['plus', 'Novo bloco dentro deste', () => newMenu({ getBoundingClientRect: () => ({ left: x, bottom: y }) }, n.id)],
    ['file-text', 'Abrir o texto', () => open(n.id, 'text')],
    ['layers', 'Abrir como quadro', () => open(n.id, 'board')],
    '-',
    ['palette', 'Cor', () => colorMenu(n, x, y)],
    !n.root && ['copy', 'Duplicar', async () => {
      const c = await createBlock(n.parentId, { title: n.title, text: n.text }, { title: n.title + ' (cópia)', color: n.color });
      open(c.id);
    }],
    !n.root && n.parentId !== S.root.id && ['corner-down-right', 'Subir uma camada', () => {
      moveBlock(n, parentOf(parentOf(n)).id);
      drawTree();
      drawMain();
    }],
    !n.root && ['trash-2', 'Excluir', () => removeBlock(n)]
  ]);
}
function colorMenu(n, x, y) {
  document.querySelectorAll('.ctx-menu').forEach((m) => m.remove());
  const menu = document.createElement('div');
  menu.className = 'ctx-menu cdn-colors';
  menu.innerHTML = COLORS.map((c) => `<button data-c="${c}" style="--c:${c || 'transparent'}" title="${c ? '' : 'Sem cor'}" class="${(n.color || '') === c ? 'on' : ''}">${c ? '' : icon('x', 'sm')}</button>`).join('');
  document.body.appendChild(menu);
  menu.style.left = Math.min(x, window.innerWidth - menu.offsetWidth - 4) + 'px';
  menu.style.top = Math.min(y, window.innerHeight - menu.offsetHeight - 4) + 'px';
  menu.onclick = (e) => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    n.color = b.dataset.c;
    persist(n, 0);
    menu.remove();
    drawTree();
    drawMain();
  };
  setTimeout(() => document.addEventListener('pointerdown', function off(e) {
    if (!menu.contains(e.target)) {
      menu.remove();
      document.removeEventListener('pointerdown', off);
    }
  }), 0);
}

// ---------- etiquetas: cada uma tem um bloco próprio (pasta "Etiquetas") ----------
// O bloco guarda a descrição da etiqueta (texto livre) e mostra quem a usa: NPCs e blocos do Caderno.
const LABEL_TEXT = '## Descrição\n\n\n## Notas\n';
async function labelBlock(l) {
  const key = String(l.t || '').trim().toLowerCase();
  if (!key) return null;
  let b = S.notes.find((x) => x.labelKey === key);
  if (b) return b;
  let folder = S.notes.find((x) => x.labelsFolder);
  if (!folder) folder = await createBlock(S.root.id, { title: 'Etiquetas', text: 'Cada etiqueta usada em NPCs e blocos tem um bloco aqui, com a descrição dela e a lista de quem a usa. Clique numa etiqueta em qualquer lugar para abrir o bloco dela.\n' }, { title: 'Etiquetas', labelsFolder: true, color: '#8e24aa' });
  const used = collectLabels(S.notes, S.npcs).find((x) => x.t.toLowerCase() === key);
  b = await createBlock(folder.id, { title: l.t, text: LABEL_TEXT }, { title: String(l.t).trim(), labelKey: key, color: (used && used.c) || l.c || '' });
  S.open.add(folder.id);
  return b;
}
// topo do bloco de uma etiqueta: a própria etiqueta (com a cor de quem a usa) no lugar do editor
function drawLabelHead(host, n) {
  const l = collectLabels(S.notes, S.npcs).find((x) => x.t.toLowerCase() === n.labelKey);
  const c = (l && l.c) || n.color || '#78909c';
  host.innerHTML = `<span class="cdn-lblhead"><span class="lbl-chip" style="${labelStyle(c)}">${icon('tag', 'sm')} ${esc((l && l.t) || n.title)}</span><small class="muted">Bloco da etiqueta • ${l ? `usada ${l.n} vez(es)` : 'ninguém usa ainda'}</small></span>`;
}
// quem usa a etiqueta: NPCs (com imagem, papel e as outras etiquetas) e blocos do Caderno
function drawLabelUsers(host, n) {
  const has = (d) => cleanLabels(d.labels).some((x) => x.t.toLowerCase() === n.labelKey);
  const npcs = (S.npcs || []).filter(has).sort((a, b) => String(a.name).localeCompare(b.name));
  const blocks = S.notes.filter((x) => x.id !== n.id && has(x));
  host.innerHTML = `<div class="cdn-sh">${icon('drama', 'sm')} NPCs com esta etiqueta <small>${npcs.length}</small></div>
    ${npcs.length ? `<div class="cdn-npcs">${npcs.map((p) => `<button type="button" class="cdn-npc" data-npc="${esc(p.id)}" title="Abrir a ficha de ${esc(p.name)}">
        <span class="cdn-npc-av" style="${(p.images || [])[0] ? `background-image:url('${esc(p.images[0].url)}')` : `background:${esc(p.tokenColor || '#c678dd')}`}">${(p.images || [])[0] ? '' : esc(String(p.name || '?').charAt(0).toUpperCase())}</span>
        <span class="cdn-npc-tx"><b>${esc(p.name)}</b><small>${esc([p.role, p.attitude].filter(Boolean).join(' • '))}</small>${labelChips(cleanLabels(p.labels).filter((x) => x.t.toLowerCase() !== n.labelKey), { small: true, max: 3 })}</span></button>`).join('')}</div>`
      : '<p class="muted small">Nenhum NPC tem esta etiqueta ainda. Ponha a etiqueta no cadastro do NPC (NPCs › Editar › Etiquetas).</p>'}
    ${blocks.length ? `<div class="cdn-sh">${icon('file-text', 'sm')} Blocos com esta etiqueta <small>${blocks.length}</small></div><ul class="cdn-list">${blocks.map((x) => `<li data-open="${esc(x.id)}"><i class="cdn-dot" style="${x.color ? `background:${esc(x.color)}` : ''}"></i>${esc(x.title)}</li>`).join('')}</ul>` : ''}`;
  $$('[data-npc]', host).forEach((b) => (b.onclick = () => {
    ctx.openItemId = b.dataset.npc;
    ctx.go('npcs');
  }));
  $$('[data-open]', host).forEach((li) => (li.onclick = () => open(li.dataset.open)));
}

// ---------- árvore (esquerda) ----------
// "#3" ao lado do bloco de sessão na árvore: apagado se já foi jogada, em destaque se é a próxima
function sessBadge(id) {
  const s = S.sessions.find((x) => x.id === id);
  if (!s || s.number == null || s.number === '') return '';
  const lv = liveSess();
  const st = lv && lv.id === id ? 'live' : sessPlayed(s) ? 'played' : (sessLastNext(S.sessions).next || {}).id === id ? 'next' : '';
  return `<span class="cdn-snum ${st}">#${esc(s.number)}</span>`;
}
function drawTree() {
  const tree = $('.cdn-tree', S.el);
  if (!tree) return;
  // busca/etiqueta: mostra quem combina e os blocos acima dele
  let show = null;
  if (S.q || S.tag || S.lbl) {
    show = new Set();
    for (const n of S.notes) {
      const hit = (!S.q || norm(n.title).includes(S.q) || norm(n.text).includes(S.q) || lblsOf(n).some((l) => l.includes(S.q))) && (!S.tag || tagsOf(n).includes(S.tag)) && (!S.lbl || lblsOf(n).includes(S.lbl));
      if (hit) chain(n).forEach((a) => show.add(a.id));
    }
  }
  const row = (n, depth) => {
    if (show && !show.has(n.id)) return '';
    const ch = kids(n.id);
    const isOpen = show ? true : S.open.has(n.id);
    return `<div class="cdn-node${n.id === S.curId ? ' cur' : ''}" data-id="${esc(n.id)}" draggable="true" style="--d:${depth}">
        <button class="cdn-car${ch.length ? '' : ' none'}" data-tog="${esc(n.id)}">${ch.length ? icon(isOpen ? 'chevron-down' : 'chevron-right', 'sm') : ''}</button>
        ${n.sessionId ? `<span class="cdn-sic${liveSess() && liveSess().id === n.sessionId ? ' live' : ''}" title="Sessão de jogo">${icon('calendar-days', 'sm')}</span>` : `<i class="cdn-dot" style="${n.color ? `background:${esc(n.color)}` : ''}"></i>`}<span class="cdn-nt">${esc(n.title || 'Sem título')}</span>${cleanLabels(n.labels).length ? `<span class="cdn-ldots">${cleanLabels(n.labels).slice(0, 4).map((l) => `<i style="background:${esc(l.c)}" title="${esc(l.t)}"></i>`).join('')}</span>` : ''}${n.sessionId ? sessBadge(n.sessionId) : ''}${ch.length ? `<small>${ch.length}</small>` : ''}
      </div>${ch.length && isOpen ? ch.map((c) => row(c, depth + 1)).join('') : ''}`;
  };
  tree.innerHTML = `<div class="cdn-node cdn-rootnode${S.curId === S.root.id ? ' cur' : ''}" data-id="${esc(S.root.id)}" style="--d:0">${icon('book-open', 'sm')}<span class="cdn-nt">${esc(S.root.title || 'Visão geral')}</span>${cleanLabels(S.root.labels).length ? `<span class="cdn-ldots">${cleanLabels(S.root.labels).slice(0, 4).map((l) => `<i style="background:${esc(l.c)}" title="${esc(l.t)}"></i>`).join('')}</span>` : ''}</div>
    ${kids(S.root.id).map((n) => row(n, 0)).join('') || (show ? '<p class="muted small cdn-none">Nada encontrado.</p>' : '<p class="muted small cdn-none">Nenhum bloco ainda. Clique em <b>+ Bloco</b>.</p>')}`;
  $$('.cdn-node', tree).forEach((d) => {
    d.onclick = (e) => {
      if (e.target.closest('[data-tog]')) return;
      open(d.dataset.id);
    };
    d.oncontextmenu = (e) => {
      e.preventDefault();
      blockMenu(byId(d.dataset.id), e.clientX, e.clientY);
    };
  });
  $$('[data-tog]', tree).forEach((b) => (b.onclick = () => {
    const id = b.dataset.tog;
    S.open.has(id) ? S.open.delete(id) : S.open.add(id);
    saveUI();
    drawTree();
  }));
  // arrastar: em cima = antes, meio = dentro, embaixo = depois
  let dragId = null;
  const zone = (d, e) => {
    const r = d.getBoundingClientRect();
    const f = (e.clientY - r.top) / r.height;
    return d.classList.contains('cdn-rootnode') ? 'in' : f < 0.28 ? 'before' : f > 0.72 ? 'after' : 'in';
  };
  $$('.cdn-node', tree).forEach((d) => {
    d.ondragstart = (e) => {
      dragId = d.dataset.id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
    };
    d.ondragover = (e) => {
      if (!dragId || dragId === d.dataset.id) return;
      e.preventDefault();
      $$('.cdn-node', tree).forEach((x) => x.classList.remove('dz-before', 'dz-after', 'dz-in'));
      d.classList.add('dz-' + zone(d, e));
    };
    d.ondragleave = () => d.classList.remove('dz-before', 'dz-after', 'dz-in');
    d.ondrop = (e) => {
      e.preventDefault();
      const n = byId(dragId);
      const t = byId(d.dataset.id);
      const z = zone(d, e);
      dragId = null;
      if (!n || !t || n === t) return drawTree();
      if (z === 'in') moveBlock(n, t.id);
      else {
        const sib = kids(t.parentId).filter((x) => x !== n);
        const i = sib.indexOf(t);
        moveBlock(n, t.parentId, z === 'before' ? t.id : (sib[i + 1] || {}).id);
      }
      drawTree();
      drawMain();
    };
  });
  // etiquetas
  const tags = {};
  for (const n of S.notes) for (const t of new Set(tagsOf(n))) tags[t] = (tags[t] || 0) + 1;
  const tl = Object.entries(tags).sort((a, b) => b[1] - a[1]);
  const ll = collectLabels(S.notes);
  if (S.lbl && !ll.some((l) => l.t.toLowerCase() === S.lbl)) S.lbl = null;
  $('.cdn-tags', S.el).innerHTML = (ll.length ? `<div class="cdn-tagh">${icon('tag', 'sm')} Etiquetas</div><div class="cdn-lbls">${ll.map((l) => `<button type="button" class="lbl-chip${S.lbl === l.t.toLowerCase() ? ' on' : S.lbl ? ' off' : ''}" style="${labelStyle(l.c)}" data-lbl="${esc(l.t.toLowerCase())}">${esc(l.t)} <small>${l.n}</small></button>`).join('')}</div>` : '') +
    (tl.length ? `<div class="cdn-tagh">${icon('hash', 'sm')} #Palavras-chave</div>${tl.map(([t, c]) => `<button class="cdn-tag${S.tag === t ? ' on' : ''}" data-tag="${esc(t)}">#${esc(t)} <small>${c}</small></button>`).join('')}` : '');
  $$('[data-tag]', S.el).forEach((b) => (b.onclick = () => {
    S.tag = S.tag === b.dataset.tag ? null : b.dataset.tag;
    drawTree();
  }));
  $$('[data-lbl]', S.el).forEach((b) => (b.onclick = () => {
    S.lbl = S.lbl === b.dataset.lbl ? null : b.dataset.lbl;
    drawTree();
  }));
  // com uma etiqueta escolhida: botão para abrir o bloco dela (descrição + NPCs)
  const lsel = S.lbl && ll.find((l) => l.t.toLowerCase() === S.lbl);
  if (lsel) {
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'btn small cdn-lblgo';
    go.innerHTML = `${icon('arrow-up-right', 'sm')} Abrir o bloco de “${esc(lsel.t)}”`;
    go.onclick = async () => {
      const b = await labelBlock(lsel);
      if (!b) return;
      for (const a of chain(b).slice(0, -1)) S.open.add(a.id);
      open(b.id);
    };
    $('.cdn-lbls', S.el).after(go);
  }
}

// ---------- área principal ----------
function drawMain() {
  const main = $('.cdn-main', S.el);
  if (!main) return;
  if (S.cleanup) S.cleanup();
  S.cleanup = null;
  const n = byId(S.curId) || S.root;
  const crumbs = chain(n);
  main.innerHTML = `<div class="cdn-top">
      <div class="cdn-crumbs">${crumbs.map((c, i) => `<button data-go="${esc(c.id)}">${i ? '' : icon('book-open', 'sm')}${esc(c.title || 'Sem título')}</button>`).join(`<span>${icon('chevron-right', 'sm')}</span>`)}</div>
      <div class="cdn-modes">
        <button data-mode="text" class="${S.mode === 'text' ? 'on' : ''}" title="O texto do bloco">${icon('file-text', 'sm')} Texto</button>
        <button data-mode="board" class="${S.mode === 'board' ? 'on' : ''}" title="Os blocos de dentro como cartões num quadro">${icon('layers', 'sm')} Quadro <small>${kids(n.id).length}</small></button>
        <button data-mode="graph" class="${S.mode === 'graph' ? 'on' : ''}" title="Mapa de ligações de todos os blocos">${icon('waypoints', 'sm')} Mapa</button>
      </div><button type="button" class="help-btn" data-help title="Tutorial: o que dá para fazer aqui e como usar">${icon('info', 'sm')} Como usar</button>
    </div><div class="cdn-body"></div>`;
  $$('[data-go]', main).forEach((b) => (b.onclick = () => open(b.dataset.go)));
  $('[data-help]', main).onclick = notebookTour;
  $$('[data-mode]', main).forEach((b) => (b.onclick = () => {
    S.mode = b.dataset.mode;
    saveUI();
    drawMain();
  }));
  const body = $('.cdn-body', main);
  if (S.mode === 'board') drawBoard(body, n);
  else if (S.mode === 'graph') drawGraph(body);
  else drawText(body, n);
}

// ---------- markdown ----------
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (a, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = s.replace(/!\[([^\]\n]*)\]\(([^)\s]+)\)/g, (a, alt, url) => (/^(https?:\/\/|\/uploads\/|data:image\/)/i.test(url) ? `<img class="cdn-img" src="${url}" alt="${alt}">` : a));
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = s.replace(LINK_RE, (a, target, alias) => {
    const t = target.trim();
    const label = (alias || t).trim();
    const n = noteByTitle(t);
    if (n) return `<a class="wl" data-note="${esc(n.id)}" style="${n.color ? `--wc:${esc(n.color)}` : ''}">${label}</a>`;
    const e = entByName(t);
    if (e) return `<a class="wl ent" data-ent="${esc(e.col + ':' + e.id)}">${icon(e.ic, 'sm')}${label}</a>`;
    return `<a class="wl new" data-new="${t}" title="Bloco ainda não existe: clique para criar">${label}</a>`;
  });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>').replace(/~~([^~\n]+)~~/g, '<s>$1</s>').replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
  s = s.replace(TAG_RE, (a, pre, t) => `${pre}<a class="cdn-tagl" data-tag="${t.toLowerCase()}">#${t}</a>`);
  return s.replace(/\u0000(\d+)\u0000/g, (a, i) => `<code>${codes[i]}</code>`);
}
const CALLOUTS = { nota: 'info', info: 'info', dica: 'lightbulb', aviso: 'triangle-alert', perigo: 'flame', segredo: 'eye-off', citacao: 'quote', citação: 'quote' };
// tutorial do Caderno: troca sozinho entre Texto, Quadro e Mapa conforme o passo
function notebookTour() {
  const setMode = (m) => {
    if (!m || S.mode === m) return;
    S.mode = m;
    drawMain();
  };
  setMode('text');
  startTour('notebook', NOTEBOOK_TOUR, { before: (s) => new Promise((res) => {
    setMode(s.mode);
    requestAnimationFrame(() => setTimeout(res, 60));
  }) });
}

function render(text) {
  // link vazio ([[]]) não aparece (sobra de um clique no botão de link sem escolher nada)
  text = String(text || '').replace(/\[\[\s*\]\]/g, '');
  const lines = esc(text || '').split(/\r?\n/);
  let out = '';
  let list = null; // 'ul' | 'ol'
  let para = [];
  const flushPara = () => {
    if (para.length) out += `<p>${para.map(inline).join('<br>')}</p>`;
    para = [];
  };
  const closeList = () => {
    if (list) out += `</${list}>`;
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^```/.test(l)) {
      flushPara();
      closeList();
      const buf = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) buf.push(lines[i]);
      out += `<pre><code>${buf.join('\n')}</code></pre>`;
      continue;
    }
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) {
      flushPara();
      closeList();
      out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) {
      flushPara();
      closeList();
      out += '<hr>';
    } else if (/^&gt;/.test(l)) {
      flushPara();
      closeList();
      const buf = [];
      for (; i < lines.length && /^&gt;/.test(lines[i]); i++) buf.push(lines[i].replace(/^&gt;\s?/, ''));
      i--;
      const co = buf[0] && buf[0].match(/^\[!([\p{L}]+)\]\s*(.*)$/u);
      if (co) {
        const k = co[1].toLowerCase();
        out += `<div class="cdn-callout c-${esc(k)}"><div class="cdn-co-t">${icon(CALLOUTS[k] || 'info', 'sm')} ${inline(co[2] || co[1])}</div>${buf.slice(1).map(inline).join('<br>')}</div>`;
      } else out += `<blockquote>${buf.map(inline).join('<br>')}</blockquote>`;
    } else if (/^\|.*\|\s*$/.test(l)) {
      flushPara();
      closeList();
      const rows = [];
      for (; i < lines.length && /^\|.*\|\s*$/.test(lines[i]); i++) rows.push(lines[i]);
      i--;
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(rows[1] && /^\|[\s:|-]+\|$/.test(rows[1].trim()) ? 2 : 1);
      out += `<table class="cdn-table"><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    } else if ((m = l.match(/^\s*[-*]\s+\[( |x|X)\]\s?(.*)$/))) {
      flushPara();
      if (list !== 'ul') {
        closeList();
        out += '<ul class="cdn-tasks">';
        list = 'ul';
      }
      out += `<li class="task${m[1] !== ' ' ? ' done' : ''}"><input type="checkbox" data-line="${i}" ${m[1] !== ' ' ? 'checked' : ''}>${inline(m[2])}</li>`;
    } else if ((m = l.match(/^\s*[-*]\s+(.*)$/))) {
      flushPara();
      if (list !== 'ul') {
        closeList();
        out += '<ul>';
        list = 'ul';
      }
      out += `<li>${inline(m[1])}</li>`;
    } else if ((m = l.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flushPara();
      if (list !== 'ol') {
        closeList();
        out += '<ol>';
        list = 'ol';
      }
      out += `<li>${inline(m[1])}</li>`;
    } else if (!l.trim()) {
      flushPara();
      closeList();
    } else {
      closeList();
      para.push(l);
    }
  }
  flushPara();
  closeList();
  return rollHTML(out);
}
// cliques dentro do texto lido: links, etiquetas e tarefas
function bindRendered(box, n, rerender) {
  box.onclick = async (e) => {
    const a = e.target.closest('a.wl, a.cdn-tagl');
    if (a) {
      e.preventDefault();
      hidePreview();
      if (a.dataset.note) return open(a.dataset.note);
      if (a.dataset.tag) {
        S.tag = a.dataset.tag;
        return drawTree();
      }
      if (a.dataset.ent) {
        const [col] = a.dataset.ent.split(':');
        const ent = S.ents.find((x) => x.col + ':' + x.id === a.dataset.ent);
        toast(`Abrindo ${ent ? ent.name : ''} em ${ent ? ent.kind + 's' : col}`);
        if (ent && ent.col === 'npcs') ctx.openItemId = ent.id;
        return ctx.go(ent ? ent.view : col);
      }
      if (a.dataset.new) {
        const c = await createBlock(n.id, TEMPLATES[0], { title: a.dataset.new });
        toast(`Bloco "${c.title}" criado dentro de "${n.title}"`);
        return open(c.id);
      }
    }
    const cb = e.target.closest('input[type=checkbox][data-line]');
    if (cb) {
      const lines = String(n.text || '').split(/\r?\n/);
      const i = Number(cb.dataset.line);
      lines[i] = lines[i].replace(/\[( |x|X)\]/, cb.checked ? '[x]' : '[ ]');
      n.text = lines.join('\n');
      persist(n);
      if (rerender) rerender();
    }
  };
  box.onmouseover = (e) => {
    const a = e.target.closest('a.wl');
    if (a && !a.classList.contains('new')) showPreview(a);
  };
  box.onmouseout = (e) => {
    if (e.target.closest('a.wl')) hidePreview();
  };
}
// prévia ao passar o mouse sobre um link (como no Obsidian)
let pvTimer = null;
function showPreview(a) {
  clearTimeout(pvTimer);
  pvTimer = setTimeout(() => {
    hidePreview(true);
    let html = '';
    if (a.dataset.note) {
      const n = byId(a.dataset.note);
      if (!n) return;
      html = `<div class="cdn-pv-h">${icon('file-text', 'sm')} ${esc(n.title)}${kids(n.id).length ? ` <small>${kids(n.id).length} blocos dentro</small>` : ''}</div><div class="cdn-md">${render(String(n.text || '').slice(0, 900)) || '<p class="muted">Bloco vazio.</p>'}</div>`;
    } else if (a.dataset.ent) {
      const e = S.ents.find((x) => x.col + ':' + x.id === a.dataset.ent);
      if (!e) return;
      html = `<div class="cdn-pv-h">${icon(e.ic, 'sm')} ${esc(e.name)} <small>${esc(e.kind)}</small></div>${e.info ? `<p class="muted small">${esc(e.info)}</p>` : ''}${e.text ? `<div class="cdn-md">${render(String(e.text).slice(0, 600))}</div>` : ''}<p class="muted small">Clique para abrir.</p>`;
    }
    const pv = document.createElement('div');
    pv.className = 'cdn-pv';
    pv.innerHTML = html;
    document.body.appendChild(pv);
    const r = a.getBoundingClientRect();
    pv.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pv.offsetWidth - 8)) + 'px';
    pv.style.top = (r.bottom + 6 + pv.offsetHeight > window.innerHeight ? Math.max(8, r.top - pv.offsetHeight - 6) : r.bottom + 6) + 'px';
  }, 350);
}
function hidePreview(keepTimer) {
  if (!keepTimer) clearTimeout(pvTimer);
  document.querySelectorAll('.cdn-pv').forEach((x) => x.remove());
}

// painel ao lado do texto: blocos de dentro, quem menciona, links e etiquetas (atualiza enquanto se digita)
function drawSide(box, n) {
  const s = sessOf(n);
  if (s) {
    const top = document.createElement('div');
    box.innerHTML = '';
    box.appendChild(top);
    const rest = document.createElement('div');
    box.appendChild(rest);
    drawSessionPanel(top, n, s);
    return drawSideRest(rest, n);
  }
  drawSideRest(box, n);
}
// blocos editados no painel de apoio: atualiza a sessão em memória e redesenha os cartões (se não estiver digitando neles)
window.addEventListener('mdm:session-saved', (e) => {
  const d = e.detail || {};
  if (d.from === 'notebook' || !d.patch || !d.patch.noteBlocks) return;
  const s = (S.sessions || []).find((x) => x.id === d.id);
  if (!s) return;
  s.noteBlocks = JSON.parse(JSON.stringify(d.patch.noteBlocks));
  const box = document.querySelector('.cdn-snotes');
  if (box && box.dataset.sid === s.id && !box.contains(document.activeElement)) drawSessNotes(box, s);
});
// Blocos de anotação da sessão: cartões embaixo do texto (no jogo, ficam no painel de apoio, em "Anotações da sessão")
const SNOTES_KEY = 'mdm.cdnSnotesClosed';
function drawSessNotes(box, s) {
  if (!box) return;
  let closed = false;
  try {
    closed = localStorage.getItem(SNOTES_KEY) === '1';
  } catch {}
  const blocks = s.noteBlocks || [];
  box.dataset.sid = s.id;
  box.classList.toggle('closed', closed);
  box.innerHTML = `<div class="cdn-snh">
      <button class="cdn-sntog" data-nbtog title="${closed ? 'Mostrar' : 'Recolher'}">${icon(closed ? 'chevron-right' : 'chevron-down', 'sm')}${icon('pencil', 'sm')} Blocos de anotação <small>${blocks.length}</small></button>
      <span class="muted small cdn-snhint" title="Pistas, falas, loot... Na mesa virtual, eles aparecem no painel de apoio, em &quot;Anotações da sessão&quot;.">Para ter à mão no jogo (na mesa, ficam no painel de apoio)</span>
      <span class="spacer"></span><button class="btn small" data-nbadd>${icon('plus', 'sm')} Bloco de anotação</button></div>
    ${closed ? '' : blocks.length
      ? `<div class="cdn-nbs">${blocks.map((b, i) => `<div class="cdn-nb ${b.done ? 'done' : ''}"><div class="cdn-nbt"><input data-nbt="${i}" value="${esc(b.title || '')}" placeholder="Título"><button class="cdn-nbi ${b.done ? 'on' : ''}" data-nbdone="${i}" title="${b.done ? 'Desmarcar' : 'Já aconteceu na sessão'}">${icon('check', 'sm')}</button><button class="cdn-nbi" data-nbdel="${i}" title="Apagar">${icon('trash-2', 'sm')}</button></div><textarea rows="6" data-nbx="${i}" placeholder="Escreva aqui...">${esc(b.text || '')}</textarea></div>`).join('')}</div>`
      : '<p class="muted small cdn-snempty">Nenhum bloco ainda. Crie um para cada coisa que você quer ter à mão no jogo.</p>'}`;
  const redraw = () => drawSessNotes(box, s);
  const nbs = () => s.noteBlocks || [];
  $('[data-nbtog]', box).onclick = () => {
    try {
      localStorage.setItem(SNOTES_KEY, closed ? '0' : '1');
    } catch {}
    redraw();
  };
  $('[data-nbadd]', box).onclick = () => {
    try {
      localStorage.setItem(SNOTES_KEY, '0');
    } catch {}
    saveSession(s, { noteBlocks: [...nbs(), { id: uid(), title: '', text: '' }] }, 0);
    redraw();
    $$('[data-nbt]', box).slice(-1)[0]?.focus();
  };
  $$('[data-nbt]', box).forEach((inp) => (inp.oninput = () => {
    nbs()[inp.dataset.nbt].title = inp.value;
    saveSession(s, { noteBlocks: nbs() });
  }));
  $$('[data-nbx]', box).forEach((ta) => (ta.oninput = () => {
    nbs()[ta.dataset.nbx].text = ta.value;
    saveSession(s, { noteBlocks: nbs() });
  }));
  $$('[data-nbdone]', box).forEach((b) => (b.onclick = () => {
    const x = nbs()[b.dataset.nbdone];
    x.done = !x.done;
    saveSession(s, { noteBlocks: nbs() }, 0);
    redraw();
  }));
  $$('[data-nbdel]', box).forEach((b) => (b.onclick = () => {
    saveSession(s, { noteBlocks: nbs().filter((_, i) => i !== Number(b.dataset.nbdel)) }, 0);
    redraw();
  }));
}
// Painel da sessão de jogo: iniciar/encerrar e dados da sessão
function drawSessionPanel(box, n, s) {
  const live = liveSess();
  const isLive = live && live.id === s.id;
  const fmt = (min) => (min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min} min`);
  box.innerHTML = `<div class="cdn-sec cdn-sess">
      <div class="cdn-sh">${icon('calendar-days', 'sm')} Sessão de jogo${isLive ? '<span class="cdn-live">ao vivo</span>' : ''}</div>
      ${isLive
        ? `<p class="small cdn-sesst">Em andamento desde ${new Date(live.startedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. Ao encerrar, os jogadores saem da mesa e da voz.</p><button class="btn danger cdn-sbtn" data-sess="end">${icon('square', 'sm')} Encerrar sessão</button>`
        : `<button class="btn primary cdn-sbtn" data-sess="start" ${live ? `title="Já existe uma sessão em andamento: ${esc(live.title)}"` : ''}>${icon('play', 'sm')} Iniciar sessão</button>${s.durationMin ? `<p class="muted small cdn-sesst">Última vez durou ${fmt(s.durationMin)}.</p>` : ''}`}
      <div class="cdn-seq"><span class="cdn-seql">Sequência</span><div class="cdn-seqbox"></div></div>
      <div class="cdn-sgrid"><label>Nº<input type="number" min="1" data-s="number" value="${esc(s.number ?? '')}"></label><label>Data<input type="date" data-s="date" value="${esc(s.date || '')}"></label></div>
      <label class="cdn-sfield">Resumo para os jogadores<textarea rows="2" data-s="summary" placeholder="Aparece no Início dos jogadores">${esc(s.summary || '')}</textarea></label>
      <label class="cdn-schk"><input type="checkbox" data-s="played" ${sessPlayed(s) ? 'checked' : ''}> Já jogada</label>
      <label class="cdn-schk"><input type="checkbox" data-s="hidden" ${s.hidden ? 'checked' : ''}> Oculta dos jogadores</label>
    </div>`;
  const sb = $('[data-sess]', box);
  sb.onclick = async () => {
    if (!ctx.session) return toast('Abra a Mesa Virtual uma vez para conectar a mesa', 'error');
    if (sb.dataset.sess === 'start') await ctx.startSession(s);
    else await ctx.endSession();
  };
  $$('[data-s]', box).forEach((inp) => {
    const k = inp.dataset.s;
    const ev = inp.type === 'checkbox' || inp.type === 'date' ? 'onchange' : 'oninput';
    inp[ev] = () => saveSession(s, { [k]: inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? (inp.value === '' ? null : Number(inp.value)) : inp.value });
  });
  // sequência #1 #2 #3...: mostra em qual sessão o mestre está; clicar abre a sessão
  const drawSeq = () => {
    const sb2 = $('.cdn-seqbox', box);
    const lv = liveSess();
    sb2.innerHTML = sessSeqHTML(S.sessions, { sel: s.id, liveId: lv && lv.id });
    $$('[data-sseq]', sb2).forEach((b) => (b.onclick = () => {
      const t = S.notes.find((x) => x.sessionId === b.dataset.sseq);
      if (t) open(t.id, 'text');
    }));
  };
  drawSeq();
  const numInp = $('[data-s=number]', box);
  numInp.onchange = () => {
    drawSeq();
    drawTree();
  };
  $('[data-s=played]', box).onchange = (e) => {
    saveSession(s, { played: e.target.checked }, 0);
    drawSeq();
    drawTree();
  };
}
function drawSideRest(box, n) {
  const ch = kids(n.id);
  const bl = backlinks(n);
  const out = [...new Set(linksOf(n))];
  const tags = [...new Set(tagsOf(n))];
  box.innerHTML = `      <div class="cdn-sec"><div class="cdn-sh">${icon('list-tree', 'sm')} Blocos dentro <span class="spacer"></span><button class="btn small" data-addkid title="Novo bloco dentro deste">${icon('plus', 'sm')}</button></div>
        ${ch.length ? `<ul class="cdn-list">${ch.map((c) => `<li data-open="${esc(c.id)}"><i class="cdn-dot" style="${c.color ? `background:${esc(c.color)}` : ''}"></i>${esc(c.title)}${kids(c.id).length ? `<small>${kids(c.id).length}</small>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">Nenhum ainda. Blocos dentro deste formam uma nova camada (veja em Quadro).</p>'}</div>
      <div class="cdn-sec"><div class="cdn-sh">${icon('corner-down-right', 'sm')} Mencionado em</div>
        ${bl.length ? `<ul class="cdn-list">${bl.map((x) => `<li data-open="${esc(x.id)}">${esc(x.title)}</li>`).join('')}</ul>` : '<p class="muted small">Nenhum bloco tem [[link]] para este ainda.</p>'}</div>
      ${out.length ? `<div class="cdn-sec"><div class="cdn-sh">${icon('arrow-up-right', 'sm')} Links deste bloco</div><ul class="cdn-list">${out.map((t) => {
        const x = noteByTitle(t);
        const e = !x && entByName(t);
        return `<li ${x ? `data-open="${esc(x.id)}"` : ''} class="${x || e ? '' : 'missing'}">${e ? icon(e.ic, 'sm') : ''}${esc(t)}${x || e ? '' : ' <small>não existe</small>'}</li>`;
      }).join('')}</ul></div>` : ''}
      ${tags.length ? `<div class="cdn-sec"><div class="cdn-sh">${icon('hash', 'sm')} Etiquetas</div>${tags.map((t) => `<button class="cdn-tag" data-ftag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : ''}
      ${n.root ? '' : `<div class="cdn-sec cdn-meta"><button class="btn small ghost" data-color>${icon('palette', 'sm')} Cor</button><button class="btn small ghost danger" data-del>${icon('trash-2', 'sm')} Excluir</button></div>`}`;
  $$('[data-open]', box).forEach((li) => (li.onclick = () => open(li.dataset.open)));
  $$('[data-ftag]', box).forEach((b) => (b.onclick = () => {
    S.tag = b.dataset.ftag;
    drawTree();
  }));
  $('[data-addkid]', box).onclick = (e) => newMenu(e.currentTarget, n.id);
  const cb = $('[data-color]', box);
  if (cb) cb.onclick = (e) => colorMenu(n, e.clientX, e.clientY);
  const db = $('[data-del]', box);
  if (db) db.onclick = () => removeBlock(n);
}

// ---------- Texto ----------
function drawText(body, n) {
  body.innerHTML = `<div class="cdn-text">
    <div class="cdn-doc">
      <input class="cdn-title" value="${esc(n.title)}" placeholder="Título do bloco">
      <div class="cdn-lblrow" title="Etiquetas coloridas: características importantes deste bloco (ex.: Em guerra com o Clã Rubro). Enter adiciona; clique na bolinha para trocar a cor."></div>
      <div class="cdn-tools">
        <div class="cdn-fmt">
          <button data-fmt="h" title="Título (#)">${icon('heading', 'sm')}</button><button data-fmt="b" title="Negrito (Ctrl+B)">${icon('bold', 'sm')}</button><button data-fmt="i" title="Itálico (Ctrl+I)">${icon('italic', 'sm')}</button>
          <button data-fmt="ul" title="Lista">${icon('list', 'sm')}</button><button data-fmt="task" title="Tarefa">${icon('list-checks', 'sm')}</button><button data-fmt="quote" title="Citação / texto para ler em voz alta">${icon('quote', 'sm')}</button>
          <button data-fmt="callout" title="Caixa de destaque (nota, dica, aviso, segredo)">${icon('sticker', 'sm')}</button><button data-fmt="link" title="Link para outro bloco: [[ ]]">${icon('link', 'sm')}</button><button data-fmt="img" title="Imagem (ou cole uma imagem direto no texto)">${icon('image', 'sm')}</button>
        </div><span class="spacer"></span>
        <div class="cdn-tm"><button data-tm="edit" class="${S.tmode === 'edit' ? 'on' : ''}" title="Só editar">${icon('pencil', 'sm')}</button><button data-tm="split" class="${S.tmode === 'split' ? 'on' : ''}" title="Editar e ver lado a lado">${icon('columns-2', 'sm')}</button><button data-tm="read" class="${S.tmode === 'read' ? 'on' : ''}" title="Só ler (Ctrl+E alterna)">${icon('book-open', 'sm')}</button></div>
      </div>
      <div class="cdn-panes m-${S.tmode}">
        <textarea class="cdn-ed" spellcheck="true" placeholder="Escreva aqui. **negrito**, *itálico*, # títulos, - listas, - [ ] tarefas, > citações, [[links]] e #etiquetas.">${esc(n.text || '')}</textarea>
        <div class="cdn-md cdn-read"></div>
      </div>
      ${sessOf(n) ? '<section class="cdn-snotes"></section>' : ''}
      ${n.labelKey ? '<section class="cdn-lblusers"></section>' : ''}
    </div>
    <aside class="cdn-side"></aside>
  </div>`;
  if (sessOf(n)) drawSessNotes($('.cdn-snotes', body), sessOf(n));
  if (n.labelKey) drawLabelHead($('.cdn-lblrow', body), n);
  else
    labelEditor($('.cdn-lblrow', body), {
      value: n.labels || [],
      suggest: collectLabels(S.notes, S.npcs),
      linkable: true,
      onChange: (list) => {
        n.labels = list;
        persist(n, 200);
        drawTree();
      }
    });
  if (n.labelKey) drawLabelUsers($('.cdn-lblusers', body), n);
  const ed = $('.cdn-ed', body);
  const read = $('.cdn-read', body);
  const title = $('.cdn-title', body);
  const paint = () => {
    read.innerHTML = render(n.text) || '<p class="muted">Bloco vazio. Clique no lápis para escrever.</p>';
  };
  paint();
  bindRendered(read, n, () => {
    ed.value = n.text;
    paint();
  });
  let pt;
  ed.oninput = () => {
    n.text = ed.value;
    persist(n);
    clearTimeout(pt);
    pt = setTimeout(paint, 160);
    autocomplete(ed, n);
  };
  title.onchange = () => {
    renameBlock(n, title.value);
    title.value = n.title;
    drawTree();
    $$('.cdn-crumbs button', S.el).slice(-1).forEach((b) => (b.lastChild.textContent = n.title));
  };
  title.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      title.blur();
      ed.focus();
    }
  };
  // formatação: lembra onde estava o cursor (clicar num botão tira o foco do texto)
  let caret = null;
  const keepCaret = () => (caret = [ed.selectionStart, ed.selectionEnd]);
  ed.addEventListener('blur', keepCaret);
  ed.addEventListener('keyup', keepCaret);
  ed.addEventListener('mouseup', keepCaret);
  const restoreCaret = () => {
    if (document.activeElement === ed) return;
    const end = ed.value.length;
    const [s, e] = caret || [end, end];
    ed.focus();
    ed.setSelectionRange(Math.min(s, end), Math.min(e, end));
  };
  const wrap = (a, b = a, ph = 'texto') => {
    restoreCaret();
    const s = ed.selectionStart;
    const t = ed.selectionEnd;
    const sel = ed.value.slice(s, t) || ph;
    ed.setRangeText(a + sel + b, s, t, 'end');
    ed.selectionStart = s + a.length;
    ed.selectionEnd = s + a.length + sel.length;
    ed.focus();
    ed.oninput();
  };
  const linePrefix = (p) => {
    restoreCaret();
    const s = ed.selectionStart;
    const ls = ed.value.lastIndexOf('\n', s - 1) + 1;
    ed.setRangeText(p, ls, ls, 'end');
    ed.focus();
    ed.oninput();
  };
  $$('[data-fmt]', body).forEach((b) => (b.onclick = () => {
    if (S.tmode === 'read') {
      S.tmode = 'split';
      saveUI();
      drawMain();
      return;
    }
    const f = b.dataset.fmt;
    if (f === 'b') wrap('**');
    else if (f === 'i') wrap('*');
    else if (f === 'h') linePrefix('## ');
    else if (f === 'ul') linePrefix('- ');
    else if (f === 'task') linePrefix('- [ ] ');
    else if (f === 'quote') linePrefix('> ');
    else if (f === 'callout') wrap('\n> [!segredo] ', '\n> ', 'Título');
    else if (f === 'link') {
      wrap('[[', ']]', '');
      autocomplete(ed, n);
    } else if (f === 'img') pickImage((url) => wrap('![](', ')', url));
  }));
  ed.onkeydown = (e) => {
    if (acKey(e)) return;
    if (e.ctrlKey && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      wrap('**');
    } else if (e.ctrlKey && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      wrap('*');
    } else if (e.key === 'Enter' && !e.shiftKey) {
      // continua a lista na linha seguinte
      const s = ed.selectionStart;
      const ls = ed.value.lastIndexOf('\n', s - 1) + 1;
      const line = ed.value.slice(ls, s);
      const m = line.match(/^(\s*)([-*] \[[ xX]\] |[-*] |\d+[.)] |> )/);
      if (m) {
        e.preventDefault();
        if (line.trim() === m[2].trim()) {
          ed.setRangeText('', ls, s, 'end');
        } else {
          const next = m[2].replace(/\[[xX]\]/, '[ ]').replace(/^(\d+)/, (d) => String(Number(d) + 1));
          ed.setRangeText('\n' + m[1] + next, s, ed.selectionEnd, 'end');
        }
        ed.oninput();
      }
    }
  };
  // colar imagem: envia e põe no texto
  ed.onpaste = (e) => {
    const f = [...(e.clipboardData ? e.clipboardData.files : [])].find((x) => x.type.startsWith('image/'));
    if (!f) return;
    e.preventDefault();
    uploadFile(f, (url) => wrap('![](', ')', url));
  };
  $$('[data-tm]', body).forEach((b) => (b.onclick = () => {
    S.tmode = b.dataset.tm;
    saveUI();
    $('.cdn-panes', body).className = 'cdn-panes m-' + S.tmode;
    $$('[data-tm]', body).forEach((x) => x.classList.toggle('on', x === b));
    if (S.tmode !== 'read') ed.focus();
  }));
  const sideBox = $('.cdn-side', body);
  drawSide(sideBox, n);
  let st;
  ed.addEventListener('input', () => {
    clearTimeout(st);
    st = setTimeout(() => {
      drawSide(sideBox, n);
      drawTree();
    }, 700);
  });
  const key = (e) => {
    if (!body.isConnected) return document.removeEventListener('keydown', key);
    if (e.ctrlKey && e.key.toLowerCase() === 'e' && S.mode === 'text') {
      e.preventDefault();
      $(`[data-tm="${S.tmode === 'read' ? 'split' : 'read'}"]`, body).click();
    }
  };
  document.addEventListener('keydown', key);
  S.cleanup = () => {
    document.removeEventListener('keydown', key);
    closeAc();
    hidePreview();
  };
  if (S.tmode !== 'read' && !n.text) setTimeout(() => ed.focus(), 30);
}
function pickImage(done) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = () => inp.files[0] && uploadFile(inp.files[0], done);
  inp.click();
}
function uploadFile(f, done) {
  const fr = new FileReader();
  fr.onload = async () => {
    try {
      done((await ctx.api.upload(fr.result)).url);
    } catch (e) {
      toast('Falha ao enviar a imagem: ' + e.message, 'error');
    }
  };
  fr.readAsDataURL(f);
}

// ---------- autocompletar [[ ]] ----------
let AC = null;
function caretXY(ta) {
  const div = document.createElement('div');
  const cs = getComputedStyle(ta);
  for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingLeft', 'paddingRight', 'borderTopWidth', 'borderLeftWidth', 'boxSizing', 'whiteSpace', 'wordWrap', 'tabSize']) div.style[p] = cs[p];
  Object.assign(div.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', wordWrap: 'break-word', width: ta.clientWidth + 'px', left: '-9999px', top: '0' });
  div.textContent = ta.value.slice(0, ta.selectionStart);
  const sp = document.createElement('span');
  sp.textContent = '​';
  div.appendChild(sp);
  document.body.appendChild(div);
  const r = ta.getBoundingClientRect();
  const out = { x: r.left + sp.offsetLeft, y: r.top + sp.offsetTop - ta.scrollTop + parseFloat(cs.lineHeight || 20) };
  div.remove();
  return out;
}
function autocomplete(ta, n) {
  const before = ta.value.slice(0, ta.selectionStart);
  const m = before.match(/\[\[([^\]\n|]*)$/);
  if (!m) return closeAc();
  const q = norm(m[1]);
  const opts = [
    ...S.notes.filter((x) => x !== n).map((x) => ({ name: x.title, ic: 'file-text', kind: 'bloco' })),
    ...S.ents.map((e) => ({ name: e.name, ic: e.ic, kind: e.kind }))
  ].filter((o) => o.name && (!q || norm(o.name).includes(q)));
  opts.sort((a, b) => (norm(a.name).startsWith(q) ? 0 : 1) - (norm(b.name).startsWith(q) ? 0 : 1) || a.name.localeCompare(b.name));
  const list = opts.slice(0, 8);
  if (q && !opts.some((o) => norm(o.name) === q)) list.push({ name: m[1].trim(), ic: 'plus', kind: 'novo bloco', create: true });
  if (!list.length) return closeAc();
  if (!AC) {
    AC = { el: document.createElement('div'), i: 0 };
    AC.el.className = 'cdn-ac';
    document.body.appendChild(AC.el);
  }
  AC.ta = ta;
  AC.list = list;
  AC.start = ta.selectionStart - m[1].length;
  AC.i = Math.min(AC.i, list.length - 1);
  const draw = () => {
    AC.el.innerHTML = AC.list.map((o, i) => `<button data-i="${i}" class="${i === AC.i ? 'on' : ''}">${icon(o.ic, 'sm')}<span>${esc(o.name)}</span><small>${esc(o.kind)}</small></button>`).join('');
    $$('[data-i]', AC.el).forEach((b) => (b.onmousedown = (e) => {
      e.preventDefault();
      AC.i = Number(b.dataset.i);
      acPick();
    }));
  };
  AC.draw = draw;
  draw();
  const p = caretXY(ta);
  AC.el.style.left = Math.min(p.x, window.innerWidth - 300) + 'px';
  AC.el.style.top = Math.min(p.y + 4, window.innerHeight - AC.el.offsetHeight - 8) + 'px';
}
function acPick() {
  const o = AC.list[AC.i];
  const ta = AC.ta;
  const after = ta.value.slice(ta.selectionStart);
  const close = after.startsWith(']]') ? 2 : 0;
  ta.setRangeText(o.name + ']]', AC.start, ta.selectionStart + close, 'end');
  closeAc();
  ta.dispatchEvent(new Event('input'));
}
function acKey(e) {
  if (!AC) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    AC.i = (AC.i + (e.key === 'ArrowDown' ? 1 : -1) + AC.list.length) % AC.list.length;
    AC.draw();
    return true;
  }
  if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault();
    acPick();
    return true;
  }
  if (e.key === 'Escape') {
    closeAc();
    return true;
  }
  return false;
}
function closeAc() {
  if (AC) AC.el.remove();
  AC = null;
}

// ---------- Quadro (canvas) ----------
function drawBoard(body, parent) {
  const list = kids(parent.id);
  // quem ainda não tem lugar no quadro ganha um em grade
  let k = 0;
  for (const c of list) {
    if (c.bx == null || c.by == null) {
      c.bx = 40 + (k % 4) * (CARD_W + 40);
      c.by = 40 + Math.floor(k / 4) * (CARD_H + 60);
      k++;
    }
  }
  const cam = S.cams[parent.id] || (S.cams[parent.id] = { x: 0, y: 0, z: 1 });
  let sel = null; // { kind: 'edge'|'group'|'card', id }
  body.innerHTML = `<div class="cdn-board">
      <div class="cdn-world"><svg class="cdn-edges"><defs><marker id="nbArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"></path></marker></defs><g class="cdn-eg"></g><path class="cdn-ghost" hidden></path></svg></div>
      <div class="cdn-btools">
        <button class="btn small primary" data-badd title="Novo bloco no quadro (ou duplo clique num espaço vazio)">${icon('plus', 'sm')} Bloco</button>
        <button class="btn small" data-bgroup title="Um grupo para reunir cartões">${icon('square-dashed-bottom', 'sm')} Grupo</button>
        <button class="btn small" data-bfit title="Enquadrar todos os cartões">${icon('focus', 'sm')}</button>
        <span class="cdn-zoom"></span>
        ${parent.parentId ? `<button class="btn small" data-bup title="Voltar para o quadro da camada de cima">${icon('chevron-up', 'sm')} Camada de cima</button>` : ''}
      </div>
      <div class="cdn-bhint"></div>
    </div>`;
  const board = $('.cdn-board', body);
  const world = $('.cdn-world', body);
  const eg = $('.cdn-eg', body);
  const ghost = $('.cdn-ghost', body);
  const applyCam = () => {
    world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`;
    $('.cdn-zoom', body).textContent = Math.round(cam.z * 100) + '%';
  };
  const toWorld = (cx, cy) => {
    const r = board.getBoundingClientRect();
    return { x: (cx - r.left - cam.x) / cam.z, y: (cy - r.top - cam.y) / cam.z };
  };
  const saveCam = () => {
    clearTimeout(S.camT);
    S.camT = setTimeout(saveUI, 400);
  };
  // grupos
  parent.groups = parent.groups || [];
  parent.edges = parent.edges || [];
  const drawGroups = () => {
    $$('.cdn-group', world).forEach((g) => g.remove());
    for (const g of parent.groups) {
      const d = document.createElement('div');
      d.className = 'cdn-group' + (sel && sel.id === g.id ? ' sel' : '');
      d.dataset.g = g.id;
      d.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;${g.color ? `--gc:${g.color}` : ''}`;
      d.innerHTML = `<div class="cdn-gh"><span>${esc(g.label || 'Grupo')}</span><button data-gdel title="Excluir o grupo (os cartões ficam)">${icon('x', 'sm')}</button></div><div class="cdn-grip"></div>`;
      world.insertBefore(d, world.firstChild);
    }
  };
  const cardHTML = (c) => {
    const n = kids(c.id).length;
    return `<div class="cdn-ch" style="${c.color ? `--cc:${esc(c.color)}` : ''}"><span class="cdn-ct">${esc(c.title)}</span>
        <button data-cin title="Entrar na camada de dentro (quadro deste bloco)">${icon('layers', 'sm')}${n ? `<small>${n}</small>` : ''}</button><button data-cmenu title="Mais opções">${icon('grip-vertical', 'sm')}</button></div>
      ${cleanLabels(c.labels).length ? `<div class="cdn-clbl">${labelChips(c.labels, { max: 3, small: true })}</div>` : ''}
      <div class="cdn-cb cdn-md">${render(c.text) || '<p class="muted small">Duplo clique para escrever.</p>'}</div>
      <i class="cdn-hd r" data-hd></i><i class="cdn-hd l" data-hd></i><i class="cdn-hd t" data-hd></i><i class="cdn-hd b" data-hd></i><div class="cdn-grip" data-cgrip></div>`;
  };
  const drawCards = () => {
    $('.cdn-bhint', body).innerHTML = kids(parent.id).length
      ? '<b>Arraste</b> pelo título • <b>bolinha</b> na borda liga com seta • <b>duplo clique</b> edita • ' + icon('layers', 'sm') + ' entra na camada de dentro • roda = zoom, arrastar o fundo = mover'
      : 'Quadro vazio: <b>duplo clique</b> num espaço para criar um bloco dentro de <b>' + esc(parent.title) + '</b>.';
    $$('.cdn-card', world).forEach((x) => x.remove());
    for (const c of kids(parent.id)) {
      const d = document.createElement('div');
      d.className = 'cdn-card' + (sel && sel.id === c.id ? ' sel' : '');
      d.dataset.c = c.id;
      d.style.cssText = `left:${c.bx}px;top:${c.by}px;width:${c.bw || CARD_W}px;height:${c.bh || CARD_H}px`;
      d.innerHTML = cardHTML(c);
      world.appendChild(d);
      bindRendered($('.cdn-cb', d), c, () => ($('.cdn-cb', d).innerHTML = render(c.text)));
    }
  };
  const box = (c) => ({ x: c.bx, y: c.by, w: c.bw || CARD_W, h: c.bh || CARD_H });
  const anchor = (a, b) => {
    // ponto na borda de a, do lado que olha para b
    const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const dx = cb.x - ca.x;
    const dy = cb.y - ca.y;
    if (Math.abs(dx) * a.h > Math.abs(dy) * a.w) return { x: dx > 0 ? a.x + a.w : a.x, y: ca.y, nx: Math.sign(dx), ny: 0 };
    return { x: ca.x, y: dy > 0 ? a.y + a.h : a.y, nx: 0, ny: Math.sign(dy) };
  };
  const curve = (p, q) => {
    const k = Math.max(40, Math.hypot(q.x - p.x, q.y - p.y) * 0.35);
    return `M${p.x},${p.y} C${p.x + p.nx * k},${p.y + p.ny * k} ${q.x + q.nx * k},${q.y + q.ny * k} ${q.x},${q.y}`;
  };
  const drawEdges = () => {
    let html = '';
    for (const e of parent.edges) {
      const a = byId(e.from);
      const b = byId(e.to);
      if (!a || !b || a.parentId !== parent.id || b.parentId !== parent.id) continue;
      const A = anchor(box(a), box(b));
      const B = anchor(box(b), box(a));
      const d = curve(A, B);
      const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
      html += `<g data-e="${esc(e.id)}" class="${sel && sel.id === e.id ? 'sel' : ''}"><path class="cdn-ehit" d="${d}"></path><path class="cdn-eline" d="${d}" marker-end="url(#nbArrow)" style="${e.color ? `stroke:${esc(e.color)}` : ''}"></path>${e.label ? `<text x="${mid.x}" y="${mid.y - 6}">${esc(e.label)}</text>` : ''}</g>`;
    }
    eg.innerHTML = html;
  };
  const redraw = () => {
    drawGroups();
    drawCards();
    drawEdges();
  };
  applyCam();
  redraw();
  if (!S.cams[parent.id].seen && list.length) {
    S.cams[parent.id].seen = true;
    setTimeout(() => fit(), 0);
  }
  function fit() {
    const cs = kids(parent.id).map(box).concat(parent.groups);
    if (!cs.length) return;
    const x0 = Math.min(...cs.map((b) => b.x));
    const y0 = Math.min(...cs.map((b) => b.y));
    const x1 = Math.max(...cs.map((b) => b.x + b.w));
    const y1 = Math.max(...cs.map((b) => b.y + b.h));
    const r = board.getBoundingClientRect();
    cam.z = Math.max(0.2, Math.min(1.2, Math.min((r.width - 80) / (x1 - x0), (r.height - 120) / (y1 - y0))));
    cam.x = (r.width - (x1 - x0) * cam.z) / 2 - x0 * cam.z;
    cam.y = (r.height - (y1 - y0) * cam.z) / 2 - y0 * cam.z + 20;
    applyCam();
    saveCam();
  }
  // ---- interação ----
  const select = (s) => {
    sel = s;
    $$('.cdn-card,.cdn-group', world).forEach((x) => x.classList.toggle('sel', !!s && (x.dataset.c === s.id || x.dataset.g === s.id)));
    $$('.cdn-eg g', world).forEach((g) => g.classList.toggle('sel', !!s && g.dataset.e === s.id));
  };
  const drag = (e, onMove, onUp) => {
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY };
    const mv = (ev) => onMove((ev.clientX - start.x) / cam.z, (ev.clientY - start.y) / cam.z, ev);
    const up = (ev) => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      if (onUp) onUp(ev);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  board.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    const card = e.target.closest('.cdn-card');
    const grp = e.target.closest('.cdn-group');
    const edge = e.target.closest('.cdn-eg g');
    if (e.target.closest('.cdn-btools') || e.target.closest('textarea,input,button,a,.rl')) return;
    // seta: arrasta da bolinha até outro cartão
    if (e.target.closest('[data-hd]') && card) {
      const from = byId(card.dataset.c);
      ghost.hidden = false;
      return drag(e, (dx, dy, ev) => {
        const p = toWorld(ev.clientX, ev.clientY);
        const A = anchor(box(from), { x: p.x, y: p.y, w: 0, h: 0 });
        ghost.setAttribute('d', curve(A, { x: p.x, y: p.y, nx: -A.nx, ny: -A.ny }));
      }, (ev) => {
        ghost.hidden = true;
        const t = document.elementFromPoint(ev.clientX, ev.clientY);
        const tc = t && t.closest('.cdn-card');
        if (!tc || tc.dataset.c === from.id) return;
        if (parent.edges.some((x) => x.from === from.id && x.to === tc.dataset.c)) return;
        parent.edges.push({ id: uid(), from: from.id, to: tc.dataset.c });
        persist(parent, 0);
        drawEdges();
      });
    }
    if (e.target.closest('[data-cgrip]') && card) {
      const c = byId(card.dataset.c);
      const b0 = box(c);
      return drag(e, (dx, dy) => {
        c.bw = Math.max(160, Math.round(b0.w + dx));
        c.bh = Math.max(90, Math.round(b0.h + dy));
        card.style.width = c.bw + 'px';
        card.style.height = c.bh + 'px';
        drawEdges();
      }, () => persist(c, 0));
    }
    if (card && e.target.closest('.cdn-ch')) {
      const c = byId(card.dataset.c);
      select({ kind: 'card', id: c.id });
      const b0 = { x: c.bx, y: c.by };
      card.classList.add('drag');
      return drag(e, (dx, dy) => {
        c.bx = Math.round(b0.x + dx);
        c.by = Math.round(b0.y + dy);
        card.style.left = c.bx + 'px';
        card.style.top = c.by + 'px';
        drawEdges();
      }, () => {
        card.classList.remove('drag');
        if (c.bx !== b0.x || c.by !== b0.y) persist(c, 0);
      });
    }
    if (card) return select({ kind: 'card', id: card.dataset.c });
    if (grp && e.target.closest('.cdn-grip')) {
      const g = parent.groups.find((x) => x.id === grp.dataset.g);
      const g0 = { ...g };
      return drag(e, (dx, dy) => {
        g.w = Math.max(160, Math.round(g0.w + dx));
        g.h = Math.max(100, Math.round(g0.h + dy));
        grp.style.width = g.w + 'px';
        grp.style.height = g.h + 'px';
      }, () => persist(parent, 0));
    }
    if (grp && e.target.closest('.cdn-gh')) {
      // move o grupo e os cartões que estão dentro dele
      const g = parent.groups.find((x) => x.id === grp.dataset.g);
      select({ kind: 'group', id: g.id });
      const g0 = { x: g.x, y: g.y };
      const inside = kids(parent.id).filter((c) => {
        const b = box(c);
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        return cx > g.x && cx < g.x + g.w && cy > g.y && cy < g.y + g.h;
      }).map((c) => ({ c, x: c.bx, y: c.by, el: $(`.cdn-card[data-c="${c.id}"]`, world) }));
      return drag(e, (dx, dy) => {
        g.x = Math.round(g0.x + dx);
        g.y = Math.round(g0.y + dy);
        grp.style.left = g.x + 'px';
        grp.style.top = g.y + 'px';
        for (const it of inside) {
          it.c.bx = Math.round(it.x + dx);
          it.c.by = Math.round(it.y + dy);
          it.el.style.left = it.c.bx + 'px';
          it.el.style.top = it.c.by + 'px';
        }
        drawEdges();
      }, () => {
        persist(parent, 0);
        inside.forEach((it) => persist(it.c, 0));
      });
    }
    if (edge) return select({ kind: 'edge', id: edge.dataset.e });
    // fundo: mover o quadro
    select(null);
    const c0 = { x: cam.x, y: cam.y };
    board.classList.add('panning');
    drag(e, (dx, dy) => {
      cam.x = c0.x + dx * cam.z;
      cam.y = c0.y + dy * cam.z;
      applyCam();
    }, () => {
      board.classList.remove('panning');
      saveCam();
    });
  });
  board.addEventListener('wheel', (e) => {
    if (e.target.closest('.cdn-cb') && e.target.closest('.cdn-cb').scrollHeight > e.target.closest('.cdn-cb').clientHeight && !e.ctrlKey) return;
    e.preventDefault();
    const r = board.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const z = Math.max(0.15, Math.min(2.5, cam.z * Math.exp(-e.deltaY * 0.0015)));
    cam.x = mx - ((mx - cam.x) * z) / cam.z;
    cam.y = my - ((my - cam.y) * z) / cam.z;
    cam.z = z;
    applyCam();
    saveCam();
  }, { passive: false });
  board.addEventListener('dblclick', async (e) => {
    const card = e.target.closest('.cdn-card');
    const grp = e.target.closest('.cdn-group');
    const edge = e.target.closest('.cdn-eg g');
    if (card) {
      const c = byId(card.dataset.c);
      if (e.target.closest('.cdn-ct')) return inlineTitle(card, c);
      if (e.target.closest('.cdn-cb')) return inlineText(card, c);
      return;
    }
    if (edge) {
      const ed = parent.edges.find((x) => x.id === edge.dataset.e);
      const v = await ask('Texto da seta', 'Texto (deixe vazio para tirar)', ed.label || '');
      if (v === null) return;
      ed.label = v.trim();
      persist(parent, 0);
      return drawEdges();
    }
    if (grp && e.target.closest('.cdn-gh')) {
      const g = parent.groups.find((x) => x.id === grp.dataset.g);
      const v = await ask('Nome do grupo', 'Nome', g.label || '');
      if (v === null) return;
      g.label = v.trim() || 'Grupo';
      persist(parent, 0);
      return drawGroups();
    }
    if (e.target.closest('.cdn-btools')) return;
    const p = toWorld(e.clientX, e.clientY);
    const n = await createBlock(parent.id, TEMPLATES[0], { bx: Math.round(p.x - CARD_W / 2), by: Math.round(p.y - 20) });
    drawCards();
    drawEdges();
    drawTree();
    const d = $(`.cdn-card[data-c="${n.id}"]`, world);
    if (d) inlineTitle(d, n, true);
  });
  board.addEventListener('click', (e) => {
    const card = e.target.closest('.cdn-card');
    if (!card) return;
    const c = byId(card.dataset.c);
    if (e.target.closest('[data-cin]')) open(c.id, 'board');
    else if (e.target.closest('[data-cmenu]')) cardMenu(c, e.clientX, e.clientY);
  });
  board.addEventListener('click', (e) => {
    const b = e.target.closest('[data-gdel]');
    if (!b) return;
    const id = b.closest('.cdn-group').dataset.g;
    parent.groups = parent.groups.filter((g) => g.id !== id);
    persist(parent, 0);
    drawGroups();
  });
  board.addEventListener('contextmenu', (e) => {
    const card = e.target.closest('.cdn-card');
    const edge = e.target.closest('.cdn-eg g');
    if (card) {
      e.preventDefault();
      cardMenu(byId(card.dataset.c), e.clientX, e.clientY);
    } else if (edge) {
      e.preventDefault();
      const ed = parent.edges.find((x) => x.id === edge.dataset.e);
      contextMenu(e.clientX, e.clientY, [
        ['pencil', 'Texto da seta', () => edge.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))],
        ['arrow-left-right', 'Inverter direção', () => {
          [ed.from, ed.to] = [ed.to, ed.from];
          persist(parent, 0);
          drawEdges();
        }],
        ['trash-2', 'Apagar seta', () => {
          parent.edges = parent.edges.filter((x) => x !== ed);
          persist(parent, 0);
          drawEdges();
        }]
      ]);
    }
  });
  function cardMenu(c, x, y) {
    contextMenu(x, y, [
      ['file-text', 'Abrir o texto', () => open(c.id, 'text')],
      ['layers', 'Entrar na camada de dentro', () => open(c.id, 'board')],
      ['palette', 'Cor', () => {
        colorMenu(c, x, y);
      }],
      ['trash-2', 'Excluir bloco', () => removeBlock(c)]
    ]);
  }
  function inlineTitle(card, c, fresh) {
    const t = $('.cdn-ct', card);
    const inp = document.createElement('input');
    inp.className = 'cdn-cti';
    inp.value = c.title;
    t.replaceWith(inp);
    inp.focus();
    inp.select();
    const done = () => {
      renameBlock(c, inp.value);
      drawCards();
      drawEdges();
      drawTree();
    };
    inp.onblur = done;
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') inp.blur();
      if (e.key === 'Escape') {
        inp.value = c.title;
        inp.blur();
      }
      if (e.key === 'Tab' && fresh) {
        e.preventDefault();
        renameBlock(c, inp.value);
        inp.onblur = null;
        drawCards();
        drawTree();
        inlineText($(`.cdn-card[data-c="${c.id}"]`, world), c);
      }
    };
  }
  function inlineText(card, c) {
    const cb = $('.cdn-cb', card);
    const ta = document.createElement('textarea');
    ta.className = 'cdn-cta';
    ta.value = c.text || '';
    ta.placeholder = 'Escreva... (Esc ou clique fora para terminar)';
    cb.replaceWith(ta);
    ta.focus();
    ta.oninput = () => {
      c.text = ta.value;
      persist(c);
      autocomplete(ta, c);
    };
    ta.onkeydown = (e) => {
      if (acKey(e)) return;
      if (e.key === 'Escape') ta.blur();
      e.stopPropagation();
    };
    ta.onblur = () => {
      setTimeout(() => {
        closeAc();
        drawCards();
        drawEdges();
        drawTree();
      }, 120);
    };
  }
  const key = (e) => {
    if (!body.isConnected) return document.removeEventListener('keydown', key);
    if (!sel || e.target.closest('input,textarea')) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (sel.kind === 'edge') {
        parent.edges = parent.edges.filter((x) => x.id !== sel.id);
        persist(parent, 0);
        sel = null;
        drawEdges();
      } else if (sel.kind === 'group') {
        parent.groups = parent.groups.filter((x) => x.id !== sel.id);
        persist(parent, 0);
        sel = null;
        drawGroups();
      } else if (sel.kind === 'card') removeBlock(byId(sel.id));
    }
  };
  document.addEventListener('keydown', key);
  const ro = new ResizeObserver(() => applyCam());
  ro.observe(board);
  S.cleanup = () => {
    document.removeEventListener('keydown', key);
    ro.disconnect();
    closeAc();
    hidePreview();
  };
  $('[data-badd]', body).onclick = (e) => {
    const r = board.getBoundingClientRect();
    const p = toWorld(r.left + r.width / 2, r.top + r.height / 2);
    newMenu(e.currentTarget, parent.id, { bx: Math.round(p.x - CARD_W / 2), by: Math.round(p.y - CARD_H / 2) });
  };
  $('[data-bgroup]', body).onclick = () => {
    const r = board.getBoundingClientRect();
    const p = toWorld(r.left + r.width / 2, r.top + r.height / 2);
    parent.groups.push({ id: uid(), x: Math.round(p.x - 260), y: Math.round(p.y - 170), w: 520, h: 340, label: 'Grupo' });
    persist(parent, 0);
    drawGroups();
  };
  $('[data-bfit]', body).onclick = fit;
  const up = $('[data-bup]', body);
  if (up) up.onclick = () => open(parent.parentId, 'board');
}

// ---------- Mapa de ligações (grafo) ----------
function drawGraph(body) {
  body.innerHTML = `<div class="cdn-graph"><canvas></canvas><div class="cdn-gtools"><label class="chk"><input type="checkbox" data-gpar checked> Mostrar camadas (bloco dentro de bloco)</label><label class="chk"><input type="checkbox" data-gent checked> Incluir NPCs, locais...</label><label class="chk"><input type="checkbox" data-glbl checked> Etiquetas (esfera central + quem a usa)</label></div><div class="cdn-bhint"><b>Clique</b> num ponto para abrir • <b>arraste</b> para mover • roda = zoom • linha cheia = [[link]], tracejada = camada</div></div>`;
  const wrap = $('.cdn-graph', body);
  const cv = $('canvas', wrap);
  const g = cv.getContext('2d');
  let showPar = true;
  let showEnt = true;
  let showLbl = true;
  let nodes = [];
  let links = [];
  const build = () => {
    const old = new Map(nodes.map((n) => [n.id, n]));
    nodes = S.notes.map((n) => ({ id: n.id, label: n.title, color: n.root ? '#e40712' : n.color || '#9aa4ad', note: n, root: n.root }));
    links = [];
    for (const n of S.notes) {
      if (showPar && n.parentId && byId(n.parentId)) links.push({ a: n.parentId, b: n.id, par: true });
      for (const t of new Set(linksOf(n))) {
        const x = noteByTitle(t);
        if (x && x.id !== n.id) links.push({ a: n.id, b: x.id });
        else if (!x && showEnt) {
          const e = entByName(t);
          if (e) {
            const id = 'e:' + e.id;
            if (!nodes.some((k) => k.id === id)) nodes.push({ id, label: e.name, color: '#5c6bc0', ent: e });
            links.push({ a: n.id, b: id });
          }
        }
      }
    }
    // etiquetas: uma esfera grande no centro (o bloco da etiqueta, se já existir) ligada a cada NPC e bloco que a usa
    if (showLbl) {
      for (const l of collectLabels(S.notes, S.npcs)) {
        const key = l.t.toLowerCase();
        const blk = S.notes.find((x) => x.labelKey === key);
        let hub = blk && nodes.find((k) => k.id === blk.id);
        if (!hub) nodes.push((hub = { id: 'l:' + key, label: l.t, lbl: l }));
        Object.assign(hub, { hub: true, color: l.c, label: l.t, lbl: l });
        const has = (d) => cleanLabels(d.labels).some((x) => x.t.toLowerCase() === key);
        for (const n of S.notes) if (has(n) && n.id !== hub.id) links.push({ a: hub.id, b: n.id, lbl: l.c });
        for (const p of S.npcs || []) {
          if (!has(p)) continue;
          const id = 'e:' + p.id;
          if (!nodes.some((k) => k.id === id)) {
            const e = S.ents.find((x) => x.col === 'npcs' && x.id === p.id) || { col: 'npcs', view: 'npcs', id: p.id, name: p.name };
            nodes.push({ id, label: p.name, color: '#5c6bc0', ent: e });
          }
          links.push({ a: hub.id, b: id, lbl: l.c });
        }
      }
    }
    const W = cv.width / devicePixelRatio;
    const H = cv.height / devicePixelRatio;
    for (const n of nodes) {
      const o = old.get(n.id);
      if (o) Object.assign(n, { x: o.x, y: o.y, vx: 0, vy: 0 });
      else Object.assign(n, { x: W / 2 + (Math.random() - 0.5) * 300, y: H / 2 + (Math.random() - 0.5) * 300, vx: 0, vy: 0 });
    }
    const map = new Map(nodes.map((n) => [n.id, n]));
    links = links.filter((l) => map.has(l.a) && map.has(l.b)).map((l) => ({ ...l, A: map.get(l.a), B: map.get(l.b) }));
    for (const n of nodes) n.deg = links.filter((l) => l.A === n || l.B === n).length;
    heat = 1;
  };
  let cam = { x: 0, y: 0, z: 1 };
  let heat = 1;
  let hover = null;
  let dragN = null;
  const resize = () => {
    const r = wrap.getBoundingClientRect();
    cv.width = r.width * devicePixelRatio;
    cv.height = r.height * devicePixelRatio;
    cv.style.width = r.width + 'px';
    cv.style.height = r.height + 'px';
  };
  resize();
  build();
  const ro = new ResizeObserver(() => resize());
  ro.observe(wrap);
  const step = () => {
    const W = cv.width / devicePixelRatio;
    const H = cv.height / devicePixelRatio;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const d2 = Math.max(80, dx * dx + dy * dy);
        const f = 2600 / d2;
        const d = Math.sqrt(d2);
        dx /= d;
        dy /= d;
        a.vx += dx * f;
        a.vy += dy * f;
        b.vx -= dx * f;
        b.vy -= dy * f;
      }
    }
    for (const l of links) {
      const dx = l.B.x - l.A.x;
      const dy = l.B.y - l.A.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const f = (d - (l.par ? 90 : l.lbl ? 130 : 120)) * 0.02;
      l.A.vx += (dx / d) * f;
      l.A.vy += (dy / d) * f;
      l.B.vx -= (dx / d) * f;
      l.B.vy -= (dy / d) * f;
    }
    for (const n of nodes) {
      n.vx += (W / 2 - n.x) * 0.002;
      n.vy += (H / 2 - n.y) * 0.002;
      if (n === dragN) continue;
      n.x += Math.max(-20, Math.min(20, n.vx * heat));
      n.y += Math.max(-20, Math.min(20, n.vy * heat));
      n.vx *= 0.6;
      n.vy *= 0.6;
    }
    heat = Math.max(0.02, heat * 0.985);
  };
  const rad = (n) => (n.hub ? 16 + Math.min(10, n.deg * 1.2) : n.root ? 11 : 5 + Math.min(9, n.deg * 1.4));
  const draw = () => {
    const dpr = devicePixelRatio;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.translate(cam.x, cam.y);
    g.scale(cam.z, cam.z);
    const near = hover ? new Set(links.filter((l) => l.A === hover || l.B === hover).flatMap((l) => [l.A, l.B])) : null;
    for (const l of links) {
      g.beginPath();
      g.setLineDash(l.par ? [4, 4] : []);
      g.strokeStyle = near && (l.A === hover || l.B === hover) ? 'rgba(228,7,18,.8)' : l.lbl ? l.lbl + 'a0' : l.par ? 'rgba(160,170,180,.25)' : 'rgba(180,190,200,.45)';
      g.lineWidth = (near && (l.A === hover || l.B === hover) ? 2 : 1.2) / cam.z;
      g.moveTo(l.A.x, l.A.y);
      g.lineTo(l.B.x, l.B.y);
      g.stroke();
    }
    g.setLineDash([]);
    for (const n of nodes) {
      const dim = near && !near.has(n);
      g.globalAlpha = dim ? 0.25 : 1;
      g.beginPath();
      g.arc(n.x, n.y, rad(n), 0, Math.PI * 2);
      if (n.hub) {
        // esfera da etiqueta: brilho em volta e anel claro
        g.save();
        g.shadowColor = n.color;
        g.shadowBlur = 22;
        g.fillStyle = n.color;
        g.fill();
        g.restore();
        g.lineWidth = 2 / cam.z;
        g.strokeStyle = 'rgba(255,255,255,.55)';
        g.stroke();
      } else {
        g.fillStyle = n.color;
        g.fill();
      }
      if (n.id === S.curId) {
        g.lineWidth = 2.5 / cam.z;
        g.strokeStyle = '#fff';
        g.stroke();
      }
      if (cam.z > 0.55 || n === hover || n.root || n.hub) {
        g.font = `${n === hover || n.hub ? 700 : 500} ${(n.hub ? 13 : 12) / Math.max(cam.z, 0.6)}px Inter, system-ui, sans-serif`;
        g.fillStyle = dim ? 'rgba(220,225,230,.4)' : '#dfe4e8';
        g.textAlign = 'center';
        g.fillText(n.label, n.x, n.y + rad(n) + 13 / Math.max(cam.z, 0.6));
      }
      g.globalAlpha = 1;
    }
  };
  let raf;
  const loop = () => {
    if (!cv.isConnected) return ro.disconnect();
    if (heat > 0.03 || dragN) step();
    draw();
    raf = requestAnimationFrame(loop);
  };
  loop();
  const pick = (e) => {
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left - cam.x) / cam.z;
    const y = (e.clientY - r.top - cam.y) / cam.z;
    return nodes.find((n) => Math.hypot(n.x - x, n.y - y) < rad(n) + 4);
  };
  cv.onpointermove = (e) => {
    if (dragN || cv._pan) return;
    hover = pick(e) || null;
    cv.style.cursor = hover ? 'pointer' : 'grab';
  };
  cv.onpointerdown = (e) => {
    const n = pick(e);
    const r = cv.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
    let moved = false;
    if (n) dragN = n;
    else cv._pan = true;
    const mv = (ev) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 4) moved = true;
      if (dragN) {
        dragN.x = (ev.clientX - r.left - cam.x) / cam.z;
        dragN.y = (ev.clientY - r.top - cam.y) / cam.z;
        heat = Math.max(heat, 0.3);
      } else {
        cam.x = start.cx + ev.clientX - start.x;
        cam.y = start.cy + ev.clientY - start.y;
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      if (n && !moved) {
        if (n.note) open(n.note.id, 'text');
        else if (n.hub)
          labelBlock(n.lbl).then((b) => {
            if (!b) return;
            for (const a of chain(b).slice(0, -1)) S.open.add(a.id);
            open(b.id, 'text');
          });
        else if (n.ent) {
          if (n.ent.col === 'npcs') ctx.openItemId = n.ent.id;
          ctx.go(n.ent.view);
        }
      }
      dragN = null;
      cv._pan = false;
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = cv.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const z = Math.max(0.2, Math.min(3, cam.z * Math.exp(-e.deltaY * 0.0015)));
    cam.x = mx - ((mx - cam.x) * z) / cam.z;
    cam.y = my - ((my - cam.y) * z) / cam.z;
    cam.z = z;
  }, { passive: false });
  $('[data-gpar]', wrap).onchange = (e) => {
    showPar = e.target.checked;
    build();
  };
  $('[data-glbl]', wrap).onchange = (e) => {
    showLbl = e.target.checked;
    build();
  };
  $('[data-gent]', wrap).onchange = (e) => {
    showEnt = e.target.checked;
    build();
  };
  S.cleanup = () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
  };
}
