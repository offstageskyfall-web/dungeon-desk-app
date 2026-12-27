// Armadilhas do Mestre: modelos prontos, editor, menu e o resultado secreto de cada disparo.
// O servidor confere o caminho do token, rola e avisa (server/traps.js); a animação fica em shared/traps.js.
import { esc, toast, icon } from '/shared/util.js';
import { TRAP_FX, trapInfo, hasGlyph, canGlyph } from '/shared/traps.js';
import { CONDITION_NAMES } from '/shared/conditions.js';
import { ctx } from './gm.js';
import { floatBox, dragBy } from './map-pins.js';
import { tokenHpChange } from './gm-table.js';

const emit = (ev, d) => ctx.session && ctx.session.socket.emit(ev, d);
const map = () => ctx.session && ctx.session.map;
const traps = () => (ctx.session && ctx.session.state.table && ctx.session.state.table.traps) || [];
const tid = () => 'tr' + Math.random().toString(36).slice(2, 10);

const DMG = ['ácido', 'concussão', 'cortante', 'elétrico', 'fogo', 'força', 'frio', 'necrótico', 'perfurante', 'psíquico', 'radiante', 'trovejante', 'veneno'];
const SAVES = [['for', 'Força'], ['des', 'Destreza'], ['con', 'Constituição'], ['int', 'Inteligência'], ['sab', 'Sabedoria'], ['car', 'Carisma']];
const SAVE_NAME = Object.fromEntries(SAVES);

// gravidade das armadilhas (SRD): CD, bônus de ataque e dano pelo nível do grupo
const LEVELS = [
  ['leve', 'Leve', 10, 4, [1, 2, 4, 10]],
  ['perigosa', 'Perigosa', 13, 7, [2, 4, 10, 18]],
  ['mortal', 'Mortal', 17, 10, [4, 10, 18, 24]]
];
const tier = (lv) => (lv >= 17 ? 3 : lv >= 11 ? 2 : lv >= 5 ? 1 : 0);

// ---------- modelos ----------
const glyph = (k, name, fx, type) => ({ k, name, fx, glyph: true, mode: 'save', save: fx === 'thunder' ? 'con' : 'des', dc: 15, half: true, area: 'radius', radius: 6, dmg: [{ expr: '5d8', type }], once: true });
const PRESETS = [
  ['Glifos de vigilância', [
    glyph('gf', 'Fogo', 'fire', 'fogo'),
    glyph('gc', 'Frio', 'cold', 'frio'),
    glyph('gl', 'Elétrico', 'lightning', 'elétrico'),
    glyph('ga', 'Ácido', 'acid', 'ácido'),
    glyph('gt', 'Trovejante', 'thunder', 'trovejante'),
    glyph('gn', 'Necrótico', 'necrotic', 'necrótico'),
    glyph('gr', 'Radiante', 'radiant', 'radiante'),
    glyph('ge', 'Força', 'force', 'força'),
    Object.assign(glyph('gp', 'Psíquico', 'psychic', 'psíquico'), { save: 'sab' })
  ]],
  ['Armadilhas mecânicas', [
    { k: 'bolts', name: 'Virotes', fx: 'bolts', mode: 'attack', atk: 7, dmg: [{ expr: '2d10', type: 'perfurante' }], area: 'token', once: false },
    { k: 'arrows', name: 'Flechas', fx: 'arrows', mode: 'attack', atk: 6, dmg: [{ expr: '2d6', type: 'perfurante' }], area: 'zone', once: false },
    { k: 'darts', name: 'Dardos', fx: 'darts', mode: 'save', save: 'con', dc: 13, half: true, dmg: [{ expr: '1d4', type: 'perfurante' }, { expr: '2d10', type: 'veneno' }], cond: 'Envenenado', area: 'token', once: false },
    { k: 'flames', name: 'Chamas', fx: 'fire', mode: 'save', save: 'des', dc: 13, half: true, dmg: [{ expr: '4d10', type: 'fogo' }], area: 'zone', once: false },
    { k: 'spikes', name: 'Espinhos', fx: 'spikes', mode: 'save', save: 'des', dc: 13, half: true, dmg: [{ expr: '2d10', type: 'perfurante' }], area: 'zone', once: false },
    { k: 'blade', name: 'Lâmina', fx: 'blade', mode: 'attack', atk: 8, dmg: [{ expr: '3d10', type: 'cortante' }], area: 'zone', once: false },
    { k: 'rocks', name: 'Pedras', fx: 'rocks', mode: 'save', save: 'des', dc: 15, half: true, dmg: [{ expr: '4d10', type: 'concussão' }], cond: 'Caído', area: 'zone', once: true },
    { k: 'pit', name: 'Fosso', fx: 'pit', mode: 'save', save: 'des', dc: 12, half: false, dmg: [{ expr: '2d6', type: 'concussão' }], cond: 'Caído', area: 'zone', once: true },
    { k: 'gas', name: 'Veneno', fx: 'poison', mode: 'save', save: 'con', dc: 13, half: true, dmg: [{ expr: '3d6', type: 'veneno' }], cond: 'Envenenado', area: 'radius', radius: 4.5, once: true }
  ]]
];

