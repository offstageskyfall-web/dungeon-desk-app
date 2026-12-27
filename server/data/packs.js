// Conteúdo do compêndio: o núcleo (SRD, em server/data/packs) + arquivos importados pelo Mestre (dados/conteudo).
// Cada arquivo traz listas (races, classes, ...); item com o mesmo id substitui o anterior, então o importado vence o núcleo.
const fs = require('fs');
const path = require('path');
const Rules = require('../../public/shared/rules.js');

const KINDS = ['races', 'classes', 'subclasses', 'backgrounds', 'feats', 'spells', 'monsters', 'magicItems'];
const CORE_DIR = path.join(__dirname, 'packs');
const FORMAT = 'dungeon-desk-conteudo';
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

function readDir(dir) {
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  } catch {
    return [];
  }
  const out = [];
  for (const f of files) {
    try {
      out.push({ file: f, data: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '')) });
    } catch (e) {
      console.error('Conteúdo inválido ignorado:', f, e.message);
    }
  }
  return out;
}

function loadPacks(userDir) {
  const out = { packs: [], tables: {} };
  KINDS.forEach((k) => (out[k] = new Map()));
  const list = [...readDir(CORE_DIR).map((x) => Object.assign(x, { core: true })), ...(userDir ? readDir(userDir) : [])];
  for (const { data, core } of list) {
    if (!isObj(data)) continue;
    const meta = data.meta || {};
    if (meta.id && !out.packs.some((p) => p.id === meta.id)) out.packs.push({ id: meta.id, name: meta.name || meta.id, source: meta.source || meta.name, core: !!core });
    for (const k of KINDS) {
      for (const item of Array.isArray(data[k]) ? data[k] : []) {
        if (!item || !item.id) continue;
        const x = Object.assign({ source: meta.source || meta.name || '' }, item, { pack: meta.id });
        if (k === 'monsters') Object.assign(x, { builtin: true, srd: !!core });
        out[k].set(x.id, x);
      }
    }
    if (!core && isObj(data.tables)) Object.assign(out.tables, data.tables);
  }
  const result = { packs: out.packs, tables: out.tables };
  KINDS.forEach((k) => (result[k] = [...out[k].values()]));
  return result;
}

