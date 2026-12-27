// Malha de ícones de RPG como camada de CSS (a mesma da entrada do jogador, em versão leve).
// Monta um ladrilho SVG uma vez e põe em --mesh-a (ícones comuns) e --mesh-b (os vermelhos) no :root.
// Uso: class="mesh" (fundo de faixa) ou class="mesh-frame" (faixa de ícones na borda superior). Ver style.css.
import { poissonTile, TILE } from './floating-bg.js';

let started = false;

export function initMesh() {
  if (started) return;
  started = true;
  fetch('/shared/bg-icons.svg')
    .then((r) => r.text())
    .then((txt) => {
      const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
      const syms = {};
      for (const s of doc.querySelectorAll('symbol')) syms[s.id.replace(/^bg-/, '')] = s;
      // ícones bem juntos (a entrada do jogador usa a versão mais espaçada)
      const pts = poissonTile(50, [24, 34]).filter((p) => syms[p.icon]);
      const used = [...new Set(pts.map((p) => p.icon))];
      // cada símbolo entra uma vez em <defs>; os pontos usam <use>
      const defs = used.map((id) => `<symbol id="${id}" viewBox="${syms[id].getAttribute('viewBox') || '0 0 512 512'}">${syms[id].innerHTML.replace(/currentColor/g, '#fff')}</symbol>`).join('');
      const rot = () => (Math.random() * 50 - 25).toFixed(0);
      const tile = (list) => {
        // ícones perto da borda também aparecem do outro lado, para o ladrilho emendar sem cortes
        let uses = '';
        for (const p of list) {
          for (const ox of [-TILE, 0, TILE]) {
            for (const oy of [-TILE, 0, TILE]) {
              const x = p.x + ox;
              const y = p.y + oy;
              if (x < -p.size || y < -p.size || x > TILE + p.size || y > TILE + p.size) continue;
              uses += `<use href="#${p.icon}" x="${(x - p.size / 2).toFixed(0)}" y="${(y - p.size / 2).toFixed(0)}" width="${p.size}" height="${p.size}" transform="rotate(${p.rot} ${x.toFixed(0)} ${y.toFixed(0)})"/>`;
            }
          }
        }
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}" viewBox="0 0 ${TILE} ${TILE}"><defs>${defs}</defs>${uses}</svg>`;
        return `url("${URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))}")`;
      };
      for (const p of pts) p.rot = rot();
      const root = document.documentElement;
      root.style.setProperty('--mesh-a', tile(pts.filter((p) => !p.red)));
      root.style.setProperty('--mesh-b', tile(pts.filter((p) => p.red)));
      root.style.setProperty('--mesh-strip', stripImage(syms));
      root.classList.add('mesh-ready');
    })
    .catch(() => {});
}

// Faixa de ícones para a borda superior: uma fileira de ícones inteiros, bem juntos e todos diferentes,
// que se repete na horizontal (background repeat-x) e desliza devagar.
const STEP = 24; // distância entre os centros de dois ícones (px): bem juntos
const BAND = 34; // altura da faixa (px)
function stripImage(syms) {
  const ids = Object.keys(syms).map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const W = ids.length * STEP;
  let body = '';
  ids.forEach((id, i) => {
    const size = 19 + Math.round(Math.random() * 4);
    const cx = i * STEP + STEP / 2;
    const cy = BAND / 2 + (Math.random() * 6 - 3);
    const red = Math.random() < 0.16;
    body += `<use href="#${id}" x="${(cx - size / 2).toFixed(1)}" y="${(cy - size / 2).toFixed(1)}" width="${size}" height="${size}" fill="${red ? '#e40712' : '#fff'}" fill-opacity="${red ? 0.55 : 0.22}" transform="rotate(${(Math.random() * 36 - 18).toFixed(0)} ${cx} ${cy.toFixed(1)})"/>`;
  });
  const defs = ids.map((id) => `<symbol id="${id}" viewBox="${syms[id].getAttribute('viewBox') || '0 0 512 512'}">${syms[id].innerHTML.replace(/fill="currentColor"/g, '')}</symbol>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${BAND}" viewBox="0 0 ${W} ${BAND}"><defs>${defs}</defs>${body}</svg>`;
  document.documentElement.style.setProperty('--mesh-strip-w', W + 'px');
  document.documentElement.style.setProperty('--mesh-strip-t', Math.round(W / 9) + 's'); // ~9 px por segundo
  return `url("${URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))}")`;
}
