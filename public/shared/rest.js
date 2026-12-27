// Habilidades recarregáveis (por descanso curto ou longo) como contadores, e os descansos.
// Os números (usos por nível) são as regras do jogo; os nomes são os do app.
import { esc, icon, toast } from './util.js';

const step = (level, table) => {
  // table: [[nível mínimo, valor], ...] em ordem crescente → valor do maior nível alcançado
  let v = 0;
  for (const [l, val] of table) if (level >= l) v = val;
  return v;
};
const modMin1 = (c, ab) => Math.max(1, (c.mods && c.mods[ab]) || 0);

// Cada habilidade: id, nome, ícone, descanso que recupera ('short' | 'long'), e quantos usos no nível atual
// (0 = ainda não tem; Infinity = ilimitado). unit: texto opcional (ex.: "PV").
const CLASS_RES = {
  barbaro: [
    { id: 'furia', name: 'Fúria', icon: 'flame', rest: 'long', max: (c, l) => (l >= 20 ? Infinity : step(l, [[1, 2], [3, 3], [6, 4], [12, 5], [17, 6]])) }
  ],
  bardo: [
    { id: 'inspiracao-bardo', name: 'Inspiração de Bardo', icon: 'music', rest: (c, l) => (l >= 5 ? 'short' : 'long'), max: (c) => modMin1(c, 'car') }
  ],
  bruxo: [
    { id: 'pacto-6', name: 'Arcana Mística (6º círculo)', icon: 'sparkles', rest: 'long', max: (c, l) => (l >= 11 ? 1 : 0) },
    { id: 'pacto-7', name: 'Arcana Mística (7º círculo)', icon: 'sparkles', rest: 'long', max: (c, l) => (l >= 13 ? 1 : 0) },
    { id: 'pacto-8', name: 'Arcana Mística (8º círculo)', icon: 'sparkles', rest: 'long', max: (c, l) => (l >= 15 ? 1 : 0) },
    { id: 'pacto-9', name: 'Arcana Mística (9º círculo)', icon: 'sparkles', rest: 'long', max: (c, l) => (l >= 17 ? 1 : 0) }
  ],
  clerigo: [
    { id: 'canalizar', name: 'Canalizar Divindade', icon: 'sun', rest: 'short', max: (c, l) => step(l, [[2, 1], [6, 2], [18, 3]]) },
    { id: 'intervencao', name: 'Intervenção Divina', icon: 'crown', rest: 'long', max: (c, l) => (l >= 10 ? 1 : 0) }
  ],
  druida: [
    { id: 'forma-selvagem', name: 'Forma Selvagem', icon: 'paw-print', rest: 'short', max: (c, l) => (l >= 20 ? Infinity : l >= 2 ? 2 : 0) }
  ],
  feiticeiro: [
    { id: 'pontos-feiticaria', name: 'Pontos de Feitiçaria', icon: 'sparkles', rest: 'long', max: (c, l) => (l >= 2 ? l : 0) },
    { id: 'restauracao', name: 'Restauração Feiticeira', icon: 'refresh-cw', rest: 'short', max: (c, l) => (l >= 20 ? 1 : 0) }
  ],
  guerreiro: [
    { id: 'retomar-folego', name: 'Retomar o Fôlego', icon: 'heart', rest: 'short', max: () => 1 },
    { id: 'surto-acao', name: 'Surto de Ação', icon: 'zap', rest: 'short', max: (c, l) => step(l, [[2, 1], [17, 2]]) },
    { id: 'indomavel', name: 'Indomável', icon: 'shield', rest: 'long', max: (c, l) => step(l, [[9, 1], [13, 2], [17, 3]]) }
  ],
  ladino: [
    { id: 'golpe-sorte', name: 'Golpe de Sorte', icon: 'dices', rest: 'short', max: (c, l) => (l >= 20 ? 1 : 0) }
  ],
  mago: [
    { id: 'recuperacao-arcana', name: 'Recuperação Arcana', icon: 'book-open', rest: 'long', max: () => 1 }
  ],
  monge: [
    { id: 'chi', name: 'Pontos de Chi', icon: 'focus', rest: 'short', max: (c, l) => (l >= 2 ? l : 0) }
  ],
  paladino: [
    { id: 'sentido-divino', name: 'Sentido Divino', icon: 'eye', rest: 'long', max: (c) => 1 + Math.max(0, (c.mods && c.mods.car) || 0) },
    { id: 'cura-maos', name: 'Cura pelas Mãos', icon: 'heart', rest: 'long', unit: 'PV', max: (c, l) => 5 * l },
    { id: 'canalizar', name: 'Canalizar Divindade', icon: 'sun', rest: 'short', max: (c, l) => (l >= 3 ? 1 : 0) },
    { id: 'limpeza', name: 'Toque Purificador', icon: 'sparkles', rest: 'long', max: (c, l) => (l >= 14 ? modMin1(c, 'car') : 0) }
  ],
  artifice: [
    { id: 'lampejo', name: 'Lampejo de Genialidade', icon: 'lightbulb', rest: 'long', max: (c, l) => (l >= 7 ? modMin1(c, 'int') : 0) }
  ]
};
// algumas subclasses com recursos próprios
const SUB_RES = {
  'mestre-de-batalha': [{ id: 'superioridade', name: 'Dados de Superioridade', icon: 'swords', rest: 'short', max: (c, l) => step(l, [[3, 4], [7, 5], [15, 6]]) }]
};

