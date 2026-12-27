// Livros: biblioteca de PDFs do Mestre e leitor dentro do app (pdf.js).
// Os arquivos ficam no computador do Mestre (pasta de dados/books); o leitor busca só os pedaços do PDF que precisa.
import { $, $$, esc, toast, confirmDialog, icon, formDialog } from '/shared/util.js';
import { ctx } from './gm.js';

const KEY = new URLSearchParams(location.search).get('key');
const H = { 'x-gm-key': KEY };
let pdfjs = null;
async function lib() {
  if (!pdfjs) {
    pdfjs = await import('/vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
  }
  return pdfjs;
}

const api = {
  list: () => fetch('/api/gm/books', { headers: H }).then((r) => r.json()).then((j) => (Array.isArray(j) ? j : [])).catch(() => []),
  patch: (id, body) => fetch('/api/gm/books/' + id, { method: 'PATCH', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: JSON.stringify(body) }).then((r) => r.json()),
  remove: (id) => fetch('/api/gm/books/' + id, { method: 'DELETE', headers: H }).then((r) => r.json())
};
// envio com progresso (fetch não informa o progresso do upload)
function upload(file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/gm/books');
    x.setRequestHeader('x-gm-key', KEY);
    x.setRequestHeader('x-file-name', encodeURIComponent(file.name));
    x.setRequestHeader('Content-Type', 'application/pdf');
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      let j = {};
      try {
        j = JSON.parse(x.responseText);
      } catch {}
      x.status === 200 ? resolve(j) : reject(new Error(j.error || 'Erro ' + x.status));
    };
    x.onerror = () => reject(new Error('Falha de conexão'));
    x.send(file);
  });
}

