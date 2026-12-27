// Janela com os atalhos de teclado da mesa (tecla ? ou botão "Atalhos"). groups = [[título, [[teclas, o que faz], ...]], ...]
import { esc, icon } from './util.js';

export function showShortcuts(groups, note = '') {
  document.querySelectorAll('dialog.kb-sheet').forEach((d) => d.remove());
  const dlg = document.createElement('dialog');
  dlg.className = 'modal kb-sheet';
  const keys = (k) => String(k).split(' / ').map((part) => part.split('+').map((x) => `<kbd>${esc(x)}</kbd>`).join('+')).join(' / ');
  dlg.innerHTML = `<form method="dialog"><h3>${icon('keyboard')} Atalhos da mesa</h3>
    <div class="kb-cols">${groups.filter((g) => g[1].length).map(([title, rows]) => `<section><h4>${esc(title)}</h4>${rows.map(([k, d]) => `<div class="kb-row"><span>${esc(d)}</span><span>${keys(k)}</span></div>`).join('')}</section>`).join('')}</div>
    ${note ? `<p class="muted small" style="margin:10px 0 0">${esc(note)}</p>` : ''}
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" value="ok">Fechar</button></div></form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}
