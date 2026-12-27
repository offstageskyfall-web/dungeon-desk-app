// Aplicativo do Mestre: navegação, campanhas e cadastros.
import { $, $$, esc, md, toast, formDialog, confirmDialog, timeStr, icon, avatarHTML } from '/shared/util.js';
import { connectTable } from '/shared/session.js';
import { openSheetEditor, blankCharacter, loadCompendium } from '/shared/sheet.js';
import { combatView, encountersView, addToCombat, combatActions, runEncounter, refreshCombatBlocks } from './gm-combat.js';
import { monstersView, allMonsters } from './gm-compendium.js';
import { spellsView } from './gm-spells.js';
import { itemsView } from './gm-items.js';
import { tableView, initTableTools } from './gm-table.js';
import { initRef, rulesView, tablesView, convertView, initRightBlocks } from './gm-ref.js';
import { openLocation, locationsView } from './gm-locations.js';
import { initMusicBar } from './gm-music.js';
import { soundsView } from './gm-sounds.js';
import { booksView, prewarmBookCovers } from './gm-books.js';
import { openSettings, showWhatsNew } from './gm-settings.js';
import { warnMissingContent } from './gm-content.js';
import { setTables } from './gm-ref-data.js';
import { initHotkeys } from './gm-hotkeys.js';
import { initSpellPop } from './gm-spell-pop.js';
import { bindRolls, bindSheetHide, getSheetHidden, rollHTML } from '/shared/rollify.js';

const KEY = new URLSearchParams(location.search).get('key');

async function req(method, url, body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'x-gm-key': KEY }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || 'Erro ' + r.status);
  }
  return r.json();
}

export const api = {
  list: (col, campaignId) => req('GET', `/api/gm/data/${col}` + (campaignId ? `?campaignId=${encodeURIComponent(campaignId)}` : '')),
  save: (col, item) => req('POST', `/api/gm/data/${col}`, item),
  del: (col, id) => req('DELETE', `/api/gm/data/${col}/${id}`),
  info: () => req('GET', '/api/gm/info'),
  setActive: (id) => req('POST', '/api/gm/active', { id }),
  setRoom: (password) => req('POST', '/api/gm/room', { password }),
  srd: (kind) => req('GET', `/api/gm/srd/${kind}`),
  content: () => req('GET', '/api/gm/content'),
  importContent: (data, name) => req('POST', `/api/gm/content?name=${encodeURIComponent(name || '')}`, data),
  removeContent: (id) => req('DELETE', `/api/gm/content/${encodeURIComponent(id)}`),
  upload: (dataUrl) => req('POST', '/api/gm/upload', { dataUrl }),
  uploadAudio: (dataUrl) => req('POST', '/api/gm/upload-audio', { dataUrl }),
  backups: () => req('GET', '/api/gm/backups'),
  backupNow: () => req('POST', '/api/gm/backups', {}),
  restoreBackup: (name) => req('POST', '/api/gm/backups/restore', { name }),
  cloud: () => req('GET', '/api/gm/cloud'),
  cloudConnect: () => req('POST', '/api/gm/cloud/connect', {}),
  cloudDisconnect: () => req('POST', '/api/gm/cloud/disconnect', {}),
  cloudSync: () => req('POST', '/api/gm/cloud/sync', {}),
  cloudSnapshots: () => req('GET', '/api/gm/cloud/snapshots'),
  cloudRestore: (id) => req('POST', '/api/gm/cloud/restore', { id })
};

export const ctx = {
  api,
  campaign: null,
  campaigns: [],
  view: 'dashboard',
  session: null,
  srd: { monsters: [], spells: [] },
  go,
  rerender: () => go(ctx.view)
};

import { handoutsView } from './gm-handouts.js';
import { notebookView } from './gm-notebook.js';
import { scenesView } from './gm-scenes-view.js';
import { labelChips, collectLabels, labelStyle } from '/shared/labels.js';
import { initAttention, initFocus } from './gm-attention.js';
import { initMesh } from '/shared/icon-mesh.js';
import { initTableHistory } from './table-history.js';
initMesh();
const VIEWS = {
  notebook: notebookView,
  handouts: handoutsView,
  dashboard: dashboardView,
  // as sessões moram no Caderno (pasta Sessões / blocos "Sessão planejada"): quem chega aqui é levado para lá
  sessions: () => {
    ctx.notebookTarget = { folder: true };
    go('notebook');
  },
  characters: (el) => listView(el, CONFIGS.characters),
  npcs: (el) => listView(el, CONFIGS.npcs),
  locations: locationsView,
  encounters: encountersView,
  scenes: scenesView,
  combat: combatView,
  monsters: monstersView,
  spells: spellsView,
  items: itemsView,
  sounds: soundsView,
  table: tableView,
  rules: rulesView,
  tables: tablesView,
  convert: convertView,
  books: booksView
};

async function go(view) {
  ctx.view = view;
  gmSheet = null;
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === view));
  const isTable = view === 'table';
  $('#view').hidden = isTable;
  $('#tableView').hidden = !isTable;
  // Ferramentas da mesa ficam na barra superior (só na Mesa Virtual); a voz fica no canto do menu lateral
  $('#tableTools').hidden = !isTable;
  const railFly = $('#railSet'); // painel de ajustes da mesa (fica no body): fecha ao sair da mesa
  if (railFly && !isTable) railFly.hidden = true;
  $('.gm-top').hidden = true; // as ferramentas da mesa ficam na barra vertical, dentro da própria mesa
  syncVoiceFloat();
  const el = $('#view');
  if (!isTable) el.innerHTML = '';
  if (!ctx.campaign && !['monsters', 'spells', 'items', 'sounds', 'table', 'combat', 'rules', 'tables', 'convert', 'books'].includes(view)) {
    el.innerHTML = `<div class="empty mesh gm-welcome" style="margin-top:28px">${icon('castle', 'xl')}<h2>Bem-vindo, Mestre!</h2><p>Crie sua primeira campanha para começar.</p><div class="row" style="justify-content:center"><button class="btn primary" id="firstCamp">${icon('plus', 'sm')} Nova campanha</button><button class="btn" id="firstImport">${icon('download', 'sm')} Importar backup</button></div></div>`;
    $('#firstCamp').onclick = newCampaign;
    $('#firstImport').onclick = importBackup;
    return;
  }
  await VIEWS[view](isTable ? $('#tableView') : el);
}

$$('.nav a').forEach((a) => (a.onclick = () => go(a.dataset.view)));
// etiqueta clicada em qualquer lugar (cartão e ficha do NPC, Caderno): abre o bloco da etiqueta no Caderno,
// com a descrição dela e todos os NPCs e blocos que a usam (o bloco é criado na primeira vez)
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lgo]');
  if (!b || b.closest('dialog')) return;
  e.preventDefault();
  e.stopPropagation();
  if (!ctx.campaign) return;
  ctx.notebookTarget = { label: { t: b.dataset.lgo, c: b.dataset.lgc } };
  go('notebook');
}, true);

