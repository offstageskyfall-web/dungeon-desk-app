import { $, $$, esc, toast, icon, initials, md, avatarHTML } from '/shared/util.js';
import { openTokenPanel } from '/shared/token-panel.js';
import { connectTable, audioModeOf } from '/shared/session.js';
import { seatIndexOf } from '/shared/seats.js';
import { openSheetEditor, blankCharacter, loadCompendium } from '/shared/sheet.js';
import { createQuickSheet, toggleSide, toggleSplit, initSplit } from './quicksheet.js';
import { createPlayerMusic } from './player-music.js';
import { openMixer, setDeaf, isDeaf } from '/shared/mixer.js';
import { checkBonus, showCheckRequest } from '/shared/checks.js';
import { floatingBackground } from '/shared/floating-bg.js';
import { initMesh } from '/shared/icon-mesh.js';
import { getDiceColor, getDiceColor2, getDiceSkin } from '/shared/dice-skins.js';
import { showShortcuts } from '/shared/shortcuts.js';
initMesh();
let pMusic = null;

const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {}
  }
};

let clientId = store.get('mdm.clientId');
if (!clientId) {
  clientId = 'p-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  store.set('mdm.clientId', clientId);
}

const form = $('.join-card');
const stopFloatBg = floatingBackground($('#join'));
let room = null;
let chosenChar = store.get('mdm.character') || '';
let myChar = null; // ficha do personagem em uso
let session = null;
let view = 'home';
let editor = null; // editor de ficha aberto
let editingId = null;

// ======================= ENTRADA =======================
function drawChars() {
  const chars = room ? room.characters : [];
  if (chosenChar && !chars.some((c) => c.id === chosenChar && !c.busy)) chosenChar = '';
  $('#charGrid').innerHTML =
    chars
      .map((c) => `<button type="button" class="char-card ${chosenChar === c.id ? 'sel' : ''}${c.busy ? ' busy' : ''}" data-id="${esc(c.id)}" ${c.busy ? 'disabled title="Outro jogador está usando esta ficha na mesa agora"' : ''}>
        ${avatarHTML(c)}
        <b>${esc(c.name)}</b><small class="muted">${esc([c.race, c.cls].filter(Boolean).join(' • '))}${c.level ? ` • nível ${c.level}` : ''}${c.player ? ` • ${esc(c.player)}` : ''}</small>
        <span class="mini">${c.busy ? '<span>na mesa agora</span>' : c.mine ? '<span>sua ficha</span>' : ''}${c.ac != null ? `<span>CA ${c.ac}</span>` : ''}${c.maxHp ? `<span>PV ${c.hp ?? c.maxHp}/${c.maxHp}</span>` : ''}</span>
      </button>`)
      .join('') +
    `<button type="button" class="char-card ${chosenChar === '' ? 'sel' : ''}" data-id="">
      <span class="av spect">${icon('plus')}</span><b>Sem personagem</b><small class="muted">Entre e crie sua ficha depois, no menu “Minha ficha”</small></button>`;
  $$('.char-card').forEach((b) => (b.onclick = () => {
    chosenChar = b.dataset.id;
    drawChars();
  }));
}

async function loadRoom() {
  try {
    room = await (await fetch('/api/public/room?cid=' + encodeURIComponent(clientId))).json();
  } catch {
    $('#campName').textContent = 'Mestre fora do ar';
    return;
  }
  $('#campName').textContent = room.campaign || 'Mesa sem campanha';
  $('#pwField').hidden = !room.needsPassword;
  form.name.value = store.get('mdm.name') || '';
  drawChars();
}
loadRoom();
loadCompendium().catch(() => {});

