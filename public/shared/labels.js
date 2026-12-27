// Etiquetas coloridas: frases curtas como "Em guerra com o Clã Rubro" ou "Líder da Guilda", com uma cor.
// Ficam em NPCs e nos blocos do Caderno, no campo "labels": [{ t: texto, c: cor }].
// A mesma etiqueta (mesmo texto) usa a mesma cor em todo lugar: ao escrever, o editor sugere as que já existem.
import { esc, icon } from './util.js';

export const LABEL_COLORS = [
  ['#e53935', 'Vermelho'], ['#fb8c00', 'Laranja'], ['#fdd835', 'Amarelo'], ['#43a047', 'Verde'], ['#26a69a', 'Verde-água'],
  ['#1e88e5', 'Azul'], ['#8e24aa', 'Roxo'], ['#ec407a', 'Rosa'], ['#8d6e63', 'Marrom'], ['#78909c', 'Cinza']
];
const key = (t) => String(t || '').trim().toLowerCase();

// limpa o que veio salvo (também aceita textos soltos)
export function cleanLabels(list) {
  const out = [];
  const seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const t = String(typeof x === 'string' ? x : (x && x.t) || '').trim().slice(0, 60);
    if (!t || seen.has(key(t))) continue;
    seen.add(key(t));
    const c = x && /^#[0-9a-f]{6}$/i.test(x.c || '') ? x.c : LABEL_COLORS[out.length % LABEL_COLORS.length][0];
    out.push({ t, c });
  }
  return out.slice(0, 20);
}

