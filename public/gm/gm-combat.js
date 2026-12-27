// Rastreador de combate/iniciativa e construtor de encontros.
import { openHpPop } from '/shared/hp-pop.js';
import { $, $$, esc, toast, formDialog, confirmDialog, icon } from '/shared/util.js';
import { ctx } from './gm.js';
import { startTour, ENCOUNTERS_TOUR, ENC_EDITOR_TOUR } from '/shared/tour.js';
import { statblockHTML, allMonsters, pickMonster, monsterArt, monsterSize } from './gm-compendium.js';
import { pickLocationImage } from './gm-locations.js';
import { simplifyWalls, closeGaps } from '/shared/vision.js';
import { editEncounterScene, encounterTokens, defaultPositions } from './gm-encounter-map.js';
import { sheetOfCombatant, initPhase } from './gm-phase.js';
import { ENCOUNTER } from './gm-ref-data.js';

import { CONDITION_NAMES } from '/shared/conditions.js';
export const CONDITIONS = CONDITION_NAMES;

const uid = () => Math.random().toString(36).slice(2, 10);
const clone = (o) => JSON.parse(JSON.stringify(o));
const getCombat = () => clone(ctx.session.state.combat || { active: false, round: 1, turn: 0, combatants: [] });
const push = (c) => {
  ctx.session.state.combat = c;
  ctx.session.socket.emit('combat:set', c);
};

function hpMode() {
  try {
    return localStorage.getItem('mdm.hpMode') || 'avg';
  } catch {
    return 'avg';
  }
}

export function monsterCombatants(mon, count = 1, opts = {}) {
  const out = [];
  const initMod = Math.floor(((mon.abilities ? mon.abilities[1] : 10) - 10) / 2);
  for (let i = 0; i < count; i++) {
    let hp = mon.hp;
    if (opts.hpMode === 'roll' && mon.hpDice) {
      try {
        hp = Math.max(1, Dice.roll(mon.hpDice).total);
      } catch {}
    }
    out.push({ name: count > 1 ? `${mon.name} ${i + 1}` : mon.name, init: null, initMod, hp, maxHp: hp, ac: mon.ac, isPlayer: false, monsterId: mon.id, color: '#8b2b1f', hidden: !!opts.hidden });
  }
  return out;
}

export function addToCombat(list, { placeTokens = false } = {}) {
  const c = getCombat();
  const tokens = ctx.session.state.table.tokens;
  let n = 0;
  for (const x of list) {
    const item = Object.assign({ id: uid(), conditions: [] }, x);
    // token que já está no combate não entra de novo
    if (item.tokenId && c.combatants.some((y) => y.tokenId === item.tokenId)) continue;
    // e leva a vida, a CA e a ficha que tem na mesa (sem isso, o dano dado pelo token não contava)
    const tk = item.tokenId && !item.characterId && item.maxHp == null ? tokens.find((t) => t.id === item.tokenId) : null;
    if (tk && !item.isPlayer) {
      const m = tk.monsterId ? allMonsters().find((y) => y.id === tk.monsterId) : null;
      const maxHp = tk.maxHp || (m && m.hp) || null;
      if (maxHp) Object.assign(item, { maxHp, hp: tk.hp ?? maxHp });
      if (item.ac == null) item.ac = tk.ac ?? (m ? m.ac : null);
      if (m) Object.assign(item, { monsterId: m.id, initMod: item.initMod || Math.floor((((m.abilities || [])[1] || 10) - 10) / 2) });
      if (tk.phaseOn) item.phaseOn = true;
    }
    if (item.characterId) {
      if (c.combatants.some((y) => y.characterId === item.characterId)) continue;
      const tok = tokens.find((t) => t.characterId === item.characterId && !t.summonOf);
      if (tok) item.tokenId = tok.id;
      c.combatants.push(item);
      for (const st of tokens.filter((t) => t.summonOf === item.characterId && !c.combatants.some((y) => y.tokenId === t.id)))
        c.combatants.push({ id: uid(), name: st.name, init: item.init ?? null, initMod: item.initMod || 0, hp: st.hp, maxHp: st.maxHp, ac: st.ac, isPlayer: false, ally: true, tokenId: st.id, color: st.color, conditions: [], summonOf: item.characterId });
      continue;
    } else if (placeTokens) {
      const p = item.pos || { x: 12 + (n % 5), y: 3 + Math.floor(n / 5) };
      delete item.pos;
      const tok = { id: 'tk' + uid(), name: item.name, x: p.x, y: p.y, size: 1, color: item.color, hidden: !!item.hidden, monsterId: item.monsterId };
      const mon = item.monsterId ? allMonsters().find((m) => m.id === item.monsterId) : null;
      const art = mon ? monsterArt(mon) : null;
      if (art && art.url) Object.assign(tok, { img: art.url, clearBg: art.clearBg });
      if (mon) tok.size = monsterSize(mon);
      ctx.session.socket.emit('token:upsert', tok);
      item.tokenId = tok.id;
      n++;
    }
    c.combatants.push(item);
  }
  push(c);
}

// Ações usadas também pela tela cheia da mesa virtual.
export const combatActions = {
  next() {
    const c = getCombat();
    if (!c.active || !c.combatants.length) return;
    c.turn++;
    if (c.turn >= c.combatants.length) {
      c.turn = 0;
      c.round++;
    }
    push(c);
  },
  prev() {
    const c = getCombat();
    if (!c.active || !c.combatants.length) return;
    c.turn--;
    if (c.turn < 0) {
      c.turn = c.combatants.length - 1;
      c.round = Math.max(1, c.round - 1);
    }
    push(c);
  },
  // Vida de um combatente pelas listas de iniciativa (painel de apoio, tela cheia): { delta } ou { hp, maxHp }
  setHp(id, p) {
    const c = getCombat();
    const x = c.combatants.find((y) => y.id === id);
    if (!x) return;
    if (p.delta) x.hp = Math.max(0, x.maxHp ? Math.min(x.maxHp, (x.hp || 0) + p.delta) : (x.hp || 0) + p.delta);
    else {
      if (p.maxHp != null) x.maxHp = p.maxHp;
      if (p.hp != null) x.hp = x.maxHp ? Math.min(x.maxHp, p.hp) : p.hp;
    }
    push(c);
    syncPC(x);
    refreshCombatBlocks();
    if (ctx.view === 'combat' && !ctx.combatEditing) ctx.rerender();
  },
  // Esconde/mostra a entrada na lista de iniciativa dos jogadores (o token continua no mapa).
  toggleListHidden(id) {
    const c = getCombat();
    const x = c.combatants.find((y) => y.id === id);
    if (!x) return;
    x.listHidden = !x.listHidden;
    push(c);
  }
};