form.onsubmit = (e) => {
  e.preventDefault();
  $('#joinError').textContent = '';
  const name = form.name.value.trim();
  if (!name) return;
  store.set('mdm.name', name);
  store.set('mdm.character', chosenChar);
  if (session) session.socket.close();
  session = connectTable({
    auth: { role: 'player', clientId, name, characterId: chosenChar || null, password: form.password.value },
    mapEl: $('#map'),
    sideEl: $('#side'),
    voiceEl: $('#pVoice'),
    voiceCompact: true,
    isGM: false,
    // o Mestre encerrou a sessão: o jogador sai da mesa e da voz e vê um aviso para entrar de novo
    onSessionEnded: (info) => {
      const ov = document.createElement('div');
      ov.className = 'sess-ended';
      ov.innerHTML = `<div class="card"><h2>Sessão encerrada</h2><p>O Mestre encerrou ${info.title ? `a sessão <b>${esc(info.title)}</b>` : 'a sessão'}. Você saiu da mesa virtual e da voz.</p><p class="muted">Até a próxima!</p><button class="btn primary">Voltar para a entrada</button></div>`;
      ov.querySelector('button').onclick = () => location.reload();
      document.body.appendChild(ov);
    },
    // botão direito no próprio token: marcar condições e anéis
    mapOpts: {
      // mini painel sob o token: o meu (ficha/combate); dos outros, só o que o combate mostra
      tokenStats: (tok) => {
        const c = session && session.state.combat;
        const cb = c && c.combatants ? c.combatants.find((x) => x.tokenId === tok.id || (tok.characterId && x.characterId === tok.characterId)) : null;
        if (myChar && session.state.me && tok.owner === session.state.me.id && !tok.summonOf) {
          // em Forma Selvagem: a vida e a CA da forma
          const w = myChar.sheet && myChar.sheet.wildShape;
          if (w) return { hp: w.hp, maxHp: w.maxHp, ac: w.ac };
          const maxHp = (cb && cb.maxHp) || myChar.maxHp;
          return { hp: cb && cb.hp != null ? cb.hp : myChar.hp ?? maxHp, maxHp, ac: (cb && cb.ac) || myChar.ac };
        }
        // outros personagens e NPCs: vida e CA visíveis (do combate, se estiver nele; senão do token)
        if (cb && (cb.isPlayer || cb.npc)) return { hp: cb.hp, maxHp: cb.maxHp, ac: cb.ac };
        if (tok.statsPublic && (tok.maxHp || tok.ac != null)) return { hp: tok.hp ?? tok.maxHp, maxHp: tok.maxHp, ac: tok.ac };
        // "Barra de vida" ligada pelo Mestre: o mesmo painel (PV e CA) que ele vê
        if (tok.hpPublic && (tok.maxHp || tok.ac != null)) return { hp: tok.hp, maxHp: tok.maxHp, ac: tok.ac };
        // monstros: nenhum painel (nem números, nem estado)
        return null;
      },
      // marcador revelado pelo Mestre: mostra o nome; nota no mapa: abre o texto
      onPinClick: (p, e) => (p.kind === 'memo' ? memoCard(p, e) : p.title && toast(p.title)),
      // barra flutuante sobre o próprio token: condições e visão
      selectionActions: (toks) => {
        const t = toks.length === 1 ? toks[0] : null;
        if (!t || !session || !session.state.me || t.owner !== session.state.me.id) return null;
        const open = (b, only) => {
          const r = b.getBoundingClientRect();
          openTokenPanel({ tok: t, x: r.left, y: r.bottom + 8, full: false, only, send: (patch) => session.socket.emit('token:self', Object.assign({ id: t.id }, patch)) });
        };
        return [
          { icon: 'heart-pulse', label: 'Condições do meu token', fn: (e, b) => open(b, 'conds') },
          { icon: 'glasses', label: 'Visão e luz', fn: (e, b) => open(b, 'vision') },
          { icon: 'ruler', label: 'Medir distância (R)', fn: () => session.map.setRulerTool(!session.map.rulerTool) }
        ];
      },
      // esferas do próprio token: girar e mudar o tamanho direto no mapa
      onTokenEdit: (id, patch) => session && session.socket.emit('token:self', Object.assign({ id }, patch)),
      onTokenContext: (tok, e) => {
        if (!session || !session.state.me || tok.owner !== session.state.me.id) return;
        openTokenPanel({ tok, x: e.clientX, y: e.clientY, full: false, send: (patch) => session.socket.emit('token:self', Object.assign({ id: tok.id }, patch)) });
      }
    },
    onError: (msg) => {
      if (!session || !session.state.me) {
        $('#joinError').textContent = msg;
        if (session) session.socket.close();
        session = null;
      } else toast(msg.charAt(0).toUpperCase() + msg.slice(1), 'error');
    },
    onInit: (state, first) => {
      if (pMusic) {
        pMusic.apply(state.music);
        pMusic.initLayers(state.musicLayers || []);
      }
      $('#join').hidden = true;
      // primeira vez na mesa: tutorial rápido
      import('/shared/tour.js').then(({ tourDone }) => {
        if (!tourDone('player2')) setTimeout(() => !document.querySelector('dialog[open]') && playerTour(), 1500);
      });
      stopFloatBg();
      $('#app').hidden = false;
      $('#tCamp').textContent = room && room.campaign ? room.campaign : 'Mesa';
      // clique no logo: mostra/esconde o nome da campanha (lembrado neste aparelho para as outras telas;
      // na mesa virtual ele sempre começa escondido, ver go())
      campName(view);
      $('#campToggle').onclick = () => localStorage.setItem('mdm.campName', $('.player-app .topbar').classList.toggle('camp-off') ? 'off' : 'on');
      if (first) {
        bindSessionEvents();
        go('home');
      }
      refreshMyChar();
    },
    onTable: (t) => {
      checkDeaf();
      quick.tableChanged();
      const mode = audioModeOf(t);
      const seated = seatIndexOf(t, session.state.me.id) >= 0;
      const info = {
        seats: [seated ? 'Áudio por cadeira' : 'Escolha uma cadeira', 'Sua voz sai da cadeira escolhida na borda da mesa; você ouve cada um vindo do lado em que está sentado.'],
        tokens: [`Áudio por tokens • ${Math.round((t.hearingRange || 12) * 1.5)} m`, 'Você ouve melhor quem está perto do seu token. O Mestre é ouvido sempre.'],
        off: ['Áudio normal', '']
      }[mode];
      $('#spatialInfo').innerHTML = `${icon(mode === 'seats' ? 'armchair' : 'volume-2')} ${info[0]}`;
      $('#spatialInfo').title = info[1];
      $('#spatialInfo').classList.toggle('attn', mode === 'seats' && !seated);
    },
    onCombat: (c) => {
      checkDeaf();
      renderInit(c);
      drawHero(c);
      quick.setCombat(c);
    },
    onPresence: () => {
      if (view === 'home' && !homePanel) renderHome();
    }
  });
  bindAttention(session.socket);
  // Música da mesa tocada pelo Mestre (YouTube sincronizado)
  pMusic = createPlayerMusic(session.socket);
};

// ---------- celular: barra de baixo com Mapa / Ficha / Chat (a ficha e o chat sobem por cima do mapa) ----------
let setMobileTab = () => {};
(function mobileTabs() {
  const nav = document.getElementById('mTabs');
  if (!nav) return;
  const set = (setMobileTab = (t) => {
    document.body.classList.toggle('m-sheet', t === 'sheet');
    document.body.classList.toggle('m-chat', t === 'chat');
    nav.querySelectorAll('[data-mt]').forEach((b) => b.classList.toggle('on', b.dataset.mt === t));
  });
  nav.querySelectorAll('[data-mt]').forEach((b) => (b.onclick = () => set(document.body.classList.contains('m-' + b.dataset.mt) ? 'map' : b.dataset.mt)));
})();

function bindSessionEvents() {
  const sock = session.socket;
  bindTableKeys();
  // o Mestre pediu um teste: janela com o bônus da ficha e o botão de rolar
  sock.on('check:request', async (req) => {
    let bonus = 0;
    if (myChar) bonus = checkBonus(myChar, await loadCompendium(), req);
    showCheckRequest(req, { bonus, roll: (mod, mode) => sock.emit('check:roll', { id: req.id, mod, mode, diceColor: getDiceColor(), diceColor2: getDiceColor2(), diceSkin: getDiceSkin() }) });
  });
  // folheto entregue pelo Mestre: abre na hora e entra na lista da página inicial
  sock.on('image:show', (im) => showProjected(im));
  sock.on('handout', (h) => {
    showHandout(h, true);
    if (view === 'home' && !homePanel) renderHome();
  });
  sock.on('me', (me) => {
    Object.assign(session.state.me, me);
    refreshMyChar();
  });
  sock.on('sheet:changed', async ({ id, by }) => {
    if (by === clientId) return;
    if (editor && editingId === id) {
      if (editor.isDirty()) toast('O Mestre alterou esta ficha. Salve ou feche para ver a versão dele.');
      else openEditorById(id);
    } else if (by === 'gm' || by) toast('O Mestre atualizou sua ficha');
    refreshMyChar();
    if (view === 'sheet' && !editor) renderSheetList();
  });
}

