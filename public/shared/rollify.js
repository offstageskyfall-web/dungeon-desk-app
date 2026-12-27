// Rolagens direto das fichas: transforma "+15 para acertar", "4d6+8", "(+3)" e "Percepção +5" em botões que rolam.
// Clique: rola no chat • Shift+clique: rolagem oculta (só o Mestre vê) • Ctrl+clique: vantagem • Alt+clique: desvantagem.
import { esc, icon } from './util.js';

// Mestre: "Rolagem oculta" nas fichas. Ligado, toda rolagem feita da ficha (personagem, NPC, monstro) vai só para o
// Mestre, sem precisar segurar Shift. Fica salvo neste aparelho.
const HIDE_KEY = 'mdm.gmHideSheetRolls';
export function getSheetHidden() {
  try {
    return localStorage.getItem(HIDE_KEY) === '1';
  } catch {
    return false;
  }
}
export function setSheetHidden(on) {
  try {
    localStorage.setItem(HIDE_KEY, on ? '1' : '0');
  } catch {}
  document.querySelectorAll('[data-sheet-hide]').forEach((b) => (b.outerHTML = sheetHideBtn()));
}
export const sheetHideBtn = () => {
  const on = getSheetHidden();
  return `<button type="button" class="sheet-hide ${on ? 'on' : ''}" data-sheet-hide title="${on ? 'Rolagens desta ficha só aparecem para você (os jogadores não veem o dado). Clique para voltar a mostrar.' : 'Rolagens desta ficha aparecem para todos. Clique para esconder o dado dos jogadores.'}">${icon(on ? 'eye-off' : 'eye', 'sm')}<span>${on ? 'Rolagem oculta' : 'Rolagem visível'}</span></button>`;
};
// liga o clique dos botões (delegação, uma vez por página)
let hideBound = false;
export function bindSheetHide() {
  if (hideBound) return;
  hideBound = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sheet-hide]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    setSheetHidden(!getSheetHidden());
  }, true);
}

const MINUS = /[−–]/g;
const norm = (s) => String(s).replace(MINUS, '-').replace(/\s+/g, '');
const btn = (expr, label, text, kind) => `<button type="button" class="rl rl-${kind}" data-roll="${esc(expr)}" data-label="${esc(label)}" title="${esc(tipOf(kind, expr))}">${text}</button>`;
const tipOf = (kind, expr) => `Rolar ${expr}${kind === 'atk' || kind === 'chk' ? ' (Ctrl: vantagem • Alt: desvantagem)' : ''} • Shift: rolagem oculta`;

// Texto já escapado (sem tags): ataques "+N para acertar" e expressões de dados "XdY+Z"
const RE = /([+\-−–]\s?\d+)(?=\s+(?:para acertar|de acerto|to hit))|(\b\d*d(?:\d+|%)(?:\s*[+\-−–]\s*\d+)?\b)/gi;
export function rollText(text, label = '', dmgWord = 'dano') {
  return String(text).replace(RE, (all, atk, dice) => {
    if (atk) return btn(`1d20${norm(atk).startsWith('-') ? '' : '+'}${norm(atk).replace(/^\+/, '')}`, `${label}${label ? ' — ' : ''}ataque`, all, 'atk');
    const ex = norm(dice).replace(/^d/i, '1d');
    const word = /^1d20/i.test(ex) ? 'rolagem' : dmgWord;
    return btn(ex, `${label}${label && word ? ' — ' : ''}${word}`, all, 'dmg');
  });
}

// HTML (ex.: anotações em markdown): processa só o texto fora das tags e fora de botões já criados
export function rollHTML(html, label = '') {
  let inBtn = 0;
  return String(html).split(/(<[^>]+>)/g).map((part) => {
    if (part.startsWith('<')) {
      if (/^<button\b/i.test(part)) inBtn++;
      else if (/^<\/button>/i.test(part)) inBtn = Math.max(0, inBtn - 1);
      return part;
    }
    return inBtn ? part : rollText(part, label);
  }).join('');
}

// Bônus soltos de testes: "(+3)" ou "+5" → 1d20+N
export function rollBonus(bonus, label, text = bonus) {
  const b = norm(bonus);
  if (!/^[+-]?\d+$/.test(b)) return esc(text);
  const n = Number(b);
  return btn(`1d20${n >= 0 ? '+' : ''}${n}`, label, esc(text), 'chk');
}

// Listas "Des +5, Sab +3" ou "Percepção +4, Furtividade +6" (texto cru) → cada bônus clicável
export function rollList(text, prefix = '') {
  return String(text || '').split(/,\s*/).map((part) => {
    const m = /^(.*?)([+\-−–]\s?\d+)\s*$/.exec(part.trim());
    if (!m) return esc(part);
    const name = m[1].trim();
    return `${esc(m[1])}${rollBonus(m[2], `${prefix}${prefix && name ? ' — ' : ''}${name}`)}`;
  }).join(', ');
}

// Liga os cliques (delegação) dentro de `root`. doRoll(expr, label, hidden)
export function bindRolls(root, doRoll) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.rl[data-roll]');
    if (!b || !root.contains(b)) return;
    e.preventDefault();
    e.stopPropagation();
    let expr = b.dataset.roll;
    let label = b.dataset.label || '';
    if (/^1d20/i.test(expr) && (e.ctrlKey || e.metaKey)) {
      expr = expr.replace(/^1d20/i, 'd20adv');
      label += ' (vantagem)';
    } else if (/^1d20/i.test(expr) && e.altKey) {
      expr = expr.replace(/^1d20/i, 'd20dis');
      label += ' (desvantagem)';
    }
    doRoll(expr, label, e.shiftKey);
  });
}
