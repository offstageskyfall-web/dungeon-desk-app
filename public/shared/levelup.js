// Subir de nível: escolhe a classe (a atual, uma que já tem ou uma nova por multiclasse), mostra tudo o que
// se ganha (PV, proficiência, características, subclasse, incremento de atributo, magia, recursos) e aplica.
import { esc, icon, toast } from './util.js';

const R = window.Rules;
const clone = (o) => JSON.parse(JSON.stringify(o));
const sig = (n) => (n >= 0 ? '+' + n : String(n));
const SLOT = ['1º', '2º', '3º', '4º', '5º', '6º', '7º', '8º', '9º'];

// nível que a classe escolhida terá depois de subir
function classLevelOf(s, classId) {
  if (classId === s.classId) return Number(s.level) || 1;
  const m = (s.multi || []).find((x) => x.classId === classId);
  return m ? Number(m.level) || 0 : 0;
}
// aplica +1 nível na classe (cria a entrada de multiclasse se for nova)
function bump(s, classId) {
  const n = clone(s);
  if (classId === n.classId) n.level = (Number(n.level) || 1) + 1;
  else {
    n.multi = (n.multi || []).slice();
    const m = n.multi.find((x) => x.classId === classId);
    if (m) m.level = (Number(m.level) || 0) + 1;
    else n.multi.push({ classId, level: 1 });
  }
  return n;
}

/**
 * openLevelUp({ s, comp, onApply(newSheet) })
 * s: ficha atual (não é alterada até confirmar)
 */
