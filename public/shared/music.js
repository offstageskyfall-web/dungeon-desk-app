// Música da mesa: cada aparelho toca o YouTube (player oficial embutido) no mesmo ponto, seguindo o estado que o
// Mestre controla pelo servidor. Usa um relógio corrigido pelo servidor para todos ficarem sincronizados.

// Lê um link do YouTube: vídeo (watch?v=, youtu.be/, shorts/, embed/, live/) ou playlist (playlist?list=)
export function parseYouTube(url) {
  const s = String(url || '').trim();
  if (/^[\w-]{11}$/.test(s)) return { kind: 'video', id: s };
  let u;
  try {
    u = new URL(s.startsWith('http') ? s : 'https://' + s);
  } catch {
    return null;
  }
  if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)youtube-nocookie\.com$/.test(u.hostname)) return null;
  const list = u.searchParams.get('list');
  let v = u.searchParams.get('v');
  if (!v && u.hostname.endsWith('youtu.be')) v = u.pathname.slice(1).split('/')[0];
  if (!v) {
    const m = /\/(shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname);
    if (m) v = m[2];
  }
  // Link de um vídeo aberto dentro de uma playlist (watch?v=...&list=...): toca o vídeo. A playlist junto costuma ser
  // um "mix" automático ou uma lista privada de outra pessoa, que o player embutido não consegue tocar.
  if (v && /^[\w-]{11}$/.test(v)) return { kind: 'video', id: v };
  if (list && /^[\w-]{10,64}$/.test(list)) return { kind: 'playlist', id: list };
  return null;
}

let ytReady = null;
function loadYT() {
  if (ytReady) return ytReady;
  ytReady = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
      ytReady = null;
      reject(new Error('Sem acesso ao YouTube (verifique a internet)'));
    };
    document.head.appendChild(s);
  });
  return ytReady;
}

const ERRORS = { 2: 'Link inválido', 5: 'O vídeo não pode ser tocado aqui', 100: 'Vídeo não encontrado ou privado', 101: 'O dono do vídeo não permite tocar fora do YouTube', 150: 'O dono do vídeo não permite tocar fora do YouTube' };

/**
 * host: elemento onde o player fica (visível, como pedem as regras do YouTube)
 * isGM: o Mestre é quem avisa o servidor quando a playlist avança ou termina
 * onStatus(st): { state: 'idle'|'loading'|'playing'|'paused'|'blocked'|'error', title, current, duration, error, music }
 */
