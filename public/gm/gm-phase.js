// Segunda fase: a forma com que um monstro volta depois de cair a 0 pontos de vida.
// Fica no token (vale só para ele) ou na criatura do Bestiário (vale para todo token dela).
// Quem percebe a queda e troca a ficha é o servidor (server/phase.js); a animação fica em shared/phase-fx.js.
import { esc, icon, toast, confirmDialog, mod } from '/shared/util.js';
import { cropImage } from '/shared/crop.js';
import { ctx } from './gm.js';
import { allMonsters, monsterArt, statblockHTML, pickFiles, parseEntries, entriesText } from './gm-compendium.js';
import { combatantOfToken } from './gm-combat.js';
import { cardStack } from './gm-traps.js';
import { PHASE_THEMES, themeKey } from '/shared/phase-themes.js';
import { makePhaseFx, phaseDone, phaseFlying, drawPhaseGround, drawPhaseToken } from '/shared/phase-fx.js';
import { playPhaseSound } from '/shared/trap-sound.js';

const emit = (ev, d) => ctx.session && ctx.session.socket.emit(ev, d);
const tokens = () => (ctx.session && ctx.session.state.table && ctx.session.state.table.tokens) || [];
const ABIL = ['FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
const SIZES = ['Miúdo', 'Pequeno', 'Médio', 'Grande', 'Enorme', 'Imenso'];
const SIZE_SQ = { Miúdo: 0.5, Pequeno: 1, Médio: 1, Grande: 2, Enorme: 3, Imenso: 4 };
const LISTS = ['traits', 'actions', 'reactions', 'legendary'];
const KEYS = ['hp', 'ac', 'size', 'speed', 'abilities', 'saves', 'skills', 'resistances', 'immunities', 'vulnerabilities', 'condImmunities', 'notes', ...LISTS];

// ---------- qual ficha vale ----------
const monsterOf = (x) => (x && x.monsterId ? allMonsters().find((m) => m.id === x.monsterId) || null : null);
export const canPhase = (t) => !!t && !t.characterId && !t.summonOf && !t.isLight;
export function phaseOf(x) {
  const mon = monsterOf(x);
  const p = x && x.phase2 !== undefined ? x.phase2 : mon && mon.phase2;
  return p && p.on !== false ? p : null;
}
export function mergePhase(monster, p) {
  const { phase2, ...m } = monster || {};
  for (const k of KEYS) if (p && p[k] !== undefined) m[k] = p[k];
  // os dados de vida e a armadura eram da forma antiga
  if (p && p.hp !== undefined) delete m.hpDice;
  if (p && p.ac !== undefined) delete m.acNote;
  if (p && p.name) m.name = p.name;
  return m;
}
// ficha de um token agora: a da segunda fase, se ele já voltou
function sheetOfToken(t) {
  const p = t.phaseOn && phaseOf(t);
  if (!p) return monsterOf(t);
  const m = mergePhase(monsterOf(t), p);
  return Object.assign(m, { name: t.name, hp: t.maxHp || m.hp, ac: t.ac ?? m.ac, images: t.img && !/creature-icons/.test(t.img) ? [{ url: t.img }] : m.images });
}
export function sheetOfCombatant(c) {
  if (!c) return null;
  const t = c.tokenId && tokens().find((x) => x.id === c.tokenId);
  if (t && t.phaseOn) return sheetOfToken(t);
  const mon = monsterOf(c) || monsterOf(t);
  return c.phaseOn && phaseOf(c) ? mergePhase(mon, phaseOf(c)) : mon;
}

// ---------- prévia da transformação dentro do editor ----------
// look(): { from, to } com { name, img, clearBg, color }. Devolve play(tema, comSom)
function phasePreview(cv, look) {
  const imgs = new Map();
  const map = {
    fxLight: false,
    tokenImage(url) {
      if (!url) return null;
      let im = imgs.get(url);
      if (!im) {
        im = new Image();
        im.src = url;
        imgs.set(url, im);
      }
      return im.complete && im.naturalWidth ? im : null;
    }
  };
  let f = null;
  let snd = null;
  let last = 0;
  const frame = () => {
    const now = performance.now();
    if (!cv.isConnected) {
      last = 0;
      if (snd) snd.stop();
      return;
    }
    requestAnimationFrame(frame);
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (!w || !f) return;
    const k = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * k)) cv.width = Math.round(w * k);
    if (cv.height !== Math.round(h * k)) cv.height = Math.round(h * k);
    const x = cv.getContext('2d');
    const gs = 58;
    x.setTransform(k, 0, 0, k, 0, 0);
    x.fillStyle = '#5b5348';
    x.fillRect(0, 0, w, h);
    const o = [(w / 2 - gs / 2) % gs, (h / 2 - gs / 2) % gs];
    for (let i = o[0] - gs, n = 0; i < w; i += gs, n++) for (let j = o[1] - gs, m = 0; j < h; j += gs, m++) {
      x.fillStyle = ['#5f574b', '#575045', '#625a4e'][(n * 5 + m * 7) % 3];
      x.fillRect(i + 1, j + 1, gs - 2, gs - 2);
    }
    const { from, to } = look();
    const tok = Object.assign({ size: 1, x: w / 2 / gs - 0.5, y: h / 2 / gs - 0.5 }, to);
    Object.assign(f.from, from, { size: 1, x: tok.x, y: tok.y });
    const done = phaseDone(f, now);
    // parado: a forma nova, na mesma pose do fim da animação
    const g = done || !phaseFlying(f, now) ? Object.assign({}, f, { t0: now - 2589 }) : null;
    if (!done) drawPhaseGround(map, x, gs, f, tok, now);
    if (g) {
      g.th = { hot: f.th.hot, heat: '0,0,0', flash: '0,0,0', wave: ['0,0,0', '0,0,0'], ground: 'none' };
      g.p = [];
      drawPhaseToken(map, x, gs, g, tok, now);
    }
    if (!done) drawPhaseToken(map, x, gs, f, tok, now);
  };
  return (theme, sound) => {
    if (snd) snd.stop();
    f = makePhaseFx({ id: 'previa', from: {}, fx: theme }, false);
    snd = sound ? playPhaseSound(f) : null;
    if (!last) {
      last = 1;
      requestAnimationFrame(frame);
    }
  };
}

