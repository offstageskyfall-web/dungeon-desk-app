// Liga o socket da mesa ao mapa, às cadeiras, ao chat, à janela de voz e ao modo tela cheia.
import { showProjection, closeProjection, revealForm } from './projection.js';
import { SpatialSounds } from './spatial-sound.js';
import { MapView, isVideoUrl } from './table.js';
import { Voice, playCue } from './voice.js';
import { createSidePanel, MAX_MSGS } from './sidepanel.js';
import { createVoiceFloat } from './voicefloat.js';
import { createCamFloat } from './camfloat.js';
import { createSeatFrame, seatIndexOf, SEATS } from './seats.js';
import { createFullscreen } from './fullscreen.js';
import { toast } from './util.js';
import { createDice3D } from './dice3d.js';
import { getDiceColor, getDiceColor2, getDiceSkin } from './dice-skins.js';
import { installMapTools } from './map-tools.js';
import { registerSpellEffectHost } from './spell-effect.js';
// sons do mapa que tocam: os de uma camada (andar) escondida ficam calados, também para o Mestre
const audiblePins = (t) => {
  if (!t) return [];
  const hid = new Set((Array.isArray(t.maps) ? t.maps : []).filter((m) => m.visible === false).map((m) => m.id));
  const pins = (t.pins || []).filter((p) => !p.layer || !hid.has(p.layer));
  // áudio anexado a um token: vira um "pino" que anda junto com o token (posição lida na hora)
  for (const k of t.tokens || []) {
    if (!k.sound || !k.sound.url || (k.layer && hid.has(k.layer))) continue;
    pins.push({ id: 'tk:' + k.id, kind: 'sound', tokenId: k.id, layer: k.layer || null, sound: k.sound, get x() { return k.x + (k.size || 1) / 2; }, get y() { return k.y + (k.size || 1) / 2; } });
  }
  return pins;
};

export const audioModeOf = (t) => (t ? t.audioMode || (t.spatial ? 'tokens' : 'off') : 'off');