// nota no mapa revelada pelo Mestre: cartão com o texto, perto do clique
function memoCard(p, e) {
  document.querySelectorAll('.memo-card').forEach((m) => m.remove());
  const box = document.createElement('div');
  box.className = 'memo-card';
  box.style.setProperty('--mc', p.color || '#c9a227');
  box.innerHTML = `<div class="mc-head">${icon('sticky-note', 'sm')}<b>${esc(p.title || 'Nota')}</b><button type="button" title="Fechar">${icon('x', 'sm')}</button></div>${p.text ? `<div class="mc-text">${md(p.text)}</div>` : ''}`;
  document.body.appendChild(box);
  const x = e ? e.clientX : innerWidth / 2;
  const y = e ? e.clientY : innerHeight / 3;
  box.style.left = Math.max(6, Math.min(x + 12, innerWidth - box.offsetWidth - 6)) + 'px';
  box.style.top = Math.max(6, Math.min(y - 20, innerHeight - box.offsetHeight - 6)) + 'px';
  const close = () => {
    box.remove();
    document.removeEventListener('pointerdown', off, true);
  };
  const off = (ev) => !box.contains(ev.target) && close();
  box.querySelector('button').onclick = close;
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
}

// atalhos de teclado da mesa (jogador): R régua, D desenho, A área, ? lista de atalhos
function bindTableKeys() {
  if (window.__plKeys) return;
  window.__plKeys = true;
  let lastStep = 0;
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const a = document.activeElement;
    if (a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    const m = session && session.map;
    if (!m || !m.el.offsetParent) return;
    const k = e.key.toLowerCase();
    // WASD anda com o token (o selecionado, se for meu; senão o do meu personagem); Q/E giram 45°.
    // Segurar a tecla continua andando. Com o token virado na diagonal, o W anda na diagonal.
    const STEP = { w: [1, 0], s: [-1, 0], a: [0, -1], d: [0, 1] };
    if (!e.shiftKey && (STEP[k] || k === 'q' || k === 'e')) {
      const me = session.state.me;
      const mine = (t) => t && me && t.owner === me.id;
      const sel = [...(m.selected || [])].map((id) => m.tokById(id)).find(mine);
      const tok = sel || session.tokenOf(me && me.id);
      if (!tok) return;
      e.preventDefault();
      if (STEP[k]) {
        const now = performance.now();
        if (e.repeat && now - lastStep < 140) return; // segurando: ~7 quadrados por segundo
        lastStep = now;
        if (!m.stepToken(tok.id, STEP[k][0], STEP[k][1]) && !e.repeat && m.collides() && !tok.locked) toast('Uma parede bloqueia o caminho.');
      } else if (!e.repeat) {
        if (session.state.table && session.state.table.perms && session.state.table.perms.tokenEdit === false) return toast('O Mestre desligou girar o próprio token.');
        m.turnToken(tok.id, k === 'e' ? 1 : -1);
      }
      return;
    }
    if (e.repeat) return;
    if (k === '?') {
      e.preventDefault();
      showShortcuts([
        ['Ferramentas', [['R', 'Medir distância (régua com paradas)'], ['Shift+D', 'Desenho'], ['Shift+A', 'Área de efeito'], ['Esc', 'Fechar a ferramenta'], ['Z', 'Tela cheia (só o mapa; Z de novo volta)'], ['M', 'Ligar/desligar o microfone (na voz)']]],
        ['Mesa', [['W A S D', 'Andar com o seu token (frente, esquerda, trás, direita)'], ['Q / E', 'Girar o token 45° (virado na diagonal, o W anda na diagonal)'], ['Arrastar', 'Mover o seu token'], ['Duplo clique', 'Pingar (todos veem)'], ['Segurar o clique', 'Ver a arte do token'], ['Roda do mouse', 'Zoom']]],
        ['Régua', [['Shift+arrastar', 'Medir'], ['Shift+clique', 'Marcar uma parada (com o Shift seguro)'], ['Botão direito', 'Tirar a última parada'], ['Esc', 'Terminar a régua']]]
      ]);
    } else if (k === 'z' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (session.fullscreen) session.fullscreen.toggle();
    } else if (k === 'r' && !e.shiftKey) {
      e.preventDefault();
      if (m.mt && m.mt.active()) m.mt.close();
      m.setRulerTool(!m.rulerTool);
    } else if ((k === 'd' || k === 'a') && e.shiftKey && m.mt) {
      e.preventDefault();
      m.setRulerTool(false);
      if (m.mt.active()) m.mt.close();
      else m.mt.open(k === 'd' ? 'draw' : 'tpl');
    }
  });
}

// ======================= NAVEGAÇÃO =======================
// nome da campanha na barra de cima: escondido por padrão; some (deslizando) ao entrar na mesa virtual; nas outras telas segue a escolha do jogador
function campName(v) {
  const bar = $('.player-app .topbar');
  if (!bar) return;
  let saved = null;
  try {
    saved = localStorage.getItem('mdm.campName');
  } catch {}
  bar.classList.toggle('camp-off', v === 'table' || saved !== 'on'); // padrão: escondido (o logo mostra)
}
function go(v, opening) {
  view = v;
  campName(v);
  document.body.dataset.view = v;
  $('#homeView').hidden = v !== 'home';
  $('#sheetView').hidden = v !== 'sheet';
  $('#tableArea').hidden = v !== 'table';
  $$('.pnav button').forEach((b) => b.classList.toggle('on', b.dataset.go === v));
  // A voz fica fixa no topo da coluna esquerda da mesa virtual.
  if (session && session.voiceFloat) session.voiceFloat.show();
  if (v === 'home') renderHome();
  if (v === 'sheet' && !editor && !opening) renderSheetList();
  if (v === 'table' && session && session.map) setTimeout(() => {
    session.map.resize();
    const t = session.tokenOf(session.state.me.id);
    if (t && !session.map._centered) {
      session.map.centerOn(t.id);
      session.map._centered = true;
    }
  }, 30);
}
$$('.pnav button').forEach((b) => (b.onclick = () => go(b.dataset.go)));

// ======================= TUTORIAL (passeia pelas abas e por dentro da mesa) =======================
// botão "Como usar" na barra de cima: refaz o tutorial quando quiser (precisa estar conectado à mesa)
$('#tourBtn').onclick = () => {
  if (!session || !session.state.me) return toast('Entre na mesa para ver o tutorial');
  playerTour();
};
async function playerTour() {
  const { startTour, PLAYER_TOUR } = await import('/shared/tour.js');
  const back = view;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const mobile = () => { const n = $('#mTabs'); return n && n.offsetParent !== null; };
  const hasChar = !!(myChar || (session.state.me && session.state.me.characterId));
  startTour('player2', PLAYER_TOUR, {
    flags: [hasChar ? 'hasChar' : 'noChar'],
    before: async (s) => {
      if (s.view && view !== s.view) {
        go(s.view);
        await wait(350);
      }
      if (s.mt && view === 'table' && mobile()) {
        setMobileTab(s.mt);
        await wait(250);
      }
    },
    onEnd: () => {
      setMobileTab('map');
      if (view !== back) go(back);
    }
  });
}

