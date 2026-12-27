// Menu "Sons": organiza os botões de som (músicas e sons de fundo, cores, atalhos) e as músicas de cada botão
// (playlist criada no app: vídeos e playlists do YouTube que tocam em sequência).
import { $, $$, esc, toast, icon, confirmDialog } from '/shared/util.js';
import { parseYouTube } from '/shared/music.js';
import { ctx } from './gm.js';
import { COLORS, getPads, savePads, playPad, newPadId, onPadsChanged, onMusicStatus, musicState } from './gm-music.js';
import { captureKey, whoUses } from './gm-hotkeys.js';

let filter = '';
let query = '';

export async function soundsView(el) {
  let sel = ctx.soundsSelect || (getPads()[0] && getPads()[0].id) || null;
  ctx.soundsSelect = null;
  el.innerHTML = `<div class="view-head"><h2>${icon('music')} Sons</h2><input type="search" id="sq" placeholder="Buscar botão ou música..." value="${esc(query)}">
      <span class="spacer"></span><button class="btn primary" id="newPad">${icon('plus', 'sm')} Novo botão</button></div>
    <div class="snd-tabs" id="sndTabs"></div>
    <div class="split snd-split"><div class="list" id="sndList"></div><div id="sndEdit"></div></div>`;

  // abas: todos / músicas (player principal) / sons de fundo (tocam junto)
  const matches = (p) =>
    (!filter || (filter === 'bg' ? p.layer : !p.layer)) &&
    (!query || (p.name + ' ' + p.tracks.map((t) => t.title + ' ' + t.url).join(' ')).toLowerCase().includes(query.toLowerCase()));

  function drawTabs() {
    if (!['', 'music', 'bg'].includes(filter)) filter = '';
    const n = (f) => getPads().filter((p) => (f === 'bg' ? p.layer : f === 'music' ? !p.layer : true)).length;
    $('#sndTabs').innerHTML = [['', 'Todos', 'list'], ['music', 'Músicas', 'music'], ['bg', 'Sons de fundo', 'layers']]
      .map(([v, l, ic]) => `<button class="snd-tab ${filter === v ? 'on' : ''}" data-f="${esc(v)}">${icon(ic, 'sm')} ${esc(l)} <small>${n(v)}</small></button>`)
      .join('');
    $$('#sndTabs [data-f]').forEach((b) => (b.onclick = () => {
      filter = b.dataset.f;
      draw();
    }));
  }

  function drawList() {
    const m = musicState();
    const list = getPads().filter(matches);
    $('#sndList').innerHTML =
      list
        .map((p) => `<div class="li snd-li ${sel === p.id ? 'sel' : ''}" data-id="${esc(p.id)}"><span class="snd-dot" style="background:${esc(p.color)}"></span><span class="snd-name">${esc(p.name)}</span>
          ${p.layer ? `<small title="Toca junto (camada)">${icon('layers', 'sm')}</small>` : ''}${m.kind && m.padId === p.id ? `<small class="snd-playing">${icon('volume-2', 'sm')}</small>` : ''}<small>${p.tracks.length}</small>${p.key ? `<kbd>${esc(p.key)}</kbd>` : ''}</div>`)
        .join('') || `<div class="empty">${getPads().length ? 'Nenhum botão com esse filtro.' : 'Nenhum botão ainda. Clique em "Novo botão".'}</div>`;
    $$('#sndList .li').forEach((li) => (li.onclick = () => {
      sel = li.dataset.id;
      draw();
    }));
  }

  let saveTimer = null;
  const commit = (p, now) => {
    clearTimeout(saveTimer);
    const run = () => savePads(getPads().map((x) => (x.id === p.id ? p : x)));
    if (now) return run();
    saveTimer = setTimeout(run, 400);
  };

  function drawEditor() {
    const p = getPads().find((x) => x.id === sel);
    const host = $('#sndEdit');
    if (!p) {
      host.innerHTML = '<div class="empty">Selecione um botão ou crie um novo.</div>';
      return;
    }
    const m = musicState();
    const playingHere = m.kind && m.padId === p.id;
    host.innerHTML = `<div class="card snd-card" style="--pc:${esc(p.color)}">
      <div class="snd-head"><input class="snd-title" data-k="name" value="${esc(p.name)}" placeholder="Nome do botão">
        <button class="btn primary" data-a="play">${icon('play', 'sm')} Tocar</button><button class="btn small danger" data-a="del" title="Excluir botão">${icon('trash-2', 'sm')}</button></div>
      <div class="snd-props">
        <label>Cor <span class="snd-colors">${COLORS.map(([c, n]) => `<button class="snd-color ${p.color === c ? 'on' : ''}" data-color="${c}" title="${n}" style="background:${c}"></button>`).join('')}</span></label>
        <label class="chk"><input type="checkbox" data-k="loop" ${p.loop ? 'checked' : ''}> Repetir a lista ao terminar</label>
        <label class="chk" title="Toca junto com a música principal, sem interrompê-la (ex.: chuva, taverna, fogueira). Clicar de novo no botão para a camada."><input type="checkbox" data-k="layer" ${p.layer ? 'checked' : ''}> Som de fundo (toca junto com a música)</label>
        <label>Atalho <button class="btn small" data-a="key">${p.key ? `<kbd>${esc(p.key)}</kbd> Trocar` : `${icon('keyboard', 'sm')} Definir`}</button></label>
      </div>
      <h4 class="sec">Músicas deste botão <small class="muted">${p.tracks.length} · tocam em sequência</small></h4>
      <div class="snd-tracks">${p.tracks.length ? p.tracks.map((t, i) => {
        const src = parseYouTube(t.url);
        const on = playingHere && (m.qi || 0) === i;
        return `<div class="snd-track ${on ? 'on' : ''}" data-i="${i}"><span class="snd-n">${on ? icon('volume-2', 'sm') : i + 1}</span>
          <span class="snd-tinfo"><input data-t="nick" class="snd-nick" value="${esc(t.nick || '')}" maxlength="40" placeholder="Apelido" title="Apelido curto da faixa: aparece na lista do botão direito na barra de músicas"><input data-t="title" value="${esc(t.title)}" placeholder="${src && src.kind === 'playlist' ? 'Playlist do YouTube' : 'Música'} (sem nome)"><small title="${esc(t.url)}">${src ? (src.kind === 'playlist' ? 'Playlist · ' : 'Vídeo · ') : 'Link inválido · '}${esc(t.url)}</small></span>
          <button data-ta="play" title="Tocar a partir desta">${icon('play', 'sm')}</button><button data-ta="up" title="Subir" ${i === 0 ? 'disabled' : ''}>${icon('chevron-up', 'sm')}</button><button data-ta="down" title="Descer" ${i === p.tracks.length - 1 ? 'disabled' : ''}>${icon('chevron-down', 'sm')}</button><button data-ta="del" title="Remover">${icon('x', 'sm')}</button></div>`;
      }).join('') : '<p class="muted">Nenhuma música ainda. Cole um link do YouTube abaixo.</p>'}</div>
      <form class="snd-add"><input name="url" placeholder="Link do YouTube (vídeo ou playlist)"><input name="title" placeholder="Nome (opcional)"><button class="btn">${icon('plus', 'sm')} Adicionar música</button></form>
      <p class="src-line">Cada música pode ser um vídeo ou uma playlist do YouTube. Ao terminar uma, começa a próxima; "Repetir" volta para a primeira. Os botões ficam salvos na campanha.</p></div>`;

    $$('[data-k]', host).forEach((inp) => {
      const k = inp.dataset.k;
      inp.oninput = inp.onchange = () => {
        p[k] = inp.type === 'checkbox' ? inp.checked : inp.value;
        commit(p, inp.type === 'checkbox');
        if (k === 'name') drawList();
      };
    });
    $$('[data-color]', host).forEach((b) => (b.onclick = async () => {
      p.color = b.dataset.color;
      await commit(p, true);
    }));
    $('[data-a=play]', host).onclick = () => playPad(p);
    $('[data-a=del]', host).onclick = async () => {
      if (!(await confirmDialog(`Excluir o botão "${p.name}" e suas ${p.tracks.length} música(s)?`))) return;
      sel = null;
      await savePads(getPads().filter((x) => x.id !== p.id));
    };
    $('[data-a=key]', host).onclick = async () => {
      const c = await captureKey(`Atalho para "${p.name}"`);
      if (c === null) return;
      const other = whoUses(c, p.id);
      if (other) return toast(`"${c}" já é o atalho de ${other}`, 'error');
      p.key = c;
      await commit(p, true);
    };
    $$('.snd-track', host).forEach((row) => {
      const i = Number(row.dataset.i);
      row.querySelector('[data-t=nick]').oninput = (e) => {
        p.tracks[i].nick = e.target.value.slice(0, 40);
        commit(p);
      };
      row.querySelector('[data-t=title]').oninput = (e) => {
        p.tracks[i].title = e.target.value;
        commit(p);
      };
      row.querySelectorAll('[data-ta]').forEach((b) => (b.onclick = async () => {
        const a = b.dataset.ta;
        if (a === 'play') return playPad(p, i, true);
        if (a === 'del') p.tracks.splice(i, 1);
        if (a === 'up' && i > 0) [p.tracks[i - 1], p.tracks[i]] = [p.tracks[i], p.tracks[i - 1]];
        if (a === 'down' && i < p.tracks.length - 1) [p.tracks[i + 1], p.tracks[i]] = [p.tracks[i], p.tracks[i + 1]];
        await commit(p, true);
      }));
    });
    $('.snd-add', host).onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const urls = f.url.value.split(/\s+/).map((u) => u.trim()).filter(Boolean);
      if (!urls.length) return;
      const bad = urls.filter((u) => !parseYouTube(u));
      if (bad.length) return toast('Não reconheci este link do YouTube: ' + bad[0], 'error');
      urls.forEach((u, k) => p.tracks.push({ url: u, title: urls.length === 1 ? f.title.value.trim() : '' }));
      document.activeElement && document.activeElement.blur(); // deixa o editor redesenhar com a música nova
      await commit(p, true);
      toast(urls.length > 1 ? `${urls.length} músicas adicionadas` : 'Música adicionada');
      $('.snd-add input[name=url]', host)?.focus();
    };
  }

  function draw() {
    drawTabs();
    drawList();
    drawEditor();
  }

  $('#sq').oninput = (e) => {
    query = e.target.value;
    drawList();
  };
  $('#newPad').onclick = async () => {
    const p = { id: newPadId(), name: 'Novo botão', color: COLORS[(getPads().length) % COLORS.length][0], loop: true, layer: filter === 'bg', tracks: [] };
    sel = p.id;
    await savePads([...getPads(), p]);
    $('.snd-title')?.select();
  };

  // redesenha quando os botões mudam (inclusive pela barra) e marca a música que está tocando
  const typing = () => {
    const a = document.activeElement;
    return a && $('#sndEdit') && $('#sndEdit').contains(a) && /INPUT|TEXTAREA/.test(a.tagName) && a.type !== 'checkbox';
  };
  const offPads = onPadsChanged(() => {
    if (!el.isConnected) return;
    drawTabs();
    drawList();
    if (!typing()) drawEditor();
  });
  let lastKey = '';
  const offStatus = onMusicStatus((st) => {
    if (!el.isConnected) {
      offPads();
      offStatus();
      return;
    }
    const m = st.music || {};
    const key = `${m.kind}|${m.padId}|${m.qi}`;
    if (key === lastKey) return;
    lastKey = key;
    drawList();
    // destaca a música tocando sem redesenhar o editor (não atrapalha quem está digitando)
    $$('#sndEdit .snd-track').forEach((row) => {
      const on = !!m.kind && m.padId === sel && (m.qi || 0) === Number(row.dataset.i);
      row.classList.toggle('on', on);
      row.querySelector('.snd-n').innerHTML = on ? icon('volume-2', 'sm') : Number(row.dataset.i) + 1;
    });
  });
  draw();
}