// ---------- validação do arquivo importado ----------
const str = (v, max = 20000) => (v == null ? '' : String(v)).slice(0, max);
const entries = (v) => (Array.isArray(v) ? v.filter(isObj).map((e) => Object.assign({}, e, { name: str(e.name, 200), desc: str(e.desc) })) : []);
const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const FIX = {
  races: (x) => Object.assign(x, {
    asi: isObj(x.asi) ? x.asi : {}, size: str(x.size || 'Médio', 40), speed: Number(x.speed) || 9, languages: str(x.languages), traits: entries(x.traits),
    subraces: Array.isArray(x.subraces) ? x.subraces.filter((s) => isObj(s) && s.id && s.name).map((s) => Object.assign({}, s, { asi: isObj(s.asi) ? s.asi : {}, traits: entries(s.traits) })) : []
  }),
  classes: (x) => Object.assign(x, { hitDie: Number(x.hitDie) || 8, primary: str(x.primary, 200), saves: strings(x.saves), armor: str(x.armor), weapons: str(x.weapons), tools: str(x.tools), features: entries(x.features), resources: Array.isArray(x.resources) ? x.resources.filter(isObj) : [] }),
  subclasses: (x) => (typeof x.classId === 'string' ? Object.assign(x, { features: entries(x.features) }) : null),
  backgrounds: (x) => Object.assign(x, { skills: strings(x.skills), tools: str(x.tools), languages: str(x.languages), equipment: str(x.equipment), feature: isObj(x.feature) ? { name: str(x.feature.name, 200), desc: str(x.feature.desc) } : { name: '', desc: '' } }),
  feats: (x) => Object.assign(x, { desc: str(x.desc) }),
  spells: (x) => Object.assign(x, { level: Math.min(9, Math.max(0, Number(x.level) || 0)), school: str(x.school, 60), castingTime: str(x.castingTime, 200), range: str(x.range, 200), components: str(x.components, 600), duration: str(x.duration, 200), classes: str(x.classes, 400), desc: str(x.desc), damage: strings(x.damage), area: strings(x.area), conditions: strings(x.conditions) }),
  monsters: (x) => {
    const ab = Array.isArray(x.abilities) ? x.abilities : [];
    if (typeof x.icon !== 'string' || !/^[a-z0-9-]+$/.test(x.icon)) delete x.icon;
    return Object.assign(x, { type: str(x.type, 120), size: str(x.size, 40), cr: str(x.cr ?? '0', 8), ac: Number(x.ac) || 10, hp: Number(x.hp) || 1, xp: Number(x.xp) || 0, abilities: [0, 1, 2, 3, 4, 5].map((i) => Number(ab[i]) || 10), traits: entries(x.traits), actions: entries(x.actions), reactions: entries(x.reactions), legendary: entries(x.legendary) });
  },
  magicItems: (x) => {
    const rarity = strings(x.rarity).filter((r) => ['comum', 'incomum', 'raro', 'muito raro', 'lendário', 'artefato'].includes(r));
    if (x.prices && !(Array.isArray(x.prices) && x.prices.every(Array.isArray))) delete x.prices;
    return Object.assign(x, { category: str(x.category || 'Item maravilhoso', 60), rarity: rarity.length ? rarity : ['incomum'], rarityText: str(x.rarityText, 200), desc: str(x.desc) });
  }
};
const okRows = (rows) => Array.isArray(rows) && rows.length > 0 && rows.every((r) => Array.isArray(r) && Number.isFinite(r[0]));
const lists = (o) => isObj(o) && Object.keys(o).length > 0 && Object.values(o).every((l) => Array.isArray(l) && l.length && l.every((s) => typeof s === 'string'));
function cleanTables(t) {
  const o = {};
  if (!isObj(t)) return o;
  const sets = { individual: t.individual, hoards: t.hoards };
  for (const [k, v] of Object.entries(sets)) if (Array.isArray(v) && v.length && v.every((x) => isObj(x) && /^[\w-]+$/.test(x.id || '') && okRows(x.rows))) o[k] = v;
  if (isObj(t.magic) && Object.keys(t.magic).length && Object.values(t.magic).every(okRows)) o.magic = t.magic;
  if (lists(t.gems)) o.gems = t.gems;
  if (lists(t.art)) o.art = t.art;
  // as pilhas citam tabelas de itens e valores de gemas/arte: só valem se tudo o que citam veio junto
  const complete = (o.hoards || []).every((h) => Array.isArray(h.coins) && h.rows.every((r) => (!r[1] || (Array.isArray(r[1]) && ((r[1][1] === 'gem' ? o.gems : o.art) || {})[r[1][2]])) && Array.isArray(r[2]) && r[2].every((m) => Array.isArray(m) && o.magic && o.magic[m[1]])));
  if (!complete || !o.hoards) for (const k of ['hoards', 'magic', 'gems', 'art']) delete o[k];
  if (Array.isArray(t.rarities) && t.rarities.length === 5 && t.rarities.every((r) => isObj(r) && r.id && r.name)) o.rarities = t.rarities;
  if (isObj(t.scrolls) && Array.isArray(t.scrolls.head) && Array.isArray(t.scrolls.rows) && t.scrolls.rows.every(Array.isArray)) o.scrolls = t.scrolls;
  const e = t.encounter;
  if (isObj(e) && Array.isArray(e.names) && Array.isArray(e.levels) && e.levels.length === 20 && e.levels.every((l) => Array.isArray(l) && l.length === e.names.length && l.every(Number.isFinite))) o.encounter = { mode: e.mode === 'threshold' ? 'threshold' : 'budget', multiplier: !!e.multiplier, names: e.names.map(String), levels: e.levels };
  if (isObj(t.monsterNames)) o.monsterNames = Object.fromEntries(Object.entries(t.monsterNames).filter(([, v]) => typeof v === 'string'));
  if (isObj(t.classInfo)) o.classInfo = Object.fromEntries(Object.entries(t.classInfo).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, [str(v[0], 300), str(v[1], 40)]]));
  return o;
}
const slug = (s) => str(s, 60).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// confere e limpa o arquivo; devolve { data, counts, skipped } ou lança um erro para mostrar ao Mestre
function cleanPack(raw, fileName = '') {
  if (!isObj(raw)) throw new Error('Este arquivo não é um conteúdo do Dungeon Desk.');
  if (raw.format !== FORMAT && !KINDS.some((k) => Array.isArray(raw[k]))) throw new Error('Este arquivo não é um conteúdo do Dungeon Desk. Backups de campanha entram em Campanhas › Importar.');
  if (Number(raw.version) > 1) throw new Error('Este arquivo foi feito para uma versão mais nova do app. Atualize o Dungeon Desk e tente de novo.');
  const meta = isObj(raw.meta) ? raw.meta : {};
  const name = str(meta.name || fileName.replace(/\.[^.]+$/, '') || 'Conteúdo importado', 80);
  const id = slug(meta.id || name) || 'conteudo';
  if (id === 'srd') throw new Error('O identificador "srd" é do núcleo do app; use outro em meta.id.');
  const data = { format: FORMAT, version: 1, meta: { id, name, source: str(meta.source || name, 80) } };
  const counts = {};
  let skipped = 0;
  for (const k of KINDS) {
    const seen = new Map();
    for (const it of Array.isArray(raw[k]) ? raw[k] : []) {
      if (!isObj(it) || typeof it.id !== 'string' || !/^[\w-]{1,120}$/.test(it.id) || typeof it.name !== 'string' || !it.name.trim()) {
        skipped++;
        continue;
      }
      const x = FIX[k](Object.assign({}, it));
      if (x) seen.set(x.id, x);
      else skipped++;
    }
    data[k] = [...seen.values()];
    counts[k] = data[k].length;
  }
  // classe, raça ou subclasse que a ficha não consegue calcular fica de fora (senão a ficha do jogador não abriria)
  const base = loadPacks();
  const merged = Object.assign({}, base);
  for (const k of KINDS) merged[k] = [...new Map([...base[k], ...data[k]].map((x) => [x.id, x])).values()];
  const works = (sheet) => {
    try {
      Rules.compute(Object.assign({ level: 20, base: { for: 10, des: 10, con: 10, int: 10, sab: 10, car: 10 }, asi: {}, skills: [], spells: {} }, sheet), merged);
      return true;
    } catch {
      return false;
    }
  };
  const test = { classes: (x) => ({ classId: x.id }), subclasses: (x) => ({ classId: x.classId, subclassId: x.id }), races: (x) => ({ raceId: x.id, classId: 'guerreiro' }), backgrounds: (x) => ({ backgroundId: x.id, classId: 'guerreiro' }), feats: (x) => ({ classId: 'guerreiro', asi: { 4: { type: 'feat', featId: x.id } } }) };
  for (const [k, sheetOf] of Object.entries(test)) {
    const good = data[k].filter((x) => works(sheetOf(x)));
    skipped += data[k].length - good.length;
    data[k] = good;
    counts[k] = good.length;
  }
  data.tables = cleanTables(raw.tables);
  if (!KINDS.some((k) => counts[k]) && !Object.keys(data.tables).length) throw new Error('Não achei nada para importar neste arquivo.');
  return { data, counts, skipped };
}

// arquivos importados que estão na pasta (para a tela de Configurações)
function listUser(userDir) {
  return readDir(userDir).filter((x) => isObj(x.data)).map(({ file, data }) => {
    const m = data.meta || {};
    return { id: file.replace(/\.json$/, ''), name: m.name || file, counts: Object.fromEntries(KINDS.map((k) => [k, Array.isArray(data[k]) ? data[k].length : 0])) };
  });
}

module.exports = { loadPacks, cleanPack, listUser, KINDS, FORMAT };
