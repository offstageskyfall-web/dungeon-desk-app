// Armadilhas da mesa: limpeza dos dados, gatilho (o caminho do token cruzou a área?), alvos e rolagem.
// Tudo é resolvido no servidor; só o Mestre recebe os números. Medidas em quadrados (1 quadrado = 1,5 m).
const Dice = require('../public/shared/dice.js');
const Rules = require('../public/shared/rules.js');

const FX = ['fire', 'cold', 'lightning', 'acid', 'poison', 'thunder', 'necrotic', 'radiant', 'force', 'psychic', 'bolts', 'arrows', 'darts', 'spikes', 'blade', 'rocks', 'pit'];
const MECH = ['bolts', 'arrows', 'darts', 'spikes', 'blade', 'rocks', 'pit']; // nunca têm glifo
const hasGlyph = (t) => !!t.glyph && !MECH.includes(t.fx);
const SAVES = ['for', 'des', 'con', 'int', 'sab', 'car'];
const M = 1.5;
const EPS = 1e-6;
const r3 = (v) => Math.round(v * 1000) / 1000;
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function cleanDmg(list) {
  const out = [];
  for (const d of Array.isArray(list) ? list.slice(0, 3) : []) {
    const expr = String((d && d.expr) || '').replace(/\s+/g, '').slice(0, 40);
    if (!expr) continue;
    try {
      Dice.roll(expr);
    } catch {
      continue; // expressão inválida: fica de fora
    }
    out.push({ expr, type: String(d.type || '').slice(0, 30) });
  }
  return out;
}

// junta o que chegou com o que já existia; devolve null se a área não for válida
function cleanTrap(p, prev, mkId) {
  if (!p || typeof p !== 'object') return null;
  const s = Object.assign({}, prev || {}, p);
  const num = (v, lo, hi, def) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : def);
  if (![s.x, s.y].every((v) => Number.isFinite(+v))) return null;
  return {
    id: String((prev && prev.id) || s.id || mkId()).slice(0, 24),
    name: String(s.name || 'Armadilha').slice(0, 60),
    x: r3(+s.x),
    y: r3(+s.y),
    w: r3(num(s.w, 0.25, 60, 1)),
    h: r3(num(s.h, 0.25, 60, 1)),
    layer: typeof s.layer === 'string' && s.layer ? s.layer.slice(0, 20) : null,
    fx: FX.includes(s.fx) ? s.fx : 'fire',
    glyph: hasGlyph(s),
    dir: Math.round(num(s.dir, 0, 359, 0)), // de onde vêm os projéteis (graus: 0 = direita, 90 = baixo)
    mode: ['save', 'attack', 'none'].includes(s.mode) ? s.mode : 'save',
    save: SAVES.includes(s.save) ? s.save : 'des',
    dc: Math.round(num(s.dc, 1, 40, 13)),
    atk: Math.round(num(s.atk, -5, 30, 6)),
    half: s.half !== false,
    dmg: cleanDmg(s.dmg),
    cond: String(s.cond || '').slice(0, 40),
    area: ['token', 'zone', 'radius'].includes(s.area) ? s.area : 'token',
    radius: num(s.radius, 1.5, 60, 6), // metros
    who: s.who === 'players' ? 'players' : 'all',
    once: s.once !== false,
    stop: s.stop !== false,
    armed: s.armed !== false,
    revealed: !!s.revealed
  };
}

// o que os jogadores recebem de uma armadilha já descoberta: o desenho da área, sem nome, CD nem dano
const publicTrap = (t) => ({ id: t.id, x: t.x, y: t.y, w: t.w, h: t.h, layer: t.layer, fx: t.fx, glyph: hasGlyph(t), armed: t.armed, revealed: true });