// ---------- editor ----------
// base: a ficha original { name, hp, ac, size, ... }; phase: o que já estava guardado
export function phaseDialog({ title, base, art, phase, canRemove, hint = '' }) {
  return new Promise((resolve) => {
    const cur = mergePhase(base, phase);
    const p = phase || {};
    const pic = { img: p.img || null, clearBg: !!p.clearBg };
    let fx = themeKey(p.fx);
    const orig = {
      name: base.name || '', hp: base.hp ?? '', ac: base.ac ?? '', size: base.size || 'Médio', speed: base.speed || '',
      saves: base.saves || '', resistances: base.resistances || '', immunities: base.immunities || '', vulnerabilities: base.vulnerabilities || '', condImmunities: base.condImmunities || '',
      ...Object.fromEntries(ABIL.map((_, i) => ['ab' + i, (base.abilities || [])[i] || 10])),
      ...Object.fromEntries(LISTS.map((k) => [k, entriesText(base[k])]))
    };
    const val = Object.assign({}, orig, Object.fromEntries(Object.keys(orig).filter((k) => !LISTS.includes(k) && !/^ab\d$/.test(k) && cur[k] != null).map((k) => [k, cur[k]])),
      Object.fromEntries(ABIL.map((_, i) => ['ab' + i, (cur.abilities || [])[i] || 10])), Object.fromEntries(LISTS.map((k) => [k, entriesText(cur[k])])));
    const inp = (k, label, extra = '') => `<label class="ps-f">${label}<input data-k="${k}" value="${esc(val[k])}" ${extra}></label>`;
    const area = (k, label, rows) => `<label class="ps-f">${label}<textarea data-k="${k}" rows="${rows}" placeholder="Um por linha: Nome. Descrição">${esc(val[k])}</textarea></label>`;
    const dlg = document.createElement('dialog');
    dlg.className = 'modal phase-dlg';
    dlg.innerHTML = `<form method="dialog">
      <h3>${icon('skull')} ${esc(title)}</h3>
      <p class="muted">Quando a vida chegar a 0, o token salta, gira no ar e cai na mesa com esta ficha. O que você não mudar continua igual. ${esc(hint)}</p>
      <div class="phase-sheet">
        <div class="ps-top">
          <div class="ps-art"><button type="button" data-a="img" title="Escolher outra imagem para o token"><span class="ps-pic"></span><small>${icon('image-up', 'sm')} Trocar imagem</small></button>
            <button type="button" class="ps-same" data-a="same">usar a mesma</button></div>
          <div class="ps-main">${inp('name', 'Nome', 'maxlength="60"')}
            <div class="ps-3">${inp('hp', 'Pontos de vida', 'type="number" min="1" max="99999"')}${inp('ac', 'CA', 'type="number" min="0" max="60"')}
              <label class="ps-f">Tamanho<select data-k="size">${SIZES.map((s) => `<option ${s === val.size ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>
            ${inp('speed', 'Deslocamento', 'maxlength="120"')}</div>
        </div>
        <div class="ps-ab">${ABIL.map((a, i) => `<label><b>${a}</b><input data-k="ab${i}" type="number" min="1" max="40" value="${val['ab' + i]}"><small data-mod="${i}"></small></label>`).join('')}</div>
        ${area('actions', 'Ações', 5)}${area('traits', 'Traços', 3)}
        <details ${['reactions', 'legendary', 'saves', 'resistances', 'immunities', 'vulnerabilities', 'condImmunities'].some((k) => String(val[k]) !== String(orig[k])) ? 'open' : ''}><summary>Defesas, reações e ações lendárias</summary>
          <div class="ps-2">${inp('resistances', 'Resistências a dano')}${inp('immunities', 'Imunidades a dano')}${inp('vulnerabilities', 'Vulnerabilidades')}${inp('condImmunities', 'Imunidades a condição')}</div>
          ${inp('saves', 'Salvaguardas (ex.: Des +6, Sab +5)')}${area('reactions', 'Reações', 2)}${area('legendary', 'Ações lendárias', 2)}
        </details>
      </div>
      <fieldset class="ps-fx"><legend>Efeito da transformação</legend>
        <div class="ps-themes">${Object.entries(PHASE_THEMES).map(([k, v]) => `<label title="${esc(v.tip)}" style="--a:rgb(${v.hot[1]});--b:rgb(${v.hot[2]})"><input type="radio" name="psfx" value="${k}" ${k === fx ? 'checked' : ''}><i></i><span>${esc(v.name)}</span></label>`).join('')}</div>
        <div class="ps-stage"><canvas></canvas><button type="button" class="btn small" data-a="again">${icon('play', 'sm')} Ver de novo</button></div>
      </fieldset>
      <label class="ps-chk"><input type="checkbox" data-c ${p.clearConds === false ? '' : 'checked'}> Volta sem as condições que tinha</label>
      <div class="modal-actions">${canRemove ? `<button type="button" class="btn danger" data-a="del">${icon('trash-2', 'sm')} Tirar a segunda fase</button>` : ''}<span class="spacer"></span><button type="button" class="btn ghost" data-a="no">Cancelar</button><button type="button" class="btn primary" data-a="ok">${icon('check', 'sm')} Salvar</button></div></form>`;
    document.body.appendChild(dlg);
    const q = (s) => dlg.querySelector(s);
    const fields = [...dlg.querySelectorAll('[data-k]')];
    const mark = (el) => {
      const k = el.dataset.k;
      const diff = String(el.value).trim() !== String(orig[k]).trim();
      el.classList.toggle('changed', diff);
      el.title = diff && !LISTS.includes(k) ? `Original: ${orig[k] === '' ? 'vazio' : orig[k]}` : '';
      if (/^ab\d$/.test(k)) q(`[data-mod="${k[2]}"]`).textContent = mod(Number(el.value) || 10);
    };
    const drawPic = () => {
      const u = pic.img || art.url;
      const clear = pic.img ? pic.clearBg : art.clearBg;
      const el = q('.ps-pic');
      el.style.backgroundImage = u ? `url("${String(u).replace(/["\\]/g, '')}")` : '';
      el.classList.toggle('clear', !!clear);
      el.textContent = u ? '' : (base.name || '?')[0];
      q('[data-a=same]').hidden = !pic.img;
    };
    fields.forEach((el) => {
      mark(el);
      el.addEventListener('input', () => mark(el));
    });
    drawPic();
    const play = phasePreview(q('.ps-stage canvas'), () => {
      const name = q('[data-k=name]').value || base.name || '?';
      const from = { name: base.name || '?', img: art.url || null, clearBg: !!art.clearBg, color: art.color || '#8b2b1f' };
      return { from, to: Object.assign({}, from, { name }, pic.img ? pic : {}) };
    });
    dlg.querySelectorAll('[name=psfx]').forEach((el) => (el.onchange = () => {
      play((fx = el.value), true);
      q('.ps-stage').scrollIntoView({ block: 'center', behavior: 'smooth' });
    }));
    q('[data-a=again]').onclick = () => play(fx, true);
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      try {
        dlg.close();
      } catch {}
      dlg.remove();
      resolve(v);
    };
    q('[data-a=img]').onclick = async () => {
      const [f] = await pickFiles(false);
      if (!f) return;
      try {
        const data = await cropImage(f, { size: 400, title: 'Imagem da segunda fase' });
        if (!data) return;
        pic.img = (await ctx.api.upload(data)).url;
        pic.clearBg = !!art.clearBg && /png|webp/i.test(f.type);
        drawPic();
      } catch (e) {
        toast(e.message || 'Não deu para usar essa imagem', 'error');
      }
    };
    q('[data-a=same]').onclick = () => {
      pic.img = null;
      drawPic();
    };
    const save = () => {
      const out = { on: true, clearConds: q('[data-c]').checked, fx };
      const v = Object.fromEntries(fields.map((el) => [el.dataset.k, String(el.value).trim()]));
      const changed = (k) => v[k] !== String(orig[k]).trim();
      for (const k of ['name', 'size', 'speed', 'saves', 'resistances', 'immunities', 'vulnerabilities', 'condImmunities']) if (changed(k)) out[k] = v[k];
      for (const k of ['hp', 'ac']) if (changed(k) && v[k] !== '' && Number.isFinite(+v[k])) out[k] = Number(v[k]);
      if (ABIL.some((_, i) => changed('ab' + i))) out.abilities = ABIL.map((_, i) => Number(v['ab' + i]) || 10);
      for (const k of LISTS) if (changed(k)) out[k] = parseEntries(v[k]);
      if (pic.img) Object.assign(out, pic);
      finish({ phase: out });
    };
    q('[data-a=ok]').onclick = save;
    q('[data-a=no]').onclick = () => finish(null);
    const del = q('[data-a=del]');
    if (del) del.onclick = () => finish({ phase: null });
    // Enter num campo salva; na caixa de texto, quebra a linha
    q('form').addEventListener('submit', (e) => {
      e.preventDefault();
      save();
    });
    q('form').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('input')) {
        e.preventDefault();
        save();
      }
    });
    dlg.addEventListener('cancel', (e) => {
      if (e.target !== dlg) return;
      e.preventDefault();
      finish(null);
    });
    dlg.showModal();
    play(fx, false);
    q('[data-k=hp]').focus();
    q('[data-k=hp]').select();
  });
}

