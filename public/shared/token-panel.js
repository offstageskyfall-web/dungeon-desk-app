// Painel "Personalizar token": abre ao lado do token e aplica cada mudança na hora.
// Mestre: tudo (condições, anéis, cor, tamanho, rotação, nome, barra de vida, aura, travar).
// Jogador (no próprio token): condições e anéis.
import { esc, icon } from './util.js';
import { CONDITIONS, RING_COLORS } from './conditions.js';
import { visionOf, lightOf } from './vision.js';

// alcances em metros (regras: tocha 6 m de luz plena + 6 m de penumbra, visão no escuro 18 m...)
const VIS_RANGE = [0, 6, 9, 12, 18, 24, 36, 60];
const DV_RANGE = [0, 9, 18, 36];
const CONES = [[0, 'Em volta'], [180, '180°'], [120, '120°'], [90, '90°'], [60, '60°']];
const LIGHTS = [
  ['none', 'Nenhuma', 0, 0],
  ['candle', 'Vela', 1.5, 3],
  ['torch', 'Tocha', 6, 12],
  ['lamp', 'Lampião', 4.5, 13.5],
  ['lantern', 'Lanterna', 9, 18],
  ['spell', 'Magia de luz', 6, 12],
  ['day', 'Luz do dia', 18, 36]
];
const mFmt = (m) => String(m).replace('.', ',') + ' m';
const LIGHT_COLORS = [['', 'Branca (sem cor)'], ['#ffb74d', 'Fogo (tocha, vela)'], ['#ffe082', 'Dourada'], ['#64b5f6', 'Azul (magia)'], ['#81c784', 'Verde'], ['#ba68c8', 'Roxa'], ['#e57373', 'Vermelha']];

