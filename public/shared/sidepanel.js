// Painel lateral: chat de texto e rolagens. Os dados são escolhidos clicando (ficam vermelhos, cada clique soma
// mais um; botão direito tira um) e rolados juntos no botão Rolar. Um "+5" digitado no chat vira bônus da rolagem.
import { esc, timeStr, toast, icon } from './util.js';
import { getAudioSettings, saveAudioSettings } from './audio-settings.js';
import { DICE_SKINS, skinById, getDiceColor, getDiceColor2, getDiceSkin, setDicePrefs, skinSwatch } from './dice-skins.js';
import { skinThumbCached, skinThumbAsync, prewarmSkinThumbs } from './dice3d.js';

// quantas mensagens o chat mostra (as mesmas 300 que o servidor guarda)
export const MAX_MSGS = 300;

export function msgHTML(m) {
  const who = `<b style="color:${esc(m.color)}">${esc(m.fromName)}</b>`;
  const tag = m.whisper ? `<span class="tag">${icon('lock', 'sm')} ${m.from === 'gm' ? 'oculto' : 'privado'}</span>` : '';
  if (m.roll) {
    const cls = m.roll.crit === 'crit' ? 'crit' : m.roll.crit === 'fumble' ? 'fumble' : '';
    const bd = esc(m.breakdown).replace(/~(\d+)~/g, '<s>$1</s>');
    const critTag = m.roll.crit === 'crit' ? ' <span class="tag" style="color:var(--green)">crítico</span>' : m.roll.crit === 'fumble' ? ' <span class="tag" style="color:var(--accent)">falha</span>' : '';
    return `<div class="msg roll ${cls}"><div class="meta">${who} ${tag}${critTag}<time>${timeStr(m.ts)}</time></div>
      <div class="roll-body"><span class="total">${m.roll.total}</span><span class="rdesc">${m.label ? `<b>${esc(m.label)}</b><br>` : ''}${esc(m.roll.expr)}<br><small>${bd}</small></span></div></div>`;
  }
  return `<div class="msg ${m.whisper ? 'whisper' : ''}" style="border-left-color:${esc(m.color)}"><div class="meta">${who} ${tag}<time>${timeStr(m.ts)}</time></div><div class="text">${esc(m.text)}</div></div>`;
}

