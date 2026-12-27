// Sons posicionais no mapa: cada "pino de som" toca um áudio em loop e o volume depende da distância
// até quem ouve (o token do jogador; para o Mestre, o token selecionado ou o centro da tela).
// Volume = volume do pino × (1 − distância/alcance)², zero fora do alcance. Só arquivos de áudio enviados (mp3/ogg/wav).
// Dois modos: em loop (toca sem parar enquanto ligado) ou uma vez (toca do início quando o Mestre aperta o play).
// Volume seguro: todos os sons passam por um canal único (volume geral moderado + limitador, igual ao dos dados),
// então vários sons tocando juntos, ou um arquivo muito alto, não estouram.
import { getMix, getLevel, setLevel } from './mixer.js';

const TICK = 150;
const BUS_GAIN = 0.5; // teto geral dos sons do mapa (abaixo da voz e da música)

let ac = null;
let bus = null;
function audioBus() {
  if (bus) return bus;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ac = new AC();
    bus = ac.createGain();
    bus.gain.value = BUS_GAIN;
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -9;
    lim.knee.value = 3;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.2;
    bus.connect(lim).connect(ac.destination);
  } catch {
    ac = null;
    bus = null;
  }
  return bus;
}

// volume dos sons do mapa = canal "Sons do mapa" do mixer
export const getAmbientVolume = () => getLevel('ambient');
export const setAmbientVolume = (v) => setLevel('ambient', v);

export class SpatialSounds {
  constructor(listener) {
    this.listener = listener; // () => { x, y } em quadrados, ou null
    this.items = new Map(); // id -> { pin, audio, vol }
    this.timer = setInterval(() => this.tick(), TICK);
    this.blocked = false;
    // o navegador pode bloquear o som até a primeira interação
    this.unlock = () => {
      this.blocked = false;
      if (ac && ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {});
      for (const it of this.items.values()) if (it.want && it.audio.paused) it.audio.play().catch(() => {});
    };
    window.addEventListener('pointerdown', this.unlock);
  }

  update(pins) {
    const list = (pins || []).filter((p) => p && p.kind === 'sound' && p.sound && p.sound.url);
    const keep = new Set(list.map((p) => p.id));
    for (const [id, it] of this.items) {
      if (keep.has(id) && it.pin.sound.url === list.find((p) => p.id === id).sound.url) continue;
      it.audio.pause();
      it.audio.src = '';
      if (it.gain) it.gain.disconnect();
      this.items.delete(id);
    }
    for (const p of list) {
      let it = this.items.get(p.id);
      if (!it) {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = p.sound.url;
        // no canal com limitador (o volume fica no ganho; o elemento toca em 1)
        let gain = null;
        const b = audioBus();
        if (b) {
          try {
            const src = ac.createMediaElementSource(audio);
            gain = ac.createGain();
            gain.gain.value = 0;
            src.connect(gain).connect(b);
            audio.volume = 1;
          } catch {
            gain = null;
          }
        }
        if (!gain) audio.volume = 0;
        // quem chega depois não ouve um "uma vez" que já tinha sido tocado
        it = { pin: p, audio, gain, vol: 0, want: false, playAt: p.sound.playAt || 0, once: false };
        audio.addEventListener('ended', () => {
          it.once = false;
          if (this.onState) this.onState();
        });
        this.items.set(p.id, it);
      }
      it.pin = p;
      it.audio.loop = p.sound.loop !== false;
      if (p.sound.loop === false) {
        const pa = p.sound.playAt || 0;
        if (pa && pa !== it.playAt) {
          // o Mestre apertou o play: começa do início
          it.once = true;
          try {
            it.audio.currentTime = 0;
          } catch {}
        } else if (!pa) it.once = false;
        it.playAt = pa;
      } else it.once = false;
    }
    this.tick();
  }

  tick() {
    if (!this.items.size) return;
    const L = this.listener();
    const master = getMix('ambient');
    for (const it of this.items.values()) {
      const s = it.pin.sound;
      let target = 0;
      const active = s.loop === false ? it.once : s.on !== false;
      if (L && active) {
        const d = Math.hypot(it.pin.x - L.x, it.pin.y - L.y);
        const r = Math.max(1, Number(s.radius) || 8);
        const k = Math.max(0, 1 - d / r);
        target = Math.min(1, Math.max(0, s.volume == null ? 0.5 : Number(s.volume))) * k * k * master;
      }
      // suaviza a mudança de volume (sem "pulos" ao andar)
      it.vol += (target - it.vol) * 0.35;
      if (Math.abs(it.vol - target) < 0.004) it.vol = target;
      const v = Math.max(0, Math.min(1, it.vol));
      if (it.gain) it.gain.gain.setTargetAtTime(v, ac.currentTime, 0.05);
      else it.audio.volume = v;
      // "uma vez": continua tocando (mesmo longe, em silêncio) até acabar, para não perder o ponto
      const want = s.loop === false ? it.once : it.vol > 0.003 || target > 0;
      it.want = want;
      if (want && ac && ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {});
      if (want && it.audio.paused && !this.blocked) {
        it.audio.play().catch(() => {
          this.blocked = true;
        });
      } else if (!want && !it.audio.paused) it.audio.pause();
    }
  }

  // está tocando agora? (para o botão de play/pause do pino)
  isPlaying(id) {
    const it = this.items.get(id);
    if (!it) return false;
    return it.pin.sound.loop === false ? it.once : it.pin.sound.on !== false;
  }

  destroy() {
    clearInterval(this.timer);
    window.removeEventListener('pointerdown', this.unlock);
    for (const it of this.items.values()) {
      it.audio.pause();
      it.audio.src = '';
    }
    this.items.clear();
  }
}