function sortCombat(c) {
  const cur = c.combatants[c.turn];
  // invocações de jogadores: sempre logo depois de quem as invocou (com a mesma iniciativa)
  const ownerOf = (x) => x.summonOf && c.combatants.find((o) => o.characterId === x.summonOf);
  const sums = c.combatants.filter(ownerOf);
  for (const x of sums) x.init = ownerOf(x).init;
  const rest = c.combatants.filter((x) => !sums.includes(x));
  rest.sort((a, b) => (b.init ?? -99) - (a.init ?? -99) || (b.initMod || 0) - (a.initMod || 0));
  for (const x of sums) {
    let i = rest.indexOf(ownerOf(x));
    while (i + 1 < rest.length && rest[i + 1].summonOf === x.summonOf) i++;
    rest.splice(i + 1, 0, x);
  }
  c.combatants = rest;
  c.turn = Math.max(0, c.combatants.indexOf(cur));
}

export async function combatView(el) {
  const c = getCombat();
  const cur = c.combatants[c.turn];
  initPhase();
  const mon = sheetOfCombatant(cur);
  el.innerHTML = `
    <div class="view-head"><h2>${icon('sword')} Combate</h2>
      ${c.active ? `<span class="tag red">Em combate</span>` : '<span class="tag">Preparação</span>'}
      <span class="spacer"></span>
      <button class="btn" data-a="party">${icon('users', 'sm')} Grupo</button>
      <button class="btn" data-a="monster">${icon('skull', 'sm')} Criatura</button>
      <button class="btn" data-a="manual">${icon('plus', 'sm')} Manual</button>
      <button class="btn dark" data-a="roll">${icon('dices', 'sm')} Rolar iniciativa</button>
      <button class="btn danger" data-a="clear">${icon('trash-2', 'sm')} Limpar</button>
    </div>
    <div class="combat-grid">
      <div>
        <div class="combat-bar">
          ${c.active
            ? `<span class="round"><small>Rodada</small>${c.round}</span><span class="spacer"></span><button class="btn" data-a="prev">${icon('chevron-left', 'sm')} Anterior</button><button class="btn primary" data-a="next">Próximo turno ${icon('chevron-right', 'sm')}</button><button class="btn" data-a="end">${icon('flag', 'sm')} Encerrar</button>`
            : `<button class="btn primary" data-a="start" ${c.combatants.length ? '' : 'disabled'}>${icon('swords', 'sm')} Iniciar combate</button><span style="color:var(--chrome-muted);font-size:13px">Adicione combatentes, role a iniciativa e inicie.</span>`}
        </div>
        <div id="rows">${c.combatants.length ? c.combatants.map((x, i) => rowHTML(x, i, c)).join('') : '<div class="empty">Nenhum combatente. Use os botões acima ou inicie um Encontro.</div>'}</div>
      </div>
      <div>
        ${mon ? statblockHTML(mon) : cur ? `<div class="card"><h3>${esc(cur.name)}</h3><p class="muted">${cur.isPlayer ? 'Personagem de jogador' : 'Combatente manual'}</p></div>` : '<div class="card muted">O bloco de estatísticas da criatura do turno aparece aqui.</div>'}
      </div>
    </div>`;

  const act = {
    party: async () => {
      const chars = ctx.campaign ? await ctx.api.list('characters', ctx.campaign.id) : [];
      if (!chars.length) return toast('Cadastre personagens na campanha primeiro');
      addToCombat(chars.map((ch) => ({ name: ch.name, init: null, initMod: ch.initMod || 0, hp: ch.hp, maxHp: ch.maxHp, ac: ch.ac, isPlayer: true, characterId: ch.id, color: ch.color })));
    },
    monster: async () => {
      const r = await pickMonster();
      if (!r) return;
      addToCombat(monsterCombatants(r.monster, r.count, { hpMode: r.hpMode, hidden: r.hidden }), { placeTokens: r.place });
    },
    manual: async () => {
      const v = await formDialog({ title: 'Combatente manual', fields: [{ key: 'name', label: 'Nome', wide: true }, { key: 'init', label: 'Iniciativa', type: 'number' }, { key: 'initMod', label: 'Bônus inic.', type: 'number', default: 0 }, { key: 'hp', label: 'PV', type: 'number' }, { key: 'ac', label: 'CA', type: 'number' }, { key: 'isPlayer', label: 'É personagem de jogador', type: 'checkbox' }] });
      if (!v || !v.name) return;
      v.maxHp = v.hp;
      addToCombat([v]);
    },
    roll: () => {
      const c2 = getCombat();
      let n = 0;
      for (const x of c2.combatants) if (x.init == null || x.init === '') {
        x.init = Dice.roll('1d20').total + (Number(x.initMod) || 0);
        n++;
      }
      sortCombat(c2);
      push(c2);
      toast(n ? `Iniciativa rolada para ${n} combatente(s)` : 'Todos já têm iniciativa (apague o valor para rolar de novo)');
    },
    clear: async () => {
      if (!(await confirmDialog('Remover todos os combatentes?'))) return;
      const ids = getCombat().combatants.filter((x) => x.tokenId && !x.characterId).map((x) => x.tokenId);
      if (ids.length && (await confirmDialog(`Remover também ${ids.length} token(s) de criaturas da mesa?`))) ids.forEach((id) => ctx.session.socket.emit('token:delete', id));
      push({ active: false, round: 1, turn: 0, combatants: [] });
    },
    start: () => {
      const c2 = getCombat();
      sortCombat(c2);
      Object.assign(c2, { active: true, round: 1, turn: 0 });
      push(c2);
    },
    end: () => {
      const c2 = getCombat();
      c2.active = false;
      push(c2);
    },
    next: () => combatActions.next(),
    prev: () => combatActions.prev()
  };
  $$('[data-a]', el).forEach((b) => (b.onclick = () => act[b.dataset.a]()));

  // edição por linha
  const rows = $('#rows');
  rows.addEventListener('focusin', () => (ctx.combatEditing = true));
  rows.addEventListener('focusout', () =>
    setTimeout(() => {
      const still = rows.isConnected && rows.contains(document.activeElement);
      if (ctx.combatEditing && !still && rows.isConnected) {
        ctx.combatEditing = false;
        ctx.rerender();
      }
      ctx.combatEditing = still;
    }, 0)
  );
  $$('.combat-row', rows).forEach((row) => {
    const id = row.dataset.id;
    const edit = (fn) => {
      const c2 = getCombat();
      const x = c2.combatants.find((y) => y.id === id);
      if (!x) return;
      fn(x, c2);
      push(c2);
      if (document.activeElement.tagName !== 'INPUT') {
        ctx.combatEditing = false;
        ctx.rerender();
      }
      return x;
    };
    row.querySelector('.init-in').onchange = (e) =>
      edit((x, c2) => {
        x.init = e.target.value === '' ? null : Number(e.target.value);
        if (!c2.active) sortCombat(c2);
      });
    row.querySelector('.ac-in').onchange = (e) => edit((x) => (x.ac = Number(e.target.value)));
    row.querySelector('.maxhp-in').onchange = (e) => edit((x) => (x.maxHp = Number(e.target.value)));
    row.querySelector('.hp-in').onchange = (e) => syncPC(edit((x) => (x.hp = Number(e.target.value))));
    const amt = row.querySelector('.amt');
    const applyHp = (sign) => {
      const v = Math.abs(Number(amt.value) || 0);
      if (!v) return;
      syncPC(edit((x) => (x.hp = Math.max(0, Math.min(x.maxHp || 9999, (x.hp || 0) + sign * v)))));
      ctx.combatEditing = false;
      ctx.rerender();
    };
    row.querySelector('.dmg').onclick = () => applyHp(-1);
    row.querySelector('.heal').onclick = () => applyHp(1);
    amt.onkeydown = (e) => {
      if (e.key === 'Enter') applyHp(e.shiftKey ? 1 : -1);
    };
    row.querySelector('.conds-btn').onclick = async () => {
      const x = getCombat().combatants.find((y) => y.id === id);
      const v = await formDialog({ title: `Condições — ${x.name}`, fields: CONDITIONS.map((k) => ({ key: k, label: k, type: 'checkbox' })), values: Object.fromEntries(CONDITIONS.map((k) => [k, (x.conditions || []).includes(k)])) });
      if (!v) return;
      edit((y) => (y.conditions = CONDITIONS.filter((k) => v[k])));
    };
    row.querySelector('.hide-btn').onclick = () =>
      edit((x) => {
        x.hidden = !x.hidden;
        if (x.tokenId) ctx.session.socket.emit('token:upsert', { id: x.tokenId, hidden: x.hidden });
      });
    row.querySelector('.del-btn').onclick = () =>
      edit((x, c2) => {
        const i = c2.combatants.indexOf(x);
        c2.combatants.splice(i, 1);
        if (i < c2.turn) c2.turn--;
        if (c2.turn >= c2.combatants.length) c2.turn = 0;
      });
    row.querySelector('.list-btn').onclick = () => edit((x) => (x.listHidden = !x.listHidden));
    row.querySelector('.turn-btn').onclick = () => edit((x, c2) => (c2.turn = c2.combatants.indexOf(x)));
  });
}