// nomes dos recursos do compêndio que viraram contadores (não aparecem mais como texto "por descanso")
export const COUNTER_RESOURCE = /fúria|furias|fúrias|canalizar divindade|pontos de feitiçaria|pontos de chi|surto de ação|indomável|cura pelas mãos/i;

const restOf = (r, c, l) => (typeof r.rest === 'function' ? r.rest(c, l) : r.rest);

// Lista dos contadores do personagem (c = Rules.compute(sheet), s = sheet)
export function restCounters(c, s) {
  if (!c || !c.cls) return [];
  const l = c.level || 1;
  const defs = [...(CLASS_RES[c.cls.id] || []), ...((c.sub && SUB_RES[c.sub.id]) || [])];
  const used = (s && s.resUsed) || {};
  return defs
    .map((r) => ({ id: r.id, name: r.name, icon: r.icon, unit: r.unit || '', rest: restOf(r, c, l), max: r.max(c, l) }))
    .filter((r) => r.max)
    .map((r) => Object.assign(r, { used: Math.min(r.max === Infinity ? 0 : r.max, used[r.id] || 0) }));
}

// Dados de vida (um tipo por personagem; nível = quantidade)
export function hitDice(c, s) {
  const total = c.level || 1;
  const used = Math.min(total, (s && s.hitDiceUsed) || 0);
  return { die: c.hitDie || 8, total, left: total - used, used };
}

// HTML dos contadores (bolinhas até 6 usos; acima disso, número com − e +)
export function countersHTML(list, { compact = false } = {}) {
  if (!list.length) return '';
  return `<div class="rc-grid ${compact ? 'compact' : ''}">${list.map((r) => {
    const inf = r.max === Infinity;
    const left = inf ? Infinity : r.max - r.used;
    const tag = `<span class="rc-rest ${r.rest}" title="Recupera no descanso ${r.rest === 'short' ? 'curto (e no longo)' : 'longo'}">${icon(r.rest === 'short' ? 'coffee' : 'moon', 'sm')}${r.rest === 'short' ? 'curto' : 'longo'}</span>`;
    const body = inf
      ? '<b class="rc-inf">∞</b>'
      : r.max <= 6
        ? `<span class="rc-pips">${Array.from({ length: r.max }, (_, k) => `<button class="rc-pip ${k < left ? 'on' : ''}" data-rc="${r.id}" data-k="${k}" title="${k < left ? 'Usar' : 'Recuperar'}"></button>`).join('')}</span>`
        : `<span class="rc-num"><button data-rcd="${r.id}" data-d="1" title="Usar">${icon('minus', 'sm')}</button><b>${left}<small>/${r.max}${r.unit ? ' ' + r.unit : ''}</small></b><button data-rcd="${r.id}" data-d="-1" title="Recuperar">${icon('plus', 'sm')}</button></span>`;
    return `<div class="rc ${left === 0 ? 'empty' : ''}"><div class="rc-top">${icon(r.icon, 'sm')}<span class="rc-name">${esc(r.name)}</span>${tag}</div>${body}</div>`;
  }).join('')}</div>`;
}

