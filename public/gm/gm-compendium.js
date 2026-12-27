// Compêndio: bestiário e magias (SRD + conteúdo importado + criações do Mestre).
import { themeOf } from '/shared/phase-themes.js';
import { findSpells, isCastingEntry } from './spell-links.js';
import { cropImage } from '/shared/crop.js';
import { $, $$, esc, md, mod, toast, formDialog, confirmDialog, icon } from '/shared/util.js';
import { ctx } from './gm.js';
import { rollText, rollHTML, rollBonus, rollList, sheetHideBtn } from '/shared/rollify.js';
import { iconUrl } from '/shared/creature-icons.js';
import { enSlug } from '/shared/monster-names-en.js';
import { addToCombat, monsterCombatants } from './gm-combat.js';
import { editMonsterPhase, mergePhase } from './gm-phase.js';

const CR_XP = { '0': 10, '1/8': 25, '1/4': 50, '1/2': 100, '1': 200, '2': 450, '3': 700, '4': 1100, '5': 1800, '6': 2300, '7': 2900, '8': 3900, '9': 5000, '10': 5900, '11': 7200, '12': 8400, '13': 10000, '14': 11500, '15': 13000, '16': 15000, '17': 18000, '18': 20000, '19': 22000, '20': 25000, '21': 33000, '22': 41000, '23': 50000, '24': 62000, '25': 75000, '26': 90000, '27': 105000, '28': 120000, '29': 135000, '30': 155000 };
const crNum = (cr) => {
  const [a, b] = String(cr).split('/');
  return b ? Number(a) / Number(b) || 0 : Number(a) || 0;
};
const ABIL = ['FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR'];

export const allMonsters = () => [...(ctx.customMonsters || []), ...ctx.srd.monsters];

// Imagem do token de uma criatura: a enviada na ficha > a importada em lote > o ícone pelo tipo/nome
// tamanho da criatura em quadrados do mapa (Grande ocupa 2×2, Enorme 3×3...)
const SIZE_SQ = { Miúdo: 0.5, Pequeno: 1, Médio: 1, Grande: 2, Enorme: 3, Imenso: 4 };
export const monsterSize = (m) => SIZE_SQ[m && m.size] || 1;

export function monsterArt(m) {
  if (!m) return { url: null, clearBg: false, kind: 'none' };
  const own = (m.images || [])[0];
  if (own) return { url: own.token || own.url, clearBg: !!m.tokenClearBg, kind: 'custom' };
  const imp = (ctx.monsterArt || []).find((a) => a.id === m.id);
  if (imp && imp.url) return { url: imp.url, clearBg: !!imp.clearBg, kind: 'imported' };
  return { url: iconUrl(m), clearBg: false, kind: 'icon' };
}
export const allSpells = () => [...(ctx.customSpells || []), ...ctx.srd.spells];

export function parseEntries(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^([^.:]{1,60})[.:]\s*(.*)$/.exec(l);
      return m ? { name: m[1], desc: m[2] } : { name: '', desc: l };
    });
}
export const entriesText = (arr) => (arr || []).map((e) => (e.name ? `${e.name}. ${e.desc}` : e.desc)).join('\n');

// Texto de traço/ação com as magias citadas viradas em links (passar o mouse mostra a magia; clicar abre em Magias).
// As magias são marcadas antes das rolagens com marcadores que o rollText não mexe, e trocadas por links depois.
function spellText(e, label) {
  const d = String(e.desc || '');
  const found = findSpells(d, allSpells(), { casting: isCastingEntry(e) });
  if (!found.length) return rollText(esc(d), label);
  let s = '';
  let last = 0;
  found.forEach((f, i) => {
    s += esc(d.slice(last, f.a)) + '\u0001' + i.toString(36) + '\u0002' + esc(d.slice(f.a, f.b)) + '\u0003';
    last = f.b;
  });
  s += esc(d.slice(last));
  return rollText(s, label).replace(/\u0001([0-9a-z]+)\u0002([^\u0003]*)\u0003/g, (_, k, txt) => {
    const sp = found[parseInt(k, 36)].s;
    return `<a class="spell-ref" data-spell="${esc(sp.id)}" tabindex="0">${txt}</a>`;
  });
}