// ======================= CHAMAR O MESTRE (fila de chamados; botão da mão na barra de cima) =======================
let call = { on: false };
const ord = (n) => `${n}º`;
function paintCall() {
  const b = $('#callGM');
  if (!b) return;
  b.classList.toggle('on', !!call.on);
  b.classList.toggle('next', !!call.on && call.pos === 1);
  b.querySelector('span').textContent = call.on ? (call.pos === 1 ? 'Você é o próximo' : `${ord(call.pos)} na fila`) : 'Chamar o Mestre';
  b.querySelector('b').textContent = call.on ? ord(call.pos) : '';
  b.title = call.on
    ? `Você está na fila do Mestre: ${ord(call.pos)} de ${call.total}. Clique para sair da fila.`
    : 'Chamar a atenção do Mestre: você entra na fila de chamados (aperte de novo para sair)';
}
$('#callGM').onclick = () => {
  if (!session) return;
  session.socket.emit('attention:call', !call.on);
  if (call.on) {
    call = { on: false };
    paintCall();
  }
};
function bindAttention(socket) {
  socket.on('attention:mine', (st) => {
    st = st && typeof st === 'object' ? st : { on: !!st };
    const was = call;
    if (st.on && !was.on) toast(st.pos === 1 ? 'O Mestre foi avisado: você é o próximo' : `O Mestre foi avisado: você é o ${ord(st.pos)} na fila`);
    else if (st.on && was.on && st.pos === 1 && was.pos > 1) toast('Você é o próximo na fila do Mestre');
    if (!st.on && was.on && st.seen) toast('O Mestre atendeu o seu chamado');
    call = st.on ? st : { on: false };
    paintCall();
  });
  bindFocus(socket);
}

// ======================= CONDIÇÃO SURDO =======================
// Com o token (ou o personagem no combate) sob a condição Surdo, este aparelho silencia todos os sons da mesa.
function checkDeaf() {
  if (!session || !session.state.me) return;
  const has = (l) => Array.isArray(l) && l.some((k) => /^surd[oa]$/i.test(String(k).trim()));
  const tok = session.tokenOf(session.state.me.id);
  const c = session.state.combat;
  const charId = (myChar && myChar.id) || session.state.me.characterId;
  const cb = c && c.combatants ? c.combatants.find((x) => (tok && x.tokenId === tok.id) || (charId && x.characterId === charId)) : null;
  const on = !!((tok && has(tok.conditions)) || (cb && has(cb.conditions)));
  if (on === isDeaf()) return;
  setDeaf(on);
  document.body.classList.toggle('p-deaf', on);
  toast(on ? 'Seu personagem está Surdo: todos os sons da mesa foram silenciados até a condição acabar.' : 'Seu personagem voltou a ouvir: os sons da mesa voltaram.', on ? 'error' : undefined);
}

// ======================= PEDIR ATENÇÃO (o Mestre chama o foco de todos) =======================
// Aviso em tela cheia, com sino, até o jogador responder "Estou aqui" (o Mestre vê quem respondeu).
let focusAc = null;
function focusBell() {
  try {
    focusAc = focusAc || new AudioContext();
    if (focusAc.state !== 'running') focusAc.resume().catch(() => {});
    const t = focusAc.currentTime;
    // três toques de sino, bem audíveis por cima da conversa
    [[1047, 0], [1319, 0.18], [1568, 0.36], [1047, 0.9], [1319, 1.08], [1568, 1.26]].forEach(([f, d]) => {
      const o = focusAc.createOscillator();
      const g = focusAc.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.32, t + d + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.7);
      o.connect(g).connect(focusAc.destination);
      o.start(t + d);
      o.stop(t + d + 0.75);
    });
  } catch {}
}
function bindFocus(socket) {
  let shown = null;
  const close = () => {
    if (shown) shown.el.remove();
    shown = null;
  };
  socket.on('focus:call', (req) => {
    if (!req || !req.id) return;
    close();
    const el = document.createElement('div');
    el.className = 'focus-ov';
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-label', 'O Mestre pede a atenção de todos');
    el.innerHTML = `<div class="focus-card mesh-frame"><div class="focus-ic">${icon('focus', 'xl')}</div>
      <p class="eyebrow">Mestre</p><h2>Atenção, mesa!</h2><p>O Mestre pede o foco de todos de volta na sessão.</p>
      <button class="btn primary focus-ok" type="button">${icon('check', 'sm')} Estou aqui</button></div>`;
    document.body.appendChild(el);
    shown = { id: req.id, el };
    const ok = el.querySelector('.focus-ok');
    ok.onclick = () => {
      socket.emit('focus:ack', req.id);
      close();
    };
    setTimeout(() => ok.focus(), 50);
    focusBell();
    try {
      navigator.vibrate && navigator.vibrate([200, 100, 200]);
    } catch {}
  });
  socket.on('focus:end', (d) => {
    if (shown && (!d || !d.id || d.id === shown.id)) close();
  });
}

