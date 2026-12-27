import { labelEditor } from './labels.js';
// Utilitários de interface compartilhados.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Ícone do sprite (public/shared/icons.svg, gerado por scripts/build-assets.js).
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" aria-hidden="true"><use href="/shared/icons.svg#i-${name}"></use></svg>`;
}

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Markdown mínimo para anotações: **negrito**, *itálico*, # títulos, - listas, quebras de linha.
export function md(text) {
  const lines = esc(text).split(/\r?\n/);
  let out = '';
  let inList = false;
  for (const raw of lines) {
    let l = raw.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
    const h = /^(#{1,3})\s+(.*)$/.exec(l);
    const li = /^\s*[-•]\s+(.*)$/.exec(l);
    if (li) {
      if (!inList) out += '<ul>';
      inList = true;
      out += '<li>' + li[1] + '</li>';
      continue;
    }
    if (inList) {
      out += '</ul>';
      inList = false;
    }
    if (h) out += `<h${h[1].length + 2}>${h[2]}</h${h[1].length + 2}>`;
    else if (l.trim() === '') out += '<br>';
    else out += '<p>' + l + '</p>';
  }
  if (inList) out += '</ul>';
  return out;
}

// Avatar do personagem: arte do perfil (se houver) ou iniciais sobre a cor do token.
export function avatarHTML(c, cls = 'av', extra = '') {
  const col = esc((c && c.color) || '#888');
  if (c && c.portrait) return `<span class="${cls} has-img" style="background:${col} url('${esc(c.portrait)}') center/cover no-repeat">${extra}</span>`;
  return `<span class="${cls}" style="background:${col}">${esc(initials((c && c.name) || '?'))}${extra}</span>`;
}

// Recorta a imagem em quadrado (centro) e reduz para `size` px, devolvendo um dataURL leve.
export function squareImage(file, size = 256) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      let out = cv.toDataURL('image/webp', 0.86);
      if (!out.startsWith('data:image/webp')) out = cv.toDataURL('image/png');
      resolve(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível ler a imagem'));
    };
    img.src = url;
  });
}

