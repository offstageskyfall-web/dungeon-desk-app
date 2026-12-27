// Painel do pincel da névoa: o mesmo na mesa virtual e no editor de cenário dos encontros.
import { icon, confirmDialog } from '/shared/util.js';

const PREF = 'mdm.fogTool';
export const FOG_SHAPES = [
  ['smoke', 'Esfumaçado', 'Pincel de fumaça: bordas irregulares e suaves, como névoa de verdade (passe mais vezes para fechar)'],
  ['round', 'Redondo', 'Pincel redondo'],
  ['square', 'Quadrado', 'Pincel quadrado'],
  ['rect', 'Retângulo', 'Retângulo: arraste para marcar uma área'],
  ['lasso', 'Laço', 'Laço: desenhe o contorno de uma área (ex.: uma sala)']
];

// estado inicial com as preferências salvas (tamanho, ferramenta, borda suave, opacidade)
export function fogPrefs(extra = {}) {
  const st = Object.assign({ hide: false, size: 180, shape: 'smoke', soft: false, gmAlpha: 0.55 }, extra);
  try {
    const s = JSON.parse(localStorage.getItem(PREF)) || {};
    for (const k of ['size', 'shape', 'soft', 'gmAlpha']) if (s[k] !== undefined) st[k] = s[k];
  } catch {}
  return st;
}
export function saveFogPrefs(st) {
  try {
    localStorage.setItem(PREF, JSON.stringify({ size: st.size, shape: st.shape, soft: st.soft, gmAlpha: st.gmAlpha }));
  } catch {}
}
export const isBrush = (st) => !['rect', 'lasso'].includes(st.shape);

/**
 * Desenha o painel dentro de `p`.
 * h: { undoCount(), onUndo(), onClose(), onChange(), onCover(), onClear(), showAlpha, onAlpha(), tip }
 */
export function renderFogPanel(p, st, h) {
  const undoN = h.undoCount ? h.undoCount() : 0;
  const brush = isBrush(st);
  p.innerHTML = `<div class="lp-head"><span>${icon('cloud-fog', 'sm')} Névoa de guerra</span><span class="spacer"></span><button type="button" data-a="undo" title="Desfazer (Ctrl+Z)" ${undoN ? '' : 'disabled'}>${icon('rotate-ccw', 'sm')}</button><button type="button" data-a="close" title="Fechar pincel">${icon('x', 'sm')}</button></div>
    <div class="fp-body">
      <div class="fp-modes"><button type="button" data-m="reveal" class="${st.hide ? '' : 'on'}" title="Apaga a névoa (Q alterna)">${icon('eraser', 'sm')} Revelar</button><button type="button" data-m="hide" class="${st.hide ? 'on' : ''}" title="Pinta névoa (Q alterna)">${icon('paintbrush', 'sm')} Ocultar</button></div>
      <div class="fp-label">Ferramenta</div>
      <div class="fp-shapes">${FOG_SHAPES.map(([v, l, tip]) => `<button type="button" data-shape="${v}" class="${st.shape === v ? 'on' : ''}" title="${tip}">${v === 'round' ? '<span class="fp-dot"></span>' : v === 'square' ? '<span class="fp-sq"></span>' : v === 'smoke' ? '<span class="fp-smoke"></span>' : icon(v === 'rect' ? 'maximize' : 'pencil', 'sm')}<small>${l}</small></button>`).join('')}</div>
      ${brush ? `<label class="fp-size">Tamanho <input type="range" min="30" max="800" step="10" value="${st.size}" data-o="size"><small>${st.size}</small></label>
      ${st.shape === 'smoke' ? '<p class="lp-tip" style="padding:4px 0 0">Cada passada adiciona (ou tira) um pouco de névoa: passe mais vezes para fechar de vez.</p>' : `<label class="fp-chk"><input type="checkbox" data-o="soft" ${st.soft ? 'checked' : ''}> Borda suave</label>`}` : `<p class="lp-tip" style="padding:4px 0">${st.shape === 'rect' ? 'Arraste para marcar um retângulo.' : 'Segure e desenhe o contorno; ao soltar, a área é preenchida.'}</p>`}
      ${h.showAlpha ? `<label class="fp-size" title="Só para você: quanto da névoa aparece na sua tela">Névoa na tela <input type="range" min="0.15" max="0.9" step="0.05" value="${st.gmAlpha}" data-o="alpha"><small>${Math.round(st.gmAlpha * 100)}%</small></label>` : ''}
      <div class="fp-all"><button type="button" data-a="cover">Cobrir tudo</button><button type="button" data-a="clear">Revelar tudo</button></div>
      <p class="lp-tip">${h.tip || ''} Atalhos: Ctrl+Z desfaz • [ e ] tamanho • Q revelar/ocultar.</p>
    </div>`;
  const q = (s) => p.querySelector(s);
  q('[data-a=close]').onclick = () => h.onClose && h.onClose();
  q('[data-a=undo]').onclick = () => h.onUndo && h.onUndo();
  p.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => {
    st.hide = b.dataset.m === 'hide';
    h.onChange && h.onChange();
  }));
  p.querySelectorAll('[data-shape]').forEach((b) => (b.onclick = () => {
    st.shape = b.dataset.shape;
    saveFogPrefs(st);
    h.onChange && h.onChange();
  }));
  const size = q('[data-o=size]');
  if (size) size.oninput = () => {
    st.size = Number(size.value);
    size.nextElementSibling.textContent = st.size;
    saveFogPrefs(st);
    h.onChange && h.onChange(true);
  };
  const soft = q('[data-o=soft]');
  if (soft) soft.onchange = () => {
    st.soft = soft.checked;
    saveFogPrefs(st);
    h.onChange && h.onChange(true);
  };
  const alpha = q('[data-o=alpha]');
  if (alpha) alpha.oninput = () => {
    st.gmAlpha = Number(alpha.value);
    alpha.nextElementSibling.textContent = Math.round(st.gmAlpha * 100) + '%';
    saveFogPrefs(st);
    h.onAlpha && h.onAlpha();
  };
  q('[data-a=cover]').onclick = () => h.onCover && h.onCover();
  q('[data-a=clear]').onclick = async () => {
    if (!(await confirmDialog('Revelar o mapa inteiro (remover toda a névoa)? Dá para desfazer com Ctrl+Z.'))) return;
    h.onClear && h.onClear();
  };
}

// Atalhos do pincel. Devolve true se tratou a tecla.
export function fogKey(e, st, h) {
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'range' && a.type !== 'checkbox') return false;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    e.stopPropagation();
    h.onUndo && h.onUndo();
    return true;
  }
  if (e.key === '[' || e.key === ']') {
    st.size = Math.max(30, Math.min(800, st.size + (e.key === ']' ? 20 : -20)));
    saveFogPrefs(st);
    h.onChange && h.onChange();
    return true;
  }
  if (e.key.toLowerCase() === 'q' && !e.ctrlKey && !e.altKey) {
    st.hide = !st.hide;
    h.onChange && h.onChange();
    return true;
  }
  return false;
}
