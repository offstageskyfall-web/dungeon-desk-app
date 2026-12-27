// Editor de ficha de personagem (quinta edição), usado pelo jogador e pelo Mestre.
// Os dados de raças/classes/etc. vêm do compêndio (pacotes em server/data/packs), então livros novos
// aparecem aqui automaticamente.
import { esc, icon, toast, confirmDialog, initials, avatarHTML } from './util.js';
import { openSpellEffect } from './spell-effect.js';
import { cropImage } from './crop.js';
import { sheetHideBtn } from './rollify.js';
import { openLevelUp, levelDown } from './levelup.js';
import { restCounters, hitDice, countersHTML, bindCounters, openRestMenu, COUNTER_RESOURCE } from './rest.js';
import { chooseWildShape } from './summons.js';

const R = window.Rules;
const COLORS = ['#e06c75', '#61afef', '#98c379', '#c678dd', '#e5c07b', '#56b6c2', '#ff9f68', '#d0d0d0'];
const ALIGN = ['', 'Leal e Bom', 'Neutro e Bom', 'Caótico e Bom', 'Leal e Neutro', 'Neutro', 'Caótico e Neutro', 'Leal e Mau', 'Neutro e Mau', 'Caótico e Mau'];
const TABS = [
  ['ident', 'Identidade', 'user'], ['attr', 'Atributos', 'dices'], ['skills', 'Perícias', 'list'], ['combat', 'Combate', 'shield'],
  ['feat', 'Características', 'scroll-text'], ['spells', 'Magias', 'sparkles'], ['bio', 'Inventário & História', 'book-open']
];
const CLASS_INFO = {
  barbaro: ['Guerreiro selvagem movido pela fúria; aguenta muito dano na linha de frente.', 'Fácil'],
  bardo: ['Artista mágico que inspira os aliados, encanta, engana e cura.', 'Médio'],
  bruxo: ['Fez um pacto com um patrono sobrenatural; poucas magias, mas fortes e recarregáveis.', 'Médio'],
  clerigo: ['Servo de uma divindade: cura, protege o grupo e castiga inimigos.', 'Médio'],
  druida: ['Guardião da natureza com magia primal e o poder de virar animais.', 'Difícil'],
  feiticeiro: ['Magia inata no sangue; molda os feitiços com metamagia.', 'Médio'],
  guerreiro: ['Mestre das armas e armaduras; versátil, resistente e direto.', 'Fácil'],
  ladino: ['Ágil e furtivo; ataques furtivos, armadilhas e muitas perícias.', 'Fácil'],
  mago: ['Estudioso arcano com o maior repertório de magias do jogo.', 'Difícil'],
  monge: ['Artista marcial veloz que canaliza o ki em golpes e manobras.', 'Médio'],
  paladino: ['Guerreiro sagrado preso a um juramento; golpes divinos, auras e cura.', 'Fácil'],
  patrulheiro: ['Caçador e explorador das terras selvagens; ótimo à distância.', 'Médio']
};
const AB_BY_NAME = { força: 'for', destreza: 'des', constituição: 'con', inteligência: 'int', sabedoria: 'sab', carisma: 'car' };
const STYLES = ['Arquearia', 'Defesa', 'Duelismo', 'Combate com Armas Grandes', 'Proteção', 'Combate com Duas Armas'];
const sig = (n) => (n >= 0 ? '+' : '') + n;
const d20 = (b) => '1d20' + (b >= 0 ? '+' + b : String(b));
const clone = (o) => JSON.parse(JSON.stringify(o || {}));
// escolha guardada na ficha que não existe no compêndio atual (o conteúdo que a trazia não está instalado)
const lostOpt = (list, id) => (id && !list.some((x) => x.id === id) ? `<option value="${esc(id)}" selected>Não instalado (${esc(id)})</option>` : '');

let compCache = null;
export async function loadCompendium(force) {
  if (compCache && !force) return compCache;
  compCache = await (await fetch('/api/public/compendium')).json();
  return compCache;
}

// O app usa só peças de ouro. Fichas antigas com outras moedas são somadas em po (1 po = 10 pp = 100 pc; 1 pe = 0,5 po; 1 pl = 10 po).
export function moneyPO(money) {
  const m = money || {};
  const v = (Number(m.po) || 0) + (Number(m.pc) || 0) / 100 + (Number(m.pp) || 0) / 10 + (Number(m.pe) || 0) / 2 + (Number(m.pl) || 0) * 10;
  return Math.round(v * 100) / 100;
}

export function blankCharacter(playerName) {
  return {
    name: '', player: playerName || '', color: COLORS[Math.floor(Math.random() * COLORS.length)],
    sheet: { level: 1, abilityMethod: 'padrao', base: { for: 8, des: 8, con: 8, int: 8, sab: 8, car: 8 }, standard: {}, rolls: [], skills: [], extraSkills: [], expertise: [], asi: {}, asiFree: [], armor: 'nenhuma', hpMode: 'media', spells: { cantrips: [], known: [], prepared: [] }, slotsUsed: {}, attacks: [], money: { po: 0 }, deathSaves: { ok: 0, fail: 0 } }
  };
}

// Escreve na raiz do documento os campos usados pelo resto do app (tokens, combate, painel do mestre).
export function derivedFields(doc, comp) {
  const c = R.compute(doc.sheet, comp);
  const out = {
    race: c.subrace && c.race && !['humano-padrao'].includes(c.subrace.id) ? `${c.race.name} (${c.subrace.name.replace(/^Ancestral /, '')})` : c.race ? c.race.name : '',
    cls: c.cls ? (c.multi && c.multi.length ? [`${c.cls.name} ${c.clsLvl}${c.sub ? ` (${c.sub.name})` : ''}`, ...c.multi.map((m) => `${m.className} ${m.level}${m.sub ? ` (${m.sub.name})` : ''}`)].join(' / ') : c.cls.name + (c.sub ? ` — ${c.sub.name}` : '')) : '',
    level: c.level, ac: c.ac, maxHp: c.maxHp, initMod: c.initiative, passive: c.passive, speed: `${String(c.speed).replace('.', ',')} m`
  };
  // ficha ainda sem raça/classe (ex.: personagem cadastrado só com nome, raça, classe, CA e PV):
  // mantém os valores digitados em vez de trocar por "nível 1, CA 9, PV 7"
  const has = (k) => doc[k] != null && doc[k] !== '';
  if (!c.race && has('race')) delete out.race;
  // sub-raça ou subclasse de um conteúdo que não está instalado: o nome escrito na ficha continua
  const s = doc.sheet || {};
  if (s.subraceId && !c.subrace && has('race')) delete out.race;
  if (s.subclassId && !c.sub && has('cls')) delete out.cls;
  if (!c.cls) for (const k of ['cls', 'level', 'ac', 'maxHp', 'initMod', 'passive', 'speed']) if (has(k)) delete out[k];
  return out;
}

// Valores da ficha para mostrar e usar fora do editor (ficha rápida da mesa, descanso, dados de vida).
// Personagem cadastrado só pelos campos rápidos (sem classe na ficha, ex.: criado pelo Mestre com CA e PV):
// valem os números digitados, não os de uma ficha em branco (CA 9, PV 7, iniciativa -1, DV 1d8).
export function computeFor(doc, comp) {
  const c = R.compute((doc && doc.sheet) || {}, comp);
  if (c.cls || !doc) return c;
  const num = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  if (num(doc.maxHp) > 0) c.maxHp = num(doc.maxHp);
  if (num(doc.ac) != null) c.ac = num(doc.ac);
  if (num(doc.initMod) != null) c.initiative = num(doc.initMod);
  if (num(doc.passive) > 0) c.passive = num(doc.passive);
  if (num(doc.level) > 0) {
    c.level = Math.max(1, Math.min(20, Math.round(num(doc.level))));
    c.prof = R.profBonus(c.level);
  }
  const sp = String(doc.speed || '').match(/^\s*(\d+(?:[.,]\d+)?)\s*m?\s*$/i);
  if (sp) c.speed = Number(sp[1].replace(',', '.'));
  // dado de vida pelo nome da classe digitado (ex.: "Guerreiro" → d10)
  const cn = String(doc.cls || '').trim().toLowerCase();
  const cl = cn && (comp.classes || []).find((k) => k.name && cn.startsWith(k.name.toLowerCase()));
  if (cl && cl.hitDie) c.hitDie = cl.hitDie;
  c.legacy = true;
  return c;
}

