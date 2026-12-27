// Camadas de som: vídeos tocando AO MESMO TEMPO que a música principal (ambiente, chuva, taverna...).
// Cada camada tem seu canal no servidor e seu próprio player do YouTube (pequeno, visível no container).
import { createMusicPlayer } from './music.js';

export function createLayerManager({ socket, container, isGM = false, localVolume = () => 1, onChange = () => {} }) {
  const layers = new Map(); // ch -> { player, music, status }

  const changed = () => onChange([...layers.entries()].map(([ch, l]) => ({ ch, music: l.music, status: l.status || {} })));

  function ensure(m) {
    const ch = m.ch;
    let l = layers.get(ch);
    if (!l) {
      const host = document.createElement('div');
      host.className = 'ml-layer';
      host.dataset.ch = ch;
      container.appendChild(host);
      l = { music: m, status: null };
      l.player = createMusicPlayer({
        host,
        socket,
        isGM,
        channel: ch,
        localVolume,
        onStatus: (st) => {
          l.status = st;
          l.music = st.music || l.music;
          changed();
        }
      });
      layers.set(ch, l);
      l.player.apply(m);
    }
    return l;
  }

  socket.on('music', (m) => {
    if (!m || !m.ch || m.ch === 'main') return;
    if (m.kind) {
      const l = ensure(m);
      l.music = m;
    } else {
      const l = layers.get(m.ch);
      if (l) {
        l.player.destroy();
        layers.delete(m.ch);
      }
    }
    changed();
  });

  return {
    // estado inicial vindo do servidor (camadas já tocando quando a pessoa entra)
    init(list) {
      const keep = new Set((list || []).map((m) => m.ch));
      for (const [ch, l] of layers) if (!keep.has(ch)) {
        l.player.destroy();
        layers.delete(ch);
      }
      (list || []).forEach((m) => m.kind && ensure(m).player.apply(m));
      changed();
    },
    list: () => [...layers.entries()].map(([ch, l]) => ({ ch, music: l.music, status: l.status || {} })),
    has: (ch) => layers.has(ch),
    setLocalVolume() {
      layers.forEach((l) => l.player.setLocalVolume());
    },
    unblock() {
      layers.forEach((l) => l.player.unblock());
    }
  };
}