const mb = (n) => (n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(n > 100 * 1024 * 1024 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const fold = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let reader = null; // leitor aberto (para fechar ao sair da tela)

export async function booksView(el) {
  if (reader) reader.close();
  if (ctx.openBook) {
    const id = ctx.openBook;
    ctx.openBook = null;
    const b = (await api.list()).find((x) => x.id === id);
    if (b) return openReader(el, b);
  }
  return library(el);
}

async function library(el) {
  const list = await api.list();
  list.sort((a, b) => (b.opened || b.added || 0) - (a.opened || a.added || 0));
  el.innerHTML = `<div class="view-head"><h2>${icon('library')} Livros</h2><input type="search" placeholder="Buscar livro..." id="bq"><span class="spacer"></span>
      <button class="btn primary" id="bAdd">${icon('plus', 'sm')} Adicionar PDF</button><input type="file" id="bFile" accept="application/pdf,.pdf" multiple hidden></div>
    <p class="loc-tab-info">${icon('info', 'sm')}<span>Seus livros e suplementos em PDF, para consultar sem sair do app. Os arquivos ficam só neste computador (não vão para os jogadores nem para os backups de campanha). O leitor lembra a página onde você parou.</span></p>
    <div id="bUp"></div><div class="grid-cards bk-grid" id="bCards"></div>`;
  const cardsEl = $('#bCards');
  const alive = () => document.body.contains(cardsEl); // a biblioteca ainda está na tela?
  const draw = () => {
    if (!alive()) return;
    const q = fold($('#bq').value);
    const f = list.filter((b) => !q || fold(b.name).includes(q));
    $('#bCards').innerHTML = f.length
      ? f.map((b) => `<div class="card bk-card" data-id="${esc(b.id)}" tabindex="0">
          <div class="bk-cover ${b.cover ? 'has' : ''}" data-cover="${esc(b.id)}">${b.cover ? `<img src="${coverUrl(b)}" alt="" loading="lazy" decoding="async">` : ''}${icon('book-open', 'xl')}</div>
          <div class="bk-info"><b class="bk-name" title="${esc(b.name)}">${esc(b.name)}</b>
            <small>${b.pages ? b.pages + ' páginas • ' : ''}${mb(b.size || 0)}</small>
            ${b.lastPage > 1 ? `<small class="bk-cont">${icon('bookmark', 'sm')} Parou na pág. ${b.lastPage}</small>` : ''}</div>
          <div class="bk-acts"><button class="btn small ghost" data-ren="${esc(b.id)}" title="Renomear">${icon('pencil', 'sm')}</button><button class="btn small ghost" data-del="${esc(b.id)}" title="Remover da biblioteca">${icon('trash-2', 'sm')}</button></div></div>`).join('')
      : `<div class="empty" style="grid-column:1/-1">${icon('library', 'xl')}<p>${list.length ? 'Nenhum livro com esse nome.' : 'Nenhum livro ainda. Clique em <b>Adicionar PDF</b> (ou arraste os arquivos para cá) para montar sua biblioteca.'}</p></div>`;
    $$('.bk-card', el).forEach((c) => {
      const b = list.find((x) => x.id === c.dataset.id);
      c.onclick = (e) => !e.target.closest('button') && openReader(el, b);
      c.onkeydown = (e) => e.key === 'Enter' && openReader(el, b);
    });
    $$('[data-ren]', el).forEach((btn) => (btn.onclick = async () => {
      const b = list.find((x) => x.id === btn.dataset.ren);
      const v = await formDialog({ title: 'Renomear livro', fields: [{ key: 'name', label: 'Nome' }], values: { name: b.name } });
      if (!v || !v.name.trim()) return;
      Object.assign(b, await api.patch(b.id, { name: v.name }));
      draw();
    }));
    $$('[data-del]', el).forEach((btn) => (btn.onclick = async () => {
      const b = list.find((x) => x.id === btn.dataset.del);
      if (!(await confirmDialog(`Remover "${b.name}" da biblioteca? O arquivo é apagado da pasta do Dungeon Desk (o original que você enviou continua onde estava).`))) return;
      await api.remove(b.id);
      list.splice(list.indexOf(b), 1);
      draw();
      toast('Livro removido');
    }));
    covers(f);
  };
  const send = async (files) => {
    const pdfs = [...files].filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!pdfs.length) return toast('Escolha arquivos PDF', 'error');
    for (const file of pdfs) {
      const row = document.createElement('div');
      row.className = 'bk-up';
      row.innerHTML = `<span>${icon('file-up', 'sm')} ${esc(file.name)}</span><div class="bk-bar"><i></i></div><small>0%</small>`;
      const upBox = $('#bUp');
      if (upBox) upBox.appendChild(row); // se o Mestre saiu da tela, o envio continua sem a barra
      try {
        const b = await upload(file, (p) => {
          row.querySelector('i').style.width = (p * 100).toFixed(1) + '%';
          row.querySelector('small').textContent = Math.round(p * 100) + '%';
        });
        list.unshift(b);
        row.remove();
        draw();
      } catch (e) {
        row.classList.add('err');
        row.querySelector('small').textContent = e.message;
        setTimeout(() => row.remove(), 6000);
      }
    }
    toast(pdfs.length > 1 ? 'Envio dos livros concluído' : 'Livro adicionado');
  };
  $('#bq').oninput = draw;
  $('#bAdd').onclick = () => $('#bFile').click();
  $('#bFile').onchange = (e) => {
    send(e.target.files);
    e.target.value = '';
  };
  el.ondragover = (e) => {
    if ([...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault();
  };
  el.ondrop = (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    send(e.dataTransfer.files);
  };
  draw();
}

// capas: a primeira página vira uma imagem guardada na pasta dos livros (gerada uma vez só). As que faltam são
// feitas uma por vez, nos momentos livres (sem travar a tela), e também em segundo plano logo depois de abrir o app.
const coverUrl = (b) => `/api/gm/books/${encodeURIComponent(b.id)}/cover?k=${encodeURIComponent(KEY)}`;
const coverJobs = new Map(); // id -> Promise<boolean>
let coverChain = Promise.resolve();
const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 1500 }) : setTimeout(r, 60)));
function makeCover(b) {
  if (coverJobs.has(b.id)) return coverJobs.get(b.id);
  const job = (coverChain = coverChain.then(async () => {
    await idle();
    try {
      const L = await lib();
      const doc = await L.getDocument({ url: `/api/gm/books/${b.id}/file`, httpHeaders: H, disableAutoFetch: true, disableStream: true }).promise;
      const pg = await doc.getPage(1);
      const vp0 = pg.getViewport({ scale: 1 });
      const vp = pg.getViewport({ scale: 240 / vp0.width });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
      if (!b.pages) api.patch(b.id, { pages: doc.numPages }).then((r) => Object.assign(b, r));
      doc.destroy();
      const r = await fetch(`/api/gm/books/${b.id}/cover`, { method: 'PUT', headers: Object.assign({ 'Content-Type': 'image/jpeg' }, H), body: blob });
      if (!r.ok) return false;
      b.cover = true;
      return true;
    } catch {
      return false;
    }
  }));
  coverJobs.set(b.id, job);
  return job;
}
function covers(books) {
  for (const b of books) {
    if (b.cover) continue;
    makeCover(b).then((ok) => {
      const box = ok && document.querySelector(`.bk-cover[data-cover="${CSS.escape(b.id)}"]`);
      if (!box || box.querySelector('img')) return;
      const img = new Image();
      img.alt = '';
      img.onload = () => box.classList.add('has');
      img.src = coverUrl(b);
      box.prepend(img);
    });
  }
}
// pré-carregamento: alguns segundos depois de abrir o app, gera as capas que faltam
let prewarmed = false;
export function prewarmBookCovers(delay = 4000) {
  if (prewarmed) return;
  prewarmed = true;
  setTimeout(async () => {
    for (const b of await api.list()) if (!b.cover) makeCover(b);
  }, delay);
}