export function connectTable({ auth, mapEl, sideEl, voiceEl = null, voiceCompact = false, isGM, mapOpts = {}, fsActions = {}, onSeatContext, onInit, onTable, onCombat, onPresence, onError, onSessionState, onSessionEnded }) {
  // Padrão do Socket.IO: começa por polling HTTPS e promove para WebSocket quando possível.
  // Se o WebSocket for bloqueado (certificado, antivírus, proxy), a conexão continua por polling.
  // `page` identifica esta abertura da página: o servidor sabe se uma reconexão é a mesma página
  // (queda de internet, a voz continua) ou uma página nova (recarregou, a voz antiga acabou)
  // Reconexão rápida: tenta de novo em ~0,4 s e no máximo a cada 2,5 s (antes: 1 s, dobrando até 5 s)
  const socket = io({
    auth: Object.assign({}, auth, { page: Math.random().toString(36).slice(2, 12) }),
    reconnectionDelay: 400,
    reconnectionDelayMax: 2500,
    randomizationFactor: 0.3
  });
  const state = { me: null, table: null, combat: null, presence: [] };
  let map, voice, panel, vfloat, camfloat, seats, fs;

  const tokenOf = (userId) => state.table && state.table.tokens.find((t) => t.owner === userId && !t.summonOf); // o do personagem (não o de uma invocação)

  // Avisa uma vez por queda (o cliente tenta reconectar sozinho) e confirma quando voltar.
  // Quedas curtas passam sem aviso: o aviso só aparece se a conexão não voltar em 4 s.
  let warned = false;
  let warnTm = 0;
  const errorText = (m) => (/websocket|xhr|poll|timeout/i.test(m) ? 'sem conexão com o servidor do Mestre, tentando reconectar…' : m);
  const warnLater = (fn) => {
    if (warned || warnTm) return;
    warnTm = setTimeout(() => {
      warnTm = 0;
      if (socket.connected || ended) return;
      warned = true;
      fn();
    }, state.me ? 4000 : 0); // na primeira entrada (ainda sem mesa) avisa já
  };
  socket.on('connect_error', (err) => warnLater(() => onError && onError(errorText(err.message))));
  let ended = false;
  socket.on('disconnect', (reason) => {
    if (reason === 'io client disconnect' || ended) return;
    warnLater(() => toast('Conexão perdida, tentando reconectar…', 'error'));
  });
  socket.on('connect', () => {
    clearTimeout(warnTm);
    warnTm = 0;
    if (warned && state.me) toast('Conexão restabelecida');
    warned = false;
  });
  // A internet voltou, ou o app voltou para a frente (celular): reconecta na hora, sem esperar a próxima tentativa.
  // Se o socket parece ligado mas a rede mudou, confere com um eco; sem resposta em 3 s, refaz a conexão.
  let checking = false;
  const kick = () => {
    if (ended || checking) return;
    if (!socket.connected) {
      // já desconectado (o servidor não recebe nada aqui): recomeça a tentativa agora, com a espera zerada
      if (socket.io && socket.io.backoff) socket.io.backoff.reset();
      socket.disconnect().connect();
      return;
    }
    checking = true;
    socket.timeout(3000).emit('time', (err) => {
      checking = false;
      // sem resposta: a conexão morreu sem avisar; fechar o transporte faz o servidor tratar como queda (com tolerância)
      if (err && socket.io && socket.io.engine) socket.io.engine.close();
    });
  };
  window.addEventListener('online', kick);
  window.addEventListener('pageshow', (e) => e.persisted && kick());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && kick());

  let spatial = null; // sons posicionais do mapa
  const renderSeats = () => seats && seats.render(state.table, state.presence, voice ? voice.speaking : new Set());

  socket.on('init', (data) => {
    const first = !state.me;
    Object.assign(state, data);
    if (first) {
      seats = createSeatFrame(mapEl, { socket, isGM, me: state.me, onContext: onSeatContext });
      map = new MapView(mapEl, Object.assign({
        canMove: (t) => isGM || t.owner === state.me.id,
        onMove: (id, x, y, final) => socket.emit('token:move', { id, x, y, final }),
        onPing: (x, y) => socket.emit('ping:map', { x, y }),
        // a régua do jogador aparece para os colegas (a do Mestre não: ele pode medir a partir de monstros escondidos)
        onRuler: isGM ? null : (pts) => socket.emit('ruler', { pts }),
        isGM,
        isMine: (t) => !!state.me && t.owner === state.me.id,
        // segurar o clique no token: o Mestre projeta a arte para todos; o jogador vê só para ele
        onTokenHold: (t) => {
          const data = { img: t.img || null, name: t.showName === false && !isGM ? '' : t.name, color: t.color };
          if (isGM) socket.emit('token:show', { id: t.id });
          else showProjection(data, { mode: 'local' });
        },
        onFogChange: (fog) => {
          if (state.table) state.table.fog = fog;
          socket.emit('fog:set', fog);
        },
        // névoa dinâmica
        onWallsChange: (walls) => {
          socket.emit('walls:set', walls);
          if (isGM) window.dispatchEvent(new CustomEvent('mdm:walls-edited', { detail: walls }));
        },
        onDoorToggle: (id) => socket.emit('door:toggle', id),
        pinPlaying: (p) => !!spatial && spatial.isPlaying(p.id),
        // play/pausa do áudio anexado ao token (o Mestre e o dono do token)
        onTokenSound: (t) => {
          const on = !!spatial && spatial.isPlaying('tk:' + t.id);
          socket.emit('token:sound', { id: t.id, [on ? 'stop' : 'play']: true });
        },
        onExplored: isGM ? (data) => {
          if (state.table) state.table.explored = data;
          socket.emit('explored:set', data);
        } : null
      }, mapOpts));
      installMapTools(map, { emit: (ev, d) => socket.emit(ev, d), myId: () => state.me && state.me.id });
      // sons posicionais: quem ouve é o token da pessoa (o Mestre: o token selecionado), senão o centro da tela
      spatial = new SpatialSounds(() => {
        if (!map || !state.table) return null;
        const gsz = 1;
        let t = null;
        if (isGM) t = map.selected && map.selected.size === 1 ? map.tokById([...map.selected][0]) : null;
        else t = tokenOf(state.me.id);
        return t ? { x: t.x + (t.size || 1) / 2 * gsz, y: t.y + (t.size || 1) / 2 * gsz } : map.viewCenter();
      });
      spatial.onState = () => (map.dirty = true);
      spatial.update(audiblePins(state.table));
      voice = new Voice(socket, {
        myId: state.me.id,
        getIceServers: () => state.iceServers,
        getVoicePeers: () => (state.presence || []).filter((p) => p.voice).map((p) => p.id),
        onTrouble: (id) => {
          const p = (state.presence || []).find((x) => x.id === id);
          const nm = p ? p.characterName || p.name : 'um colega';
          toast(isGM
            ? `O áudio com ${nm} não está conectando. Algumas redes (4G, CGNAT, empresas) bloqueiam a conexão direta: configure um servidor TURN em Convidar › Avançado.`
            : `O áudio com ${nm} não está conectando. O Dungeon Desk continua tentando; se não voltar, saia e entre na voz de novo.`, 'error');
        },
        // microfone trocou sozinho (fone desligou/voltou), sumiu, ou o som precisa de um toque para voltar
        onMic: (msg, kind) => toast(msg, kind === 'missing' || kind === 'blocked' ? 'error' : '', 6000),
        getSpatial: () => ({
          mode: audioModeOf(state.table),
          range: state.table ? state.table.hearingRange : 12,
          muffle: state.table && state.table.voiceMuffle != null ? state.table.voiceMuffle : 0.7,
          floorMode: (state.table && state.table.floorAudio) || 'muffle',
          layerOf: (id) => {
            const t = tokenOf(id);
            return t && t.layer && state.table && Array.isArray(state.table.maps) && state.table.maps.length > 1 ? t.layer : null;
          },
          posOf: (id) => {
            const t = tokenOf(id);
            return t ? { x: t.x + (t.size || 1) / 2, y: t.y + (t.size || 1) / 2 } : null;
          },
          seatOf: (id) => {
            const i = seatIndexOf(state.table, id);
            return i < 0 ? null : SEATS[i];
          }
        }),
        onSpeaking: (set) => {
          map.setSpeaking(set);
          vfloat.renderPeople();
          if (camfloat) camfloat.update();
          renderSeats();
        },
        onChange: () => {
          vfloat.render();
          if (camfloat) camfloat.update();
        }
      });
      // avatar na voz = imagem do token da pessoa (vídeo não serve de fundo: fica com as iniciais)
      const avatarOf = (id) => {
        // arte do personagem (vem com a presença); sem ela, a imagem do token
        const pr = (state.presence || []).find((x) => x.id === id);
        if (pr && pr.portrait) return pr.portrait;
        const t = tokenOf(id);
        return t && t.img && !isVideoUrl(t.img) ? t.img : null;
      };
      vfloat = createVoiceFloat({ voice, me: state.me, container: voiceEl, compact: voiceCompact, avatarOf });
      camfloat = createCamFloat({ voice, me: state.me, avatarOf });
      // Sem sideEl (Mestre) não há chat fixo: as rolagens da ficha/compêndio vão direto para o chat da mesa
      panel = sideEl
        ? createSidePanel(sideEl, { socket, isGM, collapsible: !!voiceEl })
        : {
            setMessages() {},
            addMessage() {},
            clear() {},
            roll: (expr, label, hidden = false) =>
              socket.emit('chat:roll', { expr, label, hidden, diceColor: getDiceColor(), diceColor2: getDiceColor2(), diceSkin: getDiceSkin() }, (r) => {
                if (r && !r.ok) toast(r.error, 'error');
              })
          };
      fs = createFullscreen({ frame: seats.frame, mapEl, socket, isGM, me: state.me, actions: fsActions });
      Object.assign(api, { map, voice, panel, voiceFloat: vfloat, seats, fullscreen: fs });
    }
    map.setTable(state.table);
    const curC = state.combat && state.combat.active && state.combat.combatants[state.combat.turn];
    map.activeTokenId = curC ? curC.tokenId : null;
    const mine = tokenOf(state.me.id);
    if (mine) map.rangeTokenId = mine.id;
    panel.setMessages(state.chat);
    extraPanels.forEach((p) => p.setMessages(state.chat));
    vfloat.setPresence(state.presence);
    camfloat.setPresence(state.presence);
    renderSeats();
    fs.renderCombat(state.combat);
    if (first && mine) setTimeout(() => map.centerOn(mine.id), 50);
    if (onInit) onInit(state, first);
    if (onTable) onTable(state.table);
    if (onCombat) onCombat(state.combat);
  });

  socket.on('table', (t) => {
    state.table = t;
    if (!map) return;
    map.setTable(t);
    if (spatial) spatial.update(audiblePins(t));
    const mine = tokenOf(state.me.id);
    map.rangeTokenId = mine ? mine.id : null;
    renderSeats();
    vfloat.renderPeople();
    if (onTable) onTable(t);
  });
  socket.on('token:pos', ({ id, x, y }) => {
    if (!state.table) return;
    const t = state.table.tokens.find((t) => t.id === id);
    if (t && !(map.drag && map.drag.ids && map.drag.ids.includes(id))) {
      t.x = x;
      t.y = y;
    }
    map.updateTokenPos(id, x, y);
  });
  socket.on('fog', (fog) => {
    if (state.table) state.table.fog = fog;
    if (map) map.setFog(fog);
  });
  socket.on('explored', (data) => {
    if (state.table) state.table.explored = data;
    if (map) (data ? map.setExplored(data) : map.resetExplored());
  });
  socket.on('ping:map', ({ x, y, color }) => map && map.ping(x, y, color));
  // armadilha disparada: a animação aparece para todos; quem está olhando outro canto do mapa recebe um aviso
  socket.on('trap:fx', (d) => {
    if (map && !map.playTrap(d) && !isGM) toast('Uma armadilha disparou no mapa!');
  });
  // segunda fase: o monstro que caiu volta (a animação vem antes da mesa com a forma nova)
  socket.on('token:phase', (d) => map && map.playPhase(d));
  // quando o token assenta na mesa, a arte da forma nova cresce de dentro dele, fica uns segundos e volta
  socket.on('phase:show', (d) => revealForm(d, () => (map && d ? map.tokenScreen(d.id) : null)));
  socket.on('ruler', (r) => map && map.setRemoteRuler(r));
  // o Mestre trocou de cena: o jogador vai junto e a tela mostra o próprio token (ou o mapa inteiro)
  socket.on('scene:changed', ({ name, campaign } = {}) => {
    if (isGM || !map) return;
    map.remoteRulers.clear();
    setTimeout(() => {
      const mine = state.table && tokenOf(state.me.id);
      if (mine) map.centerOn(mine.id);
      else map.fitView();
    }, 80);
    toast(campaign ? 'O Mestre trocou de campanha' : name ? `O Mestre mudou de cena: ${name}` : 'O Mestre mudou de cena');
  });
  socket.on('combat', (c) => {
    state.combat = c;
    if (map) {
      const cur = c.active && c.combatants[c.turn];
      map.activeTokenId = cur ? cur.tokenId : null;
      map.dirty = true;
    }
    if (fs) fs.renderCombat(c);
    if (onCombat) onCombat(c);
  });
  // Dados 3D rolando sobre a mesa a cada rolagem (com som)
  const dice3d = createDice3D(mapEl);
  socket.on('chat', (m) => {
    if (state.chat) {
      state.chat.push(m);
      // o servidor guarda as últimas 300 mensagens; aqui também (a lista crescia sem fim numa sessão longa)
      if (state.chat.length > MAX_MSGS) state.chat.splice(0, state.chat.length - MAX_MSGS);
    }
    if (m.roll) dice3d.show(m);
    if (panel) panel.addMessage(m);
    extraPanels.forEach((p) => p.addMessage(m));
    if (fs) fs.addRoll(m);
  });
  socket.on('chat:cleared', () => {
    state.chat = [];
    if (panel) panel.clear();
    extraPanels.forEach((p) => p.clear());
  });
  socket.on('ice', (list) => (state.iceServers = list));
  // projeção da arte de um token (enviada pelo Mestre)
  socket.on('token:show', (data) => showProjection(data, isGM ? { mode: 'gm', onCloseAll: () => socket.emit('token:show:close') } : { mode: 'shared' }));
  socket.on('token:show:close', () => closeProjection());
  // sessão de jogo em andamento (iniciada/encerrada pelo Mestre)
  socket.on('session', (s) => {
    state.activeSession = s || null;
    if (onSessionState) onSessionState(state.activeSession);
  });
  // o Mestre restaurou um backup: todos recarregam com os dados restaurados
  socket.on('app:reload', () => {
    ended = true;
    setTimeout(() => location.reload(), 300);
  });
  // o Mestre encerrou a sessão: sai da voz e da mesa (o servidor desconecta os jogadores)
  socket.on('session:ended', (info) => {
    ended = true;
    try {
      if (voice) voice.leave();
    } catch {}
    if (!isGM) socket.close();
    if (onSessionEnded) onSessionEnded(info || {});
  });
  // quem está na voz (para tocar o som quando um colega entra ou sai enquanto você também está nela)
  let inVoice = null;
  socket.on('presence', (list) => {
    const now = new Set((list || []).filter((p) => p.voice && (!state.me || p.id !== state.me.id)).map((p) => p.id));
    if (inVoice && voice && voice.active) {
      const joined = [...now].some((id) => !inVoice.has(id));
      const left = [...inVoice].some((id) => !now.has(id));
      if (joined) playCue('join');
      else if (left) playCue('leave');
    }
    inVoice = now;
    state.presence = list;
    if (vfloat) vfloat.setPresence(list);
    if (camfloat) camfloat.setPresence(list);
    renderSeats();
    if (onPresence) onPresence(list);
  });

  // Painéis de chat adicionais (ex.: bloco "Chat e rolagens" do apoio do Mestre). Devolve uma função para desligar.
  const extraPanels = new Set();
  function attachPanel(el) {
    const p = createSidePanel(el, { socket, isGM });
    if (state.chat) p.setMessages(state.chat);
    extraPanels.add(p);
    return () => extraPanels.delete(p);
  }
  const api = { socket, state, map: null, voice: null, panel: null, voiceFloat: null, seats: null, fullscreen: null, tokenOf, attachPanel };
  registerSpellEffectHost({ socket, isGM, table: () => state.table, map: () => map });
  return api;
}