// ---------- no token ----------
const sizeName = (t, mon) => {
  const s = Number((t.phaseOn && t.phasePrev && t.phasePrev.size) || t.size) || 1;
  if (mon && SIZE_SQ[mon.size] === s) return mon.size;
  return SIZES.slice(2).concat('Miúdo').find((k) => SIZE_SQ[k] === s) || (mon && mon.size) || 'Médio';
};
export async function editTokenPhase(t) {
  const mon = monsterOf(t);
  const c = combatantOfToken(t.id);
  const v = (t.phaseOn && t.phasePrev) || null; // já voltou: o original é o que ele era antes
  const base = Object.assign({}, mon || {}, {
    name: v ? v.name : t.name,
    hp: v ? v.maxHp : (c && c.maxHp) || t.maxHp || (mon && mon.hp) || '',
    ac: v ? v.ac : (c && c.ac) ?? t.ac ?? (mon && mon.ac) ?? '',
    size: sizeName(t, mon)
  });
  const had = phaseOf(t);
  const r = await phaseDialog({
    title: `Segunda fase: ${base.name || 'token'}`,
    base,
    art: { url: v ? v.img : t.img, clearBg: v ? v.clearBg : t.clearBg, color: t.color },
    phase: had,
    canRemove: !!had && !t.phaseOn,
    hint: base.hp ? '' : 'Este token ainda não tem pontos de vida: dê uma vida a ele para a queda acontecer sozinha.'
  });
  if (!r) return;
  emit('token:upsert', { id: t.id, phase2: r.phase });
  toast(r.phase ? `Segunda fase de ${base.name} pronta` : `${base.name} não volta mais`);
}
// menu do botão direito do token
export function phaseItem(t) {
  if (!canPhase(t)) return null;
  if (t.phaseOn) return ['skull', 'Segunda fase (em jogo)', [
    ['scroll-text', 'Ver a segunda forma', () => showPhaseCard({ id: t.id })],
    ['pencil', 'Editar a segunda forma...', () => editTokenPhase(t)],
    ['undo-2', 'Voltar à primeira fase', () => emit('phase:back', { id: t.id })]
  ]];
  if (!phaseOf(t)) return ['skull', 'Segunda fase...', () => editTokenPhase(t)];
  return ['skull', 'Segunda fase (pronta)', [
    ['pencil', 'Editar a segunda forma...', () => editTokenPhase(t)],
    ['zap', 'Começar agora', () => emit('phase:start', { id: t.id })],
    ['play', 'Ver a animação (só você)', () => ctx.session.map && ctx.session.map.playPhase({ id: t.id, from: Object.assign({}, t), preview: phaseOf(t) })],
    ['x', 'Tirar a segunda fase', async () => {
      if (!(await confirmDialog(`Tirar a segunda fase de "${t.name}"? A segunda forma deste token é apagada.`))) return;
      emit('token:upsert', { id: t.id, phase2: null });
    }]
  ]];
}