const AURA_R = [0, 1.5, 3, 4.5, 6, 9, 12, 18, 30];
const SIZES = [['0.5', '½'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']];

let current = null;
let lastTab = 'conds';
export function closeTokenPanel() {
  if (current) current();
}

/**
 * @param {object} o
 * @param {object} o.tok token (cópia é feita aqui)
 * @param {number} o.x, o.y posição na tela
 * @param {boolean} o.full Mestre (todas as opções)
 * @param {(patch)=>void} o.send aplica uma mudança no servidor
 * @param {Array} [o.colors] cores do token [[hex, nome]]
 */
export function openTokenPanel({ tok, x, y, full, send, colors = [], only = null }) {
  closeTokenPanel();
  const t = JSON.parse(JSON.stringify(tok));
  t.conditions = t.conditions || [];
  t.rings = t.rings || [];
  const el = document.createElement('div');
  el.className = 'tok-panel';
  const apply = (patch) => {
    Object.assign(t, patch);
    send(patch);
  };

  // amostra "outra cor" com seletor livre
  const customSw = (key, cur, list) => {
    const known = list.some(([c]) => c === cur);
    const val = /^#[0-9a-f]{6}$/i.test(cur || '') ? cur : '#888888';
    return `<label class="tp-sw tp-custom ${known ? '' : 'on'}" title="Escolher outra cor" style="${known ? '' : `background:${val}`}"><input type="color" value="${val}" data-pick="${key}"></label>`;
  };
  const sec = (title, body) => `<div class="tp-sec"><h5>${title}</h5>${body}</div>`;
  const visionSec = () => {
    const v = visionOf(t);
    const L = lightOf(t) || { bright: 0, dim: 0 };
    const preset = LIGHTS.find(([, , b, d]) => b === L.bright && d === L.dim);
    return sec(`${icon('glasses', 'sm')} Visão <small>usada com a névoa dinâmica</small>`, `
        <label class="tp-chk"><input type="checkbox" data-v="on" ${v.on ? 'checked' : ''}> Enxerga (é os olhos de quem controla)</label>
        ${v.on ? `<div class="tp-row"><label>Alcance</label><select data-v="range">${VIS_RANGE.map((m) => `<option value="${m}" ${v.range === m ? 'selected' : ''}>${m ? mFmt(m) : 'Até onde a vista alcança'}</option>`).join('')}</select></div>
        <div class="tp-row"><label title="Enxerga sem luz, em tons de cinza">No escuro</label><div class="tp-seg">${DV_RANGE.map((m) => `<button class="${v.dv === m ? 'on' : ''}" data-dv="${m}">${m ? mFmt(m) : 'Não'}</button>`).join('')}</div></div>
        <div class="tp-row"><label title="Visão em cone: aponta para onde o token está girado">Ângulo</label><div class="tp-seg">${CONES.map(([c, l]) => `<button class="${v.cone === c ? 'on' : ''}" data-cone="${c}">${l}</button>`).join('')}</div></div>
        ${full ? `<label class="tp-chk" title="Todos os jogadores enxergam por este token (ex.: um aliado, uma criatura invocada)"><input type="checkbox" data-v="shared" ${v.shared ? 'checked' : ''}> Compartilhar a visão com todos os jogadores</label>` : ''}` : ''}`) +
      sec(`${icon('flame', 'sm')} Luz <small>ilumina cenários escuros</small>`, `
        <div class="tp-lights">${LIGHTS.map(([k, l, b, d]) => `<button class="${(preset ? preset[0] : '') === k ? 'on' : ''}" data-light="${k}" title="${d ? `${mFmt(b)} de luz plena, até ${mFmt(d)} de penumbra` : 'Sem luz'}">${l}</button>`).join('')}</div>
        <div class="tp-row"><label>Plena</label><input type="number" class="tp-num" data-l="bright" min="0" max="300" step="1.5" value="${L.bright}"> m <label style="margin-left:6px">Penumbra até</label><input type="number" class="tp-num" data-l="dim" min="0" max="300" step="1.5" value="${L.dim}"> m</div>
        ${L.dim ? `<div class="tp-row"><label>Cor</label><div class="tp-swatches">${LIGHT_COLORS.map(([c, n]) => `<button class="tp-sw ${(L.color || '') === c ? 'on' : ''}" data-lcolor="${c}" title="${n}" style="background:${c || '#f5f5f5'}"></button>`).join('')}</div></div>
        <label class="tp-chk"><input type="checkbox" data-lflick ${L.flicker ? 'checked' : ''}> Tremular (chama)</label>` : ''}`);
  };
  // abas: cada assunto cabe na tela sem rolar (a última aba usada é lembrada)
  const tabs = full
    ? [['conds', 'Condições', 'heart-pulse'], ['look', 'Aparência', 'palette'], ['aura', 'Aura', 'sun'], ['vision', 'Visão e luz', 'glasses']]
    : [['conds', 'Condições', 'heart-pulse'], ['vision', 'Visão e luz', 'glasses']];
  let tab = only && tabs.some(([k]) => k === only) ? only : tabs.some(([k]) => k === lastTab) ? lastTab : 'conds';
  const condsTab = () => `${sec('Condições', `<div class="tp-conds">${CONDITIONS.map((c) => `<button class="tp-cond ${t.conditions.includes(c.id) ? 'on' : ''}" data-cond="${esc(c.id)}" style="--cc:${c.color}" title="${esc(c.tip)}">${icon(c.icon, 'sm')}<span>${esc(c.id)}</span></button>`).join('')}</div>
        ${t.conditions.length ? `<button class="tp-link" data-a="clearConds">Limpar condições</button>` : ''}`)}
      ${sec('Anéis de status <small>a cor significa o que o grupo combinar</small>', `<div class="tp-swatches">${RING_COLORS.map(([c, n]) => `<button class="tp-sw ${t.rings.includes(c) ? 'on' : ''}" data-ring="${c}" title="${n}" style="background:${c}"></button>`).join('')}</div>`)}`;
  const lookTab = () => `${sec('Aparência', `
        <div class="tp-row"><label>Cor</label><div class="tp-swatches">${colors.map(([c, n]) => `<button class="tp-sw ${t.color === c ? 'on' : ''}" data-color="${c}" title="${esc(n)}" style="background:${c}"></button>`).join('')}${customSw('tokColor', t.color, colors)}</div></div>
        <div class="tp-row"><label>Tamanho</label><div class="tp-seg">${SIZES.map(([v, l]) => `<button class="${Number(t.size || 1) === Number(v) ? 'on' : ''}" data-size="${v}">${l}</button>`).join('')}</div>
          <input type="number" class="tp-num" data-k="size" min="0.25" max="12" step="0.25" value="${Number(t.size || 1)}" title="Tamanho livre (1 = Médio, 1,5 m)"></div>
        <div class="tp-row"><label>Rotação</label><button class="tp-ic" data-rot="-45" title="Girar à esquerda">${icon('rotate-ccw', 'sm')}</button>
          <input type="range" data-k="rotation" min="0" max="345" step="15" value="${Number(t.rotation || 0)}"><button class="tp-ic" data-rot="45" title="Girar à direita">${icon('rotate-cw', 'sm')}</button><small class="tp-val">${Number(t.rotation || 0)}°</small></div>
        ${t.img ? `<label class="tp-chk" title="Para imagens PNG recortadas: mostra só a imagem, sem o círculo colorido e a borda"><input type="checkbox" data-k="clearBg" ${t.clearBg ? 'checked' : ''}> Fundo transparente (só a imagem)</label>` : ''}
        <label class="tp-chk"><input type="checkbox" data-k="showName" ${t.showName !== false ? 'checked' : ''}> Mostrar o nome aos jogadores</label>
        <label class="tp-chk" title="Os jogadores passam a ver o painel sob o token, com a barra de PV e a CA"><input type="checkbox" data-k="hpBar" ${t.hpBar ? 'checked' : ''}> Barra de vida e CA (jogadores veem)</label>
        ${t.hpBar ? (t.characterId || t.monsterId
          ? `<p class="tp-note">Os jogadores veem o mesmo painel sob o token que você (PV ${t.characterId ? 'da ficha' : 'do combate ou do bestiário'} e CA), atualizado com dano e cura.</p>`
          : `<div class="tp-row"><label>PV</label><input type="number" class="tp-num" data-k="hp" min="0" value="${Number(t.hp ?? t.maxHp ?? 10)}"> / <input type="number" class="tp-num" data-k="maxHp" min="1" value="${Number(t.maxHp || 10)}"></div>`) : ''}
        <label class="tp-chk"><input type="checkbox" data-k="locked" ${t.locked ? 'checked' : ''}> ${icon('lock', 'sm')} Travar (ninguém arrasta)</label>`)}`;
  const auraTab = () => sec('Aura <small>círculo colorido em volta do token</small>', `<div class="tp-row"><label>Raio</label><select data-k="auraR">${AURA_R.map((r) => `<option value="${r}" ${Number((t.aura && t.aura.r) || 0) === r ? 'selected' : ''}>${r ? String(r).replace('.', ',') + ' m' : 'Nenhuma'}</option>`).join('')}</select></div>
        ${t.aura && t.aura.r ? `<div class="tp-swatches">${RING_COLORS.map(([c, n]) => `<button class="tp-sw ${(t.aura.color || '#fdd835') === c ? 'on' : ''}" data-aura="${c}" title="${n}" style="background:${c}"></button>`).join('')}${customSw('auraColor', t.aura.color || '#fdd835', RING_COLORS)}</div>` : ''}`);
  const draw = () => {
    const body = { conds: condsTab, look: lookTab, aura: auraTab, vision: visionSec }[tab]();
    // número de condições/aura ativa aparece na própria aba
    const badge = (k) => (k === 'conds' && t.conditions.length ? `<i>${t.conditions.length}</i>` : k === 'aura' && t.aura && t.aura.r ? '<i>•</i>' : '');
    el.innerHTML = `<div class="tp-head"><span class="tp-dot" style="background:${esc(t.color || '#888')}"></span><b>${esc(t.name || 'Token')}</b><span class="spacer"></span><button class="tp-x" data-a="close" title="Fechar">${icon('x', 'sm')}</button></div>
      <div class="tp-tabs">${tabs.map(([k, l, ic]) => `<button type="button" class="${tab === k ? 'on' : ''}" data-tab="${k}" title="${l}">${icon(ic, 'sm')}<span>${l}</span>${badge(k)}</button>`).join('')}</div>
      ${body}`;
    el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => {
      tab = lastTab = b.dataset.tab;
      draw();
    }));
    bind();
  };

  const bind = () => {
    el.querySelector('[data-a=close]').onclick = closeTokenPanel;
    // visão e luz
    const setVision = (patch) => {
      const v = visionOf(t);
      apply({ vision: Object.assign({ on: v.on, range: v.range, dv: v.dv, cone: v.cone, shared: v.shared }, patch) });
      draw();
    };
    el.querySelectorAll('[data-v]').forEach((inp) => (inp.onchange = () => setVision({ [inp.dataset.v]: inp.type === 'checkbox' ? inp.checked : Number(inp.value) })));
    el.querySelectorAll('[data-dv]').forEach((b) => (b.onclick = () => setVision({ dv: Number(b.dataset.dv) })));
    el.querySelectorAll('[data-cone]').forEach((b) => (b.onclick = () => setVision({ cone: Number(b.dataset.cone) })));
    el.querySelectorAll('[data-light]').forEach((b) => (b.onclick = () => {
      const p2 = LIGHTS.find((x) => x[0] === b.dataset.light);
      const fire = ['candle', 'torch', 'lamp'].includes(p2 && p2[0]);
      apply({ light: p2 && p2[3] ? Object.assign({ bright: p2[2], dim: p2[3] }, fire ? { color: '#ffb74d', flicker: true } : p2[0] === 'spell' ? { color: '#ffe082' } : {}) : null });
      draw();
    }));
    el.querySelectorAll('[data-lcolor]').forEach((b) => (b.onclick = () => {
      const L = lightOf(t);
      if (!L) return;
      apply({ light: Object.assign({}, L, { color: b.dataset.lcolor || undefined }) });
      draw();
    }));
    const lf = el.querySelector('[data-lflick]');
    if (lf) lf.onchange = () => {
      const L = lightOf(t);
      if (L) apply({ light: Object.assign({}, L, { flicker: lf.checked }) });
    };
    el.querySelectorAll('[data-l]').forEach((inp) => (inp.onchange = () => {
      const L = lightOf(t) || { bright: 0, dim: 0 };
      L[inp.dataset.l] = Math.max(0, Number(inp.value) || 0);
      if (L.dim < L.bright) L.dim = L.bright;
      apply({ light: L.dim > 0 ? L : null });
      draw();
    }));
    el.querySelectorAll('[data-cond]').forEach((b) => (b.onclick = () => {
      const c = b.dataset.cond;
      const list = t.conditions.includes(c) ? t.conditions.filter((x) => x !== c) : [...t.conditions, c];
      apply({ conditions: list });
      draw();
    }));
    const cl = el.querySelector('[data-a=clearConds]');
    if (cl) cl.onclick = () => {
      apply({ conditions: [] });
      draw();
    };
    el.querySelectorAll('[data-ring]').forEach((b) => (b.onclick = () => {
      const c = b.dataset.ring;
      apply({ rings: t.rings.includes(c) ? t.rings.filter((x) => x !== c) : [...t.rings, c].slice(-4) });
      draw();
    }));
    if (!full) return;
    el.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => {
      apply({ color: b.dataset.color });
      draw();
    }));
    el.querySelectorAll('[data-size]').forEach((b) => (b.onclick = () => {
      apply({ size: Number(b.dataset.size) });
      draw();
    }));
    el.querySelectorAll('[data-rot]').forEach((b) => (b.onclick = () => {
      apply({ rotation: (((Number(t.rotation || 0) + Number(b.dataset.rot)) % 360) + 360) % 360 });
      draw();
    }));
    el.querySelectorAll('[data-aura]').forEach((b) => (b.onclick = () => {
      apply({ aura: { r: t.aura.r, color: b.dataset.aura } });
      draw();
    }));
    el.querySelectorAll('[data-pick]').forEach((inp) => {
      let tmc = null;
      inp.oninput = () => {
        inp.parentElement.style.background = inp.value;
        clearTimeout(tmc);
        tmc = setTimeout(() => {
          if (inp.dataset.pick === 'tokColor') apply({ color: inp.value });
          else apply({ aura: { r: t.aura.r, color: inp.value } });
        }, 120);
      };
      inp.onchange = () => draw();
    });
    let tm = null;
    el.querySelectorAll('[data-k]').forEach((inp) => {
      const k = inp.dataset.k;
      const run = (final) => {
        if (inp.type === 'checkbox') {
          apply({ [k]: inp.checked });
          return draw();
        }
        if (k === 'auraR') {
          const r = Number(inp.value);
          apply({ aura: r ? { r, color: (t.aura && t.aura.color) || '#fdd835' } : null });
          return draw();
        }
        let v = Number(inp.value);
        if (inp.value === '' || !Number.isFinite(v)) return;
        if (k === 'size') v = Math.max(0.25, Math.min(12, v));
        if (k === 'rotation') el.querySelector('.tp-val').textContent = v + '°';
        clearTimeout(tm);
        const go = () => {
          apply({ [k]: v });
          if (final && k === 'size') draw();
        };
        if (final) go();
        else tm = setTimeout(go, 120);
      };
      inp.oninput = () => run(false);
      inp.onchange = () => run(true);
    });
  };

  draw();
  document.body.appendChild(el);
  // posiciona ao lado do clique, sem sair da tela
  const place = () => {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x + 14)) + 'px';
    el.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, y - 40)) + 'px';
  };
  place();
  new ResizeObserver(place).observe(el);

  const onDown = (e) => {
    if (!el.contains(e.target)) closeTokenPanel();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') closeTokenPanel();
  };
  setTimeout(() => document.addEventListener('pointerdown', onDown, true), 0);
  document.addEventListener('keydown', onKey);
  current = () => {
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey);
    el.remove();
    current = null;
  };
}
