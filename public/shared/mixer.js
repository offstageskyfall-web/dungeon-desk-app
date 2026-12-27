// Mixer de áudio deste aparelho: volume e mudo de cada canal (vozes, música, sons do mapa, dados).
// Fica salvo no navegador e vale só para quem está ajustando. Os módulos de som leem daqui e ouvem 'mdm:mixer'.
import { icon, esc } from './util.js';
import { getFxMode, setFxMode, FX_OPTIONS, getRingMode, setRingMode, RING_OPTIONS } from './fx-pref.js';

export const CHANNELS = [
  { id: 'voice', label: 'Vozes', ic: 'mic', tip: 'A voz dos outros na mesa', def: 1 },
  { id: 'music', label: 'Música', ic: 'music', tip: 'Músicas e sons de fundo que o Mestre toca', def: 0.8, key: 'mdm.musicVol', muteKey: 'mdm.musicMute' },
  { id: 'ambient', label: 'Sons do mapa', ic: 'map-pin', tip: 'Sons colocados no mapa (mais alto perto do seu token)', def: 0.7, key: 'mdm.ambientVol' },
  { id: 'traps', label: 'Armadilhas e monstros', ic: 'zap', tip: 'Som das armadilhas e das transformações dos monstros', def: 0.8 },
  { id: 'dice', label: 'Dados', ic: 'dices', tip: 'Som da rolagem dos dados 3D', def: 1 }
];
const ch = (id) => CHANNELS.find((c) => c.id === id);
const vKey = (c) => c.key || `mdm.mix.${c.id}`;
const mKey = (c) => c.muteKey || `mdm.mix.${c.id}.mute`;
const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

// volume configurado (0..1), sem considerar o mudo
export function getLevel(id) {
  const c = ch(id);
  const v = Number(read(vKey(c)));
  return read(vKey(c)) !== null && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : c.def;
}
// Personagem com a condição Surdo: este aparelho não toca nenhum som da mesa (vozes, música, sons do mapa, dados)
// enquanto a condição durar. Não mexe no que a pessoa configurou: ao sair da condição, tudo volta como estava.
let deaf = false;
export function setDeaf(on) {
  if (deaf === !!on) return;
  deaf = !!on;
  window.dispatchEvent(new CustomEvent('mdm:mixer', { detail: { id: null } }));
}
export const isDeaf = () => deaf;
export function isMuted(id) {
  return deaf || read(mKey(ch(id))) === '1';
}
// volume efetivo (0 se mudo)
export function getMix(id) {
  return isMuted(id) ? 0 : getLevel(id);
}
export function setLevel(id, v) {
  write(vKey(ch(id)), String(Math.max(0, Math.min(1, v))));
  if (v > 0 && isMuted(id)) write(mKey(ch(id)), '0');
  window.dispatchEvent(new CustomEvent('mdm:mixer', { detail: { id } }));
}
export function setMuted(id, m) {
  write(mKey(ch(id)), m ? '1' : '0');
  window.dispatchEvent(new CustomEvent('mdm:mixer', { detail: { id } }));
}
export function onMixer(fn) {
  const h = (e) => fn(e.detail && e.detail.id);
  window.addEventListener('mdm:mixer', h);
  // outra aba/janela do mesmo aparelho mudou
  window.addEventListener('storage', (e) => e.key && e.key.startsWith('mdm.') && fn(null));
  return () => window.removeEventListener('mdm:mixer', h);
}

// Painel do mixer (abre perto do botão)
export function openMixer(anchor) {
  const old = document.querySelector('.mixer-pop');
  if (old) return old.close();
  const pop = document.createElement('div');
  pop.className = 'mixer-pop';
  const row = (c) => `<div class="mx-row" data-ch="${c.id}" title="${esc(c.tip)}">
      <button type="button" class="mx-mute" data-mute="${c.id}"></button>
      <span class="mx-lab">${esc(c.label)}</span>
      <input type="range" min="0" max="100" step="1" data-vol="${c.id}">
      <b class="mx-val"></b></div>`;
  pop.innerHTML = `<div class="mx-head"><b>${icon('sliders-horizontal', 'sm')} Áudio</b><small>só neste aparelho</small></div><p class="mx-deaf" hidden>${icon('ear-off', 'sm')} Seu personagem está <b>Surdo</b>: nenhum som toca até a condição acabar.</p>${CHANNELS.map(row).join('')}<div class="mx-fx" title="Leves: metade das partículas de clima e animações mais econômicas, para aparelhos mais fracos ou para poupar bateria. No automático, ficam leves no celular e no tablet e quando o aparelho não está dando conta."><span class="mx-lab">Efeitos do mapa</span><select data-fx>${FX_OPTIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div><div class="mx-fx mx-ring" title="O círculo tracejado e o brilho azul em volta do seu token mostram até onde a sua voz e o som do token chegam no mapa."><span class="mx-lab">Alcance da voz e do som</span><select data-ring>${RING_OPTIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>`;
  document.body.appendChild(pop);
  const draw = () => {
    for (const c of CHANNELS) {
      const r = pop.querySelector(`[data-ch=${c.id}]`);
      const m = isMuted(c.id);
      const v = getLevel(c.id);
      r.classList.toggle('muted', m);
      r.querySelector('[data-mute]').innerHTML = icon(m || v === 0 ? 'volume-x' : c.ic, 'sm');
      r.querySelector('[data-mute]').title = m ? `Ligar ${c.label.toLowerCase()}` : `Silenciar ${c.label.toLowerCase()}`;
      const inp = r.querySelector('[data-vol]');
      if (document.activeElement !== inp) inp.value = Math.round(v * 100);
      r.querySelector('.mx-val').textContent = deaf ? 'surdo' : m ? 'mudo' : `${Math.round(v * 100)}%`;
    }
    pop.querySelector('.mx-deaf').hidden = !deaf;
  };
  draw();
  const fx = pop.querySelector('[data-fx]');
  fx.value = getFxMode();
  fx.onchange = () => setFxMode(fx.value);
  const ring = pop.querySelector('[data-ring]');
  ring.value = getRingMode();
  ring.onchange = () => setRingMode(ring.value);
  pop.querySelectorAll('[data-vol]').forEach((inp) => (inp.oninput = () => {
    setLevel(inp.dataset.vol, Number(inp.value) / 100);
    draw();
  }));
  pop.querySelectorAll('[data-mute]').forEach((b) => (b.onclick = () => {
    setMuted(b.dataset.mute, !isMuted(b.dataset.mute));
    draw();
  }));
  const r = anchor.getBoundingClientRect();
  pop.style.top = Math.min(r.bottom + 8, window.innerHeight - pop.offsetHeight - 8) + 'px';
  pop.style.left = Math.max(8, Math.min(r.left + r.width / 2 - pop.offsetWidth / 2, window.innerWidth - pop.offsetWidth - 8)) + 'px';
  const off = (e) => {
    if (!pop.contains(e.target) && !anchor.contains(e.target)) close();
  };
  const unsub = onMixer(draw);
  const close = () => {
    pop.remove();
    unsub();
    document.removeEventListener('pointerdown', off, true);
  };
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  pop.close = close;
  return pop;
}