// ---------------- Campanhas ----------------
async function loadCampaigns(selectId) {
  ctx.campaigns = await api.list('campaigns');
  const info = await api.info();
  const id = selectId || info.activeCampaignId || (ctx.campaigns[0] && ctx.campaigns[0].id);
  ctx.campaign = ctx.campaigns.find((c) => c.id === id) || null;
  $('#campSelect').innerHTML = ctx.campaigns.length
    ? ctx.campaigns.map((c) => `<option value="${esc(c.id)}" ${ctx.campaign && c.id === ctx.campaign.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')
    : '<option>(sem campanhas)</option>';
  if (ctx.campaign && info.activeCampaignId !== ctx.campaign.id) await api.setActive(ctx.campaign.id);
}

$('#campSelect').onchange = async (e) => {
  await api.setActive(e.target.value);
  await loadCampaigns(e.target.value);
  if (ctx.rightBlocks) ctx.rightBlocks.refresh();
  if (ctx.musicBar) ctx.musicBar.refresh();
  go(ctx.view === 'table' ? 'table' : 'dashboard');
};

const CAMP_FIELDS = [
  { key: 'name', label: 'Nome da campanha', wide: true },
  { key: 'setting', label: 'Cenário / mundo' },
  { key: 'level', label: 'Nível médio do grupo', type: 'number', default: 1 },
  { key: 'description', label: 'Resumo / premissa', type: 'textarea', wide: true, rows: 6 }
];

// ---------- backup da campanha (.ddesk): exportar e importar como cópia ----------
async function exportBackup(c) {
  try {
    toast('Preparando o backup (inclui as imagens)...');
    const r = await fetch(`/api/gm/backup/${encodeURIComponent(c.id)}`, { headers: { 'x-gm-key': KEY } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Erro ' + r.status);
    const blob = await r.blob();
    const name = (/filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '') || [])[1] || 'campanha.ddesk';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 2000);
    toast(`Backup pronto: ${name} (${(blob.size / 1048576).toFixed(1).replace('.', ',')} MB)`);
  } catch (e) {
    toast('Não foi possível gerar o backup: ' + e.message, 'error');
  }
}
async function importBackup() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.ddesk,application/json';
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      // backups novos trazem a mesa virtual: o Mestre escolhe se ela substitui a mesa atual
      const t = data && data.data && data.data.table;
      const hasTable = !!(t && ((t.maps && t.maps.length) || t.mapUrl || (t.tokens && t.tokens.length) || (t.drawings && t.drawings.length) || (t.walls && t.walls.length)));
      const loadTable = hasTable && (await confirmDialog('Este backup traz a mesa virtual salva (mapas, camadas, paredes, névoa, tokens e desenhos). Carregar essa mesa agora, no lugar da mesa atual? Um backup automático da mesa atual é feito antes. Em "Cancelar", só a campanha é importada.'));
      toast('Importando a campanha...');
      const res = await req('POST', '/api/gm/backup/import' + (loadTable ? '?table=1' : ''), data);
      await api.setActive(res.id);
      await loadCampaigns(res.id);
      go('dashboard');
      toast(`Campanha "${res.name}" importada: ${res.items} itens e ${res.files} imagem(ns)${res.table ? ', com a mesa virtual' : ''}`);
    } catch (e) {
      toast('Não foi possível importar: ' + e.message, 'error');
    }
  };
  inp.click();
}

async function newCampaign() {
  const v = await formDialog({ title: 'Nova campanha', fields: CAMP_FIELDS, extraButtons: [{ label: 'Importar backup (.ddesk)', action: 'import' }] });
  if (v && v.__action === 'import') return importBackup();
  if (!v || !v.name) return;
  const c = await api.save('campaigns', v);
  await api.setActive(c.id);
  await loadCampaigns(c.id);
  go('dashboard');
}
$('#newCamp').onclick = newCampaign;

async function dashboardView(el) {
  const c = ctx.campaign;
  const [sessions, chars, npcs, locs] = await Promise.all(['sessions', 'characters', 'npcs', 'locations'].map((col) => api.list(col, c.id)));
  el.innerHTML = `
    <div class="view-head"><h2>${esc(c.name)}</h2>${c.setting ? `<span class="tag">${esc(c.setting)}</span>` : ''}<span class="spacer"></span>
      <button class="btn" id="expCamp" title="Salva a campanha inteira num arquivo .ddesk (com as imagens, os mapas e o estado atual da mesa virtual: camadas, paredes, névoa, tokens e desenhos), para guardar ou levar para outro computador">${icon('save', 'sm')} Exportar backup</button><button class="btn" id="editCamp">Editar</button><button class="btn danger" id="delCamp">Excluir</button></div>
    ${c.description ? `<div class="dash-prem"><span class="dp-lab">${icon('book-open', 'sm')} Premissa</span><div class="dp-txt notes">${md(c.description)}</div><button class="dp-more" hidden>mais</button></div>` : ''}
    <div class="dash-sessions"><div class="card ds-last" id="dashLast"></div><div class="dash-sess" id="dashSess"></div></div>
    <div class="grid-cards" style="margin-bottom:16px">
      ${[['sessions', 'scroll-text', 'Sessões', sessions.length], ['characters', 'shield', 'Personagens', chars.length], ['npcs', 'drama', 'NPCs', npcs.length], ['locations', 'map', 'Locais', locs.length]]
        .map(([v, i, l, n]) => `<div class="card item-card stat-tile" data-go="${v}"><span class="ic-box">${icon(i, 'lg')}</span><span class="lab">${l}</span><span class="num">${n}</span></div>`)
        .join('')}
    </div>
    <div class="card"><h3>Grupo</h3>${chars.length ? `<div class="stats">${chars.map((ch) => `<span class="stat">${avatarHTML(ch, 'grp-av')} <b>${esc(ch.name)}</b> ${esc(ch.cls || '')} ${ch.level || ''} • CA ${ch.ac ?? '–'} • PV ${ch.hp ?? '–'}/${ch.maxHp ?? '–'}</span>`).join('')}</div>` : '<span class="muted">Cadastre os personagens dos jogadores em Personagens.</span>'}</div>`;
  $$('[data-go]', el).forEach((b) => (b.onclick = () => go(b.dataset.go)));
  drawDashSessions(el, sessions);
  // premissa compacta: duas linhas, com "mais" quando o texto é maior
  const prem = $('.dash-prem', el);
  if (prem) {
    const t = $('.dp-txt', prem);
    const mb = $('.dp-more', prem);
    requestAnimationFrame(() => (mb.hidden = t.scrollHeight <= t.clientHeight + 2));
    mb.onclick = () => (mb.textContent = prem.classList.toggle('open') ? 'menos' : 'mais');
  }
  $('#expCamp').onclick = () => exportBackup(c);
  $('#editCamp').onclick = async () => {
    const v = await formDialog({ title: 'Editar campanha', fields: CAMP_FIELDS, values: c });
    if (!v) return;
    await api.save('campaigns', v);
    await loadCampaigns(c.id);
    go('dashboard');
  };
  $('#delCamp').onclick = async () => {
    if (!(await confirmDialog(`Excluir a campanha "${c.name}" e todo o seu conteúdo (sessões, NPCs, personagens...)? Isso não pode ser desfeito.`))) return;
    await api.del('campaigns', c.id);
    await loadCampaigns();
    go('dashboard');
  };
}

// Rolagens direto das fichas (monstros, NPCs, personagens): vão para o chat e os dados 3D aparecem na mesa
bindSheetHide();
bindRolls(document.body, (expr, label, hidden) => {
  if (!ctx.session) return toast('Conecte a mesa para rolar (abra a Mesa Virtual)', 'error');
  hidden = hidden || getSheetHidden(); // "Rolagem oculta" ligada nas fichas
  if (ctx.session.panel) return ctx.session.panel.roll(expr, label, hidden ? true : undefined);
  ctx.session.socket.emit('chat:roll', { expr, label, hidden: !!hidden }, (r) => r && !r.ok && toast(r.error, 'error'));
});

// ---------------- Sessão em andamento ----------------
const activeSess = () => (ctx.session && ctx.session.state.activeSession) || null;
const fmtDur = (min) => (min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min} min`);
async function startSession(s) {
  const cur = activeSess();
  if (cur && cur.id !== s.id && !(await confirmDialog(`A sessão "${cur.title}" ainda está em andamento. Encerrar ela (desconectando os jogadores) e iniciar "${s.title || 'Sessão'}"?`))) return;
  if (cur && cur.id !== s.id) await endSession(true);
  ctx.session.socket.emit('session:start', { id: s.id, title: s.title || 'Sessão' });
  // a data da sessão passa a ser o dia em que ela foi jogada (a planejada podia ser outra)
  const n = new Date();
  const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  await api.save('sessions', { id: s.id, startedAt: Date.now(), played: true, date: today });
  s.startedAt = Date.now();
  s.played = true;
  s.date = today;
  toast('Sessão iniciada');
}
async function endSession(skipConfirm) {
  const cur = activeSess();
  if (!cur) return;
  if (!skipConfirm && !(await confirmDialog(`Encerrar a sessão "${cur.title}"? Todos os jogadores serão desconectados da mesa virtual e da voz, as cadeiras ficam livres e a música para.`))) return;
  await new Promise((res) => ctx.session.socket.emit('session:end', null, res));
  if (cur.id) {
    const min = Math.max(1, Math.round((Date.now() - cur.startedAt) / 60000));
    await api.save('sessions', { id: cur.id, endedAt: Date.now(), durationMin: min }).catch(() => {});
    if (ctx.view === 'dashboard') go('dashboard'); // "Última sessão" já mostra a duração
  }
  toast('Sessão encerrada: jogadores desconectados');
}
// ---------- sessões: a ordem vem do Nº (o número do bloco da sessão no Caderno) ----------
export const sessPlayed = (s) => (s.played != null ? !!s.played : !!(s.startedAt || s.durationMin));
export const sessSorted = (list) => list.slice().sort((a, b) => (Number(a.number) || 1e9) - (Number(b.number) || 1e9) || (a.date || '').localeCompare(b.date || ''));
export function sessLastNext(list) {
  const sorted = sessSorted(list);
  const played = sorted.filter(sessPlayed);
  return { sorted, last: played[played.length - 1] || null, next: sorted.find((s) => !sessPlayed(s)) || null };
}
// faixa "#1 #2 #3...": jogadas (com ✓), a próxima, a ao vivo e a escolhida/aberta
export function sessSeqHTML(list, { sel, liveId } = {}) {
  const { sorted, next } = sessLastNext(list);
  if (!sorted.length) return '';
  return `<div class="sseq">${sorted
    .map((s) => {
      const st = s.id === liveId ? 'live' : sessPlayed(s) ? 'played' : next && s.id === next.id ? 'next' : '';
      const tip = `${s.title || 'Sessão'} (${{ live: 'ao vivo', played: 'já jogada', next: 'próxima' }[st] || 'planejada'})`;
      return `<button type="button" class="sseq-c ${st}${s.id === sel ? ' sel' : ''}" data-sseq="${esc(s.id)}" title="${esc(tip)}">${st === 'played' ? icon('check', 'sm') : ''}#${s.number ?? '?'}</button>`;
    })
    .join('')}</div>`;
}
const sessNumTitle = (s) => `${s.number != null && s.number !== '' ? `<span class="ds-num">#${esc(s.number)}</span>` : ''}${esc(s.title || 'Sessão')}`;
const fmtDay = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

// Painel: blocos "Última sessão" e "Próxima sessão" (que vira "Sessão ao vivo" durante o jogo)
function drawDashSessions(el, sessions, sel) {
  const lastBox = $('#dashLast', el);
  const box = $('#dashSess', el);
  if (!box || !lastBox) return;
  const live = activeSess();
  const { last, next } = sessLastNext(live ? sessions.filter((s) => s.id !== live.id) : sessions);
  const openNb = (s) => {
    ctx.notebookTarget = s ? { sessionId: s.id } : { folder: true };
    go('notebook');
  };
  // ---- última sessão
  lastBox.innerHTML = last
    ? `<span class="ds-kicker">${icon('scroll-text', 'sm')} Última sessão</span><b class="ds-title">${sessNumTitle(last)}</b>
      <small class="muted">${[fmtDay(last.date), last.durationMin ? `durou ${fmtDur(last.durationMin)}` : ''].filter(Boolean).join(' • ') || '&nbsp;'}</small>
      <div class="notes ds-notes">${last.summary ? md(last.summary) : last.notes ? md(last.notes) : '<span class="muted">Sem anotações.</span>'}</div>
      <div class="ds-actions"><button class="btn" data-dl>${icon('notebook-pen', 'sm')} Abrir no Caderno</button></div>`
    : `<span class="ds-kicker">${icon('scroll-text', 'sm')} Última sessão</span><b class="ds-title muted">Nenhuma ainda</b>
      <p class="muted small">Quando você encerrar a primeira sessão, o número, a duração e o resumo dela aparecem aqui.</p>`;
  const dl = $('[data-dl]', lastBox);
  if (dl) dl.onclick = () => openNb(last);
  // ---- sessão ao vivo
  if (live) {
    const rec = sessions.find((s) => s.id === live.id) || live;
    const min = Math.max(0, Math.round((Date.now() - live.startedAt) / 60000));
    box.className = 'dash-sess live';
    box.innerHTML = `<div class="ds-head"><div class="ds-ic">${icon('radio')}</div>
        <div class="ds-txt"><span class="ds-kicker">Sessão ao vivo</span><b class="ds-title">${sessNumTitle(rec)}</b><small>Em andamento há ${fmtDur(min)}. Os jogadores conectados estão na mesa.</small></div></div>
      ${sessSeqHTML(sessions, { sel: rec.id, liveId: live.id })}
      <div class="ds-actions"><button class="btn" data-ds="open">${icon('notebook-pen', 'sm')} Abrir no Caderno</button><button class="btn" data-ds="table">${icon('compass', 'sm')} Mesa virtual</button><button class="btn danger" data-ds="end">${icon('square', 'sm')} Encerrar sessão</button></div>`;
    $('[data-ds=open]', box).onclick = () => openNb(rec);
    $('[data-ds=table]', box).onclick = () => go('table');
    $('[data-ds=end]', box).onclick = () => endSession();
    $$('[data-sseq]', box).forEach((b) => (b.onclick = () => openNb(sessions.find((s) => s.id === b.dataset.sseq))));
    return;
  }
  // ---- próxima sessão: a de menor Nº que ainda não foi jogada (clicar num # escolhe outra)
  const cur = (sel && sessions.find((s) => s.id === sel)) || next;
  const newNum = Math.max(0, ...sessions.map((s) => Number(s.number) || 0)) + 1;
  const nbN = cur ? (cur.noteBlocks || []).length : 0;
  const meta = cur ? [fmtDay(cur.date), nbN ? `${nbN} bloco${nbN > 1 ? 's' : ''} de anotação` : ''].filter(Boolean).join(' • ') : '';
  box.className = 'dash-sess';
  box.innerHTML = `<div class="ds-head"><div class="ds-ic">${icon('play')}</div>
      <div class="ds-txt"><span class="ds-kicker">${!cur ? 'Próxima sessão' : cur === next ? 'Próxima sessão' : sessPlayed(cur) ? 'Jogar de novo' : 'Sessão escolhida'}</span>
        ${cur ? `<b class="ds-title">${sessNumTitle(cur)}</b><small>${meta || 'Planeje as anotações dela no Caderno.'}</small>`
          : `<b class="ds-title">Sessão ${newNum}</b><small>${sessions.length ? 'Todas as sessões planejadas já foram jogadas.' : 'Nenhuma sessão criada ainda.'} Crie a próxima e já comece, ou planeje com calma no Caderno.</small>`}</div></div>
    ${sessSeqHTML(sessions, { sel: cur && cur.id })}
    <div class="ds-actions">
      <button class="btn primary ds-go" data-ds="start">${icon('play', 'sm')} ${cur ? 'Iniciar sessão' : `Criar e iniciar a Sessão ${newNum}`}</button>
      <button class="btn" data-ds="invite" title="Gerar o link para os jogadores entrarem">${icon('link', 'sm')} Convidar</button>
      <button class="btn ghost" data-ds="plan">${icon('notebook-pen', 'sm')} Planejar</button></div>`;
  $$('[data-sseq]', box).forEach((b) => (b.onclick = () => drawDashSessions(el, sessions, b.dataset.sseq)));
  $('[data-ds=start]', box).onclick = async (e) => {
    if (!ctx.session) return toast('A mesa ainda está conectando; tente de novo em instantes', 'error');
    const b = e.currentTarget;
    b.disabled = true;
    try {
      let s = cur;
      if (!s) {
        // sem sessão a jogar: cria a próxima (o Caderno coloca o bloco dela na pasta Sessões)
        s = await api.save('sessions', { campaignId: ctx.campaign.id, title: `Sessão ${newNum}`, number: newNum, date: new Date().toISOString().slice(0, 10), notes: '', hidden: false });
        sessions.push(s);
      }
      await startSession(s);
    } finally {
      b.disabled = false;
    }
  };
  $('[data-ds=invite]', box).onclick = () => $('#shareBtn').click();
  $('[data-ds=plan]', box).onclick = () => openNb(cur);
}

// indicador no rodapé do menu: sessão em andamento, com tempo e botão para encerrar
function drawSessPill() {
  const el = $('#sessPill');
  if (!el) return;
  const s = activeSess();
  el.hidden = !s;
  if (!s) return;
  const min = Math.max(0, Math.round((Date.now() - s.startedAt) / 60000));
  el.innerHTML = `<span class="sp-dot"></span><span class="lbl"><b>${esc(s.title)}</b><small>em andamento • ${fmtDur(min)}</small></span><button class="btn small danger" data-end title="Encerrar sessão">${icon('square', 'sm')}<span class="lbl">Encerrar</span></button>`;
  el.querySelector('[data-end]').onclick = (e) => {
    e.stopPropagation();
    endSession();
  };
  // abre o bloco da sessão no Caderno
  el.onclick = () => {
    ctx.notebookTarget = { sessionId: s.id };
    go('notebook');
  };
}
setInterval(drawSessPill, 30000);
ctx.startSession = startSession;
ctx.endSession = endSession;

// Coloca o NPC na mesa virtual como token (imagem, cor e fundo transparente vêm da ficha do NPC)
// Mostra a imagem do NPC (e a aparência) na tela dos jogadores conectados
function projectNpc(n) {
  if (!n) return;
  if (!ctx.session) return toast('Abra a mesa virtual primeiro', 'error');
  const img = (n.images || [])[0];
  if (!img) return toast('Esse NPC ainda não tem imagem', 'error');
  ctx.session.socket.emit('image:show', { title: n.name || 'NPC', url: img.url, text: n.appearance || '' }, (r) => {
    if (r && r.error) return toast(r.error, 'error');
    toast(r && r.count ? `Imagem de ${n.name || 'NPC'} mostrada a ${r.count} jogador${r.count > 1 ? 'es' : ''}` : 'Nenhum jogador conectado agora');
  });
}

function npcToken(n, quiet = false) {
  if (!ctx.session) return toast('Abra a mesa virtual primeiro', 'error');
  const img = (n.images || [])[0];
  const toks = ctx.session.state.table.tokens;
  const ex = toks.find((t) => t.npcId === n.id);
  const tok = { id: ex ? ex.id : 'tk' + Math.random().toString(36).slice(2, 10), name: n.name || 'NPC', color: n.tokenColor || '#c678dd', size: ex ? ex.size : 1, npcId: n.id, hidden: ex ? ex.hidden : !!n.hidden, clearBg: !!n.tokenClearBg, ...(img ? { img: img.token || img.url } : {}) };
  if (!ex) Object.assign(tok, { x: 3 + (toks.length % 6), y: 3 });
  ctx.session.socket.emit('token:upsert', tok);
  if (!quiet) toast(ex ? `Token de ${tok.name} atualizado` : `${tok.name} colocado na mesa`);
}

// ---------------- Listas genéricas ----------------
const COLORS = [['#e06c75', 'Vermelho'], ['#61afef', 'Azul'], ['#98c379', 'Verde'], ['#c678dd', 'Roxo'], ['#e5c07b', 'Amarelo'], ['#56b6c2', 'Ciano'], ['#ff9f68', 'Laranja'], ['#d0d0d0', 'Branco']];

const CONFIGS = {
  characters: {
    col: 'characters', title: 'Personagens dos jogadores', singular: 'personagem', icon: 'shield',
    fields: [
      { key: 'name', label: 'Nome do personagem' }, { key: 'player', label: 'Jogador' },
      { key: 'race', label: 'Raça / espécie' }, { key: 'cls', label: 'Classe' },
      { key: 'level', label: 'Nível', type: 'number', default: 1 }, { key: 'ac', label: 'CA', type: 'number', default: 10 },
      { key: 'maxHp', label: 'PV máximo', type: 'number', default: 10 }, { key: 'hp', label: 'PV atual', type: 'number', default: 10 },
      { key: 'initMod', label: 'Bônus de iniciativa', type: 'number', default: 0 }, { key: 'passive', label: 'Percepção passiva', type: 'number', default: 10 },
      { key: 'speed', label: 'Deslocamento', default: '9 m' }, { key: 'color', label: 'Cor do token', type: 'color', options: COLORS },
      { key: 'notes', label: 'Anotações (ganchos, segredos, itens...)', type: 'textarea', wide: true }
    ],
    sort: (a, b) => (a.name || '').localeCompare(b.name || ''),
    card: (c) => `<div class="title">${avatarHTML(c, 'card-av')}<b>${esc(c.name)}</b><span class="spacer"></span><small>${esc(c.player || '')}</small></div>
      <div class="sub">${esc([c.race, c.cls, c.level ? 'nível ' + c.level : ''].filter(Boolean).join(' • '))}</div>
      <div class="stats"><span class="stat">CA <b>${c.ac ?? '–'}</b></span><span class="stat">PV <b>${c.hp ?? '–'}/${c.maxHp ?? '–'}</b></span><span class="stat">Inic. <b>${c.initMod >= 0 ? '+' : ''}${c.initMod ?? 0}</b></span><span class="stat">PP <b>${c.passive ?? '–'}</b></span></div>`
  },
  npcs: {
    col: 'npcs', title: 'NPCs', singular: 'NPC', icon: 'drama',
    fields: [
      { key: 'name', label: 'Nome' }, { key: 'role', label: 'Ocupação / papel' },
      { key: 'location', label: 'Onde encontrar' }, { key: 'attitude', label: 'Atitude', type: 'select', options: ['Neutro', 'Amigável', 'Hostil', 'Desconfiado', 'Aliado', 'Inimigo'] },
      { key: 'labels', label: 'Etiquetas (só o Mestre)', type: 'labels', wide: true, hint: 'Características importantes, como "Em guerra com o Clã Rubro" ou "Líder da Guilda dos Ladrões". Enter adiciona; clique na bolinha para trocar a cor.' },
      { key: 'appearance', label: 'Aparência e maneirismos (visível aos jogadores)', type: 'textarea', wide: true, rows: 3 },
      { key: 'notes', label: 'Segredos, motivações, anotações (só o Mestre)', type: 'textarea', wide: true },
      { key: 'images', label: 'Imagem do NPC (a primeira vira o token)', type: 'images', token: true, wide: true, hint: 'Use um PNG recortado com “fundo transparente” para o token mostrar só o personagem.', upload: async (dataUrl) => (await api.upload(dataUrl)).url },
      { key: 'tokenColor', label: 'Cor do token', type: 'color', options: COLORS, default: '#c678dd' },
      { key: 'tokenClearBg', label: 'Token com fundo transparente (só a imagem; ideal para PNG recortado)', type: 'checkbox' },
      { key: 'hidden', label: 'Oculto dos jogadores', type: 'checkbox' }
    ],
    sort: (a, b) => (a.name || '').localeCompare(b.name || ''),
    labels: true,
    // clicar no NPC abre a ficha dele (editar fica no botão)
    detail: (n) => npcSheetHTML(n),
    detailButtons: (n) => `<button class="btn" id="npcProj" title="Mostrar a imagem deste NPC na tela dos jogadores">${icon('cast', 'sm')} Mostrar aos jogadores</button><button class="btn" id="npcTok" title="Pôr o token deste NPC na mesa virtual">${icon('map-pin', 'sm')} Pôr na mesa</button>`,
    bindDetail: (el, n) => {
      bindRolls(el.querySelector('.statblock'), n.name);
      const pj = el.querySelector('#npcProj');
      if (pj) pj.onclick = () => projectNpc(n);
      const tk = el.querySelector('#npcTok');
      if (tk) tk.onclick = () => npcToken(n);
    },
    // sugestões de etiquetas: as dos outros NPCs e as do Caderno
    fieldsFn: async (fields) => {
      const cid = ctx.campaign.id;
      const [npcs, notes] = await Promise.all([api.list('npcs', cid).catch(() => []), api.list('notes', cid).catch(() => [])]);
      const suggest = collectLabels(npcs, notes);
      return fields.map((f) => (f.type === 'labels' ? Object.assign({}, f, { suggest }) : f));
    },
    card: (n) => `${(n.images || []).length ? `<div class="loc-card-img npc-card-img" style="background-image:url('${esc(n.images[0].url)}')"><button type="button" class="btn small dark npc-proj" data-proj="${esc(n.id)}" title="Mostrar a imagem deste NPC na tela dos jogadores">${icon('cast', 'sm')} Mostrar</button></div>` : ''}<div class="title"><b>${esc(n.name)}</b><span class="spacer"></span>${n.attitude ? `<span class="tag">${esc(n.attitude)}</span>` : ''}</div><div class="sub">${esc([n.role, n.location].filter(Boolean).join(' • '))}</div>${labelChips(n.labels, { link: true })}<div class="body">${esc(n.appearance || n.notes || '')}</div>`
  },
  locations: {
    col: 'locations', title: 'Locais', singular: 'local', icon: 'map',
    fields: [
      { key: 'name', label: 'Nome' }, { key: 'kind', label: 'Tipo (cidade, masmorra, taverna...)' },
      { key: 'region', label: 'Região', wide: true },
      { key: 'description', label: 'Descrição para ler aos jogadores', type: 'textarea', wide: true, rows: 4 },
      { key: 'notes', label: 'Notas do mestre (só o Mestre)', type: 'textarea', wide: true },
      { key: 'images', label: 'Imagens e mapas do local', type: 'images', wide: true, upload: async (dataUrl) => (await api.upload(dataUrl)).url },
      { key: 'hidden', label: 'Oculto dos jogadores', type: 'checkbox' }
    ],
    sort: (a, b) => (a.name || '').localeCompare(b.name || ''),
    card: (l) => `${(l.images || []).length ? `<div class="loc-card-img" style="background-image:url('${esc(l.images[0].url)}')"><span class="tag">${icon('image-up', 'sm')} ${l.images.length}</span></div>` : ''}<div class="title"><b>${esc(l.name)}</b><span class="spacer"></span>${l.kind ? `<span class="tag">${esc(l.kind)}</span>` : ''}</div><div class="sub">${esc(l.region || '')}</div><div class="body">${esc(l.description || l.notes || '')}</div>`
  }
};

// Ficha do NPC no estilo pergaminho das criaturas próprias do Bestiário: imagem, papel, atitude, onde encontrar,
// etiquetas, aparência (o que os jogadores veem) e segredos (só o Mestre). Dados como 2d6 viram botões de rolar.
function npcSheetHTML(n) {
  const img = (n.images || [])[0];
  const N = n.name || 'NPC';
  const txt = (t) => rollHTML(md(t), N);
  return `<div class="statblock npc-sb">
    ${img ? `<img class="sb-img" src="${esc(img.url)}" alt="${esc(N)}">` : `<span class="sb-icon" style="background:${esc(n.tokenColor || '#c678dd')}"><b>${esc(N.trim().charAt(0).toUpperCase())}</b></span>`}
    <h3>${esc(N)}</h3><div class="it">${esc(n.role || 'NPC')}${n.hidden ? ' • oculto dos jogadores' : ''}</div><hr>
    <p><b>Atitude</b> ${esc(n.attitude || 'Neutro')}</p>
    ${n.location ? `<p><b>Onde encontrar</b> ${esc(n.location)}</p>` : ''}
    ${(n.labels || []).length ? `<div class="npc-sb-lbls">${labelChips(n.labels, { link: true })}</div>` : ''}<hr>
    ${n.appearance ? `<h4>Aparência e maneirismos</h4><div class="npc-sb-txt">${txt(n.appearance)}</div>` : ''}
    ${n.notes ? `<h4>Segredos e motivações <small>só o Mestre</small></h4><div class="npc-sb-txt">${txt(n.notes)}</div>` : ''}
    ${!n.appearance && !n.notes ? '<p class="muted">Sem anotações ainda. Clique em Editar para escrever a aparência e os segredos.</p>' : ''}
    <p class="src">NPC da campanha</p>
  </div>`;
}

async function listView(el, cfg) {
  const items = (await api.list(cfg.col, ctx.campaign.id)).sort(cfg.sort);
  el.innerHTML = `<div class="view-head"><h2>${icon(cfg.icon)} ${cfg.title}</h2><input type="search" placeholder="Buscar..." id="q"><span class="spacer"></span>${cfg.col === 'characters' ? `<button class="btn" id="impChar" title="Ficha do Dungeon Desk (.json), do Foundry VTT (ator dnd5e) ou o JSON do D&D Beyond">${icon('download', 'sm')} Importar ficha</button>` : ''}<button class="btn primary" id="add">${icon('plus', 'sm')} Novo ${cfg.singular}</button></div>${cfg.labels ? '<div class="lbl-filter" id="lblf"></div>' : ''}<div class="grid-cards" id="cards"></div>`;
  // filtro por etiqueta (NPCs): clique numa etiqueta para ver só quem a tem
  let lblOn = null;
  const drawLbl = () => {
    const box = $('#lblf');
    if (!box) return;
    const all = collectLabels(items);
    if (lblOn && !all.some((l) => l.t.toLowerCase() === lblOn)) lblOn = null;
    box.hidden = !all.length;
    box.innerHTML = `<span class="lbl-fh">${icon('tag', 'sm')} Etiquetas</span>${all.map((l) => `<button type="button" class="lbl-chip${lblOn === l.t.toLowerCase() ? ' on' : lblOn ? ' off' : ''}" style="${labelStyle(l.c)}" data-lf="${esc(l.t.toLowerCase())}">${esc(l.t)} <small>${l.n}</small></button>`).join('')}${lblOn ? `<button type="button" class="btn small ghost" data-lf="">${icon('x', 'sm')} Limpar</button>` : ''}`;
    box.querySelectorAll('[data-lf]').forEach((b) => (b.onclick = () => {
      lblOn = b.dataset.lf && lblOn !== b.dataset.lf ? b.dataset.lf : null;
      drawLbl();
      draw();
    }));
  };
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    const f = items.filter((it) => (!q || JSON.stringify(it).toLowerCase().includes(q)) && (!lblOn || (it.labels || []).some((l) => String(l.t || '').toLowerCase() === lblOn)));
    $('#cards').innerHTML = f.length ? f.map((it) => `<div class="card item-card" data-id="${esc(it.id)}">${cfg.card(it)}</div>`).join('') : `<div class="empty" style="grid-column:1/-1">Nada por aqui ainda.</div>`;
    $$('#cards [data-id]').forEach((c) => (c.onclick = () => open(items.find((i) => i.id === c.dataset.id))));
    $$('#cards [data-proj]').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      projectNpc(items.find((i) => i.id === b.dataset.proj));
    }));
  };
  $('#q').oninput = draw;
  drawLbl();
  draw();
  // pedido de fora (ex.: NPC clicado no Caderno): abre a ficha dele
  // (depois de o resto da lista ser montado: a ficha troca o conteúdo da tela)
  if (ctx.openItemId) {
    const it = items.find((x) => x.id === ctx.openItemId);
    ctx.openItemId = null;
    if (it) setTimeout(() => el.isConnected && open(it), 0);
  }

  async function edit(item, fromDetail = false) {
    const extra = [];
    if (item && item.id) extra.push({ label: 'Excluir', cls: 'danger', action: 'delete' });
    if (cfg.col === 'characters' && item && item.id) extra.push({ label: 'Ao combate', action: 'combat' });
    if (cfg.col === 'npcs' && item && item.id) extra.push({ label: 'Mostrar aos jogadores', action: 'project' }, { label: 'Pôr na mesa', action: 'token' });
    const fields = cfg.fieldsFn ? await cfg.fieldsFn(cfg.fields) : cfg.fields;
    const v = await formDialog({ title: (item && item.id ? 'Editar ' : 'Novo ') + cfg.singular, fields, values: item || { campaignId: ctx.campaign.id }, extraButtons: extra });
    if (!v) return;
    if (v.__action === 'delete') {
      if (await confirmDialog(`Excluir "${item.name || item.title}"?`)) {
        await api.del(cfg.col, item.id);
        ctx.rerender();
      }
      return;
    }
    if (v.__action === 'token' || v.__action === 'project') {
      const vals = Object.assign({}, item, v.values || {}, { campaignId: ctx.campaign.id });
      const saved = await api.save(cfg.col, vals);
      const npc = Object.assign({}, vals, saved || {});
      if (v.__action === 'token') npcToken(npc);
      else projectNpc(npc);
      ctx.rerender();
      return;
    }
    if (v.__action === 'combat') {
      addToCombat([{ name: item.name, init: null, initMod: item.initMod || 0, hp: item.hp, maxHp: item.maxHp, ac: item.ac, isPlayer: true, characterId: item.id, color: item.color }]);
      toast(`${item.name} adicionado ao combate`);
      return;
    }
    v.campaignId = ctx.campaign.id;
    const saved = await api.save(cfg.col, v);
    // NPC já na mesa: o token acompanha imagem, cor e fundo transparente
    if (cfg.col === 'npcs' && ctx.session && ctx.session.state.table.tokens.some((t) => t.npcId === (saved || v).id)) npcToken(Object.assign({}, v, saved || {}), true);
    // editou a partir da ficha: volta para a ficha já atualizada
    if (fromDetail && cfg.detail) {
      const doc = Object.assign({}, v, saved || {});
      const i = items.findIndex((x) => x.id === doc.id);
      if (i >= 0) items[i] = doc;
      return open(doc);
    }
    ctx.rerender();
  }

  function open(item) {
    if (cfg.col === 'characters') return openGmSheet(el, item);
    if (cfg.col === 'locations') return openLocation(el, item, { onEdit: () => edit(item), onBack: () => ctx.rerender() });
    if (!cfg.detail) return edit(item);
    el.innerHTML = `<div class="view-head"><button class="btn" id="back">← Voltar</button><span class="spacer"></span>${cfg.detailButtons ? cfg.detailButtons(item) : ''}<button class="btn primary" id="ed">${icon('pencil', 'sm')} Editar</button></div>${cfg.detail(item)}`;
    $('#back').onclick = () => ctx.rerender();
    $('#ed').onclick = () => edit(item, true);
    if (cfg.bindDetail) cfg.bindDetail(el, item);
    ctx.reopenDetail = () => {
      if (!el.querySelector('.session-detail')) return false;
      open(item);
      return true;
    };
  }

  $('#add').onclick = () => (cfg.col === 'characters' ? openGmSheet(el, null) : edit(null));
  const imp = $('#impChar');
  if (imp) imp.onclick = async () => {
    try {
      const { pickCharacterFile } = await import('/shared/char-import.js');
      const doc = await pickCharacterFile(await loadCompendium());
      if (!doc) return;
      toast('Ficha importada: confira e clique em Salvar');
      openGmSheet(el, Object.assign(doc, { campaignId: ctx.campaign.id }));
    } catch (e) {
      toast(e.message, 'error');
    }
  };
}

// Ficha completa do personagem (mesmo editor do jogador), com permissão total para o Mestre.
let gmSheet = null;
async function openGmSheet(el, item) {
  const doc = item ? Object.assign({}, item) : Object.assign(blankCharacter(''), { campaignId: ctx.campaign.id });
  el.innerHTML = '<div class="gm-sheet-host"></div>';
  gmSheet = { id: doc.id || null };
  gmSheet.editor = await openSheetEditor(el.querySelector('.gm-sheet-host'), {
    doc,
    isGM: true,
    uploadImage: async (dataUrl) => (await api.upload(dataUrl)).url,
    onRoll: (expr, label) => ctx.session && ctx.session.panel.roll(expr, `${doc.name || 'Personagem'}: ${label}`, getSheetHidden() ? true : undefined),
    onSave: async (d) => {
      d.campaignId = d.campaignId || ctx.campaign.id;
      const saved = await api.save('characters', d);
      gmSheet.id = saved.id;
      return { item: saved };
    },
    onClose: () => {
      gmSheet = null;
      ctx.rerender();
    },
    onDelete: async (d) => {
      await api.del('characters', d.id);
      gmSheet = null;
      ctx.rerender();
    }
  });
}

function onSheetChanged({ id }) {
  if (gmSheet && gmSheet.id === id) {
    if (gmSheet.editor && gmSheet.editor.isDirty()) return toast('O jogador alterou esta ficha. Salve ou feche para ver a versão dele.');
    api.list('characters', ctx.campaign && ctx.campaign.id).then((list) => {
      const fresh = list.find((c) => c.id === id);
      if (fresh && gmSheet && gmSheet.id === id) openGmSheet($('#view'), fresh);
    });
    toast('A ficha foi atualizada pelo jogador');
  } else if (ctx.view === 'characters' && !gmSheet) ctx.rerender();
}

// ---------------- Convite ----------------
ctx.tunnel = { status: 'off', available: true };
let shareDlgUpdate = null;

function updateShareIndicator() {
  const b = $('#shareBtn');
  const on = ctx.tunnel.status === 'on';
  b.classList.toggle('online', on);
  b.title = on ? 'Mesa aberta na internet — clique para ver o link' : 'Convidar jogadores';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast('Link copiado');
}

$('#shareBtn').onclick = async () => {
  const [info, tun] = await Promise.all([api.info(), req('GET', '/api/gm/tunnel')]);
  ctx.tunnel = tun;
  const turn = info.room.turn || {};
  const dlg = document.createElement('dialog');
  dlg.className = 'modal share-modal';
  dlg.innerHTML = `<form method="dialog"><h3>Convidar jogadores</h3>
    <p class="muted" style="margin-top:0">Os jogadores entram pelo <b>navegador</b> (Chrome, Edge ou Firefox), sem instalar nada.</p>
    <section class="share-sec"><h4>${icon('radio', 'sm')} Pela internet</h4><div id="tunBox"></div></section>
    <section class="share-sec"><h4>${icon('users', 'sm')} Na mesma rede (Wi-Fi/cabo)</h4>
      <div class="share-urls">${info.urls.map((u) => `<code>${esc(u)}</code>`).join('') || '<i>Nenhuma rede encontrada</i>'}</div>
      <p class="muted small-note">Na rede local o navegador mostra um aviso de certificado (é o seu PC). Clique em <b>Avançado → Continuar</b>.</p></section>
    <label class="field wide"><span>${icon('lock', 'sm')} Senha da sala</span><input id="roomPw" value="${esc(info.room.password || '')}" placeholder="Recomendado ao abrir para a internet"></label>
    <details class="share-adv"><summary>Avançado: servidor TURN para a voz</summary>
      <p class="muted small-note">A voz vai direto entre os computadores. Em algumas redes (4G, redes corporativas, CGNAT) duas pessoas não conseguem se ouvir; um servidor TURN resolve isso repassando o áudio. Serviços como Metered, Twilio ou Cloudflare Calls fornecem esses dados.</p>
      <div class="form-grid" style="margin:8px 0 0">
        <label class="field wide"><span>Endereço(s) TURN</span><input id="turnUrls" value="${esc(turn.urls || '')}" placeholder="turn:servidor.com:3478, turns:servidor.com:443"></label>
        <label class="field"><span>Usuário</span><input id="turnUser" value="${esc(turn.username || '')}"></label>
        <label class="field"><span>Senha/credencial</span><input id="turnCred" type="password" value="${esc(turn.credential || '')}"></label>
      </div></details>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" value="ok">Concluir</button></div></form>`;
  document.body.appendChild(dlg);

  const draw = () => {
    const t = ctx.tunnel;
    const box = dlg.querySelector('#tunBox');
    const noPw = !dlg.querySelector('#roomPw').value;
    if (!t.available) {
      box.innerHTML = `<p class="muted">O componente de túnel (cloudflared) não foi encontrado nesta instalação.</p>`;
      return;
    }
    if (t.status === 'on' && t.url) {
      box.innerHTML = `<div class="tun-on"><span class="live-dot"></span><code class="tun-url">${esc(t.url)}</code><button type="button" class="btn dark small" id="tunCopy">${icon('link', 'sm')} Copiar</button></div>
        <p class="muted small-note">Envie esse link aos jogadores. Ele funciona enquanto o app estiver aberto e muda cada vez que você abrir o acesso.</p>
        ${noPw ? `<p class="warn-note">${icon('circle-alert', 'sm')} Qualquer pessoa com o link pode entrar. Defina uma senha da sala abaixo.</p>` : ''}
        <button type="button" class="btn danger small" id="tunStop">${icon('x', 'sm')} Fechar acesso pela internet</button>`;
      box.querySelector('#tunCopy').onclick = () => copyText(t.url);
      box.querySelector('#tunStop').onclick = () => req('POST', '/api/gm/tunnel', { action: 'stop' }).then((s) => ((ctx.tunnel = s), draw(), updateShareIndicator()));
    } else if (t.status === 'starting') {
      box.innerHTML = `<p class="tun-wait"><span class="spin"></span> ${esc(t.note || 'Criando o link seguro… (alguns segundos)')}</p>
        ${t.note ? `<button type="button" class="btn ghost small" id="tunCancel">${icon('x', 'sm')} Cancelar</button>` : ''}`;
      const cancel = box.querySelector('#tunCancel');
      if (cancel) cancel.onclick = () => req('POST', '/api/gm/tunnel', { action: 'stop' }).then((s) => ((ctx.tunnel = s), draw()));
    } else {
      box.innerHTML = `${t.status === 'error' ? `<p class="warn-note">${icon('circle-alert', 'sm')} ${esc(t.error || 'Falha ao abrir o túnel')}</p>` : ''}
        <p class="muted small-note">Cria um link <b>https</b> público e seguro (via Cloudflare, gratuito) para quem está em outra casa. Sem configurar roteador e sem aviso de certificado.</p>
        <button type="button" class="btn primary" id="tunStart">${icon('radio', 'sm')} ${t.status === 'error' ? 'Tentar de novo' : 'Abrir para internet'}</button>`;
      box.querySelector('#tunStart').onclick = () => req('POST', '/api/gm/tunnel', { action: 'start' }).then((s) => ((ctx.tunnel = s), draw()));
    }
  };
  shareDlgUpdate = draw;
  dlg.querySelector('#roomPw').oninput = draw;
  draw();

  dlg.addEventListener('close', async () => {
    shareDlgUpdate = null;
    await api.setRoom(dlg.querySelector('#roomPw').value);
    await req('POST', '/api/gm/room', { turn: { urls: dlg.querySelector('#turnUrls').value, username: dlg.querySelector('#turnUser').value, credential: dlg.querySelector('#turnCred').value } });
    dlg.remove();
  });
  dlg.showModal();
};