const ruleText = (t) => {
  const how = t.mode === 'save' ? `${SAVE_NAME[t.save]} CD ${t.dc}` : t.mode === 'attack' ? `ataque ${t.atk >= 0 ? '+' : ''}${t.atk}` : 'sem teste';
  return [how, (t.dmg || []).map((d) => `${d.expr} ${d.type}`).join(' + ')].filter(Boolean).join(' • ');
};

// no botão cabe só o dano principal (o último da lista); a dica do mouse mostra tudo
const dmgShort = (l) => `${l[l.length - 1].type} ${l[l.length - 1].expr}`;

// ---------- menu do botão Armadilhas: modelos e as que já estão no mapa ----------
let menuAt = null; // onde o Mestre deixou o menu (vale até recarregar)
export function trapMenu(anchor, popover) {
  const list = traps();
  const pop = popover(anchor, `<div class="tt-pop-head">${icon('grip-vertical', 'sm')}<b>Nova armadilha</b><button type="button" class="trap-x" data-x title="Fechar">${icon('x', 'sm')}</button></div>
    ${PRESETS.map(([title, items]) => `<div class="trap-t">${title}</div><div class="trap-grid">${items.map((p) => `<button type="button" data-p="${p.k}" title="${esc(`${p.name}: ${ruleText(p)}`)}" style="--c:${trapInfo(p.fx).color}">${icon(trapInfo(p.fx).icon, 'sm')}<span><b>${esc(p.name)}</b><small>${esc(p.glyph ? p.dmg[0].expr : dmgShort(p.dmg))}</small></span></button>`).join('')}</div>`).join('')}
    <div class="trap-t">Neste mapa (${list.length})</div>
    ${list.length ? `<div class="tt-list trap-list">${list.map((t) => `<div class="trap-row" style="--c:${t.armed ? trapInfo(t.fx).color : '#8b949b'}"><button type="button" class="trap-go" data-go="${esc(t.id)}" title="Ver no mapa e editar">${icon(trapInfo(t.fx).icon, 'sm')}<span><b>${esc(t.name)}</b><small>${esc(ruleText(t))}</small></span></button><button type="button" class="trap-arm ${t.armed ? 'on' : ''}" data-arm="${esc(t.id)}" title="${t.armed ? 'Armada: clique para desarmar' : 'Desarmada: clique para armar'}">${icon(t.armed ? 'lock' : 'lock-open', 'sm')}${t.armed ? 'armada' : 'armar'}</button></div>`).join('')}</div>` : '<p class="trap-none">Nenhuma. Escolha um modelo e marque no mapa o quadrado que dispara a armadilha.</p>'}`, 'tt-menu-wide trap-pop');
  if (menuAt) {
    pop.style.left = Math.max(6, Math.min(menuAt[0], window.innerWidth - pop.offsetWidth - 6)) + 'px';
    pop.style.top = Math.max(6, Math.min(menuAt[1], window.innerHeight - pop.offsetHeight - 6)) + 'px';
  }
  dragBy(pop, pop.querySelector('.tt-pop-head'), (x, y) => (menuAt = [x, y]));
  pop.querySelector('[data-x]').onclick = () => pop.close();
  pop.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => {
    pop.close();
    const p = PRESETS.flatMap((x) => x[1]).find((x) => x.k === b.dataset.p);
    placeTrap(p);
  }));
  pop.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => {
    const t = traps().find((x) => x.id === b.dataset.go);
    pop.close();
    if (t) focusTrap(t);
  }));
  pop.querySelectorAll('[data-arm]').forEach((b) => (b.onclick = () => {
    const t = traps().find((x) => x.id === b.dataset.arm);
    if (t) emit('trap:upsert', { id: t.id, armed: !t.armed });
    pop.close();
  }));
}
// põe a armadilha no centro da tela e abre o editor ao lado
function focusTrap(t) {
  const m = map();
  const r = m.canvas.getBoundingClientRect();
  const gs = m.table.gridSize || 70;
  m.view.x = r.width / 2 - (t.x + t.w / 2) * gs * m.view.zoom;
  m.view.y = r.height / 2 - (t.y + t.h / 2) * gs * m.view.zoom;
  m.dirty = true;
  editTrap(t, { clientX: r.left + r.width / 2 + ((t.w * gs) / 2) * m.view.zoom, clientY: r.top + r.height * 0.25 });
}
const fromPreset = ({ k, ...p }) => JSON.parse(JSON.stringify(p));
function placeTrap(p) {
  const m = map();
  if (!m) return;
  m.startTrapArea(p.name, (area, e) => addTrap(p, area, e));
}
function addTrap(p, area, e) {
  const t = Object.assign({ id: tid(), atk: 7, dc: 13, save: 'des', half: true, dir: 0, radius: 6, who: 'all', stop: true, armed: true, revealed: false, cond: '' }, fromPreset(p), area);
  emit('trap:upsert', t);
  editTrap(t, e, true);
}

