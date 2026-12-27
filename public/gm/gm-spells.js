// Magias: lista com filtros (classe, nível, escola, tempo, dano, resistência/ataque, área, condição,
// concentração, ritual, cura) e detalhe com etiquetas. Inclui magias próprias do mestre.
import { $, $$, esc, md, formDialog, confirmDialog, icon } from '/shared/util.js';
import { ctx } from './gm.js';
import { allSpells } from './gm-compendium.js';

const CLASSES = ['Bardo', 'Bruxo', 'Clérigo', 'Druida', 'Feiticeiro', 'Mago', 'Paladino', 'Patrulheiro'];
const ATTRS = ['Força', 'Destreza', 'Constituição', 'Inteligência', 'Sabedoria', 'Carisma'];
const CAST = [['ação', 'Ação'], ['ação bônus', 'Ação bônus'], ['reação', 'Reação'], ['longo', 'Mais longo (minutos/horas)']];
const lvlLabel = (l) => (Number(l) === 0 ? 'Truque' : `${l}º nível`);
const splitList = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);

// Filtros lembrados enquanto o app estiver aberto
const F = { q: '', level: '', cls: '', school: '', cast: '', dmg: '', save: '', area: '', cond: '', conc: '', ritual: false, heal: false };
let selSpell = null;
let scrollToSel = false;
const F0 = Object.assign({}, F);

// Abre a tela de Magias já com esta magia selecionada (links das fichas de criaturas)
export function openSpell(id) {
  Object.assign(F, F0);
  selSpell = id;
  scrollToSel = true;
  const a = document.querySelector('.nav a[data-view="spells"]');
  if (a) a.click();
}

const SPELL_FIELDS = [
  { key: 'name', label: 'Nome', wide: true },
  { key: 'level', label: 'Nível (0 = truque)', type: 'number', default: 1 },
  { key: 'school', label: 'Escola', default: 'Evocação' },
  { key: 'castingTime', label: 'Tempo de conjuração', default: '1 ação' },
  { key: 'castType', label: 'Tipo de tempo (filtro)', type: 'select', options: CAST, default: 'ação' },
  { key: 'range', label: 'Alcance' },
  { key: 'components', label: 'Componentes', default: 'V, S' },
  { key: 'duration', label: 'Duração', default: 'Instantânea' },
  { key: 'classes', label: 'Classes (separadas por vírgula)' },
  { key: 'concentration', label: 'Concentração', type: 'checkbox' },
  { key: 'ritual', label: 'Ritual', type: 'checkbox' },
  { key: 'healing', label: 'Cura', type: 'checkbox' },
  { key: 'damageText', label: 'Tipos de dano (ex.: fogo, frio)' },
  { key: 'save', label: 'Teste de resistência', type: 'select', options: [['', '—'], ...ATTRS.map((a) => [a, a])] },
  { key: 'attack', label: 'Ataque mágico', type: 'select', options: [['', '—'], ['distância', 'À distância'], ['corpo a corpo', 'Corpo a corpo']] },
  { key: 'areaText', label: 'Área (ex.: Cone, Esfera)' },
  { key: 'conditionsText', label: 'Condições causadas (ex.: Cego, Caído)', wide: true },
  { key: 'desc', label: 'Descrição', type: 'textarea', wide: true, rows: 7 },
  { key: 'higher', label: 'Em níveis superiores', type: 'textarea', wide: true, rows: 2 }
];

function matches(s) {
  if (F.q && !(s.name + ' ' + (s.desc || '')).toLowerCase().includes(F.q.toLowerCase())) return false;
  if (F.level !== '' && Number(s.level) !== Number(F.level)) return false;
  if (F.cls && !(s.classes || '').includes(F.cls)) return false;
  if (F.school && s.school !== F.school) return false;
  if (F.cast && s.castType !== F.cast) return false;
  if (F.dmg && !(s.damage || []).includes(F.dmg)) return false;
  if (F.save === 'atk' ? !s.attack : F.save && s.save !== F.save) return false;
  if (F.area && !(s.area || []).includes(F.area)) return false;
  if (F.cond && !(s.conditions || []).includes(F.cond)) return false;
  if (F.conc === 'sim' && !s.concentration) return false;
  if (F.conc === 'nao' && s.concentration) return false;
  if (F.ritual && !s.ritual) return false;
  if (F.heal && !s.healing) return false;
  return true;
}