// Skin e cor dos dados 3D escolhidas por cada pessoa (lembradas neste aparelho; ver dice-skins.js)
const diceColor = getDiceColor;
let skinPop = null;
function closeSkinPop() {
  if (skinPop) skinPop.remove();
  skinPop = null;
}
// botão de skin: amostra da skin atual
function paintSkinButtons() {
  const s = skinById(getDiceSkin());
  const img = skinThumbCached(s.id, getDiceColor(), getDiceColor2(), 48);
  // prévia ainda não feita: mostra a amostra de cor agora e troca pela prévia 3D quando ficar pronta
  if (!img) skinThumbAsync(s.id, getDiceColor(), getDiceColor2(), 48, true).then((u) => u && skinById(getDiceSkin()).id === s.id && paintSkinButtons());
  document.querySelectorAll('.dr-skin').forEach((b) => {
    const i = b.querySelector('i');
    i.style.background = img ? `url(${img}) center/contain no-repeat` : skinSwatch(s, getDiceColor(), getDiceColor2());
    b.title = `Dados 3D: tema ${s.name}. Clique para trocar o tema (todos veem)`;
  });
}
function openSkinPop(btn) {
  if (skinPop) return closeSkinPop();
  const pop = document.createElement('div');
  pop.className = 'skin-pop';
  const draw = () => {
    const cur = getDiceSkin();
    const col = getDiceColor();
    const col2 = getDiceColor2();
    const thumb = (s) => skinThumbCached(s.id, col, col2, 72);
    // agrupados pelo estilo (mesclados, perolados, salpicados...)
    const groups = [...new Set(DICE_SKINS.map((s) => s.group))];
    pop.innerHTML = `<div class="sp-head"><b>Tema dos dados</b><small>Todos veem os seus dados assim</small></div>
      <div class="sp-list">${groups.map((g) => `<div class="sp-gname">${esc(g)}</div><div class="sp-grid">${DICE_SKINS.filter((s) => s.group === g).map((s) => `<button type="button" class="sp-skin ${s.id === cur ? 'on' : ''}" data-skin="${s.id}" title="${esc(s.name)}">${thumb(s) ? `<img src="${thumb(s)}" alt="">` : `<i data-pending style="background:${skinSwatch(s, col, col2)}"></i>`}<span>${esc(s.name)}</span></button>`).join('')}</div>`).join('')}</div>
      <div class="sp-color"><label><span>Sua cor</span><input type="color" data-c="1" value="${esc(col)}"></label><label><span>Segunda cor <small>(mesclado)</small></span><input type="color" data-c="2" value="${esc(col2)}"></label></div>`;
    pop.querySelectorAll('.sp-skin [data-pending]').forEach((i) => {
      const id = i.closest('[data-skin]').dataset.skin;
      skinThumbAsync(id, col, col2, 72, true).then((u) => {
        if (!u || !i.isConnected) return;
        const im = document.createElement('img');
        im.src = u;
        im.alt = '';
        i.replaceWith(im);
      });
    });
    pop.querySelectorAll('[data-skin]').forEach((b) => (b.onclick = () => {
      setDicePrefs({ skin: b.dataset.skin });
      paintSkinButtons();
      draw();
    }));
    // as cores mudam só as prévias dos temas "na sua cor". Arrastar na barra de cores dispara dezenas de eventos
    // por segundo: a cor só é aplicada (prévias 3D e envio para a mesa) quando o indicador para por um instante
    // ou quando o seletor fecha.
    pop.querySelectorAll('input[type=color]').forEach((ci) => {
      let tm = 0;
      let last = ci.value;
      const apply = () => {
        clearTimeout(tm);
        tm = 0;
        if (ci.value === last) return;
        last = ci.value;
        setDicePrefs(ci.dataset.c === '2' ? { color2: ci.value } : { color: ci.value });
        paintSkinButtons();
        for (const id of ['sua-cor', 'mescla-sua']) {
          skinThumbAsync(id, getDiceColor(), getDiceColor2(), 72, true).then((u) => {
            const im = pop.querySelector(`[data-skin="${id}"] img`);
            if (im && u) im.src = u;
          });
        }
      };
      ci.oninput = () => {
        clearTimeout(tm);
        tm = setTimeout(apply, 300);
      };
      ci.onchange = apply;
    });
  };
  draw();
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  pop.style.top = (r.top - h - 8 > 8 ? r.top - h - 8 : Math.min(window.innerHeight - h - 8, r.bottom + 8)) + 'px';
  skinPop = pop;
  setTimeout(() => {
    const away = (e) => {
      if (!pop.isConnected) return document.removeEventListener('pointerdown', away, true);
      if (!pop.contains(e.target) && !btn.contains(e.target)) {
        closeSkinPop();
        document.removeEventListener('pointerdown', away, true);
      }
    };
    document.addEventListener('pointerdown', away, true);
  }, 0);
}

