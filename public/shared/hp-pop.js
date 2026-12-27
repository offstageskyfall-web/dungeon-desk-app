// Janelinha de vida de um combatente (aberta pelas listas de iniciativa): dano, cura e PV atual/máximo.
// apply({ delta }) ou apply({ hp, maxHp }) é quem salva (no combate do Mestre).
import { icon, esc } from './util.js';

export function openHpPop(anchor, x, apply) {
  const old = document.querySelector('.hp-pop');
  if (old) {
    const same = old.dataset.id === x.id;
    old.close();
    if (same) return;
  }
  const pop = document.createElement('div');
  pop.className = 'hp-pop';
  pop.dataset.id = x.id;
  pop.innerHTML = `<div class="hpp-head"><b>${esc(x.name)}</b><small>${x.maxHp ? `${x.hp ?? 0}/${x.maxHp} PV` : 'sem PV'}</small><button type="button" class="hpp-x" data-a="close" title="Fechar">${icon('x', 'sm')}</button></div>
    <div class="hpp-amt"><input type="number" inputmode="numeric" min="0" placeholder="valor" data-v="amt" title="Enter = dano, Shift+Enter = cura">
      <button type="button" class="btn small danger" data-a="dmg">${icon('minus', 'sm')} Dano</button>
      <button type="button" class="btn small" data-a="heal">${icon('heart', 'sm')} Cura</button></div>
    <div class="hpp-quick">${[-10, -5, -1, 1, 5, 10].map((n) => `<button type="button" data-q="${n}" class="${n < 0 ? 'neg' : 'pos'}">${n > 0 ? '+' : ''}${n}</button>`).join('')}</div>
    <div class="hpp-set"><label>PV atual <input type="number" inputmode="numeric" data-v="hp" value="${x.hp ?? ''}"></label><label>Máximo <input type="number" inputmode="numeric" min="0" data-v="max" value="${x.maxHp ?? ''}"></label></div>`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  const place = () => {
    const top = r.bottom + 6 + pop.offsetHeight > window.innerHeight - 8 ? r.top - pop.offsetHeight - 6 : r.bottom + 6;
    pop.style.top = Math.max(8, top) + 'px';
    pop.style.left = Math.max(8, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8)) + 'px';
  };
  place();
  const amt = pop.querySelector('[data-v=amt]');
  const hpIn = pop.querySelector('[data-v=hp]');
  const maxIn = pop.querySelector('[data-v=max]');
  const head = pop.querySelector('.hpp-head small');
  let cur = { hp: x.hp ?? 0, maxHp: x.maxHp ?? 0 };
  const show = () => {
    head.textContent = cur.maxHp ? `${cur.hp}/${cur.maxHp} PV` : `${cur.hp} PV`;
    if (document.activeElement !== hpIn) hpIn.value = cur.hp;
    if (document.activeElement !== maxIn) maxIn.value = cur.maxHp || '';
  };
  const delta = (d) => {
    if (!d) return;
    cur.hp = Math.max(0, cur.maxHp ? Math.min(cur.maxHp, cur.hp + d) : cur.hp + d);
    apply({ delta: d });
    show();
  };
  const fromAmt = (sign) => {
    const v = Math.abs(Number(amt.value) || 0);
    if (!v) return amt.focus();
    delta(sign * v);
    amt.value = '';
    amt.focus();
  };
  pop.querySelector('[data-a=dmg]').onclick = () => fromAmt(-1);
  pop.querySelector('[data-a=heal]').onclick = () => fromAmt(1);
  pop.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => delta(Number(b.dataset.q))));
  amt.onkeydown = (e) => {
    if (e.key === 'Enter') fromAmt(e.shiftKey ? 1 : -1);
    if (e.key === 'Escape') close();
  };
  const setAbs = () => {
    const hp = Math.max(0, Number(hpIn.value) || 0);
    const maxHp = Math.max(0, Number(maxIn.value) || 0);
    cur = { hp: maxHp ? Math.min(maxHp, hp) : hp, maxHp };
    apply({ hp: cur.hp, maxHp: cur.maxHp });
    show();
  };
  hpIn.onchange = setAbs;
  maxIn.onchange = setAbs;
  const off = (e) => !pop.contains(e.target) && !anchor.contains(e.target) && close();
  const key = (e) => e.key === 'Escape' && close();
  const close = () => {
    pop.remove();
    document.removeEventListener('pointerdown', off, true);
    document.removeEventListener('keydown', key);
  };
  pop.close = close;
  pop.querySelector('[data-a=close]').onclick = close;
  setTimeout(() => {
    document.addEventListener('pointerdown', off, true);
    document.addEventListener('keydown', key);
  }, 0);
  if (!matchMedia('(pointer: coarse)').matches) amt.focus();
  return pop;
}