// ---------- no Bestiário ----------
export async function editMonsterPhase(m) {
  const own = !(m.srd || m.builtin);
  const art = monsterArt(m);
  const r = await phaseDialog({
    title: `Segunda fase: ${m.name}`, base: m, art, phase: m.phase2 && m.phase2.on !== false ? m.phase2 : null, canRemove: !!m.phase2,
    hint: own ? 'Vale para todos os tokens desta criatura.' : 'Esta criatura é do compêndio: vou salvar uma cópia sua com a segunda fase.'
  });
  if (!r) return null;
  let doc = { id: m.id, phase2: r.phase };
  if (!own) {
    // criatura do compêndio: vira uma cópia do Mestre, com a mesma imagem
    const { id, srd, builtin, alias, images, ...rest } = JSON.parse(JSON.stringify(m));
    doc = Object.assign(rest, { name: `${m.name} (duas fases)`, source: 'Personalizado', images: art.kind === 'imported' ? [{ url: art.url }] : images || [], tokenClearBg: !!art.clearBg, phase2: r.phase });
  }
  const saved = await ctx.api.save('monsters', doc);
  ctx.customMonsters = await ctx.api.list('monsters');
  toast(!r.phase ? `${m.name} não tem mais segunda fase` : own ? `Segunda fase de ${m.name} salva` : `"${doc.name}" criada nas suas criaturas`);
  return saved;
}