// Dano/cura vindo do mini painel do token: se o token está no combate, altera lá (e na ficha do PJ)
export function removeTokenFromCombat(tokenId) {
  const c = getCombat();
  const i = c.combatants.findIndex((x) => x.tokenId === tokenId);
  if (i < 0) return;
  c.combatants.splice(i, 1);
  if (i < c.turn) c.turn--;
  if (c.turn >= c.combatants.length) c.turn = 0;
  push(c);
}
export function combatantOfToken(tokenId) {
  const c = ctx.session && ctx.session.state.combat;
  return c && c.combatants ? c.combatants.find((x) => x.tokenId === tokenId) : null;
}
export function tokenHpDelta(tokenId, delta) {
  const c2 = getCombat();
  const x = c2.combatants.find((y) => y.tokenId === tokenId);
  if (!x) return false;
  x.hp = Math.max(0, Math.min(x.maxHp || 9999, (x.hp || 0) + delta));
  push(c2);
  syncPC(x);
  if (ctx.view === 'combat' && !ctx.combatEditing) ctx.rerender();
  return true;
}

function syncPC(x) {
  if (x && x.characterId) ctx.api.save('characters', { id: x.characterId, hp: x.hp }).catch(() => {});
}

function rowHTML(x, i, c) {
  const pct = x.maxHp ? Math.max(0, Math.min(100, (x.hp / x.maxHp) * 100)) : 100;
  const color = pct > 50 ? 'var(--green)' : pct > 25 ? 'var(--amber)' : 'var(--accent)';
  return `<div class="combat-row ${x.isPlayer ? 'pc' : ''} ${c.active && i === c.turn ? 'current' : ''} ${x.hp <= 0 && x.maxHp ? 'dead' : ''}" data-id="${esc(x.id)}">
    <input class="init-in" type="number" value="${x.init ?? ''}" title="Iniciativa (bônus ${x.initMod >= 0 ? '+' : ''}${x.initMod || 0})">
    <div class="nm"><b><span class="dot" style="background:${esc(x.color || '#888')};width:10px;height:10px"></span> ${esc(x.name)} ${x.isPlayer ? '<span class="tag">PJ</span>' : ''} ${x.phaseOn ? `<span class="tag red">${icon('skull', 'sm')} 2ª fase</span>` : ''} ${x.hidden ? `<span class="tag">${icon('eye-off', 'sm')} oculto</span>` : x.listHidden ? `<span class="tag">${icon('list-x', 'sm')} fora da lista</span>` : ''}</b>
      <div class="hpbar"><i style="width:${pct}%;background:${color}"></i></div>
      <div class="conds">${(x.conditions || []).map((k) => `<span class="cond">${esc(k)}</span>`).join('')}</div></div>
    <label>CA<input class="ac-in" type="number" value="${x.ac ?? ''}"></label>
    <label>Pontos de vida<span class="hp-ctl"><input class="hp-in" type="number" value="${x.hp ?? ''}" title="PV atual">/<input class="maxhp-in" type="number" value="${x.maxHp ?? ''}" title="PV máximo"></span></label>
    <label>Dano / cura<span class="hp-ctl"><input class="amt" type="number" min="0" placeholder="0" title="Enter = dano, Shift+Enter = cura"><button class="btn small danger dmg" title="Dano">${icon('minus', 'sm')}</button><button class="btn small heal" title="Cura">${icon('heart', 'sm')}</button></span></label>
    <div class="row-actions"><button class="btn ghost conds-btn" title="Condições">${icon('circle-alert')}</button><button class="btn ghost hide-btn" title="${x.hidden ? 'Revelar aos jogadores (lista e token)' : 'Ocultar dos jogadores (lista e token)'}">${icon(x.hidden ? 'eye-off' : 'eye')}</button><button class="btn ghost list-btn" title="${x.listHidden ? 'Mostrar na lista de iniciativa dos jogadores' : 'Ocultar só da lista de iniciativa (token continua visível)'}" style="${x.listHidden ? 'color:var(--accent)' : ''}">${icon(x.listHidden ? 'list-x' : 'list')}</button><button class="btn ghost turn-btn" title="Definir como turno atual">${icon('play')}</button><button class="btn ghost del-btn" title="Remover">${icon('x')}</button></div>
  </div>`;
}

// ---------------- Encontros ----------------
const multiplier = (n) => (n <= 1 ? 1 : n === 2 ? 1.5 : n <= 6 ? 2 : n <= 10 ? 2.5 : n <= 14 ? 3 : 4);