// ======================= FOLHETOS (o Mestre entrega cartas, pistas e imagens) =======================
// imagem mostrada pelo Mestre na hora (ex.: um NPC); só uma aberta por vez
function showProjected(im) {
  if (!im || !im.url) return;
  document.querySelectorAll('dialog.proj-modal').forEach((d) => d.close());
  const dlg = document.createElement('dialog');
  dlg.className = 'modal ho-modal proj-modal mesh-frame';
  dlg.innerHTML = `<form method="dialog"><p class="eyebrow ho-new">${icon('cast', 'sm')} O Mestre está mostrando</p><h2 class="ho-title">${esc(im.title || '')}</h2>
    <img class="ho-img proj-img" src="${esc(im.url)}" alt="">${im.text ? `<div class="ho-text notes">${md(im.text)}</div>` : ''}
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" value="ok">Fechar</button></div></form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

function showHandout(h, fresh = false) {
  if (!h) return;
  const dlg = document.createElement('dialog');
  dlg.className = 'modal ho-modal mesh-frame';
  dlg.innerHTML = `<form method="dialog">${fresh ? `<p class="eyebrow ho-new">${icon('sticker', 'sm')} O Mestre te entregou um folheto</p>` : ''}<h2 class="ho-title">${esc(h.title || 'Folheto')}</h2>
    ${(h.images || []).map((im) => `<img class="ho-img" src="${esc(im.url)}" alt="">`).join('')}${h.text ? `<div class="ho-text notes">${md(h.text)}</div>` : ''}
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" value="ok">Fechar</button></div></form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

// ======================= INÍCIO (menu principal) =======================
let homePanel = null; // painel aberto dentro do Início (ex.: lugares)
function renderHome() {
  if (!session) return;
  homePanel = null;
  session.socket.emit('overview:get', (o) => {
    const el = $('#homeView');
    if (!o || !o.campaign) {
      el.innerHTML = `<div class="home-wrap"><div class="empty mesh">${icon('castle', 'xl')}<p>O Mestre ainda não abriu uma campanha.</p></div>${playBtn()}</div>`;
      bindPlay();
      return;
    }
    const s = o.sessions;
    el.innerHTML = `<div class="home-wrap">
      <section class="home-hero mesh">
        <div class="hh-text"><p class="eyebrow">${esc(o.campaign.setting || 'Campanha')}</p><h1>${esc(o.campaign.name)}</h1>
          ${o.campaign.description ? `<div class="hh-desc">${md(o.campaign.description)}</div>` : ''}</div>
        <div class="hh-cta">${playBtn()}
          <button class="btn big-sec" data-gosheet>${icon('scroll-text', 'sm')} ${myChar ? `Ficha de ${esc(myChar.name)}` : 'Criar minha ficha'}</button></div>
      </section>
      <div class="home-stats">
        <div class="hs"><b>${s.length}</b><small>Sessões</small></div>
        <div class="hs"><b>${o.players.length}</b><small>Personagens</small></div>
        <div class="hs"><b>${o.npcs.length}</b><small>NPCs conhecidos</small></div>
        <button class="hs hs-link" data-locs><b>${o.locations.length}</b><small>Lugares</small>${icon('chevron-right', 'sm')}</button>
      </div>
      <div class="home-grid">
        <section class="hcard"><h3>${icon('users', 'sm')} O grupo</h3>
          ${o.players.length ? `<ul class="plist">${o.players.map((p) => `<li>${avatarHTML(p, 'av', p.online ? '<i class="on"></i>' : '')}
            <span><b>${esc(p.name)}</b>${p.mine ? ' <span class="tag red">você</span>' : ''}<small>${esc([p.race, p.cls && `${p.cls} ${p.level || ''}`].filter(Boolean).join(' • ') || 'ficha em construção')}${p.player ? ` — ${esc(p.player)}` : ''}</small></span></li>`).join('')}</ul>` : '<p class="muted">Nenhum personagem ainda.</p>'}
        </section>
        <section class="hcard"><h3>${icon('scroll-text', 'sm')} Sessões</h3>
          ${s.length ? `<ul class="slist">${s.slice(0, 5).map((x) => `<li><span class="sn">${x.number ? '#' + x.number : '—'}</span><span><b>${esc(x.title || 'Sessão')}</b><small>${esc(x.date || '')}</small>${x.summary ? `<p>${esc(x.summary)}</p>` : ''}</span></li>`).join('')}</ul>${s.length > 5 ? `<p class="muted small">e mais ${s.length - 5}…</p>` : ''}` : '<p class="muted">A aventura ainda vai começar.</p>'}
        </section>
        ${(o.handouts || []).length ? `<section class="hcard"><h3>${icon('sticker', 'sm')} Folhetos</h3><ul class="nlist ho-list">${o.handouts.map((h) => `<li data-ho="${esc(h.id)}">${h.images && h.images.length ? `<span class="loc-mini" style="background-image:url('${esc(h.images[0].url)}')"></span>` : ''}<span><b>${esc(h.title)}</b>${h.text ? `<p>${esc(h.text.slice(0, 120))}</p>` : ''}</span></li>`).join('')}</ul></section>` : ''}
        <section class="hcard"><h3>${icon('drama', 'sm')} NPCs</h3>
          ${o.npcs.length ? `<ul class="nlist">${o.npcs.map((n) => `<li><b>${esc(n.name)}</b>${n.attitude ? ` <span class="tag">${esc(n.attitude)}</span>` : ''}<small>${esc([n.role, n.location].filter(Boolean).join(' • '))}</small>${n.appearance ? `<p>${esc(n.appearance)}</p>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Ninguém marcante por enquanto.</p>'}
        </section>
        <section class="hcard"><h3>${icon('map', 'sm')} Lugares <span class="spacer"></span>${o.locations.length ? `<button class="btn small" data-locs>Ver todos ${icon('chevron-right', 'sm')}</button>` : ''}</h3>
          ${o.locations.length ? `<ul class="nlist loc-list">${o.locations.map((l) => `<li data-loc="${esc(l.id)}">${l.images && l.images.length ? `<span class="loc-mini" style="background-image:url('${esc(l.images[0].url)}')"></span>` : ''}<span><b>${esc(l.name)}</b>${l.kind ? ` <span class="tag">${esc(l.kind)}</span>` : ''}${l.images && l.images.length ? ` <span class="tag">${icon('image-up', 'sm')} ${l.images.length}</span>` : ''}<small>${esc(l.region || '')}</small>${l.description ? `<p>${esc(l.description)}</p>` : ''}</span></li>`).join('')}</ul>` : '<p class="muted">Nenhum lugar visitado ainda.</p>'}
        </section>
      </div></div>`;
    bindPlay();
    $$('[data-locs]', el).forEach((b) => (b.onclick = () => renderLocations(o.locations)));
    $$('[data-ho]', el).forEach((li) => (li.onclick = () => showHandout(o.handouts.find((h) => h.id === li.dataset.ho))));
    $$('[data-loc]', el).forEach((li) => (li.onclick = () => showLocation(o.locations.find((l) => l.id === li.dataset.loc))));
    const gs = el.querySelector('[data-gosheet]');
    if (gs) gs.onclick = () => {
      go('sheet', true);
      if (myChar) openEditorById(myChar.id);
      else openEditor(blankCharacter(session.state.me.name));
    };
  });
}
// Painel de locais do jogador (só os que o Mestre não ocultou): lista com imagens e página de cada local.
function renderLocations(locs, openId) {
  homePanel = 'locs';
  const el = $('#homeView');
  el.innerHTML = `<div class="home-wrap"><div class="sl-head"><button class="btn" data-back>← Início</button><h2>${icon('map')} Lugares</h2></div>
    ${locs.length ? `<div class="ploc-grid">${locs.map((l) => `<div class="ploc-card" data-loc="${esc(l.id)}">
        <div class="thumb" style="${l.images.length ? `background-image:url('${esc(l.images[0].url)}')` : ''}">${l.images.length ? '' : icon('map', 'xl')}${l.images.length > 1 ? `<span class="tag">${icon('image-up', 'sm')} ${l.images.length}</span>` : ''}</div>
        <div class="body"><b>${esc(l.name)}</b>${l.kind ? ` <span class="tag">${esc(l.kind)}</span>` : ''}<small>${esc(l.region || '')}</small>${l.description ? `<p>${esc(l.description)}</p>` : ''}</div></div>`).join('')}</div>`
      : '<div class="empty">Nenhum lugar visitado ainda.</div>'}</div>`;
  el.querySelector('[data-back]').onclick = renderHome;
  $$('[data-loc]', el).forEach((c) => (c.onclick = () => showLocation(locs.find((l) => l.id === c.dataset.loc))));
  if (openId) showLocation(locs.find((l) => l.id === openId));
}
// Janela do lugar: a imagem à esquerda e a descrição direto ao lado (miniaturas trocam a imagem)
function showLocation(loc) {
  if (!loc) return;
  const imgs = loc.images || [];
  let cur = 0;
  const dlg = document.createElement('dialog');
  dlg.className = 'modal loc-view' + (imgs.length ? '' : ' no-img');
  dlg.innerHTML = `<form method="dialog"><div class="lv-grid">
      ${imgs.length ? `<div class="lv-media"><a class="lv-img" target="_blank" rel="noopener" title="Abrir a imagem em tamanho real"><img alt=""></a>
        ${imgs.length > 1 ? `<div class="lv-thumbs">${imgs.map((im, i) => `<button type="button" data-i="${i}" title="${esc(im.name || '')}" style="background-image:url('${esc(im.url)}')"></button>`).join('')}</div>` : ''}</div>` : ''}
      <aside class="lv-info"><h2>${esc(loc.name)}</h2>
        <div class="lv-tags">${loc.kind ? `<span class="tag">${esc(loc.kind)}</span>` : ''}${loc.region ? `<span class="muted small">${icon('map-pin', 'sm')} ${esc(loc.region)}</span>` : ''}</div>
        ${loc.description ? `<div class="notes lv-desc">${md(loc.description)}</div>` : '<p class="muted">Sem descrição deste lugar.</p>'}
      </aside></div>
    <div class="modal-actions"><b class="lv-cap"></b><span class="spacer"></span><button class="btn primary" value="ok">Fechar</button></div></form>`;
  const show = (i) => {
    if (!imgs.length) return;
    cur = i;
    const im = imgs[i];
    dlg.querySelector('.lv-img img').src = im.url;
    dlg.querySelector('.lv-img').href = im.url;
    dlg.querySelector('.lv-cap').textContent = im.name || '';
    dlg.querySelectorAll('.lv-thumbs button').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === i));
  };
  dlg.querySelectorAll('.lv-thumbs button').forEach((b) => (b.onclick = () => show(Number(b.dataset.i))));
  dlg.addEventListener('keydown', (e) => {
    if (imgs.length < 2) return;
    if (e.key === 'ArrowRight') show((cur + 1) % imgs.length);
    if (e.key === 'ArrowLeft') show((cur - 1 + imgs.length) % imgs.length);
  });
  show(0);
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

const playBtn = () => `<button class="btn primary play-btn" data-play>${icon('swords')} Vamos jogar</button>`;
function bindPlay() {
  $$('[data-play]').forEach((b) => (b.onclick = () => go('table')));
}

// ======================= MINHA FICHA =======================
function renderSheetList() {
  session.socket.emit('sheet:list', (list) => {
    const el = $('#sheetView');
    const current = session.state.me.characterId;
    el.innerHTML = `<div class="sheet-list-wrap">
      <div class="sl-head"><h2>${icon('scroll-text')} Minhas fichas</h2><span class="spacer"></span><button class="btn" data-import title="Ficha do Dungeon Desk (.json), do Foundry VTT (ator dnd5e) ou o JSON do D&D Beyond">${icon('download', 'sm')} Importar ficha</button><button class="btn primary" data-new>${icon('plus', 'sm')} Criar personagem</button></div>
      ${list.length ? `<div class="sl-grid">${list.map((c) => `<div class="sl-card ${c.id === current ? 'cur' : ''}">
          ${avatarHTML(c)}
          <div><b>${esc(c.name)}</b><small>${esc([c.race, c.cls].filter(Boolean).join(' • ') || 'ficha incompleta')}${c.level ? ` • nível ${c.level}` : ''}</small>
            <div class="stats">${c.ac != null ? `<span class="stat">CA <b>${c.ac}</b></span>` : ''}${c.maxHp ? `<span class="stat">PV <b>${c.hp ?? c.maxHp}/${c.maxHp}</b></span>` : ''}</div></div>
          <div class="sl-act"><button class="btn small primary" data-open="${esc(c.id)}">${icon('pencil', 'sm')} Abrir</button>
            ${c.id === current ? '<span class="tag red">em uso na mesa</span>' : `<button class="btn small" data-use="${esc(c.id)}">${icon('play', 'sm')} Usar na mesa</button>`}</div>
        </div>`).join('')}</div>` : `<div class="empty">${icon('scroll-text', 'xl')}<h2>Nenhuma ficha ainda</h2><p>Monte seu personagem passo a passo: raça, classe, atributos, perícias e magias.</p><button class="btn primary" data-new>${icon('plus', 'sm')} Criar personagem</button></div>`}
    </div>`;
    $$('[data-new]', el).forEach((b) => (b.onclick = () => openEditor(blankCharacter(session.state.me.name))));
    $$('[data-import]', el).forEach((b) => (b.onclick = async () => {
      try {
        const { pickCharacterFile } = await import('/shared/char-import.js');
        const doc = await pickCharacterFile(await loadCompendium());
        if (!doc) return;
        if (!doc.player) doc.player = session.state.me.name;
        toast('Ficha importada: confira e clique em Salvar');
        openEditor(doc);
      } catch (e) {
        toast(e.message, 'error');
      }
    }));
    $$('[data-open]', el).forEach((b) => (b.onclick = () => openEditorById(b.dataset.open)));
    $$('[data-use]', el).forEach((b) => (b.onclick = () => useCharacter(b.dataset.use)));
  });
}

function openEditorById(id) {
  session.socket.emit('sheet:get', id, (doc) => {
    if (!doc) return toast('Ficha indisponível', 'error');
    openEditor(doc);
  });
}

async function openEditor(doc) {
  editingId = doc.id || null;
  const el = $('#sheetView');
  el.innerHTML = '<div class="sheet-host"></div>';
  editor = await openSheetEditor(el.querySelector('.sheet-host'), {
    doc,
    uploadImage: (dataUrl) =>
      new Promise((resolve, reject) => session.socket.emit('upload:image', dataUrl, (r) => (r && r.url ? resolve(r.url) : reject(new Error((r && r.error) || 'Falha ao enviar'))))),
    onRoll: (expr, label) => {
      session.panel.roll(expr, label);
      toast(`${label} rolado no chat`);
    },
    onSave: (d) =>
      new Promise((resolve, reject) =>
        session.socket.emit('sheet:save', d, async (r) => {
          if (!r || r.error) {
            toast((r && r.error) || 'Erro ao salvar', 'error');
            return reject(new Error('save'));
          }
          editingId = r.item.id;
          if (!session.state.me.characterId) await useCharacter(r.item.id, true);
          refreshMyChar();
          resolve(r);
        })
      ),
    onClose: () => {
      editor = null;
      editingId = null;
      renderSheetList();
    },
    // só quem criou a ficha pode apagá-la (o personagem de um colega que você assumiu fica sem o botão)
    onDelete: doc.createdBy && doc.createdBy !== session.state.me.id ? undefined : (d) =>
      session.socket.emit('sheet:delete', d.id, (r) => {
        if (r && r.error) return toast(r.error, 'error');
        editor = null;
        editingId = null;
        if (session.state.me.characterId === d.id) useCharacter(null, true);
        renderSheetList();
      })
  });
}

function useCharacter(id, silent) {
  return new Promise((resolve) =>
    session.socket.emit('me:character', id, (r) => {
      if (r && r.error) toast(r.error, 'error');
      else if (!silent) toast(id ? 'Personagem em uso na mesa' : 'Sem personagem');
      if (r && r.me) Object.assign(session.state.me, r.me);
      store.set('mdm.character', id || '');
      refreshMyChar();
      if (view === 'sheet' && !editor) renderSheetList();
      resolve();
    })
  );
}

function refreshMyChar() {
  const id = session && session.state.me.characterId;
  if (!id) {
    myChar = null;
    drawHero();
    quick.setDoc(null);
    return;
  }
  session.socket.emit('sheet:get', id, (doc) => {
    myChar = doc;
    drawHero();
    quick.setDoc(doc);
  });
}

// Ficha rápida na coluna esquerda da mesa
const quick = createQuickSheet($('#quickSheet'), {
  roll: (expr, label) => session && session.panel.roll(expr, label),
  save: (d) =>
    new Promise((resolve, reject) =>
      session.socket.emit('sheet:save', d, (r) => {
        if (!r || r.error) {
          toast((r && r.error) || 'Erro ao salvar', 'error');
          return reject(new Error('save'));
        }
        myChar = r.item;
        drawHero();
        resolve(r);
      })
    ),
  emit: (ev, data) => session && session.socket.emit(ev, data),
  tokens: () => (session && session.state.table && session.state.table.tokens) || [],
  openFull: (id) => {
    go('sheet', true);
    if (id) openEditorById(id);
    else renderSheetList();
  }
});

// ======================= MESA =======================
// Layout (botão da barra de cima): de que lado fica a ficha e se o chat vai para o outro lado
$('#layoutBtn').onclick = (e) => {
  e.stopPropagation();
  const old = document.querySelector('.lay-pop');
  if (old) return old.remove();
  const pop = document.createElement('div');
  pop.className = 'lay-pop';
  const draw = () => {
    const right = document.body.classList.contains('pside-right');
    let split = false;
    try {
      split = localStorage.getItem('mdm.pSplit') === '1';
    } catch {}
    const opt = (k, on, ic, label, sub) => `<button type="button" data-lay="${k}" class="${on ? 'on' : ''}">${icon(ic, 'sm')}<span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span>${on ? icon('check', 'sm lay-ok') : ''}</button>`;
    pop.innerHTML = `<div class="lay-h">${icon('columns-2', 'sm')} Layout da mesa</div>
      ${opt('left', !right, 'panel-left', split ? 'Ficha à esquerda, chat à direita' : 'Ficha à esquerda', '')}
      ${opt('right', right, 'panel-right', split ? 'Ficha à direita, chat à esquerda' : 'Ficha à direita', '')}
      <hr>
      ${opt('split', split, 'columns-2', 'Dividir a ficha e o chat', 'Cada um num lado da tela (telas largas)')}`;
    pop.querySelectorAll('[data-lay]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.lay;
      if (k === 'split') toggleSplit();
      else if ((k === 'right') !== document.body.classList.contains('pside-right')) toggleSide();
      draw();
    }));
  };
  draw();
  document.body.appendChild(pop);
  const r = e.currentTarget.getBoundingClientRect();
  pop.style.top = r.bottom + 6 + 'px';
  pop.style.left = Math.max(8, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8)) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', function off(ev) {
    if (pop.contains(ev.target) || ev.target.closest('#layoutBtn')) return;
    pop.remove();
    document.removeEventListener('pointerdown', off);
  }), 0);
};
initSplit();

// Largura da coluna do chat no modo dividido: arrastar a borda entre o chat e o mapa (lembrada; duplo clique volta)
(function initChatWidth() {
  const col = $('#psideChat');
  const app = $('.player-app');
  if (!col || !app) return;
  const KEY = 'mdm.pchatW';
  const MIN = 240;
  const setW = (w) => app.style.setProperty('--pchat-w', Math.round(w) + 'px');
  try {
    const saved = Number(localStorage.getItem(KEY));
    if (saved >= MIN) setW(Math.min(saved, window.innerWidth * 0.45));
  } catch {}
  const grip = document.createElement('div');
  grip.className = 'pside-resize pchat-resize';
  grip.title = 'Arraste para mudar a largura do chat (duplo clique volta ao padrão)';
  col.appendChild(grip);
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      grip.setPointerCapture(e.pointerId);
    } catch {}
    // o chat fica do lado oposto ao da ficha
    const chatLeft = document.body.classList.contains('pside-right');
    const area = $('.table-area').getBoundingClientRect();
    let w = col.getBoundingClientRect().width;
    grip.classList.add('drag');
    document.body.classList.add('pside-resizing');
    const move = (ev) => {
      const sheetW = $('.pside:not(.pside-chat)').getBoundingClientRect().width;
      const max = Math.max(MIN, Math.min(640, area.width - sheetW - 320));
      w = Math.max(MIN, Math.min(max, chatLeft ? ev.clientX - area.left : area.right - ev.clientX));
      setW(w);
    };
    const up = () => {
      grip.classList.remove('drag');
      document.body.classList.remove('pside-resizing');
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      window.dispatchEvent(new Event('resize'));
      try {
        localStorage.setItem(KEY, String(Math.round(w)));
      } catch {}
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
  });
  grip.ondblclick = () => {
    app.style.removeProperty('--pchat-w');
    window.dispatchEvent(new Event('resize'));
    try {
      localStorage.removeItem(KEY);
    } catch {}
  };
})();

// Altura do chat na coluna do jogador: arrastar a divisória entre a ficha e o chat (lembrada entre sessões)
(function initChatResize() {
  const split = $('#psideSplit');
  const col = $('.pside:not(.pside-chat)');
  if (!split || !col) return;
  const KEY = 'mdm.pchatH';
  const setH = (h) => col.style.setProperty('--pchat-h', Math.round(h) + 'px');
  try {
    const saved = Number(localStorage.getItem(KEY));
    if (saved >= 120) setH(saved);
  } catch {}
  split.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      split.setPointerCapture(e.pointerId);
    } catch {}
    const side = $('#side');
    const h0 = side.getBoundingClientRect().height;
    const total = col.getBoundingClientRect().height;
    const y0 = e.clientY;
    let h = h0;
    split.classList.add('drag');
    const move = (ev) => {
      h = Math.max(120, Math.min(total - 140, h0 - (ev.clientY - y0)));
      setH(h);
    };
    const up = () => {
      split.classList.remove('drag');
      split.removeEventListener('pointermove', move);
      split.removeEventListener('pointerup', up);
      try {
        localStorage.setItem(KEY, String(Math.round(h)));
      } catch {}
    };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', up);
  });
  split.ondblclick = () => {
    col.style.removeProperty('--pchat-h');
    try {
      localStorage.removeItem(KEY);
    } catch {}
  };
})();
// Largura da coluna do jogador (ficha e chat): arrastar a borda entre a coluna e o mapa (lembrada; duplo clique volta)
(function initSideWidth() {
  const col = $('.pside:not(.pside-chat)');
  const app = $('.player-app');
  if (!col || !app) return;
  const KEY = 'mdm.psideW';
  const MIN = 260;
  const setW = (w) => app.style.setProperty('--pside-w', Math.round(w) + 'px');
  try {
    const saved = Number(localStorage.getItem(KEY));
    if (saved >= MIN) setW(Math.min(saved, window.innerWidth * 0.6));
  } catch {}
  const grip = document.createElement('div');
  grip.className = 'pside-resize';
  grip.title = 'Arraste para mudar a largura da coluna (duplo clique volta ao padrão)';
  col.appendChild(grip);
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      grip.setPointerCapture(e.pointerId);
    } catch {}
    const right = document.body.classList.contains('pside-right');
    const area = $('.table-area').getBoundingClientRect();
    let w = col.getBoundingClientRect().width;
    grip.classList.add('drag');
    document.body.classList.add('pside-resizing');
    const move = (ev) => {
      const max = Math.max(MIN, Math.min(720, area.width - 360));
      w = Math.max(MIN, Math.min(max, right ? area.right - ev.clientX : ev.clientX - area.left));
      setW(w);
    };
    const up = () => {
      grip.classList.remove('drag');
      document.body.classList.remove('pside-resizing');
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      try {
        localStorage.setItem(KEY, String(Math.round(w)));
      } catch {}
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
  });
  grip.ondblclick = () => {
    app.style.removeProperty('--pside-w');
    try {
      localStorage.removeItem(KEY);
    } catch {}
  };
})();
$('#fsBtn').onclick = () => session && session.fullscreen && session.fullscreen.toggle();
// na tela cheia o mesmo botão vira "Sair"
window.addEventListener('mdm:fullscreen', () => {
  const on = !!(session && session.fullscreen && session.fullscreen.active);
  $('#fsBtn').innerHTML = `${icon(on ? 'minimize' : 'maximize', 'sm')} ${on ? 'Sair' : 'Tela cheia'}`;
  $('#fsBtn').title = on ? 'Sair da tela cheia (Esc ou tecla Z)' : 'Tela cheia: só mapa, dados e iniciativa (tecla Z)';
});
$('#centerMe').onclick = () => {
  if (!session) return;
  const t = session.tokenOf(session.state.me.id);
  if (t) session.map.centerOn(t.id);
};

// Distintivo do personagem na barra superior (PV vem do combate quando houver).
function drawHero(c = session && session.state.combat) {
  const el = $('#heroBadge');
  if (!myChar) {
    el.hidden = true;
    return;
  }
  const inCombat = c && c.combatants ? c.combatants.find((x) => x.characterId === myChar.id) : null;
  const hp = inCombat && inCombat.hp != null ? inCombat.hp : myChar.hp;
  const maxHp = (inCombat && inCombat.maxHp) || myChar.maxHp;
  const ac = (inCombat && inCombat.ac) || myChar.ac;
  const pct = maxHp ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 100;
  el.hidden = false;
  el.title = 'Abrir minha ficha';
  el.innerHTML = `${avatarHTML(myChar)}
    <span class="info"><b>${esc(myChar.name)}</b><small>${esc((myChar.cls || '').split(' — ')[0])} ${myChar.level || ''}</small></span>
    <span class="vitals">${ac != null ? `<span title="Classe de Armadura">${icon('shield')}${ac}</span>` : ''}${maxHp ? `<span title="Pontos de vida">${icon('heart')}${hp ?? '–'}/${maxHp}</span>` : ''}</span>
    ${maxHp ? `<span class="hpbar"><i style="width:${pct}%;background:${pct > 50 ? 'var(--green)' : pct > 25 ? 'var(--amber)' : 'var(--accent)'}"></i></span>` : ''}`;
  el.onclick = () => {
    go('sheet', true);
    openEditorById(myChar.id);
  };
}

function renderInit(c) {
  const el = $('#initStrip');
  const cur = c && c.active ? c.combatants[c.turn] : null;
  $('#turnBanner').hidden = !(cur && myChar && cur.characterId === myChar.id);
  if (!c || !c.active || !c.combatants.length) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML =
    `<span class="round">Rodada<b>${c.round}</b></span>` +
    c.combatants
      .map((x, i) => {
        const mine = myChar && x.characterId === myChar.id;
        const extra = x.isPlayer && x.maxHp ? `${x.hp}/${x.maxHp}` : x.status || '';
        return `<span class="chip ${i === c.turn ? 'current' : ''} ${mine ? 'me' : ''}"><span class="n">${x.init ?? '–'}</span>${esc(x.name)}${extra ? ` <small>${esc(extra)}</small>` : ''}${(x.conditions || []).map((k) => `<span class="cond">${esc(k)}</span>`).join('')}</span>`;
      })
      .join('');
}

window.addEventListener('beforeunload', (e) => {
  if (editor && editor.isDirty()) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// mixer de áudio deste aparelho (vozes, música, sons do mapa, dados)
$('#mixBtn').onclick = (e) => openMixer(e.currentTarget);

// altura real da barra de cima (ela quebra em mais linhas no celular/tablet ou com a iniciativa): a tela cheia começa logo abaixo
{
  const top = document.querySelector('.topbar');
  const app = document.querySelector('.player-app');
  if (top && app && window.ResizeObserver) new ResizeObserver(() => app.style.setProperty('--top-live', top.offsetHeight + 'px')).observe(top);
}
