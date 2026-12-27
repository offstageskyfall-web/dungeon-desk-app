// Pinos do Mestre no mapa: marcadores do Caderno (abrem o bloco; podem ser revelados aos jogadores só com o nome)
// e sons posicionais (áudio enviado, em loop ou uma vez, com alcance e volume). Ficam em table.pins no servidor.
import { esc, toast, icon, md } from '/shared/util.js';
import { ctx } from './gm.js';

const emit = (ev, d) => ctx.session && ctx.session.socket.emit(ev, d);
const pid = () => 'pn' + Math.random().toString(36).slice(2, 10);
const SND_ICON = (p) => (p.sound && p.sound.loop === false ? 'play' : 'repeat');

// janelinha flutuante no ponto do clique
// arrasta uma janelinha fixa pela barra do título (mouse, caneta ou dedo), sem deixar sair da tela
export function dragBy(box, handle, onDrop) {
  handle.classList.add('drag-head');
  if (!handle.title) handle.title = 'Arraste para mover';
  handle.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('button, input, select, textarea, label, a')) return;
    e.preventDefault();
    const r = box.getBoundingClientRect();
    const [dx, dy] = [e.clientX - r.left, e.clientY - r.top];
    // a captura só serve para seguir o mouse fora da janela; o movimento é ouvido na janela inteira
    try { handle.setPointerCapture(e.pointerId); } catch {}
    const move = (q) => {
      if (q.pointerId !== e.pointerId) return;
      box.style.left = Math.max(6, Math.min(q.clientX - dx, window.innerWidth - r.width - 6)) + 'px';
      box.style.top = Math.max(6, Math.min(q.clientY - dy, window.innerHeight - Math.min(r.height, 120))) + 'px';
    };
    const end = (q) => {
      if (q.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (onDrop) onDrop(box.offsetLeft, box.offsetTop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}
export function floatBox(x, y, html, cls = '') {
  document.querySelectorAll('.pin-pop').forEach((m) => m.close && m.close());
  const box = document.createElement('div');
  box.className = 'pin-pop ' + cls;
  box.innerHTML = html;
  // dentro de uma janela aberta (modal), a janelinha precisa ficar nela para aparecer por cima
  (document.querySelector('dialog[open]') || document.body).appendChild(box);
  box.style.left = Math.max(6, Math.min(x + 12, window.innerWidth - box.offsetWidth - 6)) + 'px';
  box.style.top = Math.max(6, Math.min(y - 20, window.innerHeight - box.offsetHeight - 6)) + 'px';
  const off = (e) => {
    if (!box.contains(e.target)) close();
  };
  const esc_ = (e) => e.key === 'Escape' && close();
  const close = () => {
    box.remove();
    document.removeEventListener('pointerdown', off, true);
    document.removeEventListener('keydown', esc_);
  };
  setTimeout(() => {
    document.addEventListener('pointerdown', off, true);
    document.addEventListener('keydown', esc_);
  }, 0);
  box.close = close;
  return box;
}

// lê um arquivo como data URL
const readFile = (f) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(f);
  });
const pickFile = (accept) =>
  new Promise((res) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.onchange = () => res(inp.files[0] || null);
    inp.click();
  });
async function uploadAudio(file) {
  if (file.size > 30 * 1024 * 1024) throw new Error('Áudio muito grande (máximo 30 MB)');
  return (await ctx.api.uploadAudio(await readFile(file))).url;
}

// ---------- marcadores do Caderno (usados nos mapas dos Locais) ----------
// escolhe um bloco do Caderno numa lista com busca; devolve o bloco ou null
export async function pickNote(e) {
  const notes = ctx.campaign ? await ctx.api.list('notes', ctx.campaign.id) : [];
  const list = notes.filter((n) => !n.root).sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  if (!list.length) {
    toast('O Caderno ainda não tem blocos', 'error');
    return null;
  }
  return new Promise((resolve) => {
    const box = floatBox(e.clientX, e.clientY, `<div class="pin-head"><b>${icon('notebook-pen', 'sm')} Qual bloco do Caderno?</b></div>
      <input type="search" placeholder="Buscar bloco...">
      <div class="pin-list">${list.map((n) => `<button type="button" data-id="${esc(n.id)}"><i style="background:${esc(n.color || '#888')}"></i>${esc(n.title || 'Sem título')}</button>`).join('')}</div>`, 'pin-pick');
    let done = false;
    const finish = (n) => {
      if (done) return;
      done = true;
      box.close();
      resolve(n);
    };
    const close0 = box.close;
    box.close = () => {
      close0();
      if (!done) {
        done = true;
        resolve(null);
      }
    };
    const q = box.querySelector('input');
    q.focus();
    q.oninput = () => box.querySelectorAll('[data-id]').forEach((b) => (b.hidden = !b.textContent.toLowerCase().includes(q.value.toLowerCase())));
    box.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => finish(list.find((x) => x.id === b.dataset.id))));
  });
}