// Liga os cliques dos contadores. change(fn) aplica a mudança na ficha e salva.
// onUse(r): ao gastar um uso, pode cuidar do gasto sozinho (ex.: Forma Selvagem abre a escolha do animal) e devolver true.
export function bindCounters(root, list, sheet, change, { onUse } = {}) {
  const set = (id, used) => change(() => {
    sheet.resUsed = Object.assign({}, sheet.resUsed || {});
    const r = list.find((x) => x.id === id);
    sheet.resUsed[id] = Math.max(0, Math.min(r ? r.max : used, used));
  });
  root.querySelectorAll('[data-rc]').forEach((b) => (b.onclick = () => {
    const r = list.find((x) => x.id === b.dataset.rc);
    const left = r.max - r.used;
    // bolinha cheia: gasta um uso • bolinha vazia: recupera um uso
    if (Number(b.dataset.k) < left && onUse && onUse(r)) return;
    set(r.id, Number(b.dataset.k) < left ? r.used + 1 : r.used - 1);
  }));
  root.querySelectorAll('[data-rcd]').forEach((b) => (b.onclick = () => {
    const r = list.find((x) => x.id === b.dataset.rcd);
    const step2 = r.unit === 'PV' ? (Number(prompt('Quantos PV usar/recuperar?', '5')) || 0) : 1;
    set(r.id, r.used + Number(b.dataset.d) * step2);
  }));
}

// ---------- descansos ----------
function restoreCounters(sheet, list, kinds) {
  const used = Object.assign({}, sheet.resUsed || {});
  list.forEach((r) => {
    if (kinds.includes(r.rest)) delete used[r.id];
  });
  sheet.resUsed = used;
}
// Descanso curto: recupera as habilidades de descanso curto e os espaços de magia de pacto (bruxo)
export function shortRest(doc, c) {
  const s = doc.sheet;
  const list = restCounters(c, s);
  restoreCounters(s, list, ['short']);
  const pact = c.cls && c.cls.spellcasting && c.cls.spellcasting.progression === 'pact';
  if (pact) s.slotsUsed = {};
  return { restored: list.filter((r) => r.rest === 'short').map((r) => r.name).concat(pact ? ['Espaços de magia de pacto'] : []) };
}
// Descanso longo: PV cheios, todas as habilidades, espaços de magia e metade dos dados de vida
// (completo: recupera também todos os dados de vida)
export function longRest(doc, c, full = false) {
  const s = doc.sheet;
  const list = restCounters(c, s);
  restoreCounters(s, list, ['short', 'long']);
  s.slotsUsed = {};
  s.tempHp = 0;
  s.deathSaves = { ok: 0, fail: 0 };
  const hd = hitDice(c, s);
  const back = full ? hd.used : Math.min(hd.used, Math.max(1, Math.floor(hd.total / 2)));
  s.hitDiceUsed = Math.max(0, hd.used - back);
  doc.hp = c.maxHp;
  return { restored: list.map((r) => r.name), hitDiceBack: back };
}

// Menu do botão Descanso (curto / longo / completo). opts: { doc, c, apply(fn) salva, roll(expr,label) }
export function openRestMenu(anchor, opts) {
  document.querySelectorAll('.rest-pop').forEach((x) => x.remove());
  const pop = document.createElement('div');
  pop.className = 'rest-pop';
  pop.innerHTML = `<button data-r="short">${icon('coffee')}<span><b>Descanso curto</b><small>Gastar dados de vida e recuperar habilidades de descanso curto</small></span></button>
    <button data-r="long">${icon('moon')}<span><b>Descanso longo</b><small>PV cheios, todas as habilidades e espaços de magia</small></span></button>
    <button data-r="full">${icon('bed')}<span><b>Descanso completo</b><small>Igual ao longo, recuperando também todos os dados de vida</small></span></button>`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.max(6, Math.min(r.left, window.innerWidth - pop.offsetWidth - 6)) + 'px';
  pop.style.top = (r.bottom + pop.offsetHeight + 6 > window.innerHeight ? r.top - pop.offsetHeight - 6 : r.bottom + 6) + 'px';
  const close = () => {
    pop.remove();
    document.removeEventListener('pointerdown', off, true);
  };
  const off = (e) => {
    if (!pop.contains(e.target) && !anchor.contains(e.target)) close();
  };
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  pop.querySelector('[data-r=short]').onclick = () => {
    close();
    shortRestDialog(opts);
  };
  const long = (full) => {
    close();
    let res;
    opts.apply(() => (res = longRest(opts.doc, opts.c, full)));
    toast(`${full ? 'Descanso completo' : 'Descanso longo'}: PV cheios${res.restored.length ? ', ' + res.restored.length + ' habilidade(s) recuperada(s)' : ''}${res.hitDiceBack ? `, ${res.hitDiceBack} dado(s) de vida de volta` : ''}`);
  };
  pop.querySelector('[data-r=long]').onclick = () => long(false);
  pop.querySelector('[data-r=full]').onclick = () => long(true);
}

