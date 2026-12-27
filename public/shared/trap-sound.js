// Som das armadilhas e das transformações: gravações livres (CC0, ver CREDITOS.txt em public/sounds/traps e /phase).
// Volume e mudo no botão Áudio, canal "Armadilhas e monstros". Quem está Surdo não ouve.
import { getMix, onMixer } from './mixer.js';
import { PHASE_THEMES } from './phase-themes.js';

const FILES = ['fire', 'cold', 'lightning', 'acid', 'poison', 'thunder', 'necrotic', 'radiant', 'force', 'psychic', 'spikes', 'blade', 'rocks', 'pit', 'bolts', 'arrows', 'darts', 'trigger', 'glyph'];
const SHOTS = ['bolts', 'arrows', 'darts'];
let ac = null;
let out = null;
const cache = new Map();
const PHASES = Object.keys(PHASE_THEMES).map((k) => 'phase/' + k);

function ctx() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      out = ac.createGain();
      out.gain.value = 0.8 * getMix('traps');
      onMixer((id) => (!id || id === 'traps') && out.gain.setTargetAtTime(0.8 * getMix('traps'), ac.currentTime, 0.03));
      const lim = ac.createDynamicsCompressor();
      lim.threshold.value = -8;
      lim.knee.value = 4;
      lim.ratio.value = 12;
      lim.attack.value = 0.003;
      lim.release.value = 0.2;
      out.connect(lim).connect(ac.destination);
    }
    if (ac.state !== 'running') ac.resume().catch(() => {});
    return ac;
  } catch {
    return null;
  }
}
function load(name) {
  if (!cache.has(name)) {
    const p = fetch(`/sounds/${name.includes('/') ? name : 'traps/' + name}.wav`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sem arquivo'))))
      .then((b) => ac.decodeAudioData(b))
      .catch(() => {
        cache.delete(name); // tenta de novo na próxima
        return null;
      });
    cache.set(name, p);
  }
  return cache.get(name);
}
// O navegador só libera o áudio depois de um gesto. Aproveita para baixar os sons com calma, um de cada vez,
// sem disputar a rede com o mapa (~5 MB, uma vez só).
if (typeof window !== 'undefined') {
  const unlock = () => {
    if (!ctx()) return;
    setTimeout(async () => {
      for (const n of [...FILES, ...PHASES]) await load(n);
    }, 4000);
  };
  let done = false;
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => !done && ((done = true), unlock()), { capture: true }));
}

// toca uma gravação `at` ms depois do começo da animação `f`. stop(): corta o som (prévia trocada no meio)
function player(f, gain) {
  if (!getMix('traps')) return null;
  const a = ctx();
  if (!a || a.state !== 'running') return null;
  let off = false;
  const on = [];
  const play = async (name, at, vol, vary = 0.04) => {
    const buf = await load(name);
    if (!buf || off) return;
    const late = (performance.now() - (f.t0 + at)) / 1000;
    if (late > 0.35) return; // o arquivo chegou tarde demais: melhor o silêncio do que um som fora de hora
    const src = a.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1 - vary + Math.random() * vary * 2; // nunca soa exatamente igual
    const g = a.createGain();
    g.gain.value = vol * gain;
    src.connect(g).connect(out);
    src.start(a.currentTime + Math.max(0, -late), Math.max(0, late));
    on.push([src, g]);
  };
  play.stop = () => {
    off = true;
    for (const [src, g] of on) {
      g.gain.setTargetAtTime(0, a.currentTime, 0.04);
      src.stop(a.currentTime + 0.25);
    }
  };
  return play;
}

// a transformação inteira é um arquivo só por tema: a batida na mesa cai em 1,95 s, igual na animação
export function playPhaseSound(f, gain = 1) {
  const play = player(f, gain);
  if (play) play('phase/' + f.theme, 0, 1, 0);
  return play;
}

// Toca junto com a animação `f` (makeTrapFx). `gain`: mais baixo quando a armadilha está fora da tela.
export function playTrapSound(f, gain = 1) {
  const play = player(f, gain);
  if (!play) return;
  if (f.intro) play('glyph', 0, 1, 0);
  if (SHOTS.includes(f.fx)) {
    play('trigger', 0, 0.7);
    // um som por projétil, no instante em que ele crava; em grupos grandes, só os primeiros
    const shots = (f.shots || []).slice().sort((p, q) => p.at - q.at).slice(0, 10);
    shots.forEach((s, i) => play(f.fx, f.intro + s.at, i % 3 === 0 ? 0.85 : 0.55, 0.1));
  } else if (FILES.includes(f.fx)) play(f.fx, f.intro, 1, f.fx === 'blade' || f.fx === 'rocks' ? 0 : 0.04);
}