// ---------- a hora da virada: a segunda forma abre no canto, só para o Mestre ----------
let bound = null;
export function initPhase() {
  if (!ctx.session || bound === ctx.session.socket) return;
  bound = ctx.session.socket;
  setTimeout(warmCard, 2500);
  // espera o token cair na mesa e a arte da forma nova voltar para ele (projection.js): por baixo dela não dá para ler
  const show = (d) => (document.querySelector('.tok-proj.reveal') ? setTimeout(show, 200, d) : showPhaseCard(d));
  bound.on('token:phase', (d) => setTimeout(show, d && d.id ? 2900 : 200, d));
}
function cardHTML(host, m) {
  return `<div class="tc-head">${icon('skull', 'sm')}<b>${esc(host.name)}</b><span class="tag" title="Os jogadores só veem a animação">${icon('lock', 'sm')} só você</span><button type="button" data-x title="Fechar">${icon('x', 'sm')}</button></div>
    <div class="tc-sum"><span>Segunda fase</span><span><b>${esc(host.maxHp ?? '?')}</b> PV</span><span>CA <b>${esc(host.ac ?? '?')}</b></span></div>
    <div class="phase-view">${statblockHTML(Object.assign({ abilities: [10, 10, 10, 10, 10, 10] }, m, { name: host.name }))}</div>
    <div class="tc-foot"><button type="button" class="btn small" data-back title="Volta com a vida que tinha antes do último golpe">${icon('undo-2', 'sm')} Voltar à primeira fase</button></div>`;
}
// A primeira ficha da sessão custava meio segundo: carregar as fontes e a placa de vídeo preparar o pergaminho.
// Faz isso antes, com uma ficha de mentira quase transparente, quando a mesa está parada.
let warmed = false;
function warmCard() {
  if (warmed) return;
  if (document.hidden || !document.querySelector('canvas.map-canvas')?.offsetWidth) return void setTimeout(warmCard, 3000);
  warmed = true;
  const el = document.createElement('div');
  el.className = 'phase-warm'; // fora da pilha de verdade (.trap-cards): um cartão real não pode cair aqui
  el.setAttribute('aria-hidden', 'true');
  el.inert = true;
  const act = [{ name: 'Mordida', desc: 'Ataque corpo a corpo: 2d6 de dano.' }];
  el.innerHTML = `<div class="trap-card phase-card">${cardHTML({ name: 'Ogro', maxHp: 59, ac: 11 }, { name: 'Ogro', size: 'Grande', type: 'gigante', ac: 11, hp: 59, speed: '12 m', cr: '2', abilities: [19, 8, 16, 5, 7, 7], traits: act, actions: act, reactions: act, legendary: act })}</div>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1500);
}
export function showPhaseCard({ id, cb } = {}) {
  const c = cb ? ((ctx.session.state.combat || {}).combatants || []).find((x) => x.id === cb) : null;
  const t = id ? tokens().find((x) => x.id === id) : null;
  const host = t || c;
  if (!host || !host.phaseOn) return;
  const key = id || cb;
  const stack = cardStack();
  [...stack.children].filter((x) => x.dataset.phase === key).forEach((x) => x.remove());
  const m = t ? sheetOfToken(t) : sheetOfCombatant(c);
  const card = document.createElement('div');
  card.className = 'trap-card phase-card';
  card.dataset.phase = key;
  card.style.setProperty('--c', '#ff5a36');
  card.innerHTML = cardHTML(host, m);
  stack.prepend(card);
  card.querySelector('[data-x]').onclick = () => card.remove();
  card.querySelector('[data-back]').onclick = () => {
    emit('phase:back', t ? { id: t.id } : { cb: c.id });
    card.remove();
  };
}
