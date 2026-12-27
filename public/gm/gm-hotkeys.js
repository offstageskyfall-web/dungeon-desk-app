// Atalhos de teclado do Mestre: tocar botões de som e controlar a música sem usar o mouse.
// O atalho de cada botão fica salvo no próprio botão (pad.key); os de controle, neste computador.
import { esc, icon, toast } from '/shared/util.js';
import { getPads, playPad, stopMusic, togglePause, stopLayers } from './gm-music.js';
import { ctx } from './gm.js';

const AKEY = 'mdm.hotkeyActions';
export const ACTIONS = [
  { id: 'pause', label: 'Pausar / continuar a música' },
  { id: 'stop', label: 'Parar a música principal para todos' },
  { id: 'layers', label: 'Parar todas as camadas (sons tocando junto)' },
  { id: 'center', label: 'Centralizar a mesa virtual (mapa inteiro na tela)', def: 'C' },
  // ferramentas da mesa (uma letra cada, como nas mesas virtuais conhecidas)
  { id: 'select', label: 'Mesa: selecionar (fecha a ferramenta aberta)', def: 'V', table: true },
  { id: 'ruler', label: 'Mesa: medir distância (régua com paradas)', def: 'R', table: true },
  { id: 'draw', label: 'Mesa: desenho', def: 'D', table: true },
  { id: 'text', label: 'Mesa: rótulo de texto no mapa', def: 'T', table: true },
  { id: 'tpl', label: 'Mesa: área de efeito', def: 'A', table: true },
  { id: 'fog', label: 'Mesa: visão, paredes e clima', def: 'F', table: true },
  { id: 'snap', label: 'Mesa: ímã da grade (liga/desliga)', def: 'G', table: true },
  { id: 'scenes', label: 'Mesa: cenas', def: 'S', table: true },
  { id: 'fullscreen', label: 'Mesa: tela cheia (só o mapa; a mesma tecla volta)', def: 'Z', table: true },
  { id: 'help', label: 'Mesa: mostrar todos os atalhos', def: 'Shift+?', table: true }
];
// teclas que o app já usa e não podem virar atalho
const RESERVED = new Set(['M', 'F5', 'F12', 'Escape', 'Tab', 'Enter']);

export function getActionKeys() {
  try {
    // atalhos padrão (dá para trocar ou apagar em Configurações › Atalhos)
    const saved = JSON.parse(localStorage.getItem(AKEY)) || {};
    const out = {};
    for (const a of ACTIONS) if (a.def && !(a.id in saved)) out[a.id] = a.def;
    return Object.assign(out, saved);
  } catch {
    return {};
  }
}
export function setActionKey(id, combo) {
  let m = {};
  try {
    m = JSON.parse(localStorage.getItem(AKEY)) || {};
  } catch {}
  // sem atalho fica salvo como null (assim um atalho padrão apagado não volta)
  m[id] = combo || null;
  try {
    localStorage.setItem(AKEY, JSON.stringify(m));
  } catch {}
}

// "Ctrl+Shift+1", "F2", "Alt+Q"... a partir de um evento de teclado
export function comboFromEvent(e) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
  let k = e.code.startsWith('Key') ? e.code.slice(3) : e.code.startsWith('Digit') ? e.code.slice(5) : e.code.startsWith('Numpad') ? 'Num' + e.code.slice(6) : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (k === ' ') k = 'Espaço';
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
}

// Quem já usa esta combinação? (para avisar e evitar duplicados)
export function whoUses(combo, except) {
  if (!combo) return null;
  const pad = getPads().find((p) => p.key === combo && p.id !== except);
  if (pad) return `o botão "${pad.name}"`;
  const acts = getActionKeys();
  const a = ACTIONS.find((x) => acts[x.id] === combo && x.id !== except);
  return a ? `"${a.label}"` : null;
}

// Abre uma janelinha esperando a tecla; devolve a combinação, '' para limpar ou null se cancelou
export function captureKey(title) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal hk-capture';
    dlg.innerHTML = `<form method="dialog"><h3>${icon('keyboard')} ${esc(title)}</h3>
      <p class="hk-wait">Pressione a tecla ou combinação (ex.: F1, 1, Ctrl+Q)…</p>
      <div class="modal-actions"><button type="button" class="btn ghost" data-a="clear">Sem atalho</button><span class="spacer"></span><button class="btn" value="cancel">Cancelar</button></div></form>`;
    document.body.appendChild(dlg);
    const done = (v) => {
      document.removeEventListener('keydown', onKey, true);
      dlg.close();
      dlg.remove();
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') return done(null);
      const c = comboFromEvent(e);
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      if (RESERVED.has(c)) {
        dlg.querySelector('.hk-wait').textContent = `"${c}" já é usada pelo app. Escolha outra.`;
        return;
      }
      done(c);
    };
    document.addEventListener('keydown', onKey, true);
    dlg.querySelector('[data-a=clear]').onclick = () => done('');
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      done(null);
    });
    dlg.showModal();
  });
}

// Ouve o teclado no app do Mestre (fora de campos de texto e de janelas abertas)
let started = false;
export function initHotkeys() {
  if (started) return;
  started = true;
  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.defaultPrevented) return;
    const el = document.activeElement;
    if (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    const c = comboFromEvent(e);
    if (!c) return;
    const pad = getPads().find((p) => p.key === c);
    if (pad) {
      e.preventDefault();
      playPad(pad);
      toast(`♪ ${pad.name}`);
      return;
    }
    const acts = getActionKeys();
    if (acts.pause === c) {
      e.preventDefault();
      togglePause();
    } else if (acts.stop === c) {
      e.preventDefault();
      stopMusic();
    } else if (acts.layers === c) {
      e.preventDefault();
      stopLayers();
    } else if (acts.center === c && ctx.view === 'table' && ctx.session && ctx.session.map) {
      e.preventDefault();
      ctx.session.map.fitView();
    } else if (ctx.view === 'table' && ctx.session && ctx.session.map) {
      const a = ACTIONS.find((x) => x.table && acts[x.id] === c);
      if (a) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('mdm:table-tool', { detail: a.id }));
      }
    }
  });
}