// ---------- editor ----------
export function editTrap(t0, e, isNew = false) {
  const t = JSON.parse(JSON.stringify(t0));
  while ((t.dmg = t.dmg || []).length < 2) t.dmg.push({ expr: '', type: '' });
  const sel = (k, opts, cur) => `<select data-k="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const box = floatBox(e.clientX, e.clientY, `<div class="pin-head"><b>${icon(trapInfo(t.fx).icon, 'sm')} ${isNew ? 'Nova armadilha' : 'Armadilha'}</b><label class="pin-chk" title="Desarmada, ela fica no mapa mas não dispara"><input type="checkbox" data-k="armed" ${t.armed ? 'checked' : ''}> Armada</label></div>
    <label class="pin-f">Nome (só você vê)<input data-k="name" value="${esc(t.name)}" maxlength="60"></label>
    <div class="trap-2">
      <label class="pin-f">Animação${sel('fx', Object.entries(TRAP_FX).map(([k, v]) => [k, v.name]), t.fx)}</label>
      <label class="pin-f" data-shot>Vem de${sel('dir', [[0, 'direita →'], [45, 'baixo, direita ↘'], [90, 'baixo ↓'], [135, 'baixo, esquerda ↙'], [180, 'esquerda ←'], [225, 'cima, esquerda ↖'], [270, 'cima ↑'], [315, 'cima, direita ↗']], t.dir)}</label>
      <label class="pin-chk" data-glyph title="Desenha um círculo de runas que carrega antes de disparar"><input type="checkbox" data-k="glyph" ${t.glyph ? 'checked' : ''}> Com glifo mágico</label>
    </div>
    <div class="trap-sev"><span>Gravidade</span>${LEVELS.map(([k, l]) => `<button type="button" data-sev="${k}">${l}</button>`).join('')}</div>
    <div class="trap-2">
      <label class="pin-f">Teste${sel('mode', [['save', 'Resistência do alvo'], ['attack', 'Ataque contra a CA'], ['none', 'Sem teste']], t.mode)}</label>
      <label class="pin-f" data-m="attack">Bônus de ataque<input type="number" data-k="atk" value="${t.atk}" min="-5" max="30"></label>
      <label class="pin-f" data-m="save">Atributo e CD<span class="trap-in">${sel('save', SAVES, t.save)}<input type="number" data-k="dc" value="${t.dc}" min="1" max="40"></span></label>
    </div>
    <label class="pin-chk" data-m="save"><input type="checkbox" data-k="half" ${t.half ? 'checked' : ''}> Quem passa leva metade do dano</label>
    <div class="pin-f">Dano${[0, 1].map((i) => `<span class="trap-in"><input data-dx="${i}" value="${esc(t.dmg[i].expr)}" placeholder="${i ? 'mais (opcional)' : '2d10'}" maxlength="40"><select data-dt="${i}"><option value="">tipo</option>${DMG.map((d) => `<option ${d === t.dmg[i].type ? 'selected' : ''}>${d}</option>`).join('')}</select></span>`).join('')}</div>
    <div class="trap-2">
      <label class="pin-f">Condição se falhar${sel('cond', [['', 'nenhuma'], ...CONDITION_NAMES.map((c) => [c, c])], t.cond)}</label>
      <label class="pin-f">Atinge${sel('area', [['token', 'Só quem pisou'], ['zone', 'Todos na área marcada'], ['radius', 'Todos num raio']], t.area)}</label>
      <label class="pin-f" data-r>Raio (m)<input type="number" data-k="radius" value="${t.radius}" min="1.5" max="60" step="1.5"></label>
      <label class="pin-f">Quem dispara${sel('who', [['all', 'Qualquer token visível'], ['players', 'Só personagens e aliados']], t.who)}</label>
    </div>
    <label class="pin-chk"><input type="checkbox" data-k="once" ${t.once ? 'checked' : ''}> Dispara uma vez só (depois desarma)</label>
    <label class="pin-chk"><input type="checkbox" data-k="stop" ${t.stop ? 'checked' : ''}> O token para na armadilha</label>
    <label class="pin-chk"><input type="checkbox" data-k="revealed" ${t.revealed ? 'checked' : ''}> Os jogadores já veem a marca no chão</label>
    <div class="pin-actions"><button class="btn small primary" data-a="ok">${icon('check', 'sm')} Pronto</button><button class="btn small" data-a="see" title="Mostra a animação só para você">${icon('play', 'sm')} Ver</button><button class="btn small" data-a="area" title="Marcar a área de novo">${icon('square-dashed-bottom', 'sm')} Área</button><button class="btn small danger" data-a="del" title="Remover armadilha">${icon('trash-2', 'sm')}</button></div>`, 'trap-edit');
  const q = (s) => box.querySelector(s);
  dragBy(box, q('.pin-head'));
  const shotOf = () => !!trapInfo(t.fx).shot;
  const show = () => {
    box.querySelectorAll('[data-m]').forEach((x) => (x.hidden = x.dataset.m !== t.mode));
    q('[data-r]').hidden = t.area !== 'radius';
    q('[data-shot]').hidden = !shotOf();
    q('[data-glyph]').hidden = !canGlyph(t.fx); // espinhos, lâminas, pedras, fosso e projéteis nunca têm carga
  };
  let tm = null;
  const flush = () => {
    if (!tm) return;
    clearTimeout(tm);
    tm = null;
    // a posição pode ter mudado no mapa enquanto o editor estava aberto: só vai o que é do editor
    const { x, y, w, h, layer, ...rest } = t;
    emit('trap:upsert', rest); // glyph continua valendo aqui: trocar para espinhos e voltar para fogo não perde o glifo
  };
  const send = () => {
    clearTimeout(tm);
    tm = setTimeout(flush, 350);
  };
  // fechar clicando fora ou com Esc também salva o que estava sendo digitado
  const watch = new MutationObserver(() => {
    if (box.isConnected) return;
    watch.disconnect();
    flush();
  });
  watch.observe(box.parentElement, { childList: true });
  box.querySelectorAll('[data-k]').forEach((el) => {
    const k = el.dataset.k;
    el.oninput = () => {
      if (el.type === 'number' && el.value === '') return;
      t[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' || k === 'dir' ? Number(el.value) : el.value;
      show();
      send();
    };
  });
  const checkDmg = (el) => {
    let ok = true;
    try {
      if (el.value.trim()) window.Dice.roll(el.value);
    } catch {
      ok = false;
    }
    el.classList.toggle('bad', !ok);
    el.title = ok ? '' : 'Use dados como 2d10 ou 5d8+3';
  };
  box.querySelectorAll('[data-dx]').forEach((el) => (el.oninput = () => {
    t.dmg[el.dataset.dx].expr = el.value;
    checkDmg(el);
    send();
  }));
  box.querySelectorAll('[data-dt]').forEach((el) => (el.oninput = () => {
    t.dmg[el.dataset.dt].type = el.value;
    send();
  }));
  box.querySelectorAll('[data-sev]').forEach((b) => (b.onclick = async () => {
    const [, label, dc, atk, dice] = LEVELS.find((x) => x[0] === b.dataset.sev);
    const chars = ctx.campaign ? await ctx.api.list('characters', ctx.campaign.id).catch(() => []) : [];
    const lvs = chars.map((c) => Number(c.level) || 0).filter(Boolean);
    const lv = lvs.length ? Math.round(lvs.reduce((a, c) => a + c, 0) / lvs.length) : 1;
    Object.assign(t, { dc, atk });
    t.dmg[0].expr = `${dice[tier(lv)]}d10`;
    q('[data-k=dc]').value = dc;
    q('[data-k=atk]').value = atk;
    q('[data-dx="0"]').value = t.dmg[0].expr;
    checkDmg(q('[data-dx="0"]'));
    box.querySelectorAll('[data-sev]').forEach((x) => x.classList.toggle('on', x === b));
    toast(`${label} para um grupo de nível ${lv}: CD ${dc}, ataque +${atk}, dano ${t.dmg[0].expr}`);
    send();
  }));
  q('[data-a=ok]').onclick = () => box.close();
  q('[data-a=see]').onclick = () => {
    const cur = traps().find((x) => x.id === t.id) || t;
    map().playTrap({ fx: t.fx, glyph: hasGlyph(t), dir: t.dir, x: cur.x, y: cur.y, w: cur.w, h: cur.h, r: t.area === 'radius' ? t.radius : 0, hits: [] });
  };
  q('[data-a=area]').onclick = () => {
    box.close();
    map().startTrapArea(t.name, (area) => emit('trap:upsert', Object.assign({ id: t.id }, area)));
  };
  q('[data-a=del]').onclick = () => {
    clearTimeout(tm);
    tm = null;
    emit('trap:delete', t.id);
    box.close();
  };
  show();
}

// ---------- botão direito ----------
const trapItems = (t, e) => [
  ['pencil', 'Editar a armadilha', () => editTrap(t, e)],
  ['zap', 'Disparar agora', () => emit('trap:fire', { id: t.id })],
  [t.armed ? 'lock-open' : 'lock', t.armed ? 'Desarmar' : 'Armar de novo', () => emit('trap:upsert', { id: t.id, armed: !t.armed })],
  [t.revealed ? 'eye-off' : 'eye', t.revealed ? 'Esconder dos jogadores' : 'Revelar aos jogadores', () => emit('trap:upsert', { id: t.id, revealed: !t.revealed })],
  ['copy', 'Duplicar ao lado', () => emit('trap:upsert', Object.assign(JSON.parse(JSON.stringify(t)), { id: tid(), x: t.x + t.w, armed: true, revealed: false }))],
  '-',
  ['trash-2', 'Remover armadilha', () => emit('trap:delete', t.id)]
];
export const trapContext = (t, e, contextMenu) => contextMenu(e.clientX, e.clientY, trapItems(t, e));
// itens do menu do mapa: a armadilha que cobre aquele quadrado, ou pôr uma nova ali
export function trapMapItems(cx, cy, e) {
  const m = map();
  const hit = traps().filter((t) => !m.layerHidden(t.layer) && cx + 0.5 > t.x && cx + 0.5 < t.x + t.w && cy + 0.5 > t.y && cy + 0.5 < t.y + t.h).pop();
  if (hit) return [[trapInfo(hit.fx).icon, `Armadilha: ${hit.name}`, trapItems(hit, e)]];
  const c = m.cellAt(m.toWorld(e));
  return PRESETS.length ? [['octagon-alert', 'Armadilha aqui', PRESETS.flatMap(([, items], i) => [...(i ? ['-'] : []), ...items.map((p) => [trapInfo(p.fx).icon, p.name, () => addTrap(p, { x: c.x, y: c.y, w: 1, h: 1 }, e)])])]] : [];
}

// ---------- resultado do disparo (só o Mestre) ----------
let bound = null;
export function initTraps() {
  if (!ctx.session || bound === ctx.session.socket) return;
  bound = ctx.session.socket;
  bound.on('trap:result', showResult);
}
// pilha de cartões do Mestre no canto da tela (armadilhas e segunda fase)
export function cardStack() {
  let stack = document.querySelector('.trap-cards');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'trap-cards';
    document.body.appendChild(stack);
  }
  while (stack.children.length >= 4) stack.lastElementChild.remove();
  return stack;
}
function showResult(r) {
  const stack = cardStack();
  const card = document.createElement('div');
  card.className = 'trap-card';
  card.style.setProperty('--c', trapInfo(r.fx).color);
  const how = r.mode === 'save' ? `${SAVE_NAME[r.save]} CD ${r.dc}` : r.mode === 'attack' ? `Ataque ${r.atk >= 0 ? '+' : ''}${r.atk}` : 'Sem teste';
  const verdict = (x) => (r.mode === 'none' ? ['atingido', 'miss'] : r.mode === 'save' ? (x.ok ? ['passou', 'hit'] : ['falhou', 'miss']) : x.crit ? ['crítico', 'miss'] : x.ok ? ['errou', 'hit'] : ['acertou', 'miss']);
  card.innerHTML = `<div class="tc-head">${icon(trapInfo(r.fx).icon, 'sm')}<b>${esc(r.name)}</b><span class="tag" title="Os jogadores só veem a animação">${icon('lock', 'sm')} só você</span><button type="button" data-x title="Fechar">${icon('x', 'sm')}</button></div>
    <div class="tc-sum"><span>${esc(how)}</span>${r.dmg.map((d) => `<span title="${esc(d.text)}"><b>${d.total}</b> ${esc(d.type || 'de dano')} <small>${esc(d.expr)}</small></span>`).join('')}</div>
    <ul>${r.rows.map((x, i) => {
      const [v, cls] = verdict(x);
      return `<li data-i="${i}"><div class="tc-who"><span>${esc(x.name)}</span>${x.total != null ? `<b title="${esc(x.text)}${r.mode === 'attack' ? ` contra CA ${x.ac}` : ''}">${x.total}</b>` : ''}<span class="tg-res ${cls}">${v}</span></div>
        <div class="tc-act"><input type="number" min="0" value="${x.damage}" title="Dano a aplicar (pode mudar)"><button type="button" class="btn small danger" data-hit>${icon('heart', 'sm')} Aplicar dano</button>${x.cond ? `<button type="button" class="btn small" data-cond>${esc(x.cond)}</button>` : ''}</div>
        ${x.notes.length || !x.known && r.mode !== 'none' ? `<small class="tc-note">${esc([...x.notes, ...(!x.known && r.mode !== 'none' ? [r.mode === 'save' ? 'sem ficha: rolado sem bônus' : 'sem CA na ficha: usei 10'] : [])].join('; '))}</small>` : ''}</li>`;
    }).join('') || '<li class="tc-none">Ninguém na área.</li>'}</ul>
    <div class="tc-foot">${r.rows.length > 1 ? `<button type="button" class="btn small primary" data-all>Aplicar em todos</button>` : ''}${r.once ? `<button type="button" class="btn small" data-rearm>${icon('lock', 'sm')} Armar de novo</button>` : `<button type="button" class="btn small" data-disarm>${icon('lock-open', 'sm')} Desarmar</button>`}</div>`;
  stack.prepend(card);
  const applied = new Set();
  const apply = (li) => {
    const x = r.rows[li.dataset.i];
    const btn = li.querySelector('[data-hit]');
    if (applied.has(x)) return;
    const tok = (ctx.session.state.table.tokens || []).find((k) => k.id === x.tokenId);
    if (!tok) return toast(`${x.name} não está mais na mesa`, 'error');
    const v = Math.max(0, Math.round(Number(li.querySelector('input').value) || 0));
    applied.add(x);
    btn.disabled = true;
    btn.innerHTML = `${icon('check', 'sm')} Aplicado`;
    if (v) Promise.resolve(tokenHpChange(tok, -v)).then((ok) => ok === false && toast(`${x.name} não tem pontos de vida na mesa: anote o dano`, 'error'));
  };
  const cond = (li) => {
    const x = r.rows[li.dataset.i];
    const b = li.querySelector('[data-cond]');
    if (!b || b.disabled) return;
    b.disabled = true;
    emit('token:conds', { id: x.tokenId, add: [x.cond], source: 'Armadilha' });
  };
  const rows = [...card.querySelectorAll('li[data-i]')];
  rows.forEach((li) => {
    li.querySelector('[data-hit]').onclick = () => apply(li);
    const c = li.querySelector('[data-cond]');
    if (c) c.onclick = () => cond(li);
  });
  const all = card.querySelector('[data-all]');
  if (all) all.onclick = () => {
    rows.forEach((li) => (apply(li), cond(li)));
    all.disabled = true;
  };
  const arm = (sel, armed, msg) => {
    const b = card.querySelector(sel);
    if (b) b.onclick = () => {
      emit('trap:upsert', { id: r.trapId, armed });
      b.disabled = true;
      toast(msg);
    };
  };
  if (traps().some((t) => t.id === r.trapId)) {
    arm('[data-rearm]', true, 'Armadilha armada de novo');
    arm('[data-disarm]', false, 'Armadilha desarmada');
  }
  card.querySelector('[data-x]').onclick = () => card.remove();
}