export function createMusicPlayer({ host, socket, isGM = false, onStatus = () => {}, localVolume = () => 1, channel = 'main' }) {
  // comandos deste player vão para o canal dele (principal ou uma camada)
  const emitSet = (cmd) => socket.emit('music:set', Object.assign({ ch: channel }, cmd));
  let player = null;
  let ready = false;
  let offset = 0; // serverNow - Date.now()
  let music = { kind: null };
  let loaded = null; // { kind, id, index }
  let loadedAt = 0;
  let staleVideoId = null; // vídeo que tocava antes da última troca
  let destroyed = false;
  let creating = null; // criação do player em andamento (evita dois players / chamadas antes de ficar pronto)
  let lastErr = '';
  let blocked = false;
  let blockedWhy = ''; // 'paused-here': a música parou só neste aparelho (não foi o Mestre)
  let pausedSince = 0;
  let title = '';

  const serverNow = () => Date.now() + offset;
  const targetPos = () => (music.paused ? music.pos || 0 : Math.max(0, (serverNow() - music.startedAt) / 1000));

  function syncClock() {
    const t0 = Date.now();
    socket.emit('time', (srv) => {
      const t1 = Date.now();
      if (Number.isFinite(srv)) offset = srv - (t0 + t1) / 2;
    });
  }
  syncClock();
  const clockTimer = setInterval(syncClock, 60000);

  function status(extra = {}) {
    let st = 'idle';
    if (music.kind) {
      if (lastErr) st = 'error';
      else if (blocked) st = 'blocked';
      else if (!ready || !player) st = 'loading';
      else {
        const ps = player.getPlayerState ? player.getPlayerState() : -1;
        st = music.paused ? 'paused' : ps === 1 ? 'playing' : 'loading';
      }
    }
    const cur = player && ready && player.getCurrentTime ? player.getCurrentTime() || 0 : 0;
    const dur = player && ready && player.getDuration ? player.getDuration() || 0 : 0;
    onStatus(Object.assign({ state: st, why: st === 'blocked' ? blockedWhy : '', title: title || music.title || '', current: cur, duration: dur, error: lastErr, music }, extra));
  }

  function ensurePlayer() {
    if (ready && player) return Promise.resolve();
    if (!creating) creating = createPlayer().catch((e) => {
      creating = null;
      throw e;
    });
    return creating;
  }
  async function recreatePlayer() {
    try {
      player.destroy();
    } catch {}
    player = null;
    ready = false;
    creating = null;
    loaded = null;
    staleVideoId = null;
    host.innerHTML = '';
  }
  async function createPlayer() {
    const YT = await loadYT();
    if (destroyed) throw new Error('player desligado');
    const el = document.createElement('div');
    host.appendChild(el);
    await new Promise((resolve) => {
      player = new YT.Player(el, {
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, origin: location.origin },
        events: {
          onReady: () => {
            // a camada parou enquanto o player carregava: desliga só agora (antes disso o YouTube dá erro)
            if (destroyed) {
              try {
                player.destroy();
              } catch {}
              host.remove();
              return;
            }
            ready = true;
            resolve();
          },
          onStateChange: onState,
          onError: (e) => {
            lastErr = ERRORS[e.data] || 'Erro ao tocar o vídeo';
            status();
          }
        }
      });
    });
  }

  function onState(e) {
    const YTS = window.YT.PlayerState;
    if (e.data === YTS.PLAYING) {
      const d = player.getVideoData && player.getVideoData();
      // Logo depois de uma troca, o player ainda avisa por um instante que a música ANTIGA está tocando.
      // Esse aviso atrasado é ignorado (antes ele virava "título novo" e acabava cancelando a troca).
      if (staleVideoId && d && d.video_id === staleVideoId && Date.now() - loadedAt < 8000) return status();
      staleVideoId = null;
      blocked = false;
      blockedWhy = '';
      lastErr = '';
      if (d && d.title) title = d.title;
      if (music.paused) player.pauseVideo();
      // Mestre: avisa quando a playlist avança sozinha (os outros seguem pelo servidor)
      if (isGM && music.kind === 'playlist') {
        const idx = player.getPlaylistIndex();
        const len = (player.getPlaylist() || []).length || 1;
        // só o avanço natural (fim da faixa → próxima); ignora eventos atrasados logo depois de uma troca
        if (Date.now() - loadedAt > 4000 && idx >= 0 && idx === ((music.index || 0) + 1) % len) emitSet({ action: 'index', index: idx, title });
        else if (title && title !== music.title) emitSet({ action: 'title', title });
      } else if (isGM && title && title !== music.title) emitSet({ action: 'title', title });
    }
    if (e.data === YTS.ENDED && isGM) {
      // botão com várias músicas (playlist do app): ao terminar a faixa (ou o fim de uma playlist do YouTube), vai para a próxima
      const q = Array.isArray(music.queue) ? music.queue : [];
      const listEnded = music.kind === 'video' || (player.getPlaylistIndex() >= (player.getPlaylist() || []).length - 1);
      if (q.length > 1 && listEnded) {
        let next = (music.qi || 0) + 1;
        if (next >= q.length) next = music.loop ? 0 : -1;
        if (next < 0) emitSet({ action: 'stop' });
        else emitSet(Object.assign({ action: 'play', queue: q, qi: next, padId: music.padId, loop: music.loop, index: 0 }, q[next]));
        return status();
      }
      if (music.kind === 'video') {
        if (music.loop) emitSet({ action: 'seek', pos: 0 });
        else emitSet({ action: 'stop' });
      } else if (music.kind === 'playlist') {
        const list = player.getPlaylist() || [];
        const last = player.getPlaylistIndex() >= list.length - 1;
        if (last) emitSet(music.loop ? { action: 'index', index: 0 } : { action: 'stop' });
      }
    }
    status();
  }

  async function apply(m) {
    if (destroyed) return;
    music = Object.assign({ kind: null }, m || {});
    if (m && Number.isFinite(m.serverNow)) offset = m.serverNow - Date.now();
    if (!music.kind) {
      loaded = null;
      title = '';
      lastErr = '';
      if (player && ready) player.stopVideo();
      return status();
    }
    try {
      // Defeito do player do YouTube: depois de uma playlist, carregar OUTRA playlist no mesmo player às vezes é
      // ignorado (continua tocando a antiga). Nesse caso o player é recriado do zero (leva ~1 s).
      if (player && loaded && loaded.kind === 'playlist' && music.kind === 'playlist' && loaded.id !== music.id) await recreatePlayer();
      await ensurePlayer();
    } catch (err) {
      lastErr = err.message;
      return status();
    }
    if (!music.kind) return status(); // parou enquanto o player era criado
    const vol = Math.round(Math.max(0, Math.min(100, (music.volume ?? 70) * localVolume())));
    player.setVolume(vol);
    const same = loaded && loaded.kind === music.kind && loaded.id === music.id && (music.kind === 'video' || loaded.index === music.index);
    const pos = targetPos();
    if (!same) {
      lastErr = '';
      title = music.title || '';
      const cur = player.getVideoData && player.getVideoData();
      staleVideoId = cur && cur.video_id ? cur.video_id : null;
      loaded = { kind: music.kind, id: music.id, index: music.index };
      loadedAt = Date.now();
      if (music.kind === 'video') player.loadVideoById({ videoId: music.id, startSeconds: pos });
      else player.loadPlaylist({ list: music.id, listType: 'playlist', index: music.index || 0, startSeconds: pos });
      setTimeout(checkBlocked, 2500);
    } else {
      const cur = player.getCurrentTime() || 0;
      if (Math.abs(cur - pos) > 2) player.seekTo(pos, true);
      const ps = player.getPlayerState();
      if (music.paused) player.pauseVideo();
      // só retoma se estiver parado de fato; durante um carregamento, "tocar" cancelaria a troca
      else if ((ps === 2 || ps === 5) && Date.now() - loadedAt > 3000) player.playVideo();
    }
    status();
  }

  // Navegadores podem bloquear som automático até a pessoa clicar na página
  function checkBlocked() {
    if (!player || !ready || !music.kind || music.paused || lastErr) return;
    const ps = player.getPlayerState();
    if (ps !== 1 && ps !== 3) {
      blocked = true;
      blockedWhy = '';
      status();
    }
  }

  // Ajuste fino periódico (quem atrasou volta para o ponto certo) e progresso para a interface
  const iv = setInterval(() => {
    if (!host.isConnected) return clearInterval(iv);
    if (!player || !ready || !music.kind) return;
    try {
      const ps = player.getPlayerState();
      if (!music.paused && ps === 1) {
        const drift = Math.abs((player.getCurrentTime() || 0) - targetPos());
        if (drift > 3 && music.kind === 'video') player.seekTo(targetPos(), true);
      }
      // A música parou só neste aparelho, sem o Mestre pausar (fone desconectado, botão do fone, o celular pausou ao
      // trocar de app): em vez de ficar "carregando" para sempre, mostra o botão para voltar a ouvir no ponto certo.
      if (!music.paused && ps === 2 && !blocked && Date.now() - loadedAt > 4000) {
        if (!pausedSince) pausedSince = Date.now();
        else if (Date.now() - pausedSince > 3000) {
          blocked = true;
          blockedWhy = 'paused-here';
        }
      } else if (ps !== 2) pausedSince = 0;
      status();
    } catch {}
  }, 1000);

  const onMusic = (m) => (m.ch || 'main') === channel && apply(m);
  socket.on('music', onMusic);

  return {
    apply,
    channel,
    // desliga este player (camada que parou)
    destroy() {
      destroyed = true;
      clearInterval(clockTimer);
      socket.off('music', onMusic);
      try {
        if (player && ready) player.destroy();
      } catch {}
      if (ready || !player) host.remove();
      else host.style.display = 'none'; // ainda carregando: some da tela e é desligado no onReady
    },
    // destrava o som depois de um clique (quando o navegador bloqueou o autoplay)
    unblock() {
      blocked = false;
      blockedWhy = '';
      pausedSince = 0;
      if (player && ready) {
        player.seekTo(targetPos(), true);
        player.playVideo();
      }
      status();
    },
    setLocalVolume() {
      if (player && ready && music.kind) player.setVolume(Math.round((music.volume ?? 70) * localVolume()));
    },
    get state() {
      return music;
    },
    currentTime: () => (player && ready ? player.getCurrentTime() || 0 : 0),
    playlistInfo: () => (player && ready && music.kind === 'playlist' ? { index: player.getPlaylistIndex(), length: (player.getPlaylist() || []).length } : null)
  };
}