export function createSidePanel(root, { socket, isGM, collapsible = false }) {
  root.innerHTML = `
    <section class="chat">
      <div class="chat-head">${icon('message-square', 'sm')} Chat e rolagens${collapsible ? `<span class="spacer"></span><span class="chat-unread" hidden></span><button type="button" class="chat-min"></button>` : ''}</div>
      <div class="chat-log"></div>
      <div class="dice-quick">
        ${['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'].map((d) => `<button type="button" class="die" data-d="${d}" title="Clique para escolher (botão direito tira um)">${d}<i class="die-n"></i></button>`).join('')}
        <button type="button" class="die adv" data-d="d20adv" title="d20 com vantagem">VAN<i class="die-n"></i></button><button type="button" class="die dis" data-d="d20dis" title="d20 com desvantagem">DES<i class="die-n"></i></button>
      </div>
      <div class="dice-roll">
        <button type="button" class="btn primary small dr-go" disabled>${icon('dices', 'sm')} <span>Escolha os dados</span></button>
        <button type="button" class="btn small ghost dr-clear" title="Limpar seleção" hidden>${icon('x', 'sm')}</button>
        <button type="button" class="dr-skin" title="Skin e cor dos seus dados 3D (todos veem)"><i></i></button>
        ${isGM ? '<button type="button" class="btn small ghost dr-mute"></button>' : ''}
      </div>
      <form class="chat-form">
        <input name="msg" autocomplete="off" placeholder="Mensagem, +5 de bônus ou /r 2d6+3">
        ${isGM ? `<label class="priv" title="Rolagens e mensagens só para você"><input type="checkbox" name="priv">${icon('lock', 'sm')}</label>` : ''}
        <button class="btn primary icon" title="Enviar">${icon('send', 'sm')}</button>
      </form>
    </section>`;

  const log = root.querySelector('.chat-log');
  const form = root.querySelector('.chat-form');
  // O chat fica "grudado" no fim (mensagens novas aparecem) até a pessoa rolar para cima para ler as antigas.
  // Vale também quando as mensagens chegaram com o chat escondido (jogador na tela Início, aba do mapa no
  // celular): rolar algo escondido não faz efeito, então rola ao aparecer.
  let stick = true;
  const nearEnd = () => log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
  const toEnd = () => (log.scrollTop = log.scrollHeight);
  // O servidor guarda as últimas 300 mensagens, e a tela também: numa sessão longa a lista crescia sem fim e pesava,
  // principalmente no celular. Quem está lendo mensagens antigas não vê o texto pular quando as do topo saem.
  const trim = () => {
    if (log.childElementCount <= MAX_MSGS) return;
    const ref = log.lastElementChild;
    const y0 = ref.getBoundingClientRect().top;
    while (log.childElementCount > MAX_MSGS) log.firstElementChild.remove();
    if (!stick) log.scrollTop += ref.getBoundingClientRect().top - y0;
  };
  log.addEventListener('scroll', () => log.clientHeight && (stick = nearEnd()), { passive: true });
  if (window.ResizeObserver) new ResizeObserver(() => stick && log.clientHeight && toEnd()).observe(log);
  // som dos dados ligado/desligado (só neste aparelho). Jogadores controlam o volume dos dados no botão Áudio, lá em cima.
  const muteBtn = root.querySelector('.dr-mute');
  const paintMute = () => {
    if (!muteBtn) return;
    const on = getAudioSettings().diceSound;
    muteBtn.innerHTML = icon(on ? 'volume-2' : 'volume-x', 'sm');
    muteBtn.classList.toggle('is-muted', !on);
    muteBtn.title = on ? 'Silenciar o som dos dados (só para você)' : 'Ligar o som dos dados';
  };
  paintMute();
  if (muteBtn) muteBtn.onclick = () => saveAudioSettings({ diceSound: !getAudioSettings().diceSound });
  window.addEventListener('mdm:audio-settings', paintMute);

  // Recolher/expandir (como a voz da mesa), lembrado entre sessões; conta mensagens novas enquanto recolhido
  let collapsed = false;
  let unread = 0;
  const minBtn = root.querySelector('.chat-min');
  const badge = root.querySelector('.chat-unread');
  const setCollapsed = (on) => {
    collapsed = on;
    root.classList.toggle('collapsed', on);
    minBtn.innerHTML = icon(on ? 'chevron-up' : 'chevron-down', 'sm');
    minBtn.title = on ? 'Expandir chat' : 'Recolher chat';
    if (!on) {
      unread = 0;
      badge.hidden = true;
      stick = true;
      toEnd();
    }
    try {
      localStorage.setItem('mdm.chatMin', on ? '1' : '0');
    } catch {}
  };
  if (collapsible) {
    let start = false;
    try {
      start = localStorage.getItem('mdm.chatMin') === '1';
    } catch {}
    setCollapsed(start);
    minBtn.onclick = () => setCollapsed(!collapsed);
  }
  const bump = () => {
    if (!collapsible || !collapsed) return;
    unread++;
    badge.textContent = unread > 99 ? '99+' : unread;
    badge.hidden = false;
  };

  const priv = () => !!(isGM && form.priv && form.priv.checked);
  const roll = (expr, label, hidden = priv()) => {
    socket.emit('chat:roll', { expr, label, hidden, diceColor: diceColor(), diceColor2: getDiceColor2(), diceSkin: getDiceSkin() }, (r) => {
      if (!r.ok) toast(r.error, 'error');
    });
  };
  // Seleção de dados: { d6: 2, d20adv: 1, ... }
  const ORDER = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100', 'd20adv', 'd20dis'];
  const sel = {};
  const goBtn = root.querySelector('.dr-go');
  const clearBtn = root.querySelector('.dr-clear');
  const MOD = /^\s*([+-])\s*(\d+)\s*$/;
  const selExpr = () => ORDER.filter((d) => sel[d]).map((d) => (d.startsWith('d20') && d.length > 3 ? (sel[d] > 1 ? Array(sel[d]).fill(d).join('+') : d) : `${sel[d]}${d}`)).join('+');
  const modOf = () => {
    const m = MOD.exec(form.msg.value);
    return m ? `${m[1]}${m[2]}` : '';
  };
  const drawSel = () => {
    root.querySelectorAll('.dice-quick .die').forEach((b) => {
      const n = sel[b.dataset.d] || 0;
      b.classList.toggle('picked', n > 0);
      b.querySelector('.die-n').textContent = n > 1 ? n : '';
    });
    const ex = selExpr();
    goBtn.disabled = !ex;
    goBtn.querySelector('span').textContent = ex ? `Rolar ${ex}${modOf()}` : 'Escolha os dados';
    clearBtn.hidden = !ex;
  };
  const clearSel = () => {
    Object.keys(sel).forEach((k) => delete sel[k]);
    drawSel();
  };
  root.querySelectorAll('.dice-quick .die').forEach((b) => {
    b.onclick = () => {
      sel[b.dataset.d] = Math.min(20, (sel[b.dataset.d] || 0) + 1);
      drawSel();
    };
    b.oncontextmenu = (e) => {
      e.preventDefault();
      if (sel[b.dataset.d]) sel[b.dataset.d]--;
      if (!sel[b.dataset.d]) delete sel[b.dataset.d];
      drawSel();
    };
  });
  const rollSelection = () => {
    const ex = selExpr();
    if (!ex) return false;
    roll(ex + modOf(), '');
    if (modOf()) form.msg.value = '';
    clearSel();
    return true;
  };
  goBtn.onclick = rollSelection;
  root.querySelector('.dr-skin').onclick = (e) => openSkinPop(e.currentTarget);
  paintSkinButtons();
  prewarmSkinThumbs(getDiceColor(), getDiceColor2());
  clearBtn.onclick = clearSel;
  form.msg.addEventListener('input', drawSel);

  form.onsubmit = (e) => {
    e.preventDefault();
    const text = form.msg.value.trim();
    if (!text) return void rollSelection();
    if (MOD.test(text)) {
      if (!rollSelection()) toast('Escolha os dados antes do bônus (clique nos botões dos dados)', 'error');
      return;
    }
    const m = /^\/(r|roll|rolar)\s+(\S+)\s*(.*)$/i.exec(text);
    if (m) roll(m[2], m[3]);
    else socket.emit('chat:send', { text, toGM: priv() });
    form.msg.value = '';
  };

  return {
    setMessages(list) {
      log.innerHTML = list.map(msgHTML).join('');
      stick = true;
      toEnd();
    },
    addMessage(m) {
      log.insertAdjacentHTML('beforeend', msgHTML(m));
      trim();
      if (stick) toEnd();
      bump();
    },
    clear() {
      log.innerHTML = '';
    },
    roll
  };
}