export function statblockHTML(m) {
  // ataques, dados e bônus viram botões que rolam (clique, Shift = oculta, Ctrl/Alt = vantagem/desvantagem)
  const N = m.name || 'Criatura';
  const sec = (title, arr) => (arr && arr.length ? `${title ? `<h4>${title}</h4>` : ''}${arr.map((e) => `<p>${e.name ? `<b><i>${esc(e.name)}.</i></b> ` : ''}${spellText(e, e.name ? `${N}: ${e.name}` : N)}</p>`).join('')}` : '');
  const ab = m.abilities || [10, 10, 10, 10, 10, 10];
  const dexMod = Math.floor(((ab[1] || 10) - 10) / 2);
  return `<div class="statblock">${sheetHideBtn()}
    ${(() => {
      const a = monsterArt(m);
      return a.kind === 'custom' || a.kind === 'imported' ? `<img class="sb-img" src="${esc(a.url)}" alt="${esc(m.name)}">` : a.kind === 'icon' ? `<span class="sb-icon" title="Ícone do token (game-icons.net, CC BY 3.0)"><img src="${esc(a.url)}" alt=""></span>` : '';
    })()}
    <h3>${esc(m.name)}</h3><div class="it">${esc([m.type, m.size].filter(Boolean).join(' '))}${m.alignment ? ', ' + esc(m.alignment) : ''}</div><hr>
    <p><b>Classe de Armadura</b> ${m.ac ?? '–'}${m.acNote ? ` (${esc(m.acNote)})` : ''}</p>
    <p><b>Pontos de Vida</b> ${m.hp ?? '–'}${m.hpDice ? ` (${rollText(esc(m.hpDice), `${N}: pontos de vida`, '')})` : ''}</p>
    <p><b>Deslocamento</b> ${esc(m.speed || '–')} <span class="sb-init"><b>Iniciativa</b> ${rollBonus(String(dexMod), `${N}: iniciativa`, (dexMod >= 0 ? '+' : '') + dexMod)}</span></p><hr>
    <div class="abil">${ABIL.map((a, i) => `<div><b>${a}</b>${ab[i]} (${rollBonus(mod(ab[i]), `${N}: teste de ${a}`)})</div>`).join('')}</div><hr>
    ${m.saves ? `<p><b>Salvaguardas</b> ${rollList(m.saves, `${N}: resistência`)}</p>` : ''}${m.skills ? `<p><b>Perícias</b> ${rollList(m.skills, N)}</p>` : ''}
    ${m.vulnerabilities ? `<p><b>Vulnerabilidades a dano</b> ${esc(m.vulnerabilities)}</p>` : ''}${m.resistances ? `<p><b>Resistências a dano</b> ${esc(m.resistances)}</p>` : ''}
    ${m.immunities ? `<p><b>Imunidades a dano</b> ${esc(m.immunities)}</p>` : ''}${m.condImmunities ? `<p><b>Imunidades a condição</b> ${esc(m.condImmunities)}</p>` : ''}
    ${m.senses ? `<p><b>Sentidos</b> ${esc(m.senses)}</p>` : ''}${m.languages ? `<p><b>Idiomas</b> ${esc(m.languages)}</p>` : ''}
    <p><b>Nível de Desafio</b> ${esc(m.cr ?? '–')} (${m.xp ?? CR_XP[m.cr] ?? 0} XP)</p><hr>
    ${sec('', m.traits)}${sec('Ações', m.actions)}${sec('Reações', m.reactions)}${sec('Ações Lendárias', m.legendary)}
    ${m.notes ? `<h4>Notas</h4><div>${rollHTML(md(m.notes), N)}</div>` : ''}
    ${m.phase2 && m.phase2.on !== false ? phaseHTML(m, sec) : ''}
    <p class="src">${m.builtin && m.source ? 'Fonte: ' + esc(m.source) + (m.srd ? ' (CC-BY-4.0)' : '') : m.srd ? 'Fonte: SRD 5.1 (CC-BY-4.0)' : 'Criatura personalizada'}</p>
  </div>`;
}