const distinct = (list, fn) => [...new Set(list.flatMap((s) => [].concat(fn(s) || [])).filter(Boolean))].sort((a, b) => a.localeCompare(b));
const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;

// tipo de dano -> chave da cor do elemento (ácido verde, fogo laranja, frio azul-gelo...)
const dmgKey = (d) => String(d).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[\s(]/)[0];
function tagsHTML(s) {
  const t = [];
  if (s.concentration) t.push(`<span class="tag red">Concentração</span>`);
  if (s.ritual) t.push(`<span class="tag">Ritual</span>`);
  if (s.healing) t.push(`<span class="tag" style="color:var(--green)">${icon('heart', 'sm')} Cura</span>`);
  if (s.attack) t.push(`<span class="tag">Ataque ${esc(s.attack)}</span>`);
  if (s.save) t.push(`<span class="tag">Resistência: ${esc(s.save)}</span>`);
  (s.damage || []).forEach((d) => t.push(`<span class="tag dmg" data-el="${esc(dmgKey(d))}">${esc(d)}</span>`));
  (s.area || []).forEach((a) => t.push(`<span class="tag">${esc(a)}</span>`));
  (s.conditions || []).forEach((c) => t.push(`<span class="cond">${esc(c)}</span>`));
  return t.join(' ');
}

