// Modo tela cheia da mesa virtual: só o mapa (com as cadeiras), avisos de rolagem e lista de iniciativa.
// As rolagens são feitas pelo chat (coluna do jogador ou bloco "Chat e rolagens" do Mestre).
import { openHpPop } from './hp-pop.js';
import { esc, toast, icon } from './util.js';

export function createFullscreen({ frame, mapEl, socket, isGM, me, actions = {} }) {
  const ov = document.createElement('div');
  ov.className = 'fs-overlay';
  // a lista flutuante de iniciativa fica só para os jogadores; o Mestre usa o bloco "Iniciativa" do painel de apoio
  ov.innerHTML = `
    ${isGM ? '' : `<div class="fs-init">
      <div class="fs-init-head"><span>${icon('swords', 'sm')} Iniciativa</span><span class="fs-round"></span><span class="spacer"></span>
        ${isGM ? `<button class="fs-ib" data-a="prev" title="Turno anterior">${icon('chevron-left', 'sm')}</button><button class="fs-ib" data-a="next" title="Próximo turno">${icon('chevron-right', 'sm')}</button>` : ''}
        <button class="fs-ib" data-a="collapse" title="Recolher">${icon('chevron-up', 'sm')}</button></div>
      <ol class="fs-init-list"></ol>
    </div>`}
    <div class="fs-feed"></div>
    `; // Mestre e jogador saem pelo botão de tela cheia da própria barra (ele vira "Sair"); sem botão repetido sobre o mapa
  mapEl.appendChild(ov);

  const list = ov.querySelector('.fs-init-list');
  const feed = ov.querySelector('.fs-feed');
  let active = false;
  let combat = null;
  let collapsed = false;

  const exitBtn = ov.querySelector('.fs-exit');
  if (exitBtn) exitBtn.onclick = () => api.exit();
  ov.querySelectorAll('.fs-ib').forEach((b) => (b.onclick = () => {
    if (b.dataset.a === 'collapse') {
      collapsed = !collapsed;
      renderCombat(combat);
    } else if (actions[b.dataset.a]) actions[b.dataset.a]();
  }));

  function renderCombat(c) {
    combat = c;
    const box = ov.querySelector('.fs-init');
    if (!box) return;
    box.classList.toggle('collapsed', collapsed);
    ov.querySelector('[data-a="collapse"]').innerHTML = icon(collapsed ? 'chevron-down' : 'chevron-up', 'sm');
    if (!c || !c.active || !c.combatants.length) {
      box.classList.add('idle');
      ov.querySelector('.fs-round').textContent = '';
      list.innerHTML = '<li class="none">Fora de combate</li>';
      return;
    }
    box.classList.remove('idle');
    ov.querySelector('.fs-round').textContent = `Rodada ${c.round}`;
    list.innerHTML = c.combatants
      .map((x, i) => {
        const cur = i === c.turn;
        const off = isGM && (x.listHidden || x.hidden);
        const info = isGM ? (x.maxHp ? `${x.hp}/${x.maxHp}` : '') : x.isPlayer && x.maxHp ? `${x.hp}/${x.maxHp}` : x.status || '';
        const mine = me && x.characterId && me.characterId === x.characterId;
        return `<li class="${cur ? 'current' : ''} ${off ? 'off' : ''} ${mine ? 'mine' : ''}">
          <span class="n">${x.init ?? '–'}</span><span class="dot" style="background:${esc(x.color || '#888')}"></span>
          <span class="nm">${esc(x.name)}${(x.conditions || []).map((k) => ` <span class="cond">${esc(k)}</span>`).join('')}</span>
          ${isGM && actions.setHp ? `<button class="fs-hp" data-hpx="${esc(x.id)}" title="Dano, cura ou mudar a vida">${x.maxHp ? esc(`${x.hp}/${x.maxHp}`) : `${icon('heart', 'sm')} PV`}</button>` : info ? `<small>${esc(info)}</small>` : ''}
          ${isGM ? `<button class="fs-ib" data-hide="${esc(x.id)}" title="${x.listHidden ? 'Mostrar na lista dos jogadores' : 'Ocultar da lista dos jogadores'}">${icon(x.listHidden ? 'eye-off' : 'eye', 'sm')}</button>` : ''}
        </li>`;
      })
      .join('');
    list.querySelectorAll('[data-hide]').forEach((b) => (b.onclick = () => actions.toggleListHidden && actions.toggleListHidden(b.dataset.hide)));
    list.querySelectorAll('[data-hpx]').forEach((b) => (b.onclick = () => {
      const x = combat && combat.combatants.find((y) => y.id === b.dataset.hpx);
      if (x) openHpPop(b, x, (p) => actions.setHp(x.id, p));
    }));
  }

  function addRoll(m) {
    if (!active || !m.roll) return;
    const d = document.createElement('div');
    d.className = `fs-roll ${m.roll.crit || ''}`;
    d.innerHTML = `<span class="total">${m.roll.total}</span><span><b style="color:${esc(m.color)}">${esc(m.fromName)}</b>${m.whisper ? ` ${icon('lock', 'sm')}` : ''}<br><small>${esc(m.label ? m.label + ' • ' : '')}${esc(m.roll.expr)}</small></span>`;
    feed.prepend(d);
    while (feed.children.length > 4) feed.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 7000);
    setTimeout(() => d.remove(), 7600);
  }

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && active) api.exit(true);
  });

  const api = {
    get active() {
      return active;
    },
    enter() {
      if (active) return;
      active = true;
      document.body.classList.add('fs-mode');
      frame.classList.add('fs');
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      renderCombat(combat);
      window.dispatchEvent(new Event('mdm:fullscreen'));
    },
    exit(fromBrowser) {
      if (!active) return;
      active = false;
      document.body.classList.remove('fs-mode');
      frame.classList.remove('fs');
      feed.innerHTML = '';
      if (!fromBrowser && document.fullscreenElement) document.exitFullscreen().catch(() => {});
      window.dispatchEvent(new Event('mdm:fullscreen'));
    },
    toggle() {
      active ? api.exit() : api.enter();
    },
    renderCombat,
    addRoll
  };
  return api;
}