// segunda forma dentro da ficha da criatura: só o que muda
function phaseHTML(m, sec) {
  const p = m.phase2;
  const s = mergePhase(m, p);
  const line = (k, label) => (p[k] !== undefined ? `<p><b>${label}</b> ${esc(p[k] || 'nenhuma')}</p>` : '');
  return `<div class="sb-phase">${p.img ? `<img src="${esc(p.img)}" alt="">` : ''}<h4>Segunda fase${p.name ? `: ${esc(p.name)}` : ''}</h4>
    <p class="sbp-how">Volta com esta ficha ao cair a 0 pontos de vida. Efeito: ${esc(themeOf(p.fx).name)}.</p>
    <p><b>Pontos de Vida</b> ${esc(s.hp ?? '–')} <b>CA</b> ${esc(s.ac ?? '–')} <b>Deslocamento</b> ${esc(s.speed || '–')}${p.size ? ` <b>Tamanho</b> ${esc(p.size)}` : ''}</p>
    ${p.abilities ? `<div class="abil">${ABIL.map((a, i) => `<div><b>${a}</b>${p.abilities[i]} (${rollBonus(mod(p.abilities[i]), `${s.name}: teste de ${a}`)})</div>`).join('')}</div>` : ''}
    ${line('saves', 'Salvaguardas')}${line('vulnerabilities', 'Vulnerabilidades a dano')}${line('resistances', 'Resistências a dano')}${line('immunities', 'Imunidades a dano')}${line('condImmunities', 'Imunidades a condição')}
    ${p.traits ? sec('Traços', p.traits) : ''}${p.actions ? sec('Ações', p.actions) : ''}${p.reactions ? sec('Reações', p.reactions) : ''}${p.legendary ? sec('Ações Lendárias', p.legendary) : ''}</div>`;
}

const MON_FIELDS = [
  { key: 'name', label: 'Nome', wide: true },
  { key: 'images', label: 'Imagem da criatura (a primeira aparece na ficha e vira o token)', type: 'images', token: true, wide: true, hint: 'Um PNG recortado com “fundo transparente” deixa o token só com a criatura.', upload: async (dataUrl) => (await ctx.api.upload(dataUrl)).url },
  { key: 'tokenClearBg', label: 'Token com fundo transparente (só a imagem)', type: 'checkbox' },
  { key: 'size', label: 'Tamanho', type: 'select', options: ['Miúdo', 'Pequeno', 'Médio', 'Grande', 'Enorme', 'Imenso'], default: 'Médio' },
  { key: 'type', label: 'Tipo' },
  { key: 'alignment', label: 'Alinhamento' },
  { key: 'cr', label: 'Nível de desafio (ex.: 1/4, 3)', default: '1' },
  { key: 'ac', label: 'CA', type: 'number', default: 12 },
  { key: 'acNote', label: 'Origem da CA' },
  { key: 'hp', label: 'PV médio', type: 'number', default: 10 },
  { key: 'hpDice', label: 'Dados de vida (ex.: 3d8+3)' },
  { key: 'speed', label: 'Deslocamento', default: '9 m', wide: true },
  ...ABIL.map((a, i) => ({ key: 'ab' + i, label: a, type: 'number', default: 10 })),
  { key: 'saves', label: 'Salvaguardas' }, { key: 'skills', label: 'Perícias' },
  { key: 'senses', label: 'Sentidos' }, { key: 'languages', label: 'Idiomas' },
  { key: 'traitsText', label: 'Traços (um por linha: "Nome. descrição")', type: 'textarea', wide: true, rows: 3 },
  { key: 'actionsText', label: 'Ações (um por linha)', type: 'textarea', wide: true, rows: 4 },
  { key: 'reactionsText', label: 'Reações', type: 'textarea', wide: true, rows: 2 },
  { key: 'legendaryText', label: 'Ações lendárias', type: 'textarea', wide: true, rows: 2 },
  { key: 'notes', label: 'Notas', type: 'textarea', wide: true, rows: 2 }
];

