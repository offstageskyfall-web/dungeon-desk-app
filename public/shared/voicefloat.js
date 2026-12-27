// Janela flutuante do chat de voz: arrastável, minimizável, com posição lembrada.
import { esc, toast, initials, icon } from './util.js';

const KEY = 'mdm.voiceFloat';
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};
const save = (v) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
};

// Com `container`, o painel fica embutido (sem arrastar) — usado na lateral esquerda do Mestre.
// Com `compact`, vira uma barra horizontal (botões + avatares) — usada na barra superior do jogador.
export function createVoiceFloat({ voice, me, container = null, compact = false, avatarOf = () => null }) {
  // fundo do avatar: imagem do token (se houver) sobre a cor da pessoa
  const avBg = (p) => {
    const img = avatarOf(p.id);
    return `background:${esc(p.color)}${img ? ` url(&quot;${esc(String(img).replace(/["\\]/g, ''))}&quot;) center/cover no-repeat` : ''}`;
  };
  const pref = load();
  const docked = !!container;
  const el = document.createElement('div');
  el.className = compact ? 'voice-bar' : 'voice-float' + (docked ? ' docked' : '');
  el.hidden = !docked;
  el.innerHTML = compact
    ? `<span class="vb-label" title="Voz da mesa">${icon('radio', 'sm')}</span>
      <button class="btn small primary" data-v="join">${icon('mic', 'sm')} Entrar na voz</button>
      <button class="btn small icon" data-v="mute" title="Microfone (atalho: M)" hidden></button>
      <button class="btn small icon" data-v="deaf" title="Ensurdecer" hidden></button>
      <button class="btn small icon" data-v="cam" title="Câmera" hidden></button>
      <button class="btn small icon" data-v="leave" title="Sair da voz" hidden>${icon('phone-off', 'sm')}</button>
      <div class="people vb-people"></div>`
    : `
    <div class="vf-head" ${docked ? '' : 'title="Arraste para mover"'}>${docked ? '' : icon('grip-horizontal', 'sm')}<span>${icon('radio', 'sm')} Voz da mesa</span><span class="spacer"></span>
      <button class="vf-min" title="Minimizar">${icon('chevron-down', 'sm')}</button></div>
    <div class="vf-body">
      <div class="voice-actions">
        <button class="btn primary" data-v="join">${icon('mic', 'sm')} Entrar na voz</button>
        <button class="btn icon" data-v="mute" title="Microfone (atalho: M)" hidden></button>
        <button class="btn icon" data-v="deaf" title="Ensurdecer" hidden></button>
        <button class="btn icon" data-v="cam" title="Câmera" hidden></button>
        <button class="btn icon" data-v="leave" title="Sair da voz" hidden>${icon('phone-off', 'sm')}</button>
      </div>
      <ul class="people"></ul>
    </div>`;
  (container || document.body).appendChild(el);
  const people = el.querySelector('.people');
  const btn = (k) => el.querySelector(`[data-v="${k}"]`);
  let presence = [];
  let minimized = !!pref.min;

  // posição
  const place = (x, y) => {
    if (docked) return { x, y };
    const w = el.offsetWidth || 280;
    const h = el.offsetHeight || 60;
    x = Math.max(4, Math.min(window.innerWidth - w - 4, x));
    y = Math.max(4, Math.min(window.innerHeight - h - 4, y));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    return { x, y };
  };
  const head = el.querySelector('.vf-head');
  if (head) head.addEventListener('pointerdown', (e) => {
    if (docked || e.target.closest('button')) return;
    const r = el.getBoundingClientRect();
    const ox = e.clientX - r.left;
    const oy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    const move = (ev) => place(ev.clientX - ox, ev.clientY - oy);
    const up = (ev) => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      const p = place(ev.clientX - ox, ev.clientY - oy);
      save(Object.assign(load(), p));
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
  });
  window.addEventListener('resize', () => {
    if (!el.hidden) place(parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0);
  });

  if (!compact) el.querySelector('.vf-min').onclick = () => {
    minimized = !minimized;
    save(Object.assign(load(), { min: minimized }));
    render();
  };

  btn('join').onclick = async () => {
    try {
      await voice.join();
    } catch (err) {
      toast('Não foi possível acessar o microfone: ' + err.message, 'error');
    }
  };
  btn('leave').onclick = () => voice.leave();
  btn('mute').onclick = () => voice.setMuted(!voice.muted);
  btn('deaf').onclick = () => voice.setDeafened(!voice.deafened);
  btn('cam').onclick = async () => {
    try {
      await voice.setCamera(!voice.cam);
    } catch (err) {
      toast(err && err.name === 'NotAllowedError' ? 'O acesso à câmera foi negado. Libere a câmera nas permissões do navegador.' : 'Não foi possível ligar a câmera: ' + (err && err.message), 'error');
    }
  };
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'm' && voice.active && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) voice.setMuted(!voice.muted);
  });

  function renderPeople() {
    if (compact) return renderBar();
    people.innerHTML = presence
      .slice()
      .sort((a, b) => (b.gm ? 1 : 0) - (a.gm ? 1 : 0))
      .map((p) => {
        const speaking = voice.speaking.has(p.id);
        const peer = voice.peers.get(p.id);
        const far = peer && peer.audible !== undefined && peer.audible < 0.05 && p.voice;
        const linking = voice.active && p.voice && p.id !== me.id && (!peer || !peer.pc || peer.pc.connectionState !== 'connected');
        const vol = voice.volumes.has(p.id) ? voice.volumes.get(p.id) : 1;
        const state = p.voice ? (p.muted ? `<span class="off">${icon('mic-off')}</span>` : `<span class="live">${icon('mic')}</span>`) : '';
        return `<li class="${speaking ? 'speaking' : ''} ${far ? 'far' : ''}">
          <span class="avatar${avatarOf(p.id) ? ' img' : ''}" style="${avBg(p)}">${avatarOf(p.id) ? '' : esc(initials(p.characterName || p.name))}</span>
          <span class="pname"><span>${esc(p.characterName || p.name)}${p.gm ? icon('crown', 'crown') : ''}</span>${p.characterName ? `<small>${esc(p.name)}</small>` : ''}${p.gm ? '<small>Mestre</small>' : ''}</span>
          <span class="pstate">${linking ? '<small class="linking" title="Conectando o áudio com esta pessoa (refaz sozinho se a internet oscilar)">conectando…</small>' : ''}${far ? '<small title="Longe demais para ouvir">longe</small>' : ''}${state}</span>
          ${voice.active && p.voice && p.id !== me.id ? `<input type="range" min="0" max="1.5" step="0.05" value="${vol}" data-vol="${esc(p.id)}" title="Volume">` : ''}
        </li>`;
      })
      .join('');
    people.querySelectorAll('[data-vol]').forEach((r) => (r.oninput = () => voice.setPeerVolume(r.dataset.vol, Number(r.value))));
  }

  // Modo barra: só quem está na chamada aparece, como avatares (borda verde = falando).
  let volPop = null;
  function renderBar() {
    const inVoice = presence.filter((p) => p.voice).sort((a, b) => (b.gm ? 1 : 0) - (a.gm ? 1 : 0));
    people.innerHTML = inVoice
      .map((p) => {
        const speaking = voice.speaking.has(p.id);
        const peer = voice.peers.get(p.id);
        const far = peer && peer.audible !== undefined && peer.audible < 0.05;
        const linking = voice.active && p.id !== me.id && (!peer || !peer.pc || peer.pc.connectionState !== 'connected');
        const nm = p.characterName || p.name;
        const img = avatarOf(p.id);
        return `<button type="button" class="vb-av ${speaking ? 'speaking' : ''} ${far ? 'far' : ''} ${linking ? 'linking' : ''} ${p.muted ? 'muted' : ''}" data-p="${esc(p.id)}" title="${esc(nm)}${p.gm ? ' (Mestre)' : ''}${p.muted ? ' • mudo' : ''}${far ? ' • longe demais' : ''}${linking ? ' • conectando o áudio…' : ''}"
          style="${avBg(p)}">${img ? '' : esc(initials(nm))}${p.gm ? `<i class="vb-crown">${icon('crown')}</i>` : ''}${p.muted ? `<i class="vb-mute">${icon('mic-off')}</i>` : ''}</button>`;
      })
      .join('') || (voice.active ? '' : '<span class="vb-none">ninguém na voz</span>');
    people.querySelectorAll('[data-p]').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const id = b.dataset.p;
      if (volPop) volPop.remove();
      if (!voice.active || id === me.id || (volPop && volPop.dataset.p === id)) return (volPop = null);
      const p = presence.find((x) => x.id === id);
      const vol = voice.volumes.has(id) ? voice.volumes.get(id) : 1;
      volPop = document.createElement('div');
      volPop.className = 'vb-pop';
      volPop.dataset.p = id;
      volPop.innerHTML = `<b>${esc(p ? p.characterName || p.name : '')}</b><label>${icon('volume-2', 'sm')}<input type="range" min="0" max="1.5" step="0.05" value="${vol}"></label>`;
      const r = b.getBoundingClientRect();
      volPop.style.left = Math.max(8, r.left + r.width / 2 - 100) + 'px';
      volPop.style.top = r.bottom + 8 + 'px';
      document.body.appendChild(volPop);
      if (r.bottom + 8 + volPop.offsetHeight > window.innerHeight - 8) volPop.style.top = Math.max(8, r.top - volPop.offsetHeight - 8) + 'px';
      volPop.querySelector('input').oninput = (ev) => voice.setPeerVolume(id, Number(ev.target.value));
      volPop.onclick = (ev) => ev.stopPropagation();
    }));
  }
  document.addEventListener('click', () => {
    if (volPop) {
      volPop.remove();
      volPop = null;
    }
  });

  function render() {
    if (!compact) {
      el.classList.toggle('min', minimized);
      el.querySelector('.vf-min').innerHTML = icon(minimized ? 'chevron-up' : 'chevron-down', 'sm');
      el.querySelector('.vf-min').title = minimized ? 'Expandir' : 'Minimizar';
    }
    btn('join').hidden = voice.active;
    btn('mute').hidden = btn('deaf').hidden = btn('leave').hidden = btn('cam').hidden = !voice.active;
    btn('cam').innerHTML = icon(voice.cam ? 'video' : 'video-off', 'sm');
    btn('cam').classList.toggle('on', !!voice.cam);
    btn('cam').title = voice.cam ? 'Desligar a câmera' : 'Ligar a câmera';
    btn('mute').innerHTML = icon(voice.muted ? 'mic-off' : 'mic', 'sm');
    btn('mute').classList.toggle('off', voice.muted);
    btn('deaf').innerHTML = icon(voice.deafened ? 'headphone-off' : 'headphones', 'sm');
    btn('deaf').classList.toggle('off', voice.deafened);
    renderPeople();
  }

  return {
    el,
    show() {
      if (docked) {
        el.hidden = false;
        return render();
      }
      if (!el.hidden) return;
      el.hidden = false;
      const p = load();
      place(p.x ?? window.innerWidth - el.offsetWidth - 360, p.y ?? 80);
      render();
    },
    hide() {
      if (!docked) el.hidden = true;
    },
    setPresence(list) {
      presence = list;
      renderPeople();
    },
    render,
    renderPeople
  };
}
