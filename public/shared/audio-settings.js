// Preferências de áudio deste aparelho: microfone, filtros de voz e som dos dados.
const KEY = 'mdm.audio';
const DEFAULTS = { deviceId: '', noiseSuppression: true, echoCancellation: true, autoGainControl: true, diceSound: true };

export function getAudioSettings() {
  try {
    return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY)) || {});
  } catch {
    return Object.assign({}, DEFAULTS);
  }
}
export function saveAudioSettings(patch) {
  const s = Object.assign(getAudioSettings(), patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
  window.dispatchEvent(new CustomEvent('mdm:audio-settings', { detail: s }));
  return s;
}
// Restrições do getUserMedia a partir das preferências
export function micConstraints(s = getAudioSettings()) {
  const a = { echoCancellation: s.echoCancellation, noiseSuppression: s.noiseSuppression, autoGainControl: s.autoGainControl };
  if (s.deviceId) a.deviceId = { exact: s.deviceId };
  return { audio: a, video: false };
}