export async function editMonster(src) {
  const values = Object.assign({}, src || {});
  (values.abilities || [10, 10, 10, 10, 10, 10]).forEach((v, i) => (values['ab' + i] = v));
  values.traitsText = entriesText(values.traits);
  values.actionsText = entriesText(values.actions);
  values.reactionsText = entriesText(values.reactions);
  values.legendaryText = entriesText(values.legendary);
  if (values.srd || values.builtin) {
    delete values.id;
    delete values.srd;
    delete values.builtin;
    values.source = 'Personalizado';
    values.name += ' (variante)';
  }
  const v = await formDialog({ title: values.id ? 'Editar criatura' : 'Nova criatura', fields: MON_FIELDS, values });
  if (!v || !v.name) return null;
  const out = {
    id: v.id, name: v.name, size: v.size, type: v.type, alignment: v.alignment, cr: v.cr, xp: CR_XP[v.cr] || 0, ac: v.ac, acNote: v.acNote, hp: v.hp, hpDice: v.hpDice, speed: v.speed,
    abilities: ABIL.map((_, i) => Number(v['ab' + i]) || 10), saves: v.saves, skills: v.skills, senses: v.senses, languages: v.languages,
    traits: parseEntries(v.traitsText), actions: parseEntries(v.actionsText), reactions: parseEntries(v.reactionsText), legendary: parseEntries(v.legendaryText), notes: v.notes, source: v.source || 'Personalizado',
    images: Array.isArray(v.images) ? v.images : [], tokenClearBg: !!v.tokenClearBg
  };
  // o que o formulário não mostra vai junto (senão a variante perderia as defesas e a segunda fase)
  for (const k of ['resistances', 'immunities', 'vulnerabilities', 'condImmunities', 'phase2']) if (src && src[k] !== undefined) out[k] = src[k];
  const saved = await ctx.api.save('monsters', out);
  ctx.customMonsters = await ctx.api.list('monsters');
  return saved;
}

// ---------- Importar imagens em lote (as imagens ficam só neste computador) ----------
const normName = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\.[a-z0-9]{2,5}$/, '').replace(/[^a-z0-9]+/g, ' ').replace(/\b(token|tokens|img|image|art|portrait)\b/g, ' ').replace(/\s+/g, ' ').trim();
// nome do arquivo → criatura: nome em português ou o identificador (inglês nas criaturas do SRD, ex.: "bandit captain")
function matchMonster(fileName, mons) {
  const k = normName(fileName);
  if (!k) return null;
  const slug = (m) => String(m.id).replace(/^(srd|mm|custom)-/, '');
  const en = enSlug(k);
  return mons.find((m) => normName(m.name) === k) || mons.find((m) => normName(slug(m)) === k) || (en && mons.find((m) => slug(m) === en)) || null;
}
// reduz para no máximo 512 px (mantém a transparência) e devolve um dataURL WebP
function shrinkImage(file, max = 512) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/webp', 0.9));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Imagem inválida: ' + file.name));
    };
    img.src = url;
  });
}
async function saveArt(monsterId, file, clearBg) {
  return saveArtData(monsterId, await shrinkImage(file), clearBg);
}
async function saveArtData(monsterId, dataUrl, clearBg) {
  const { url } = await ctx.api.upload(dataUrl);
  const saved = await ctx.api.save('monsterArt', { id: monsterId, url, clearBg: !!clearBg });
  ctx.monsterArt = [...(ctx.monsterArt || []).filter((a) => a.id !== monsterId), saved];
}
export function pickFiles(multiple = true) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/png,image/jpeg,image/webp,image/gif';
    inp.multiple = multiple;
    inp.onchange = () => resolve([...inp.files]);
    inp.click();
  });
}
export async function importMonsterImages() {
  const files = await pickFiles(true);
  if (!files.length) return false;
  const mons = allMonsters().filter((m) => !m.alias).sort((a, b) => a.name.localeCompare(b.name));
  const rows = files.map((f) => ({ file: f, url: URL.createObjectURL(f), m: matchMonster(f.name, mons) }));
  const options = (sel) => `<option value="">— ignorar —</option>${mons.map((m) => `<option value="${esc(m.id)}" ${sel === m.id ? 'selected' : ''}>${esc(m.name)}${m.srd || m.builtin ? '' : ' (próprio)'}</option>`).join('')}`;
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal art-import';
    const found = rows.filter((x) => x.m).length;
    dlg.innerHTML = `<form method="dialog"><h3>${icon('image-up')} Importar imagens das criaturas</h3>
      <p class="muted" style="margin-top:0"><b>${found}</b> de ${rows.length} imagem(ns) reconhecida(s) pelo nome do arquivo. Confira ou escolha a criatura de cada uma. As imagens ficam só neste computador e viram o token e a imagem da ficha.</p>
      <label class="chk-inline"><input type="checkbox" id="artClear" checked> Fundo transparente nos tokens (para PNG/WebP recortados)</label>
      <div class="art-rows">${rows.map((x, i) => `<div class="art-row ${x.m ? 'ok' : ''}"><img src="${x.url}" alt=""><span class="art-file" title="${esc(x.file.name)}">${esc(x.file.name)}</span>${icon('chevron-right', 'sm')}<select data-r="${i}">${options(x.m && x.m.id)}</select></div>`).join('')}</div>
      <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn ghost" data-a="cancel">Cancelar</button><button type="button" class="btn primary" data-a="go">${icon('check', 'sm')} Importar</button></div></form>`;
    document.body.appendChild(dlg);
    const finish = (v) => {
      rows.forEach((x) => URL.revokeObjectURL(x.url));
      dlg.close();
      dlg.remove();
      resolve(v);
    };
    dlg.querySelectorAll('[data-r]').forEach((s) => (s.onchange = () => s.closest('.art-row').classList.toggle('ok', !!s.value)));
    dlg.querySelector('[data-a=cancel]').onclick = () => finish(false);
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      finish(false);
    });
    dlg.querySelector('[data-a=go]').onclick = async () => {
      const clear = dlg.querySelector('#artClear').checked;
      const todo = [...dlg.querySelectorAll('[data-r]')].map((s) => ({ row: rows[Number(s.dataset.r)], id: s.value })).filter((x) => x.id);
      if (!todo.length) return toast('Nenhuma imagem associada a uma criatura');
      const btn = dlg.querySelector('[data-a=go]');
      btn.disabled = true;
      let ok = 0;
      for (const x of todo) {
        btn.textContent = `Importando ${ok + 1}/${todo.length}…`;
        try {
          await saveArt(x.id, x.row.file, clear);
          ok++;
        } catch (e) {
          toast(e.message || 'Falha ao importar ' + x.row.file.name, 'error');
        }
      }
      toast(`${ok} imagem(ns) importada(s)`);
      finish(true);
    };
    dlg.showModal();
  });
}