export async function openSheetEditor(root, { doc, isGM = false, onSave, onClose, onRoll, onDelete, title, uploadImage } = {}) {
  const comp = await loadCompendium();
  doc = clone(doc || blankCharacter());
  doc.sheet = Object.assign(blankCharacter().sheet, doc.sheet || {});
  const s = doc.sheet;
  if (doc.hp == null) doc.hp = null;
  let tab = s.raceId && s.classId ? 'combat' : 'ident';
  let dirty = false;
  const roll = (expr, label) => (onRoll ? onRoll(expr, label) : toast(`${label}: ${expr}`));

  root.innerHTML = `<div class="sheet">
    <div class="sheet-head"></div>
    <nav class="sheet-tabs">${TABS.map(([id, label, ic]) => `<button data-tab="${id}">${icon(ic, 'sm')}<span>${label}</span></button>`).join('')}</nav>
    <div class="sheet-body"></div>
  </div>`;
  const head = root.querySelector('.sheet-head');
  let body = root.querySelector('.sheet-body');
  // personagem novo (sem raça/classe) abre no assistente de criação; os já feitos abrem na ficha
  let mode = s.raceId && s.classId ? 'sheet' : 'builder';
  let step = 'class';

  const C = () => R.compute(s, comp);
  const markDirty = () => {
    dirty = true;
    renderHead();
  };
  const set = (fn, rerender = true) => {
    fn();
    markDirty();
    if (rerender) renderBody();
  };
  // raças com bônus "+2/+1 ou +1/+1/+1": botões para escolher a forma
  const asiModeHTML = (race, subrace) => {
    const base = (subrace && subrace.asiChoice) || (race && race.asiChoice);
    if (!base || !base.alt) return '';
    const lab = (c) => (Array.isArray(c.amounts) ? c.amounts : Array(c.count).fill(c.amount || 1)).map((a) => '+' + a).join('/');
    const alt = s.asiMode === 'alt';
    return `<div class="sub-choice"><small>Forma do bônus de atributo</small><div class="chips"><button type="button" class="btn small ${alt ? 'ghost' : 'primary'}" data-asimode="">${lab(base)}</button><button type="button" class="btn small ${alt ? 'primary' : 'ghost'}" data-asimode="alt">${lab(base.alt)}</button></div></div>`;
  };
  // subir de nível: assistente com a classe (ou multiclasse) e tudo o que se ganha
  const levelUp = () => openLevelUp({
    s,
    comp,
    onApply: (n, info) => {
      set(() => {
        for (const k of Object.keys(s)) delete s[k];
        Object.assign(s, n);
        if (doc.hp != null) doc.hp = Number(doc.hp) + info.hpGain; // a vida atual sobe junto
      });
      renderAll();
      toast(`Subiu para ${info.label}! +${info.hpGain} PV`);
      if (onSave && doc.name) save();
    },
    onClose: () => renderAll()
  });

  async function save() {
    if (!doc.name || !doc.name.trim()) {
      tab = 'ident';
      renderAll();
      return toast('Dê um nome ao personagem', 'error');
    }
    Object.assign(doc, derivedFields(doc, comp));
    if (doc.hp == null || doc.hp === '') doc.hp = doc.maxHp;
    const r = await onSave(doc);
    if (r && r.item) {
      // mantém o mesmo objeto da ficha (a tela e os contadores usam esta referência)
      const fresh = r.item.sheet;
      Object.assign(doc, r.item);
      if (fresh && fresh !== s) {
        Object.keys(s).forEach((k) => delete s[k]);
        Object.assign(s, fresh);
      }
      doc.sheet = s;
    }
    dirty = false;
    renderHead();
    toast('Ficha salva');
  }

  function renderHead() {
    const c = C();
    const caster = c.spellcasting;
    // ficha antiga sem raça/classe: mostra a CA e os PV cadastrados
    const legacy = !c.cls;
    const ac = legacy && doc.ac != null && doc.ac !== '' ? doc.ac : c.ac;
    const mhp = legacy && Number(doc.maxHp) ? doc.maxHp : c.maxHp;
    const hp = doc.hp == null ? mhp : doc.hp;
    head.innerHTML = `
      ${avatarHTML(doc, 'sheet-av')}
      <div class="sheet-title"><b>${esc(doc.name || 'Novo personagem')}</b>
        <small>${esc([c.subrace ? c.subrace.name.replace(/^Ancestral /, 'Draconato ') : c.race && c.race.name, c.cls && `${c.cls.name} ${c.level}`, c.sub && c.sub.name].filter(Boolean).join(' • ') || [doc.race, doc.cls, doc.level ? 'nível ' + doc.level : ''].filter(Boolean).join(' • ') || 'Escolha raça e classe')}</small></div>
      <div class="sheet-stats">
        <span class="sst"><small>CA</small><b>${ac}</b></span>
        <span class="sst hp"><small>PV</small><b>${hp}/${mhp}</b></span>
        <button class="sst" data-roll="init" title="Rolar iniciativa"><small>Inic.</small><b>${sig(legacy && doc.initMod != null && doc.initMod !== '' ? Number(doc.initMod) : c.initiative)}</b></button>
        <span class="sst"><small>Desl.</small><b>${String(c.speed).replace('.', ',')}m</b></span>
        <span class="sst"><small>Prof.</small><b>${sig(c.prof)}</b></span>
        <span class="sst"><small>PP</small><b>${legacy && Number(doc.passive) ? doc.passive : c.passive}</b></span>
        ${caster ? `<span class="sst"><small>CD</small><b>${caster.dc}</b></span>` : ''}
      </div>
      <span class="spacer"></span>
      ${isGM ? sheetHideBtn() : ''}
      ${dirty ? '<span class="tag red">não salvo</span>' : ''}
      ${mode === 'builder' || !s.classId || C().level >= 20 ? '' : `<button class="btn small primary" data-act="levelup" title="Subir de nível: escolha a classe (ou multiclasse) e veja tudo o que ganha">${icon('chevron-up', 'sm')} Subir de nível</button>`}
      ${mode === 'builder' ? '' : `<button class="btn small" data-act="rest" title="Descansar (curto, longo ou completo)">${icon('moon', 'sm')} Descanso</button>`}
      ${doc.name ? `<button class="btn small" data-act="export" title="Baixar esta ficha (.json) para guardar ou levar para outra mesa">${icon('save', 'sm')}</button>` : ''}
      <button class="btn small ${mode === 'builder' ? '' : 'dark'}" data-act="mode" title="${mode === 'builder' ? 'Ver a ficha completa (abas)' : 'Abrir o assistente de criação, passo a passo'}">${icon(mode === 'builder' ? 'id-card' : 'sparkles', 'sm')} ${mode === 'builder' ? 'Ficha completa' : 'Assistente'}</button>
      ${onDelete && doc.id ? `<button class="btn small ghost" data-act="del" title="Excluir ficha">${icon('trash-2', 'sm')}</button>` : ''}
      <button class="btn primary" data-act="save">${icon('save', 'sm')} Salvar</button>
      ${onClose ? `<button class="btn ghost" data-act="close" title="Fechar">${icon('x', 'sm')}</button>` : ''}`;
    head.querySelector('[data-act=save]').onclick = save;
    head.querySelectorAll('[data-act=levelup]').forEach((b) => (b.onclick = levelUp));
    const ex = head.querySelector('[data-act=export]');
    if (ex) ex.onclick = async () => (await import('./char-import.js')).exportCharacter(Object.assign({}, doc, { sheet: s }));
    const rb = head.querySelector('[data-act=rest]');
    if (rb) rb.onclick = () => openRestMenu(rb, { doc, c: C(), apply: (fn) => {
      set(fn);
      if (onSave && doc.name) save();
    } });
    head.querySelector('[data-act=mode]').onclick = () => {
      mode = mode === 'builder' ? 'sheet' : 'builder';
      renderAll();
    };
    const cl = head.querySelector('[data-act=close]');
    if (cl) cl.onclick = async () => {
      if (dirty && !(await confirmDialog('Sair sem salvar as alterações da ficha?'))) return;
      onClose();
    };
    const del = head.querySelector('[data-act=del]');
    if (del) del.onclick = async () => {
      if (await confirmDialog(`Excluir a ficha de ${doc.name}? Isso não pode ser desfeito.`)) onDelete(doc);
    };
    head.querySelector('[data-roll=init]').onclick = () => roll(d20(legacy && doc.initMod != null && doc.initMod !== '' ? Number(doc.initMod) : c.initiative), 'Iniciativa');
  }

  function renderTabs() {
    const c = C();
    root.querySelector('.sheet-tabs').hidden = mode === 'builder';
    root.querySelectorAll('.sheet-tabs button').forEach((b) => {
      b.classList.toggle('on', b.dataset.tab === tab);
      b.hidden = b.dataset.tab === 'spells' && !c.spellcasting && !(c.cls && c.cls.spellcasting);
      b.onclick = () => {
        tab = b.dataset.tab;
        renderAll();
      };
    });
  }

  function renderAll() {
    renderHead();
    renderTabs();
    renderBody();
  }

  // ------- helpers de UI -------
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur ?? '') === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
  const featureList = (list) => list.map((f) => `<details class="feat-item"><summary><b>${esc(f.name)}</b>${f.level > 1 ? ` <small>${f.level}º nível</small>` : ''}</summary><p>${esc(f.desc || '')}</p></details>`).join('');

  function warnings(c) {
    const w = [];
    if (!s.raceId) w.push('Escolha uma raça');
    else if (c.race.subraces && c.race.subraces.length && !c.subrace) w.push('Escolha a sub-raça');
    if (!s.classId) w.push('Escolha uma classe');
    if (c.needsSubclass) w.push(`Escolha seu ${c.cls.subclassLabel || 'arquétipo'}`);
    if (!s.backgroundId) w.push('Escolha um antecedente');
    if (c.cls && (s.skills || []).length < c.cls.skills.choose) w.push(`Escolha ${c.cls.skills.choose - (s.skills || []).length} perícia(s) de classe`);
    const ac = R.raceAsiChoice(c.race, c.subrace, s);
    if (ac && (s.asiFree || []).length < ac.count) w.push(`Escolha ${ac.count} atributo(s) para o bônus racial`);
    c.asiSlots.forEach((l) => {
      if (!(s.asi || {})[l]) w.push(`Defina o incremento de atributo do ${l}º nível`);
    });
    return w;
  }

  // ------- abas -------
  function renderBody() {
    const c = C();
    renderTabs();
    if (mode === 'builder') return renderBuilder(c);
    const views = { ident, attr, skills, combat, feat, spells, bio };
    body.innerHTML = '';
    views[tab](c);
    // contadores de habilidades recarregáveis (aparecem em Combate e Características)
    bindCounters(body, restCounters(c, s), s, (fn) => set(fn), {
      // Forma Selvagem: a bolinha abre a escolha do animal; o uso só é gasto ao escolher
      onUse: (r) => {
        if (r.id !== 'forma-selvagem') return false;
        chooseWildShape(c).then((ws) => {
          if (!ws) return;
          set(() => {
            s.resUsed = Object.assign({}, s.resUsed || {}, { [r.id]: Math.min(r.max === Infinity ? 0 : r.max, (r.used || 0) + (r.max === Infinity ? 0 : 1)) });
            s.wildShape = ws;
          });
          toast(`Forma Selvagem: ${ws.name}. Salve a ficha para valer na mesa.`);
        });
        return true;
      }
    });
  }

  function ident(c) {
    const race = c.race;
    const subOpts = race && race.subraces ? race.subraces : [];
    const subclasses = c.cls ? comp.subclasses.filter((x) => x.classId === c.cls.id) : [];
    const rc = R.raceAsiChoice(race, c.subrace, s);
    const skillChoice = (c.subrace && c.subrace.skillChoice) || (race && race.skillChoice) || 0;
    const w = warnings(c);
    body.innerHTML = `
      ${w.length ? `<div class="sheet-warn">${icon('circle-alert', 'sm')} <span>${w.map((x) => `<button class="linkish" data-goto="${stepOfWarning(x)}" title="Resolver no assistente">${esc(x)}</button>`).join(' • ')}</span></div>` : ''}
      <div class="portrait-row">
        ${avatarHTML(doc, 'portrait-big')}
        <div class="portrait-info"><b>Arte do personagem</b><small class="muted">Aparece na ficha e no token da mesa. Ao escolher a imagem, você ajusta a parte que aparece no círculo do token.</small>
          <div class="row">${uploadImage ? `<label class="btn small primary">${icon('image-up', 'sm')} Escolher imagem<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-portrait hidden></label>` : ''}
          ${doc.portrait ? `<button class="btn small ghost" data-act="noportrait">${icon('x', 'sm')} Remover</button>` : ''}</div>
          ${doc.portrait ? `<label class="chk-inline" title="Para imagens PNG recortadas: o token mostra só a imagem, sem o círculo colorido"><input type="checkbox" data-token-clear ${doc.tokenClearBg ? 'checked' : ''}> Token com fundo transparente (só a imagem)</label>` : ''}</div>
      </div>
      <div class="sheet-grid">
        <label class="field"><span>Nome do personagem</span><input data-k="name" value="${esc(doc.name)}" maxlength="40"></label>
        <label class="field"><span>Jogador</span><input data-k="player" value="${esc(doc.player || '')}"></label>
        <div class="field sm"><span>Nível</span><div class="lvl-ctl"><input type="number" min="1" max="20" data-lvl value="${c.level}" title="Aumente para subir de nível (abre o assistente). Também há o botão Subir de nível no topo da ficha"></div>
          ${c.multi && c.multi.length ? `<small class="muted">${esc(c.cls ? c.cls.name : '')} ${c.clsLvl}${c.multi.map((m) => ` / ${esc(m.className)} ${m.level}`).join('')}</small>` : ''}</div>
        <div class="field sm"><span>Cor do token</span><div class="colors">${COLORS.map((col) => `<button class="sw ${doc.color === col ? 'on' : ''}" style="background:${col}" data-color="${col}"></button>`).join('')}<label class="sw sw-custom ${COLORS.includes(doc.color) ? '' : 'on'}" title="Escolher outra cor" style="${COLORS.includes(doc.color) ? '' : `background:${doc.color}`}"><input type="color" value="${/^#[0-9a-f]{6}$/i.test(doc.color || '') ? doc.color : '#888888'}" data-color-custom></label></div></div>
        <label class="field"><span>Tendência</span><select data-k="alignment">${ALIGN.map((a) => opt(a, a || '—', s.alignment)).join('')}</select></label>
      </div>
      <div class="pick-grid">
        <section class="pick"><h4>${icon('users', 'sm')} Raça</h4>
          <select data-k="raceId"><option value="">— escolha —</option>${comp.races.map((r) => opt(r.id, r.name, s.raceId)).join('')}${lostOpt(comp.races, s.raceId)}</select>
          ${subOpts.length ? `<select data-k="subraceId"><option value="">— ${race.id === 'draconato' ? 'ancestral dracônico' : 'sub-raça'} —</option>${subOpts.map((r) => opt(r.id, r.name, s.subraceId)).join('')}${lostOpt(subOpts, s.subraceId)}</select>` : ''}
          ${race ? `<p class="muted">${esc(race.summary || '')}</p><div class="chips">${chipsAsi(Object.assign({}, race.asi, c.subrace ? c.subrace.asi : {}))}<span class="tag">${esc(race.size)}</span><span class="tag">${String((c.subrace && c.subrace.speed) || race.speed).replace('.', ',')} m</span></div>` : ''}
          ${asiModeHTML(race, c.subrace)}${rc ? `<div class="sub-choice"><small>Bônus flexível: escolha ${rc.count} atributo(s) +${rc.amount}</small><div class="chips">${R.ABILITIES.filter((a) => !(rc.exclude || []).includes(a.key)).map((a) => `<label class="chk"><input type="checkbox" data-asifree="${a.key}" ${(s.asiFree || []).includes(a.key) ? 'checked' : ''}> ${a.short}</label>`).join('')}</div></div>` : ''}
          ${skillChoice ? `<div class="sub-choice"><small>Perícias raciais à escolha: ${skillChoice} (marque na aba Perícias)</small></div>` : ''}
          ${c.subrace && c.subrace.feat ? `<div class="sub-choice"><small>Talento racial</small><select data-k="raceFeatId"><option value="">— talento —</option>${comp.feats.map((f) => opt(f.id, f.name, s.raceFeatId)).join('')}</select>${featAbSelect(s.raceFeatId, 'raceFeatAb')}</div>` : ''}
        </section>
        <section class="pick"><h4>${icon('swords', 'sm')} Classe</h4>
          <select data-k="classId"><option value="">— escolha —</option>${comp.classes.map((x) => opt(x.id, x.name, s.classId)).join('')}${lostOpt(comp.classes, s.classId)}</select>
          ${c.cls ? `<div class="chips"><span class="tag">d${c.cls.hitDie} de vida</span><span class="tag">${esc(c.cls.primary)}</span><span class="tag">Resist.: ${c.cls.saves.map((k) => R.ABILITIES.find((a) => a.key === k).short).join(', ')}</span></div>
            <p class="muted small">${esc(c.cls.armor)} • ${esc(c.cls.weapons)}</p>
            ${subclasses.length ? `<label class="field"><span>${esc(c.cls.subclassLabel || 'Subclasse')} ${c.level < (c.cls.subclassLevel || 3) ? `(no ${c.cls.subclassLevel}º nível)` : ''}</span><select data-k="subclassId" ${c.level < (c.cls.subclassLevel || 3) ? 'disabled' : ''}><option value="">— escolha —</option>${subclasses.map((x) => opt(x.id, `${x.name}${x.source && x.pack !== 'srd' ? ` (${x.source})` : ''}`, s.subclassId)).join('')}${lostOpt(comp.subclasses, s.subclassId)}</select></label>` : ''}` : ''}
        </section>
        <section class="pick"><h4>${icon('scroll-text', 'sm')} Antecedente</h4>
          <select data-k="backgroundId"><option value="">— escolha —</option>${comp.backgrounds.map((x) => opt(x.id, x.name, s.backgroundId)).join('')}${lostOpt(comp.backgrounds, s.backgroundId)}</select>
          ${c.bg ? `<div class="chips">${c.bg.skills.map((k) => `<span class="tag">${esc(k)}</span>`).join('')}</div><p class="muted small">${esc([c.bg.tools, c.bg.languages && 'Idiomas: ' + c.bg.languages].filter(Boolean).join(' • '))}</p><p class="small"><b>${esc(c.bg.feature.name)}.</b> ${esc(c.bg.feature.desc)}</p>` : ''}
        </section>
      </div>
      ${race ? `<h4 class="sec">Traços de ${esc(race.name)}</h4><div class="feat-list">${featureList([...(race.traits || []), ...(c.subrace ? c.subrace.traits || [] : [])])}</div>` : ''}`;
    bindCommon();
    body.querySelectorAll('[data-goto]').forEach((b) => (b.onclick = () => {
      mode = 'builder';
      step = b.dataset.goto;
      renderAll();
    }));
    body.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => set(() => (doc.color = b.dataset.color))));
    const cc = body.querySelector('[data-color-custom]');
    if (cc) cc.onchange = () => set(() => (doc.color = cc.value));
    const pf = body.querySelector('[data-portrait]');
    if (pf) pf.onchange = async () => {
      const file = pf.files[0];
      if (!file) return;
      try {
        pf.value = '';
        const data = await cropImage(file, { size: 320, title: 'Ajustar arte do personagem' });
        if (!data) return;
        const url = await uploadImage(data);
        set(() => (doc.portrait = url));
        renderHead();
        toast('Arte atualizada — salve a ficha para aplicar no token');
      } catch (e) {
        toast(e.message || 'Falha ao enviar a imagem', 'error');
      }
    };
    const tc = body.querySelector('[data-token-clear]');
    if (tc) tc.onchange = () => set(() => (doc.tokenClearBg = tc.checked));
    const np = body.querySelector('[data-act=noportrait]');
    if (np) np.onclick = () => {
      set(() => (doc.portrait = null));
      renderHead();
    };
    body.querySelectorAll('[data-asimode]').forEach((b) => (b.onclick = () => set(() => {
      s.asiMode = b.dataset.asimode === 'alt' ? 'alt' : '';
      s.asiFree = [];
    })));
    body.querySelectorAll('[data-asifree]').forEach((b) => (b.onchange = () => set(() => {
      const k = b.dataset.asifree;
      const cnt = rc ? rc.count : 0;
      s.asiFree = (s.asiFree || []).filter((x) => x !== k);
      if (b.checked) s.asiFree.push(k);
      s.asiFree = s.asiFree.slice(-cnt);
    })));
  }

  // ================= Assistente de criação (passo a passo, com cartões) =================
  function stepOfWarning(w) {
    if (/raça|sub-raça|bônus racial/i.test(w)) return 'race';
    if (/perícia/i.test(w)) return 'skills';
    if (/antecedente/i.test(w)) return 'bg';
    if (/incremento/i.test(w)) return 'attr';
    return 'class';
  }
  function builderSteps(c) {
    const rc = R.raceAsiChoice(c.race, c.subrace, s);
    const m = s.abilityMethod || 'padrao';
    const attrDone = m === 'manual' || (m === 'compra' ? R.ABILITIES.reduce((n, a) => n + (R.POINT_COST[s.base[a.key]] ?? 0), 0) <= R.POINT_BUDGET : Object.keys(s.standard || {}).length >= 6);
    const caster = c.spellcasting || (c.cls && c.cls.spellcasting);
    return [
      { id: 'class', label: 'Classe', icon: 'swords', done: !!s.classId && !c.needsSubclass },
      { id: 'race', label: 'Raça', icon: 'users', done: !!s.raceId && !(c.race && c.race.subraces && c.race.subraces.length && !c.subrace) && !(rc && (s.asiFree || []).length < rc.count) },
      { id: 'bg', label: 'Antecedente', icon: 'scroll-text', done: !!s.backgroundId },
      { id: 'attr', label: 'Atributos', icon: 'dices', done: attrDone && c.asiSlots.every((l) => (s.asi || {})[l]) },
      { id: 'skills', label: 'Perícias', icon: 'list', done: !!c.cls && (s.skills || []).length >= c.cls.skills.choose },
      ...(caster ? [{ id: 'spells', label: 'Magias', icon: 'sparkles', done: true }] : []),
      { id: 'details', label: 'Detalhes', icon: 'user', done: !!(doc.name && doc.name.trim()) },
      { id: 'summary', label: 'Resumo', icon: 'check', done: false }
    ];
  }

  function renderBuilder(c) {
    const steps = builderSteps(c);
    if (!steps.some((x) => x.id === step)) step = 'class';
    const i = steps.findIndex((x) => x.id === step);
    const next = steps[i + 1];
    const prev = steps[i - 1];
    body.innerHTML = `<div class="bld">
      <ol class="bld-steps">${steps.map((x, k) => `<li><button class="${x.id === step ? 'on' : ''} ${x.done ? 'done' : ''}" data-step="${x.id}"><span class="bld-n">${x.done ? icon('check', 'sm') : k + 1}</span><span>${x.label}</span></button></li>`).join('')}</ol>
      <div class="bld-main"></div>
      <div class="bld-nav">${prev ? `<button class="btn ghost" data-nav="${prev.id}">${icon('chevron-left', 'sm')} ${esc(prev.label)}</button>` : ''}<span class="spacer"></span>
        ${next ? `<button class="btn primary" data-nav="${next.id}">Próximo: ${esc(next.label)} ${icon('chevron-right', 'sm')}</button>` : `<button class="btn primary" data-act="finish">${icon('check', 'sm')} Concluir personagem</button>`}</div>
    </div>`;
    const outer = body;
    body = outer.querySelector('.bld-main');
    try {
      ({ class: bClass, race: bRace, bg: bBg, attr: bAttr, skills: bSkills, spells: bSpells, details: bDetails, summary: bSummary })[step](c);
    } finally {
      body = outer;
    }
    outer.querySelectorAll('[data-step],[data-nav]').forEach((b) => (b.onclick = () => {
      step = b.dataset.step || b.dataset.nav;
      renderBody();
      root.querySelector('.bld-main')?.scrollIntoView({ block: 'start' });
    }));
    const fin = outer.querySelector('[data-act=finish]');
    if (fin) fin.onclick = finish;
  }

  async function finish() {
    if (!doc.name || !doc.name.trim()) {
      step = 'details';
      renderBody();
      return toast('Dê um nome ao personagem', 'error');
    }
    mode = 'sheet';
    tab = 'combat';
    renderAll();
    if (onSave) await save();
  }

  const intro = (title, text) => `<div class="bld-intro"><h3>${title}</h3><p>${text}</p></div>`;
  // cartões clicáveis: data-pick = campo da ficha, data-v = valor
  function bindPicks() {
    body.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.pick;
      if ((s[k] || '') === b.dataset.v) return; // já escolhido: não apaga as escolhas feitas
      set(() => applyKey(k, b.dataset.v));
      // raça com sub-raças: leva a pessoa direto para a escolha da sub-raça
      if (k === 'raceId') setTimeout(() => {
        const sp = body.querySelector('.bld-subpick.need');
        if (sp) sp.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }));
  }

  function bClass(c) {
    const subclasses = c.cls ? comp.subclasses.filter((x) => x.classId === c.cls.id) : [];
    const canSub = c.cls && c.level >= (c.cls.subclassLevel || 3);
    body.innerHTML = `${intro('Escolha a classe', 'A classe é o que seu personagem faz na aventura: como luta, que magias usa e no que é bom. Não sabe qual? As marcadas como <b>Fácil</b> são ótimas para começar.')}
      <div class="bld-level"><label>Nível inicial <input type="number" min="1" max="20" data-k="level" value="${c.level}"></label><small class="muted">Na maioria das campanhas começa no 1º.</small></div>
      <div class="bld-cards">${comp.classes.map((x) => {
        const info = CLASS_INFO[x.id] || (comp.classInfo || {})[x.id] || ['', ''];
        return `<button class="bld-card ${s.classId === x.id ? 'on' : ''}" data-pick="classId" data-v="${esc(x.id)}">
          <b>${esc(x.name)}</b><small>${esc(info[0])}</small>
          <span class="bld-tags"><span>d${x.hitDie} de vida</span><span>${esc(x.primary)}</span>${info[1] ? `<span class="diff diff-${info[1] === 'Fácil' ? 'e' : info[1] === 'Médio' ? 'm' : 'h'}">${info[1]}</span>` : ''}</span></button>`;
      }).join('')}</div>
      ${c.cls ? `<section class="bld-detail"><h4>${esc(c.cls.name)}</h4>
        <div class="chips"><span class="tag">d${c.cls.hitDie} de vida</span><span class="tag">Atributo principal: ${esc(c.cls.primary)}</span><span class="tag">Resistências: ${c.cls.saves.map((k) => R.ABILITIES.find((a) => a.key === k).name).join(', ')}</span></div>
        <p class="small"><b>Armaduras:</b> ${esc(c.cls.armor || '—')} • <b>Armas:</b> ${esc(c.cls.weapons || '—')}${c.cls.tools ? ` • <b>Ferramentas:</b> ${esc(c.cls.tools)}` : ''}</p>
        <p class="small"><b>Perícias:</b> escolha ${c.cls.skills.choose} entre ${esc(c.cls.skills.from.join(', '))}.</p>
        ${c.cls.equipment ? `<p class="small"><b>Equipamento inicial:</b> ${esc(c.cls.equipment)}</p>` : ''}
        ${subclasses.length ? `<div class="bld-sub"><b>${esc(c.cls.subclassLabel || 'Subclasse')}</b> ${canSub ? '' : `<small class="muted">— escolhida no ${c.cls.subclassLevel || 3}º nível</small>`}
          ${canSub ? `<div class="bld-chips">${subclasses.map((x) => `<button class="bld-chip ${s.subclassId === x.id ? 'on' : ''}" data-pick="subclassId" data-v="${esc(x.id)}">${esc(x.name)}${x.source && x.pack !== 'srd' ? ` <small>${esc(x.source)}</small>` : ''}</button>`).join('')}</div>` : ''}</div>` : ''}
        <h5>Características até o ${c.level}º nível</h5><div class="feat-list">${featureList((c.cls.features || []).filter((f) => (f.level || 1) <= c.level))}</div>
      </section>` : ''}`;
    bindCommon();
    bindPicks();
  }

  // nome curto da sub-raça (sem repetir o nome da raça) e o rótulo do grupo
  function subShort(race, sr) {
    let n = String(sr.name || '');
    n = n.replace(/^Ancestral\s+/i, ''); // draconatos: "Ancestral Negro" → "Negro"
    n = n.replace(new RegExp('^' + String(race.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '').replace(/^\((.+)\)$/, '$1');
    return n || sr.name;
  }
  function subLabel(race, plural) {
    if (race.id === 'draconato') return plural ? 'ancestrais' : 'ancestral';
    if (race.id === 'linhagem-personalizada') return plural ? 'variações' : 'variação';
    return plural ? 'sub-raças' : 'sub-raça';
  }

  function bRace(c) {
    const race = c.race;
    const rc = R.raceAsiChoice(race, c.subrace, s);
    const skillChoice = (c.subrace && c.subrace.skillChoice) || (race && race.skillChoice) || 0;
    body.innerHTML = `${intro('Escolha a raça', 'A raça (ou espécie) dá bônus de atributo, deslocamento, sentidos e traços especiais, como visão no escuro ou resistências.')}
      <div class="bld-cards">${comp.races.map((x) => `<button class="bld-card ${s.raceId === x.id ? 'on' : ''}" data-pick="raceId" data-v="${esc(x.id)}">
          <b>${esc(x.name)}</b>${x.source && x.pack !== 'srd' ? `<small class="bld-src">${esc(x.source)}</small>` : ''}<small>${esc(x.summary || '')}</small>
          ${(x.subraces || []).length ? (() => {
            // resumido: até 3 nomes curtos e "+N"; a lista inteira fica no balão ao passar o mouse
            const names = x.subraces.map((y) => subShort(x, y));
            const shown = names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '');
            return `<span class="bld-subs" title="${esc(names.join(', '))}">${icon('git-branch', 'sm')}<span>${x.subraces.length} ${subLabel(x, true)}: ${esc(shown)}</span></span>`;
          })() : ''}
          <span class="bld-tags">${chipsAsi(x.asi)}${x.asiChoice ? `<span>${x.asiChoice.amounts ? x.asiChoice.amounts.map((a) => '+' + a).join('/') : '+' + x.asiChoice.amount}${x.asiChoice.alt ? ' ou +1/+1/+1' : ''} à escolha</span>` : ''}<span>${esc(x.size || '')}</span><span>${String(x.speed).replace('.', ',')} m</span></span></button>`).join('')}</div>
      ${race && race.subraces && race.subraces.length ? `<section class="bld-subpick ${c.subrace ? '' : 'need'}">
          <div class="bld-subpick-head"><b>${icon('git-branch', 'sm')} Escolha ${race.id === 'draconato' ? 'o ancestral dracônico' : race.id === 'linhagem-personalizada' ? 'o traço variável' : 'a sub-raça'} de ${esc(race.name)}</b>${c.subrace ? `<span class="tag on">${icon('check', 'sm')} ${esc(subShort(race, c.subrace))}</span>` : '<span class="bld-need">falta escolher</span>'}</div>
          <div class="bld-cards sm">${race.subraces.map((x) => `<button class="bld-card bld-subcard ${s.subraceId === x.id ? 'on' : ''}" data-pick="subraceId" data-v="${esc(x.id)}">
              <b>${esc(subShort(race, x))}</b><small>${esc((x.traits || []).map((tr) => tr.name).filter((n) => !/^Aumento no Valor/.test(n)).join(' • ') || '—')}</small>
              <span class="bld-tags">${chipsAsi(x.asi)}${x.asiChoice ? `<span>${x.asiChoice.amounts ? x.asiChoice.amounts.map((a) => '+' + a).join('/') : '+' + x.asiChoice.amount}${x.asiChoice.alt ? ' ou +1/+1/+1' : ''} à escolha</span>` : ''}${x.feat ? '<span>talento</span>' : ''}${x.skillChoice ? `<span>+${x.skillChoice} perícia</span>` : ''}${x.speed ? `<span>${String(x.speed).replace('.', ',')} m</span>` : ''}</span></button>`).join('')}</div>
        </section>` : ''}
      ${race ? `<section class="bld-detail"><h4>${esc(race.name)}${c.subrace ? ` <small class="muted">• ${esc(subShort(race, c.subrace))}</small>` : ''}</h4>
        <div class="chips">${chipsAsi(Object.assign({}, race.asi, c.subrace ? c.subrace.asi : {}))}<span class="tag">${esc(race.size)}</span><span class="tag">${String((c.subrace && c.subrace.speed) || race.speed).replace('.', ',')} m</span>${race.languages ? `<span class="tag">Idiomas: ${esc(race.languages)}</span>` : ''}</div>
        ${asiModeHTML(race, c.subrace)}${rc ? `<div class="sub-choice"><small>Bônus flexível: ${Array.isArray(rc.amounts) ? `marque ${rc.count} atributos: o 1º marcado recebe +${rc.amounts[0]} e o 2º +${rc.amounts[1]}${(s.asiFree || []).length ? ` (agora: ${(s.asiFree || []).map((k, i) => `${k.toUpperCase()} +${rc.amounts[i]}`).join(', ')})` : ''}` : `escolha ${rc.count} atributo(s) para +${rc.amount}`}</small><div class="chips">${R.ABILITIES.filter((a) => !(rc.exclude || []).includes(a.key)).map((a) => `<label class="chk"><input type="checkbox" data-asifree="${a.key}" ${(s.asiFree || []).includes(a.key) ? 'checked' : ''}> ${a.name}</label>`).join('')}</div></div>` : ''}
        ${skillChoice ? `<div class="sub-choice"><small>Perícias raciais à escolha: ${skillChoice} (no passo Perícias)</small></div>` : ''}
        ${c.subrace && c.subrace.feat ? `<div class="sub-choice"><small>Talento racial</small><select data-k="raceFeatId"><option value="">— talento —</option>${comp.feats.map((f) => opt(f.id, f.name, s.raceFeatId)).join('')}</select>${featAbSelect(s.raceFeatId, 'raceFeatAb')}</div>` : ''}
        <h5>Traços</h5><div class="feat-list">${featureList([...(race.traits || []), ...(c.subrace ? c.subrace.traits || [] : [])])}</div>
      </section>` : ''}`;
    bindCommon();
    bindPicks();
    body.querySelectorAll('[data-asimode]').forEach((b) => (b.onclick = () => set(() => {
      s.asiMode = b.dataset.asimode === 'alt' ? 'alt' : '';
      s.asiFree = [];
    })));
    body.querySelectorAll('[data-asifree]').forEach((b) => (b.onchange = () => set(() => {
      const k = b.dataset.asifree;
      s.asiFree = (s.asiFree || []).filter((x) => x !== k);
      if (b.checked) s.asiFree.push(k);
      s.asiFree = s.asiFree.slice(-(rc ? rc.count : 0));
    })));
  }

  function bBg(c) {
    body.innerHTML = `${intro('Escolha o antecedente', 'O antecedente é o que seu personagem fazia antes de se aventurar. Dá duas perícias, ferramentas ou idiomas e uma característica especial.')}
      <div class="bld-cards sm">${comp.backgrounds.map((x) => `<button class="bld-card ${s.backgroundId === x.id ? 'on' : ''}" data-pick="backgroundId" data-v="${esc(x.id)}">
          <b>${esc(x.name)}</b><span class="bld-tags">${(x.skills || []).map((k) => `<span>${esc(k)}</span>`).join('')}</span></button>`).join('')}</div>
      ${c.bg ? `<section class="bld-detail"><h4>${esc(c.bg.name)}</h4>
        <div class="chips">${c.bg.skills.map((k) => `<span class="tag">${esc(k)}</span>`).join('')}</div>
        <p class="small">${esc([c.bg.tools && 'Ferramentas: ' + c.bg.tools, c.bg.languages && 'Idiomas: ' + c.bg.languages].filter(Boolean).join(' • '))}</p>
        ${c.bg.equipment ? `<p class="small"><b>Equipamento:</b> ${esc(c.bg.equipment)}</p>` : ''}
        <p class="small"><b>${esc(c.bg.feature.name)}.</b> ${esc(c.bg.feature.desc)}</p></section>` : ''}`;
    bindPicks();
  }

  // prioridade dos atributos para a sugestão: principal(is) da classe, depois Constituição e Destreza
  function suggestOrder(c) {
    const prim = c.cls ? String(c.cls.primary).toLowerCase().split(/\s+(?:e|ou)\s+|,\s*/).map((w) => AB_BY_NAME[w.trim()]).filter(Boolean) : [];
    const order = [...new Set([...prim, 'con', 'des', 'sab', 'car', 'int', 'for'])];
    return order;
  }
  function suggest(c) {
    const order = suggestOrder(c);
    const m = s.abilityMethod || 'padrao';
    if (m === 'manual') return;
    if (m === 'compra') {
      const vals = [15, 14, 13, 12, 10, 8];
      order.forEach((k, i) => (s.base[k] = vals[i]));
      return;
    }
    const pool = m === 'padrao' ? R.STANDARD_ARRAY : s.rolls || [];
    if (!pool.length) return toast('Role os dados primeiro');
    const idx = pool.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    s.standard = {};
    order.forEach((k, i) => idx[i] != null && (s.standard[k] = idx[i]));
    applyAssigned();
  }
  // cartão em destaque do assistente: mostra a ordem dos atributos da classe e distribui os valores num clique
  function suggestCard(c, order) {
    if (!c.cls) return `<div class="bld-suggest off">${icon('sparkles')}<div class="bs-txt"><b>Distribuição automática</b><span>Escolha a classe primeiro: aí dá para distribuir os valores do jeito que ela precisa.</span></div></div>`;
    const chips = order.slice(0, 3).map((k, i) => `<span class="bs-chip"><i>${i + 1}</i>${R.ABILITIES.find((a) => a.key === k).name}</span>`).join('<span class="bs-arrow">›</span>');
    return `<div class="bld-suggest">${icon('sparkles')}<div class="bs-txt"><b>Não sabe onde pôr cada valor?</b><span>Para ${esc(c.cls.name)}, os maiores valores vão nesta ordem:</span><div class="bs-chips">${chips}</div></div>
      <button type="button" class="btn primary" data-act="suggest">${icon('sparkles', 'sm')} Distribuir para ${esc(c.cls.name)}</button></div>`;
  }
  function bAttr(c) {
    const order = suggestOrder(c);
    const names = order.slice(0, 2).map((k) => R.ABILITIES.find((a) => a.key === k).name);
    const tip = c.cls ? `Para ${esc(c.cls.name)}, coloque os maiores valores em <b>${names.join('</b> e <b>')}</b>.` : 'Escolha a classe primeiro para receber uma sugestão.';
    const wrap = document.createElement('div');
    body.innerHTML = `${intro('Defina os atributos', `Os seis atributos medem força, agilidade, vigor, intelecto, percepção e presença. ${tip}`)}
      ${(s.abilityMethod || 'padrao') !== 'manual' ? suggestCard(c, order) : ''}<div class="bld-attr"></div>`;
    const inner = body.querySelector('.bld-attr');
    const outer = body;
    body = inner;
    try {
      attr(c);
    } finally {
      body = outer;
    }
    const sg = body.querySelector('[data-act=suggest]');
    if (sg) sg.onclick = () => {
      set(() => suggest(c));
      const m = s.abilityMethod || 'padrao';
      if (m === 'padrao' || m === 'compra' || (s.rolls || []).length) toast(`Valores distribuídos para ${c.cls ? c.cls.name : 'a classe'}: os maiores foram para ${order.slice(0, 2).map((k) => R.ABILITIES.find((a) => a.key === k).name).join(' e ')}`);
    };
    void wrap;
  }

  function bSkills(c) {
    const outer = body;
    body.innerHTML = `${intro('Escolha as perícias', c.cls ? `Marque <b>${c.cls.skills.choose}</b> perícia(s) na coluna <b>Classe</b>. As do antecedente e da raça já vêm marcadas como <b>auto</b>.` : 'Escolha a classe primeiro.')}<div class="bld-inner"></div>`;
    body = outer.querySelector('.bld-inner');
    try {
      skills(c);
    } finally {
      body = outer;
    }
  }

  function bSpells(c) {
    const outer = body;
    body.innerHTML = `${intro('Escolha as magias', 'Seu personagem conjura magias. Escolha os truques e as magias conhecidas ou preparadas; dá para trocar depois na aba Magias da ficha.')}<div class="bld-inner"></div>`;
    body = outer.querySelector('.bld-inner');
    try {
      spells(c);
    } finally {
      body = outer;
    }
  }

  function bDetails(c) {
    body.innerHTML = `${intro('Dê vida ao personagem', 'Nome, arte e cor do token. A arte aparece na ficha e no token da mesa virtual.')}
      <div class="portrait-row">
        ${avatarHTML(doc, 'portrait-big')}
        <div class="portrait-info"><b>Arte do personagem</b><small class="muted">Ao escolher a imagem, você ajusta a parte que aparece no círculo do token.</small>
          <div class="row">${uploadImage ? `<label class="btn small primary">${icon('image-up', 'sm')} Escolher imagem<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-portrait hidden></label>` : ''}
          ${doc.portrait ? `<button class="btn small ghost" data-act="noportrait">${icon('x', 'sm')} Remover</button>` : ''}</div>
          ${doc.portrait ? `<label class="chk-inline"><input type="checkbox" data-token-clear ${doc.tokenClearBg ? 'checked' : ''}> Token com fundo transparente (só a imagem)</label>` : ''}</div>
      </div>
      <div class="sheet-grid">
        <label class="field"><span>Nome do personagem *</span><input data-k="name" value="${esc(doc.name)}" maxlength="40" placeholder="Como os outros vão chamá-lo"></label>
        <label class="field"><span>Jogador</span><input data-k="player" value="${esc(doc.player || '')}"></label>
        <label class="field"><span>Tendência</span><select data-k="alignment">${ALIGN.map((a) => opt(a, a || '—', s.alignment)).join('')}</select></label>
        <div class="field"><span>Cor do token</span><div class="colors">${COLORS.map((col) => `<button class="sw ${doc.color === col ? 'on' : ''}" style="background:${col}" data-color="${col}"></button>`).join('')}<label class="sw sw-custom ${COLORS.includes(doc.color) ? '' : 'on'}" title="Escolher outra cor" style="${COLORS.includes(doc.color) ? '' : `background:${doc.color}`}"><input type="color" value="${/^#[0-9a-f]{6}$/i.test(doc.color || '') ? doc.color : '#888888'}" data-color-custom></label></div></div>
      </div>`;
    bindCommon();
    body.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => set(() => (doc.color = b.dataset.color))));
    const cc = body.querySelector('[data-color-custom]');
    if (cc) cc.onchange = () => set(() => (doc.color = cc.value));
    const pf = body.querySelector('[data-portrait]');
    if (pf) pf.onchange = async () => {
      const file = pf.files[0];
      if (!file) return;
      try {
        pf.value = '';
        const data = await cropImage(file, { size: 320, title: 'Ajustar arte do personagem' });
        if (!data) return;
        const url = await uploadImage(data);
        set(() => (doc.portrait = url));
        renderHead();
      } catch (e) {
        toast(e.message || 'Falha ao enviar a imagem', 'error');
      }
    };
    const tc = body.querySelector('[data-token-clear]');
    if (tc) tc.onchange = () => set(() => (doc.tokenClearBg = tc.checked));
    const np = body.querySelector('[data-act=noportrait]');
    if (np) np.onclick = () => {
      set(() => (doc.portrait = null));
      renderHead();
    };
  }

  function bSummary(c) {
    const w = warnings(c);
    if (!doc.name || !doc.name.trim()) w.unshift('Dê um nome ao personagem');
    const hp = c.maxHp;
    body.innerHTML = `${intro(esc(doc.name || 'Seu personagem'), esc([c.subrace ? c.subrace.name : c.race && c.race.name, c.cls && `${c.cls.name} ${c.level}`, c.sub && c.sub.name, c.bg && c.bg.name].filter(Boolean).join(' • ') || 'Ainda faltam escolhas'))}
      ${w.length ? `<div class="bld-todo"><b>${icon('circle-alert', 'sm')} Falta resolver</b>${w.map((x) => `<button class="linkish" data-goto="${x === 'Dê um nome ao personagem' ? 'details' : stepOfWarning(x)}">${esc(x)} ${icon('chevron-right', 'sm')}</button>`).join('')}</div>` : `<div class="bld-ok">${icon('check', 'sm')} Tudo pronto! Clique em <b>Concluir personagem</b> para salvar e abrir a ficha.</div>`}
      <div class="bld-sum">
        <div class="bld-stat"><small>CA</small><b>${c.ac}</b></div><div class="bld-stat"><small>PV</small><b>${hp}</b></div><div class="bld-stat"><small>Iniciativa</small><b>${sig(c.initiative)}</b></div>
        <div class="bld-stat"><small>Deslocamento</small><b>${String(c.speed).replace('.', ',')} m</b></div><div class="bld-stat"><small>Proficiência</small><b>${sig(c.prof)}</b></div><div class="bld-stat"><small>Percepção passiva</small><b>${c.passive}</b></div>
      </div>
      <div class="ab-cards">${R.ABILITIES.map((a) => `<div class="ab-card"><small>${a.name}</small><b>${sig(c.mods[a.key])}</b><span>${c.scores[a.key]}</span></div>`).join('')}</div>
      <div class="two-col">
        <section><h4 class="sec">Proficiências</h4><p class="small"><b>Resistências:</b> ${c.saves.filter((x) => x.prof).map((x) => x.name).join(', ') || '—'}</p><p class="small"><b>Perícias:</b> ${c.skills.filter((x) => x.prof).map((x) => x.name).join(', ') || '—'}</p></section>
        <section><h4 class="sec">Características</h4><p class="small">${[...(c.race ? (c.race.traits || []).map((x) => x.name) : []), ...(c.cls ? (c.cls.features || []).filter((f) => (f.level || 1) <= c.level).map((f) => f.name) : [])].map(esc).join(', ') || '—'}</p></section>
      </div>`;
    body.querySelectorAll('[data-goto]').forEach((b) => (b.onclick = () => {
      step = b.dataset.goto;
      renderBody();
    }));
  }

  function chipsAsi(asi) {
    return Object.entries(asi || {}).filter(([, v]) => v).map(([k, v]) => `<span class="tag red">${R.ABILITIES.find((a) => a.key === k).short} +${v}</span>`).join('');
  }
  function featAbSelect(featId, key) {
    const f = comp.feats.find((x) => x.id === featId);
    if (!f || !f.asiOptions) return '';
    return `<select data-k="${key}"><option value="">— atributo +1 —</option>${f.asiOptions.map((k) => opt(k, R.ABILITIES.find((a) => a.key === k).name, s[key])).join('')}</select>`;
  }

  function attr(c) {
    const m = s.abilityMethod || 'padrao';
    let tool = '';
    if (m === 'padrao' || m === 'rolagem') {
      const pool = m === 'padrao' ? R.STANDARD_ARRAY : s.rolls || [];
      const used = Object.values(s.standard || {});
      tool = `${m === 'rolagem' ? `<div class="row" style="margin-bottom:8px"><button class="btn dark" data-act="roll4d6">${icon('dices', 'sm')} Rolar 4d6 ×6 (descarta o menor)</button>${pool.length ? `<span class="muted">Resultados: <b>${pool.join(', ')}</b></span>` : ''}</div>` : ''}
        <p class="muted small">Atribua cada valor a um atributo (${pool.join(', ') || 'role primeiro'}).</p>`;
      tool += `<div class="assign">${R.ABILITIES.map((a) => {
        const cur = (s.standard || {})[a.key];
        return `<label class="field sm"><span>${a.name}</span><select data-assign="${a.key}"><option value="">—</option>${pool.map((v, i) => `<option value="${i}" ${String(cur) === String(i) ? 'selected' : ''} ${used.includes(i) && String(cur) !== String(i) ? 'disabled' : ''}>${v}</option>`).join('')}</select></label>`;
      }).join('')}</div>`;
    } else if (m === 'compra') {
      const spent = R.ABILITIES.reduce((sum, a) => sum + (R.POINT_COST[s.base[a.key]] ?? 0), 0);
      tool = `<p class="muted small">27 pontos para distribuir (valores de 8 a 15). Restantes: <b class="${spent > R.POINT_BUDGET ? 'bad' : ''}">${R.POINT_BUDGET - spent}</b></p>
        <div class="assign">${R.ABILITIES.map((a) => `<div class="field sm"><span>${a.name}</span><div class="stepper"><button data-step="${a.key}" data-d="-1">−</button><b>${s.base[a.key]}</b><button data-step="${a.key}" data-d="1">+</button></div></div>`).join('')}</div>`;
    } else {
      tool = `<div class="assign">${R.ABILITIES.map((a) => `<label class="field sm"><span>${a.name}</span><input type="number" min="1" max="30" data-base="${a.key}" value="${s.base[a.key]}"></label>`).join('')}</div>`;
    }
    body.innerHTML = `
      <div class="row wrap"><label class="field"><span>Método</span><select data-k="abilityMethod">${opt('padrao', 'Conjunto padrão (15, 14, 13, 12, 10, 8)', m)}${opt('compra', 'Compra de pontos (27)', m)}${opt('rolagem', 'Rolagem (4d6, descarta o menor)', m)}${opt('manual', 'Manual', m)}</select></label></div>
      ${tool}
      <div class="ab-cards">${R.ABILITIES.map((a) => `<button class="ab-card" data-rollab="${a.key}" title="Rolar teste de ${a.name}">
          <small>${a.name}</small><b>${sig(c.mods[a.key])}</b><span>${c.scores[a.key]}</span>
          <em>base ${s.base[a.key]}${c.bonus[a.key] ? ` ${sig(c.bonus[a.key])}` : ''}</em></button>`).join('')}</div>
      ${c.asiSlots.length || (c.asiMulti || []).length ? `<h4 class="sec">Incrementos no Valor de Habilidade</h4><p class="muted small">Em cada nível: +2 em um atributo, +1 em dois atributos, ou um talento.</p>
        <div class="asi-list">${c.asiSlots.map((l) => asiRow(l)).join('')}${(c.asiMulti || []).map((x) => asiRow(x.key, `${x.className} ${x.level}`)).join('')}</div>` : ''}`;
    bindCommon();
    body.querySelectorAll('[data-assign]').forEach((sel) => (sel.onchange = () => set(() => {
      s.standard = s.standard || {};
      if (sel.value === '') delete s.standard[sel.dataset.assign];
      else s.standard[sel.dataset.assign] = Number(sel.value);
      applyAssigned();
    })));
    body.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => set(() => {
      const k = b.dataset.step;
      s.base[k] = Math.max(8, Math.min(15, s.base[k] + Number(b.dataset.d)));
    })));
    body.querySelectorAll('[data-base]').forEach((i) => (i.onchange = () => set(() => (s.base[i.dataset.base] = Number(i.value) || 10))));
    body.querySelectorAll('[data-rollab]').forEach((b) => (b.onclick = () => {
      const a = R.ABILITIES.find((x) => x.key === b.dataset.rollab);
      roll(d20(c.mods[a.key]), `Teste de ${a.name}`);
    }));
    const r4 = body.querySelector('[data-act=roll4d6]');
    if (r4) r4.onclick = () => set(() => {
      s.rolls = Array.from({ length: 6 }, () => window.Dice.roll('4d6dl1').total).sort((a, b) => b - a);
      s.standard = {};
      applyAssigned();
    });
    body.querySelectorAll('[data-asi]').forEach((el) => (el.onchange = () => set(() => {
      const l = el.dataset.asi;
      s.asi = s.asi || {};
      const cur = s.asi[l] || {};
      cur[el.dataset.f] = el.value;
      if (el.dataset.f === 'type') Object.keys(cur).forEach((k) => k !== 'type' && delete cur[k]);
      s.asi[l] = cur.type ? cur : undefined;
      if (!cur.type) delete s.asi[l];
    })));
  }

  function applyAssigned() {
    const pool = s.abilityMethod === 'padrao' ? R.STANDARD_ARRAY : s.rolls || [];
    R.ABILITIES.forEach((a) => {
      const i = (s.standard || {})[a.key];
      s.base[a.key] = i == null || pool[i] == null ? 8 : pool[i];
    });
  }

  function asiRow(l, label) {
    const cur = (s.asi || {})[l] || {};
    const selAb = (f, v) => `<select data-asi="${l}" data-f="${f}"><option value="">—</option>${R.ABILITIES.map((a) => opt(a.key, a.name, v)).join('')}</select>`;
    let extra = '';
    if (cur.type === 'asi') extra = `${selAb('a', cur.a)} <small>e</small> ${selAb('b', cur.b)} <small class="muted">(mesmo atributo ou vazio = +2)</small>`;
    if (cur.type === 'feat') {
      const f = comp.feats.find((x) => x.id === cur.featId);
      extra = `<select data-asi="${l}" data-f="featId"><option value="">— talento —</option>${comp.feats.map((x) => opt(x.id, x.name, cur.featId)).join('')}</select>
        ${f && f.asiOptions ? `<select data-asi="${l}" data-f="featAb"><option value="">— atributo +1 —</option>${f.asiOptions.map((k) => opt(k, R.ABILITIES.find((a) => a.key === k).name, cur.featAb)).join('')}</select>` : ''}
        ${f ? `<p class="small muted">${f.prereq ? `<b>Pré-requisito:</b> ${esc(f.prereq)}. ` : ''}${esc(f.desc)}</p>` : ''}`;
    }
    return `<div class="asi-row"><b>${label ? esc(label) : `${l}º nível`}</b><select data-asi="${l}" data-f="type">${opt('', '— escolher —', cur.type)}${opt('asi', 'Aumentar atributos', cur.type)}${opt('feat', 'Talento', cur.type)}</select>${extra}</div>`;
  }

  function skills(c) {
    const cls = c.cls;
    const fromClass = cls ? cls.skills.from : [];
    const auto = new Set([...(c.bg ? c.bg.skills : []), ...(c.race ? c.race.skills || [] : []), ...(c.subrace ? c.subrace.skills || [] : [])]);
    const extraCount = (c.subrace && c.subrace.skillChoice) || (c.race && c.race.skillChoice) || 0;
    const featSkills = c.feats.some((f) => f.id === 'perito') ? 3 : 0;
    const expCount = cls && cls.expertise ? cls.expertise.filter((e) => e.level <= c.level).reduce((n, e) => n + e.count, 0) : 0;
    const chosen = s.skills || [];
    body.innerHTML = `
      <div class="two-col">
        <section><h4 class="sec">Testes de resistência</h4>
          <div class="skill-list">${c.saves.map((sv) => `<button class="skill ${sv.prof ? 'prof' : ''}" data-rollsave="${sv.key}"><span class="dotp"></span><span>${sv.name}</span><b>${sig(sv.bonus)}</b></button>`).join('')}</div>
          <p class="muted small" style="margin-top:12px">Clique para rolar no chat. Percepção passiva: <b>${c.passive}</b>.</p>
          <div class="legend"><span><i class="dotp on"></i> proficiente</span><span><i class="dotp exp"></i> especialização</span></div>
        </section>
        <section><h4 class="sec">Perícias</h4>
          <p class="muted small">${cls ? `Classe: escolha <b>${cls.skills.choose}</b> (${chosen.length}/${cls.skills.choose}). ` : ''}${extraCount ? `Raça: <b>${extraCount}</b> livre(s) (${(s.extraSkills || []).length}/${extraCount}). ` : ''}${featSkills ? `Perito: <b>3</b> livres. ` : ''}${expCount ? `Especialização: <b>${expCount}</b> (${(s.expertise || []).length}/${expCount}).` : ''}</p>
          <table class="skill-table"><thead><tr><th></th><th>Perícia</th><th>Classe</th>${extraCount || featSkills ? '<th>Livre</th>' : ''}${expCount ? '<th>Espec.</th>' : ''}<th></th></tr></thead><tbody>
          ${c.skills.map((sk) => {
            const ab = R.ABILITIES.find((a) => a.key === sk.ab).short;
            const isAuto = auto.has(sk.name);
            const canClass = fromClass.includes(sk.name) && !isAuto;
            return `<tr class="${sk.prof ? 'prof' : ''}">
              <td><span class="dotp ${sk.expert ? 'exp' : sk.prof ? 'on' : ''}"></span></td>
              <td><button class="linkish" data-rollskill="${esc(sk.name)}">${esc(sk.name)} <small>(${ab})</small></button>${isAuto ? ' <small class="tag">auto</small>' : ''}</td>
              <td>${canClass ? `<input type="checkbox" data-cskill="${esc(sk.name)}" ${chosen.includes(sk.name) ? 'checked' : ''}>` : ''}</td>
              ${extraCount || featSkills ? `<td>${!isAuto && !chosen.includes(sk.name) ? `<input type="checkbox" data-xskill="${esc(sk.name)}" ${(s.extraSkills || []).includes(sk.name) ? 'checked' : ''}>` : ''}</td>` : ''}
              ${expCount ? `<td>${sk.prof ? `<input type="checkbox" data-eskill="${esc(sk.name)}" ${(s.expertise || []).includes(sk.name) ? 'checked' : ''}>` : ''}</td>` : ''}
              <td class="num">${sig(sk.bonus)}</td></tr>`;
          }).join('')}</tbody></table>
        </section>
      </div>`;
    const limited = (key, max, name, checked) => {
      let arr = s[key] || [];
      arr = arr.filter((x) => x !== name);
      if (checked) {
        if (arr.length >= max) {
          toast(`Limite de ${max} atingido`);
          return false;
        }
        arr.push(name);
      }
      s[key] = arr;
      return true;
    };
    body.querySelectorAll('[data-cskill]').forEach((i) => (i.onchange = () => set(() => limited('skills', cls.skills.choose, i.dataset.cskill, i.checked) || (i.checked = false))));
    body.querySelectorAll('[data-xskill]').forEach((i) => (i.onchange = () => set(() => limited('extraSkills', extraCount + featSkills, i.dataset.xskill, i.checked) || (i.checked = false))));
    body.querySelectorAll('[data-eskill]').forEach((i) => (i.onchange = () => set(() => limited('expertise', expCount, i.dataset.eskill, i.checked) || (i.checked = false))));
    body.querySelectorAll('[data-rollskill]').forEach((b) => (b.onclick = () => {
      const sk = c.skills.find((x) => x.name === b.dataset.rollskill);
      roll(d20(sk.bonus), sk.name);
    }));
    body.querySelectorAll('[data-rollsave]').forEach((b) => (b.onclick = () => {
      const sv = c.saves.find((x) => x.key === b.dataset.rollsave);
      roll(d20(sv.bonus), `Resistência de ${sv.name}`);
    }));
  }

  function combat(c) {
    const hp = doc.hp == null ? c.maxHp : doc.hp;
    const styleCount = c.cls && c.cls.fightingStyle && c.level >= c.cls.fightingStyle ? 1 + (c.sub && c.sub.id === 'campeao' && c.level >= 10 ? 1 : 0) : 0;
    const ds = s.deathSaves || { ok: 0, fail: 0 };
    body.innerHTML = `
      <div class="combat-cards">
        <section class="cc"><h4>${icon('heart', 'sm')} Pontos de Vida</h4>
          <div class="hp-big"><input type="number" data-hp="cur" value="${hp}"><span>/ ${c.maxHp}</span></div>
          <div class="row"><input type="number" min="0" placeholder="valor" class="hp-amt"><button class="btn small danger" data-hpact="-">${icon('minus', 'sm')} Dano</button><button class="btn small" data-hpact="+">${icon('heart', 'sm')} Cura</button></div>
          <label class="field sm"><span>PV temporários</span><input type="number" min="0" data-k2="tempHp" value="${s.tempHp || 0}"></label>
          <label class="field"><span>PV máximo</span><select data-k="hpMode">${opt('media', 'Média por nível (recomendado)', s.hpMode)}${opt('manual', 'Manual', s.hpMode)}</select></label>
          ${s.hpMode === 'manual' ? `<label class="field sm"><span>PV máximo manual</span><input type="number" data-k="maxHpManual" value="${s.maxHpManual || c.maxHp}"></label>` : ''}
          <p class="muted small">Dados de vida: ${hitDice(c, s).left} de ${c.level} (d${c.hitDie})</p>
        </section>
        <section class="cc"><h4>${icon('shield', 'sm')} Classe de Armadura</h4>
          <div class="big-num">${c.ac}</div>
          <label class="field"><span>Armadura</span><select data-k="armor">${R.ARMORS.map((a) => opt(a.id, `${a.name}${a.id !== 'nenhuma' ? ` (${a.type}, CA ${a.base}${a.dex === 99 ? ' + Des' : a.dex ? ' + Des máx. 2' : ''})` : ''}`, s.armor)).join('')}</select></label>
          <label class="chk"><input type="checkbox" data-kb="shield" ${s.shield ? 'checked' : ''}> Escudo (+2)</label>
          <label class="field sm"><span>Bônus extra (itens mágicos)</span><input type="number" data-k="acBonus" value="${s.acBonus || 0}"></label>
          ${c.armor.str && c.scores.for < c.armor.str ? `<p class="small bad">Força ${c.armor.str} recomendada: −3 m de deslocamento.</p>` : ''}
          ${c.armor.stealth ? '<p class="small muted">Desvantagem em Furtividade.</p>' : ''}
        </section>
        <section class="cc"><h4>${icon('skull', 'sm')} Testes contra a morte</h4>
          <div class="ds"><span>Sucessos</span>${[1, 2, 3].map((i) => `<button class="pip ${ds.ok >= i ? 'on ok' : ''}" data-ds="ok" data-i="${i}"></button>`).join('')}</div>
          <div class="ds"><span>Falhas</span>${[1, 2, 3].map((i) => `<button class="pip ${ds.fail >= i ? 'on bad' : ''}" data-ds="fail" data-i="${i}"></button>`).join('')}</div>
          <button class="btn small dark" data-act="deathroll">${icon('dices', 'sm')} Rolar teste</button>
          ${styleCount ? `<h4 style="margin-top:14px">Estilo de luta (${styleCount})</h4><div class="chips">${STYLES.map((st) => `<label class="chk"><input type="checkbox" data-style="${st}" ${(s.fightingStyles || []).includes(st) ? 'checked' : ''}> ${st}</label>`).join('')}</div>` : ''}
        </section>
      </div>
      ${restCounters(c, s).length ? `<h4 class="sec">Habilidades recarregáveis</h4>${countersHTML(restCounters(c, s))}` : ''}
      <h4 class="sec">Ataques</h4>
      <table class="atk-table"><thead><tr><th>Nome</th><th>Ataque</th><th>Dano</th><th>Tipo</th><th></th></tr></thead><tbody>
        ${(s.attacks || []).map((a, i) => `<tr><td><input data-atk="${i}" data-f="name" value="${esc(a.name || '')}" placeholder="Espada longa"></td><td><input data-atk="${i}" data-f="bonus" value="${esc(a.bonus ?? '')}" placeholder="+5"></td><td><input data-atk="${i}" data-f="damage" value="${esc(a.damage || '')}" placeholder="1d8+3"></td><td><input data-atk="${i}" data-f="type" value="${esc(a.type || '')}" placeholder="cortante"></td>
          <td class="row-actions"><button class="btn small dark" data-atkroll="${i}" title="Rolar ataque">${icon('dices', 'sm')}</button><button class="btn small" data-dmgroll="${i}" title="Rolar dano">${icon('flame', 'sm')}</button><button class="btn small ghost" data-atkdel="${i}">${icon('x', 'sm')}</button></td></tr>`).join('')}
      </tbody></table>
      <button class="btn small" data-act="addatk">${icon('plus', 'sm')} Adicionar ataque</button>
      <p class="muted small">Dica: ataque corpo a corpo = proficiência (${sig(c.prof)}) + Força (${sig(c.mods.for)}) ou Destreza (${sig(c.mods.des)}) para armas de acuidade/à distância.</p>`;
    bindCommon();
    const cur = body.querySelector('[data-hp=cur]');
    cur.onchange = () => set(() => (doc.hp = Number(cur.value)), false);
    body.querySelectorAll('[data-hpact]').forEach((b) => (b.onclick = () => set(() => {
      const v = Math.abs(Number(body.querySelector('.hp-amt').value) || 0);
      if (!v) return;
      let h = doc.hp == null ? c.maxHp : doc.hp;
      if (b.dataset.hpact === '-') {
        let rest = v;
        const t = Number(s.tempHp || 0);
        if (t) {
          const used = Math.min(t, rest);
          s.tempHp = t - used;
          rest -= used;
        }
        h = Math.max(0, h - rest);
      } else h = Math.min(c.maxHp, h + v);
      doc.hp = h;
    })));
    body.querySelectorAll('[data-k2]').forEach((i) => (i.onchange = () => set(() => (s[i.dataset.k2] = Number(i.value) || 0), false)));
    body.querySelectorAll('[data-ds]').forEach((b) => (b.onclick = () => set(() => {
      s.deathSaves = s.deathSaves || { ok: 0, fail: 0 };
      const k = b.dataset.ds;
      const i = Number(b.dataset.i);
      s.deathSaves[k] = s.deathSaves[k] >= i ? i - 1 : i;
    })));
    body.querySelector('[data-act=deathroll]').onclick = () => roll('1d20', 'Teste contra a morte');
    body.querySelectorAll('[data-style]').forEach((i) => (i.onchange = () => set(() => {
      let arr = (s.fightingStyles || []).filter((x) => x !== i.dataset.style);
      if (i.checked) arr.push(i.dataset.style);
      s.fightingStyles = arr.slice(-styleCount);
    })));
    body.querySelectorAll('[data-atk]').forEach((i) => (i.onchange = () => set(() => (s.attacks[i.dataset.atk][i.dataset.f] = i.value), false)));
    body.querySelector('[data-act=addatk]').onclick = () => set(() => (s.attacks = [...(s.attacks || []), { name: '', bonus: sig(c.prof + Math.max(c.mods.for, c.mods.des)), damage: '', type: '' }]));
    body.querySelectorAll('[data-atkdel]').forEach((b) => (b.onclick = () => set(() => s.attacks.splice(Number(b.dataset.atkdel), 1))));
    body.querySelectorAll('[data-atkroll]').forEach((b) => (b.onclick = () => {
      const a = s.attacks[b.dataset.atkroll];
      const bn = parseInt(String(a.bonus).replace('+', ''), 10) || 0;
      roll(d20(bn), `Ataque: ${a.name || 'arma'}`);
    }));
    body.querySelectorAll('[data-dmgroll]').forEach((b) => (b.onclick = () => {
      const a = s.attacks[b.dataset.dmgroll];
      if (a.damage) roll(String(a.damage).replace(/\s/g, ''), `Dano: ${a.name || 'arma'}${a.type ? ' (' + a.type + ')' : ''}`);
    }));
  }

  // Aba Características: separada por origem (classe, subclasse, raça, antecedente, talentos), com filtros,
  // busca, nível em cada item e uma prévia do que ele faz antes de abrir.
  const FEAT_KINDS = [
    ['classe', 'Classe', 'swords', '#e40712'],
    ['subclasse', 'Subclasse', 'sparkles', '#ab47bc'],
    ['raça', 'Raça', 'users', '#43a047'],
    ['antecedente', 'Antecedente', 'scroll-text', '#e5a020'],
    ['talento', 'Talentos', 'star', '#42a5f5']
  ];
  let featKind = 'all';
  let featQuery = '';
  function feat(c) {
    const kinds = FEAT_KINDS.map(([k, label, ic, col]) => {
      const list = c.features.filter((f) => (f.kind || 'classe') === k);
      // dentro de cada origem, um bloco por fonte (multiclasse: Guerreiro e Mago; raça e sub-raça)
      const bySrc = {};
      list.forEach((f) => (bySrc[f.source] = bySrc[f.source] || []).push(f));
      return { k, label, ic, col, list, bySrc };
    }).filter((g) => g.list.length);
    const preview = (d) => {
      const txt = String(d || '').replace(/\s+/g, ' ').trim();
      return txt.length > 120 ? txt.slice(0, 117).replace(/\s\S*$/, '') + '…' : txt;
    };
    const item = (f) => `<details class="feat-item" data-text="${esc((f.name + ' ' + (f.desc || '')).toLowerCase())}">
        <summary><span class="fi-lv" title="Ganha no ${f.level || 1}º nível">Nv ${f.level || 1}</span><span class="fi-main"><b>${esc(f.name)}</b><small>${esc(preview(f.desc))}</small></span></summary>
        <p>${esc(f.desc || '')}</p></details>`;
    const counters = c.resources.filter((r) => !COUNTER_RESOURCE.test(r.name));
    const rc = restCounters(c, s);
    body.innerHTML = `
      ${c.needsSubclass ? `<div class="sheet-warn">${icon('circle-alert', 'sm')} Você já pode escolher seu ${esc(c.cls.subclassLabel)} (aba Identidade).</div>` : ''}
      ${counters.length || rc.length ? `<section class="feat-uses"><h4 class="sec">${icon('zap', 'sm')} Usos e recursos</h4>
        ${counters.length ? `<div class="res-grid">${counters.map((r) => `<div class="res"><small>${esc(r.name)}</small><b>${esc(String(r.value))}</b></div>`).join('')}</div>` : ''}
        ${rc.length ? `<p class="muted small feat-hint">Habilidades que gastam usos e voltam no descanso: clique nas bolinhas para marcar o que já usou.</p>${countersHTML(rc)}` : ''}</section>` : ''}
      ${kinds.length ? `<div class="feat-bar">
          <div class="feat-filters"><button type="button" class="feat-f ${featKind === 'all' ? 'on' : ''}" data-fk="all">Todas <small>${c.features.length}</small></button>
            ${kinds.map((g) => `<button type="button" class="feat-f ${featKind === g.k ? 'on' : ''}" data-fk="${g.k}" style="--fk:${g.col}">${icon(g.ic, 'sm')} ${g.label} <small>${g.list.length}</small></button>`).join('')}</div>
          <input type="search" class="feat-search" placeholder="Buscar característica..." value="${esc(featQuery)}">
          <button type="button" class="btn small ghost" data-fexp title="Abrir ou fechar todas">${icon('chevrons-up-down', 'sm')}</button></div>
        ${kinds.map((g) => `<section class="feat-group" data-kind="${g.k}" style="--fk:${g.col}">
          ${Object.entries(g.bySrc).map(([src, list]) => `<div class="feat-src"><div class="feat-head"><span class="fh-ic">${icon(g.ic, 'sm')}</span><b>${esc(g.label)}</b><span class="fh-src">${esc(src)}</span><small>${list.length} ${list.length === 1 ? 'característica' : 'características'}</small></div>
            <div class="feat-list">${list.slice().sort((a, b) => (a.level || 1) - (b.level || 1)).map(item).join('')}</div></div>`).join('')}
        </section>`).join('')}
        <p class="muted small feat-none" hidden>Nenhuma característica com esse nome.</p>` : '<div class="empty">Escolha raça, classe e antecedente para ver as características.</div>'}
      ${c.cls ? `<section class="feat-profs"><h4 class="sec">${icon('shield', 'sm')} Proficiências de ${esc(c.cls.name)}</h4><p class="small">${esc(c.cls.armor)} • ${esc(c.cls.weapons)}${c.cls.tools ? ' • ' + esc(c.cls.tools) : ''}</p></section>` : ''}`;
    const apply = () => {
      const q = featQuery.trim().toLowerCase();
      let shown = 0;
      body.querySelectorAll('.feat-group').forEach((sec) => {
        const okKind = featKind === 'all' || sec.dataset.kind === featKind;
        let any = 0;
        sec.querySelectorAll('.feat-item').forEach((it) => {
          const ok = okKind && (!q || it.dataset.text.includes(q));
          it.hidden = !ok;
          if (ok) any++;
          if (q && ok) it.open = true;
        });
        sec.querySelectorAll('.feat-src').forEach((src) => (src.hidden = ![...src.querySelectorAll('.feat-item')].some((x) => !x.hidden)));
        sec.hidden = !any;
        shown += any;
      });
      const none = body.querySelector('.feat-none');
      if (none) none.hidden = shown > 0;
    };
    body.querySelectorAll('[data-fk]').forEach((b) => (b.onclick = () => {
      featKind = b.dataset.fk;
      body.querySelectorAll('[data-fk]').forEach((x) => x.classList.toggle('on', x === b));
      apply();
    }));
    const fs = body.querySelector('.feat-search');
    if (fs) fs.oninput = () => {
      featQuery = fs.value;
      apply();
    };
    const fe = body.querySelector('[data-fexp]');
    if (fe) fe.onclick = () => {
      const items = [...body.querySelectorAll('.feat-item')].filter((x) => !x.hidden);
      const open = !items.every((x) => x.open);
      items.forEach((x) => (x.open = open));
    };
    apply();
  }

  function spells(c) {
    const sc = c.spellcasting;
    if (!sc) {
      body.innerHTML = `<div class="empty">${c.cls && c.cls.spellcasting ? `${esc(c.cls.name)} começa a conjurar no ${c.cls.spellcasting.fromLevel}º nível.` : 'Este personagem não conjura magias.'}</div>`;
      return;
    }
    s.spells = Object.assign({ cantrips: [], known: [], prepared: [] }, s.spells || {});
    const exp = c.sub && c.sub.expandedSpells ? Object.values(c.sub.expandedSpells).flat() : [];
    const lists = [sc.list, sc.extraList].filter(Boolean);
    const named = sc.listNames || [];
    const inList = (sp) => (sp.classes || '').split(/,\s*/).some((k) => lists.includes(k)) || exp.includes(sp.name) || named.includes(sp.name);
    const bonusNames = new Set(sc.bonusSpells);
    const maxL = Math.max(sc.maxSpellLevel, 0);
    const byName = (n) => comp.spells.find((x) => x.name === n);
    const cantripOpts = comp.spells.filter((x) => Number(x.level) === 0 && inList(x)).sort((a, b) => a.name.localeCompare(b.name));
    const spellOpts = comp.spells.filter((x) => Number(x.level) > 0 && Number(x.level) <= maxL && inList(x)).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    const used = s.slotsUsed || {};
    const mode = sc.type; // known | prepared | spellbook
    const listKey = mode === 'prepared' ? 'prepared' : 'known';
    const limit = mode === 'known' ? sc.known : mode === 'prepared' ? sc.prepared : null;
    const chosen = s.spells[listKey] || [];
    body.innerHTML = `
      <div class="spell-top">
        <span class="sst big"><small>CD de resistência</small><b>${sc.dc}</b></span>
        <button class="sst big" data-act="spellatk"><small>Ataque mágico</small><b>${sig(sc.attack)}</b></button>
        <span class="sst big"><small>Atributo</small><b>${R.ABILITIES.find((a) => a.key === sc.ability).name}</b></span>
        <div class="slots">${sc.slots.map((n, i) => (n ? `<div class="slot"><small>${i + 1}º</small>${Array.from({ length: n }, (_, k) => `<button class="pip ${(used[i + 1] || 0) > k ? 'on' : ''}" data-slot="${i + 1}" data-k="${k}" title="Espaço de ${i + 1}º nível"></button>`).join('')}</div>` : '')).join('')}
          <button class="btn small ghost" data-act="rest">${icon('heart', 'sm')} Descanso (recuperar espaços)</button></div>
      </div>
      <h4 class="sec">Truques <small>${(s.spells.cantrips || []).length}/${sc.cantrips}</small></h4>
      ${spellPicker('cantrips', cantripOpts, sc.cantrips)}
      <h4 class="sec">${mode === 'prepared' ? 'Magias preparadas' : mode === 'spellbook' ? 'Grimório' : 'Magias conhecidas'} <small>${chosen.length}${limit ? '/' + limit : ''}</small></h4>
      ${mode === 'prepared' ? `<p class="muted small">Você conhece toda a lista de ${esc(sc.list)}; escolha quais estão preparadas hoje (mod. de ${R.ABILITIES.find((a) => a.key === sc.ability).short} + ${sc.progression === 'half' ? 'metade do nível' : sc.progression === 'artificer' ? 'metade do nível, arredondado para cima' : 'nível'}).</p>` : ''}
      ${mode === 'spellbook' ? `<p class="muted small">Marque as magias do seu grimório (começa com 6 de 1º nível, +2 por nível) e, ao lado, quais estão preparadas (${sc.prepared}).</p>` : ''}
      ${spellPicker(listKey, spellOpts, limit, mode === 'spellbook')}
      ${sc.mysticArcanum.length ? `<h4 class="sec">Arcana Mística</h4><div class="asi-list">${sc.mysticArcanum.map((lv) => `<div class="asi-row"><b>${lv}º nível</b><select data-arcanum="${lv}"><option value="">—</option>${comp.spells.filter((x) => Number(x.level) === lv && inList(x)).map((x) => opt(x.id, x.name, (s.arcanum || {})[lv])).join('')}</select></div>`).join('')}</div>` : ''}
      ${bonusNames.size ? `<h4 class="sec">Sempre preparadas (${esc(c.sub.name)})</h4><div class="chips">${[...bonusNames].map((n) => `<span class="tag">${esc(n)}${byName(n) ? ` <small>${byName(n).level}º</small>` : ''}</span>`).join('')}</div>` : ''}`;
    body.querySelector('[data-act=spellatk]').onclick = () => roll(d20(sc.attack), 'Ataque mágico');
    body.querySelectorAll('[data-slot]').forEach((b) => (b.onclick = () => set(() => {
      s.slotsUsed = s.slotsUsed || {};
      const l = b.dataset.slot;
      const k = Number(b.dataset.k);
      s.slotsUsed[l] = (s.slotsUsed[l] || 0) > k ? k : k + 1;
    })));
    body.querySelector('[data-act=rest]').onclick = () => set(() => (s.slotsUsed = {}));
    body.querySelectorAll('[data-arcanum]').forEach((sel) => (sel.onchange = () => set(() => {
      s.arcanum = s.arcanum || {};
      s.arcanum[sel.dataset.arcanum] = sel.value;
    })));
    bindSpellPickers();
  }

  function spellPicker(key, options, limit, withPrepared) {
    const chosen = new Set(s.spells[key] || []);
    const prep = new Set(s.spells.prepared || []);
    return `<div class="sp-pick"><input type="search" placeholder="Filtrar..." data-spfilter="${key}">
      <div class="sp-list">${options.map((sp) => `<label class="sp ${chosen.has(sp.id) ? 'on' : ''}" data-name="${esc(sp.name.toLowerCase())}">
        <input type="checkbox" data-sp="${key}" value="${esc(sp.id)}" ${chosen.has(sp.id) ? 'checked' : ''}>
        <span class="lv">${Number(sp.level) === 0 ? 'T' : sp.level}</span><span class="nm">${esc(sp.name)}</span>
        ${sp.concentration ? '<small title="Concentração">C</small>' : ''}${sp.ritual ? '<small title="Ritual">R</small>' : ''}
        ${withPrepared && chosen.has(sp.id) ? `<label class="prep" title="Preparada"><input type="checkbox" data-prep="${esc(sp.id)}" ${prep.has(sp.id) ? 'checked' : ''}> prep.</label>` : ''}
        ${chosen.has(sp.id) ? `<button type="button" class="info fx" data-speffect="${esc(sp.id)}" title="Aplicar o efeito na mesa (condição num token)">${icon('wand-sparkles', 'sm')}</button>` : ''}
        <button type="button" class="info" data-spinfo="${esc(sp.id)}" title="Detalhes">${icon('book-open', 'sm')}</button>
      </label>`).join('') || '<p class="muted">Nenhuma magia disponível.</p>'}</div>
      <div class="sp-info" hidden></div></div>`;
    void limit;
  }

  function bindSpellPickers() {
    const c = C();
    const sc = c.spellcasting;
    const lim = { cantrips: sc.cantrips, known: sc.type === 'known' ? sc.known : null, prepared: sc.type === 'prepared' ? sc.prepared : null };
    body.querySelectorAll('[data-sp]').forEach((i) => (i.onchange = () => {
      const k = i.dataset.sp;
      let arr = (s.spells[k] || []).filter((x) => x !== i.value);
      if (i.checked) {
        if (lim[k] && arr.length >= lim[k]) {
          i.checked = false;
          return toast(`Limite de ${lim[k]} atingido`);
        }
        arr.push(i.value);
      } else if (k === 'known') s.spells.prepared = (s.spells.prepared || []).filter((x) => x !== i.value);
      s.spells[k] = arr;
      markDirty();
      renderBody();
    }));
    body.querySelectorAll('[data-prep]').forEach((i) => (i.onchange = (e) => {
      e.stopPropagation();
      let arr = (s.spells.prepared || []).filter((x) => x !== i.dataset.prep);
      if (i.checked) {
        if (arr.length >= sc.prepared) {
          i.checked = false;
          return toast(`Você pode preparar ${sc.prepared} magias`);
        }
        arr.push(i.dataset.prep);
      }
      s.spells.prepared = arr;
      markDirty();
    }));
    body.querySelectorAll('[data-spfilter]').forEach((f) => (f.oninput = () => {
      const q = f.value.toLowerCase();
      f.parentElement.querySelectorAll('.sp').forEach((el) => (el.hidden = q && !el.dataset.name.includes(q)));
    }));
    body.querySelectorAll('[data-speffect]').forEach((b) => (b.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const sp = comp.spells.find((x) => x.id === b.dataset.speffect);
      if (sp) openSpellEffect(sp, e, { caster: doc.name || '' });
    }));
    body.querySelectorAll('[data-spinfo]').forEach((b) => (b.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const sp = comp.spells.find((x) => x.id === b.dataset.spinfo);
      const box = b.closest('.sp-pick').querySelector('.sp-info');
      box.hidden = false;
      box.innerHTML = `<b>${esc(sp.name)}</b> <small>${Number(sp.level) === 0 ? 'Truque' : sp.level + 'º nível'} • ${esc(sp.school)}</small><br><small>${esc(sp.castingTime)} • ${esc(sp.range)} • ${esc(sp.components)} • ${esc(sp.duration)}</small><p>${esc(sp.desc || '')}</p>${sp.higher ? `<p class="small"><b>Em níveis superiores.</b> ${esc(sp.higher)}</p>` : ''}`;
    }));
  }

  function bio(c) {
    const m = s.money || {};
    const suggestEquip = [c.cls && c.cls.equipment, c.bg && c.bg.equipment].filter(Boolean).join('\n');
    const suggestProf = [c.race && 'Idiomas: ' + c.race.languages, c.bg && c.bg.languages && 'Idiomas (antecedente): ' + c.bg.languages, c.bg && c.bg.tools && 'Ferramentas: ' + c.bg.tools, c.cls && c.cls.tools && 'Ferramentas (classe): ' + c.cls.tools].filter(Boolean).join('\n');
    const ta = (k, label, rows = 3, ph = '') => `<label class="field wide"><span>${label}</span><textarea rows="${rows}" data-t="${k}" placeholder="${esc(ph)}">${esc(s[k] || '')}</textarea></label>`;
    body.innerHTML = `
      <div class="two-col">
        <section>
          <h4 class="sec">Equipamento</h4>
          ${ta('equipment', 'Itens', 6)}
          ${suggestEquip ? `<button class="btn small" data-act="eq">${icon('plus', 'sm')} Preencher com o equipamento inicial</button>` : ''}
          <div class="money"><label class="field sm"><span>Peças de ouro (po)</span><input type="number" min="0" step="0.01" data-money="po" value="${moneyPO(m)}"></label></div>
          <h4 class="sec">Idiomas e outras proficiências</h4>
          ${ta('proficiencies', 'Idiomas, ferramentas, instrumentos', 4)}
          ${suggestProf ? `<button class="btn small" data-act="pf">${icon('plus', 'sm')} Preencher com raça, classe e antecedente</button>` : ''}
        </section>
        <section>
          <h4 class="sec">Personalidade</h4>
          ${ta('traits', 'Traços de personalidade', 2)}${ta('ideals', 'Ideais', 2)}${ta('bonds', 'Vínculos', 2)}${ta('flaws', 'Defeitos', 2)}
          <h4 class="sec">História</h4>
          ${ta('appearance', 'Aparência', 2)}${ta('backstory', 'História do personagem', 5)}${ta('notes', 'Anotações', 4)}
        </section>
      </div>`;
    body.querySelectorAll('[data-t]').forEach((t) => (t.onchange = () => set(() => (s[t.dataset.t] = t.value), false)));
    body.querySelectorAll('[data-money]').forEach((i) => (i.onchange = () => set(() => {
      s.money = { po: Math.max(0, Math.round((Number(i.value) || 0) * 100) / 100) };
    }, false)));
    const eq = body.querySelector('[data-act=eq]');
    if (eq) eq.onclick = () => set(() => (s.equipment = (s.equipment ? s.equipment + '\n' : '') + suggestEquip));
    const pf = body.querySelector('[data-act=pf]');
    if (pf) pf.onclick = () => set(() => (s.proficiencies = (s.proficiencies ? s.proficiencies + '\n' : '') + suggestProf));
  }

  function bindCommon() {
    body.querySelectorAll('[data-k]').forEach((el) => {
      const k = el.dataset.k;
      const top = k === 'name' || k === 'player';
      const handler = () => set(() => applyKey(k, el.type === 'number' ? Number(el.value) : el.value), !top);
      if (top) el.oninput = handler;
      else el.onchange = handler;
    });
    body.querySelectorAll('[data-kb]').forEach((el) => (el.onchange = () => set(() => (s[el.dataset.kb] = el.checked))));
    body.querySelectorAll('[data-act=levelup]').forEach((b) => (b.onclick = levelUp));
    const lv = body.querySelector('[data-lvl]');
    if (lv) lv.onchange = async () => {
      const cur = C().level;
      const want = Math.max(1, Math.min(20, Number(lv.value) || cur));
      if (want > cur) {
        lv.value = cur;
        if (!s.classId) return toast('Escolha a classe primeiro', 'error');
        levelUp();
      } else if (want < cur) {
        if (!(await confirmDialog(`Baixar para o nível ${cur - 1}? O último nível ganho é desfeito.`))) return (lv.value = cur);
        set(() => {
          const n = levelDown(s);
          for (const k of Object.keys(s)) delete s[k];
          Object.assign(s, n);
        });
        renderAll();
      }
    };
  }

  function applyKey(k, v) {
        const top = k === 'name' || k === 'player';
        if (k === 'level') v = Math.max(1, Math.min(20, Number(v) || 1));
        if (top) doc[k] = v;
        else s[k] = v;
        if (k === 'raceId') {
          s.subraceId = '';
          s.asiFree = [];
          s.raceFeatId = '';
        }
        if (k === 'classId') {
          s.subclassId = '';
          s.skills = [];
          s.expertise = [];
          s.spells = { cantrips: [], known: [], prepared: [] };
        }
        if (k === 'backgroundId') s.skills = (s.skills || []).filter((x) => !((comp.backgrounds.find((b) => b.id === v) || {}).skills || []).includes(x));
        if (k === 'abilityMethod') {
          s.standard = {};
          if (v === 'compra') R.ABILITIES.forEach((a) => (s.base[a.key] = 8));
          if (v === 'padrao' || v === 'rolagem') applyAssigned();
        }
  }

  renderAll();
  return { getDoc: () => doc, isDirty: () => dirty, save };
}