export function openLevelUp({ s, comp, onApply, onClose }) {
  const before = R.compute(s, comp);
  if (before.level >= 20) return toast('O personagem já está no 20º nível');
  const st = { step: 'class', classId: null, hp: 'avg', roll: null, sub: '', asi: { type: '' }, skill: '' };
  const dlg = document.createElement('dialog');
  dlg.className = 'modal lvl-modal';
  document.body.appendChild(dlg);
  const close = () => {
    dlg.close();
    dlg.remove();
    if (onClose) onClose();
  };
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });

  const classCard = (c, lvNow, extra = '') => `<button type="button" class="lvl-cls ${extra}" data-cls="${esc(c.id)}"><b>${esc(c.name)}</b><small>${lvNow ? `nível ${lvNow} → <b>${lvNow + 1}</b>` : 'nova classe'}</small><span class="muted">d${c.hitDie} de vida</span></button>`;

  function stepClass() {
    const owned = [s.classId, ...(s.multi || []).map((m) => m.classId)].filter(Boolean);
    const main = comp.classes.find((c) => c.id === s.classId);
    // multiclasse: precisa de 13 nos atributos-chave da classe nova E das que já tem
    const ownOk = owned.every((id) => R.multiReqOk(id, before.scores).ok);
    const others = comp.classes.filter((c) => !owned.includes(c.id));
    dlg.innerHTML = `<form method="dialog"><div class="lvl-top mesh"><p class="eyebrow">${icon('sparkles', 'sm')} Subir de nível</p><h2>Nível ${before.level} → ${before.level + 1}</h2><p class="muted">Em qual classe você vai ganhar este nível?</p></div>
      <div class="lvl-sec"><h4>Continuar</h4><div class="lvl-grid">${main ? classCard(main, s.level, 'main') : ''}${(s.multi || []).map((m) => {
        const c = comp.classes.find((x) => x.id === m.classId);
        return c ? classCard(c, m.level) : '';
      }).join('')}</div></div>
      <div class="lvl-sec"><h4>Multiclasse <small class="muted">começa uma classe nova no 1º nível dela</small></h4>
        ${!ownOk ? `<p class="lvl-warn">${icon('circle-alert', 'sm')} Para multiclasse você também precisa de 13 nos atributos da sua classe atual (${owned.map((id) => esc((comp.classes.find((c) => c.id === id) || {}).name) + ': ' + R.multiReqOk(id, before.scores).text).join(' • ')}).</p>` : ''}
        <div class="lvl-grid">${others.map((c) => {
          const req = R.multiReqOk(c.id, before.scores);
          const ok = req.ok && ownOk;
          return `<button type="button" class="lvl-cls ${ok ? '' : 'locked'}" data-cls="${esc(c.id)}" ${ok ? '' : 'disabled'} title="Requer ${esc(req.text)}"><b>${esc(c.name)}</b><small>${req.ok ? 'requisito ok' : 'requer ' + esc(req.text)}</small><span class="muted">${esc(R.MULTI_PROF[c.id] ? R.MULTI_PROF[c.id].text : '')}</span></button>`;
        }).join('')}</div></div>
      <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn ghost" data-x>Cancelar</button></div></form>`;
    dlg.querySelector('[data-x]').onclick = close;
    dlg.querySelectorAll('[data-cls]').forEach((b) => (b.onclick = () => {
      st.classId = b.dataset.cls;
      st.sub = '';
      st.asi = { type: '' };
      st.skill = '';
      st.roll = null;
      st.step = 'gains';
      draw();
    }));
  }

  function stepGains() {
    const cls = comp.classes.find((c) => c.id === st.classId);
    const newLv = classLevelOf(s, st.classId) + 1;
    const isNew = newLv === 1 && st.classId !== s.classId;
    const after0 = bump(s, st.classId);
    const after = R.compute(after0, comp);
    const curSubId = st.classId === s.classId ? s.subclassId : ((s.multi || []).find((m) => m.classId === st.classId) || {}).subclassId;
    const subId = curSubId || st.sub;
    const sub = comp.subclasses.find((x) => x.id === subId);
    const feats = (cls.features || []).filter((f) => f.level === newLv);
    const subFeats = sub ? (sub.features || []).filter((f) => f.level === newLv) : [];
    const needSub = newLv === (cls.subclassLevel || 3) && !curSubId;
    const asiHere = (cls.asiLevels || [4, 8, 12, 16, 19]).includes(newLv);
    const conMod = before.mods.con;
    const avg = Math.floor(cls.hitDie / 2) + 1;
    const hpGain = Math.max(1, (st.hp === 'roll' && st.roll ? st.roll : avg) + conMod);
    const prof = R.profBonus(before.level + 1);
    // magia antes x depois
    const slotsB = (before.spellcasting && before.spellcasting.slots) || [];
    const slotsA = (after.spellcasting && after.spellcasting.slots) || [];
    const slotRows = [];
    for (let i = 0; i < Math.max(slotsA.length, slotsB.length); i++) if ((slotsA[i] || 0) !== (slotsB[i] || 0)) slotRows.push(`${SLOT[i]} círculo: ${slotsB[i] || 0} → <b>${slotsA[i] || 0}</b>`);
    const scB = before.spellcasting;
    const scA = after.spellcasting;
    const mcA = (after.multiCasting || []).find((m) => m.classId === st.classId);
    const mcB = (before.multiCasting || []).find((m) => m.classId === st.classId);
    const casting = st.classId === s.classId ? [scB, scA] : [mcB, mcA];
    if (casting[1]) {
      const [b, a] = casting;
      if ((a.cantrips || 0) !== ((b && b.cantrips) || 0)) slotRows.push(`Truques: ${(b && b.cantrips) || 0} → <b>${a.cantrips}</b>`);
      if (a.known != null && a.known !== (b && b.known)) slotRows.push(`Magias conhecidas: ${(b && b.known) || 0} → <b>${a.known}</b>`);
      if (a.prepared != null && a.prepared !== (b && b.prepared)) slotRows.push(`Magias preparadas: ${(b && b.prepared) || 0} → <b>${a.prepared}</b>`);
    }
    if (after.pactSlots && JSON.stringify(after.pactSlots) !== JSON.stringify(before.pactSlots || [])) slotRows.push(`Magia de pacto: <b>${after.pactSlots.reduce((n, x) => n + x, 0)}</b> espaço(s) de ${after.pactSlots.length}º círculo`);
    // recursos antes x depois
    const resRows = after.resources.filter((r) => r.classId === st.classId).map((r) => {
      const b = before.resources.find((x) => x.name === r.name && x.classId === r.classId);
      return !b ? `${esc(r.name)}: <b>${esc(String(r.value))}</b> (novo)` : String(b.value) !== String(r.value) ? `${esc(r.name)}: ${esc(String(b.value))} → <b>${esc(String(r.value))}</b>` : '';
    }).filter(Boolean);
    const mp = isNew ? R.MULTI_PROF[st.classId] : null;
    const subs = comp.subclasses.filter((x) => x.classId === st.classId);
    const abSel = (k) => `<select data-asi="${k}"><option value="">—</option>${R.ABILITIES.map((a) => `<option value="${a.key}" ${st.asi[k] === a.key ? 'selected' : ''}>${a.name} (${before.scores[a.key]})</option>`).join('')}</select>`;
    const feature = (f, src) => `<details class="lvl-feat"><summary><b>${esc(f.name)}</b> <small class="muted">${esc(src)}</small></summary><p>${esc(f.desc || '')}</p></details>`;

    dlg.innerHTML = `<form method="dialog"><div class="lvl-top mesh"><p class="eyebrow">${icon('sparkles', 'sm')} Subir de nível</p><h2>${esc(cls.name)} ${newLv}</h2>
        <p class="muted">Nível do personagem ${before.level} → <b>${before.level + 1}</b>${prof !== before.prof ? ` • Bônus de proficiência ${sig(before.prof)} → <b>${sig(prof)}</b>` : ''}</p></div>
      <div class="lvl-sec"><h4>${icon('heart', 'sm')} Pontos de vida <small class="muted">d${cls.hitDie} ${sig(conMod)} (CON)</small></h4>
        <div class="lvl-hp"><label class="chk"><input type="radio" name="hp" value="avg" ${st.hp === 'avg' ? 'checked' : ''}> Média: ${avg}</label>
        <label class="chk"><input type="radio" name="hp" value="roll" ${st.hp === 'roll' ? 'checked' : ''}> Rolar o d${cls.hitDie}</label>
        ${st.hp === 'roll' ? `<button type="button" class="btn small" data-roll>${icon('dices', 'sm')} ${st.roll ? `Rolou ${st.roll} (rolar de novo)` : 'Rolar'}</button>` : ''}
        <span class="lvl-big">+${hpGain} PV</span><small class="muted">PV máximo ${before.maxHp} → <b>${before.maxHp + hpGain}</b></small></div></div>
      ${mp ? `<div class="lvl-sec"><h4>${icon('shield', 'sm')} Ao entrar em ${esc(cls.name)}</h4><p>${esc(mp.text)}.</p>
        ${mp.skills ? `<label class="field"><span>Escolha 1 perícia</span><select data-skill><option value="">—</option>${(cls.skills && cls.skills.from ? cls.skills.from : R.SKILLS.map((x) => x.name)).filter((n) => !before.skills.find((x) => x.name === n && x.prof)).map((n) => `<option ${st.skill === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
        <p class="muted small">Na multiclasse você não ganha as proficiências em testes de resistência da nova classe.</p></div>` : ''}
      ${needSub ? `<div class="lvl-sec"><h4>${icon('sparkles', 'sm')} ${esc(cls.subclassLabel || 'Subclasse')}</h4><select data-sub><option value="">— escolha —</option>${subs.map((x) => `<option value="${esc(x.id)}" ${st.sub === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        ${sub ? `<p class="muted small">${esc((sub.features || []).filter((f) => f.level <= newLv).map((f) => f.name).join(' • '))}</p>` : ''}</div>` : ''}
      <div class="lvl-sec"><h4>${icon('scroll-text', 'sm')} Características novas</h4>
        ${feats.length || subFeats.length ? feats.map((f) => feature(f, cls.name)).join('') + subFeats.map((f) => feature(f, sub.name)).join('') : '<p class="muted">Nenhuma característica nova neste nível.</p>'}</div>
      ${asiHere ? `<div class="lvl-sec"><h4>${icon('dices', 'sm')} Incremento no Valor de Habilidade</h4>
        <div class="lvl-asi"><label class="chk"><input type="radio" name="asiT" value="two" ${st.asi.type === 'two' ? 'checked' : ''}> +2 em um atributo</label><label class="chk"><input type="radio" name="asiT" value="split" ${st.asi.type === 'split' ? 'checked' : ''}> +1 em dois</label><label class="chk"><input type="radio" name="asiT" value="feat" ${st.asi.type === 'feat' ? 'checked' : ''}> Talento</label></div>
        ${st.asi.type === 'two' ? abSel('a') : st.asi.type === 'split' ? `${abSel('a')} ${abSel('b')}` : st.asi.type === 'feat' ? `<select data-feat><option value="">— talento —</option>${comp.feats.map((f) => `<option value="${esc(f.id)}" ${st.asi.featId === f.id ? 'selected' : ''}>${esc(f.name)}${f.prereq ? ' (' + esc(f.prereq) + ')' : ''}</option>`).join('')}</select>${st.asi.featId ? `<p class="muted small">${esc((comp.feats.find((f) => f.id === st.asi.featId) || {}).desc || '')}</p>` : ''}` : '<p class="muted small">Pode escolher depois, na aba Atributos.</p>'}</div>` : ''}
      ${slotRows.length ? `<div class="lvl-sec"><h4>${icon('sparkles', 'sm')} Magia</h4><ul class="lvl-list">${slotRows.map((x) => `<li>${x}</li>`).join('')}</ul></div>` : ''}
      ${resRows.length ? `<div class="lvl-sec"><h4>${icon('zap', 'sm')} Recursos</h4><ul class="lvl-list">${resRows.map((x) => `<li>${x}</li>`).join('')}</ul></div>` : ''}
      <div class="modal-actions"><button type="button" class="btn ghost" data-back>${icon('chevron-left', 'sm')} Outra classe</button><span class="spacer"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="button" class="btn primary" data-ok>${icon('check', 'sm')} Subir para o nível ${before.level + 1}</button></div></form>`;

    dlg.querySelector('[data-x]').onclick = close;
    dlg.querySelector('[data-back]').onclick = () => {
      st.step = 'class';
      draw();
    };
    dlg.querySelectorAll('[name=hp]').forEach((r) => (r.onchange = () => {
      st.hp = r.value;
      if (st.hp === 'roll' && !st.roll) st.roll = 1 + Math.floor(Math.random() * cls.hitDie);
      draw();
    }));
    const rb = dlg.querySelector('[data-roll]');
    if (rb) rb.onclick = () => {
      st.roll = 1 + Math.floor(Math.random() * cls.hitDie);
      draw();
    };
    const sk = dlg.querySelector('[data-skill]');
    if (sk) sk.onchange = () => (st.skill = sk.value);
    const ss = dlg.querySelector('[data-sub]');
    if (ss) ss.onchange = () => {
      st.sub = ss.value;
      draw();
    };
    dlg.querySelectorAll('[name=asiT]').forEach((r) => (r.onchange = () => {
      st.asi = { type: r.value };
      draw();
    }));
    dlg.querySelectorAll('[data-asi]').forEach((x) => (x.onchange = () => (st.asi[x.dataset.asi] = x.value)));
    const fs = dlg.querySelector('[data-feat]');
    if (fs) fs.onchange = () => {
      st.asi.featId = fs.value;
      draw();
    };
    dlg.querySelector('[data-ok]').onclick = () => {
      const n = bump(s, st.classId);
      const main = st.classId === n.classId;
      const entry = main ? null : n.multi.find((m) => m.classId === st.classId);
      // PV rolado: guarda o valor do dado (chave do nível na classe)
      if (st.hp === 'roll' && st.roll) {
        n.hpRolls = Object.assign({}, n.hpRolls || {});
        n.hpRolls[main ? newLv : `${st.classId}:${newLv}`] = st.roll;
      }
      if (needSub && st.sub) {
        if (main) n.subclassId = st.sub;
        else entry.subclassId = st.sub;
      }
      if (asiHere && st.asi.type) {
        const key = main ? newLv : `${st.classId}:${newLv}`;
        let val = null;
        if (st.asi.type === 'two' && st.asi.a) val = { type: 'asi', a: st.asi.a };
        if (st.asi.type === 'split' && st.asi.a && st.asi.b) val = { type: 'asi', a: st.asi.a, b: st.asi.b };
        if (st.asi.type === 'feat' && st.asi.featId) val = { type: 'feat', featId: st.asi.featId };
        if (val) n.asi = Object.assign({}, n.asi || {}, { [key]: val });
      }
      if (st.skill) n.extraSkills = [...new Set([...(n.extraSkills || []), st.skill])];
      // PV manual: soma o ganho ao valor manual
      if (n.hpMode === 'manual' && n.maxHpManual) n.maxHpManual = Number(n.maxHpManual) + hpGain;
      close();
      onApply(n, { hpGain, label: `${cls.name} ${newLv}` });
    };
  }

  function draw() {
    if (st.step === 'class') stepClass();
    else stepGains();
  }
  draw();
  dlg.showModal();
}

// baixar um nível (desfaz o último nível: primeiro nas classes de multiclasse)
export function levelDown(s) {
  const n = clone(s);
  const multi = n.multi || [];
  if (multi.length) {
    const last = multi[multi.length - 1];
    last.level = (Number(last.level) || 1) - 1;
    if (last.level <= 0) multi.pop();
    n.multi = multi;
  } else n.level = Math.max(1, (Number(n.level) || 1) - 1);
  return n;
}