let selMonster = null;
export async function monstersView(el) {
  el.innerHTML = `<div class="view-head"><h2>${icon('skull')} Bestiário</h2><input type="search" id="q" placeholder="Buscar nome ou tipo..."><select id="crf" style="width:auto"><option value="">Todos os ND</option><option value="0-1">ND 0–1</option><option value="2-4">ND 2–4</option><option value="5-10">ND 5–10</option><option value="11-30">ND 11+</option></select><span class="spacer"></span><button class="btn" id="artImport" title="Escolha imagens suas: o nome do arquivo (em português, ou em inglês nas criaturas do SRD) liga cada uma à criatura">${icon('image-up', 'sm')} Importar imagens</button><button class="btn primary" id="add">${icon('plus', 'sm')} Nova criatura</button></div>
    <div class="split"><div class="list" id="list"></div><div id="detail"></div></div>`;
  // Lista em partes: desenha 60 criaturas e mais 60 quando a rolagem chega perto do fim (com centenas de
  // criaturas e a imagem de cada uma, desenhar tudo de uma vez travava a tela ao abrir o Bestiário)
  const CHUNK = 60;
  let rows = [];
  let shown = 0;
  let obs = null;
  const rowHtml = (m) => `<div class="li ${selMonster === m.id ? 'sel' : ''}" data-id="${esc(m.id)}"><span class="mon-av ${monsterArt(m).kind}" style="background-image:url('${esc(monsterArt(m).url)}')"></span><span>${esc(m.name)}</span>${m.srd || m.builtin ? '' : '<span class="tag">próprio</span>'}<small>ND ${esc(m.cr)}</small></div>`;
  const more = (upTo = 0) => {
    const list = $('#list');
    if (!list) return;
    list.querySelector('.li-more')?.remove();
    const end = Math.min(rows.length, Math.max(shown + CHUNK, upTo));
    list.insertAdjacentHTML('beforeend', rows.slice(shown, end).map(rowHtml).join(''));
    shown = end;
    if (shown < rows.length) {
      const s = document.createElement('div');
      s.className = 'li-more';
      list.appendChild(s);
      if (!obs) obs = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && more(), { root: list, rootMargin: '400px' });
      obs.disconnect();
      obs.observe(s);
    }
  };
  const drawList = () => {
    const q = $('#q').value.toLowerCase();
    const [lo, hi] = ($('#crf').value || '0-99').split('-').map(Number);
    rows = allMonsters()
      .filter((m) => !m.alias && (!q || (m.name + ' ' + m.type).toLowerCase().includes(q)) && crNum(m.cr) >= lo && crNum(m.cr) <= hi)
      .sort((a, b) => a.name.localeCompare(b.name));
    shown = 0;
    const list = $('#list');
    list.innerHTML = rows.length ? '' : '<div class="empty">Nada encontrado.</div>';
    list.scrollTop = 0;
    const idx = rows.findIndex((m) => m.id === selMonster);
    more(idx >= 0 ? idx + 1 : 0);
  };
  $('#list').onclick = (e) => {
    const li = e.target.closest('.li[data-id]');
    if (!li) return;
    selMonster = li.dataset.id;
    $$('#list .li.sel').forEach((x) => x.classList.remove('sel'));
    li.classList.add('sel');
    drawDetail();
  };
  const draw = () => {
    drawList();
    drawDetail();
  };
  const drawDetail = () => {
    const m = allMonsters().find((x) => x.id === selMonster);
    $('#detail').innerHTML = m
      ? `<div class="row" style="margin-bottom:12px"><button class="btn primary" id="toCombat">${icon('swords', 'sm')} Adicionar ao combate</button><button class="btn" id="edit">${icon('pencil', 'sm')} ${m.srd || m.builtin ? 'Criar variante' : 'Editar'}</button><button class="btn" id="phase2" title="A criatura volta com outra ficha depois de cair a 0 pontos de vida">${icon('skull', 'sm')} Segunda fase</button>${m.srd || m.builtin ? '' : `<button class="btn danger" id="del">${icon('trash-2', 'sm')} Excluir</button>`}<button class="btn dark" id="rollHp" title="Rolar PV">${icon('dices', 'sm')} Rolar PV</button>
          ${m.srd || m.builtin ? `<button class="btn" id="artOne" title="Escolher uma imagem sua para o token desta criatura">${icon('image-up', 'sm')} Imagem do token</button>${monsterArt(m).kind === 'imported' ? `<button class="btn ghost" id="artDel" title="Voltar ao ícone padrão">${icon('x', 'sm')} Usar ícone</button>` : ''}` : ''}</div>${statblockHTML(m)}`
      : '<div class="empty">Selecione uma criatura.</div>';
    if (!m) return;
    $('#toCombat').onclick = async () => {
      const r = await pickMonster({ preset: m });
      if (r) {
        addToCombat(monsterCombatants(r.monster, r.count, { hpMode: r.hpMode, hidden: r.hidden }), { placeTokens: r.place });
        toast(`${r.count}× ${m.name} no combate`);
      }
    };
    $('#edit').onclick = async () => {
      const s = await editMonster(m);
      if (s) {
        selMonster = s.id;
        draw();
      }
    };
    $('#phase2').onclick = async () => {
      const s = await editMonsterPhase(m);
      if (s) {
        selMonster = s.id;
        draw();
      }
    };
    $('#rollHp').onclick = () => m.hpDice && ctx.session.panel.roll(m.hpDice, `PV de ${m.name}`);
    const artOne = $('#artOne');
    if (artOne) artOne.onclick = async () => {
      const [f] = await pickFiles(false);
      if (!f) return;
      try {
        const data = await cropImage(f, { size: 400, title: `Imagem do token: ${m.name}` });
        if (!data) return;
        await saveArtData(m.id, data, /png|webp/i.test(f.type));
        toast('Imagem do token atualizada');
        draw();
      } catch (e) {
        toast(e.message, 'error');
      }
    };
    const artDel = $('#artDel');
    if (artDel) artDel.onclick = async () => {
      await ctx.api.del('monsterArt', m.id);
      ctx.monsterArt = (ctx.monsterArt || []).filter((a) => a.id !== m.id);
      draw();
    };
    const del = $('#del');
    if (del) del.onclick = async () => {
      if (!(await confirmDialog(`Excluir ${m.name}?`))) return;
      await ctx.api.del('monsters', m.id);
      ctx.customMonsters = await ctx.api.list('monsters');
      selMonster = null;
      draw();
    };
  };
  let qt = 0;
  $('#q').oninput = () => {
    clearTimeout(qt);
    qt = setTimeout(drawList, 120);
  };
  $('#crf').onchange = drawList;
  $('#artImport').onclick = async () => {
    if (await importMonsterImages()) draw();
  };
  $('#add').onclick = async () => {
    const s = await editMonster(null);
    if (s) {
      selMonster = s.id;
      draw();
    }
  };
  draw();
}