export function difficulty(monsters, partyLevels) {
  const count = monsters.reduce((s, m) => s + m.count, 0);
  const base = monsters.reduce((s, m) => s + (m.monster.xp || 0) * m.count, 0);
  const E = ENCOUNTER;
  const lost = monsters.some((m) => m.monster.missing); // sem todas as criaturas não dá para medir a dificuldade
  const adj = E.multiplier ? Math.round(base * multiplier(count)) : base;
  const th = E.names.map(() => 0);
  partyLevels.forEach((l) => E.levels[Math.min(20, Math.max(1, l)) - 1].forEach((v, i) => (th[i] += v)));
  const cls = ['easy', 'medium', 'hard', 'deadly'];
  if (E.mode === 'budget') {
    // orçamento de XP: a primeira faixa em que o encontro cabe; passou de todas, está acima da mais alta
    const k = th.findIndex((v) => adj <= v);
    const last = E.names.length;
    return { base, adj, th, names: E.names, label: lost ? 'Incompleto' : !base ? 'Sem ameaça' : k < 0 ? `Acima de ${E.names[last - 1].toLowerCase()}` : E.names[k], cls: lost ? 'medium' : !base ? 'easy' : cls[Math.min(3, k < 0 ? last : k)] };
  }
  let idx = -1;
  th.forEach((v, i) => {
    if (adj >= v) idx = i;
  });
  return { base, adj, th, names: E.names, label: lost ? 'Incompleto' : idx < 0 ? 'Trivial' : E.names[idx], cls: lost ? 'medium' : idx < 0 ? 'easy' : cls[Math.min(3, idx)] };
}

