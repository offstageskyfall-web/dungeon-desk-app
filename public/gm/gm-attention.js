// Fila de chamados dos jogadores: quem aperta "Chamar o Mestre" entra no fim da fila. O painel aparece no topo
// da tela (em qualquer menu do app), com som a cada chamado novo. "Atender" tira o primeiro da fila e avisa o
// jogador; o × tira qualquer um; "Limpar" esvazia a fila.
import { esc, icon } from '/shared/util.js';

let ac = null;
function chime() {
  try {
    ac = ac || new AudioContext();
    if (ac.state === 'suspended') ac.resume();
    const t = ac.currentTime;
    // duas notas suaves, como um sininho
    [[988, 0], [1319, 0.13]].forEach(([f, d]) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.18, t + d + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.55);
      o.connect(g).connect(ac.destination);
      o.start(t + d);
      o.stop(t + d + 0.6);
    });
  } catch {}
}

const ago = (at) => {
  const s = Math.round((Date.now() - at) / 1000);
  return s < 60 ? 'agora' : s < 3600 ? `há ${Math.round(s / 60)} min` : `há ${Math.round(s / 3600)} h`;
};

export function initAttention(socket) {
  const box = document.createElement('div');
  box.className = 'attn-stack';
  box.setAttribute('aria-live', 'polite');
  attnWrap().appendChild(box);
  let list = [];
  let min = false; // painel recolhido (só o contador)
  const draw = () => {
    if (!list.length) {
      box.innerHTML = '';
      return;
    }
    const [first, ...rest] = list;
    box.innerHTML = `<div class="attn-q${min ? ' min' : ''}">
      <div class="attn-qh">${icon('hand', 'sm')} <b>Fila de chamados</b><span class="attn-n">${list.length}</span><span class="spacer"></span>
        ${list.length > 1 ? '<button class="attn-lnk" data-all title="Tirar todos da fila">Limpar</button>' : ''}
        <button class="attn-lnk" data-min title="${min ? 'Mostrar a fila' : 'Recolher'}">${icon(min ? 'chevron-down' : 'chevron-up', 'sm')}</button></div>
      <div class="attn-item first" data-id="${esc(first.id)}">
        <span class="attn-pos">1º</span><span class="attn-ic${first.portrait ? ' img' : ''}" style="--pc:${esc(first.color || '#e40712')}${first.portrait ? `;background-image:url(&quot;${esc(String(first.portrait).replace(/["\\]/g, ''))}&quot;)` : ''}">${icon('hand')}</span>
        <span class="attn-tx"><b>${esc(first.name)}</b> está chamando você<small>Próximo • ${ago(first.at)}</small></span>
        <button class="btn small primary" data-ok="${esc(first.id)}" title="Atender: tira da fila e avisa o jogador">${icon('check', 'sm')} Atender</button></div>
      ${rest.length ? `<ol class="attn-rest">${rest.map((c, i) => `<li data-id="${esc(c.id)}"><span class="attn-pos">${i + 2}º</span><i class="attn-dot${c.portrait ? ' img' : ''}" style="background:${esc(c.color || '#e40712')}${c.portrait ? ` url(&quot;${esc(String(c.portrait).replace(/["\\]/g, ''))}&quot;) center/cover no-repeat` : ''}"></i><span class="attn-nm">${esc(c.name)}</span><small>${ago(c.at)}</small>
          <button class="attn-x" data-ok="${esc(c.id)}" title="Atender ${esc(c.name)} fora da ordem">${icon('check', 'sm')}</button><button class="attn-x" data-rm="${esc(c.id)}" title="Tirar ${esc(c.name)} da fila">${icon('x', 'sm')}</button></li>`).join('')}</ol>` : ''}
    </div>`;
    box.querySelectorAll('[data-ok],[data-rm]').forEach((b) => (b.onclick = () => socket.emit('attention:clear', b.dataset.ok || b.dataset.rm)));
    const all = box.querySelector('[data-all]');
    if (all) all.onclick = () => socket.emit('attention:clear', null);
    box.querySelector('[data-min]').onclick = () => {
      min = !min;
      draw();
    };
  };
  socket.on('attention', (l) => {
    list = Array.isArray(l) ? l : [];
    draw();
  });
  socket.on('attention:ping', (c) => {
    chime();
    if (min) {
      min = false;
      draw();
    }
    requestAnimationFrame(() => {
      const el = c && box.querySelector(`[data-id="${CSS.escape(c.id)}"]`);
      if (el) {
        el.classList.remove('ping');
        void el.offsetWidth;
        el.classList.add('ping');
      }
    });
  });
  // atualiza o "há X min"
  setInterval(() => list.length && draw(), 30000);
}

// Pedir atenção: o Mestre chama o foco de todos quando a mesa está divagando. Os jogadores veem um aviso em tela
// cheia e respondem "Estou aqui"; aqui o Mestre acompanha quem já voltou. Quando todos respondem, fecha sozinho.
// Qualquer botão com [data-focus-call] na tela (barra lateral, mesa) faz o pedido.
export function initFocus(socket, toast) {
  const box = document.createElement('div');
  box.className = 'attn-stack focus-stack';
  box.setAttribute('aria-live', 'polite');
  attnWrap().appendChild(box);
  let st = null;
  let doneTm = null;
  const paintBtns = () => document.body.classList.toggle('focus-on', !!st);
  const draw = () => {
    paintBtns();
    clearTimeout(doneTm);
    if (!st) {
      box.innerHTML = '';
      return;
    }
    const ps = st.players || [];
    const ok = ps.filter((p) => p.ok).length;
    const all = ps.length > 0 && ok === ps.length;
    box.innerHTML = `<div class="attn-q focus-q${all ? ' done' : ''}">
      <div class="attn-qh">${icon('focus', 'sm')} <b>Pedido de atenção</b><span class="attn-n">${ok}/${ps.length}</span><span class="spacer"></span>
        <button class="attn-lnk" data-end title="Encerrar o pedido e fechar o aviso de todos">${all ? 'Fechar' : 'Encerrar'}</button></div>
      <div class="focus-body">${all ? `<p class="focus-all">${icon('check', 'sm')} Todos atentos</p>` : ps.length ? '' : '<p class="muted small">Nenhum jogador conectado agora.</p>'}
        <div class="focus-list">${ps.map((p) => `<span class="focus-p${p.ok ? ' ok' : ''}" style="--pc:${esc(p.color || '#888')}" title="${p.ok ? 'Respondeu: estou aqui' : 'Ainda não respondeu'}">${icon(p.ok ? 'check' : 'circle-dashed', 'sm')}${esc(p.name)}</span>`).join('')}</div></div>
    </div>`;
    box.querySelector('[data-end]').onclick = () => socket.emit('focus:end');
    if (all) doneTm = setTimeout(() => socket.emit('focus:end'), 4000);
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-focus-call]');
    if (!b) return;
    e.preventDefault();
    if (st) return socket.emit('focus:end');
    socket.emit('focus:call');
    if (toast) toast('Pedido de atenção enviado a todos os jogadores');
  });
  socket.on('focus:state', (s) => {
    st = s && typeof s === 'object' ? s : null;
    draw();
  });
}

// coluna no topo da tela onde ficam a fila de chamados e o pedido de atenção (um abaixo do outro)
function attnWrap() {
  let w = document.querySelector('.attn-wrap');
  if (!w) {
    w = document.createElement('div');
    w.className = 'attn-wrap';
    document.body.appendChild(w);
  }
  return w;
}