// Janela do descanso curto: gastar dados de vida (rola dado + Constituição) e depois concluir
function shortRestDialog({ doc, c, apply }) {
  const dlg = document.createElement('dialog');
  dlg.className = 'modal rest-dlg';
  const s = doc.sheet;
  const con = (c.mods && c.mods.con) || 0;
  const log = [];
  const draw = () => {
    const hd = hitDice(c, s);
    const hp = doc.hp == null ? c.maxHp : doc.hp;
    const toRestore = restCounters(c, s).filter((r) => r.rest === 'short');
    const pact = c.cls && c.cls.spellcasting && c.cls.spellcasting.progression === 'pact';
    dlg.innerHTML = `<form method="dialog"><h3>${icon('coffee')} Descanso curto</h3>
      <div class="rest-hp"><span>Pontos de vida</span><b>${hp} / ${c.maxHp}</b><div class="rest-bar"><i style="width:${c.maxHp ? Math.min(100, (hp / c.maxHp) * 100) : 0}%"></i></div></div>
      <div class="rest-hd"><span>Dados de vida: <b>${hd.left}</b> de ${hd.total} (d${hd.die} ${con >= 0 ? '+' : '−'} ${Math.abs(con)} de Constituição cada)</span>
        <div class="rest-hd-btns">${[1, 2, 3].map((n) => `<button type="button" class="btn small ${n === 1 ? 'primary' : ''}" data-hd="${n}" ${hd.left < n || hp >= c.maxHp ? 'disabled' : ''}>${icon('dices', 'sm')} Gastar ${n}</button>`).join('')}</div></div>
      ${log.length ? `<div class="rest-log">${log.map((x) => `<div>${x}</div>`).join('')}</div>` : ''}
      <p class="small muted">${toRestore.length || pact ? `Ao concluir, recupera: <b>${[...toRestore.map((r) => esc(r.name)), ...(pact ? ['espaços de magia de pacto'] : [])].join(', ')}</b>.` : 'Nenhuma habilidade da sua classe recupera no descanso curto.'}</p>
      <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn ghost" data-a="cancel">Cancelar</button><button type="button" class="btn primary" data-a="ok">${icon('check', 'sm')} Concluir descanso curto</button></div></form>`;
    dlg.querySelectorAll('[data-hd]').forEach((b) => (b.onclick = () => {
      const n = Number(b.dataset.hd);
      apply(() => {
        let total = 0;
        const rolls = [];
        for (let i = 0; i < n; i++) {
          const v = Math.max(1, window.Dice.roll(`1d${hd.die}`).total + con);
          rolls.push(v);
          total += v;
        }
        const before = doc.hp == null ? c.maxHp : doc.hp;
        doc.hp = Math.min(c.maxHp, before + total);
        s.hitDiceUsed = (s.hitDiceUsed || 0) + n;
        log.push(`${icon('heart', 'sm')} ${n}d${hd.die}${con ? (con > 0 ? '+' : '') + con * n : ''}: <b>${rolls.join(' + ')}</b> = +${doc.hp - before} PV`);
      });
      draw();
    }));
    dlg.querySelector('[data-a=cancel]').onclick = () => finish();
    dlg.querySelector('[data-a=ok]').onclick = () => {
      let res;
      apply(() => (res = shortRest(doc, c)));
      toast(res.restored.length ? `Descanso curto: ${res.restored.join(', ')} recuperado(s)` : 'Descanso curto concluído');
      finish();
    };
  };
  const finish = () => {
    dlg.close();
    dlg.remove();
  };
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    finish();
  });
  document.body.appendChild(dlg);
  draw();
  dlg.showModal();
}
