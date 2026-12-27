// Efeito de magia na mesa: a partir de uma magia (ficha de monstro, NPC ou personagem) escolhe as condições
// descritas no texto e aplica (ou tira) nos tokens da mesa virtual. As condições citadas no texto já vêm marcadas.
import { esc, icon, toast } from './util.js';
import { CONDITIONS, conditionInfo } from './conditions.js';

// como cada condição aparece no texto das magias (masculino/feminino/plural)
const FORMS = {
  Agarrado: 'agarrad[oa]s?',
  Amedrontado: 'amedrontad[oa]s?',
  Atordoado: 'atordoad[oa]s?',
  Caído: 'ca[ií]d[oa]s?',
  Cego: '(?<!às )ceg[oa]s?|cegueira',
  Contido: 'contid[oa]s?',
  Enfeitiçado: 'enfeiti[çc]ad[oa]s?',
  Envenenado: 'envenenad[oa]s?',
  Exausto: 'exaust[oa]s?|exaust[ãa]o',
  Incapacitado: 'incapacitad[oa]s?',
  Inconsciente: 'inconscientes?',
  Invisível: 'invis[ií]ve(?:l|is)',
  Paralisado: 'paralisad[oa]s?',
  Petrificado: 'petrificad[oa]s?',
  Surdo: 'surd[oa]s?|surdez',
  'Em chamas': 'pega(?:m)? fogo|em chamas'
};
export function spellConditions(sp) {
  const txt = `${(sp && sp.desc) || ''} ${(sp && sp.higher) || ''}`;
  const found = Object.keys(FORMS).filter((c) => new RegExp(`(^|[^\\p{L}])(?:${FORMS[c]})(?![\\p{L}])`, 'iu').test(txt));
  return found;
}

let host = null; // { socket, isGM, table(), map(), openSpell? }
export function registerSpellEffectHost(h) {
  host = h;
}

let box = null;
const closeBox = () => {
  if (box) box.remove();
  box = null;
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('keydown', onKey, true);
};
const outside = (e) => box && !box.contains(e.target) && closeBox();
const onKey = (e) => e.key === 'Escape' && closeBox();

// sp: magia (objeto do compêndio); ev: evento/posição; o = { caster: nome de quem conjura, onOpen: abrir em Magias }
export function openSpellEffect(sp, ev, o = {}) {
  closeBox();
  const tb = host && host.table && host.table();
  if (!host || !tb) return toast('Abra a mesa virtual para aplicar efeitos de magia', 'error');
  const map = host.map && host.map();
  const found = spellConditions(sp);
  const others = CONDITIONS.map((c) => c.id).filter((c) => !found.includes(c));
  const visible = (t) => !(map && map.layerHidden && map.layerHidden(t.layer)) && (host.isGM || !(map && map.isTokenHidden && map.isTokenHidden(t)));
  const toks = (tb.tokens || []).filter(visible).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const sel = map && map.selected ? map.selected : new Set();
  const chip = (c, on) => {
    const k = conditionInfo(c);
    return `<button type="button" class="spfx-cond ${on ? 'on' : ''}" data-cond="${esc(c)}" style="--cc:${k.color}" title="${esc(k.tip)}">${icon(k.icon, 'sm')}<span>${esc(c)}</span></button>`;
  };
  const lvl = Number(sp.level) === 0 ? 'Truque' : `${sp.level}º nível`;
  box = document.createElement('div');
  box.className = 'spfx';
  box.innerHTML = `<div class="spfx-head">${icon('wand-sparkles', 'sm')}<b>${esc(sp.name)}</b><small>${esc(lvl)}${sp.duration ? ' • ' + esc(sp.duration) : ''}</small><button type="button" class="spfx-x" data-a="close" title="Fechar">${icon('x', 'sm')}</button></div>
    <div class="spfx-sec">${found.length ? 'Condições citadas na magia' : 'A magia não cita uma condição: escolha abaixo'}</div>
    <div class="spfx-conds" data-main>${found.map((c) => chip(c, true)).join('')}</div>
    <details class="spfx-more" ${found.length ? '' : 'open'}><summary>Outras condições e marcas</summary><div class="spfx-conds">${others.map((c) => chip(c, false)).join('')}</div></details>
    <div class="spfx-sec">Alvos na mesa <small class="muted">${toks.length ? '(os selecionados na mesa já vêm marcados)' : ''}</small></div>
    <div class="spfx-toks">${toks.map((t) => `<label class="spfx-tok"><input type="checkbox" value="${esc(t.id)}" ${sel.has(t.id) ? 'checked' : ''}><i style="background:${esc(t.color || '#888')}"></i><span>${esc(t.name || 'Token')}</span>${(t.conditions || []).length ? `<small>${(t.conditions || []).map((c) => esc(c)).join(', ')}</small>` : ''}</label>`).join('') || '<p class="muted small">Nenhum token na mesa.</p>'}</div>
    <div class="spfx-actions"><button type="button" class="btn small primary" data-a="add">${icon('check', 'sm')} Aplicar</button><button type="button" class="btn small" data-a="rem" title="Tira as condições marcadas dos alvos (fim do efeito)">${icon('eraser', 'sm')} Tirar</button>${o.onOpen ? `<button type="button" class="btn small ghost" data-a="open">${icon('sparkles', 'sm')} Abrir em Magias</button>` : ''}</div>`;
  document.body.appendChild(box);
  const x = ev && Number.isFinite(ev.clientX) ? ev.clientX : innerWidth / 2 - 160;
  const y = ev && Number.isFinite(ev.clientY) ? ev.clientY : innerHeight / 2 - 160;
  box.style.left = Math.max(8, Math.min(x, innerWidth - box.offsetWidth - 8)) + 'px';
  box.style.top = Math.max(8, Math.min(y + 8, innerHeight - box.offsetHeight - 8)) + 'px';
  box.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cond]');
    if (c) return c.classList.toggle('on');
    const a = e.target.closest('[data-a]');
    if (!a) return;
    const act = a.dataset.a;
    if (act === 'close') return closeBox();
    if (act === 'open') {
      closeBox();
      return o.onOpen();
    }
    const conds = [...box.querySelectorAll('.spfx-cond.on')].map((b) => b.dataset.cond);
    const ids = [...box.querySelectorAll('.spfx-tok input:checked')].map((i) => i.value);
    if (!conds.length) return toast('Marque ao menos uma condição');
    if (!ids.length) return toast('Marque ao menos um alvo');
    const source = (o.caster ? o.caster + ' • ' : '') + sp.name;
    for (const id of ids) host.socket.emit('token:conds', act === 'add' ? { id, add: conds, source } : { id, remove: conds, source });
    toast(`${act === 'add' ? 'Aplicado' : 'Retirado'}: ${conds.join(', ')} (${ids.length} alvo${ids.length > 1 ? 's' : ''})`);
    closeBox();
  });
  setTimeout(() => {
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey, true);
  }, 0);
}