// mostra o texto do bloco do marcador, com "Abrir no Caderno" e "Remover"
export async function notePreview(pin, e, { onDelete, beforeOpen } = {}) {
  const notes = ctx.campaign ? await ctx.api.list('notes', ctx.campaign.id) : [];
  const n = notes.find((x) => x.id === pin.noteId);
  const text = n ? String(n.text || '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1') : '';
  const box = floatBox(e.clientX, e.clientY, `<div class="pin-head"><b>${icon('notebook-pen', 'sm')} ${esc(n ? n.title : pin.title || 'Marcador')}</b></div>
    ${n ? `<div class="pin-note notes">${text.trim() ? md(text.slice(0, 1200)) + (text.length > 1200 ? '<p class="muted">…</p>' : '') : '<p class="muted">Bloco vazio.</p>'}</div>` : '<p class="warn-note">O bloco deste marcador foi apagado.</p>'}
    <div class="pin-actions">
      ${n ? `<button type="button" class="btn small primary" data-a="open">${icon('book-open', 'sm')} Abrir no Caderno</button>` : ''}
      ${onDelete ? `<button type="button" class="btn small danger" data-a="del" title="Remover marcador">${icon('trash-2', 'sm')} Remover</button>` : ''}</div>`, 'pin-note-pop');
  const del = box.querySelector('[data-a=del]');
  if (del) del.onclick = () => {
    box.close();
    onDelete();
  };
  const op = box.querySelector('[data-a=open]');
  if (op) op.onclick = () => {
    box.close();
    if (beforeOpen) beforeOpen();
    ctx.notebookTarget = { noteId: n.id };
    ctx.go('notebook');
  };
}

