// Segunda fase de um monstro: a segunda forma que ele assume ao cair a 0 pontos de vida.
// Guarda só o que muda; o resto vem da ficha original. (public/gm/gm-phase.js usa as mesmas regras.)
const SIZE_SQ = { Miúdo: 0.5, Pequeno: 1, Médio: 1, Grande: 2, Enorme: 3, Imenso: 4 };
const TEXTS = { name: 60, speed: 120, saves: 200, skills: 300, resistances: 300, immunities: 300, vulnerabilities: 300, condImmunities: 300, notes: 4000 };
// temas da transformação (cores, efeitos e som em public/shared/phase-themes.js)
const THEMES = ['brasas', 'draconico', 'sombrio', 'cosmico', 'gelido', 'tempestade', 'celestial', 'mortovivo', 'titan'];
const LISTS = ['traits', 'actions', 'reactions', 'legendary'];
const KEYS = ['hp', 'ac', 'size', 'abilities', ...Object.keys(TEXTS).filter((k) => k !== 'name'), ...LISTS];

function cleanPhase(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const o = { on: p.on !== false, clearConds: p.clearConds !== false };
  if (THEMES.includes(p.fx)) o.fx = p.fx;
  const num = (v, lo, hi) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : undefined);
  const hp = num(p.hp, 1, 99999);
  const ac = num(p.ac, 0, 60);
  if (hp !== undefined) o.hp = hp;
  if (ac !== undefined) o.ac = ac;
  if (typeof p.size === 'string' && p.size in SIZE_SQ) o.size = p.size;
  // texto vazio também vale: serve para tirar uma imunidade, por exemplo
  for (const [k, max] of Object.entries(TEXTS)) if (typeof p[k] === 'string') o[k] = p[k].slice(0, max);
  if (!o.name || !o.name.trim()) delete o.name;
  if (Array.isArray(p.abilities) && p.abilities.length === 6) o.abilities = p.abilities.map((v) => num(v, 1, 40) ?? 10);
  for (const k of LISTS) if (Array.isArray(p[k])) o[k] = p[k].filter((e) => e && typeof e === 'object').slice(0, 40).map((e) => ({ name: String(e.name || '').slice(0, 120), desc: String(e.desc || '').slice(0, 4000) }));
  if (typeof p.img === 'string' && /^\/(?!\/)[^\s"'<>\\]{1,300}$/.test(p.img)) {
    o.img = p.img;
    o.clearBg = !!p.clearBg;
  }
  return o;
}

// ficha original + o que muda na segunda fase
function mergePhase(monster, p) {
  const { phase2, ...m } = monster || {};
  for (const k of KEYS) if (p && p[k] !== undefined) m[k] = p[k];
  // os dados de vida e a armadura eram da forma antiga
  if (p && p.hp !== undefined) delete m.hpDice;
  if (p && p.ac !== undefined) delete m.acNote;
  if (p && p.name) m.name = p.name;
  return m;
}

// "Ogro 2" que vira "Ogro Furioso" continua numerado, para o Mestre saber quem é quem
function phaseName(name, p) {
  if (!p.name) return name;
  const n = /\s(\d+)$/.exec(name || '');
  return n && !/\d$/.test(p.name) ? `${p.name} ${n[1]}` : p.name;
}

module.exports = { SIZE_SQ, cleanPhase, mergePhase, phaseName };
