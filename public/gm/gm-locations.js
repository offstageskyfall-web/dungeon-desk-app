// Locais em duas categorias:
//  • Locais da campanha: lugares importantes, sempre visíveis aos jogadores na página principal (imagens + descrição).
//  • Mapas de combate: só do Mestre; são os mapas usados nos encontros (cenário e posições).
import { $, $$, esc, md, toast, confirmDialog, icon, formDialog } from '/shared/util.js';
import { ctx } from './gm.js';
import { openWallEditor } from './wall-editor.js';
import { readUVTTFile, UVTT_ACCEPT } from './vision-panel.js';
import { simplifyWalls, closeGaps } from '/shared/vision.js';
import { pickNote, notePreview } from './map-pins.js';
import { startTour, LOCATIONS_TOUR, LOCATION_PAGE_TOUR } from '/shared/tour.js';

// Manda um mapa de combate para a mesa virtual: imagem, escala da grade, paredes, luzes e escuro
export function sendMapToTable(im, locId = null) {
  const s = ctx.session;
  if (!s) return;
  const t = s.state.table;
  const gs = t.gridSize || 70;
  // emenda trechos alinhados (sem mudar o desenho): menos paredes = mesa mais leve
  const walls = closeGaps(simplifyWalls(im.walls || [], 0.06), 0.2 * (Number(im.mapSq) || 1));
  const dyn = Object.assign({}, t.dyn || {}, walls.length ? { on: true, dark: !!im.dark } : { dark: false });
  const ppgY = Number(im.ppgY) || im.ppg;
  const gridOff = im.ppg ? { x: ((((Number(im.gox) || 0) % im.ppg) + im.ppg) % im.ppg) / im.ppg, y: ((((Number(im.goy) || 0) % ppgY) + ppgY) % ppgY) / ppgY } : null;
  const mapScale = im.ppg ? Math.round((gs / im.ppg) * 1000) / 1000 : t.mapScale || 1;
  const mapAspect = im.ppg ? im.ppg / ppgY : 1;
  const source = locId && im.id ? { kind: 'location', id: locId, imageId: im.id, gridSize: gs, mapScale: im.ppg ? gs / im.ppg : mapScale, mapAspect } : null;
  s.socket.emit('table:set', Object.assign({ mapUrl: im.url, mapName: im.name || 'Mapa', dyn, gridOff, mapAspect, snap: !!im.snap, source }, im.ppg ? { mapScale } : {}));
  s.socket.emit('walls:set', walls);
  placeLights(im.lights || []);
}
// luzes do mapa viram pequenos tokens de luz (os antigos saem)
export function placeLights(lights) {
  const s = ctx.session;
  if (!s) return;
  for (const old of s.state.table.tokens.filter((x) => x.isLight)) s.socket.emit('token:delete', old.id);
  for (const l of lights) s.socket.emit('token:upsert', { id: 'tk' + uid(), name: 'Luz', x: l.x - 0.25, y: l.y - 0.25, size: 0.5, color: '#ffb74d', showName: false, locked: true, isLight: true, light: { bright: l.bright, dim: l.dim } });
}
const wallInfo = (im) => {
  const n = (im.walls || []).length;
  return n ? `${n} parede(s)${(im.lights || []).length ? ` • ${im.lights.length} luz(es)` : ''}${im.dark ? ' • escuro' : ''}` : '';
};

const uid = () => Math.random().toString(36).slice(2, 10);
export const isBattlemap = (l) => (l && l.category) === 'battlemap';

// Mostra uma imagem do local (ou um mapa) na tela dos jogadores conectados, como o botão "Mostrar" dos NPCs
function showToPlayers(loc, im) {
  if (!loc || !im) return toast('Esse local ainda não tem imagem', 'error');
  if (!ctx.session) return toast('Abra a mesa virtual primeiro', 'error');
  const title = im.name && im.name !== loc.name ? `${loc.name} • ${im.name}` : loc.name || im.name || 'Local';
  // mapa de combate é segredo do Mestre: vai só a imagem; local da campanha vai com a descrição para os jogadores
  const text = isBattlemap(loc) ? '' : loc.description || '';
  ctx.session.socket.emit('image:show', { title, url: im.url, text }, (r) => {
    if (r && r.error) return toast(r.error, 'error');
    toast(r && r.count ? `Imagem mostrada a ${r.count} jogador${r.count > 1 ? 'es' : ''}` : 'Nenhum jogador conectado agora');
  });
}