const center = (tok, x = tok.x, y = tok.y) => ({ x: x + (Number(tok.size) || 1) / 2, y: y + (Number(tok.size) || 1) / 2 });
// área que o CENTRO do token precisa cruzar: tokens de 1 quadrado ou menos, a própria área; maiores, um pouco mais
function rectFor(trap, size) {
  const g = Math.max(0, (Number(size) || 1) / 2 - 0.5);
  return { x0: trap.x - g, y0: trap.y - g, x1: trap.x + trap.w + g, y1: trap.y + trap.h + g };
}
const inside = (r, p) => p.x > r.x0 + EPS && p.x < r.x1 - EPS && p.y > r.y0 + EPS && p.y < r.y1 - EPS;
// ponto do trecho a→b em que ele entra na área (0..1), ou null
function enterAt(r, a, b) {
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, r.x0 + EPS, r.x1 - EPS], [a.y, b.y - a.y, r.y0 + EPS, r.y1 - EPS]]) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return null;
      continue;
    }
    let u = (lo - p) / d;
    let v = (hi - p) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t1 - t0 < 1e-6) return null;
  }
  return t0;
}

// primeira armadilha cruzada por um caminho (lista de cantos superiores esquerdos do token, na ordem)
// quem já estava dentro só dispara de novo se sair e voltar
function firstHit(traps, tok, path) {
  const pts = path.map((p) => center(tok, p.x, p.y));
  let best = null;
  for (const trap of traps) {
    const r = rectFor(trap, tok.size);
    let wasIn = pts.length ? inside(r, pts[0]) : false;
    for (let i = 1; i < pts.length; i++) {
      const nowIn = inside(r, pts[i]);
      if (!wasIn) {
        const u = enterAt(r, pts[i - 1], pts[i]);
        if (u !== null) {
          const k = i - 1 + u;
          if (!best || k < best.k) best = { trap, k, at: { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u } };
          break;
        }
      }
      wasIn = nowIn;
    }
  }
  return best;
}
// onde o token para dentro da área (canto superior esquerdo), perto do ponto em que entrou
function stopPos(trap, tok, at) {
  const fit = (v, a, len) => {
    const m = Math.min(0.5, len / 2);
    return Math.max(a + m, Math.min(a + len - m, v));
  };
  const s = (Number(tok.size) || 1) / 2;
  return { x: r3(fit(at.x, trap.x, trap.w) - s), y: r3(fit(at.y, trap.y, trap.h) - s) };
}

// mesmo andar? personagens dos jogadores acompanham o andar que estiver à mostra, então valem em qualquer um
const sameFloor = (trap, t) => !trap.layer || !t.layer || t.layer === trap.layer || !!(t.characterId || t.owner);

// ---------- alvos e rolagem ----------
function targetsOf(trap, tokens, mover) {
  const ok = (t) => !t.hidden && !t.isLight && sameFloor(trap, t);
  if (trap.area === 'token' && mover) return [mover];
  const c = { x: trap.x + trap.w / 2, y: trap.y + trap.h / 2 };
  const list = tokens.filter((t) => {
    if (!ok(t)) return false;
    const p = center(t);
    if (trap.area === 'radius') return Math.hypot(p.x - c.x, p.y - c.y) - Math.max(0, (Number(t.size) || 1) / 2 - 0.5) <= trap.radius / M + EPS;
    return inside(rectFor(trap, t.size), p);
  });
  // quem pisou sempre é atingido e vem primeiro
  return mover ? [mover, ...list.filter((t) => t !== mover)] : list;
}

