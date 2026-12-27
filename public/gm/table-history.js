// Desfazer / refazer da mesa do Mestre (Ctrl+Z / Ctrl+Y): tokens, desenhos, moldes de área e armadilhas.
// Antes de cada ação do Mestre guarda uma foto do estado (como o servidor confirmou por último). Ações em
// sequência rápida (arrastar, mexer em vários tokens) viram um passo só. A névoa e as paredes têm o próprio Ctrl+Z.
import { toast } from '/shared/util.js';

const TRACK = new Set(['token:upsert', 'token:delete', 'token:move', 'token:order', 'draw:add', 'draw:upd', 'draw:del', 'draw:clear', 'tpl:add', 'tpl:del', 'tpl:clear', 'trap:upsert', 'trap:delete']);
const MAX = 60;
const GAP = 600; // ms sem ações = começa um passo novo

const pick = (t) => JSON.parse(JSON.stringify({ tokens: (t && t.tokens) || [], drawings: (t && t.drawings) || [], templates: (t && t.templates) || [], traps: (t && t.traps) || [] }));

export function initTableHistory(session, { onChange, isActive } = {}) {
  const socket = session.socket;
  if (socket.__hist) return socket.__hist;
  const undo = [];
  const redo = [];
  // último estado confirmado pelo servidor: é o "antes" da próxima ação.
  // (Antes só era atualizado se a confirmação chegasse depois da pausa entre ações; como o servidor
  // confirma na hora, a foto ficava velha e o Ctrl+Z voltava várias ações de uma vez.)
  let stable = pick(session.state.table);
  let lastEv = 0;
  const changed = () => onChange && onChange({ undo: undo.length, redo: redo.length });

  socket.on('init', (d) => {
    if (d && d.table) stable = pick(d.table);
  });
  socket.on('table', (t) => {
    stable = pick(t);
  });
  socket.on('token:pos', ({ id, x, y }) => {
    const tk = stable.tokens.find((t) => t.id === id);
    if (tk) Object.assign(tk, { x, y });
  });

  const emit = socket.emit.bind(socket);
  socket.emit = (ev, ...args) => {
    if (TRACK.has(ev)) {
      const now = Date.now();
      if (now - lastEv > GAP) {
        undo.push(pick(stable)); // cópia: os ecos de posição seguintes não podem mexer na foto guardada
        if (undo.length > MAX) undo.shift();
        redo.length = 0;
        changed();
      }
      lastEv = now;
    }
    return emit(ev, ...args);
  };

  const apply = (snap) => {
    lastEv = 0;
    stable = snap;
    emit('table:restore', snap);
  };
  const api = {
    undo() {
      if (!undo.length) return toast('Nada para desfazer na mesa');
      redo.push(pick(session.state.table));
      apply(undo.pop());
      changed();
    },
    redo() {
      if (!redo.length) return toast('Nada para refazer');
      undo.push(pick(session.state.table));
      apply(redo.pop());
      changed();
    },
    counts: () => ({ undo: undo.length, redo: redo.length }),
    // trocou de cena: o histórico da cena anterior não vale mais
    clear() {
      undo.length = 0;
      redo.length = 0;
      lastEv = 0;
      changed();
    }
  };
  socket.__hist = api;

  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    const a = document.activeElement;
    if (a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    if (isActive && !isActive()) return;
    const map = session.map;
    if (map && (map.fogTool || map.wallTool)) return; // névoa e paredes têm o próprio Ctrl+Z
    e.preventDefault();
    if (k === 'y' || (k === 'z' && e.shiftKey)) api.redo();
    else api.undo();
  });
  return api;
}