// ---------- aba Locais: duas categorias ----------
let locTab = 'place';
export async function locationsView(el) {
  const all = await ctx.api.list('locations', ctx.campaign.id);
  const places = all.filter((l) => !isBattlemap(l)).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const maps = all.filter(isBattlemap).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const bm = locTab === 'battlemap';
  const list = bm ? maps : places;
  el.innerHTML = `<div class="view-head"><h2>${icon('map')} Locais</h2><button type="button" class="help-btn" data-help title="Tutorial: o que dá para fazer aqui e como usar">${icon('info', 'sm')} Como usar</button><input type="search" placeholder="Buscar..." id="q"><span class="spacer"></span>
      <button class="btn primary" id="add">${icon('plus', 'sm')} ${bm ? 'Novo mapa de combate' : 'Novo local'}</button></div>
    <div class="loc-tabs">
      <button class="loc-tab ${bm ? '' : 'on'}" data-tab="place">${icon('map', 'sm')} Locais da campanha <small>${places.length}</small></button>
      <button class="loc-tab ${bm ? 'on' : ''}" data-tab="battlemap">${icon('swords', 'sm')} Mapas de combate <small>${maps.length}</small></button>
    </div>
    <p class="loc-tab-info">${bm ? `${icon('eye-off', 'sm')} Só você vê. São os mapas usados nos encontros (cenário, posições e névoa).` : `${icon('eye', 'sm')} Os jogadores veem estes locais na página principal, com as imagens e a descrição.`}</p>
    <div class="grid-cards" id="cards"></div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    const f = list.filter((l) => !q || JSON.stringify(l).toLowerCase().includes(q));
    $('#cards').innerHTML = f.length
      ? f.map((l) => (bm ? mapCard(l) : placeCard(l))).join('')
      : `<div class="empty" style="grid-column:1/-1">${bm ? 'Nenhum mapa de combate ainda. Envie os mapas que você vai usar nos encontros.' : 'Nenhum local ainda. Cadastre os lugares importantes da campanha.'}</div>`;
    $$('#cards [data-id]').forEach((c) => (c.onclick = () => {
      const item = list.find((i) => i.id === c.dataset.id);
      openLocation(el, item, { onEdit: () => editLocation(item), onBack: () => ctx.rerender() });
    }));
    $$('#cards [data-proj]').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const l = list.find((i) => i.id === b.dataset.proj);
      showToPlayers(l, l.images[0]);
    }));
  };
  $('#q').oninput = draw;
  $('[data-help]', el).onclick = () => startTour('locations', LOCATIONS_TOUR);
  $$('.loc-tab', el).forEach((b) => (b.onclick = () => {
    locTab = b.dataset.tab;
    ctx.rerender();
  }));
  $('#add').onclick = () => editLocation({ campaignId: ctx.campaign.id, category: locTab });
  draw();
}
const placeCard = (l) => `<div class="card item-card" data-id="${esc(l.id)}">${(l.images || []).length ? `<div class="loc-card-img" style="background-image:url('${esc(l.images[0].url)}')"><span class="tag">${icon('image-up', 'sm')} ${l.images.length}</span><button type="button" class="btn small dark npc-proj" data-proj="${esc(l.id)}" title="Mostrar esta imagem na tela dos jogadores">${icon('cast', 'sm')} Mostrar</button></div>` : ''}
  <div class="title"><b>${esc(l.name)}</b><span class="spacer"></span>${l.hidden ? `<span class="tag">${icon('eye-off', 'sm')} oculto</span>` : ''}${l.kind ? `<span class="tag">${esc(l.kind)}</span>` : ''}</div><div class="sub">${esc(l.region || '')}</div><div class="body">${esc(l.description || '')}</div></div>`;
const mapCard = (l) => `<div class="card item-card map-card" data-id="${esc(l.id)}">${(l.images || []).length ? `<div class="loc-card-img" style="background-image:url('${esc(l.images[0].url)}')">${l.images.length > 1 ? `<span class="tag">${l.images.length} mapas</span>` : ''}<button type="button" class="btn small dark npc-proj" data-proj="${esc(l.id)}" title="Mostrar esta imagem na tela dos jogadores">${icon('cast', 'sm')} Mostrar</button></div>` : `<div class="loc-card-img empty-map">${icon('map', 'lg')}</div>`}
  <div class="title"><b>${esc(l.name)}</b><span class="spacer"></span><span class="tag">${icon('eye-off', 'sm')} só o Mestre</span></div><div class="body">${esc(l.notes || '')}</div></div>`;

// formulário de cada categoria
export async function editLocation(item) {
  const bm = isBattlemap(item);
  const upload = async (dataUrl) => (await ctx.api.upload(dataUrl)).url;
  const fields = bm
    ? [
        { key: 'name', label: 'Nome do mapa (ex.: Cripta do Rei, Ponte na floresta)', wide: true },
        { key: 'images', label: 'Mapas', type: 'images', wide: true, upload, hint: 'Envie um ou mais mapas (ex.: andares diferentes). Eles aparecem ao montar o cenário dos encontros.' },
        { key: 'notes', label: 'Notas do mestre (armadilhas, terreno, segredos)', type: 'textarea', wide: true, rows: 4 }
      ]
    : [
        { key: 'name', label: 'Nome' }, { key: 'kind', label: 'Tipo (cidade, masmorra, taverna...)' },
        { key: 'region', label: 'Região', wide: true },
        { key: 'description', label: 'Descrição (os jogadores leem na página principal)', type: 'textarea', wide: true, rows: 4 },
        { key: 'images', label: 'Imagens que representam o local (os jogadores veem)', type: 'images', wide: true, upload, hint: 'Uma ou mais ilustrações do lugar.' },
        { key: 'notes', label: 'Notas do mestre (só você vê)', type: 'textarea', wide: true },
        { key: 'hidden', label: 'Ocultar dos jogadores por enquanto (ainda não descoberto)', type: 'checkbox' }
      ];
  const extra = [];
  if (item.id) extra.push({ label: 'Excluir', cls: 'danger', action: 'delete' });
  if (item.id) extra.push({ label: bm ? 'Mover para Locais da campanha' : 'Mover para Mapas de combate', action: 'move' });
  const v = await formDialog({ title: (item.id ? 'Editar ' : 'Novo ') + (bm ? 'mapa de combate' : 'local da campanha'), fields, values: item, extraButtons: extra });
  if (!v) return null;
  if (v.__action === 'delete') {
    if (await confirmDialog(`Excluir "${item.name}"?`)) {
      await ctx.api.del('locations', item.id);
      ctx.rerender();
    }
    return null;
  }
  if (v.__action === 'move') {
    v.category = bm ? 'place' : 'battlemap';
    locTab = v.category;
    toast(bm ? 'Agora é um local da campanha (os jogadores veem)' : 'Agora é um mapa de combate (só você vê)');
  }
  delete v.__action;
  v.campaignId = ctx.campaign.id;
  v.category = v.category || (bm ? 'battlemap' : 'place');
  if (v.category === 'battlemap') v.hidden = true;
  const saved = await ctx.api.save('locations', v);
  ctx.rerender();
  return saved;
}
const readFile = (f) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(f);
  });

// Página do local: descrição, notas e galeria (enviar, marcar como mapa, renomear, usar na mesa, excluir).
export function openLocation(el, item, { onEdit, onBack }) {
  const loc = JSON.parse(JSON.stringify(item));
  loc.images = loc.images || [];
  const save = async () => {
    const saved = await ctx.api.save('locations', loc);
    Object.assign(item, saved);
  };
  const bmNow = () => isBattlemap(loc);
  const draw = () => {
    const bm = isBattlemap(loc);
    el.innerHTML = `<div class="view-head"><button class="btn" id="back">← Voltar</button><h2>${icon(bm ? 'swords' : 'map')} ${esc(loc.name)}</h2><button type="button" class="help-btn" data-help title="Tutorial: imagens, Mostrar aos jogadores e marcadores do Caderno">${icon('info', 'sm')} Como usar</button>${bm ? `<span class="tag">${icon('eye-off', 'sm')} mapa de combate • só o Mestre</span>` : `${loc.kind ? `<span class="tag">${esc(loc.kind)}</span>` : ''}${loc.hidden ? `<span class="tag">${icon('eye-off', 'sm')} oculto</span>` : `<span class="tag">${icon('eye', 'sm')} jogadores veem</span>`}`}<span class="spacer"></span><button class="btn primary" id="ed">${icon('pencil', 'sm')} Editar</button></div>
      <div class="loc-page">
        <div class="loc-text">
          ${!bm && loc.region ? `<p class="muted" style="margin-top:0">${esc(loc.region)}</p>` : ''}
          ${bm ? '' : `<div class="card"><h3>Descrição para os jogadores</h3><div class="notes">${loc.description ? md(loc.description) : '<span class="muted">Sem descrição.</span>'}</div></div>`}
          <div class="card" style="margin-top:${bm ? 0 : 12}px"><h3>Notas do mestre</h3><div class="notes">${loc.notes ? md(loc.notes) : '<span class="muted">Sem notas.</span>'}</div></div>
        </div>
        <div class="loc-gallery">
          <div class="ref-sub" style="margin-top:0">${icon('image-up', 'sm')} ${bm ? 'Mapas' : 'Imagens do local'} <span class="spacer"></span>
            <label class="btn small primary" title="${bm ? 'Imagens de mapa, ou arquivos Universal VTT (.uvtt, .dd2vtt, .uvtt2z...) com paredes e luzes prontas' : ''}">${icon('plus', 'sm')} Enviar ${bm ? 'mapas' : 'imagens'}<input type="file" id="locFiles" accept="image/png,image/jpeg,image/webp,image/gif${bm ? ',video/webm,video/mp4,' + UVTT_ACCEPT : ''}" multiple hidden></label></div>
          ${loc.images.length ? `<div class="loc-grid">${loc.images.map((im) => `<figure class="loc-img" data-img="${im.id}">
              <div class="thumb" style="background-image:url('${esc(im.url)}')" data-view="${im.id}" title="Ver em tamanho grande e pôr marcadores do Caderno">${(im.pins || []).length ? `<span class="tag">${icon('notebook-pen', 'sm')} ${im.pins.length}</span>` : ''}</div>
              <figcaption><input value="${esc(im.name || '')}" placeholder="Sem título" data-name="${im.id}">
                <div class="row">${bm ? `<button class="btn small ${(im.walls || []).length ? 'primary' : ''}" data-walls="${im.id}" title="Paredes, portas e luzes para a névoa dinâmica (detecção automática e varinha mágica)">${icon('brick-wall', 'sm')} Paredes</button><small class="muted loc-wi">${esc(wallInfo(im))}</small>` : ''}<span class="spacer"></span>
                  <button class="btn small icon" data-show="${im.id}" title="Mostrar esta imagem na tela dos jogadores">${icon('cast', 'sm')}</button>
                  <button class="btn small icon" data-table="${im.id}" title="Usar como mapa da mesa virtual">${icon('compass', 'sm')}</button>
                  <button class="btn small icon ghost" data-del="${im.id}" title="Excluir imagem">${icon('trash-2', 'sm')}</button></div></figcaption>
            </figure>`).join('')}</div>` : `<div class="empty" style="padding:30px 10px">${icon('map', 'xl')}<p>${bm ? 'Envie os mapas deste cenário. Eles aparecem ao montar os encontros.' : 'Envie ilustrações deste local. Os jogadores veem na página principal.'}</p></div>`}
        </div>
      </div>`;
    $('#back').onclick = onBack;
    $('#ed').onclick = onEdit;
    $('[data-help]', el).onclick = () => startTour('location-page', LOCATION_PAGE_TOUR);
    $('#locFiles').onchange = async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      toast(`Enviando ${files.length} imagem(ns)...`);
      try {
        for (const f of files) {
          if (!/^(image|video)\//.test(f.type)) {
            // arquivo Universal VTT: imagem + paredes + portas + luzes
            const d = await readUVTTFile(f);
            if (!d.image) throw new Error(`"${f.name}" não tem imagem do mapa`);
            const { url } = await ctx.api.upload(d.image);
            loc.images.push({ id: uid(), url, name: f.name.replace(/\.[^.]+$/, ''), ppg: Math.round(d.ppg * 10) / 10, walls: simplifyWalls(d.walls, 0.05), lights: d.lights });
            toast(`${f.name}: ${d.walls.length} paredes/portas e ${d.lights.length} luz(es)`);
            continue;
          }
          const { url } = await ctx.api.upload(await readFile(f));
          loc.images.push({ id: uid(), url, name: f.name.replace(/\.[^.]+$/, '') });
        }
        await save();
        draw();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    const find = (id) => loc.images.find((x) => x.id === id);
    $$('[data-name]', el).forEach((i) => (i.onchange = async () => {
      find(i.dataset.name).name = i.value;
      await save();
    }));
    $$('[data-del]', el).forEach((b) => (b.onclick = async () => {
      if (!(await confirmDialog('Excluir esta imagem do local?'))) return;
      loc.images = loc.images.filter((x) => x.id !== b.dataset.del);
      await save();
      draw();
    }));
    $$('[data-table]', el).forEach((b) => (b.onclick = () => {
      if (!ctx.session) return;
      const im = find(b.dataset.table);
      if (bmNow()) sendMapToTable(im, loc.id);
      else ctx.session.socket.emit('table:set', { mapUrl: im.url });
      toast((im.walls || []).length ? 'Mapa enviado para a mesa virtual, com as paredes (névoa dinâmica ligada)' : 'Mapa enviado para a mesa virtual');
    }));
    $$('[data-show]', el).forEach((b) => (b.onclick = () => showToPlayers(loc, find(b.dataset.show))));
    $$('[data-walls]', el).forEach((b) => (b.onclick = async () => {
      const im = find(b.dataset.walls);
      if (await openWallEditor(im)) {
        await save();
        draw();
        toast('Paredes salvas no mapa');
      }
    }));
    $$('[data-view]', el).forEach((d) => (d.onclick = () => viewImage(find(d.dataset.view), async () => {
      await save();
      draw();
    })));
  };
  draw();
}

// Imagem do local em tamanho grande, com marcadores do Caderno (só o Mestre vê; servem para planejar):
// "+ Marcador" e um clique na imagem escolhem o bloco; clicar no marcador mostra o bloco; arrastar move.
function viewImage(im, save) {
  im.pins = Array.isArray(im.pins) ? im.pins : [];
  const dlg = document.createElement('dialog');
  dlg.className = 'modal img-view';
  dlg.innerHTML = `<form method="dialog"><div class="iv-stage"><img src="${esc(im.url)}" alt="" draggable="false"><div class="iv-pins"></div></div>
    <div class="modal-actions"><b>${esc(im.name || '')}</b>${save ? `<button type="button" class="btn small" data-add title="Clique e depois clique no ponto da imagem para ligar um bloco do Caderno">${icon('notebook-pen', 'sm')} Marcador do Caderno</button><small class="muted iv-hint">Marcadores são só seus, para planejar (não vão para a mesa nem para os jogadores).</small>` : ''}
      <span class="spacer"></span><button class="btn primary" value="ok">Fechar</button></div></form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  const stage = dlg.querySelector('.iv-stage');
  const layer = dlg.querySelector('.iv-pins');
  const addBtn = dlg.querySelector('[data-add]');
  let adding = false;
  const rel = (e) => {
    const r = stage.querySelector('img').getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const drawPins = () => {
    layer.innerHTML = im.pins.map((p) => `<button type="button" class="iv-pin" data-pin="${esc(p.id)}" style="left:${p.x * 100}%;top:${p.y * 100}%;${p.color ? `--pc:${esc(p.color)}` : ''}" title="${esc(p.title || '')}">${icon('notebook-pen', 'sm')}<span>${esc(p.title || '')}</span></button>`).join('');
    layer.querySelectorAll('[data-pin]').forEach((b) => {
      const p = im.pins.find((x) => x.id === b.dataset.pin);
      b.onpointerdown = (e) => {
        if (!save) return;
        e.preventDefault();
        const sx = e.clientX;
        const sy = e.clientY;
        let moved = false;
        b.setPointerCapture(e.pointerId);
        b.onpointermove = (ev) => {
          if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
          moved = true;
          const q = rel(ev);
          b.style.left = q.x * 100 + '%';
          b.style.top = q.y * 100 + '%';
          Object.assign(p, q);
        };
        b.onpointerup = async (ev) => {
          b.onpointermove = b.onpointerup = null;
          if (moved) await save();
          else notePreview(p, ev, { onDelete: async () => {
            im.pins = im.pins.filter((x) => x.id !== p.id);
            await save();
            drawPins();
          }, beforeOpen: () => dlg.close() });
        };
      };
    });
  };
  drawPins();
  if (addBtn) addBtn.onclick = () => {
    adding = !adding;
    addBtn.classList.toggle('primary', adding);
    stage.classList.toggle('adding', adding);
  };
  stage.querySelector('img').onclick = async (e) => {
    if (!adding || !save) return;
    adding = false;
    addBtn.classList.remove('primary');
    stage.classList.remove('adding');
    const q = rel(e);
    const n = await pickNote(e);
    if (!n) return;
    im.pins.push({ id: 'pn' + Math.random().toString(36).slice(2, 9), x: q.x, y: q.y, noteId: n.id, title: n.title || 'Marcador', color: /^#[0-9a-f]{6}$/i.test(n.color || '') ? n.color : null });
    await save();
    drawPins();
  };
  dlg.showModal();
}

// Imagens dos locais da campanha (category: 'battlemap' = mapas de combate, 'place' = locais, null = todos)
export async function allLocationImages(category = null) {
  const locs = ctx.campaign ? await ctx.api.list('locations', ctx.campaign.id) : [];
  return locs
    .filter((l) => !category || (category === 'battlemap' ? isBattlemap(l) : !isBattlemap(l)))
    .flatMap((l) => (l.images || []).map((im) => Object.assign({ locationId: l.id, locationName: l.name }, im)));
}

// Seletor de cenário dos encontros: devolve a imagem escolhida, null para "sem cenário" ou undefined se cancelar.
// Mostra os mapas de combate; dá para enviar um mapa novo ali mesmo ou usar uma imagem de um local da campanha.
export async function pickLocationImage(current) {
  let mode = 'battlemap';
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal pick-img';
    document.body.appendChild(dlg);
    let finished = false;
    const done = (v) => {
      if (finished) return;
      finished = true;
      dlg.close();
      dlg.remove();
      resolve(v);
    };
    const draw = async () => {
      const imgs = (await allLocationImages(mode)).sort((a, b) => a.locationName.localeCompare(b.locationName));
      dlg.innerHTML = `<form method="dialog"><h3>${icon('map')} Escolher mapa do encontro</h3>
        <div class="loc-tabs"><button type="button" class="loc-tab ${mode === 'battlemap' ? 'on' : ''}" data-m="battlemap">${icon('swords', 'sm')} Mapas de combate</button><button type="button" class="loc-tab ${mode === 'place' ? 'on' : ''}" data-m="place">${icon('map', 'sm')} Imagens dos locais</button>
          <span class="spacer"></span>${mode === 'battlemap' ? `<label class="btn small primary">${icon('image-up', 'sm')} Enviar mapa novo<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/webm,video/mp4" data-up hidden></label>` : ''}</div>
        ${imgs.length ? `<div class="loc-grid">${imgs.map((im, i) => `<figure class="loc-img pickable ${current === im.url ? 'sel' : ''}" data-i="${i}">
            <div class="thumb" style="background-image:url('${esc(im.url)}')"></div><figcaption><b>${esc(im.name || 'Sem título')}</b><small>${esc(im.locationName)}</small></figcaption></figure>`).join('')}</div>`
          : `<div class="empty">${icon('map', 'xl')}<p>${mode === 'battlemap' ? 'Nenhum mapa de combate ainda. Clique em <b>Enviar mapa novo</b> ou cadastre em <b>Locais › Mapas de combate</b>.' : 'Nenhuma imagem nos locais da campanha.'}</p></div>`}
        <div class="modal-actions"><button type="button" class="btn ghost" data-a="none">Sem cenário</button><span class="spacer"></span><button type="button" class="btn" data-a="cancel">Cancelar</button></div></form>`;
      $$('[data-i]', dlg).forEach((f) => (f.onclick = () => done(imgs[Number(f.dataset.i)])));
      $$('[data-m]', dlg).forEach((b) => (b.onclick = () => {
        mode = b.dataset.m;
        draw();
      }));
      dlg.querySelector('[data-a=none]').onclick = () => done(null);
      dlg.querySelector('[data-a=cancel]').onclick = () => done(undefined);
      const up = dlg.querySelector('[data-up]');
      if (up) up.onchange = async () => {
        const f = up.files[0];
        if (!f) return;
        try {
          toast('Enviando mapa...');
          const { url } = await ctx.api.upload(await readFile(f));
          const name = f.name.replace(/\.[^.]+$/, '');
          const loc = await ctx.api.save('locations', { campaignId: ctx.campaign.id, category: 'battlemap', hidden: true, name, images: [{ id: uid(), url, name }] });
          done(Object.assign({ locationId: loc.id, locationName: name }, loc.images[0]));
        } catch (e) {
          toast(e.message || 'Falha ao enviar', 'error');
        }
      };
    };
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      done(undefined);
    });
    draw().then(() => dlg.showModal());
  });
}