// Diálogo para escolher criatura + quantidade.
export function pickMonster({ simple = false, preset = null, forTokens = false } = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal';
    let hpModeSaved = 'avg';
    try {
      hpModeSaved = localStorage.getItem('mdm.hpMode') || 'avg';
    } catch {}
    let chosen = preset;
    dlg.innerHTML = `<form method="dialog"><h3>Adicionar criatura</h3>
      ${preset ? `<p><b>${esc(preset.name)}</b> <small>ND ${esc(preset.cr)}</small></p>` : `<input type="search" id="pq" placeholder="Buscar criatura..."><div class="list" id="pl" style="max-height:280px;margin:8px 0"></div>`}
      <div class="form-grid">
        <label class="field"><span>Quantidade</span><input type="number" id="pc" value="1" min="1" max="30"></label>
        ${simple ? '' : `<label class="field"><span>Pontos de vida</span><select id="ph"><option value="avg" ${hpModeSaved === 'avg' ? 'selected' : ''}>Média</option><option value="roll" ${hpModeSaved === 'roll' ? 'selected' : ''}>Rolar dados</option></select></label>
        <label class="field check"><span>${forTokens ? 'Adicionar também ao combate' : 'Colocar tokens na mesa'}</span><input type="checkbox" id="pp" ${forTokens ? '' : 'checked'}></label>
        <label class="field check"><span>Oculto dos jogadores</span><input type="checkbox" id="pd"></label>`}
      </div>
      <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn ghost" id="px">Cancelar</button><button type="button" class="btn primary" id="pok">Adicionar</button></div></form>`;
    document.body.appendChild(dlg);
    const draw = () => {
      const pl = dlg.querySelector('#pl');
      if (!pl) return;
      const q = dlg.querySelector('#pq').value.toLowerCase();
      pl.innerHTML = allMonsters()
        .filter((m) => !m.alias && (!q || m.name.toLowerCase().includes(q)))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((m) => `<div class="li ${chosen && chosen.id === m.id ? 'sel' : ''}" data-id="${esc(m.id)}">${esc(m.name)}<small>ND ${esc(m.cr)} • CA ${m.ac} • PV ${m.hp}</small></div>`)
        .join('');
      pl.querySelectorAll('.li').forEach((li) => (li.onclick = () => {
        chosen = allMonsters().find((m) => m.id === li.dataset.id);
        draw();
      }));
    };
    if (!preset) dlg.querySelector('#pq').oninput = draw;
    draw();
    const done = (v) => {
      dlg.close();
      dlg.remove();
      resolve(v);
    };
    dlg.querySelector('#px').onclick = () => done(null);
    dlg.addEventListener('cancel', () => done(null));
    dlg.querySelector('#pok').onclick = () => {
      if (!chosen) return toast('Escolha uma criatura');
      const hpMode = simple ? 'avg' : dlg.querySelector('#ph').value;
      try {
        localStorage.setItem('mdm.hpMode', hpMode);
      } catch {}
      done({ monster: chosen, count: Math.max(1, Math.min(30, Number(dlg.querySelector('#pc').value) || 1)), hpMode, place: !simple && dlg.querySelector('#pp').checked, hidden: !simple && dlg.querySelector('#pd').checked });
    };
    dlg.showModal();
  });
}

// A tela de Magias fica em gm-spells.js.