export async function spellsView(el) {
  const all = allSpells();
  el.innerHTML = `<div class="view-head"><h2>${icon('sparkles')} Magias</h2><input type="search" id="q" placeholder="Buscar nome ou texto..." value="${esc(F.q)}">
      <span class="tag" id="count"></span><span class="spacer"></span><button class="btn primary" id="add">${icon('plus', 'sm')} Nova magia</button></div>
    <div class="spell-filters">
      <select data-f="level"><option value="">Nível</option>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => opt(l, l === 0 ? 'Truques' : `${l}º nível`, F.level)).join('')}</select>
      <select data-f="cls"><option value="">Classe</option>${CLASSES.map((c) => opt(c, c, F.cls)).join('')}</select>
      <select data-f="school"><option value="">Escola</option>${distinct(all, (s) => s.school).map((x) => opt(x, x, F.school)).join('')}</select>
      <select data-f="cast"><option value="">Tempo</option>${CAST.map(([v, l]) => opt(v, l, F.cast)).join('')}</select>
      <select data-f="dmg"><option value="">Dano</option>${distinct(all, (s) => s.damage).map((x) => opt(x, x[0].toUpperCase() + x.slice(1), F.dmg)).join('')}</select>
      <select data-f="save"><option value="">Resistência / ataque</option>${opt('atk', 'Ataque mágico', F.save)}${ATTRS.map((a) => opt(a, 'Resistência de ' + a, F.save)).join('')}</select>
      <select data-f="area"><option value="">Área</option>${distinct(all, (s) => s.area).map((x) => opt(x, x, F.area)).join('')}</select>
      <select data-f="cond"><option value="">Condição</option>${distinct(all, (s) => s.conditions).map((x) => opt(x, x, F.cond)).join('')}</select>
      <select data-f="conc"><option value="">Concentração</option>${opt('sim', 'Com concentração', F.conc)}${opt('nao', 'Sem concentração', F.conc)}</select>
      <label class="chk"><input type="checkbox" data-f="ritual" ${F.ritual ? 'checked' : ''}> Ritual</label>
      <label class="chk"><input type="checkbox" data-f="heal" ${F.heal ? 'checked' : ''}> Cura</label>
      <button class="btn small ghost" id="clr">${icon('x', 'sm')} Limpar</button>
    </div>
    <div class="split"><div class="list" id="list"></div><div id="detail"></div></div>`;

  const edit = async (src) => {
    const vals = Object.assign({}, src || {});
    if (vals.srd) {
      delete vals.id;
      delete vals.srd;
      vals.name += ' (variante)';
    }
    vals.damageText = (vals.damage || []).join(', ');
    vals.areaText = (vals.area || []).join(', ');
    vals.conditionsText = (vals.conditions || []).join(', ');
    const v = await formDialog({ title: vals.id ? 'Editar magia' : 'Nova magia', fields: SPELL_FIELDS, values: vals });
    if (!v || !v.name) return;
    v.damage = splitList(v.damageText).map((x) => x.toLowerCase());
    v.area = splitList(v.areaText);
    v.conditions = splitList(v.conditionsText);
    v.save = v.save || null;
    v.attack = v.attack || null;
    delete v.damageText;
    delete v.areaText;
    delete v.conditionsText;
    delete v.inSrd;
    v.source = 'Personalizado';
    const s = await ctx.api.save('spells', v);
    ctx.customSpells = await ctx.api.list('spells');
    selSpell = s.id;
    spellsView(el);
  };

  const draw = () => {
    const list = allSpells().filter(matches).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    $('#count').textContent = `${list.length} magia${list.length === 1 ? '' : 's'}`;
    let lastLvl = null;
    $('#list').innerHTML =
      list
        .map((s) => {
          const head = s.level !== lastLvl ? `<div class="li-group">${lvlLabel(s.level)}</div>` : '';
          lastLvl = s.level;
          return `${head}<div class="li ${selSpell === s.id ? 'sel' : ''}" data-id="${esc(s.id)}">${esc(s.name)}${s.srd ? '' : ' <span class="tag">própria</span>'}${s.concentration ? '<small title="Concentração">C</small>' : ''}${s.ritual ? '<small title="Ritual">R</small>' : ''}</div>`;
        })
        .join('') || '<div class="empty">Nenhuma magia com esses filtros.</div>';
    $$('#list .li').forEach((li) => (li.onclick = () => {
      selSpell = li.dataset.id;
      draw();
    }));
    if (scrollToSel) {
      scrollToSel = false;
      const cur = $('#list .li.sel');
      if (cur) cur.scrollIntoView({ block: 'center' });
    }
    const s = allSpells().find((x) => x.id === selSpell);
    $('#detail').innerHTML = s
      ? `<div class="card spell-card"><div class="spell-head"><h2 style="margin:0">${esc(s.name)}</h2><span class="spacer"></span><button class="btn small" id="ed">${icon('pencil', 'sm')} ${s.srd ? 'Criar variante' : 'Editar'}</button>${s.srd ? '' : `<button class="btn small danger" id="dl">${icon('trash-2', 'sm')} Excluir</button>`}</div>
        <p class="muted" style="margin:2px 0 0"><i>${Number(s.level) === 0 ? `Truque de ${esc(s.school)}` : `${esc(s.school)} de ${s.level}º nível`}${s.ritual ? ' (ritual)' : ''}</i></p>
        <div class="spell-meta"><div><span>Conjuração</span><b>${esc(s.castingTime)}</b></div><div><span>Alcance</span><b>${esc(s.range)}</b></div><div><span>Componentes</span><b>${esc(s.components)}</b></div><div><span>Duração</span><b>${esc(s.duration)}</b></div></div>
        <div class="spell-tags">${tagsHTML(s)}</div>
        <div class="notes">${md(s.desc || '')}</div>
        ${s.higher ? `<div class="higher"><b>${Number(s.level) === 0 ? 'Aprimoramento do truque' : 'Em níveis superiores'}.</b> ${esc(s.higher)}</div>` : ''}
        <p class="muted" style="margin-top:10px"><b>Classes:</b> ${esc(s.classes || '—')}</p>
        <p class="src-line">${s.srd ? `Fonte: ${esc(s.source || 'SRD 5.1')}${s.pack === 'srd' ? ' (CC-BY-4.0), em palavras próprias' : ''}` : 'Magia personalizada'}</p></div>`
      : '<div class="empty">Selecione uma magia.</div>';
    if (!s) return;
    $('#ed').onclick = () => edit(s);
    const dl = $('#dl');
    if (dl) dl.onclick = async () => {
      if (!(await confirmDialog(`Excluir ${s.name}?`))) return;
      await ctx.api.del('spells', s.id);
      ctx.customSpells = await ctx.api.list('spells');
      selSpell = null;
      spellsView(el);
    };
  };

  $('#q').oninput = (e) => {
    F.q = e.target.value;
    draw();
  };
  $$('.spell-filters [data-f]', el).forEach((c) => (c.onchange = () => {
    F[c.dataset.f] = c.type === 'checkbox' ? c.checked : c.value;
    draw();
  }));
  $('#clr').onclick = () => {
    Object.assign(F, { q: '', level: '', cls: '', school: '', cast: '', dmg: '', save: '', area: '', cond: '', conc: '', ritual: false, heal: false });
    spellsView(el);
  };
  $('#add').onclick = () => edit(null);
  draw();
}
