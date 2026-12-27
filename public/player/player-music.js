// Música da mesa no aparelho do jogador: mini player embutido na barra de cima (aparece só quando o Mestre toca algo),
// com volume e mudo próprios, que valem só para este aparelho.
import { icon, esc } from '/shared/util.js';
import { createMusicPlayer } from '/shared/music.js';
import { createLayerManager } from '/shared/music-layers.js';
import { getLevel, isMuted, setLevel, setMuted, onMixer } from '/shared/mixer.js';

const SKEY = 'mdm.musicSmall';
const get = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v === null ? d : v;
  } catch {
    return d;
  }
};
const set = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

let current = null;

export function createPlayerMusic(socket) {
  if (current) current.remove();
  const card = document.createElement('div');
  card.className = 'pmusic';
  card.hidden = true;
  card.innerHTML = `
    <div class="pm-yt"><div class="pm-yt-host"></div></div>
    <div class="pm-body">
      <div class="pm-head">${icon('music', 'sm')}<b class="pm-title">Música da mesa</b><button class="pm-ib" data-a="small" title="Diminuir"></button></div>
      <div class="pm-ctrl">
        <button class="pm-ib" data-a="mute" title="Silenciar só para mim"></button>
        <input type="range" min="0" max="100" step="1" data-a="vol" title="Volume só para mim">
        <button class="btn small primary pm-unblock" data-a="unblock" hidden>${icon('play', 'sm')} Ouvir</button>
      </div>
      <small class="pm-msg"></small>
      <div class="pm-layers"><div class="pm-layer-hosts"></div><small class="pm-layer-names"></small></div>
    </div>`;
  // embutido na barra de cima, ao lado da voz; sem barra (tela de entrada), fica flutuando como antes
  const top = document.querySelector('.player-app .topbar');
  if (top) {
    card.classList.add('top');
    const after = top.querySelector('#mixBtn') || top.querySelector('#pVoice');
    if (after) after.after(card);
    else top.appendChild(card);
  } else document.body.appendChild(card);
  current = card;

  let vol = getLevel('music');
  let muted = isMuted('music');
  let small = get(SKEY, '0') === '1';
  let mainOn = false;
  let layerCount = 0;
  const volEl = card.querySelector('[data-a=vol]');
  volEl.value = Math.round(vol * 100);
  const music = createMusicPlayer({
    host: card.querySelector('.pm-yt-host'),
    socket,
    isGM: false,
    localVolume: () => (muted ? 0 : vol),
    onStatus: (st) => {
      mainOn = !!(st.music && st.music.kind);
      card.hidden = !mainOn && !layerCount;
      card.querySelector('.pm-title').textContent = st.title || 'Música da mesa';
      card.querySelector('.pm-title').title = st.title || '';
      card.querySelector('[data-a=unblock]').hidden = st.state !== 'blocked';
      const msg = st.state === 'error' ? st.error : st.state === 'paused' ? 'Pausada pelo Mestre' : st.state === 'blocked' ? (st.why === 'paused-here' ? 'A música parou neste aparelho. Clique em Ouvir para voltar.' : 'Clique em Ouvir para liberar o som') : '';
      card.querySelector('.pm-msg').textContent = msg;
      card.title = [st.title, msg].filter(Boolean).join('\n');
    }
  });
  // camadas: sons tocando junto com a música principal (ambiente, chuva...)
  const layers = createLayerManager({
    socket,
    container: card.querySelector('.pm-layer-hosts'),
    isGM: false,
    localVolume: () => (muted ? 0 : vol),
    onChange: (list) => {
      layerCount = list.length;
      card.hidden = !mainOn && !layerCount;
      card.querySelector('.pm-layers').classList.toggle('on', layerCount > 0);
      card.querySelector('.pm-layer-names').textContent = layerCount ? 'Junto: ' + list.map((l) => l.status.title || l.music.title || 'som').join(' • ') : '';
      if (list.some((l) => l.status.state === 'blocked')) card.querySelector('[data-a=unblock]').hidden = false;
    }
  });
  const drawBtns = () => {
    card.querySelector('[data-a=mute]').innerHTML = icon(muted ? 'volume-x' : 'volume-2', 'sm');
    card.querySelector('[data-a=mute]').classList.toggle('on', muted);
    card.classList.toggle('small', small);
    card.querySelector('[data-a=small]').innerHTML = icon(small ? 'chevron-up' : 'chevron-down', 'sm');
    card.querySelector('[data-a=small]').title = small ? 'Mostrar controles' : 'Diminuir';
  };
  drawBtns();
  volEl.oninput = () => {
    vol = Number(volEl.value) / 100;
    if (muted && vol > 0) muted = false;
    setLevel('music', vol); // avisa o mixer (que atualiza este player também)
  };
  card.querySelector('[data-a=mute]').onclick = () => {
    setMuted('music', !muted);
  };
  // mixer (ou este mesmo player) mudou o canal da música
  onMixer((id) => {
    if (id && id !== 'music') return;
    vol = getLevel('music');
    muted = isMuted('music');
    if (document.activeElement !== volEl) volEl.value = Math.round(vol * 100);
    drawBtns();
    music.setLocalVolume();
    layers.setLocalVolume();
  });
  card.querySelector('[data-a=small]').onclick = () => {
    small = !small;
    set(SKEY, small ? '1' : '0');
    drawBtns();
  };
  card.querySelector('[data-a=unblock]').onclick = () => {
    music.unblock();
    layers.unblock();
  };
  void esc;
  return { apply: (m) => music.apply(m), initLayers: (list) => layers.init(list), remove: () => card.remove() };
}
