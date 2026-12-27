// Efeitos do mapa neste aparelho: 'auto' (padrão: leves no celular/tablet e quando o computador não dá conta),
// 'full' (sempre completos) ou 'light' (sempre leves: metade das partículas de clima e menos quadros por segundo).
const K = 'mdm.fxMode';
export const getFxMode = () => {
  try {
    return localStorage.getItem(K) || 'auto';
  } catch {
    return 'auto';
  }
};
export function setFxMode(m) {
  try {
    localStorage.setItem(K, m);
  } catch {}
  window.dispatchEvent(new Event('mdm:fx'));
}
export const FX_OPTIONS = [
  ['auto', 'Automático'],
  ['full', 'Completos'],
  ['light', 'Leves']
];

// Alcance da voz e do som do próprio token (círculo tracejado e brilho azul) no mapa do jogador:
// 'select' (padrão: só com o token selecionado ou sendo arrastado), 'always' ou 'never'.
const RK = 'mdm.rangeRings';
let ringMode = null;
export const getRingMode = () => {
  if (ringMode == null) {
    try {
      ringMode = localStorage.getItem(RK) || 'select';
    } catch {
      ringMode = 'select';
    }
  }
  return ringMode;
};
export function setRingMode(m) {
  ringMode = m;
  try {
    localStorage.setItem(RK, m);
  } catch {}
  window.dispatchEvent(new Event('mdm:fx'));
}
export const RING_OPTIONS = [
  ['select', 'Ao selecionar'],
  ['always', 'Sempre'],
  ['never', 'Nunca']
];
