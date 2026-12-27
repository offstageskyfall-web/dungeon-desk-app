// Ficha rápida do personagem na lateral da mesa virtual (abas: combate, perícias, magias, inventário, notas).
// Clicar em valores rola no chat; PV e espaços de magia podem ser ajustados e são salvos na ficha.
import { esc, icon, md, toast, avatarHTML } from '/shared/util.js';
import { loadCompendium, derivedFields, blankCharacter, moneyPO, computeFor } from '/shared/sheet.js';
import { restCounters, hitDice, countersHTML, bindCounters, openRestMenu, COUNTER_RESOURCE } from '/shared/rest.js';
import { wildShapeRules, summonSourcesFor, hasSummonStuff, pickCreature, customCreature, chooseWildShape, summonFrom, creatureBlockHTML } from '/shared/summons.js';

// origens das características (cor e ícone iguais aos da ficha completa)
const QS_KINDS = [
  ['classe', 'Classe', 'swords', '#e40712', 'Classe'],
  ['subclasse', 'Subclasse', 'sparkles', '#ab47bc', 'Subcl.'],
  ['raça', 'Raça', 'users', '#43a047', 'Raça'],
  ['antecedente', 'Antecedente', 'scroll-text', '#e5a020', 'Antec.'],
  ['talento', 'Talentos', 'star', '#42a5f5', 'Talentos']
];
let featKind = 'all';
let restApply = null; // função que salva a ficha (definida ao ligar os botões; usada pelo descanso do menu ⋯)

const R = window.Rules;
const sig = (n) => (n >= 0 ? '+' : '') + n;
const d20 = (b) => `1d20${b ? (b > 0 ? '+' + b : b) : ''}`;
const TABS = [
  { id: 'combat', icon: 'swords', title: 'Combate' },
  { id: 'skills', icon: 'dices', title: 'Atributos e perícias', short: 'Perícias' },
  { id: 'spells', icon: 'sparkles', title: 'Magias' },
  { id: 'summons', icon: 'top-hat-wand', title: 'Invocações e Forma Selvagem', short: 'Invocações' },
  { id: 'inv', icon: 'coins', title: 'Inventário' },
  { id: 'notes', icon: 'list', title: 'Características e notas', short: 'Notas' }
];

// Lado da coluna do jogador (esquerda/direita), lembrado entre sessões
function applySide(right) {
  document.body.classList.toggle('pside-right', right);
  const sb = document.querySelector('#sideBtn span');
  if (sb) sb.textContent = document.body.classList.contains('p-split') ? 'Trocar lados' : right ? 'Ficha à esquerda' : 'Ficha à direita';
  try {
    localStorage.setItem('mdm.psideRight', right ? '1' : '0');
  } catch {}
  window.dispatchEvent(new Event('resize'));
}
export function toggleSide() {
  applySide(!document.body.classList.contains('pside-right'));
}

// Ficha e chat em laterais opostas da mesa (modo dividido), lembrado entre sessões.
// Em tela estreita (celular) fica sempre empilhado, com as abas Mapa/Ficha/Chat.
let splitPref = false;
const SPLIT_MIN_W = 901;
function placeChat() {
  const side = document.getElementById('side');
  const sheetCol = document.querySelector('.pside:not(.pside-chat)');
  const chatCol = document.getElementById('psideChat');
  const split = document.getElementById('psideSplit');
  if (!side || !sheetCol || !chatCol || !split) return;
  const on = splitPref && window.innerWidth >= SPLIT_MIN_W;
  const was = document.body.classList.contains('p-split');
  document.body.classList.toggle('p-split', on);
  if (on && side.parentElement !== chatCol) {
    // no modo dividido o chat ocupa a coluna inteira: se estava recolhido, abre
    if (side.classList.contains('collapsed')) {
      const mb = side.querySelector('.chat-min');
      if (mb) mb.click();
    }
    chatCol.appendChild(side);
  } else if (!on && side.parentElement !== sheetCol) {
    split.after(side);
  }
  const btn = document.getElementById('splitBtn');
  if (btn) {
    btn.classList.toggle('on', splitPref);
    btn.title = splitPref ? 'Juntar a ficha e o chat na mesma coluna' : 'Dividir: ficha de um lado da tela e chat do outro';
  }
  applySide(document.body.classList.contains('pside-right'));
  if (was !== on) window.dispatchEvent(new Event('resize'));
}
export function setSplit(on) {
  splitPref = !!on;
  try {
    localStorage.setItem('mdm.pSplit', splitPref ? '1' : '0');
  } catch {}
  placeChat();
}
export function toggleSplit() {
  setSplit(!splitPref);
}
export function initSplit() {
  try {
    splitPref = localStorage.getItem('mdm.pSplit') === '1';
  } catch {}
  placeChat();
  let t = 0;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const want = splitPref && window.innerWidth >= SPLIT_MIN_W;
      if (want !== document.body.classList.contains('p-split')) placeChat();
    }, 120);
  });
}
try {
  applySide(localStorage.getItem('mdm.psideRight') === '1');
} catch {}

