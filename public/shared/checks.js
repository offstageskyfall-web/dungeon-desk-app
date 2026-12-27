// "Pedir teste": o Mestre pede um teste (perícia, atributo ou resistência) e os resultados chegam numa lista só.
// Mestre: requestCheckDialog() + painel de resultados • Jogador: janela com o botão de rolar já com o bônus da ficha.
import { esc, icon, toast, formDialog } from './util.js';

const R = window.Rules;
export const CHECK_OPTIONS = () => [
  ...R.SKILLS.map((s) => [`skill:${s.name}`, `Perícia — ${s.name}`]),
  ...R.ABILITIES.map((a) => [`ability:${a.key}`, `Atributo — ${a.name}`]),
  ...R.ABILITIES.map((a) => [`save:${a.key}`, `Resistência — ${a.name}`])
];
const labelOf = (kind, key) => (kind === 'skill' ? key : kind === 'ability' ? `${(R.ABILITIES.find((a) => a.key === key) || {}).name}` : `Resistência de ${(R.ABILITIES.find((a) => a.key === key) || {}).name}`);

// ---------- Mestre ----------
export async function requestCheckDialog(socket, chars) {
  const v = await formDialog({
    title: 'Pedir teste',
    fields: [
      { key: 'what', label: 'Teste', type: 'select', wide: true, options: CHECK_OPTIONS() },
      { key: 'dc', label: 'CD (opcional)', type: 'number' },
      { key: 'showDc', label: 'Mostrar a CD aos jogadores', type: 'checkbox' },
      { key: 'secret', label: 'Secreto: só você vê os resultados', type: 'checkbox' },
      { key: 'to', label: 'Quem rola? (nenhum marcado = todos)', type: 'checks', wide: true, options: chars.map((c) => [c.id, c.name, [c.race, c.cls].filter(Boolean).join(' • ')]), empty: 'Nenhum personagem: vai para todos.' }
    ],
    values: { what: 'skill:Percepção' },
    submitLabel: 'Pedir agora'
  });
  if (!v) return;
  const [kind, key] = String(v.what).split(':');
  socket.emit('check:request', { kind, key, label: labelOf(kind, key), dc: v.dc, showDc: v.showDc, secret: v.secret, to: v.to });
  toast('Teste pedido: os resultados aparecem no canto da tela');
}

// painel flutuante com os resultados do último pedido
let panel = null;
export function showCheckResults(req, chars) {
  if (!panel) {
    panel = document.createElement('div');
    panel.className = 'chk-panel';
    document.body.appendChild(panel);
  }
  const expected = req.to ? chars.filter((c) => req.to.includes(c.id)) : chars;
  const rows = expected.map((c) => ({ name: c.name, r: req.results[c.id] }));
  // quem rolou sem estar na lista (jogador sem personagem, por exemplo)
  for (const [k, r] of Object.entries(req.results)) if (!expected.some((c) => c.id === k)) rows.push({ name: r.name, r });
  rows.sort((a, b) => (b.r ? b.r.total : -99) - (a.r ? a.r.total : -99));
  const done = rows.filter((x) => x.r).length;
  panel.innerHTML = `<div class="chk-head">${icon('dices', 'sm')} <b>${esc(req.label)}</b>${req.dc ? ` <span class="tag">CD ${req.dc}</span>` : ''}${req.secret ? ` <span class="tag">${icon('lock', 'sm')} secreto</span>` : ''}<span class="spacer"></span><small>${done}/${rows.length}</small><button type="button" data-x title="Fechar">${icon('x', 'sm')}</button></div>
    <ul>${rows.map(({ name, r }) => {
      const ok = r && req.dc ? r.total >= req.dc : null;
      return `<li class="${r ? '' : 'wait'}"><span>${esc(name)}</span>${r ? `<b>${r.total}</b>${r.mode ? `<small>${r.mode === 'adv' ? 'vant.' : 'desv.'}</small>` : ''}${ok === null ? '' : `<span class="tg-res ${ok ? 'hit' : 'miss'}">${ok ? 'passou' : 'falhou'}</span>`}` : '<small>aguardando…</small>'}</li>`;
    }).join('')}</ul>`;
  panel.querySelector('[data-x]').onclick = () => {
    panel.remove();
    panel = null;
  };
}

// ---------- Jogador ----------
// bônus do teste a partir da ficha (Rules.compute)
export function checkBonus(doc, comp, req) {
  // personagem sem ficha completa (sem classe, mesmo que já tenha uma ficha em branco salva):
  // só dá para tirar a Percepção da passiva
  if (!doc || !doc.sheet || !doc.sheet.classId) return req.kind === 'skill' && req.key === 'Percepção' && Number(doc && doc.passive) ? Number(doc.passive) - 10 : 0;
  try {
    const c = R.compute(doc.sheet, comp);
    if (req.kind === 'skill') return (c.skills.find((s) => s.name === req.key) || {}).bonus ?? 0;
    if (req.kind === 'save') return (c.saves.find((s) => s.key === req.key) || {}).bonus ?? 0;
    return c.mods[req.key] ?? 0;
  } catch {
    return 0;
  }
}
export function showCheckRequest(req, { bonus, roll }) {
  const dlg = document.createElement('dialog');
  dlg.className = 'modal chk-modal mesh-frame';
  const sign = (n) => (n >= 0 ? '+' + n : String(n));
  dlg.innerHTML = `<form method="dialog"><p class="eyebrow">${icon('dices', 'sm')} O Mestre pede um teste</p>
    <h2>${esc(req.label)}${req.dc ? ` <small>CD ${req.dc}</small>` : ''}</h2>
    ${req.secret ? `<p class="muted small">${icon('lock', 'sm')} Teste secreto: só o Mestre vê o resultado.</p>` : ''}
    <label class="chk-mod">Bônus <input type="number" value="${bonus}" data-mod></label>
    <div class="chk-btns"><button type="button" class="btn" data-m="dis">Desvantagem</button><button type="button" class="btn primary big" data-m="">${icon('dices', 'sm')} Rolar <span data-lbl>${sign(bonus)}</span></button><button type="button" class="btn" data-m="adv">Vantagem</button></div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn ghost" value="cancel">Agora não</button></div></form>`;
  document.body.appendChild(dlg);
  const mod = dlg.querySelector('[data-mod]');
  mod.oninput = () => (dlg.querySelector('[data-lbl]').textContent = sign(Number(mod.value) || 0));
  dlg.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => {
    roll(Number(mod.value) || 0, b.dataset.m || null);
    dlg.close();
  }));
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}
