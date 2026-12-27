// Painel "Visão e paredes" (névoa dinâmica): ferramentas de parede e configurações da cena.
import { icon, confirmDialog, esc, formDialog, toast } from '/shared/util.js';
import { dynOf } from '/shared/vision.js';
import { WEATHER, WEATHER_COLOR, wxOpts } from '/shared/weather.js';

// climas personalizados salvos pelo Mestre (neste computador)
const WXP = 'mdm.wxPresets';
const loadPresets = () => {
  try {
    return JSON.parse(localStorage.getItem(WXP)) || [];
  } catch {
    return [];
  }
};
const savePresets = (l) => localStorage.setItem(WXP, JSON.stringify(l));
let vpTab = 'walls'; // aba do painel: walls | fog | weather
const pct = (v) => `${Math.round(v * 100)}%`;
const windTxt = (v) => (Math.abs(v) < 0.05 ? 'sem vento' : `${v < 0 ? '→' : '←'} ${Math.round(Math.abs(v) * 100)}%`);
function weatherHTML(t) {
  const w = t.weather || null;
  const type = (w && w.type) || '';
  const o = wxOpts(w);
  const presets = loadPresets();
  const rng = (k, label, min, max, step, txt, tip) => `<label class="vp-wx-r" title="${tip}"><span>${label}</span><input type="range" data-wx="${k}" min="${min}" max="${max}" step="${step}" value="${o[k]}"><b data-wxo="${k}">${txt(o[k])}</b></label>`;
  return `<div class="vp-wx">
    <div class="vp-row vp-weather" title="Efeito de clima por cima do mapa (todos veem)"><span>Clima</span><select data-a="weather">${WEATHER.map(([v, l]) => `<option value="${v}" ${type === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${type ? `<div class="vp-wx-opts">
      ${rng('intensity', 'Intensidade', 0.2, 2.5, 0.1, pct, 'Quantidade de gotas, flocos, folhas...')}
      ${rng('wind', 'Vento', -2, 2, 0.1, windTxt, 'Força do vento; para a esquerda da barra, sopra para o outro lado')}
      ${rng('speed', 'Velocidade', 0.25, 2.5, 0.05, pct, 'Mais lento ou mais rápido')}
      ${rng('tint', 'Tom da cena', 0, 2, 0.1, pct, 'Quanto o clima escurece ou colore o mapa')}
      <label class="vp-wx-r" title="Cor das partículas"><span>Cor</span><input type="color" data-wx="color" value="${o.color || WEATHER_COLOR[type] || '#ffffff'}"><button type="button" class="vp-mini" data-a="wxColor0" ${o.color ? '' : 'disabled'} title="Voltar à cor padrão">Padrão</button></label>
      ${['rain', 'storm', 'hail'].includes(type) ? `<label class="fp-chk"><input type="checkbox" data-wx="lightning" ${o.lightning ? 'checked' : ''}> ${icon('zap', 'sm')} Raios</label>` : ''}
      <div class="vp-row"><button type="button" class="vp-mini" data-a="wxReset" title="Volta este clima ao normal">${icon('rotate-ccw', 'sm')} Padrão</button><button type="button" class="vp-mini" data-a="wxSave" title="Guarda este clima com um nome para usar de novo">${icon('save', 'sm')} Salvar como meu clima</button></div>
    </div>` : ''}
    ${!type ? '<p class="lp-tip">Escolha um clima para ajustar intensidade, vento, velocidade, tom e cor.</p>' : ''}
    ${presets.length ? `<div class="vp-wx-presets" title="Seus climas salvos: clique para usar">${presets.map((p) => `<span class="vp-wx-p ${w && JSON.stringify(p.w) === JSON.stringify(w) ? 'on' : ''}"><button type="button" data-preset="${esc(p.id)}">${esc(p.name)}</button><button type="button" data-pdel="${esc(p.id)}" title="Excluir">${icon('x', 'sm')}</button></span>`).join('')}</div>` : ''}
  </div>`;
}
function bindWeather(p, t, h) {
  const q = (s) => p.querySelector(s);
  const send = (w) => h.onWeather && h.onWeather(w);
  const cur = () => Object.assign({}, (h.table() || t).weather || {}); // lido na hora: o painel pode não ter sido redesenhado
  const sel = q('[data-a=weather]');
  if (!sel) return; // aba Clima fechada
  sel.onchange = (e) => send(e.target.value ? { type: e.target.value } : null);
  p.querySelectorAll('input[type=range][data-wx]').forEach((r) => {
    const k = r.dataset.wx;
    const out = p.querySelector(`[data-wxo=${k}]`);
    r.oninput = () => (out.textContent = k === 'wind' ? windTxt(+r.value) : pct(+r.value));
    // só manda quando solta a barra (arrastar não fica pesado para ninguém)
    r.onchange = () => send(Object.assign(cur(), { [k]: +r.value }));
  });
  const col = q('input[type=color][data-wx]');
  if (col) col.onchange = () => send(Object.assign(cur(), { color: col.value }));
  q('[data-a=wxColor0]')?.addEventListener('click', () => {
    const w = cur();
    delete w.color;
    send(w);
  });
  const lg = q('input[type=checkbox][data-wx=lightning]');
  if (lg) lg.onchange = () => send(Object.assign(cur(), { lightning: lg.checked }));
  q('[data-a=wxReset]')?.addEventListener('click', () => send({ type: cur().type }));
  q('[data-a=wxSave]')?.addEventListener('click', async () => {
    const lbl = (WEATHER.find((x) => x[0] === cur().type) || [, 'Clima'])[1];
    const r = await formDialog({ title: 'Salvar meu clima', fields: [{ key: 'name', label: 'Nome', placeholder: 'Ex.: Garoa de outono, Pântano à noite' }], values: { name: lbl + ' (meu)' }, submitLabel: 'Salvar' });
    const name = r && String(r.name || '').trim().slice(0, 30);
    if (!name) return;
    const l = loadPresets();
    l.push({ id: Math.random().toString(36).slice(2, 9), name, w: cur() });
    savePresets(l.slice(-20));
    toast(`Clima "${name}" salvo`);
    h.rerender ? h.rerender() : send(cur());
  });
  p.querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => {
    const pr = loadPresets().find((x) => x.id === b.dataset.preset);
    if (pr) send(Object.assign({}, pr.w));
  }));
  p.querySelectorAll('[data-pdel]').forEach((b) => (b.onclick = async () => {
    const pr = loadPresets().find((x) => x.id === b.dataset.pdel);
    if (!pr || !(await confirmDialog(`Excluir o clima salvo "${pr.name}"?`))) return;
    savePresets(loadPresets().filter((x) => x.id !== pr.id));
    b.parentElement.remove();
  }));
}

export const WALL_TOOLS = [
  ['wall', 'Parede', 'brick-wall', 'Clique ponto a ponto; duplo clique, Enter ou Esc termina. Bloqueia visão e passagem.'],
  ['door', 'Porta', 'door-closed', 'Dois cliques: um trecho de porta. Duplo clique no ícone abre/fecha.'],
  ['window', 'Janela', 'app-window', 'Deixa ver através, mas não deixa passar.'],
  ['oneway', 'Um lado', 'spline', 'Só bloqueia a visão de um lado (penhascos, muros baixos). Botão direito troca o lado.'],
  ['room', 'Sala', 'square-dashed-bottom', 'Arraste pintando os quadrados: as paredes surgem em volta da área.'],
  ['gap', 'Vão', 'scissors', 'Clique em dois pontos de uma parede para abrir um vão (para pôr porta ou janela).'],
  ['erase', 'Apagar', 'eraser', 'Clique (ou arraste) sobre as paredes para apagar.']
];

/**
 * h: { table(), undoCount(), onUndo(), onTool(mode|null), onHalf(bool), onDyn(patch), onResetExplored(),
 *      onPreview(bool), preview(), onImport(), onClearWalls(), onClose(), inBlock }
 */
export function renderVisionPanel(p, st, h) {
  const t = h.table() || {};
  const d = dynOf(t);
  const nWalls = (t.walls || []).length;
  // mesa com várias camadas: paredes sem camada valem em todos os mapas (até serem ligadas a um)
  const maps = Array.isArray(t.maps) ? t.maps : [];
  const act = maps.length > 1 ? maps.find((m) => m.id === t.activeLayer) : null;
  const loose = act ? (t.walls || []).filter((w) => !w.layer).length : 0;
  const onLayer = act ? (t.walls || []).filter((w) => w.layer === act.id).length : 0;
  const undoN = h.undoCount ? h.undoCount() : 0;
  const chk = (k, label, tip, on) => `<label class="fp-chk" title="${tip}"><input type="checkbox" data-d="${k}" ${on ? 'checked' : ''}> ${label}</label>`;
  const html = `<div class="lp-head"><span>${icon('glasses', 'sm')} Visão e paredes</span><span class="spacer"></span><button type="button" data-a="undo" title="Desfazer parede (Ctrl+Z)" ${undoN ? '' : 'disabled'}>${icon('rotate-ccw', 'sm')}</button>${h.inBlock ? '' : `<button type="button" data-a="close" title="Fechar">${icon('x', 'sm')}</button>`}</div>
    <div class="vp-tabs">${[['walls', 'Paredes', 'brick-wall'], ['fog', 'Névoa e luz', 'cloud-fog'], ['weather', 'Clima', 'cloud-rain']].map(([k, l, ic]) => `<button type="button" data-vtab="${k}" class="${vpTab === k ? 'on' : ''}">${icon(ic, 'sm')}<span>${l}</span>${k === 'fog' ? `<i class="vp-dot ${d.on ? 'on' : ''}" title="${d.on ? 'Névoa dinâmica ligada' : 'Névoa dinâmica desligada'}"></i>` : k === 'weather' && t.weather && t.weather.type ? '<i class="vp-dot on"></i>' : ''}</button>`).join('')}</div>
    <div class="fp-body">
      ${vpTab === 'walls' ? `
      <div class="fp-label">Desenhar <small class="muted">${act ? `${onLayer} na camada ativa` : `${nWalls} parede(s)`}</small></div>
      ${act ? `<p class="lp-tip">As paredes novas ficam na camada <b>${esc(act.name || 'Mapa')}</b> e somem quando ela é escondida.</p>` : ''}
      ${loose ? `<button type="button" class="vp-mini vp-bind" data-a="bindWalls" title="Paredes de antes das camadas valem em todos os mapas. Ligue-as à camada ativa para elas sumirem junto com ela.">${icon('link', 'sm')} Ligar ${loose} parede(s) sem camada a "${esc(act.name || 'Mapa')}"</button>` : ''}
      <div class="fp-shapes vp-tools">${WALL_TOOLS.map(([v, l, ic, tip]) => `<button type="button" data-tool="${v}" class="${st.tool === v ? 'on' : ''}" title="${tip}">${icon(ic, 'sm')}<small>${l}</small></button>`).join('')}</div>
      ${st.tool ? `<p class="lp-tip">${WALL_TOOLS.find((x) => x[0] === st.tool)[3]} <b>Ctrl</b> solta da grade.</p>` : ''}
      <label class="fp-chk" title="Além dos cantos, encaixa também no meio de cada lado do quadrado"><input type="checkbox" data-a="half" ${st.half ? 'checked' : ''}> Encaixar no meio do quadrado</label>
      <div class="fp-all"><button type="button" data-a="import" title="Mapa com paredes, portas e luzes prontas (Dungeondraft, DungeonFog, Arkenforge...)">${icon('file-up', 'sm')} Importar UVTT</button><button type="button" data-a="clearWalls" ${(act ? onLayer : nWalls) ? '' : 'disabled'}>${icon('trash-2', 'sm')} Apagar paredes</button></div>
      <p class="lp-tip">Botão direito numa parede: virar porta ou janela, trancar, bloquear só de um lado.</p>` : ''}
      ${vpTab === 'fog' ? `
      <button type="button" class="vp-power ${d.on ? 'on' : ''}" data-a="power">${icon(d.on ? 'eye' : 'eye-off', 'sm')} Névoa dinâmica: <b>${d.on ? 'ligada' : 'desligada'}</b></button>
      <p class="lp-tip">${d.on ? 'Cada jogador só vê o que o próprio token enxerga; as paredes bloqueiam.' : 'Ligue para os jogadores verem só o que os tokens enxergam.'}</p>
      ${chk('dark', `${icon('moon', 'sm')} Cenário escuro`, 'Sem luz ninguém enxerga: só tochas, magias de luz e visão no escuro', d.dark)}
      <div class="vp-row">${chk('explored', 'Guardar o que já foi explorado', 'O que o grupo já viu continua aparecendo, mais escuro', d.explored)}<button type="button" class="vp-mini" data-a="resetExp" title="Esquecer tudo que foi explorado">Zerar</button></div>
      ${chk('playersDoors', 'Jogadores abrem portas', 'Duplo clique no ícone da porta (portas trancadas só o Mestre abre)', d.playersDoors)}
      ${chk('gmPass', 'Mestre atravessa paredes', 'Desmarque para os seus tokens também baterem nas paredes', d.gmPass)}
      <label class="fp-chk" title="Só na sua tela: mostra a névoa como o grupo vê (você ainda enxerga um pouco)"><input type="checkbox" data-a="preview" ${h.preview() ? 'checked' : ''}> ${icon('eye', 'sm')} Ver como os jogadores</label>
      <p class="lp-tip">Visão e luz de cada token: botão direito no token › Visibilidade › Visão e luz. Personagens dos jogadores já enxergam por padrão.</p>` : ''}
      ${vpTab === 'weather' ? weatherHTML(t) : ''}
    </div>`;
  // nada mudou no painel: não recria (a mesa atualiza a toda hora com jogadores mexendo; recriar no meio
  // de um clique faz o clique se perder, ex.: o botão de personalizar o clima não abria)
  if (p.__vpHtml === html && p.firstElementChild) return;
  p.__vpHtml = html;
  p.innerHTML = html;
  const q = (s) => p.querySelector(s);
  q('[data-a=close]')?.addEventListener('click', () => h.onClose && h.onClose());
  q('[data-a=undo]').onclick = () => h.onUndo && h.onUndo();
  p.querySelectorAll('[data-vtab]').forEach((b) => (b.onclick = () => {
    vpTab = b.dataset.vtab;
    if (vpTab !== 'walls' && st.tool) h.onTool(null); // saiu da aba Paredes: larga a ferramenta de parede
    renderVisionPanel(p, st, h);
  }));
  const pw = q('[data-a=power]');
  if (pw) pw.onclick = () => h.onDyn({ on: !d.on });
  p.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => h.onTool(st.tool === b.dataset.tool ? null : b.dataset.tool)));
  const hf = q('[data-a=half]');
  if (hf) hf.onchange = (e) => h.onHalf(e.target.checked);
  p.querySelectorAll('[data-d]').forEach((c) => (c.onchange = () => h.onDyn({ [c.dataset.d]: c.checked })));
  const pv = q('[data-a=preview]');
  if (pv) pv.onchange = (e) => h.onPreview(e.target.checked);
  const re = q('[data-a=resetExp]');
  if (re) re.onclick = async () => {
    if (await confirmDialog('Esquecer tudo que o grupo já explorou neste mapa?')) h.onResetExplored();
  };
  const im = q('[data-a=import]');
  if (im) im.onclick = () => h.onImport();
  q('[data-a=bindWalls]')?.addEventListener('click', () => h.onBindWalls && h.onBindWalls(act.id));
  bindWeather(p, t, h);
  const cw = q('[data-a=clearWalls]');
  if (cw) cw.onclick = async () => {
    const msg = act ? `Apagar as ${onLayer} paredes, portas e janelas da camada "${act.name || 'Mapa'}"? As das outras camadas ficam. Dá para desfazer com Ctrl+Z.` : `Apagar as ${nWalls} paredes, portas e janelas deste mapa? Dá para desfazer com Ctrl+Z.`;
    if (await confirmDialog(msg)) h.onClearWalls(act ? act.id : null);
  };
}

// ---------- Importar mapa Universal VTT (.uvtt / .dd2vtt / .df2vtt) ----------
// Formato: resolution { map_origin, map_size, pixels_per_grid }, line_of_sight [[{x,y}]] (em quadrados),
// objects_line_of_sight, portals [{ bounds: [{x,y},{x,y}], closed }], lights [{ position, range, intensity }], image (base64)
export function parseUVTT(json) {
  const res = json.resolution || {};
  const ppg = Number(res.pixels_per_grid) || 70;
  const ox = Number((res.map_origin || {}).x) || 0;
  const oy = Number((res.map_origin || {}).y) || 0;
  const pt = (p) => ({ x: Math.round((Number(p.x) - ox) * 1000) / 1000, y: Math.round((Number(p.y) - oy) * 1000) / 1000 });
  const walls = [];
  let n = 0;
  const id = () => 'w' + (n++).toString(36) + Math.random().toString(36).slice(2, 6);
  for (const line of [...(json.line_of_sight || []), ...(json.objects_line_of_sight || [])]) {
    for (let i = 0; i + 1 < (line || []).length; i++) {
      const a = pt(line[i]);
      const b = pt(line[i + 1]);
      if (a.x === b.x && a.y === b.y) continue;
      walls.push({ id: id(), x1: a.x, y1: a.y, x2: b.x, y2: b.y, t: 'wall' });
    }
  }
  for (const pr of json.portals || []) {
    const bd = pr.bounds || [];
    if (bd.length < 2) continue;
    const a = pt(bd[0]);
    const b = pt(bd[1]);
    walls.push({ id: id(), x1: a.x, y1: a.y, x2: b.x, y2: b.y, t: 'door', open: pr.closed === false });
  }
  const lights = (json.lights || []).map((l) => {
    const p = pt(l.position || {});
    const range = Math.max(1, Number(l.range) || 4) * 1.5; // quadrados → metros
    return { x: p.x, y: p.y, dim: Math.round(range * 10) / 10, bright: Math.round(range * 5) / 10 };
  });
  let image = json.image || '';
  if (image && !image.startsWith('data:')) image = 'data:image/png;base64,' + image;
  return { ppg, walls, lights, image };
}

// ---------- UVTT v2 (.uvtt2z / .gvtt): pacote zip com manifest.json, maps/<nível>/geometry.json e entities.json ----------
// Leitor de zip mínimo (sem bibliotecas): diretório central + descompressão do próprio navegador.
async function readZip(buf) {
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('arquivo zip inválido');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nlen));
    files.set(name, { method, csize, off });
    p += 46 + nlen + elen + clen;
  }
  const get = async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const ln = dv.getUint16(f.off + 26, true);
    const le = dv.getUint16(f.off + 28, true);
    const data = new Uint8Array(buf, f.off + 30 + ln + le, f.csize);
    if (f.method === 0) return data.slice();
    if (f.method !== 8) throw new Error('compressão não suportada em ' + name);
    const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    return new Uint8Array(out);
  };
  return { names: [...files.keys()], get, json: async (name) => { const b = await get(name); return b ? JSON.parse(dec.decode(b)) : null; } };
}
const toDataUrl = (bytes, type) => new Promise((res) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.readAsDataURL(new Blob([bytes], { type }));
});
const imgSize = (url) => new Promise((res) => {
  const i = new Image();
  i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
  i.onerror = () => res(null);
  i.src = url;
});

// caminho estilo SVG (move/line/bezier) → listas de pontos (curvas viram 10 trechos)
function pathToPolylines(path) {
  const lines = [];
  let cur = null;
  for (const s of path || []) {
    const pt = (o) => ({ x: Number(o.x), y: Number(o.y) });
    if (s.type === 'move' || !cur) {
      cur = [pt(s.to || s)];
      lines.push(cur);
      if (s.type === 'move') continue;
    }
    if (s.type === 'bezier') {
      const p0 = cur[cur.length - 1];
      const c1 = pt(s.cp1 || s);
      const c2 = pt(s.cp2 || s);
      const p3 = pt(s.to || s);
      for (let k = 1; k <= 10; k++) {
        const t = k / 10;
        const a = (1 - t) ** 3;
        const b = 3 * (1 - t) ** 2 * t;
        const c = 3 * (1 - t) * t * t;
        const d = t ** 3;
        cur.push({ x: a * p0.x + b * c1.x + c * c2.x + d * p3.x, y: a * p0.y + b * c1.y + c * c2.y + d * p3.y });
      }
    } else cur.push(pt(s.to || s));
  }
  return lines;
}

async function parseUVTT2(buf) {
  const z = await readZip(buf);
  const manifest = (await z.json('manifest.json')) || {};
  const cat = (manifest.map_catalog || []).slice().sort((a, b) => (a.z_index || 0) - (b.z_index || 0));
  let base = cat.length && cat[0].path ? String(cat[0].path).replace(/^\/+/, '') : '';
  if (base && !base.endsWith('/')) base += '/';
  const geoName = z.names.find((n) => n === base + 'geometry.json') || z.names.find((n) => n.endsWith('geometry.json'));
  const entName = z.names.find((n) => n === base + 'entities.json') || z.names.find((n) => n.endsWith('entities.json'));
  const geoDoc = geoName ? await z.json(geoName) : {};
  const ent = entName ? await z.json(entName) : {};
  const geo = geoDoc.geometry || geoDoc;
  const res = geoDoc.resolution || {};
  const ox = Number((res.map_origin || {}).x) || 0;
  const oy = Number((res.map_origin || {}).y) || 0;
  // imagem: o mapa base aberto (as versões em alta podem vir criptografadas)
  const imgName = z.names.find((n) => /basemap\.(webp|png|jpe?g)$/i.test(n)) || z.names.find((n) => /^assets\/.*\.(webp|png|jpe?g)$/i.test(n) && !/preview/i.test(n)) || z.names.find((n) => /preview\.(webp|png)$/i.test(n));
  let image = '';
  let ppg = 50;
  if (imgName) {
    const type = /png$/i.test(imgName) ? 'image/png' : /jpe?g$/i.test(imgName) ? 'image/jpeg' : 'image/webp';
    image = await toDataUrl(await z.get(imgName), type);
    const sz = await imgSize(image);
    const gx = Number((res.grid_size || {}).x);
    if (sz && gx > 0) ppg = sz.w / gx;
  }
  let n = 0;
  const id = () => 'w' + (n++).toString(36) + Math.random().toString(36).slice(2, 6);
  const walls = [];
  const segs = (path, make) => {
    for (const line of pathToPolylines(path)) for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i];
      const b = line[i + 1];
      if (a.x === b.x && a.y === b.y) continue;
      walls.push(Object.assign({ id: id(), x1: +(a.x - ox).toFixed(3), y1: +(a.y - oy).toFixed(3), x2: +(b.x - ox).toFixed(3), y2: +(b.y - oy).toFixed(3) }, make()));
    }
  };
  for (const w of geo.walls || []) {
    if (w.states && w.states.ethereal) continue;
    const db = w.directional_blocks || {};
    const l2r = (db.left_to_right || []).includes('sight');
    const r2l = (db.right_to_left || []).includes('sight');
    const one = db.left_to_right || db.right_to_left ? (l2r && !r2l ? -1 : r2l && !l2r ? 1 : 0) : 0;
    if (db.left_to_right && db.right_to_left && !l2r && !r2l) continue; // não bloqueia a visão de lado nenhum
    segs(w.path, () => (one ? { t: 'wall', one } : { t: 'wall' }));
  }
  for (const pr of geo.portals || []) {
    // porta secreta vira parede (o Mestre transforma em porta quando for descoberta)
    if (pr.sub_type === 'secret') segs(pr.path, () => ({ t: 'wall' }));
    else segs(pr.path, () => (pr.type === 'window' ? { t: 'window' } : Object.assign({ t: 'door', open: pr.state === 'open' }, pr.state === 'locked' ? { locked: true } : {})));
  }
  // raio das luzes: em pés quando grande (unidade do mapa), senão em quadrados
  const ft = /f(ee)?t|pés/i.test(res.unit_name || '');
  const toM = (r) => {
    r = Number(r) || 0;
    if (ft || r > 12) return Math.round(r * 0.3 * 10) / 10;
    return Math.round(r * 1.5 * 10) / 10;
  };
  const lights = (ent.lights || []).map((l) => {
    const p = l.position || {};
    const dim = toM(l.dim_radius || l.range || 4);
    return { x: (Number(p.x) || 0) - ox, y: (Number(p.y) || 0) - oy, dim, bright: Math.min(dim, toM(l.bright_radius || 0) || dim / 2) };
  });
  return { ppg, walls, lights, image, v2: true };
}

// Lê .uvtt/.dd2vtt/.df2vtt (JSON) ou .uvtt2z/.gvtt (zip)
export async function readUVTTFile(file) {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf, 0, 4);
  if (head[0] === 0x50 && head[1] === 0x4b) return parseUVTT2(buf);
  return parseUVTT(JSON.parse(new TextDecoder().decode(buf)));
}
export const UVTT_ACCEPT = '.uvtt,.dd2vtt,.df2vtt,.uvtt2z,.gvtt,.json';
