// Cadeiras em volta da mesa virtual. Ficam numa moldura colada às bordas do mapa, fora da área
// rolável/infinita, e definem de onde sai a voz de cada um no áudio espacial (modo "cadeiras").
import { esc, initials, icon } from './util.js';

// Posições normalizadas no retângulo da mesa (-1..1). Topo e base: 4 cadeiras; laterais: 2.
export const SEATS = [
  { side: 'top', x: -0.75, y: -1 }, { side: 'top', x: -0.25, y: -1 }, { side: 'top', x: 0.25, y: -1 }, { side: 'top', x: 0.75, y: -1 },
  { side: 'right', x: 1, y: -0.4 }, { side: 'right', x: 1, y: 0.4 },
  { side: 'bottom', x: -0.75, y: 1 }, { side: 'bottom', x: -0.25, y: 1 }, { side: 'bottom', x: 0.25, y: 1 }, { side: 'bottom', x: 0.75, y: 1 },
  { side: 'left', x: -1, y: -0.4 }, { side: 'left', x: -1, y: 0.4 }
];

export function seatIndexOf(table, userId) {
  const seats = (table && table.seats) || {};
  const k = Object.keys(seats).find((i) => seats[i].id === userId);
  return k === undefined ? -1 : Number(k);
}

// Envolve o elemento do mapa numa moldura com as cadeiras. Retorna { frame, render }.
export function createSeatFrame(mapEl, { socket, isGM, me, onContext }) {
  const frame = document.createElement('div');
  frame.className = 'table-frame';
  mapEl.parentNode.insertBefore(frame, mapEl);
  frame.innerHTML = `<div class="seat-strip top"></div><div class="seat-strip left"></div><div class="seat-strip right"></div><div class="seat-strip bottom"></div><button type="button" class="seat-tab"></button>`;
  frame.appendChild(mapEl);
  mapEl.classList.add('frame-map');

  // Lingueta para recolher/mostrar a borda de cadeiras (lembrada entre sessões).
  // Jogador no celular: o anel começa recolhido (o mapa fica com a tela toda) e a escolha é guardada à parte.
  const tab = frame.querySelector('.seat-tab');
  const phone = !isGM && matchMedia('(max-width: 700px), (max-height: 520px) and (orientation: landscape)').matches;
  const COLL = phone ? 'mdm.seatsCollapsed.cel' : 'mdm.seatsCollapsed';
  const setCollapsed = (on) => {
    frame.classList.toggle('seats-collapsed', on);
    tab.innerHTML = icon(on ? 'chevron-down' : 'chevron-up', 'sm');
    tab.title = on ? 'Mostrar cadeiras' : 'Esconder cadeiras';
    tab.setAttribute('aria-label', tab.title);
    window.dispatchEvent(new Event('resize'));
  };
  let saved = null;
  try {
    saved = localStorage.getItem(COLL);
  } catch {}
  setCollapsed(saved == null ? phone : saved === '1');
  tab.onclick = () => {
    const on = !frame.classList.contains('seats-collapsed');
    setCollapsed(on);
    try {
      localStorage.setItem(COLL, on ? '1' : '0');
    } catch {}
  };
  const strips = { top: frame.querySelector('.top'), left: frame.querySelector('.left'), right: frame.querySelector('.right'), bottom: frame.querySelector('.bottom') };

  let last = { table: null, presence: [], speaking: new Set() };

  function render(table = last.table, presence = last.presence, speaking = last.speaking) {
    last = { table, presence, speaking };
    const on = table && (table.audioMode || (table.spatial ? 'tokens' : 'off')) === 'seats';
    frame.classList.toggle('seats-on', !!on);
    // jogador ainda sem cadeira: com o anel recolhido, a lingueta pulsa para lembrar de escolher uma
    tab.classList.toggle('attn', !!on && !isGM && seatIndexOf(table, me.id) < 0);
    if (!on) return;
    const seats = table.seats || {};
    const online = new Set(presence.map((p) => p.id));
    const mineIdx = seatIndexOf(table, me.id);
    for (const s of Object.values(strips)) s.innerHTML = '';
    SEATS.forEach((seat, i) => {
      const occ = seats[i];
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.i = i;
      const mine = occ && occ.id === me.id;
      b.className = `seat ${occ ? 'taken' : 'free'} ${mine ? 'mine' : ''} ${occ && speaking.has(occ.id) ? 'speaking' : ''} ${occ && !online.has(occ.id) ? 'offline' : ''}`;
      if (occ) {
        const pr = presence.find((p) => p.id === occ.id);
        const img = pr && pr.portrait;
        b.innerHTML = `<span class="seat-av${img ? ' img' : ''}" style="background:${esc(occ.color || '#888')}${img ? ` url(&quot;${esc(String(img).replace(/["\\]/g, ''))}&quot;) center/cover no-repeat` : ''}">${img ? '' : esc(initials(occ.name))}</span><span class="seat-name">${esc(occ.name)}</span>`;
        b.title = mine ? 'Sua cadeira (clique para levantar)' : `${occ.name}${online.has(occ.id) ? '' : ' (desconectado)'}`;
      } else {
        b.innerHTML = `<span class="seat-av">${icon('armchair', 'sm')}</span><span class="seat-name">${mineIdx < 0 ? 'Sentar' : 'Trocar'}</span>`;
        b.title = 'Sentar aqui: sua voz sai deste lado da mesa';
      }
      b.onclick = () => {
        if (mine) socket.emit('seat:take', null);
        else if (!occ) socket.emit('seat:take', i);
      };
      b.oncontextmenu = (e) => {
        e.preventDefault();
        if (isGM && occ && onContext) onContext(i, occ, e);
      };
      strips[seat.side].appendChild(b);
    });
  }

  return { frame, render };
}