export function initials(name) {
  return String(name || '?')
    .replace(/[()[\]{}"'“”]/g, ' ') // "Ylva (Lobo)" → YL, não "Y("
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

export function mod(score) {
  const m = Math.floor((Number(score) - 10) / 2);
  return (m >= 0 ? '+' : '') + m;
}

export function toast(msg, kind = '', ms = 2800) {
  let host = document.getElementById('toasts');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toasts';
    document.body.appendChild(host);
  }
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  host.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 500);
}

export function timeStr(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// Modal genérico baseado em <dialog>. fields: [{key,label,type,options,rows,placeholder}]
export function formDialog({ title, fields, values = {}, submitLabel = 'Salvar', extraButtons = [] }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal';
    const imgState = {};
    const nbState = {};
    const lblEd = {};
    const fieldHTML = (f) => {
        const v = values[f.key] == null ? (f.default == null ? '' : f.default) : values[f.key];
        const id = 'f_' + f.key;
        let input;
        if (f.type === 'textarea') input = `<textarea id="${id}" rows="${f.rows || 5}" placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>`;
        else if (f.type === 'select') input = `<select id="${id}">${f.options.map((o) => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`; }).join('')}</select>`;
        else if (f.type === 'checkbox') input = `<input id="${id}" type="checkbox" ${v ? 'checked' : ''}>`;
        else if (f.type === 'color') {
          // paleta de cores clicáveis + seletor de cor livre (o valor fica no input escondido)
          const cur = String(v || (f.options && f.options[0] && f.options[0][0]) || '#888888');
          const opts = (f.options || []).map((o) => (Array.isArray(o) ? o : [o, o]));
          const known = opts.some(([c]) => c.toLowerCase() === cur.toLowerCase());
          input = `<div class="color-field"><input type="hidden" id="${id}" value="${esc(cur)}">${opts.map(([c, n]) => `<button type="button" class="cf-sw ${c.toLowerCase() === cur.toLowerCase() ? 'on' : ''}" data-c="${esc(c)}" title="${esc(n)}" style="background:${esc(c)}"></button>`).join('')}
            <label class="cf-custom ${known ? '' : 'on'}" title="Escolher outra cor"><input type="color" value="${esc(/^#[0-9a-f]{6}$/i.test(cur) ? cur : '#888888')}"><span>Outra</span></label></div>`;
        }
        else if (f.type === 'checks') {
          // várias opções marcáveis: options [[valor, rótulo, detalhe]]; valor salvo = lista dos marcados
          const sel = new Set(Array.isArray(v) ? v : []);
          input = `<div class="checks-field" id="${id}">${(f.options || []).length ? f.options.map(([val, lab, sub]) => `<label class="chk-opt"><input type="checkbox" value="${esc(val)}" ${sel.has(val) ? 'checked' : ''}><span><b>${esc(lab)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></label>`).join('') : `<small class="muted">${esc(f.empty || 'Nada para escolher.')}</small>`}</div>`;
        }
        else if (f.type === 'noteblocks') {
          nbState[f.key] = JSON.parse(JSON.stringify(Array.isArray(v) ? v : []));
          input = `<div class="nbf" id="${id}"><div class="nbf-list"></div><button type="button" class="btn small nbf-add">${icon('plus', 'sm')} Novo bloco</button>${f.hint ? `<small class="muted">${esc(f.hint)}</small>` : ''}</div>`;
        }
        else if (f.type === 'labels') input = `<div class="lbl-field" id="${id}"></div>${f.hint ? `<small class="muted">${esc(f.hint)}</small>` : ''}`;
        else if (f.type === 'images') {
          imgState[f.key] = JSON.parse(JSON.stringify(Array.isArray(v) ? v : []));
          input = `<div class="img-field" id="${id}"><div class="img-list"></div>
            <label class="btn small primary img-up">${icon('image-up', 'sm')} Enviar imagens<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden></label>
            <small class="muted">${esc(f.hint || 'Essas imagens (ilustrações ou mapas) podem ser usadas como cenário em Encontros.')}</small></div>`;
        }
        else input = `<input id="${id}" type="${f.type || 'text'}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}" ${f.step ? `step="${f.step}"` : ''}>`;
        const tag = f.type === 'images' || f.type === 'checks' || f.type === 'noteblocks' || f.type === 'labels' ? 'div' : 'label';
        return `<${tag} class="field ${f.wide ? 'wide' : ''} ${f.type === 'checkbox' ? 'check' : ''}"><span>${esc(f.label)}</span>${input}</${tag}>`;
    };
    // campos com "tab" viram abas no formulário
    const tabs = [...new Set(fields.map((f) => f.tab).filter(Boolean))];
    const body = tabs.length
      ? `<div class="form-tabs">${tabs.map((tb, i) => `<button type="button" class="form-tab ${i ? '' : 'on'}" data-ftab="${i}">${esc(tb)}</button>`).join('')}</div>` +
        tabs.map((tb, i) => `<div class="form-grid" data-fpane="${i}" ${i ? 'hidden' : ''}>${fields.filter((f) => (f.tab || tabs[0]) === tb).map(fieldHTML).join('')}</div>`).join('')
      : `<div class="form-grid">${fields.map(fieldHTML).join('')}</div>`;
    dlg.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${body}
      <div class="modal-actions">${extraButtons.map((b, i) => `<button type="button" class="btn ${b.cls || ''}" data-extra="${i}">${esc(b.label)}</button>`).join('')}
      <span class="spacer"></span><button type="button" class="btn ghost" data-cancel>Cancelar</button><button class="btn primary" value="ok">${esc(submitLabel)}</button></div></form>`;
    document.body.appendChild(dlg);
    const collect = () => {
      const out = Object.assign({}, values);
      for (const f of fields) {
        const elx = dlg.querySelector('#' + CSS.escape('f_' + f.key));
        if (f.type === 'images') out[f.key] = imgState[f.key];
        else if (f.type === 'labels') out[f.key] = lblEd[f.key] ? lblEd[f.key].get() : values[f.key] || [];
        else if (f.type === 'noteblocks') out[f.key] = nbState[f.key].filter((n) => (n.title || '').trim() || (n.text || '').trim());
        else if (f.type === 'checkbox') out[f.key] = elx.checked;
        else if (f.type === 'checks') out[f.key] = [...elx.querySelectorAll('input:checked')].map((x) => x.value);
        else if (f.type === 'number') out[f.key] = elx.value === '' ? null : Number(elx.value);
        else if (f.type === 'file') out[f.key] = (elx.files && elx.files[0]) || null;
        else out[f.key] = elx.value;
      }
      return out;
    };
    const finish = (val) => {
      dlg.close();
      dlg.remove();
      resolve(val);
    };
    // abas do formulário
    dlg.querySelectorAll('[data-ftab]').forEach((b) => (b.onclick = () => {
      dlg.querySelectorAll('[data-ftab]').forEach((x) => x.classList.toggle('on', x === b));
      dlg.querySelectorAll('[data-fpane]').forEach((p) => (p.hidden = p.dataset.fpane !== b.dataset.ftab));
    }));
    // Blocos de anotação: título + texto, adicionar/remover
    // etiquetas coloridas (NPCs): chips + campo com sugestões
    for (const f of fields.filter((x) => x.type === 'labels')) lblEd[f.key] = labelEditor(dlg.querySelector('#' + CSS.escape('f_' + f.key)), { value: values[f.key] || [], suggest: f.suggest || [] });
    for (const f of fields.filter((x) => x.type === 'noteblocks')) {
      const box = dlg.querySelector('#' + CSS.escape('f_' + f.key));
      const list = box.querySelector('.nbf-list');
      const arr = () => nbState[f.key];
      const draw = (focus) => {
        list.innerHTML = arr().length
          ? arr().map((n, i) => `<div class="nbf-item"><div class="nbf-top"><input value="${esc(n.title || '')}" placeholder="Título do bloco (ex.: NPCs da cena, Pistas, Loot)" data-nt="${i}"><button type="button" class="btn small icon ghost" data-nd="${i}" title="Remover bloco">${icon('trash-2', 'sm')}</button></div>
              <textarea rows="3" placeholder="Texto do bloco" data-nx="${i}">${esc(n.text || '')}</textarea></div>`).join('')
          : '<p class="muted small" style="margin:0">Nenhum bloco ainda.</p>';
        list.querySelectorAll('[data-nt]').forEach((i) => (i.oninput = () => (arr()[i.dataset.nt].title = i.value)));
        list.querySelectorAll('[data-nx]').forEach((i) => (i.oninput = () => (arr()[i.dataset.nx].text = i.value)));
        list.querySelectorAll('[data-nd]').forEach((b) => (b.onclick = () => {
          arr().splice(Number(b.dataset.nd), 1);
          draw();
        }));
        if (focus != null) list.querySelector(`[data-nt="${focus}"]`)?.focus();
      };
      box.querySelector('.nbf-add').onclick = () => {
        arr().push({ id: Math.random().toString(36).slice(2, 9), title: '', text: '' });
        draw(arr().length - 1);
      };
      draw();
    }
    // Campos de cor: clicar numa amostra ou escolher uma cor livre
    dlg.querySelectorAll('.color-field').forEach((box) => {
      const hid = box.querySelector('input[type=hidden]');
      const pick = box.querySelector('input[type=color]');
      const mark = (c) => {
        hid.value = c;
        box.querySelectorAll('.cf-sw').forEach((s) => s.classList.toggle('on', s.dataset.c.toLowerCase() === c.toLowerCase()));
        box.querySelector('.cf-custom').classList.toggle('on', ![...box.querySelectorAll('.cf-sw')].some((s) => s.dataset.c.toLowerCase() === c.toLowerCase()));
      };
      box.querySelectorAll('.cf-sw').forEach((s) => (s.onclick = () => mark(s.dataset.c)));
      pick.oninput = () => mark(pick.value);
    });
    // Campos de imagens: lista com miniatura, título, marcação "Mapa" e remoção; envio pelo f.upload(dataUrl) → url
    for (const f of fields.filter((x) => x.type === 'images')) {
      const box = dlg.querySelector('#' + CSS.escape('f_' + f.key));
      const list = box.querySelector('.img-list');
      const draw = () => {
        const arr = imgState[f.key];
        list.innerHTML = arr.length
          ? arr.map((im, i) => `<div class="img-item"><span class="img-thumb" style="background-image:url('${esc(im.url)}')"></span>
              ${f.token && i === 0 ? `<span class="img-tok" title="Como fica o token na mesa"><span style="background-image:url('${esc(im.token || im.url)}')"></span></span>` : ''}
              <input value="${esc(im.name || '')}" placeholder="Título" data-iname="${i}">
              ${f.token && i === 0 ? `<button type="button" class="btn small ghost" data-itok title="Escolher a parte da imagem que aparece no token">${icon('crop', 'sm')} Ajustar token</button>` : ''}
              <button type="button" class="btn small icon ghost" data-idel="${i}" title="Remover">${icon('x', 'sm')}</button></div>`).join('')
          : '<p class="muted small" style="margin:0">Nenhuma imagem ainda.</p>';
        list.querySelectorAll('[data-iname]').forEach((i) => (i.oninput = () => (arr[i.dataset.iname].name = i.value)));
        list.querySelectorAll('[data-idel]').forEach((b) => (b.onclick = () => {
          arr.splice(Number(b.dataset.idel), 1);
          draw();
        }));
        const tb = list.querySelector('[data-itok]');
        if (tb) tb.onclick = () => cropToken(arr[0]);
      };
      // recorte da imagem para o token (a imagem original fica inteira para mostrar aos jogadores)
      const cropToken = async (im) => {
        if (!im || !f.upload) return;
        try {
          const { cropImage } = await import('./crop.js');
          const data = await cropImage(im.url, { size: 320 });
          if (!data) return;
          im.token = await f.upload(data);
          draw();
        } catch (err) {
          toast(err.message || 'Falha ao recortar a imagem', 'error');
        }
      };
      box.querySelector('input[type=file]').onchange = async (e) => {
        const files = [...e.target.files];
        e.target.value = '';
        if (!files.length || !f.upload) return;
        const up = box.querySelector('.img-up');
        up.classList.add('busy');
        try {
          for (const file of files) {
            const dataUrl = await new Promise((res, rej) => {
              const r = new FileReader();
              r.onload = () => res(r.result);
              r.onerror = rej;
              r.readAsDataURL(file);
            });
            const url = await f.upload(dataUrl);
            imgState[f.key].push({ id: Math.random().toString(36).slice(2, 10), url, name: file.name.replace(/\.[^.]+$/, '') });
            draw();
            // a primeira imagem vira o token: abre o corte na hora
            if (f.token && imgState[f.key].length === 1) await cropToken(imgState[f.key][0]);
          }
        } catch (err) {
          toast(err.message || 'Falha ao enviar imagem', 'error');
        }
        up.classList.remove('busy');
      };
      draw();
    }
    dlg.querySelector('[data-cancel]').onclick = () => finish(null);
    dlg.querySelectorAll('[data-extra]').forEach((b) => (b.onclick = () => finish({ __action: extraButtons[b.dataset.extra].action, values: collect() })));
    dlg.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      finish(collect());
    };
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      finish(null);
    });
    dlg.showModal();
    const first = dlg.querySelector('input,textarea,select');
    if (first) first.focus();
  });
}

export function confirmDialog(text) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal small';
    dlg.innerHTML = `<form method="dialog"><p>${esc(text)}</p><div class="modal-actions"><span class="spacer"></span><button type="button" class="btn ghost" value="no">Cancelar</button><button type="button" class="btn danger" value="yes">Confirmar</button></div></form>`;
    document.body.appendChild(dlg);
    // responde no próprio clique (o evento "close" do <dialog> pode chegar atrasado)
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      try {
        dlg.close();
      } catch {}
      dlg.remove();
      resolve(ok);
    };
    dlg.querySelectorAll('button').forEach((b) => (b.onclick = () => finish(b.value === 'yes')));
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      finish(false);
    });
    dlg.addEventListener('close', () => finish(dlg.returnValue === 'yes'));
    dlg.showModal();
  });
}