// ---------- grupos de encontros (pastas): listas de encontros aleatórios, sorteadas como as tabelas ----------
export const encGroupOf = (e) => String((e && e.group) || '').trim();
const encWeight = (e) => Math.max(1, Math.min(20, Math.round(Number(e && e.weight) || 1)));
export function encGroups(encs) {
  return [...new Set(encs.map(encGroupOf).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
// faixas do dado de cada encontro do grupo (peso 2 = duas faces), como numa tabela de encontros
export function encRanges(list) {
  let n = 0;
  return list.map((e) => {
    const w = encWeight(e);
    const r = { e, from: n + 1, to: n + w };
    n += w;
    return r;
  });
}
export function rollEncGroup(list) {
  const rs = encRanges(list);
  const sides = rs.length ? rs[rs.length - 1].to : 0;
  if (!sides) return null;
  const roll = 1 + Math.floor(Math.random() * sides);
  return { roll, sides, e: rs.find((r) => roll >= r.from && roll <= r.to).e };
}
const rangeText = (r) => (r.from === r.to ? String(r.from) : `${r.from}–${r.to}`);
let knownGroups = [];

export async function encountersView(el) {
  const [encs, chars] = await Promise.all([ctx.api.list('encounters', ctx.campaign.id), ctx.api.list('characters', ctx.campaign.id)]);
  const mons = allMonsters();
  const levels = chars.length ? chars.map((c) => Number(c.level) || 1) : Array(4).fill(Number(ctx.campaign.level) || 1);
  const groups = encGroups(encs);
  knownGroups = groups;
  const card = (e, rg) => {
    const list = (e.monsters || []).map((x) => ({ monster: mons.find((m) => m.id === x.monsterId) || { name: 'Criatura não instalada', xp: 0, missing: true }, count: x.count }));
    const d = difficulty(list, levels);
    return `<div class="card item-card" data-id="${esc(e.id)}">${e.scene && e.scene.url ? `<div class="loc-card-img" style="background-image:url('${esc(e.scene.url)}')"><span class="tag">${icon('map', 'sm')} ${esc(e.scene.name || 'cenário')}</span></div>` : ''}<div class="title">${rg ? `<span class="enc-range" title="Faixa no dado do grupo">${rangeText(rg)}</span>` : ''}<b>${esc(e.name)}</b><span class="spacer"></span><span class="diff-label diff-${d.cls}">${d.label}</span></div>
        <div class="sub">${list.map((x) => `${x.count}× ${esc(x.monster.name)}`).join(', ') || 'Sem criaturas'}</div><div class="stats"><span class="stat">XP <b>${d.base}</b></span>${d.adj !== d.base ? `<span class="stat">Ajustado <b>${d.adj}</b></span>` : ''}</div>
        <div class="row"><button class="btn small primary" data-run="${esc(e.id)}">${icon('swords', 'sm')} Iniciar</button></div></div>`;
  };
  const loose = encs.filter((e) => !encGroupOf(e));
  const folded = new Set(JSON.parse(localStorage.getItem('mdm.encFolded') || '[]'));
  const groupHTML = (g) => {
    const list = encs.filter((e) => encGroupOf(e) === g);
    const rs = encRanges(list);
    return `<section class="enc-group ${folded.has(g) ? 'folded' : ''}" data-group="${esc(g)}"><div class="enc-group-head"><button type="button" class="enc-fold" data-fold="${esc(g)}" title="Abrir/fechar a pasta">${icon(folded.has(g) ? 'folder' : 'folder-open', 'sm')} <b>${esc(g)}</b> <small class="muted">${list.length} encontro(s) • d${rs.length ? rs[rs.length - 1].to : 0}</small></button><span class="spacer"></span><button type="button" class="btn small" data-addg="${esc(g)}" title="Novo encontro nesta pasta">${icon('plus', 'sm')}</button><button type="button" class="btn small primary" data-rollg="${esc(g)}">${icon('dices', 'sm')} Sortear</button></div>
      <div class="enc-roll-out" data-out="${esc(g)}"></div>
      <div class="grid-cards">${rs.map((r) => card(r.e, r)).join('')}</div></section>`;
  };
  el.innerHTML = `<div class="view-head"><h2>${icon('swords')} Encontros</h2><button type="button" class="help-btn" data-help title="Tutorial: o que dá para fazer aqui e como usar">${icon('info', 'sm')} Como usar</button><span class="tag">${icon('users', 'sm')} ${levels.length} PJ • níveis ${levels.join(', ')}</span><span class="spacer"></span><button class="btn" id="addGroup" title="Cria uma pasta de encontros aleatórios (ex.: Estrada à noite, Floresta, Masmorra nível 1)">${icon('folder-plus', 'sm')} Novo grupo</button><button class="btn primary" id="add">${icon('plus', 'sm')} Novo encontro</button></div>
    ${groups.map(groupHTML).join('')}
    ${groups.length && loose.length ? `<h4 class="enc-loose-head">${icon('swords', 'sm')} Encontros sem grupo</h4>` : ''}
    <div class="grid-cards">${loose.length ? loose.map((e) => card(e)).join('') : encs.length ? '' : '<div class="empty" style="grid-column:1/-1">Monte encontros com criaturas do bestiário e veja a dificuldade calculada pelo nível do grupo. Use <b>Novo grupo</b> para criar pastas de encontros aleatórios e sorteá-los como numa tabela.</div>'}</div>`;

  $('#add').onclick = () => editEncounter({ campaignId: ctx.campaign.id, name: '', monsters: [] }, levels, chars);
  $('#addGroup').onclick = async () => {
    const r = await formDialog({ title: 'Novo grupo de encontros', fields: [{ key: 'group', label: 'Nome do grupo (pasta)', placeholder: 'Ex.: Estrada à noite' }], submitLabel: 'Criar e adicionar encontro' });
    const g = r && String(r.group || '').trim().slice(0, 40);
    if (g) editEncounter({ campaignId: ctx.campaign.id, name: '', monsters: [], group: g }, levels, chars);
  };
  $('[data-help]', el).onclick = () => startTour('encounters', ENCOUNTERS_TOUR);
  $$('[data-id]', el).forEach((c) => (c.onclick = (ev) => {
    if (ev.target.closest('[data-run]')) return;
    editEncounter(encs.find((e) => e.id === c.dataset.id), levels, chars);
  }));
  $$('[data-run]', el).forEach((b) => (b.onclick = () => runEncounter(encs.find((x) => x.id === b.dataset.run), chars)));
  $$('[data-addg]', el).forEach((b) => (b.onclick = () => editEncounter({ campaignId: ctx.campaign.id, name: '', monsters: [], group: b.dataset.addg }, levels, chars)));
  $$('[data-fold]', el).forEach((b) => (b.onclick = () => {
    const g = b.dataset.fold;
    folded.has(g) ? folded.delete(g) : folded.add(g);
    localStorage.setItem('mdm.encFolded', JSON.stringify([...folded]));
    b.closest('.enc-group').classList.toggle('folded', folded.has(g));
    b.querySelector('svg use').setAttribute('href', `/shared/icons.svg#i-${folded.has(g) ? 'folder' : 'folder-open'}`);
  }));
  $$('[data-rollg]', el).forEach((b) => (b.onclick = () => {
    const g = b.dataset.rollg;
    const out = $(`[data-out="${CSS.escape(g)}"]`, el);
    encRollBox(out, encs.filter((e) => encGroupOf(e) === g), chars);
  }));
}

// caixa do sorteio (tela Encontros e bloco do apoio): mostra o dado, o encontro sorteado e o botão de iniciar
function encRollBox(out, list, chars) {
  const r = rollEncGroup(list);
  if (!r) return (out.innerHTML = '<p class="muted small">Grupo vazio.</p>');
  out.innerHTML = `<div class="enc-roll"><span class="enc-die">${icon('dices', 'sm')} d${r.sides} <b>${r.roll}</b></span><span class="enc-roll-name">${esc(r.e.name)}</span><span class="spacer"></span><button type="button" class="btn small primary" data-a="run">${icon('swords', 'sm')} Iniciar</button><button type="button" class="btn small" data-a="again" title="Sortear de novo">${icon('refresh-cw', 'sm')}</button><button type="button" class="btn small ghost" data-a="x" title="Fechar">${icon('x', 'sm')}</button></div>`;
  out.querySelector('[data-a=run]').onclick = () => runEncounter(r.e, chars);
  out.querySelector('[data-a=again]').onclick = () => encRollBox(out, list, chars);
  out.querySelector('[data-a=x]').onclick = () => (out.innerHTML = '');
}

// ---------- Bloco "Encontros" do apoio: começa um combate montado com um clique, ou sorteia um encontro de um grupo ----------
export async function encountersBlock(body, b, update) {
  if (!ctx.campaign) {
    body.innerHTML = '<p class="muted">Abra uma campanha para ver os encontros montados.</p>';
    return;
  }
  body.innerHTML = '<p class="muted">Carregando...</p>';
  const [encs, chars] = await Promise.all([ctx.api.list('encounters', ctx.campaign.id), ctx.api.list('characters', ctx.campaign.id)]);
  const mons = allMonsters();
  const levels = chars.length ? chars.map((c) => Number(c.level) || 1) : Array(4).fill(Number(ctx.campaign.level) || 1);
  const groups = encGroups(encs);
  let g = b.group && groups.includes(b.group) ? b.group : '';
  const draw = () => {
    const list = g ? encs.filter((e) => encGroupOf(e) === g) : encs;
    const rs = g ? encRanges(list) : list.map((e) => ({ e }));
    body.innerHTML = `<div class="rb-enc-top"><select data-g title="Grupo de encontros (pasta)"><option value="">Todos os encontros (${encs.length})</option>${groups.map((x) => `<option value="${esc(x)}" ${x === g ? 'selected' : ''}>${esc(x)} (${encs.filter((e) => encGroupOf(e) === x).length})</option>`).join('')}</select>
        <button type="button" class="btn small" data-a="reload" title="Atualizar a lista">${icon('refresh-cw', 'sm')}</button><button type="button" class="btn small" data-a="open" title="Abrir a tela Encontros">${icon('external-link', 'sm')}</button></div>
      ${g ? `<div class="rb-enc-rand"><button type="button" class="btn primary small" data-a="roll">${icon('dices', 'sm')} Sortear encontro (d${rs.length ? rs[rs.length - 1].to : 0})</button></div><div class="enc-roll-out" data-out></div>` : ''}
      <div class="rb-enc-list">${rs.map((r) => {
        const e = r.e;
        const ml = (e.monsters || []).map((x) => ({ monster: mons.find((m) => m.id === x.monsterId) || { name: 'Criatura não instalada', xp: 0, missing: true }, count: x.count }));
        const d = difficulty(ml, levels);
        return `<div class="rb-enc">${r.from ? `<span class="enc-range">${rangeText(r)}</span>` : ''}<span class="rb-enc-info"><b>${esc(e.name)}</b><small>${ml.map((x) => `${x.count}× ${esc(x.monster.name)}`).join(', ') || 'Sem criaturas'}${!g && encGroupOf(e) ? ` • ${icon('folder', 'sm')} ${esc(encGroupOf(e))}` : ''}</small></span><span class="diff-label diff-${d.cls}">${d.label}</span><button type="button" class="btn small primary" data-run="${esc(e.id)}" title="Iniciar o combate">${icon('swords', 'sm')}</button></div>`;
      }).join('') || '<p class="muted">Nenhum encontro montado ainda. Monte em Encontros.</p>'}</div>`;
    body.querySelector('[data-g]').onchange = (ev) => {
      g = ev.target.value;
      update({ group: g });
      draw();
    };
    body.querySelector('[data-a=reload]').onclick = () => encountersBlock(body, b, update);
    body.querySelector('[data-a=open]').onclick = () => ctx.go('encounters');
    const rb = body.querySelector('[data-a=roll]');
    if (rb) rb.onclick = () => encRollBox(body.querySelector('[data-out]'), list, chars);
    body.querySelectorAll('[data-run]').forEach((x) => (x.onclick = () => runEncounter(encs.find((e) => e.id === x.dataset.run), chars)));
  };
  draw();
}

// Inicia um encontro: cenário e tokens na mesa (se o Mestre quiser) e criaturas no rastreador de combate
export async function runEncounter(e, chars) {
  if (!e) return;
  if (!chars) chars = await ctx.api.list('characters', ctx.campaign.id);
  const mons = allMonsters();
  {
    const hasScene = e.scene && e.scene.url;
    const place = await confirmDialog(hasScene
      ? `Carregar o cenário "${e.scene.name || 'mapa'}" na mesa virtual e posicionar os tokens? Os tokens de criaturas que já estão na mesa saem, e a lista de combate é limpa: ficam só as criaturas da nova cena (e os personagens dos jogadores). (Cancelar = só no rastreador)`
      : 'Colocar os tokens das criaturas na mesa virtual? (Cancelar = só no rastreador)');
    const list = [];
    let pos = {};
    if (place && hasScene) {
      pos = loadScene(e, mons, chars);
      // troca de cena: o combate recomeça só com as criaturas da nova cena (os personagens dos jogadores continuam)
      const c = getCombat();
      c.combatants = c.combatants.filter((x) => x.isPlayer || x.characterId);
      Object.assign(c, { active: false, round: 1, turn: 0 });
      push(c);
    } else {
      // combate parado com criaturas de um encontro anterior: um encontro novo começa sem elas (se o Mestre quiser)
      const c = getCombat();
      const old = c.combatants.filter((x) => !x.isPlayer && !x.characterId);
      if (!c.active && old.length && (await confirmDialog(`A lista de combate ainda tem ${old.length} criatura(s) de antes (${old.slice(0, 4).map((x) => x.name).join(', ')}${old.length > 4 ? '...' : ''}). Tirar da lista antes de começar este encontro?`))) {
        c.combatants = c.combatants.filter((x) => x.isPlayer || x.characterId);
        Object.assign(c, { round: 1, turn: 0 });
        push(c);
      }
    }
    (e.monsters || []).forEach((x, ei) => {
      const m = mons.find((mm) => mm.id === x.monsterId);
      if (!m) return;
      monsterCombatants(m, x.count, { hpMode: hpMode(), hidden: !!x.hidden }).forEach((cb, k) => {
        const p = pos[`m:${ei}:${k + 1}`];
        if (p) cb.pos = p;
        list.push(cb);
      });
    });
    const lost = (e.monsters || []).filter((x) => !mons.some((m) => m.id === x.monsterId)).reduce((n, x) => n + (x.count || 1), 0);
    if (lost) toast(`${lost} criatura${lost === 1 ? ' ficou' : 's ficaram'} de fora: o conteúdo não está instalado (Configurações › Conteúdo)`, 'error');
    addToCombat(list, { placeTokens: place });
    ctx.go('combat');
  }
}

// Coloca o mapa do encontro na mesa, limpa tokens de criaturas e posiciona os personagens. Devolve as posições.
function loadScene(e, mons, chars) {
  const sock = ctx.session.socket;
  const sc = e.scene;
  sock.emit('table:set', { mapUrl: sc.url, mapName: sc.name || e.name || 'Mapa', gridSize: sc.gridSize || 70, mapScale: sc.mapScale || 1, showGrid: false, gridOff: sc.gridOff || null, mapAspect: sc.mapAspect || 1, snap: !!sc.snap,
    source: e.id ? { kind: 'encounter', id: e.id, gridSize: sc.gridSize || 70, mapScale: sc.mapScale || 1, mapAspect: sc.mapAspect || 1 } : null });
  // névoa de guerra pintada no cenário (ou nenhuma)
  sock.emit('fog:set', null); // pincel de névoa removido: só limpa uma máscara antiga
  // paredes do cenário: com paredes, a névoa dinâmica liga (escuro conforme o cenário)
  sock.emit('walls:set', closeGaps(simplifyWalls(sc.walls || [], 0.06), 0.2));
  const dyn0 = ctx.session.state.table.dyn || {};
  sock.emit('table:set', { dyn: Object.assign({}, dyn0, { on: (sc.walls || []).length ? true : !!dyn0.on, dark: !!sc.dark }) });
  // luzes do cenário (os tokens de luz antigos saem junto com as criaturas, logo abaixo)
  for (const l of sc.lights || []) sock.emit('token:upsert', { id: 'tk' + uid(), name: 'Luz', x: l.x - 0.25, y: l.y - 0.25, size: 0.5, color: '#ffb74d', showName: false, locked: true, isLight: true, light: { bright: l.bright, dim: l.dim } });
  const table = ctx.session.state.table;
  for (const t of table.tokens.filter((t) => !t.characterId && !t.owner)) sock.emit('token:delete', t.id);
  const toks = encounterTokens(e, mons, chars);
  const pos = defaultPositions(toks, e.positions);
  for (const t of toks.filter((x) => x.kind === 'pc')) {
    const p = pos[t.key];
    const ex = table.tokens.find((x) => x.characterId === t.characterId);
    if (ex) sock.emit('token:upsert', { id: ex.id, x: p.x, y: p.y });
    else sock.emit('token:upsert', { id: 'tk' + uid(), name: t.name, color: t.color, size: 1, x: p.x, y: p.y, characterId: t.characterId, ...(t.img ? { img: t.img, portraitOf: t.img } : {}) });
  }
  return pos;
}

async function editEncounter(enc, levels, chars = []) {
  enc = clone(enc);
  const mons = allMonsters();
  const dlg = document.createElement('dialog');
  dlg.className = 'modal';
  document.body.appendChild(dlg);
  const draw = () => {
    const list = enc.monsters.map((x) => ({ monster: mons.find((m) => m.id === x.monsterId) || { name: 'Criatura não instalada', xp: 0, missing: true }, count: x.count }));
    const d = difficulty(list, levels);
    const placed = Object.keys(enc.positions || {}).length;
    const maxTh = d.th[d.th.length - 1] * 1.3 || 1;
    const pct = (v) => Math.min(100, (v / maxTh) * 100);
    const avatar = (m) => {
      const a = m.id ? monsterArt(m) : { url: null };
      return `<span class="enc-av ${a.kind === 'icon' ? 'is-icon' : ''}" style="${a.url ? `background-image:url('${esc(a.url)}')` : ''}">${a.url ? '' : esc((m.name || '?').slice(0, 2))}</span>`;
    };
    dlg.className = 'modal enc-modal';
    dlg.innerHTML = `<form method="dialog">
      <div class="enc-top"><span class="enc-kicker">${icon('swords', 'sm')} ${enc.id ? 'Editar' : 'Novo'} encontro<button type="button" class="help-btn" data-help title="Tutorial: o que dá para fazer aqui e como usar">${icon('info', 'sm')} Como usar</button></span>
        <input id="eName" class="enc-name" value="${esc(enc.name)}" placeholder="Nome do encontro (ex.: Emboscada na estrada)">
        <div class="enc-grp-row"><label title="Pasta de encontros aleatórios: no apoio, o grupo pode ser sorteado como uma tabela">${icon('folder', 'sm')} Grupo <input id="eGroup" list="encGroupList" value="${esc(enc.group || '')}" placeholder="Sem grupo" maxlength="40"></label><datalist id="encGroupList">${knownGroups.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
        <label title="Chance no sorteio do grupo: 2 = o dobro de chance (ocupa 2 faces do dado)">${icon('dices', 'sm')} Chance <input id="eWeight" type="number" min="1" max="20" value="${encWeight(enc)}"></label></div></div>
      <div class="enc-cols">
        <section class="enc-card"><h4>${icon('skull', 'sm')} Criaturas <small>${list.reduce((n, x) => n + x.count, 0)} no total</small></h4>
          <div class="enc-mons">${list.map((x, i) => `<div class="enc-mon">${avatar(x.monster)}
              <span class="enc-mon-info"><b>${esc(x.monster.name)}</b><small>ND ${esc(x.monster.cr || '?')} • ${x.monster.xp || 0} XP cada</small></span>
              <span class="enc-step"><button type="button" data-step="${i}" data-d="-1" title="Menos uma">${icon('minus', 'sm')}</button><input type="number" min="1" value="${x.count}" data-cnt="${i}"><button type="button" data-step="${i}" data-d="1" title="Mais uma">${icon('plus', 'sm')}</button></span>
              <button type="button" class="enc-eye ${enc.monsters[i].hidden ? 'off' : ''}" data-vis="${i}" title="${enc.monsters[i].hidden ? 'Oculta dos jogadores (clique para deixar visível)' : 'Visível para os jogadores (clique para ocultar)'}">${icon(enc.monsters[i].hidden ? 'eye-off' : 'eye', 'sm')}</button>
              <button type="button" class="enc-x" data-rm="${i}" title="Remover">${icon('trash-2', 'sm')}</button></div>`).join('') || '<p class="muted enc-empty">Nenhuma criatura ainda. Adicione do bestiário.</p>'}</div>
          <button type="button" class="btn small primary" id="addMon">${icon('plus', 'sm')} Adicionar criatura</button>
          <div class="enc-diff">
            <div class="enc-diff-head"><span>Dificuldade</span><span class="diff-label diff-${d.cls}">${d.label}</span><small>XP ${d.base}${d.adj !== d.base ? ` • ajustado ${d.adj}` : ''}</small></div>
            <div class="enc-bar"><i class="diff-${d.cls}" style="width:${pct(d.adj)}%"></i>${d.names.map((l, k) => `<span style="left:${pct(d.th[k])}%" title="${l}: ${d.th[k]} XP"><em>${l}</em></span>`).join('')}</div>
          </div>
        </section>
        <section class="enc-card"><h4>${icon('map', 'sm')} Cenário e posições</h4>
          ${enc.scene && enc.scene.url ? `<div class="enc-scene-big" style="background-image:url('${esc(enc.scene.url)}')"><span class="tag">${esc(enc.scene.name || 'mapa')}</span></div>` : `<div class="enc-scene-big empty-thumb">${icon('map', 'lg')}<small>Sem mapa</small></div>`}
          <p class="small muted">${enc.scene && enc.scene.url ? (placed ? `${placed} token(s) posicionados. Ao iniciar, o mapa vai para a mesa com todos no lugar.` : 'Posicione as criaturas e o grupo no mapa antes de iniciar.') : 'Escolha um mapa dos Locais para montar a cena: posições iniciais e névoa de guerra.'}</p>
          <div class="row">${enc.scene && enc.scene.url ? `<button type="button" class="btn primary" id="placeToks">${icon('map-pin', 'sm')} Posicionar tokens</button>` : ''}
            <button type="button" class="btn small" id="pickScene">${icon('image-up', 'sm')} ${enc.scene && enc.scene.url ? 'Trocar mapa' : 'Escolher mapa'}</button></div>
        </section>
      </div>
      <label class="field wide"><span>Notas (tática, terreno, tesouro)</span><textarea id="eNotes" rows="3">${esc(enc.notes || '')}</textarea></label>
      <div class="modal-actions">${enc.id ? '<button type="button" class="btn danger" id="eDel">Excluir</button>' : ''}<span class="spacer"></span><button type="button" class="btn ghost" id="eCancel">Cancelar</button><button type="button" class="btn primary" id="eSave">${icon('save', 'sm')} Salvar</button></div></form>`;
    dlg.querySelector('[data-help]').onclick = () => startTour('enc-editor', ENC_EDITOR_TOUR, { host: dlg });
    dlg.querySelectorAll('[data-vis]').forEach((b) => (b.onclick = () => {
      keep();
      const x = enc.monsters[b.dataset.vis];
      x.hidden = !x.hidden;
      draw();
    }));
    dlg.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => {
      keep();
      const x = enc.monsters[b.dataset.step];
      x.count = Math.max(1, (Number(x.count) || 1) + Number(b.dataset.d));
      draw();
    }));
    const keep = () => {
      enc.name = dlg.querySelector('#eName').value;
      enc.notes = dlg.querySelector('#eNotes').value;
      enc.group = dlg.querySelector('#eGroup').value.trim().slice(0, 40);
      enc.weight = encWeight({ weight: dlg.querySelector('#eWeight').value });
      if (!enc.group) delete enc.group;
      if (enc.weight === 1) delete enc.weight;
    };
    dlg.querySelectorAll('[data-cnt]').forEach((i) => (i.onchange = () => {
      keep();
      enc.monsters[i.dataset.cnt].count = Math.max(1, Number(i.value) || 1);
      draw();
    }));
    dlg.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => {
      keep();
      enc.monsters.splice(b.dataset.rm, 1);
      draw();
    }));
    dlg.querySelector('#addMon').onclick = async () => {
      keep();
      dlg.close();
      const r = await pickMonster({ simple: true });
      if (r) enc.monsters.push({ monsterId: r.monster.id, count: r.count });
      draw();
      dlg.showModal();
    };
    dlg.querySelector('#pickScene').onclick = async () => {
      keep();
      dlg.close();
      const im = await pickLocationImage(enc.scene && enc.scene.url);
      if (im === null) {
        delete enc.scene;
        delete enc.positions;
      } else if (im) {
        const changed = !enc.scene || enc.scene.url !== im.url;
        enc.scene = Object.assign({ gridSize: 70, mapScale: 1 }, changed ? {} : enc.scene, { url: im.url, name: `${im.name || 'Mapa'} (${im.locationName})` });
        if (changed && ((im.walls || []).length || im.ppg)) {
          // mapa de combate com paredes prontas: o cenário já nasce com elas (e com a escala da grade do mapa)
          const sc = enc.scene;
          if (im.ppg) sc.mapScale = Math.round(((sc.gridSize || 70) / im.ppg) * 1000) / 1000;
          sc.walls = JSON.parse(JSON.stringify(im.walls || []));
          sc.lights = JSON.parse(JSON.stringify(im.lights || []));
          sc.dark = !!im.dark;
          const py = Number(im.ppgY) || im.ppg;
          sc.mapAspect = im.ppg ? im.ppg / py : 1;
          sc.snap = !!im.snap;
          sc.gridOff = im.ppg ? { x: ((((Number(im.gox) || 0) % im.ppg) + im.ppg) % im.ppg) / im.ppg, y: ((((Number(im.goy) || 0) % py) + py) % py) / py } : null;
        }
        if (changed) {
          enc.positions = {};
          await editEncounterScene(enc, mons, chars);
        }
      }
      draw();
      dlg.showModal();
    };
    const pt = dlg.querySelector('#placeToks');
    if (pt) pt.onclick = async () => {
      keep();
      dlg.close();
      await editEncounterScene(enc, mons, chars);
      draw();
      dlg.showModal();
    };
    dlg.querySelector('#eCancel').onclick = () => {
      dlg.close();
      dlg.remove();
    };
    dlg.querySelector('#eSave').onclick = async () => {
      keep();
      if (!enc.name) enc.name = 'Encontro';
      await ctx.api.save('encounters', enc);
      dlg.close();
      dlg.remove();
      ctx.rerender();
    };
    const del = dlg.querySelector('#eDel');
    if (del) del.onclick = async () => {
      await ctx.api.del('encounters', enc.id);
      dlg.close();
      dlg.remove();
      ctx.rerender();
    };
  };
  draw();
  dlg.showModal();
}