// emit(evento, dados): manda para a mesa (tokens das invocações e da Forma Selvagem); tokens(): tokens da mesa
export function createQuickSheet(root, { roll, save, openFull, emit = () => {}, tokens = () => [] }) {
  let doc = null;
  let combat = null;
  let tab = 'combat';
  const openCards = new Set(); // fichas de invocações abertas na aba
  let lastWild = null; // forma selvagem já mostrada no token
  let atkDraft = null; // ataques sendo editados (só salvos ao clicar em Salvar)
  let editing = null; // seção sendo editada aqui na lateral: 'atk', 'money', 'equipment', 'proficiencies', 'notes'
  // título de seção com o lápis de edição rápida
  const secEd = (title, key) => `<h4 class="qs-sec">${title}<span class="spacer"></span>${editing === key ? '' : `<button type="button" class="qs-ed" data-ed="${key}" title="Editar aqui">${icon('pencil', 'sm')}<span>Editar</span></button>`}</h4>`;
  const edBtns = (key) => `<div class="qs-edbtns"><button type="button" class="btn small ghost" data-edcancel>Cancelar</button><button type="button" class="btn small primary" data-edsave="${key}">${icon('check', 'sm')} Salvar</button></div>`;
  const textEd = (key, val, ph) => `<div class="qs-edit"><textarea class="qs-ta" data-edv="${key}" rows="7" placeholder="${esc(ph)}">${esc(val || '')}</textarea>${edBtns(key)}</div>`;
  try {
    tab = localStorage.getItem('mdm.qsTab') || 'combat';
  } catch {}

  async function persist() {
    const comp = await loadCompendium();
    Object.assign(doc, derivedFields(doc, comp));
    await save(doc);
    syncWild(); // virou (ou deixou de ser) animal: o token da mesa acompanha
  }

  async function render() {
    if (!doc) {
      root.innerHTML = `<div class="qs-empty mesh">${icon('scroll-text', 'xl')}<p>Você está sem personagem na mesa.</p><button class="btn primary small" data-full>${icon('plus', 'sm')} Criar ou escolher ficha</button>
        <button class="btn small ghost" data-side style="margin-top:8px">${icon('arrow-left-right', 'sm')} Mudar coluna de lado</button></div>`;
      root.querySelector('[data-full]').onclick = () => openFull(null);
      root.querySelector('[data-side]').onclick = toggleSide;
      return;
    }
    const comp = await loadCompendium();
    const s = doc.sheet || {};
    // personagem só com CA/PV cadastrados (sem classe na ficha): mostra e usa esses números
    const c = computeFor(doc, comp);
    const tabs = TABS.filter((t) => (t.id !== 'spells' || c.spellcasting) && (t.id !== 'summons' || (c.spellcasting && hasSummonStuff(c, s, comp))));
    if (!tabs.some((t) => t.id === tab)) tab = 'combat';
    // bolinha do token (como aparece na mesa); com arte, clicar alterna com/sem cor de fundo
    const clear = !!(doc.portrait && doc.tokenClearBg);
    const tokBall = doc.portrait
      ? `<button type="button" class="qs-tok has-img ${clear ? 'clear' : ''}" data-tokclear style="--tc:${esc(doc.color || '#888')}" title="${clear ? 'Token sem cor de fundo (só a imagem). Clique para pôr a cor de fundo' : 'Token com cor de fundo. Clique para deixar sem cor de fundo (só a imagem, bom para PNG recortado)'}"><img src="${esc(doc.portrait)}" alt=""><i>${icon(clear ? 'palette' : 'eye-off', 'sm')}</i></button>`
      : avatarHTML(doc);
    // redesenhar não volta para o topo: guarda a rolagem e o que estava aberto (na mesma aba)
    const prevBody = root.querySelector('.qs-body');
    const sameTab = root.dataset.tab === tab;
    const keepScroll = prevBody && sameTab ? prevBody.scrollTop : 0;
    const keepOpen = sameTab ? [...root.querySelectorAll('.qs-body details[open] > summary')].map((s) => s.textContent) : [];
    root.innerHTML = `<div class="qs-head">${tokBall}
        <span class="qs-name"><b>${esc(doc.name || 'Sem nome')}</b><small>${esc([doc.race, (doc.cls || '').split(' — ')[0], 'nível ' + (s.classId ? c.level : doc.level || c.level)].filter(Boolean).join(' • '))}</small></span>
        <button class="qs-full" data-fullsheet title="Abrir a ficha completa para editar tudo (atributos, classe, magias...)">${icon('pencil', 'sm')}</button>
        <button class="qs-full qs-more" data-more title="Mais: descansar, abrir a ficha completa, mudar de lado">${icon('ellipsis', 'sm')}</button></div>
      <nav class="qs-tabs">${tabs.map((t) => `<button data-tab="${t.id}" class="${t.id === tab ? 'on' : ''}" title="${t.title}">${icon(t.icon)}<span>${t.short || t.title}</span></button>`).join('')}</nav>
      <div class="qs-body">${({ combat: combatTab, skills: skillsTab, spells: spellsTab, inv: invTab, notes: notesTab, summons: summonsTab })[tab](c, s, comp)}</div>`;
    root.dataset.tab = tab;
    const body = root.querySelector('.qs-body');
    if (keepOpen.length) body.querySelectorAll('details > summary').forEach((s) => keepOpen.includes(s.textContent) && (s.parentElement.open = true));
    if (keepScroll) body.scrollTop = keepScroll;
    // menu ⋯ do topo: as ações da ficha com nome, em vez de três ícones soltos
    root.querySelector('[data-more]').onclick = (e) => {
      e.stopPropagation();
      const old = document.querySelector('.qs-more-pop');
      if (old) return old.remove();
      const btn = e.currentTarget;
      const pop = document.createElement('div');
      pop.className = 'lay-pop qs-more-pop';
      const right = document.body.classList.contains('pside-right');
      pop.innerHTML = `<button type="button" data-m="rest">${icon('moon', 'sm')}<span><b>Descansar</b><small>Curto, longo ou completo</small></span>${icon('chevron-right', 'sm')}</button>
        <button type="button" data-m="full">${icon('pencil', 'sm')}<span><b>Abrir a ficha completa</b><small>Editar tudo do personagem</small></span></button>
        <hr>
        <button type="button" data-m="side">${icon('arrow-left-right', 'sm')}<span><b>${right ? 'Ficha à esquerda' : 'Ficha à direita'}</b><small>Muda a coluna de lado</small></span></button>`;
      document.body.appendChild(pop);
      const r = btn.getBoundingClientRect();
      pop.style.top = r.bottom + 6 + 'px';
      pop.style.left = Math.max(8, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8)) + 'px';
      const close = () => {
        pop.remove();
        document.removeEventListener('pointerdown', off, true);
      };
      const off = (ev) => !pop.contains(ev.target) && !btn.contains(ev.target) && close();
      setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
      pop.querySelector('[data-m=full]').onclick = () => (close(), openFull(doc.id));
      pop.querySelector('[data-m=side]').onclick = () => (close(), toggleSide());
      pop.querySelector('[data-m=rest]').onclick = () => {
        close();
        openRestMenu(btn, { doc, c, apply: restApply });
      };
    };
    root.querySelector('[data-fullsheet]').onclick = () => openFull(doc.id);
    root.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => {
      tab = b.dataset.tab;
      editing = null;
      try {
        localStorage.setItem('mdm.qsTab', tab);
      } catch {}
      render();
    }));
    root.querySelectorAll('[data-roll]').forEach((b) => (b.onclick = () => roll(b.dataset.roll, b.dataset.label)));
    bind(c, s);
  }

  // ---------- abas ----------
  function combatTab(c, s) {
    const hp = doc.hp == null ? c.maxHp : doc.hp;
    const pct = c.maxHp ? Math.max(0, Math.min(100, (hp / c.maxHp) * 100)) : 100;
    const me = combat && combat.combatants ? combat.combatants.find((x) => x.characterId === doc.id) : null;
    const conds = (me && me.conditions) || [];
    const stat = (label, val, rollExpr, rollLabel) => `<div class="qs-stat${rollExpr ? ' rollable' : ''}" ${rollExpr ? `data-roll="${rollExpr}" data-label="${esc(rollLabel)}" title="Rolar"` : ''}><small>${label}</small><b>${val}</b></div>`;
    return `${s.wildShape ? wildBanner(s.wildShape) : ''}
      <h4 class="qs-sec">Vida${s.wildShape ? ' <small class="muted">(forma normal)</small>' : ''}</h4>
      <div class="qs-bar-line"><b>PV</b> ${hp}/${c.maxHp}${s.tempHp ? ` <span class="tag">+${s.tempHp} temp.</span>` : ''}</div>
      <div class="qs-bar"><i style="width:${pct}%;background:${pct > 50 ? 'var(--green)' : pct > 25 ? 'var(--amber)' : 'var(--accent)'}"></i></div>
      <div class="qs-hp-ctl"><input type="number" min="0" inputmode="numeric" placeholder="valor" class="qs-amt"><button class="btn small danger" data-hp="-">${icon('minus', 'sm')} Dano</button><button class="btn small" data-hp="+">${icon('heart', 'sm')} Cura</button><button class="btn small ghost" data-hp="t" title="Definir os PV temporários com o valor digitado (0 tira)">${icon('shield', 'sm')} Temp.</button></div>
      ${(() => {
        const hd = hitDice(c, s);
        return `<div class="qs-bar-line"><b>DV</b> ${hd.left}/${hd.total} <small class="muted">d${hd.die}</small></div><div class="qs-bar hd"><i style="width:${hd.total ? (hd.left / hd.total) * 100 : 0}%"></i></div>`;
      })()}
      <h4 class="qs-sec">Condições</h4>
      <div class="chips">${conds.length ? conds.map((k) => `<span class="tag red">${esc(k)}</span>`).join('') : '<span class="muted small">Nenhuma</span>'}</div>
      <h4 class="qs-sec">Estatísticas</h4>
      <div class="qs-stats">
        ${stat('Classe de armadura', c.ac)}${stat('Iniciativa', sig(c.initiative), d20(c.initiative), 'Iniciativa')}${stat('Deslocamento', `${String(c.speed).replace('.', ',')} m`)}
        ${stat('Percepção passiva', c.passive)}${stat('Proficiência', sig(c.prof))}<div class="qs-stat qs-insp"><small>Inspiração</small><button type="button" class="pip insp-dot ${s.inspiration ? 'on' : ''}" data-insp title="${s.inspiration ? 'Você tem inspiração (vantagem num ataque, teste ou resistência). Clique ao gastar' : 'Sem inspiração. Clique quando o Mestre conceder'}" aria-label="Inspiração"></button></div>
        ${c.resources.filter((r) => !COUNTER_RESOURCE.test(r.name)).map((r) => stat(esc(r.short || r.name), esc(String(r.value)))).join('')}
      </div>
      ${restCounters(c, s).length ? `<h4 class="qs-sec">Habilidades recarregáveis</h4>${countersHTML(restCounters(c, s), { compact: true })}` : ''}
      ${secEd('Ataques', 'atk')}
      ${editing === 'atk' ? atkEditor(s) : (s.attacks || []).length ? `<div class="qs-atks"><div class="qs-atk-h"><span>Nome</span><span>Ataque</span><span>Dano / tipo</span></div>
        ${s.attacks.map((a) => {
          const bn = parseInt(String(a.bonus).replace('+', ''), 10) || 0;
          return `<div class="qs-atk"><span class="nm">${esc(a.name || 'Arma')}</span><button data-roll="${d20(bn)}" data-label="Ataque: ${esc(a.name || 'arma')}">${sig(bn)}</button>
            <button ${a.damage ? `data-roll="${esc(String(a.damage).replace(/\s/g, ''))}" data-label="Dano: ${esc(a.name || 'arma')}${a.type ? ' (' + esc(a.type) + ')' : ''}"` : 'disabled'}>${esc(a.damage || '—')} ${esc((a.type || '').slice(0, 4))}</button></div>`;
        }).join('')}</div>` : '<p class="muted small">Nenhum ataque cadastrado. Clique em Editar para adicionar.</p>'}
      ${hp <= 0 ? deathSaves(s) : ''}`;
  }

  // ---------- invocações e Forma Selvagem ----------
  const hpBar = (hp, max) => {
    const pct = max ? Math.max(0, Math.min(100, (hp / max) * 100)) : 100;
    return `<div class="qs-bar"><i style="width:${pct}%;background:${pct > 50 ? 'var(--green)' : pct > 25 ? 'var(--amber)' : 'var(--accent)'}"></i></div>`;
  };
  const av = (x) => `<span class="sm-av" style="${x.img ? `background-image:url('${esc(x.img)}')` : ''}">${x.img ? '' : esc(String(x.name || '?').charAt(0))}</span>`;
  const onTable = (x) => tokens().some((t) => t.summonId === x.sid);
  // faixa no topo do Combate enquanto está transformado
  function wildBanner(w) {
    return `<div class="sm-wild"><div class="sm-row">${av(w)}<span class="sm-nm"><small>Forma Selvagem</small><b>${esc(w.name)}</b></span><button type="button" class="btn small ghost" data-wildend title="Voltar à forma normal">${icon('undo-2', 'sm')} Voltar</button></div>
      <div class="qs-bar-line"><b>PV da forma</b> ${w.hp}/${w.maxHp} <span class="muted small">• CA ${esc(w.ac ?? '—')}</span></div>${hpBar(w.hp, w.maxHp)}
      <p class="muted small">Dano e cura acima tiram e põem PV da forma primeiro. <a href="#" data-gotab="summons">Ver a ficha da forma</a></p></div>`;
  }
  function summonCard(x) {
    const open = openCards.has(x.sid);
    return `<div class="sm-card ${x.hp <= 0 ? 'down' : ''}" data-sid="${esc(x.sid)}">
      <div class="sm-row">${av(x)}<span class="sm-nm"><b>${esc(x.name)}</b><small>${esc(x.source || x.type || '')}${onTable(x) ? ' • na mesa' : ''}</small></span>
        <button type="button" class="qs-ed" data-sopen="${esc(x.sid)}" title="${open ? 'Esconder a ficha' : 'Ver a ficha'}">${icon(open ? 'chevron-up' : 'scroll-text', 'sm')}</button></div>
      <div class="qs-bar-line"><b>PV</b> ${x.hp}/${x.maxHp} <span class="muted small">• CA ${esc(x.ac ?? '—')} • ${esc(x.speed || '')}</span></div>${hpBar(x.hp, x.maxHp)}
      <div class="qs-hp-ctl"><input type="number" min="0" inputmode="numeric" placeholder="valor" class="sm-amt"><button class="btn small danger" data-shp="-" title="Dano">${icon('minus', 'sm')}</button><button class="btn small" data-shp="+" title="Cura">${icon('heart', 'sm')}</button>
        <button class="btn small ${onTable(x) ? 'ghost' : 'primary'}" data-stable title="${onTable(x) ? 'Tirar o token da mesa' : 'Pôr o token na mesa, ao lado do seu'}">${icon(onTable(x) ? 'eye-off' : 'map-pin', 'sm')}</button>
        <button class="btn small ghost" data-sdel title="Dispensar (tira da ficha e da mesa)">${icon('trash-2', 'sm')}</button></div>
      ${open ? creatureBlockHTML(x, { compact: true }) : ''}</div>`;
  }
  function summonsTab(c, s, comp) {
    const ws = wildShapeRules(c);
    const src = summonSourcesFor(c, s, comp);
    const used = (s.resUsed || {})['forma-selvagem'] || 0;
    const rc = restCounters(c, s).find((r) => r.id === 'forma-selvagem');
    const left = rc ? (rc.max === Infinity ? '∞' : `${rc.max - used}/${rc.max}`) : '';
    const list = s.summons || [];
    return `${ws ? `<h4 class="qs-sec">${icon('paw-print', 'sm')} Forma Selvagem <span class="spacer"></span><small class="muted">${left} usos</small></h4>
        <p class="muted small">${esc(ws.txt)}</p>
        ${s.wildShape ? `${wildBanner(s.wildShape).replace(/<p class="muted small">.*?<\/p>/, '')}${creatureBlockHTML(s.wildShape, { compact: true })}`
          : `<button type="button" class="btn small primary" data-wild ${rc && rc.max !== Infinity && rc.max - used <= 0 ? 'disabled title="Sem usos: recupere num descanso curto"' : ''}>${icon('paw-print', 'sm')} Transformar-se</button>`}` : ''}
      <h4 class="qs-sec">${icon('sparkles', 'sm')} Criaturas <span class="spacer"></span><button type="button" class="qs-ed" data-summon title="Trazer uma criatura (pela magia que a invoca)">${icon('plus', 'sm')}<span>Invocar</span></button></h4>
      ${list.length ? list.map(summonCard).join('') : `<p class="muted small">Nenhuma criatura. Clique em Invocar para escolher a ficha${src.mine.length ? ` (${esc(src.mine.map((x) => x.label).join(', '))})` : ''}.</p>`}`;
  }
  // menu do "Invocar": as magias do personagem que trazem criaturas, qualquer criatura e personalizada
  function summonMenu(btn, c, s, comp) {
    const old = document.querySelector('.qs-more-pop');
    if (old) return old.remove();
    const src = summonSourcesFor(c, s, comp);
    const pop = document.createElement('div');
    pop.className = 'lay-pop qs-more-pop sm-menu';
    pop.innerHTML = `${src.mine.map((x) => `<button type="button" data-src="${x.id}">${icon('sparkles', 'sm')}<span><b>${esc(x.label)}</b><small>${esc(x.note ? x.note.split('.')[0] : 'Fichas que a magia permite')}</small></span></button>`).join('')}
      ${src.custom.map((n) => `<button type="button" data-cust="${esc(n)}">${icon('pencil', 'sm')}<span><b>${esc(n)}</b><small>Ficha própria do espírito: anote os números</small></span></button>`).join('')}
      ${src.mine.length || src.custom.length ? '<hr>' : ''}
      <button type="button" data-src="any">${icon('search', 'sm')}<span><b>Qualquer criatura</b><small>Busca em todas as criaturas do compêndio, sem limite de magia. Use quando a criatura vier de um item, talento ou combinação com o Mestre</small></span></button>
      <button type="button" data-cust="">${icon('pencil', 'sm')}<span><b>Criatura personalizada</b><small>Nome, CA, PV e ataques à mão</small></span></button>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    pop.style.top = Math.min(r.bottom + 6, window.innerHeight - pop.offsetHeight - 8) + 'px';
    pop.style.left = Math.max(8, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8)) + 'px';
    const close = () => {
      pop.remove();
      document.removeEventListener('pointerdown', off, true);
    };
    const off = (ev) => !pop.contains(ev.target) && !btn.contains(ev.target) && close();
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    const addAll = async (items) => {
      s.summons = [...(s.summons || []), ...items];
      render();
      await persist().catch(() => toast('Não foi possível salvar', 'error'));
      toast(items.length > 1 ? `${items.length} criaturas adicionadas` : `${items[0].name} adicionado(a)`);
    };
    pop.querySelectorAll('[data-src]').forEach((b) => (b.onclick = async () => {
      close();
      const x = b.dataset.src === 'any' ? { label: 'Qualquer criatura', filter: () => true, qty: true } : src.mine.find((y) => y.id === b.dataset.src);
      const res = await pickCreature({ title: x.label, note: x.note || '', filter: x.filter, qty: !!x.qty });
      if (!res) return;
      const n = res.qty || 1;
      addAll(Array.from({ length: n }, (_, i) => summonFrom(res.m, { source: x.label, name: n > 1 ? `${res.m.name} ${i + 1}` : res.m.name })));
    }));
    pop.querySelectorAll('[data-cust]').forEach((b) => (b.onclick = async () => {
      close();
      const x = await customCreature(b.dataset.cust);
      if (x) addAll([x]);
    }));
  }
  // Forma Selvagem: escolhe o animal e gasta um uso
  async function startWild(c, s) {
    const ws = await chooseWildShape(c);
    if (!ws) return;
    const rc = restCounters(c, s).find((r) => r.id === 'forma-selvagem');
    if (rc && rc.max !== Infinity) s.resUsed = Object.assign({}, s.resUsed || {}, { 'forma-selvagem': Math.min(rc.max, rc.used + 1) });
    s.wildShape = ws;
    tab = tab === 'summons' ? 'summons' : 'combat';
    render();
    await persist().catch(() => toast('Não foi possível salvar', 'error'));
  }
  async function endWild(s, carry = 0) {
    s.wildShape = null;
    if (carry > 0) {
      const c = computeFor(doc, await loadCompendium());
      doc.hp = Math.max(0, (doc.hp == null ? c.maxHp : doc.hp) - carry);
    }
    render();
    await persist().catch(() => toast('Não foi possível salvar', 'error'));
    if (carry > 0) toast(`A forma caiu: ${carry} de dano passou para você`);
  }

  // editor de ataques na lateral: nome, bônus de ataque, dano e tipo; + para adicionar, lixeira para tirar
  function atkEditor(s) {
    const row = (a, i) => `<div class="qs-atk-ed" data-i="${i}"><input data-f="name" value="${esc(a.name || '')}" placeholder="Arma ou ataque">
        <input data-f="bonus" value="${esc(a.bonus ?? '')}" placeholder="+5" title="Bônus de ataque" inputmode="numeric">
        <input data-f="damage" value="${esc(a.damage || '')}" placeholder="1d8+3" title="Dano">
        <input data-f="type" value="${esc(a.type || '')}" placeholder="cortante" title="Tipo de dano">
        <button type="button" class="qs-atk-del" data-atkdel="${i}" title="Tirar este ataque">${icon('trash-2', 'sm')}</button></div>`;
    const list = atkDraft || (atkDraft = (s.attacks || []).map((a) => Object.assign({}, a)));
    return `<div class="qs-edit"><div class="qs-atk-eh"><span>Nome</span><span>Ataque</span><span>Dano</span><span>Tipo</span><span></span></div>
      ${list.map(row).join('')}
      <button type="button" class="btn small ghost" data-atkadd>${icon('plus', 'sm')} Adicionar ataque</button>${edBtns('atk')}</div>`;
  }

  // Testes contra a morte: 3 sucessos (estável) e 3 falhas (morto), clicáveis como na ficha completa
  function deathSaves(s) {
    const ds = s.deathSaves || { ok: 0, fail: 0 };
    const pips = (k, cls) => [1, 2, 3].map((i) => `<button type="button" class="pip ${ds[k] >= i ? 'on ' + cls : ''}" data-ds="${k}" data-i="${i}" title="${k === 'ok' ? 'Sucesso' : 'Falha'} ${i}"></button>`).join('');
    const state = ds.ok >= 3 ? '<span class="tag green">Estável</span>' : ds.fail >= 3 ? '<span class="tag red">Morto</span>' : '';
    return `<h4 class="qs-sec">Testes contra a morte</h4>
      <div class="qs-ds"><div class="ds"><span>Sucessos</span>${pips('ok', 'ok')}</div><div class="ds"><span>Falhas</span>${pips('fail', 'bad')}</div>${state}</div>
      <button class="btn small dark" data-roll="1d20" data-label="Teste contra a morte">${icon('dices', 'sm')} Rolar teste</button>`;
  }

  function skillsTab(c) {
    return `<h4 class="qs-sec">Atributos</h4>
      <div class="qs-abil">${R.ABILITIES.map((a) => `<button data-roll="${d20(c.mods[a.key])}" data-label="Teste de ${a.name}"><small>${a.short}</small><b>${sig(c.mods[a.key])}</b><span>${c.scores[a.key]}</span></button>`).join('')}</div>
      <h4 class="qs-sec">Testes de resistência</h4>
      <div class="qs-list">${c.saves.map((x) => `<button data-roll="${d20(x.bonus)}" data-label="Resistência de ${x.name}"><i class="${x.prof ? 'p' : ''}"></i>${esc(x.name)}<b>${sig(x.bonus)}</b></button>`).join('')}</div>
      <h4 class="qs-sec">Perícias</h4>
      <div class="qs-list">${c.skills.map((x) => `<button data-roll="${d20(x.bonus)}" data-label="${esc(x.name)}"><i class="${x.expertise ? 'e' : x.prof ? 'p' : ''}"></i>${esc(x.name)}<b>${sig(x.bonus)}</b></button>`).join('')}</div>`;
  }

  function spellsTab(c, s, comp) {
    const sc = c.spellcasting;
    const used = s.slotsUsed || {};
    const sp = s.spells || {};
    const byId = (id) => comp.spells.find((x) => x.id === id);
    const names = (ids) => (ids || []).map(byId).filter(Boolean).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    const list = sc.type === 'known' ? names(sp.known) : names(sp.prepared);
    const bonus = (sc.bonusSpells || []).map((n) => comp.spells.find((x) => x.name === n)).filter(Boolean);
    const all = [...names(sp.cantrips), ...list, ...bonus.filter((b) => !list.some((x) => x.id === b.id))];
    return `<div class="qs-stats">
        <div class="qs-stat"><small>CD</small><b>${sc.dc}</b></div>
        <div class="qs-stat rollable" data-roll="${d20(sc.attack)}" data-label="Ataque mágico"><small>Ataque mágico</small><b>${sig(sc.attack)}</b></div>
        <div class="qs-stat"><small>Atributo</small><b>${R.ABILITIES.find((a) => a.key === sc.ability).short}</b></div></div>
      ${sc.slots.some(Boolean) ? `<h4 class="qs-sec">Espaços de magia</h4><div class="qs-slots">${sc.slots.map((n, i) => (n ? `<div><small>${i + 1}º</small>${Array.from({ length: n }, (_, k) => `<button class="pip ${(used[i + 1] || 0) > k ? 'on bad' : ''}" data-slot="${i + 1}" data-k="${k}" title="Marcar espaço usado"></button>`).join('')}</div>` : '')).join('')}</div>
        <button class="btn small" data-rest>${icon('refresh-cw', 'sm')} Recuperar espaços</button>` : ''}
      <h4 class="qs-sec">Magias</h4>
      ${all.length ? `<div class="qs-spells">${all.map((x) => `<details><summary><span class="lv">${x.level ? x.level + 'º' : 'T'}</span>${esc(x.name)}${x.concentration ? ' <small>C</small>' : ''}</summary>
        <div class="small muted">${esc([x.castingTime, x.range, x.duration].filter(Boolean).join(' • '))}</div><div class="small">${esc(x.desc || '')}</div></details>`).join('')}</div>` : '<p class="muted small">Nenhuma magia escolhida. Escolha na ficha completa.</p>'}`;
  }

  function invTab(c, s) {
    const m = s.money || {};
    return `${secEd('Dinheiro', 'money')}
      ${editing === 'money' ? `<div class="qs-edit"><div class="qs-money-ed"><input type="number" min="0" step="0.01" inputmode="decimal" data-edv="money" value="${moneyPO(m)}"><span>po</span></div>
          <div class="qs-money-q">${[-10, -1, 1, 10, 100].map((n) => `<button type="button" data-mq="${n}">${n > 0 ? '+' : ''}${n}</button>`).join('')}</div>${edBtns('money')}</div>`
        : `<div class="qs-money"><div><small>PEÇAS DE OURO</small><b>${moneyPO(m).toLocaleString('pt-BR')} po</b></div></div>`}
      ${secEd('Equipamento', 'equipment')}
      ${editing === 'equipment' ? textEd('equipment', s.equipment, 'Uma coisa por linha, ex.: - Corda (15 m)') : s.equipment ? `<div class="qs-text">${md(s.equipment)}</div>` : '<p class="muted small">Nada anotado.</p>'}
      ${secEd('Idiomas e proficiências', 'proficiencies')}
      ${editing === 'proficiencies' ? textEd('proficiencies', s.proficiencies, 'Idiomas, ferramentas, armas e armaduras') : s.proficiencies ? `<div class="qs-text">${md(s.proficiencies)}</div>` : '<p class="muted small">Nada anotado.</p>'}`;
  }

  // Características separadas por origem (mesmo visual da ficha completa, em versão compacta)
  function notesTab(c, s) {
    const kinds = QS_KINDS.map(([k, label, ic, col, short]) => {
      const list = c.features.filter((f) => (f.kind || 'classe') === k);
      const bySrc = {};
      list.forEach((f) => (bySrc[f.source] = bySrc[f.source] || []).push(f));
      return { k, label, ic, col, short, list, bySrc };
    }).filter((g) => g.list.length);
    if (!kinds.some((g) => g.k === featKind)) featKind = 'all';
    const prev = (d) => String(d || '').replace(/\s+/g, ' ').trim();
    const item = (f) => `<details class="qsf-item"><summary><span class="qsf-lv" title="${f.level || 1}º nível">${f.level || 1}</span><span class="qsf-main"><b>${esc(f.name)}</b><small>${esc(prev(f.desc))}</small></span></summary><div class="small">${esc(f.desc || '')}</div></details>`;
    return `<h4 class="qs-sec">Características</h4>
      ${kinds.length ? `<div class="qsf-filters"><button type="button" class="qsf-f ${featKind === 'all' ? 'on' : ''}" data-qfk="all">Todas <small>${c.features.length}</small></button>
          ${kinds.map((g) => `<button type="button" class="qsf-f ${featKind === g.k ? 'on' : ''}" data-qfk="${g.k}" style="--fk:${g.col}" title="${g.label}">${icon(g.ic, 'sm')}<span>${g.short}</span><small>${g.list.length}</small></button>`).join('')}</div>
        ${kinds.filter((g) => featKind === 'all' || featKind === g.k).map((g) => Object.entries(g.bySrc).map(([src, list]) => `<div class="qsf-group" style="--fk:${g.col}">
            <div class="qsf-head">${icon(g.ic, 'sm')}<b>${g.label}</b><span>${esc(src)}</span></div>
            ${list.slice().sort((a, b) => (a.level || 1) - (b.level || 1)).map(item).join('')}</div>`).join('')).join('')}` : '<p class="muted small">Escolha raça, classe e antecedente na ficha completa.</p>'}
      ${secEd('Anotações', 'notes')}
      ${editing === 'notes' ? textEd('notes', s.notes, 'Anotações do personagem: aliados, pistas, objetivos...') : s.notes ? `<div class="qs-text">${md(s.notes)}</div>` : '<p class="muted small">Nada anotado. Clique em Editar para escrever.</p>'}`;
  }

  // ---------- interações que salvam ----------
  function bind(c, s) {
    // contadores e botão de descanso: cada mudança salva a ficha
    const apply = async (fn) => {
      fn();
      render();
      try {
        await persist();
      } catch {
        toast('Não foi possível salvar a ficha', 'error');
      }
    };
    bindCounters(root, restCounters(c, s), s, apply, { onUse: (r) => r.id === 'forma-selvagem' && (startWild(c, s), true) });
    // ---------- invocações ----------
    const wb = root.querySelector('[data-wild]');
    if (wb) wb.onclick = () => startWild(c, s);
    root.querySelectorAll('[data-wildend]').forEach((b) => (b.onclick = () => endWild(s)));
    root.querySelectorAll('[data-gotab]').forEach((a) => (a.onclick = (e) => {
      e.preventDefault();
      tab = a.dataset.gotab;
      render();
    }));
    const sb = root.querySelector('[data-summon]');
    if (sb) sb.onclick = async () => summonMenu(sb, c, s, await loadCompendium());
    root.querySelectorAll('.sm-card').forEach((card) => {
      const x = (s.summons || []).find((y) => y.sid === card.dataset.sid);
      if (!x) return;
      const saveX = async () => {
        if (onTable(x)) emit('summon:hp', { sid: x.sid, hp: x.hp, maxHp: x.maxHp });
        render();
        await persist().catch(() => toast('Não foi possível salvar', 'error'));
      };
      card.querySelector('[data-sopen]').onclick = () => {
        if (openCards.has(x.sid)) openCards.delete(x.sid);
        else openCards.add(x.sid);
        render();
      };
      card.querySelectorAll('[data-shp]').forEach((b) => (b.onclick = () => {
        const v = Math.abs(Number(card.querySelector('.sm-amt').value) || 0);
        if (!v) return card.querySelector('.sm-amt').focus();
        x.hp = b.dataset.shp === '-' ? Math.max(0, x.hp - v) : Math.min(x.maxHp, x.hp + v);
        if (x.hp <= 0) toast(`${x.name} caiu (0 PV)`);
        saveX();
      }));
      card.querySelector('[data-stable]').onclick = () => {
        if (onTable(x)) emit('summon:remove', { sid: x.sid });
        else if (!tokens().some((t) => !t.summonOf && t.owner)) return toast('Seu personagem ainda não está na mesa: peça ao Mestre para pôr o seu token', 'error');
        else emit('summon:put', { sid: x.sid, name: x.name, size: x.size, ac: x.ac, hp: x.hp, maxHp: x.maxHp, img: x.img, clearBg: x.clearBg });
        setTimeout(render, 400);
      };
      card.querySelector('[data-sdel]').onclick = async () => {
        if (onTable(x)) emit('summon:remove', { sid: x.sid });
        s.summons = (s.summons || []).filter((y) => y.sid !== x.sid);
        openCards.delete(x.sid);
        render();
        await persist().catch(() => toast('Não foi possível salvar', 'error'));
      };
    });
    root.querySelectorAll('[data-qfk]').forEach((b) => (b.onclick = () => {
      featKind = b.dataset.qfk;
      render();
    }));
    root.querySelectorAll('[data-ds]').forEach((b) => (b.onclick = () => apply(() => {
      s.deathSaves = s.deathSaves || { ok: 0, fail: 0 };
      const k = b.dataset.ds;
      const i = Number(b.dataset.i);
      s.deathSaves[k] = s.deathSaves[k] >= i ? i - 1 : i;
    })));
    const insp = root.querySelector('[data-insp]');
    if (insp) insp.onclick = () => apply(() => (s.inspiration = !s.inspiration));
    const tc = root.querySelector('[data-tokclear]');
    if (tc) tc.onclick = () => apply(() => (doc.tokenClearBg = !doc.tokenClearBg));
    restApply = apply;
    root.querySelectorAll('[data-hp]').forEach((b) => (b.onclick = async () => {
      const v = Math.abs(Number(root.querySelector('.qs-amt').value) || 0);
      if (b.dataset.hp === 't') {
        s.tempHp = v;
        render();
        return persist().catch(() => toast('Não foi possível salvar os PV temporários', 'error'));
      }
      if (!v) return;
      let h = doc.hp == null ? c.maxHp : doc.hp;
      const w = s.wildShape;
      if (w && b.dataset.hp === '-') {
        // transformado: o dano sai da forma; se ela cair, o que sobra passa para o personagem
        const over = Math.max(0, v - w.hp);
        w.hp = Math.max(0, w.hp - v);
        if (w.hp <= 0) return endWild(s, over);
        render();
        return persist().catch(() => toast('Não foi possível salvar os PV', 'error'));
      }
      if (w && b.dataset.hp === '+') {
        w.hp = Math.min(w.maxHp, w.hp + v);
        render();
        return persist().catch(() => toast('Não foi possível salvar os PV', 'error'));
      }
      if (b.dataset.hp === '-') {
        let rest = v;
        const t = Number(s.tempHp || 0);
        if (t) {
          const u = Math.min(t, rest);
          s.tempHp = t - u;
          rest -= u;
        }
        h = Math.max(0, h - rest);
      } else h = Math.min(c.maxHp, h + v);
      if (h > 0) s.deathSaves = { ok: 0, fail: 0 }; // voltou a ter PV: os testes recomeçam do zero
      doc.hp = h;
      render();
      try {
        await persist();
      } catch {
        toast('Não foi possível salvar os PV', 'error');
      }
    }));
    root.querySelectorAll('[data-slot]').forEach((b) => (b.onclick = async () => {
      s.slotsUsed = s.slotsUsed || {};
      const l = b.dataset.slot;
      const k = Number(b.dataset.k);
      s.slotsUsed[l] = (s.slotsUsed[l] || 0) > k ? k : k + 1;
      render();
      await persist().catch(() => {});
    }));
    // ---------- edição rápida na lateral ----------
    root.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => {
      editing = b.dataset.ed;
      atkDraft = null;
      render();
      const f = root.querySelector('[data-edv], .qs-atk-ed input');
      if (f) f.focus();
    }));
    root.querySelectorAll('[data-edcancel]').forEach((b) => (b.onclick = () => {
      editing = null;
      atkDraft = null;
      render();
    }));
    const keepAtk = () => {
      if (!atkDraft) return;
      root.querySelectorAll('.qs-atk-ed').forEach((r) => {
        const a = atkDraft[Number(r.dataset.i)];
        if (a) r.querySelectorAll('[data-f]').forEach((i) => (a[i.dataset.f] = i.value.trim()));
      });
    };
    const add = root.querySelector('[data-atkadd]');
    if (add) add.onclick = () => {
      keepAtk();
      atkDraft.push({ name: '', bonus: '', damage: '', type: '' });
      render();
      const rows = root.querySelectorAll('.qs-atk-ed');
      rows[rows.length - 1].querySelector('input').focus();
    };
    root.querySelectorAll('[data-atkdel]').forEach((b) => (b.onclick = () => {
      keepAtk();
      atkDraft.splice(Number(b.dataset.atkdel), 1);
      render();
    }));
    root.querySelectorAll('[data-mq]').forEach((b) => (b.onclick = () => {
      const i = root.querySelector('[data-edv=money]');
      i.value = Math.max(0, Math.round(((Number(i.value) || 0) + Number(b.dataset.mq)) * 100) / 100);
    }));
    root.querySelectorAll('.qs-edit textarea, .qs-edit input').forEach((i) => (i.onkeydown = (e) => {
      if (e.key === 'Escape') root.querySelector('[data-edcancel]').click();
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || i.tagName === 'INPUT')) {
        e.preventDefault();
        root.querySelector('[data-edsave]').click();
      }
    }));
    root.querySelectorAll('[data-edsave]').forEach((b) => (b.onclick = async () => {
      const k = b.dataset.edsave;
      if (k === 'atk') {
        keepAtk();
        s.attacks = atkDraft.filter((a) => a.name || a.damage || a.bonus);
        atkDraft = null;
      } else if (k === 'money') s.money = { po: Math.max(0, Math.round((Number(root.querySelector('[data-edv=money]').value) || 0) * 100) / 100) };
      else s[k] = root.querySelector(`[data-edv=${k}]`).value;
      editing = null;
      render();
      try {
        await persist();
        toast('Ficha salva');
      } catch {
        toast('Não foi possível salvar a ficha', 'error');
      }
    }));
    const rest = root.querySelector('[data-rest]');
    if (rest) rest.onclick = async () => {
      s.slotsUsed = {};
      render();
      await persist().catch(() => {});
    };
  }

  // a Forma Selvagem aparece no token do personagem (nome, tamanho e arte da besta); vale também quando muda pela ficha completa
  function syncWild() {
    const w = doc && doc.sheet && doc.sheet.wildShape;
    const key = w ? `${w.sid}` : '';
    if (lastWild === null) {
      lastWild = key; // primeira carga: só confere se o token já está igual
      const mine = tokens().find((t) => !t.summonOf && t.owner && t.characterId === (doc && doc.id));
      if (mine && !!mine.wildOrig === !!w) return;
    } else if (key === lastWild) return;
    lastWild = key;
    emit('token:wild', w ? { name: w.name, size: w.size, img: w.img, clearBg: w.clearBg } : {});
  }
  // tokens das invocações mudaram na mesa (pôr/tirar): redesenha os cartões
  let tokKey = '';
  function tableChanged() {
    const st = tokens().filter((t) => t.summonId);
    const k = st.map((t) => `${t.summonId}:${t.hp}`).sort().join(',');
    if (k === tokKey) return;
    tokKey = k;
    // o Mestre mudou a vida de uma invocação (pela iniciativa): a ficha acompanha
    let changed = false;
    for (const x of (doc && doc.sheet && doc.sheet.summons) || []) {
      const t = st.find((y) => y.summonId === x.sid);
      if (t && Number.isFinite(+t.hp) && +t.hp !== x.hp) {
        x.hp = Math.max(0, Math.min(x.maxHp || +t.hp, +t.hp));
        changed = true;
      }
    }
    if (changed) persist().catch(() => {});
    if (tab === 'summons' && !editing) render();
  }

  return {
    tableChanged,
    setDoc(d) {
      // não sobrescreve enquanto o jogador digita um valor de dano/cura
      if (root.contains(document.activeElement) && document.activeElement.classList.contains('qs-amt')) return;
      // editando uma seção aqui na lateral: guarda a atualização para não apagar o que está sendo digitado
      if (editing && doc && d && d.id === doc.id) return;
      doc = d ? JSON.parse(JSON.stringify(d)) : null;
      if (doc) doc.sheet = Object.assign(blankCharacter().sheet, doc.sheet || {});
      syncWild();
      render();
    },
    setCombat(cmb) {
      combat = cmb;
      if (doc && tab === 'combat') render();
    }
  };
}
