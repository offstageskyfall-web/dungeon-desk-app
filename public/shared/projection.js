// Projeção da arte de um token em tela grande.
// Mestre segurando o clique num token: aparece para todos. Jogador segurando: só para ele.
import { esc, icon, initials } from './util.js';

let current = null;

export function closeProjection() {
  if (!current) return;
  const el = current;
  current = null;
  el.classList.add('out');
  setTimeout(() => el.remove(), 180);
}

/**
 * data: { img, name, color } • opts: { mode: 'local' | 'gm' | 'shared', onCloseAll }
 */
export function showProjection(data, opts = {}) {
  if (current) current.remove();
  const el = document.createElement('div');
  el.className = 'tok-proj';
  const mode = opts.mode || 'local';
  const art = data.img
    ? `<img src="${esc(data.img)}" alt="${esc(data.name || '')}">`
    : `<div class="tp-noimg" style="background:${esc(data.color || '#555')}">${esc(initials(data.name || '?'))}</div>`;
  el.innerHTML = `<div class="tp-box">
      <div class="tp-art">${art}</div>
      ${data.name ? `<div class="tp-name">${esc(data.name)}</div>` : ''}
      <div class="tp-foot">${mode === 'gm' ? `<span class="tp-badge">${icon('eye', 'sm')} Projetando para os jogadores</span><button class="btn small primary" data-a="all">${icon('x', 'sm')} Fechar para todos</button>`
        : mode === 'shared' ? `<span class="tp-badge">${icon('eye', 'sm')} O Mestre está mostrando</span><button class="btn small" data-a="close">Fechar</button>`
        : `<button class="btn small" data-a="close">Fechar</button>`}</div>
    </div>`;
  const close = () => (mode === 'gm' && opts.onCloseAll ? opts.onCloseAll() : closeProjection());
  el.addEventListener('pointerdown', (e) => {
    if (e.target === el) close();
  });
  el.querySelector('[data-a=all]')?.addEventListener('click', close);
  el.querySelector('[data-a=close]')?.addEventListener('click', closeProjection);
  document.body.appendChild(el);
  current = el;
  const onKey = (e) => {
    if (e.key !== 'Escape' || current !== el) return;
    document.removeEventListener('keydown', onKey);
    close();
  };
  document.addEventListener('keydown', onKey);
}

// ---------- a segunda forma se revela ----------
const RISE = 2450; // o token bateu (1,95 s) e está terminando de balançar
const HOLD = 3800; // quanto a arte fica na tela
let pending = 0;
/** d: { id, img, name, clearBg } ou null para cancelar. where(): { x, y, d } do token na tela, ou null */
export function revealForm(d, where) {
  clearTimeout(pending);
  if (current && current.classList.contains('reveal')) closeProjection();
  if (!d || !d.img) return;
  // baixa e decodifica já, durante o salto, para não engasgar na hora de aparecer
  const img = new Image();
  img.src = d.img;
  const ready = img.decode ? img.decode().catch(() => {}) : Promise.resolve();
  const t0 = performance.now();
  const my = (pending = setTimeout(() => ready.then(() => {
    // demorou demais para baixar, foi cancelada, ou o Mestre já está mostrando outra coisa
    if (my !== pending || current || !img.naturalWidth || performance.now() - t0 > RISE + 5000) return;
    const el = document.createElement('div');
    el.className = 'tok-proj reveal';
    el.innerHTML = `<div class="tp-box"><div class="tp-art"></div>${d.name ? `<div class="tp-name">${esc(d.name)}</div>` : ''}</div>`;
    const art = el.querySelector('.tp-art');
    art.appendChild(img);
    // sem arte própria, o ícone da criatura vem como a ficha redonda do token
    if (!d.clearBg && d.img.startsWith('/shared/creature-icons/')) {
      art.classList.add('disc');
      art.style.background = d.color || '#888';
    }
    document.body.appendChild(el);
    current = el;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // do tamanho e lugar do token (recortada em círculo) até o centro da tela
    const from = () => {
      const p = !calm && where();
      const r = art.getBoundingClientRect();
      if (!p || !r.width) return { transform: calm ? 'none' : 'scale(.6)', opacity: 0, clipPath: 'circle(75%)' };
      const side = Math.min(r.width, r.height);
      return { transform: `translate(${p.x - r.left - r.width / 2}px, ${p.y - r.top - r.height / 2}px) scale(${p.d / side})`, opacity: 1, clipPath: `circle(${d.clearBg ? 75 : 50}% at 50% 50%)` };
    };
    const full = { transform: 'none', opacity: 1, clipPath: 'circle(75% at 50% 50%)' };
    const a = from();
    art.animate([a, full], { duration: 620, easing: 'cubic-bezier(.2, .8, .25, 1)', fill: 'backwards' });
    let gone = false;
    const leave = () => {
      if (gone || current !== el) return;
      gone = true;
      current = null;
      document.removeEventListener('keydown', onKey);
      art.getAnimations().forEach((q) => q.cancel());
      art.animate([full, Object.assign(from(), { opacity: 0.2 })], { duration: 420, easing: 'cubic-bezier(.6, 0, .8, .3)', fill: 'forwards' });
      el.classList.add('leave');
      setTimeout(() => el.remove(), 430);
    };
    const onKey = (e) => e.key === 'Escape' && leave();
    document.addEventListener('keydown', onKey);
    el.addEventListener('pointerdown', leave);
    setTimeout(leave, HOLD);
  }), RISE));
}
