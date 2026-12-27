// Malha de ícones de RPG atrás de uma tela (ex.: entrada do jogador).
// A malha toda desliza devagar na diagonal, sem emendas, e cada ícone ainda balança de leve.
// Ícones de game-icons.net (CC BY 3.0) num sprite.
const ICONS = [
  'dice-twenty-faces-twenty', 'd4', 'dice-eight-faces-eight', 'perspective-dice-six-faces-random',
  'spell-book', 'book-cover', 'scroll-unfurled', 'scroll-quill',
  'broadsword', 'battle-axe', 'round-shield',
  'wizard-staff', 'crystal-ball', 'pointy-hat',
  'treasure-map', 'open-treasure-chest', 'torch', 'dungeon-gate', 'beer-stein'
];
export const TILE = 560; // a malha é um ladrilho quadrado que se repete
const GAP = 104; // distância mínima entre dois ícones (px)
const SAME_GAP = 300; // dois ícones iguais não ficam mais perto que isso
const SPEED = 9; // px por segundo

const rand = (a, b) => a + Math.random() * (b - a);
// distância num ladrilho que dá a volta nas bordas (o que sai de um lado continua do outro)
const wrapDist = (a, b) => {
  let dx = Math.abs(a.x - b.x);
  let dy = Math.abs(a.y - b.y);
  dx = Math.min(dx, TILE - dx);
  dy = Math.min(dy, TILE - dy);
  return Math.hypot(dx, dy);
};

// amostragem de Poisson (Bridson): pontos espalhados por igual, nunca grudados nem com buracos grandes
// gap: distância mínima entre ícones; sizes: [menor, maior] tamanho do ícone (a malha das faixas usa ícones bem juntos)
export function poissonTile(gap = GAP, sizes = [32, 50]) {
  const cell = gap / Math.SQRT2;
  const n = Math.ceil(TILE / cell);
  const grid = new Array(n * n).fill(-1);
  const pts = [];
  const active = [];
  const idx = (p) => (Math.floor(p.y / cell) % n) * n + (Math.floor(p.x / cell) % n);
  const fits = (p) => {
    const gx = Math.floor(p.x / cell);
    const gy = Math.floor(p.y / cell);
    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        const j = grid[(((gy + oy) % n) + n) % n * n + (((gx + ox) % n) + n) % n];
        if (j >= 0 && wrapDist(p, pts[j]) < gap) return false;
      }
    }
    return true;
  };
  const add = (p) => {
    grid[idx(p)] = pts.length;
    active.push(pts.length);
    pts.push(p);
  };
  add({ x: rand(0, TILE), y: rand(0, TILE) });
  while (active.length) {
    const k = Math.floor(Math.random() * active.length);
    const base = pts[active[k]];
    let placed = false;
    for (let t = 0; t < 30; t++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(gap, gap * 2);
      const p = { x: (((base.x + Math.cos(a) * r) % TILE) + TILE) % TILE, y: (((base.y + Math.sin(a) * r) % TILE) + TILE) % TILE };
      if (fits(p)) {
        add(p);
        placed = true;
        break;
      }
    }
    if (!placed) active.splice(k, 1);
  }
  // escolhe o ícone de cada ponto evitando repetir um igual por perto
  const count = {};
  for (const p of pts) {
    const near = new Set(pts.filter((q) => q.icon && wrapDist(p, q) < SAME_GAP).map((q) => q.icon));
    const options = ICONS.filter((i) => !near.has(i));
    const pool = options.length ? options : ICONS;
    const min = Math.min(...pool.map((i) => count[i] || 0));
    const least = pool.filter((i) => (count[i] || 0) === min); // equilibra: os menos usados primeiro
    p.icon = least[Math.floor(Math.random() * least.length)];
    count[p.icon] = (count[p.icon] || 0) + 1;
    p.size = Math.round(rand(sizes[0], sizes[1]));
    p.red = Math.random() < 0.14;
    p.anim = [
      `--dx:${rand(-14, 14).toFixed(0)}px`, `--dy:${rand(-14, 14).toFixed(0)}px`,
      `--r0:${rand(-25, 25).toFixed(0)}deg`, `--r1:${rand(-25, 25).toFixed(0)}deg`,
      `--t:${rand(14, 26).toFixed(1)}s`, `animation-delay:-${rand(0, 26).toFixed(1)}s`
    ].join(';');
  }
  return pts;
}

export function floatingBackground(host) {
  const layer = document.createElement('div');
  layer.className = 'float-bg';
  layer.setAttribute('aria-hidden', 'true');
  const track = document.createElement('div');
  track.className = 'fb-track';
  track.style.setProperty('--tile', TILE + 'px');
  track.style.setProperty('--loop', (TILE / SPEED).toFixed(1) + 's');
  layer.appendChild(track);
  host.prepend(layer);

  const pts = poissonTile();
  const tileHTML = pts
    .map((p) => `<svg class="fb-it${p.red ? ' red' : ''}" style="left:${(p.x - p.size / 2).toFixed(0)}px;top:${(p.y - p.size / 2).toFixed(0)}px;--s:${p.size}px;${p.anim}"><use href="/shared/bg-icons.svg#bg-${p.icon}"></use></svg>`)
    .join('');

  let shape = '';
  const build = () => {
    const w = Math.max(window.innerWidth, host.clientWidth);
    const h = Math.max(window.innerHeight, host.scrollHeight);
    layer.style.height = h + 'px';
    // um ladrilho a mais em cada direção para a malha deslizar sem mostrar a borda
    const cols = Math.ceil(w / TILE) + 1;
    const rows = Math.ceil(h / TILE) + 1;
    if (shape === cols + 'x' + rows) return; // mesmo número de ladrilhos: nada a refazer
    shape = cols + 'x' + rows;
    let html = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) html += `<div class="fb-tile" style="left:${c * TILE}px;top:${r * TILE}px">${tileHTML}</div>`;
    track.innerHTML = html;
  };
  build();
  // a tela cresce depois (lista de personagens, fontes, janela): acompanha o tamanho dela
  let tm;
  const onResize = () => {
    clearTimeout(tm);
    tm = setTimeout(build, 120);
  };
  const ro = new ResizeObserver(onResize);
  ro.observe(host);
  window.addEventListener('resize', onResize);
  return () => {
    ro.disconnect();
    window.removeEventListener('resize', onResize);
    layer.remove();
  };
}