// todas as etiquetas de uma lista de documentos: [{ t, c, n }] (n = quantos usam), mais usadas primeiro
export function collectLabels(...lists) {
  const m = new Map();
  for (const list of lists) for (const d of list || []) for (const l of cleanLabels(d && d.labels)) {
    const k = key(l.t);
    const cur = m.get(k);
    if (cur) cur.n++;
    else m.set(k, { t: l.t, c: l.c, n: 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.t.localeCompare(b.t));
}

// texto escuro em cores claras (amarelo), claro nas demais
const ink = (c) => {
  const h = String(c || '#888888').replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
  return 0.299 * r + 0.587 * g + 0.114 * b > 165 ? '#1a1a1a' : '#fff';
};
export const labelStyle = (c) => `--lc:${esc(c)};--li:${ink(c)}`;

// etiquetas só para ver (cartões, árvore, quadro)
// link: a etiqueta vira botão que abre o bloco dela no Caderno (data-lgo, tratado em gm.js)
export function labelChips(list, { max = 0, small = false, link = false } = {}) {
  const l = cleanLabels(list);
  if (!l.length) return '';
  const shown = max ? l.slice(0, max) : l;
  const chip = (x) => (link
    ? `<button type="button" class="lbl-chip go" style="${labelStyle(x.c)}" data-lgo="${esc(x.t)}" data-lgc="${esc(x.c)}" title="Abrir “${esc(x.t)}” no Caderno (descrição e todos os NPCs com esta etiqueta)">${esc(x.t)}</button>`
    : `<span class="lbl-chip" style="${labelStyle(x.c)}" title="${esc(x.t)}">${esc(x.t)}</span>`);
  return `<span class="lbls${small ? ' sm' : ''}">${shown.map(chip).join('')}${max && l.length > max ? `<span class="lbl-more" title="${esc(l.slice(max).map((x) => x.t).join(', '))}">+${l.length - max}</span>` : ''}</span>`;
}

// editor: etiquetas com × para tirar, clique para trocar a cor, e um campo com sugestões para pôr novas
// opts: { value, suggest: [{t,c}], onChange(list) }. Devolve { get() }.
// linkable: o texto da etiqueta abre o bloco dela no Caderno (fora de janelas de formulário)
export function labelEditor(host, { value = [], suggest = [], onChange = () => {}, linkable = false } = {}) {
  let list = cleanLabels(value);
  host.classList.add('lbl-ed');
  const sugBy = new Map(suggest.map((s) => [key(s.t), s]));
  const draw = () => {
    host.innerHTML = `${list.map((x, i) => `<span class="lbl-chip ed" style="${labelStyle(x.c)}"><button type="button" class="lbl-c" data-c="${i}" title="Trocar a cor"></button>${linkable ? `<span class="lbl-t" data-lgo="${esc(x.t)}" data-lgc="${esc(x.c)}" title="Abrir o bloco desta etiqueta">${esc(x.t)}</span>` : esc(x.t)}<button type="button" class="lbl-x" data-x="${i}" title="Tirar esta etiqueta">${icon('x', 'sm')}</button></span>`).join('')}
      <span class="lbl-add"><input type="text" maxlength="60" placeholder="${list.length ? '+ etiqueta' : 'Nova etiqueta (ex.: Líder da Guilda)'}" autocomplete="off"><div class="lbl-sug" hidden></div></span>`;
    const inp = host.querySelector('input');
    const sug = host.querySelector('.lbl-sug');
    const add = (t, c) => {
      t = String(t || '').trim();
      if (!t || list.some((x) => key(x.t) === key(t))) return;
      const known = sugBy.get(key(t));
      const used = new Set(list.map((x) => x.c));
      const free = (LABEL_COLORS.find(([cc]) => !used.has(cc)) || LABEL_COLORS[list.length % LABEL_COLORS.length])[0];
      list.push({ t: t.slice(0, 60), c: c || (known && known.c) || free });
      onChange(list.slice());
      draw();
      host.querySelector('input').focus();
    };
    let pick = -1;
    const showSug = () => {
      const raw = inp.value.trim();
      const q = key(raw);
      const opts = suggest.filter((s) => !list.some((x) => key(x.t) === key(s.t)) && (!q || key(s.t).includes(q))).slice(0, 8);
      // texto novo (que não é igual a uma sugestão): última opção "Criar ..."
      if (raw && !opts.some((s) => key(s.t) === q) && !list.some((x) => key(x.t) === q)) opts.push({ t: raw, create: true });
      // com algo digitado, Enter escolhe a primeira opção (a sugestão mais parecida, ou criar)
      pick = q && opts.length ? 0 : -1;
      sug.hidden = !opts.length || document.activeElement !== inp;
      sug.innerHTML = opts.map((s, i) => `<button type="button" data-s="${i}" class="${i === pick ? 'on' : ''}">${s.create ? `<span class="lbl-new">${icon('plus', 'sm')} Criar <b>${esc(s.t)}</b></span>` : `<span class="lbl-chip" style="${labelStyle(s.c)}">${esc(s.t)}</span>${s.n ? `<small>${s.n}</small>` : ''}`}</button>`).join('');
      sug.querySelectorAll('[data-s]').forEach((b) => (b.onmousedown = (e) => {
        e.preventDefault();
        const s = opts[b.dataset.s];
        add(s.t, s.create ? null : s.c);
      }));
      sug._opts = opts;
    };
    inp.oninput = showSug;
    inp.onfocus = showSug;
    inp.onblur = () => setTimeout(() => (sug.hidden = true), 120);
    inp.onkeydown = (e) => {
      const opts = sug._opts || [];
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opts.length && !sug.hidden) {
        e.preventDefault();
        pick = (pick + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
        sug.querySelectorAll('[data-s]').forEach((b, i) => b.classList.toggle('on', i === pick));
      } else if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        e.stopPropagation();
        if (pick >= 0 && opts[pick] && !sug.hidden) add(opts[pick].t, opts[pick].create ? null : opts[pick].c);
        else add(inp.value);
      } else if (e.key === 'Backspace' && !inp.value && list.length) {
        list.pop();
        onChange(list.slice());
        draw();
        host.querySelector('input').focus();
      } else if (e.key === 'Escape' && !sug.hidden) {
        e.stopPropagation();
        sug.hidden = true;
      }
    };
    host.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => {
      list.splice(Number(b.dataset.x), 1);
      onChange(list.slice());
      draw();
    }));
    host.querySelectorAll('[data-c]').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      colorPop(b, list[b.dataset.c].c, (c) => {
        list[b.dataset.c].c = c;
        onChange(list.slice());
        draw();
      });
    }));
  };
  draw();
  return {
    get: () => {
      // texto digitado e não confirmado também entra
      const v = host.querySelector('input') && host.querySelector('input').value.trim();
      if (v && !list.some((x) => key(x.t) === key(v))) list.push({ t: v.slice(0, 60), c: (sugBy.get(key(v)) || {}).c || LABEL_COLORS[list.length % LABEL_COLORS.length][0] });
      return list.slice();
    }
  };
}

function colorPop(anchor, cur, onPick) {
  document.querySelectorAll('.lbl-pop').forEach((x) => x.remove());
  const pop = document.createElement('div');
  pop.className = 'lbl-pop';
  pop.innerHTML = LABEL_COLORS.map(([c, n]) => `<button type="button" title="${esc(n)}" style="background:${c}" class="${c === cur ? 'on' : ''}" data-c="${c}"></button>`).join('');
  // dentro de uma janela (dialog) o pop precisa ficar nela, senão some atrás
  (anchor.closest('dialog') || document.body).appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(r.left, innerWidth - pop.offsetWidth - 6) + 'px';
  pop.style.top = r.bottom + 6 + 'px';
  const close = () => {
    pop.remove();
    document.removeEventListener('pointerdown', off, true);
  };
  const off = (e) => !pop.contains(e.target) && close();
  pop.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => {
    onPick(b.dataset.c);
    close();
  }));
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
}