// Menu lateral recolhível e painéis (lembrados entre sessões)
const pref = (k, v) => {
  try {
    if (v === undefined) return localStorage.getItem(k);
    localStorage.setItem(k, v);
  } catch {}
};
const setPanel = (cls, key, on) => {
  $('.gm-app').classList.toggle(cls, on);
  pref(key, on ? '1' : '0');
  if (cls === 'no-right') {
    $('#toggleRight').innerHTML = icon(on ? 'chevron-left' : 'chevron-right', 'sm');
    $('#toggleRight').title = on ? 'Mostrar painel de apoio' : 'Esconder painel de apoio';
  }
  window.dispatchEvent(new Event('resize'));
};
$('#toggleRight').onclick = () => setPanel('no-right', 'mdm.noRight', !$('.gm-app').classList.contains('no-right'));
// altura real da barra superior (as ferramentas da mesa podem quebrar em duas linhas): na tela cheia o mapa começa logo abaixo
{
  const top = document.querySelector('.gm-top');
  if (top && window.ResizeObserver) new ResizeObserver(() => $('.gm-app').style.setProperty('--gm-top-live', top.offsetHeight + 'px')).observe(top);
}
setPanel('no-right', 'mdm.noRight', pref('mdm.noRight') === '1');

// Voz da mesa: fica no canto inferior esquerdo do menu lateral.
// Na tela cheia o menu some, então a voz vai para o topo da barra de ferramentas da mesa e volta ao sair.
{
  const voiceEl = $('#gmVoice');
  const pill = $('#sessPill');
  const pillHome = pill.parentElement;
  const pillNext = pill.nextElementSibling;
  const place = () => {
    const fs = document.body.classList.contains('fs-mode');
    const dest = fs ? $('#railVoice') || $('.gm-top') : $('#gmVoiceDock');
    if (voiceEl.parentElement !== dest) (fs ? dest.prepend(voiceEl) : dest.appendChild(voiceEl));
    // aviso "sessão ao vivo" também vai para a barra da mesa na tela cheia
    const sd = fs ? $('#railSess') : pillHome;
    if (sd && pill.parentElement !== sd) (fs ? sd.appendChild(pill) : pillHome.insertBefore(pill, pillNext));
  };
  new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
function syncVoiceFloat() {
  const s = ctx.session;
  if (s && s.voiceFloat) s.voiceFloat.show();
}
function setNavCollapsed(on) {
  $('.gm-app').classList.toggle('nav-collapsed', on);
  $('#navToggle').title = on ? 'Expandir menu' : 'Recolher menu';
  $('#navToggle').innerHTML = icon(on ? 'panel-left-open' : 'panel-left-close');
  pref('mdm.navCollapsed', on ? '1' : '0');
}
$('#navToggle').onclick = () => setNavCollapsed(!$('.gm-app').classList.contains('nav-collapsed'));
setNavCollapsed(pref('mdm.navCollapsed') === '1');

// ---------------- Atualização automática ----------------
// Ao abrir o app, verifica sozinho se há versão nova (GitHub ou pasta local) e oferece atualizar.
const fmtBuild = (t) => (t ? new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'desconhecida');
let updDismissed = false;
let updBanner = null;
function setUpdBanner(text, err = null) {
  if (!text) {
    if (updBanner) updBanner.remove();
    updBanner = null;
    return;
  }
  if (!updBanner) {
    updBanner = document.createElement('div');
    document.body.appendChild(updBanner);
  }
  updBanner.className = 'upd-banner' + (err ? ' err' : '');
  updBanner.title = err || '';
  updBanner.innerHTML = err
    ? `${icon('triangle-alert', 'sm')} <span>${esc(text)}</span><button class="upd-lnk" data-u="retry">Tentar de novo</button><a class="upd-lnk" href="${RELEASES_URL}" target="_blank" rel="noopener">Baixar no site</a><button class="upd-lnk" data-u="x" title="Fechar">${icon('x', 'sm')}</button>`
    : `${icon('download', 'sm')} ${esc(text)}`;
  if (err) {
    updBanner.querySelector('[data-u=retry]').onclick = () => {
      setUpdBanner('Procurando atualização…');
      clearTimeout(updTimer);
      updTimer = setTimeout(() => autoUpdate(true), 300);
    };
    updBanner.querySelector('[data-u=x]').onclick = () => setUpdBanner(null);
  }
}
const RELEASES_URL = 'https://github.com/offstageskyfall-web/dungeon-desk-releases/releases/latest';
let updTimer = null;
let updManual = false; // a pessoa clicou em "Tentar de novo": mostra o resultado, qualquer que seja
let updErrShown = '';
async function autoUpdate(force = false) {
  clearTimeout(updTimer);
  if (force) updManual = true;
  let info;
  try {
    info = await req('GET', '/api/gm/update' + (force ? '?force=1' : ''));
  } catch {
    updTimer = setTimeout(autoUpdate, 60000);
    return;
  }
  if (!info || !info.supported || updDismissed) return setUpdBanner(null);
  if (info.mode === 'github' && ['checking', 'downloading', 'idle'].includes(info.state)) {
    setUpdBanner(info.state === 'downloading' ? `Baixando atualização ${info.version || ''}… ${info.progress || 0}%` : updManual ? 'Procurando atualização…' : null);
    updTimer = setTimeout(autoUpdate, 4000);
    return;
  }
  // A busca falhou: avisa (antes o erro ficava escondido e a pessoa nunca recebia a versão nova).
  // O app tenta de novo sozinho a cada 10 min; aqui conferimos de 5 em 5.
  if (info.mode === 'github' && info.state === 'error') {
    if (updManual || updErrShown !== info.error) setUpdBanner('Não consegui procurar atualização', info.error || 'erro desconhecido');
    updErrShown = info.error;
    updManual = false;
    updTimer = setTimeout(autoUpdate, 5 * 60000);
    return;
  }
  if (updManual && info.mode === 'github' && info.state === 'none') {
    setUpdBanner(`Você já está na versão mais nova (${info.current || ''})`);
    setTimeout(() => setUpdBanner(null), 4000);
  } else if (!info.error) setUpdBanner(null);
  updManual = false;
  if (info.available) return offerUpdate(info);
  // continua de olho: uma versão publicada com o app aberto também aparece
  updTimer = setTimeout(autoUpdate, 30 * 60000);
}
function offerUpdate(info) {
  const dlg = document.createElement('dialog');
  dlg.className = 'modal';
  const what = info.mode === 'github'
    ? `<p>A versão <b>${esc(info.version || '')}</b> já foi baixada (você está na ${esc(info.current || '')}).</p>`
    : `<p class="muted">Versão instalada: ${fmtBuild(info.current)}<br>Versão nova: ${fmtBuild(info.latest)}</p>`;
  dlg.innerHTML = `<form method="dialog"><h3>${icon('refresh-cw')} Atualização disponível</h3>${what}
    <p>Ao atualizar, o app fecha, instala a versão nova e abre de novo sozinho em alguns segundos. Os jogadores conectados reconectam quando ele voltar.</p>
    ${info.mode === 'github' ? '<p class="muted small">Se escolher depois, a atualização é instalada quando você fechar o app.</p>' : `<p class="muted small">Procurando em: <code>${esc(info.folder || '')}</code> <a href="#" data-a="folder">mudar pasta</a></p>`}
    <div class="modal-actions"><span class="spacer"></span><button class="btn ghost" value="later">Depois</button>
    <button type="button" class="btn primary" data-a="install">${icon('download', 'sm')} Atualizar agora</button></div></form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => {
    updDismissed = true;
    dlg.remove();
  });
  const f = dlg.querySelector('[data-a=folder]');
  if (f) f.onclick = async (e) => {
    e.preventDefault();
    const v = await formDialog({ title: 'Pasta de atualizações', fields: [{ key: 'folder', label: 'Pasta onde ficam os instaladores novos (vazio = padrão)', wide: true }], values: { folder: info.folder } });
    if (!v) return;
    try {
      await req('POST', '/api/gm/update/folder', { folder: v.folder || '' });
      toast('Pasta salva');
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  const ins = dlg.querySelector('[data-a=install]');
  ins.onclick = async () => {
    ins.disabled = true;
    ins.textContent = 'Instalando…';
    try {
      await req('POST', '/api/gm/update/install');
      dlg.querySelector('form').insertAdjacentHTML('beforeend', '<p><b>Fechando para instalar… o app abre de novo em instantes.</b></p>');
    } catch (err) {
      toast(err.message, 'error');
      ins.disabled = false;
      ins.textContent = 'Atualizar agora';
    }
  };
  dlg.showModal();
}
setTimeout(autoUpdate, 2500);
// ---------------- Inicialização ----------------
(async function init() {
  if (!KEY) {
    document.body.innerHTML = '<div class="empty">Abra o Mestre pelo aplicativo.</div>';
    return;
  }
  const [monsters, spells, tables] = await Promise.all([api.srd('monsters'), api.srd('spells'), api.srd('tables')]);
  ctx.srd = { monsters, spells };
  setTables(tables);
  [ctx.customMonsters, ctx.customSpells, ctx.monsterArt] = await Promise.all([api.list('monsters'), api.list('spells'), api.list('monsterArt').catch(() => [])]);
  await loadCampaigns();
  initRef(ctx);
  // Painel de apoio: 1ª coluna sempre; 2ª coluna abre e fecha pela lingueta cinza
  const setCol2 = (on) => {
    $('.gm-app').classList.toggle('has-right2', on);
    pref('mdm.right2On', on ? '1' : '0');
    if (on && !ctx.rightBlocks2) ctx.rightBlocks2 = initRightBlocks($('#right2'), { id: 'right2', widthVar: '--right2-w-user', widthClass: 'custom-w2' });
    const left = $('.gm-app').classList.contains('col2-left');
    $('#toggleCol2').innerHTML = icon(on ? (left ? 'chevron-left' : 'chevron-right') : 'plus', 'sm');
    $('#col2Side').hidden = !on;
    $('#toggleCol2').title = on ? 'Fechar a 2ª coluna de apoio' : 'Abrir uma 2ª coluna de apoio';
    window.dispatchEvent(new Event('resize'));
  };
  $('#toggleCol2').onclick = () => setCol2(!$('.gm-app').classList.contains('has-right2'));
  // lado da 2ª coluna: direita (junto da 1ª) ou esquerda (ao lado do menu)
  ctx.setCol2Side = (left) => {
    $('.gm-app').classList.toggle('col2-left', left);
    pref('mdm.right2Side', left ? 'left' : 'right');
    $('#col2Side').title = left ? 'Levar a 2ª coluna para a direita' : 'Levar a 2ª coluna para a esquerda';
    setCol2($('.gm-app').classList.contains('has-right2'));
  };
  $('#col2Side').innerHTML = icon('arrow-left-right', 'sm');
  $('#col2Side').onclick = () => ctx.setCol2Side(!$('.gm-app').classList.contains('col2-left'));
  ctx.setCol2Side(pref('mdm.right2Side') === 'left');
  ctx.rightBlocks = initRightBlocks($('#right'));
  setCol2(pref('mdm.right2On') === '1');
  const refreshCol1 = ctx.rightBlocks.refresh;
  ctx.rightBlocks.refresh = () => {
    refreshCol1();
    if (ctx.rightBlocks2) ctx.rightBlocks2.refresh();
  };
  ctx.session = connectTable({
    auth: { role: 'gm', key: KEY },
    mapEl: $('#map'),
    sideEl: null,
    voiceEl: $('#gmVoice'),
    voiceCompact: true,
    isGM: true,
    mapOpts: initTableTools.mapOpts,
    onSessionState: () => {
      drawSessPill();
      if (ctx.view === 'notebook' && ctx.notebookRefresh) ctx.notebookRefresh();
      if (ctx.view === 'dashboard') go('dashboard'); // o cartão de sessão do Painel muda (iniciar ↔ ao vivo)
    },
    fsActions: combatActions,
    onSeatContext: initTableTools.seatContext,
    onInit: (state, first) => {
      drawSessPill();
      if (ctx.musicBar) {
        ctx.musicBar.apply(state.music);
        ctx.musicBar.initLayers(state.musicLayers || []);
      }
      if (first) {
        ctx.session.voice.onChange = ((orig) => () => {
          orig();
          syncVoiceFloat();
        })(ctx.session.voice.onChange);
        syncVoiceFloat();
      }
    },
    onCombat: (c) => {
      const b = $('#combatBadge');
      b.hidden = !c.active;
      b.textContent = c.active ? 'R' + c.round : '';
      if (ctx.view === 'combat' && !ctx.combatEditing) ctx.rerender();
      refreshCombatBlocks();
    },
    onTable: () => {
      if (ctx.view === 'table') initTableTools.refresh();
    },
    onError: (m) => toast(m.charAt(0).toUpperCase() + m.slice(1), 'error')
  });
  // Barra inferior de som (músicas do YouTube sincronizadas para toda a mesa)
  ctx.musicBar = initMusicBar($('#gmMusic'));
  initHotkeys();
  initSpellPop();
  $('#setBtn').onclick = () => openSettings();
  // notas de atualização: aparecem uma vez quando o app abre numa versão nova
  api.info().then((info) => {
    ctx.appVersion = info.version;
    // os dados estavam corrompidos ao abrir: o app recuperou de um backup; avisa o mestre
    if (info.recovered) {
      const dlg = document.createElement('dialog');
      dlg.className = 'modal';
      dlg.innerHTML = `<form method="dialog"><h3>${icon('triangle-alert')} Dados recuperados</h3>
        <p>O arquivo de dados estava danificado (isso pode acontecer quando o computador desliga ou trava de repente). O Dungeon Desk recuperou tudo de: <b>${esc(info.recovered.from || 'backup')}</b>.</p>
        <p class="muted small">Uma cópia do arquivo danificado foi guardada como <code>${esc(info.recovered.corruptFile || '')}</code>. Se faltar algo recente, veja outros backups em Configurações › Backups.</p>
        <div class="modal-actions"><button type="button" class="btn" data-bk>${icon('save', 'sm')} Ver backups</button><span class="spacer"></span><button class="btn primary" value="ok">Entendi</button></div></form>`;
      document.body.appendChild(dlg);
      dlg.querySelector('[data-bk]').onclick = () => {
        dlg.close();
        openSettings('backups');
      };
      dlg.addEventListener('close', () => {
        dlg.remove();
        req('POST', '/api/gm/backups/dismiss', {}).catch(() => {});
      });
      dlg.showModal();
    }
    setTimeout(() => showWhatsNew(info.version), 1200);
    setTimeout(() => warnMissingContent(openSettings), 1600);
  }).catch(() => {});
  // primeiro uso: tutorial guiado (espera fechar as novidades e outras janelas)
  import('/shared/tour.js').then(({ tourDone, startGmTour }) => {
    if (tourDone('gm')) return;
    let tries = 0;
    const wait = () => {
      if (document.querySelector('dialog[open]') && tries++ < 60) return setTimeout(wait, 800);
      startGmTour();
    };
    setTimeout(wait, 2200);
  });
  initAttention(ctx.session.socket);
  initFocus(ctx.session.socket, toast);
  // desfazer/refazer da mesa (Ctrl+Z / Ctrl+Y)
  ctx.history = initTableHistory(ctx.session, { isActive: () => ctx.view === 'table', onChange: (c) => ctx.onHistory && ctx.onHistory(c) });
  ctx.session.socket.on('sheet:changed', onSheetChanged);
  ctx.session.socket.on('tunnel', (st) => {
    const was = ctx.tunnel.status;
    ctx.tunnel = st;
    updateShareIndicator();
    if (shareDlgUpdate) shareDlgUpdate();
    if (was === 'on' && st.status === 'error') toast('O acesso pela internet caiu: ' + (st.error || ''), 'error');
  });
  req('GET', '/api/gm/tunnel').then((st) => {
    ctx.tunnel = st;
    updateShareIndicator();
  });
  go('dashboard');
})();

export { timeStr };

// capas dos livros (PDF) que ainda não existem são geradas em segundo plano, sem travar a tela
prewarmBookCovers();