export async function addSoundPin(cx, cy) {
  const f = await pickFile('audio/mpeg,audio/ogg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/webm,.mp3,.ogg,.wav,.m4a');
  if (!f) return;
  try {
    toast('Enviando áudio…');
    const url = await uploadAudio(f);
    const name = f.name.replace(/\.[^.]+$/, '').slice(0, 60);
    emit('pin:upsert', { id: pid(), kind: 'sound', x: cx + 0.5, y: cy + 0.5, title: name, sound: { url, name, radius: 8, volume: 0.5, loop: true, on: true } });
    toast('Som colocado: passe o mouse no pino para tocar/pausar; clique para ajustar');
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ---------- notas no mapa (post-it): texto do Mestre, revelado aos jogadores quando ele quiser ----------
const MEMO_COLORS = ['#c9a227', '#e06c75', '#61afef', '#98c379', '#c678dd', '#ff9f68'];
export function addMemoPin(cx, cy, e) {
  const id = pid();
  memoEditor({ id, kind: 'memo', x: cx + 0.5, y: cy + 0.5, title: '', text: '', color: MEMO_COLORS[0], visible: false }, e, true);
}
export function memoEditor(p, e, isNew = false) {
  let color = p.color || MEMO_COLORS[0];
  const box = floatBox(e.clientX, e.clientY, `<div class="pin-head"><b>${icon('sticky-note', 'sm')} ${isNew ? 'Nova nota no mapa' : 'Nota no mapa'}</b></div>
    <label class="pin-f">Título<input data-k="title" value="${esc(p.title || '')}" maxlength="80" placeholder="Ex.: Inscrição na parede"></label>
    <label class="pin-f">Texto<textarea data-k="text" rows="5" maxlength="2000" placeholder="O que os jogadores leem quando você revelar">${esc(p.text || '')}</textarea></label>
    <div class="pin-sw">${MEMO_COLORS.map((c) => `<button type="button" data-c="${c}" class="${c === color ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>
    <label class="pin-chk"><input type="checkbox" data-k="visible" ${p.visible ? 'checked' : ''}> Os jogadores veem esta nota</label>
    <div class="pin-actions"><button class="btn small primary" data-a="ok">${icon('check', 'sm')} ${isNew ? 'Pôr no mapa' : 'Salvar'}</button>${isNew ? '' : `<button class="btn small danger" data-a="del" title="Remover nota">${icon('trash-2', 'sm')}</button>`}</div>`, 'pin-memo-pop');
  const q = (k) => box.querySelector(`[data-k=${k}]`);
  setTimeout(() => q(isNew ? 'title' : 'text').focus(), 0);
  box.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => {
    color = b.dataset.c;
    box.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  box.querySelector('[data-a=ok]').onclick = () => {
    const title = q('title').value.trim();
    const text = q('text').value.trim();
    if (!title && !text) return toast('Escreva um título ou um texto', 'error');
    emit('pin:upsert', { id: p.id, kind: 'memo', x: p.x, y: p.y, title, text, color, visible: q('visible').checked });
    box.close();
    if (isNew) toast(q('visible').checked ? 'Nota no mapa (os jogadores veem)' : 'Nota no mapa (só você vê; botão direito › Revelar)');
  };
  const del = box.querySelector('[data-a=del]');
  if (del) del.onclick = () => {
    emit('pin:delete', p.id);
    box.close();
  };
}

// ---------- tocar / pausar (botão do pino) ----------
export function togglePin(p) {
  const s = p.sound || {};
  const playing = ctx.session.map && ctx.session.map.opts.pinPlaying ? ctx.session.map.opts.pinPlaying(p) : s.on !== false;
  if (s.loop === false) emit('pin:upsert', { id: p.id, sound: playing ? { stop: true } : { play: true } });
  else emit('pin:upsert', { id: p.id, sound: { on: !playing } });
}

// ---------- abrir (clique no pino) ----------
export async function openPin(p, e) {
  if (p.kind === 'sound') return soundPanel(p, e);
  if (p.kind === 'memo') return memoEditor(p, e);
  return notePreview(p, e, { onDelete: () => emit('pin:delete', p.id) });
}

function soundPanel(p, e) {
  const s = Object.assign({ radius: 8, volume: 0.5, loop: true, on: true }, p.sound || {});
  const m = (v) => String(Math.round(v * 1.5 * 10) / 10).replace('.', ',');
  const box = floatBox(e.clientX, e.clientY, `<div class="pin-head"><b>${icon('volume-2', 'sm')} Som no mapa</b></div>
    <label class="pin-f">Nome<input data-k="title" value="${esc(p.title || '')}" maxlength="80"></label>
    <div class="pin-seg"><button type="button" data-loop="1" class="${s.loop !== false ? 'on' : ''}">${icon('repeat', 'sm')} Em loop</button><button type="button" data-loop="0" class="${s.loop === false ? 'on' : ''}">${icon('play', 'sm')} Uma vez</button></div>
    <label class="pin-f">Alcance <b data-o="radius">${m(s.radius)} m</b><input type="range" min="1" max="40" step="0.5" data-k="radius" value="${s.radius}"></label>
    <label class="pin-f">Volume <b data-o="volume">${Math.round(s.volume * 100)}%</b><input type="range" min="0" max="1" step="0.05" data-k="volume" value="${s.volume}"></label>
    <p class="muted small">Quanto mais perto do pino o token estiver, mais alto se ouve. Você (Mestre) ouve pelo token selecionado ou pelo centro da tela.</p>
    <div class="pin-actions"><button class="btn small primary" data-a="play">${icon('play', 'sm')} Tocar / pausar</button><button class="btn small" data-a="file">${icon('music', 'sm')} Trocar áudio</button><button class="btn small danger" data-a="del" title="Remover som">${icon('trash-2', 'sm')}</button></div>`, 'pin-snd-pop');
  let tm = null;
  const send = (patch) => {
    clearTimeout(tm);
    tm = setTimeout(() => emit('pin:upsert', Object.assign({ id: p.id }, patch)), 150);
  };
  box.querySelector('[data-k=title]').oninput = (ev) => send({ title: ev.target.value });
  box.querySelectorAll('input[type=range]').forEach((r) => (r.oninput = () => {
    const k = r.dataset.k;
    const v = Number(r.value);
    box.querySelector(`[data-o=${k}]`).textContent = k === 'radius' ? `${m(v)} m` : `${Math.round(v * 100)}%`;
    send({ sound: { [k]: v } });
  }));
  box.querySelectorAll('[data-loop]').forEach((b) => (b.onclick = () => {
    box.querySelectorAll('[data-loop]').forEach((x) => x.classList.toggle('on', x === b));
    emit('pin:upsert', { id: p.id, sound: { loop: b.dataset.loop === '1', stop: true, on: false } });
  }));
  box.querySelector('[data-a=play]').onclick = () => {
    const cur = (ctx.session.state.table.pins || []).find((x) => x.id === p.id) || p;
    togglePin(cur);
  };
  box.querySelector('[data-a=del]').onclick = () => {
    emit('pin:delete', p.id);
    box.close();
  };
  box.querySelector('[data-a=file]').onclick = async () => {
    const f = await pickFile('audio/*,.mp3,.ogg,.wav,.m4a');
    if (!f) return;
    try {
      toast('Enviando áudio…');
      const url = await uploadAudio(f);
      emit('pin:upsert', { id: p.id, sound: { url, name: f.name.replace(/\.[^.]+$/, '').slice(0, 60) } });
      toast('Áudio trocado');
    } catch (err) {
      toast(err.message, 'error');
    }
  };
}

// botão direito no pino
export function pinMenu(p, e, contextMenu) {
  if (p.kind === 'sound') {
    const playing = ctx.session.map && ctx.session.map.opts.pinPlaying ? ctx.session.map.opts.pinPlaying(p) : false;
    return contextMenu(e.clientX, e.clientY, [
      [playing ? 'pause' : 'play', playing ? 'Pausar' : 'Tocar', () => togglePin(p)],
      [SND_ICON(p), p.sound && p.sound.loop === false ? 'Mudar para: em loop' : 'Mudar para: uma vez', () => emit('pin:upsert', { id: p.id, sound: { loop: !(p.sound && p.sound.loop !== false), stop: true, on: false } })],
      ['settings', 'Ajustar alcance e volume', () => soundPanel(p, e)],
      ...((ctx.session.state.table.maps || []).length > 1
        ? [['layers', 'Mover para a camada', ctx.session.state.table.maps.map((m) => ['layers', `${p.layer === m.id ? '✓ ' : ''}${m.name || 'Mapa'}`, () => emit('layer:move', { pins: [p.id], to: m.id })])]]
        : []),
      '-',
      ['trash-2', 'Remover som', () => emit('pin:delete', p.id)]
    ]);
  }
  if (p.kind === 'memo') {
    return contextMenu(e.clientX, e.clientY, [
      ['pencil', 'Editar a nota', () => memoEditor(p, e)],
      [p.visible ? 'eye-off' : 'eye', p.visible ? 'Ocultar dos jogadores' : 'Revelar aos jogadores', () => emit('pin:upsert', { id: p.id, visible: !p.visible })],
      '-',
      ['trash-2', 'Remover nota', () => emit('pin:delete', p.id)]
    ]);
  }
  contextMenu(e.clientX, e.clientY, [
    ['book-open', 'Abrir no Caderno', () => {
      ctx.notebookTarget = { noteId: p.noteId };
      ctx.go('notebook');
    }],
    [p.visible ? 'eye-off' : 'eye', p.visible ? 'Ocultar dos jogadores' : 'Revelar o nome aos jogadores', () => emit('pin:upsert', { id: p.id, visible: !p.visible })],
    ['trash-2', 'Remover marcador', () => emit('pin:delete', p.id)]
  ]);
}

// ---------- áudio anexado ao token (jogador, NPC ou monstro) ----------
// Mesmo som posicional dos pinos, mas preso ao token: anda com ele. Aparece um botãozinho de play embaixo do token
// para o Mestre e para o jogador dono do token. Padrão: "uma vez" (fala, grito, rugido), alcance 9 m.
export async function attachTokenSound(tok, e) {
  const f = await pickFile('audio/mpeg,audio/ogg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/webm,.mp3,.ogg,.wav,.m4a');
  if (!f) return;
  try {
    toast('Enviando áudio…');
    const url = await uploadAudio(f);
    const name = f.name.replace(/\.[^.]+$/, '').slice(0, 60);
    emit('token:sound', { id: tok.id, set: { url, name, radius: 6, volume: 0.6, loop: false, on: false, playAt: 0 } });
    toast(`Áudio anexado a "${tok.name || 'token'}": use o play embaixo do token`);
    if (e) setTimeout(() => tokenSoundPanel(tok, e), 250);
  } catch (err) {
    toast(err.message, 'error');
  }
}
export function tokenSoundPanel(tok0, e) {
  const cur = () => (ctx.session.state.table.tokens || []).find((x) => x.id === tok0.id) || tok0;
  const s = Object.assign({ radius: 6, volume: 0.6, loop: false }, cur().sound || {});
  const m = (v) => String(Math.round(v * 1.5 * 10) / 10).replace('.', ',');
  const box = floatBox(e.clientX, e.clientY, `<div class="pin-head"><b>${icon('volume-2', 'sm')} Áudio de ${esc(cur().name || 'token')}</b></div>
    <p class="muted small" style="margin:0 0 6px">${esc(s.name || 'Áudio')}</p>
    <div class="pin-seg"><button type="button" data-loop="0" class="${!s.loop ? 'on' : ''}">${icon('play', 'sm')} Uma vez</button><button type="button" data-loop="1" class="${s.loop ? 'on' : ''}">${icon('repeat', 'sm')} Em loop</button></div>
    <label class="pin-f">Alcance <b data-o="radius">${m(s.radius)} m</b><input type="range" min="1" max="40" step="0.5" data-k="radius" value="${s.radius}"></label>
    <label class="pin-f">Volume <b data-o="volume">${Math.round(s.volume * 100)}%</b><input type="range" min="0" max="1" step="0.05" data-k="volume" value="${s.volume}"></label>
    <p class="muted small">O som anda junto com o token. O play fica embaixo do token: você e o jogador dono do token podem tocar.</p>
    <div class="pin-actions"><button class="btn small primary" data-a="play">${icon('play', 'sm')} Tocar / parar</button><button class="btn small" data-a="file">${icon('music', 'sm')} Trocar áudio</button><button class="btn small danger" data-a="del" title="Remover o áudio do token">${icon('trash-2', 'sm')}</button></div>`, 'pin-snd-pop');
  let tm = null;
  const send = (patch) => {
    clearTimeout(tm);
    tm = setTimeout(() => emit('token:sound', { id: tok0.id, set: patch }), 150);
  };
  box.querySelectorAll('input[type=range]').forEach((r) => (r.oninput = () => {
    const k = r.dataset.k;
    const v = Number(r.value);
    box.querySelector(`[data-o=${k}]`).textContent = k === 'radius' ? `${m(v)} m` : `${Math.round(v * 100)}%`;
    send({ [k]: v });
  }));
  box.querySelectorAll('[data-loop]').forEach((b) => (b.onclick = () => {
    box.querySelectorAll('[data-loop]').forEach((x) => x.classList.toggle('on', x === b));
    emit('token:sound', { id: tok0.id, set: { loop: b.dataset.loop === '1', on: false, playAt: 0 } });
  }));
  box.querySelector('[data-a=play]').onclick = () => ctx.session.map && ctx.session.map.opts.onTokenSound && ctx.session.map.opts.onTokenSound(cur());
  box.querySelector('[data-a=del]').onclick = () => {
    emit('token:sound', { id: tok0.id, set: null });
    box.close();
  };
  box.querySelector('[data-a=file]').onclick = async () => {
    const f = await pickFile('audio/*,.mp3,.ogg,.wav,.m4a');
    if (!f) return;
    try {
      toast('Enviando áudio…');
      const url = await uploadAudio(f);
      emit('token:sound', { id: tok0.id, set: { url, name: f.name.replace(/\.[^.]+$/, '').slice(0, 60), on: false, playAt: 0 } });
      toast('Áudio trocado');
    } catch (err) {
      toast(err.message, 'error');
    }
  };
}