// ficha/estatísticas de um token: bônus de resistência, CA e defesas contra dano
function statsOf(tok, { character, monster, combatant, packs }) {
  const o = { ac: null, saves: {}, monster: monster || null };
  if (character) {
    o.ac = character.ac ?? null;
    if (character.sheet && character.sheet.classId) {
      try {
        for (const s of Rules.compute(character.sheet, packs).saves) o.saves[s.key] = Number(s.bonus) || 0;
      } catch {}
    }
  } else if (monster) {
    o.ac = monster.ac ?? null;
    const ab = Array.isArray(monster.abilities) ? monster.abilities : [];
    SAVES.forEach((k, i) => (o.saves[k] = Math.floor(((Number(ab[i]) || 10) - 10) / 2)));
    // "For +7, Con +6"
    for (const m of String(monster.saves || '').matchAll(/([A-Za-zÀ-ú]+)\s*([+−-]?\s*\d+)/g)) {
      const k = norm(m[1]).slice(0, 3);
      if (SAVES.includes(k)) o.saves[k] = Number(m[2].replace(/\s/g, '').replace('−', '-'));
    }
  }
  if (tok.ac != null) o.ac = tok.ac;
  if (combatant && combatant.ac != null) o.ac = combatant.ac;
  return o;
}
// imune / resistente / vulnerável (monstros do bestiário)
function defense(monster, type) {
  if (!monster || !type) return 1;
  const k = norm(type).split(/[\s/]/)[0].slice(0, 6);
  if (!k) return 1;
  // o bestiário usa dois nomes para alguns tipos
  const keys = { trovej: ['trovej', 'trovao'], energi: ['energi', 'forca'], forca: ['energi', 'forca'], eletri: ['eletri', 'relamp'] }[k] || [k];
  const has = (v) => keys.some((x) => norm(Array.isArray(v) ? v.join(', ') : v).includes(x));
  if (has(monster.immunities)) return 0;
  if (has(monster.resistances)) return 0.5;
  if (has(monster.vulnerabilities)) return 2;
  return 1;
}

const doubled = (expr) => expr.replace(/(\d*)d(\d+)/gi, (_, n, s) => `${(Number(n) || 1) * 2}d${s}`);
const sign = (n) => (n >= 0 ? '+' + n : String(n));

// rola a armadilha: um dano só para todos (como nas magias de área) e um teste por alvo
function resolve(trap, targets, infoOf) {
  const dmg = trap.dmg.map((d) => ({ type: d.type, expr: d.expr, roll: Dice.roll(d.expr) }));
  let crit = null; // acerto crítico: outra rolagem, com o dobro de dados, só para quem levou o crítico
  const rows = targets.map((tok) => {
    const st = statsOf(tok, infoOf(tok));
    const row = { tokenId: tok.id, name: tok.name || 'Token', known: trap.mode === 'save' ? trap.save in st.saves : st.ac != null };
    let factor = 1;
    let base = dmg;
    if (trap.mode === 'save') {
      const mod = st.saves[trap.save] || 0;
      row.roll = Dice.roll('1d20' + sign(mod));
      row.mod = mod;
      row.ok = row.roll.total >= trap.dc;
      if (row.ok) factor = trap.half ? 0.5 : 0;
    } else if (trap.mode === 'attack') {
      row.roll = Dice.roll('1d20' + sign(trap.atk));
      row.mod = trap.atk;
      row.ac = st.ac ?? 10;
      row.crit = row.roll.crit === 'crit';
      row.ok = !row.crit && (row.roll.crit === 'fumble' || row.roll.total < row.ac); // ok = escapou
      if (row.ok) factor = 0;
      else if (row.crit) {
        crit = crit || trap.dmg.map((d) => ({ type: d.type, roll: Dice.roll(doubled(d.expr)) }));
        base = crit;
      }
    } else row.ok = false;
    row.damage = 0;
    row.notes = [];
    for (const d of base) {
      const def = defense(st.monster, d.type);
      row.damage += Math.floor(Math.floor(Math.max(0, d.roll.total) * factor) * def);
      if (def !== 1 && factor) row.notes.push(`${def === 0 ? 'imune a' : def === 0.5 ? 'resistente a' : 'vulnerável a'} ${d.type}`);
    }
    row.cond = !row.ok && trap.cond ? trap.cond : '';
    return row;
  });
  return { dmg, rows };
}

module.exports = { FX, hasGlyph, cleanTrap, publicTrap, sameFloor, firstHit, stopPos, targetsOf, resolve, center, statsOf, defense };