// ---------- Bloco "Iniciativa" do painel de apoio: ordem, turno, rodada, PV e condições ----------
const combatBlocks = new Set();
export function refreshCombatBlocks() {
  combatBlocks.forEach((fn) => fn());
}
export function initiativeBlock(body) {
  body.classList.add('rb-init');
  const draw = () => {
    if (!body.isConnected) return combatBlocks.delete(draw);
    const c = getCombat();
    const list = c.combatants || [];
    if (!list.length) {
      body.innerHTML = `<div class="ini-empty"><p class="muted">Nenhum combatente.</p><button class="btn small" data-a="open">${icon('swords', 'sm')} Abrir o combate</button></div>`;
      body.querySelector('[data-a=open]').onclick = () => ctx.go('combat');
      return;
    }
    body.innerHTML = `<div class="ini-head">${c.active ? `<span class="ini-round">Rodada ${c.round}</span>` : '<span class="ini-round off">Fora de combate</span>'}<span class="spacer"></span>
        ${c.active ? `<button class="ini-b" data-a="prev" title="Turno anterior">${icon('chevron-left', 'sm')}</button><button class="ini-b primary" data-a="next" title="Próximo turno">${icon('chevron-right', 'sm')} Próximo</button><button class="ini-b" data-a="end" title="Encerrar o combate">${icon('square', 'sm')}</button>`
          : `<button class="ini-b primary" data-a="start" title="Ordena pela iniciativa e começa na rodada 1">${icon('play', 'sm')} Iniciar</button>`}
        <button class="ini-b" data-a="open" title="Abrir o rastreador completo">${icon('maximize', 'sm')}</button></div>
      <ol class="ini-list">${list.map((x, i) => {
        const cur = c.active && i === c.turn;
        const pct = x.maxHp ? Math.max(0, Math.min(100, (x.hp / x.maxHp) * 100)) : null;
        const col = pct == null ? '' : pct > 50 ? 'var(--green)' : pct > 25 ? 'var(--amber)' : 'var(--accent)';
        return `<li class="${cur ? 'current' : ''} ${x.hidden || x.listHidden ? 'off' : ''} ${x.maxHp && x.hp <= 0 ? 'dead' : ''}" data-id="${esc(x.id)}" title="Clique para definir como turno atual">
          <span class="n">${x.init ?? '–'}</span><span class="dot" style="background:${esc(x.color || '#888')}"></span>
          <span class="nm"><b>${esc(x.name)}</b>${(x.conditions || []).length ? `<small>${x.conditions.map(esc).join(', ')}</small>` : ''}</span>
          ${pct != null ? `<button type="button" class="hp" data-hpx="${esc(x.id)}" title="${x.hp}/${x.maxHp} PV • clique para dar dano, curar ou mudar a vida"><i style="width:${pct}%;background:${col}"></i><em>${x.hp}/${x.maxHp}</em></button>` : `<button type="button" class="hp none" data-hpx="${esc(x.id)}" title="Definir a vida">${icon('heart', 'sm')} PV</button>`}
          ${x.ac != null ? `<span class="ac" title="CA">${icon('shield', 'sm')}${x.ac}</span>` : ''}
          <button class="ini-eye" data-hide="${esc(x.id)}" title="${x.listHidden ? 'Mostrar na lista dos jogadores' : 'Ocultar da lista dos jogadores'}">${icon(x.listHidden ? 'eye-off' : 'eye', 'sm')}</button>
        </li>`;
      }).join('')}</ol>`;
    const act = { next: () => combatActions.next(), prev: () => combatActions.prev(), open: () => ctx.go('combat'),
      start: () => {
        const c2 = getCombat();
        sortCombat(c2);
        Object.assign(c2, { active: true, round: 1, turn: 0 });
        push(c2);
        refreshCombatBlocks();
      },
      end: () => {
        const c2 = getCombat();
        c2.active = false;
        push(c2);
        refreshCombatBlocks();
      } };
    body.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => act[b.dataset.a]()));
    body.querySelectorAll('[data-hide]').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      combatActions.toggleListHidden(b.dataset.hide);
    }));
    body.querySelectorAll('[data-hpx]').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const x = getCombat().combatants.find((y) => y.id === b.dataset.hpx);
      if (x) openHpPop(b, x, (p) => combatActions.setHp(x.id, p));
    }));
    body.querySelectorAll('.ini-list li').forEach((li) => (li.onclick = () => {
      const c2 = getCombat();
      const i = c2.combatants.findIndex((y) => y.id === li.dataset.id);
      if (i < 0 || !c2.active) return;
      c2.turn = i;
      push(c2);
      refreshCombatBlocks();
    }));
    body.querySelector('.ini-list .current')?.scrollIntoView({ block: 'nearest' });
  };
  combatBlocks.add(draw);
  draw();
}
