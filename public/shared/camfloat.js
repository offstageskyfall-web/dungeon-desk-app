// Câmeras da voz em janelas flutuantes. Padrão: uma janela por câmera (cada uma se arrasta, aumenta, minimiza
// e fecha sozinha). Com "juntar", todas vão para uma janela só, em grade; "separar" volta. Posição, tamanho e
// o modo ficam guardados neste aparelho. Quem está falando ganha a borda verde.
// Enquanto houver alguma câmera ligada na voz, todos da voz aparecem: quem está sem vídeo (desligou a câmera,
// ainda conectando ou você não está recebendo vídeo) aparece com a imagem do personagem.
import { esc, icon } from './util.js';

const KEY = 'mdm.camFloat';
const load = () => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY)) || {};
    p.wins = p.wins || {};
    return p;
  } catch {
    return { wins: {} };
  }
};
const save = (p) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {}
};

export function createCamFloat({ voice, me, avatarOf = () => null }) {
  const pref = load();
  // tela pequena (celular) ou 3+ câmeras: começa com tudo numa janela só (até a pessoa escolher separar ou juntar)
  const small = () => Math.min(window.innerWidth, window.innerHeight) < 600;
  const autoGrouped = (n) => (pref.mode ? pref.mode === 'grade' : small() || n >= 3);
  let grouped = autoGrouped(0);
  let presence = [];
  let focus = null; // rosto ampliado na janela juntada
  const vids = new Map(); // id -> { v: <video>, track }
  const wins = new Map(); // chave -> janela (id da pessoa, 'grade' ou 'nota')
  let cascade = 0;

  const winPref = (k) => (pref.wins[k] = pref.wins[k] || {});
  const keep = () => save(pref);

  function place(w, x, y) {
    const el = w.el;
    const ww = el.offsetWidth || 240;
    const hh = el.offsetHeight || 60;
    x = Math.max(4, Math.min(window.innerWidth - ww - 4, x));
    y = Math.max(4, Math.min(window.innerHeight - hh - 4, y));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    return { x, y };
  }
  window.addEventListener('resize', () => {
    for (const w of wins.values()) place(w, parseFloat(w.el.style.left) || 0, parseFloat(w.el.style.top) || 0);
  });

  // Uma janela flutuante (cabeçalho arrastável + corpo)
  function makeWin(k, cls) {
    const el = document.createElement('div');
    el.className = 'cam-float ' + cls;
    el.dataset.k = k;
    el.innerHTML = `<div class="cf-head" title="Arraste para mover">${icon('grip-horizontal', 'sm')}<span class="cf-title"></span><span class="spacer"></span><span class="cf-btns"></span></div><div class="cf-body"></div>`;
    document.body.appendChild(el);
    const w = { k, el, head: el.querySelector('.cf-head'), title: el.querySelector('.cf-title'), btns: el.querySelector('.cf-btns'), body: el.querySelector('.cf-body') };
    w.head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = el.getBoundingClientRect();
      const ox = e.clientX - r.left;
      const oy = e.clientY - r.top;
      w.head.setPointerCapture(e.pointerId);
      // traz para a frente a janela que está sendo movida
      for (const o of wins.values()) o.el.style.zIndex = '';
      el.style.zIndex = 411;
      const move = (ev) => place(w, ev.clientX - ox, ev.clientY - oy);
      const up = (ev) => {
        w.head.removeEventListener('pointermove', move);
        w.head.removeEventListener('pointerup', up);
        Object.assign(winPref(k), place(w, ev.clientX - ox, ev.clientY - oy));
        keep();
      };
      w.head.addEventListener('pointermove', move);
      w.head.addEventListener('pointerup', up);
    });
    // posição guardada; sem ela, as janelas novas aparecem em cascata no canto direito
    const p = winPref(k);
    requestAnimationFrame(() => {
      if (p.x != null) place(w, p.x, p.y);
      else {
        // sobre o canto do mapa (e não sobre os painéis ao lado), uma embaixo da outra
        const fr = [...document.querySelectorAll('.table-frame, canvas.map-canvas')].map((x) => x.getBoundingClientRect()).find((r) => r.width > 300 && r.height > 200);
        const right = fr ? fr.right - 12 : window.innerWidth - 20;
        const top = fr ? Math.max(fr.top + 12, 60) : 80;
        const step = (el.offsetHeight || 190) + 8;
        place(w, right - el.offsetWidth - Math.floor(cascade / 3) * (el.offsetWidth + 8), top + (cascade % 3) * step);
        cascade++;
      }
    });
    wins.set(k, w);
    return w;
  }
  // ---------- minimizar: a janela desliza para dentro da barra de voz (central de áudio) ----------
  // Lá aparece o botão de câmeras com o número de janelas guardadas; ele as traz de volta deslizando.
  const voiceBox = () => [...document.querySelectorAll('.voice-bar, .voice-float')].find((x) => x.offsetParent && x.getBoundingClientRect().width);
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // deslocamento do centro da janela até o botão de câmeras (ou o centro da barra de voz)
  function toTray(el) {
    const box = voiceBox();
    const t = (box && box.querySelector('.cf-tray:not([hidden])')) || (box && box.querySelector('[data-v="cam"]:not([hidden])')) || box;
    const r = el.getBoundingClientRect();
    if (!t || !r.width) return null;
    const b = t.getBoundingClientRect();
    return { dx: b.left + b.width / 2 - (r.left + r.width / 2), dy: b.top + b.height / 2 - (r.top + r.height / 2) };
  }
  function slide(w, away) {
    const el = w.el;
    if (w.anim) w.anim.cancel();
    w.away = away;
    if (away) {
      const d = toTray(el);
      if (!d || reduce()) return (el.hidden = true);
      w.anim = el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${d.dx}px, ${d.dy}px) scale(.12)`, opacity: 0.2 }], { duration: 340, easing: 'cubic-bezier(.4, 0, .2, 1)' });
      w.anim.onfinish = () => {
        el.hidden = true;
        w.anim = null;
      };
    } else {
      el.hidden = false;
      const d = toTray(el);
      if (!d || reduce()) return;
      w.anim = el.animate([{ transform: `translate(${d.dx}px, ${d.dy}px) scale(.12)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.2, 0, .2, 1)' });
      w.anim.onfinish = () => (w.anim = null);
    }
  }
  // botão de câmeras dentro da barra de voz (aparece só com janelas minimizadas)
  function paintTray(n) {
    const box = voiceBox();
    for (const b of document.querySelectorAll('.cf-tray')) if (!box || !box.contains(b)) b.remove();
    if (!box) return;
    let b = box.querySelector('.cf-tray');
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn small icon cf-tray';
      const cam = box.querySelector('[data-v="cam"]');
      if (cam) cam.after(b);
      else box.appendChild(b);
      b.onclick = () => {
        for (const w of wins.values()) if (w.away) winPref(w.k).min = false;
        keep();
        update();
      };
    }
    b.hidden = !n;
    b.title = n === 1 ? 'Mostrar a janela da câmera' : `Mostrar as ${n} janelas de câmera`;
    b.innerHTML = `${icon('video', 'sm')}<b>${n}</b>`;
  }

  function dropWin(k) {
    const w = wins.get(k);
    if (!w) return;
    w.el.remove();
    wins.delete(k);
  }

  // Botões do cabeçalho. `extra`: botões próprios da janela (antes dos comuns)
  function setButtons(w, list) {
    const html = list.map(([k, ic, title, off]) => `<button data-c="${k}" title="${esc(title)}"${off ? ' class="off"' : ''}>${icon(ic, 'sm')}</button>`).join('');
    if (w.btnHtml !== html) {
      w.btns.innerHTML = html;
      w.btnHtml = html;
    }
    w.btns.onclick = (e) => {
      const b = e.target.closest('button');
      if (b) act(w, b.dataset.c);
    };
  }
  function act(w, c) {
    const p = winPref(w.k);
    if (c === 'min') p.min = true;
    else if (c === 'size') p.big = !p.big;
    else if (c === 'join' || c === 'split') {
      grouped = c === 'join';
      pref.mode = grouped ? 'grade' : 'solo';
    } else if (c === 'recv') return voice.setVideoReceive(!voice.recvVideo);
    else if (c === 'close') return closeTile({ id: w.k, self: w.k === me.id, track: w.k === me.id && voice.cam });
    keep();
    update();
    requestAnimationFrame(() => place(w, parseFloat(w.el.style.left) || 0, parseFloat(w.el.style.top) || 0));
  }

  // Fechar: a sua câmera ligada desliga (fica a imagem do personagem); fora isso, some a janela daquela pessoa
  function closeTile(t) {
    if (t.self && voice.cam) return voice.setCamera(false);
    voice.setVideoFrom(t.id, false);
  }
  const closeTitle = (t) => (t.self && voice.cam ? 'Desligar a sua câmera' : 'Fechar a janela de ' + nameOf(t));

  // <video> reaproveitado entre atualizações (trocar o elemento faz a imagem piscar)
  function videoFor(id, track, mirror) {
    let o = vids.get(id);
    if (!o) {
      const v = document.createElement('video');
      v.muted = true; // o som vem pela voz (com o áudio espacial), nunca pelo vídeo
      v.autoplay = true;
      v.playsInline = true;
      o = { v, track: null };
      vids.set(id, o);
    }
    if (o.track !== track) {
      o.track = track;
      o.v.srcObject = new MediaStream([track]);
      o.v.play().catch(() => {});
    }
    o.v.classList.toggle('mirror', !!mirror);
    return o.v;
  }

  const initialsOf = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const nameOf = (t) => (t.p && (t.p.characterName || t.p.name)) || '';
  const labelHtml = (t) => `${t.p && t.p.gm ? icon('crown', 'sm') : ''}<b>${esc(t.self ? nameOf(t) + ' (você)' : nameOf(t))}</b>${t.p && t.p.muted ? icon('mic-off', 'sm') : ''}`;
  const isSpeaking = (t) => voice.speaking.has(t.id) && !(t.self && voice.muted);

  // seletor de câmera (só aparece com mais de uma câmera no aparelho)
  let camList = [];
  let camFor = null;
  async function readCams() {
    const tr = voice.cam && voice.cam.getVideoTracks()[0];
    if (!tr || camFor === tr || !navigator.mediaDevices) return;
    camFor = tr;
    try {
      camList = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    } catch {
      camList = [];
    }
    update();
  }
  function devPicker() {
    if (!voice.cam || camList.length < 2) return null;
    const cur = (voice.cam.getVideoTracks()[0] || { getSettings: () => ({}) }).getSettings().deviceId;
    const lab = document.createElement('label');
    lab.className = 'cf-dev';
    lab.innerHTML = `${icon('video', 'sm')}<select>${camList.map((c, i) => `<option value="${esc(c.deviceId)}" ${c.deviceId === cur ? 'selected' : ''}>${esc(c.label || 'Câmera ' + (i + 1))}</option>`).join('')}</select>`;
    lab.querySelector('select').onchange = (e) => voice.setCamera(true, e.target.value).catch(() => {});
    return lab;
  }

  function tileEl(t, inGrid) {
    const tile = document.createElement('div');
    tile.className = `cf-tile${inGrid && isSpeaking(t) ? ' speaking' : ''}${inGrid && focus === t.id ? ' focus' : ''}`;
    if (t.track) tile.appendChild(videoFor(t.id, t.track, t.self));
    else {
      // sem vídeo: a imagem do personagem (token) ou as iniciais na cor da pessoa
      const ph = document.createElement('div');
      ph.className = 'cf-photo';
      const img = avatarOf(t.id);
      const color = (t.p && t.p.color) || '#555';
      ph.style.background = img ? `${color} url("${String(img).replace(/["\\]/g, '')}") center/cover no-repeat` : color;
      if (!img) ph.innerHTML = `<span>${esc(initialsOf(nameOf(t)))}</span>`;
      tile.appendChild(ph);
      tile.classList.add('nocam');
    }
    if (inGrid) {
      const lab = document.createElement('span');
      lab.className = 'cf-name';
      lab.innerHTML = labelHtml(t);
      tile.appendChild(lab);
      const x = document.createElement('button');
      x.className = 'cf-x';
      x.title = closeTitle(t);
      x.innerHTML = icon('x', 'sm');
      x.onclick = (e) => {
        e.stopPropagation();
        closeTile(t);
      };
      tile.appendChild(x);
      tile.title = focus === t.id ? 'Clique para voltar' : 'Clique para ampliar';
      tile.onclick = () => {
        focus = focus === t.id ? null : t.id;
        update();
      };
    }
    return tile;
  }

  function update() {
    const inVoice = new Map(presence.filter((p) => p.voice).map((p) => [p.id, p]));
    const tiles = [];
    let hidden = 0;
    // só com alguma câmera ligada na voz; aí aparecem todos da voz (com vídeo ou com a imagem do personagem)
    const anyCam = voice.active && (!!voice.cam || [...inVoice.values()].some((p) => p.cam && p.id !== me.id));
    if (anyCam) {
      if (!voice.hideFrom.has(me.id)) tiles.push({ id: me.id, p: inVoice.get(me.id) || me, track: voice.cam ? voice.cam.getVideoTracks()[0] : null, self: true });
      else hidden++;
      for (const [id, p] of inVoice) {
        if (id === me.id) continue;
        if (voice.hideFrom.has(id)) {
          hidden++;
          continue;
        }
        const peer = voice.peers.get(id);
        const vt = peer && peer.videoTrack;
        const track = p.cam && voice.recvVideo && vt && vt.readyState === 'live' ? vt : null;
        tiles.push({ id, p, track });
      }
    }
    // foto do personagem só acompanha vídeo: sem nenhum vídeo nesta tela (ex.: celular sem receber vídeo),
    // as janelas com foto não abrem e fica só o aviso de câmeras ligadas
    let offCams = 0;
    if (!tiles.some((t) => t.track)) {
      offCams = tiles.filter((t) => !t.self && t.p && t.p.cam).length;
      tiles.length = 0;
    }
    readCams();
    const live = new Set(tiles.map((t) => t.id));
    const withVideo = new Set(tiles.filter((t) => t.track).map((t) => t.id));
    for (const [id, o] of vids)
      if (!withVideo.has(id)) {
        o.v.srcObject = null;
        vids.delete(id);
      }
    if (!voice.active) focus = null;
    grouped = autoGrouped(tiles.length);
    const want = new Set();

    if (grouped && tiles.length) {
      // ---------- todas juntas ----------
      want.add('grade');
      const w = wins.get('grade') || makeWin('grade', 'cf-group');
      const p = winPref('grade');
      w.el.classList.toggle('big', !!p.big);
      w.title.innerHTML = `${icon('video', 'sm')} Câmeras`;
      setButtons(w, [
        ['recv', voice.recvVideo ? 'eye' : 'eye-off', voice.recvVideo ? 'Parar de receber o vídeo dos outros (internet fraca)' : 'Voltar a receber o vídeo dos outros', !voice.recvVideo],
        ['split', 'app-window', 'Separar: uma janela para cada câmera'],
        ['size', p.big ? 'minimize' : 'maximize-2', p.big ? 'Diminuir' : 'Aumentar'],
        ['min', 'minus', 'Minimizar para a barra de voz']
      ]);
      if (focus && !live.has(focus)) focus = null;
      const grid = document.createElement('div');
      grid.className = 'cf-grid' + (focus ? ' focused' : '');
      grid.dataset.n = String(tiles.length);
      grid.append(...tiles.map((t) => tileEl(t, true)));
      const dp = devPicker();
      w.body.replaceChildren(grid, ...(dp ? [dp] : []));
    } else if (!grouped) {
      // ---------- uma janela por câmera ----------
      for (const t of tiles) {
        want.add(t.id);
        const w = wins.get(t.id) || makeWin(t.id, 'cf-solo');
        const p = winPref(t.id);
        w.el.classList.toggle('big', !!p.big);
        w.el.classList.toggle('speaking', isSpeaking(t));
        w.title.innerHTML = labelHtml(t);
        setButtons(w, [
          ...(tiles.length > 1 ? [['join', 'group', 'Juntar todas as câmeras numa janela só']] : []),
          ['size', p.big ? 'minimize' : 'maximize-2', p.big ? 'Diminuir' : 'Aumentar'],
          ['min', 'minus', 'Minimizar para a barra de voz'],
          ...(t.self ? [] : [['recv', voice.recvVideo ? 'eye' : 'eye-off', voice.recvVideo ? 'Parar de receber o vídeo dos outros (internet fraca)' : 'Voltar a receber o vídeo dos outros', !voice.recvVideo]]),
          ['close', 'x', closeTitle(t)]
        ]);
        const cur = w.body.firstChild;
        const v = t.track ? vids.get(t.id) && vids.get(t.id).v : null;
        const img = t.track ? null : avatarOf(t.id) || '';
        if (!cur || (t.track ? cur.querySelector('video') !== v || !v : cur.dataset.ph !== img)) {
          const tile = tileEl(t, false);
          if (!t.track) tile.dataset.ph = img;
          w.body.replaceChildren(tile);
        }
        const dp = t.self ? devPicker() : null;
        const old = w.body.querySelector('.cf-dev');
        if (old) old.remove();
        if (dp) w.body.appendChild(dp);
      }
    }

    // ---------- câmeras escondidas (fechadas por você ou com o vídeo dos outros desligado) ----------
    if (voice.active && (hidden || offCams)) {
      want.add('nota');
      const w = wins.get('nota') || makeWin('nota', 'cf-notewin');
      w.title.innerHTML = offCams
        ? `${icon('eye-off', 'sm')} ${offCams === 1 ? '1 câmera ligada' : offCams + ' câmeras ligadas'}`
        : `${icon('eye-off', 'sm')} ${hidden === 1 ? '1 janela fechada' : hidden + ' janelas fechadas'}`;
      setButtons(w, [['show', 'eye', offCams && !voice.recvVideo ? 'Receber o vídeo das câmeras (usa mais internet)' : 'Mostrar de novo']]);
      w.btns.onclick = () => {
        if (offCams && !voice.recvVideo) voice.setVideoReceive(true);
        for (const id of [...voice.hideFrom]) voice.setVideoFrom(id, true);
      };
      w.body.replaceChildren();
    }

    for (const k of [...wins.keys()]) if (!want.has(k)) dropWin(k);
    // minimizadas: deslizam para a barra de voz (uma janela que já nasce minimizada só fica escondida)
    let away = 0;
    for (const w of wins.values()) {
      const m = w.k !== 'nota' && !!winPref(w.k).min;
      if (m) away++;
      if (w.away === undefined) {
        w.away = m;
        w.el.hidden = m;
      } else if (w.away !== m) slide(w, m);
    }
    paintTray(away);
    if (!tiles.length) cascade = 0;
  }

  return {
    setPresence(list) {
      presence = list || [];
      update();
    },
    update
  };
}
