// Cartão flutuante das magias citadas nas fichas de criaturas: passar o mouse (ou focar com Tab) mostra a magia;
// clicar no nome abre o menu de efeito (aplicar a condição da magia num token da mesa), que também abre a magia em Magias.
import { esc, md, icon } from '/shared/util.js';
import { allSpells } from './gm-compendium.js';
import { openSpell } from './gm-spells.js';
import { openSpellEffect } from '/shared/spell-effect.js';

let card = null;
let cur = null; // link que abriu o cartão
let showT = 0;
let hideT = 0;

const lvlText = (s) => (Number(s.level) === 0 ? `Truque de ${s.school || ''}` : `${s.school || 'Magia'} de ${s.level}º nível`) + (s.ritual ? ' (ritual)' : '');

function cardHTML(s) {
  const meta = [['Conjuração', s.castingTime], ['Alcance', s.range], ['Componentes', s.components], ['Duração', (s.concentration && !/concentra/i.test(s.duration || '') ? 'Concentração, ' : '') + (s.duration || '')]]
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`)
    .join('');
  return `<div class="sp-pop-head"><b>${esc(s.name)}</b><small>${esc(lvlText(s))}</small></div>
    <div class="sp-pop-meta">${meta}</div>
    <div class="sp-pop-body notes">${md(s.desc || '')}${s.higher ? `<p><b>${Number(s.level) === 0 ? 'Aprimoramento do truque' : 'Em níveis superiores'}.</b> ${esc(s.higher)}</p>` : ''}</div>
    <div class="sp-pop-foot"><button type="button" class="btn small primary" data-fx>${icon('wand-sparkles', 'sm')} Aplicar na mesa</button><button type="button" class="btn small" data-open>${icon('sparkles', 'sm')} Abrir em Magias</button></div>`;
}

function place(a) {
  const r = a.getBoundingClientRect();
  const w = card.offsetWidth;
  const h = card.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let x = Math.min(Math.max(8, r.left), vw - w - 8);
  let y = r.bottom + 6;
  if (y + h > vh - 8) y = r.top - h - 6 >= 8 ? r.top - h - 6 : Math.max(8, vh - h - 8);
  card.style.left = x + 'px';
  card.style.top = y + 'px';
}

function show(a) {
  const s = allSpells().find((x) => x.id === a.dataset.spell);
  if (!s) return;
  if (!card) {
    card = document.createElement('div');
    card.className = 'sp-pop';
    card.setAttribute('role', 'tooltip');
    document.body.appendChild(card);
    card.addEventListener('mouseenter', () => clearTimeout(hideT));
    card.addEventListener('mouseleave', () => hideSoon());
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-open]') && card.dataset.spell) {
        const id = card.dataset.spell;
        hide();
        openSpell(id);
      }
      if (e.target.closest('[data-fx]') && card.dataset.spell) {
        const a = cur;
        hide();
        effect(card.dataset.spell, e, a);
      }
    });
  }
  cur = a;
  card.dataset.spell = s.id;
  card.innerHTML = cardHTML(s);
  card.hidden = false;
  card.scrollTop = 0;
  place(a);
}
function hide() {
  clearTimeout(showT);
  clearTimeout(hideT);
  if (card) card.hidden = true;
  cur = null;
}
function hideSoon() {
  clearTimeout(hideT);
  hideT = setTimeout(hide, 220);
}

// menu de efeito da magia: quem conjura é o nome da ficha onde está o link
function effect(id, ev, a) {
  const s = allSpells().find((x) => x.id === id);
  if (!s) return openSpell(id);
  const blk = a && a.closest && a.closest('.statblock, .sheet');
  const nm = blk && blk.querySelector('h2, h3, .sb-name, .sh-name');
  openSpellEffect(s, ev, { caster: nm ? nm.textContent.trim().slice(0, 40) : '', onOpen: () => openSpell(id) });
}

let started = false;
export function initSpellPop() {
  if (started) return;
  started = true;
  document.addEventListener('mouseover', (e) => {
    const a = e.target.closest && e.target.closest('.spell-ref');
    if (!a) return;
    clearTimeout(hideT);
    if (a === cur && card && !card.hidden) return;
    clearTimeout(showT);
    showT = setTimeout(() => show(a), 140);
  });
  document.addEventListener('mouseout', (e) => {
    const a = e.target.closest && e.target.closest('.spell-ref');
    if (!a) return;
    clearTimeout(showT);
    if (e.relatedTarget && card && card.contains(e.relatedTarget)) return;
    hideSoon();
  });
  document.addEventListener('focusin', (e) => {
    const a = e.target.closest && e.target.closest('.spell-ref');
    if (a) show(a);
  });
  document.addEventListener('focusout', (e) => {
    if (e.target.closest && e.target.closest('.spell-ref')) hideSoon();
  });
  // clique (ou Enter) no nome: abre a magia na tela Magias
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('.spell-ref');
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    hide();
    effect(a.dataset.spell, e, a);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && card && !card.hidden) hide();
    const a = e.target.closest && e.target.closest('.spell-ref');
    if (a && e.key === 'Enter') {
      e.preventDefault();
      hide();
      const r = a.getBoundingClientRect();
      effect(a.dataset.spell, { clientX: r.left, clientY: r.bottom }, a);
    }
  });
  // rolar a página ou trocar de tela fecha o cartão
  window.addEventListener('scroll', (e) => {
    if (card && !card.hidden && !card.contains(e.target)) hide();
  }, true);
}