// ---------------- Leitor ----------------
async function openReader(el, book) {
  const L = await lib();
  el.ondragover = el.ondrop = null;
  el.innerHTML = `<div class="bk-reader">
    <div class="bk-bar-top">
      <button class="btn small ghost" id="rBack" title="Voltar para a biblioteca">${icon('chevron-left', 'sm')} Livros</button>
      <button class="btn small ghost" id="rSide" title="Sumário, marcadores e resultados da busca">${icon('panel-left', 'sm')}</button>
      <b class="bk-title" title="${esc(book.name)}">${esc(book.name)}</b>
      <span class="spacer"></span>
      <button class="btn small ghost" id="rPrev" title="Página anterior">${icon('chevron-up', 'sm')}</button>
      <input id="rPage" class="bk-page" type="text" inputmode="numeric" value="${book.lastPage || 1}"><span class="muted" id="rTotal">/ …</span>
      <button class="btn small ghost" id="rNext" title="Próxima página">${icon('chevron-down', 'sm')}</button>
      <span class="bk-sep"></span>
      <button class="btn small ghost" id="rOut" title="Diminuir">${icon('zoom-out', 'sm')}</button>
      <select id="rZoom" title="Zoom"><option value="width">Largura</option><option value="page">Página inteira</option><option value="0.75">75%</option><option value="1">100%</option><option value="1.25">125%</option><option value="1.5">150%</option><option value="2">200%</option></select>
      <button class="btn small ghost" id="rIn" title="Aumentar">${icon('zoom-in', 'sm')}</button>
      <span class="bk-sep"></span>
      <button class="btn small ghost" id="rMark" title="Marcar esta página">${icon('bookmark-plus', 'sm')}</button>
      <div class="bk-search">${icon('search', 'sm')}<input id="rQ" type="search" placeholder="Buscar no livro (Ctrl+F)"></div>
    </div>
    <div class="bk-body">
      <aside class="bk-side" id="rAside" hidden>
        <div class="bk-tabs"><button data-tab="toc" class="on">Sumário</button><button data-tab="marks">Marcadores</button><button data-tab="find">Busca</button></div>
        <div class="bk-panel" id="rPanel"></div>
      </aside>
      <div class="bk-pages" id="rPages" tabindex="0"><div class="bk-loading">${icon('book-open', 'xl')}<p>Abrindo o livro…</p></div></div>
    </div></div>`;
  const pagesEl = $('#rPages');
  let doc;
  try {
    doc = await L.getDocument({
      url: `/api/gm/books/${book.id}/file`,
      httpHeaders: H,
      cMapUrl: '/vendor/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/vendor/pdfjs/standard_fonts/',
      rangeChunkSize: 1 << 20,
      disableAutoFetch: true
    }).promise;
  } catch (e) {
    pagesEl.innerHTML = `<div class="bk-loading">${icon('triangle-alert', 'xl')}<p>Não foi possível abrir este PDF.</p><small>${esc(e.message || '')}</small></div>`;
    $('#rBack').onclick = () => library(el);
    return;
  }
  const N = doc.numPages;
  $('#rTotal').textContent = '/ ' + N;
  api.patch(book.id, { pages: N, opened: 1 });
  book.pages = N;

  // tamanho base de cada página (pt). A maioria dos livros tem todas iguais: mede a 1ª e corrige as outras ao renderizar.
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  const sizes = Array.from({ length: N }, () => ({ w: first.width, h: first.height }));
  const state = { zoom: 'width', scale: 1, page: Math.min(N, Math.max(1, book.lastPage || 1)), rendered: new Map(), texts: new Map(), hits: [], q: '', closed: false };
  const DPR = () => Math.min(window.devicePixelRatio || 1, 2);
  const avail = () => ({ w: pagesEl.clientWidth - 64, h: pagesEl.clientHeight - 24 });
  const calcScale = () => {
    if (state.zoom === 'width') return Math.max(0.3, Math.min(4, avail().w / first.width));
    if (state.zoom === 'page') return Math.max(0.2, Math.min(4, Math.min(avail().w / first.width, avail().h / first.height)));
    return Number(state.zoom);
  };

  pagesEl.innerHTML = '';
  const slots = sizes.map((_, i) => {
    const d = document.createElement('div');
    d.className = 'bk-pg';
    d.dataset.n = i + 1;
    d.innerHTML = `<span class="bk-pgnum">${i + 1}</span>`;
    pagesEl.appendChild(d);
    return d;
  });
  const layout = () => {
    state.scale = calcScale();
    pagesEl.style.overflowX = state.zoom === 'width' || state.zoom === 'page' ? 'hidden' : 'auto';
    slots.forEach((d, i) => {
      d.style.width = Math.floor(sizes[i].w * state.scale) + 'px';
      d.style.height = Math.floor(sizes[i].h * state.scale) + 'px';
    });
  };

  // desenha a página n (canvas + camada de texto para selecionar/copiar e destacar a busca)
  async function render(n) {
    const slot = slots[n - 1];
    const key = n + '@' + state.scale;
    if (state.rendered.get(n) === key) return;
    state.rendered.set(n, key);
    const page = await doc.getPage(n);
    if (state.closed || state.rendered.get(n) !== key) return;
    const vp1 = page.getViewport({ scale: 1 });
    if (Math.abs(vp1.width - sizes[n - 1].w) > 1 || Math.abs(vp1.height - sizes[n - 1].h) > 1) {
      sizes[n - 1] = { w: vp1.width, h: vp1.height };
      slot.style.width = Math.floor(vp1.width * state.scale) + 'px';
      slot.style.height = Math.floor(vp1.height * state.scale) + 'px';
    }
    const vp = page.getViewport({ scale: state.scale });
    const canvas = document.createElement('canvas');
    const r = DPR();
    canvas.width = Math.floor(vp.width * r);
    canvas.height = Math.floor(vp.height * r);
    canvas.style.width = Math.floor(vp.width) + 'px';
    canvas.style.height = Math.floor(vp.height) + 'px';
    try {
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, transform: r !== 1 ? [r, 0, 0, r, 0, 0] : null }).promise;
    } catch {
      return;
    }
    if (state.closed || state.rendered.get(n) !== key) return;
    const tl = document.createElement('div');
    tl.className = 'textLayer';
    tl.style.setProperty('--scale-factor', state.scale);
    slot.querySelectorAll('canvas, .textLayer').forEach((x) => x.remove());
    slot.appendChild(canvas);
    slot.appendChild(tl);
    try {
      const tlr = new L.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: vp });
      await tlr.render();
      markHits(n);
    } catch {}
  }
  function unrender(n) {
    if (!state.rendered.has(n)) return;
    state.rendered.delete(n);
    slots[n - 1].querySelectorAll('canvas, .textLayer').forEach((x) => x.remove());
  }
  // só as páginas perto da tela ficam desenhadas (um livro de 300 páginas não pesa)
  const io = new IntersectionObserver((ents) => {
    for (const e of ents) {
      const n = Number(e.target.dataset.n);
      if (e.isIntersecting) render(n);
      else if (Math.abs(n - state.page) > 6) unrender(n);
    }
  }, { root: pagesEl, rootMargin: '1200px 0px' });
  slots.forEach((s) => io.observe(s));

  const curPage = () => {
    const mid = pagesEl.scrollTop + pagesEl.clientHeight * 0.35;
    let lo = 0;
    let hi = N - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (slots[m].offsetTop <= mid) lo = m;
      else hi = m - 1;
    }
    return lo + 1;
  };
  // guarda a página onde o Mestre parou (com folga, para não gravar a cada rolada)
  let saveT = 0;
  const flushPage = () => {
    clearTimeout(saveT);
    saveT = 0;
    if (state.page === book.lastPage) return;
    book.lastPage = state.page;
    api.patch(book.id, { lastPage: state.page });
  };
  const savePage = () => {
    clearTimeout(saveT);
    saveT = setTimeout(flushPage, 800);
  };
  const go = (n, smooth) => {
    n = Math.max(1, Math.min(N, Math.round(n) || 1));
    pagesEl.scrollTo({ top: slots[n - 1].offsetTop - 12, behavior: smooth ? 'smooth' : 'auto' });
    state.page = n;
    $('#rPage').value = n;
  };
  pagesEl.onscroll = () => {
    const n = curPage();
    if (n !== state.page) {
      state.page = n;
      if (document.activeElement !== $('#rPage')) $('#rPage').value = n;
    }
    savePage();
  };
  const rezoom = (z) => {
    if (state.closed) return;
    // nada mudou de verdade (ex.: só a barra de rolagem piscou): não redesenha
    if (String(z) === String(state.zoom) && Math.abs(calcScale() - state.scale) < 0.005 && state.rendered.size) return;
    const keep = state.page;
    const frac = (pagesEl.scrollTop - slots[keep - 1].offsetTop) / (slots[keep - 1].offsetHeight || 1);
    state.zoom = z;
    const sel = $('#rZoom');
    if (![...sel.options].some((o) => o.value === String(z))) {
      const o = document.createElement('option');
      o.value = z;
      o.textContent = Math.round(Number(z) * 100) + '%';
      sel.appendChild(o);
    }
    sel.value = String(z);
    layout();
    state.rendered.clear();
    pagesEl.scrollTop = slots[keep - 1].offsetTop + frac * slots[keep - 1].offsetHeight;
    // as páginas visíveis são redesenhadas; as outras, quando chegarem na tela
    slots.forEach((s, i) => {
      const r = s.getBoundingClientRect();
      const pr = pagesEl.getBoundingClientRect();
      if (r.bottom > pr.top - 1200 && r.top < pr.bottom + 1200) render(i + 1);
      else unrender(i + 1);
    });
  };
  const step = (dir) => {
    const z = state.scale * (dir > 0 ? 1.2 : 1 / 1.2);
    rezoom(String(Math.round(Math.max(0.3, Math.min(4, z)) * 100) / 100));
  };

  layout();
  go(state.page);

  // ---- painel lateral: sumário, marcadores, busca ----
  let tab = 'toc';
  let outline = null;
  const panel = $('#rPanel');
  const destPage = async (dest) => {
    try {
      const d = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
      if (!d) return null;
      return (await doc.getPageIndex(d[0])) + 1;
    } catch {
      return null;
    }
  };
  async function drawPanel() {
    $$('.bk-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'toc') {
      if (outline === null) {
        panel.innerHTML = '<p class="muted bk-pad">Carregando…</p>';
        outline = (await doc.getOutline().catch(() => null)) || [];
      }
      const tree = (items, lvl) => items.map((it, i) => `<div class="bk-toc" style="padding-left:${8 + lvl * 14}px" data-path="${lvl}:${i}">${esc(it.title || '—')}</div>${it.items && it.items.length && lvl < 3 ? tree(it.items, lvl + 1) : ''}`).join('');
      const flat = [];
      const walk = (items, lvl) => items.forEach((it) => {
        flat.push(it);
        if (it.items && lvl < 3) walk(it.items, lvl + 1);
      });
      walk(outline, 0);
      panel.innerHTML = outline.length ? tree(outline, 0) : '<p class="muted bk-pad">Este PDF não tem sumário. Use os marcadores ou a busca.</p>';
      $$('.bk-toc', panel).forEach((d, i) => (d.onclick = async () => {
        const p = await destPage(flat[i].dest);
        if (p) go(p);
        else if (flat[i].url) toast('Esse item do sumário aponta para um site');
      }));
    } else if (tab === 'marks') {
      const marks = (book.bookmarks || []).slice().sort((a, b) => a.page - b.page);
      panel.innerHTML = (marks.length
        ? marks.map((m, i) => `<div class="bk-mark" data-i="${i}"><span class="bk-mp">p. ${m.page}</span><span class="bk-mt">${esc(m.title || 'Página ' + m.page)}</span><button class="btn small ghost" data-x="${i}" title="Apagar marcador">${icon('x', 'sm')}</button></div>`).join('')
        : '<p class="muted bk-pad">Nenhum marcador. Use o botão <b>marcar</b> na barra para guardar a página atual.</p>');
      $$('.bk-mark', panel).forEach((d) => (d.onclick = (e) => {
        const m = marks[Number(d.dataset.i)];
        if (e.target.closest('[data-x]')) {
          book.bookmarks = book.bookmarks.filter((x) => x !== m);
          api.patch(book.id, { bookmarks: book.bookmarks });
          drawPanel();
        } else go(m.page);
      }));
    } else {
      panel.innerHTML = state.q
        ? `<p class="muted bk-pad">${state.searching ? `Buscando… (${state.scanned} de ${N} páginas lidas) ` : ''}${state.hits.length} página(s) com "${esc(state.q)}"</p>` + state.hits.map((h, i) => `<div class="bk-hit" data-i="${i}"><span class="bk-mp">p. ${h.page}</span><span class="bk-mt">${h.snip}</span></div>`).join('')
        : '<p class="muted bk-pad">Digite na caixa de busca e tecle Enter.</p>';
      $$('.bk-hit', panel).forEach((d) => (d.onclick = () => go(state.hits[Number(d.dataset.i)].page)));
    }
  }
  const showSide = (open) => {
    $('#rAside').hidden = !open;
    $('#rSide').classList.toggle('on', open);
    rezoom(state.zoom);
    if (open) drawPanel();
  };
  $$('.bk-tabs button').forEach((b) => (b.onclick = () => {
    tab = b.dataset.tab;
    drawPanel();
  }));

  // ---- busca no texto do livro (sem acentos e sem diferença de maiúsculas) ----
  const pageText = async (n) => {
    if (!state.texts.has(n)) {
      const p = await doc.getPage(n);
      const tc = await p.getTextContent();
      state.texts.set(n, tc.items.map((it) => it.str + (it.hasEOL ? '\n' : '')).join(''));
    }
    return state.texts.get(n);
  };
  let searchId = 0;
  async function search(q) {
    const id = ++searchId;
    state.q = q.trim();
    state.hits = [];
    slots.forEach((_, i) => markHits(i + 1));
    if (!state.q) return drawPanel();
    tab = 'find';
    if ($('#rAside').hidden) showSide(true);
    const fq = fold(state.q);
    state.searching = true;
    state.scanned = 0;
    let autoPage = state.page; // página para onde a busca levou (se o Mestre rolar, não mexe mais)
    drawPanel();
    let last = Date.now();
    const found = new Map();
    let next = 1;
    // lê o texto de várias páginas ao mesmo tempo; os resultados saem em ordem de página
    const worker = async () => {
      while (next <= N) {
        const n = next++;
        if (id !== searchId || state.closed) return;
        const t = await pageText(n);
        state.scanned++;
        const at = fold(t).indexOf(fq);
        if (Date.now() - last > 400) {
          last = Date.now();
          drawPanel();
        }
        if (at < 0) continue;
        const a = Math.max(0, at - 40);
        const snip = esc(t.slice(a, at).replace(/\s+/g, ' ')) + '<mark>' + esc(t.slice(at, at + state.q.length)) + '</mark>' + esc(t.slice(at + state.q.length, at + state.q.length + 60).replace(/\s+/g, ' '));
        found.set(n, { page: n, snip: (a > 0 ? '…' : '') + snip + '…' });
        if (id !== searchId) return;
        state.hits = [...found.values()].sort((x, y) => x.page - y.page);
        markHits(n);
        if (found.size === 1) {
          go(n);
          autoPage = n;
        }
        if (Date.now() - last > 300) {
          last = Date.now();
          drawPanel();
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (id !== searchId || state.closed) return;
    if (state.hits.length && state.page === autoPage && autoPage !== state.hits[0].page) go(state.hits[0].page);
    state.searching = false;
    drawPanel();
    if (!state.hits.length) toast('Nada encontrado no livro', 'error');
  }
  // destaca os trechos da camada de texto que contêm o termo buscado
  function markHits(n) {
    const tl = slots[n - 1].querySelector('.textLayer');
    if (!tl) return;
    const fq = state.q ? fold(state.q) : '';
    tl.querySelectorAll('span').forEach((s) => s.classList.toggle('bk-hl', !!fq && fold(s.textContent).includes(fq)));
  }

  // ---- controles ----
  $('#rBack').onclick = () => library(el);
  $('#rSide').onclick = () => showSide($('#rAside').hidden);
  $('#rPrev').onclick = () => go(state.page - 1);
  $('#rNext').onclick = () => go(state.page + 1);
  $('#rPage').onkeydown = (e) => {
    if (e.key === 'Enter') {
      go(parseInt(e.target.value, 10));
      pagesEl.focus();
    }
  };
  $('#rPage').onblur = (e) => (e.target.value = state.page);
  $('#rZoom').onchange = (e) => rezoom(e.target.value);
  $('#rIn').onclick = () => step(1);
  $('#rOut').onclick = () => step(-1);
  $('#rQ').onkeydown = (e) => {
    if (e.key === 'Enter') {
      if (state.q && fold(e.target.value.trim()) === fold(state.q) && state.hits.length) {
        // Enter de novo: vai para o próximo resultado
        const nx = state.hits.find((h) => h.page > state.page) || state.hits[0];
        go(nx.page);
      } else search(e.target.value);
    }
    if (e.key === 'Escape') {
      e.target.value = '';
      search('');
    }
  };
  $('#rQ').onsearch = (e) => !e.target.value && search('');
  $('#rMark').onclick = async () => {
    const n = state.page;
    const v = await formDialog({ title: `Marcar a página ${n}`, fields: [{ key: 'title', label: 'Nome do marcador', placeholder: 'Ex.: Tabela de tesouros' }], values: { title: '' }, submitLabel: 'Marcar' });
    if (!v) return;
    book.bookmarks = [...(book.bookmarks || []), { page: n, title: (v.title || '').trim() || 'Página ' + n }];
    api.patch(book.id, { bookmarks: book.bookmarks });
    toast('Página marcada');
    tab = 'marks';
    if ($('#rAside').hidden) showSide(true);
    else drawPanel();
  };
  const onKey = (e) => {
    if (!document.body.contains(pagesEl)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      $('#rQ').focus();
      $('#rQ').select();
      return;
    }
    if (e.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    if (e.key === 'ArrowRight' || (e.key === 'PageDown' && state.zoom === 'page')) {
      e.preventDefault();
      go(state.page + 1);
    } else if (e.key === 'ArrowLeft' || (e.key === 'PageUp' && state.zoom === 'page')) {
      e.preventDefault();
      go(state.page - 1);
    } else if (e.key === 'Home' && e.ctrlKey) go(1);
    else if (e.key === 'End' && e.ctrlKey) go(N);
    else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      step(1);
    } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
      e.preventDefault();
      step(-1);
    }
  };
  document.addEventListener('keydown', onKey);
  // Ctrl + roda do mouse = zoom
  pagesEl.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    step(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  let rsT = 0;
  let lastW = pagesEl.clientWidth;
  let lastH = pagesEl.clientHeight;
  const ro = new ResizeObserver(() => {
    const w = pagesEl.clientWidth;
    const h = pagesEl.clientHeight;
    const changed = Math.abs(w - lastW) > 20 || (state.zoom === 'page' && Math.abs(h - lastH) > 20);
    if (!changed) return;
    lastW = w;
    lastH = h;
    clearTimeout(rsT);
    rsT = setTimeout(() => (state.zoom === 'width' || state.zoom === 'page') && rezoom(state.zoom), 150);
  });
  ro.observe(pagesEl);
  pagesEl.focus();

  reader = {
    close() {
      state.closed = true;
      searchId++;
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('keydown', onKey);
      flushPage();
      clearTimeout(rsT);
      doc.destroy();
      reader = null;
    },
    go,
    state
  };
  // fecha o leitor quando a tela muda (o conteúdo de #view é trocado)
  const mo = new MutationObserver(() => {
    if (!document.body.contains(pagesEl)) {
      mo.disconnect();
      if (reader && reader.state === state) reader.close();
    }
  });
  mo.observe(el, { childList: true });
}
