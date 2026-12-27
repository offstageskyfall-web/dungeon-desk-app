// Importar e exportar fichas: Dungeon Desk (.json), Foundry VTT (ator dnd5e) e D&D Beyond (JSON do personagem).
// O que não existe no nosso compêndio (classe/raça de outros livros) entra como texto e o resto continua editável.
import { blankCharacter } from './sheet.js';

const R = window.Rules;
const AB = { str: 'for', dex: 'des', con: 'con', int: 'int', wis: 'sab', cha: 'car' };
const DDB_STAT = { 1: 'for', 2: 'des', 3: 'con', 4: 'int', 5: 'sab', 6: 'car' };
const DDB_STAT_NAME = { 'strength-score': 'for', 'dexterity-score': 'des', 'constitution-score': 'con', 'intelligence-score': 'int', 'wisdom-score': 'sab', 'charisma-score': 'car' };
const CLASS_EN = { barbarian: 'barbaro', bard: 'bardo', warlock: 'bruxo', cleric: 'clerigo', druid: 'druida', sorcerer: 'feiticeiro', fighter: 'guerreiro', rogue: 'ladino', wizard: 'mago', monk: 'monge', paladin: 'paladino', ranger: 'patrulheiro', artificer: 'artifice' };
const RACE_EN = { dwarf: 'anao', elf: 'elfo', halfling: 'halfling', human: 'humano', dragonborn: 'draconato', gnome: 'gnomo', 'half-elf': 'meio-elfo', 'half-orc': 'meio-orc', tiefling: 'tiefling' };
const SUBRACE_EN = { 'hill dwarf': 'anao-colina', 'mountain dwarf': 'anao-montanha', 'high elf': 'alto-elfo', 'wood elf': 'elfo-floresta', 'dark elf': 'elfo-negro', drow: 'elfo-negro', lightfoot: 'pes-leves', stout: 'robusto', 'variant human': 'humano-variante', 'forest gnome': 'gnomo-floresta', 'rock gnome': 'gnomo-rochas' };
const SKILL_FVTT = { acr: 'Acrobacia', ani: 'Adestrar Animais', arc: 'Arcanismo', ath: 'Atletismo', prf: 'Atuação', dec: 'Enganação', ste: 'Furtividade', his: 'História', itm: 'Intimidação', ins: 'Intuição', inv: 'Investigação', med: 'Medicina', nat: 'Natureza', prc: 'Percepção', per: 'Persuasão', slt: 'Prestidigitação', rel: 'Religião', sur: 'Sobrevivência' };
const SKILL_DDB = { acrobatics: 'Acrobacia', 'animal-handling': 'Adestrar Animais', arcana: 'Arcanismo', athletics: 'Atletismo', performance: 'Atuação', deception: 'Enganação', stealth: 'Furtividade', history: 'História', intimidation: 'Intimidação', insight: 'Intuição', investigation: 'Investigação', medicine: 'Medicina', nature: 'Natureza', perception: 'Percepção', persuasion: 'Persuasão', 'sleight-of-hand': 'Prestidigitação', religion: 'Religião', survival: 'Sobrevivência' };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

// acha classe/raça no compêndio pelo nome (português ou inglês)
function findClass(comp, name) {
  const n = norm(name);
  return (comp.classes || []).find((c) => norm(c.name) === n || c.id === n || c.id === CLASS_EN[n]) || null;
}
function findRace(comp, name) {
  const n = norm(name);
  for (const r of comp.races || []) {
    for (const s of r.subraces || []) if (norm(s.name) === n || s.id === SUBRACE_EN[n]) return { race: r, sub: s };
    if (norm(r.name) === n || r.id === n || r.id === RACE_EN[n]) return { race: r, sub: null };
  }
  // "Hill Dwarf" sem a sub-raça cadastrada: tenta a palavra principal
  for (const [en, id] of Object.entries(RACE_EN)) if (n.includes(en)) {
    const race = (comp.races || []).find((r) => r.id === id);
    if (race) return { race, sub: null };
  }
  return null;
}

// monta a ficha a partir dos dados "finais" (atributos já com bônus de raça)
function buildDoc(comp, d) {
  const doc = blankCharacter(d.player || '');
  const s = doc.sheet;
  doc.name = d.name || 'Personagem importado';
  if (d.portrait) doc.portrait = d.portrait;
  s.abilityMethod = 'manual';
  s.level = Math.max(1, Math.min(20, Math.round(d.level || 1)));
  const cls = findClass(comp, d.className);
  if (cls) s.classId = cls.id;
  const rc = findRace(comp, d.raceName);
  if (rc) {
    s.raceId = rc.race.id;
    if (rc.sub) s.subraceId = rc.sub.id;
    else if ((rc.race.subraces || []).length) s.subraceId = rc.race.subraces[0].id;
  }
  s.skills = (d.skills || []).filter(Boolean);
  s.expertise = (d.expertise || []).filter(Boolean);
  if (d.maxHp) {
    s.hpMode = 'manual';
    s.maxHpManual = Math.round(d.maxHp);
  }
  doc.hp = d.hp != null ? Math.round(d.hp) : null;
  // atributos: desconta os bônus que a nossa raça já soma, para não contar duas vezes
  const want = Object.assign({ for: 10, des: 10, con: 10, int: 10, sab: 10, car: 10 }, d.scores || {});
  s.base = Object.assign({}, want);
  try {
    const c = R.compute(s, comp);
    for (const k of Object.keys(want)) s.base[k] = Math.max(1, Math.min(30, want[k] - ((c.scores && c.scores[k]) - s.base[k] || 0)));
  } catch {}
  // o que não achamos no compêndio vai para as notas
  const missing = [];
  if (d.className && !cls) missing.push(`Classe: ${d.className}${d.level ? ' ' + d.level : ''}`);
  if (d.raceName && !rc) missing.push(`Raça: ${d.raceName}`);
  if (d.subclass) missing.push(`Subclasse: ${d.subclass}`);
  s.notes = [d.notes, missing.length ? `Importado de ${d.source}. ${missing.join(' • ')}` : `Importado de ${d.source}.`].filter(Boolean).join('\n\n');
  return doc;
}

function fromFoundry(j, comp) {
  const sys = j.system || j.data || {};
  const items = j.items || [];
  const cls = items.filter((i) => i.type === 'class');
  const race = items.find((i) => i.type === 'race');
  const sub = items.find((i) => i.type === 'subclass');
  const scores = {};
  for (const [k, v] of Object.entries(sys.abilities || {})) if (AB[k]) scores[AB[k]] = Number(v.value) || 10;
  const skills = [];
  const expertise = [];
  for (const [k, v] of Object.entries(sys.skills || {})) {
    const nm = SKILL_FVTT[k];
    if (!nm) continue;
    const p = Number(v.value ?? v.proficient) || 0;
    if (p >= 1) skills.push(nm);
    if (p >= 2) expertise.push(nm);
  }
  const main = cls.sort((a, b) => ((b.system || {}).levels || 0) - ((a.system || {}).levels || 0))[0];
  const level = cls.reduce((n, c) => n + (Number((c.system || {}).levels) || 0), 0) || Number((sys.details || {}).level) || 1;
  const hp = (sys.attributes || {}).hp || {};
  return buildDoc(comp, {
    source: 'Foundry VTT',
    name: j.name,
    portrait: j.img && /^https?:|^data:/.test(j.img) ? j.img : null,
    className: main ? main.name : '',
    subclass: sub ? sub.name : '',
    level,
    raceName: race ? race.name : (sys.details || {}).race || '',
    scores,
    skills,
    expertise,
    maxHp: hp.max,
    hp: hp.value,
    notes: ((sys.details || {}).biography || {}).value ? String(sys.details.biography.value).replace(/<[^>]+>/g, '').slice(0, 4000) : ''
  });
}

function fromDDB(j, comp) {
  const c = j.data || j;
  const scores = {};
  for (const st of c.stats || []) if (DDB_STAT[st.id]) scores[DDB_STAT[st.id]] = Number(st.value) || 10;
  for (const st of c.bonusStats || []) if (DDB_STAT[st.id] && st.value) scores[DDB_STAT[st.id]] += Number(st.value);
  // bônus de atributo vindos de raça, classe, talentos e itens
  const mods = c.modifiers || {};
  const skills = new Set();
  const expertise = new Set();
  for (const list of Object.values(mods)) {
    for (const m of list || []) {
      if (m.type === 'bonus' && DDB_STAT_NAME[m.subType] && Number(m.value)) scores[DDB_STAT_NAME[m.subType]] += Number(m.value);
      if (m.type === 'proficiency' && SKILL_DDB[m.subType]) skills.add(SKILL_DDB[m.subType]);
      if (m.type === 'expertise' && SKILL_DDB[m.subType]) expertise.add(SKILL_DDB[m.subType]);
    }
  }
  for (const st of c.overrideStats || []) if (DDB_STAT[st.id] && st.value) scores[DDB_STAT[st.id]] = Number(st.value);
  const classes = (c.classes || []).slice().sort((a, b) => (b.level || 0) - (a.level || 0));
  const level = classes.reduce((n, x) => n + (Number(x.level) || 0), 0) || 1;
  const conMod = Math.floor(((scores.con || 10) - 10) / 2);
  const maxHp = c.overrideHitPoints || (Number(c.baseHitPoints) || 0) + conMod * level + (Number(c.bonusHitPoints) || 0) || null;
  const main = classes[0];
  return buildDoc(comp, {
    source: 'D&D Beyond',
    name: c.name,
    portrait: c.decorations && c.decorations.avatarUrl ? c.decorations.avatarUrl : c.avatarUrl || null,
    className: main && main.definition ? main.definition.name : '',
    subclass: main && main.subclassDefinition ? main.subclassDefinition.name : '',
    level,
    raceName: c.race ? c.race.fullName || c.race.baseName : '',
    scores,
    skills: [...skills],
    expertise: [...expertise],
    maxHp,
    hp: maxHp != null ? maxHp - (Number(c.removedHitPoints) || 0) : null,
    notes: c.notes && c.notes.backstory ? String(c.notes.backstory).slice(0, 4000) : ''
  });
}

/** Lê um arquivo de ficha e devolve um documento de personagem (sem id) pronto para salvar. */
export function parseCharacterFile(json, comp) {
  if (json && json.format === 'dungeon-desk-character' && json.character) {
    const doc = JSON.parse(JSON.stringify(json.character));
    for (const k of ['id', 'campaignId', 'owner', 'created', 'updated']) delete doc[k];
    return doc;
  }
  if (json && (json.system || (json.type === 'character' && json.items))) return fromFoundry(json, comp);
  if (json && ((json.data && json.data.stats) || json.stats)) return fromDDB(json, comp);
  throw new Error('Formato não reconhecido. Use uma ficha do Dungeon Desk, do Foundry VTT (ator dnd5e) ou o JSON do D&D Beyond.');
}

export function exportCharacter(doc) {
  const out = JSON.parse(JSON.stringify(doc));
  for (const k of ['id', 'campaignId', 'owner', 'created', 'updated']) delete out[k];
  const blob = new Blob([JSON.stringify({ format: 'dungeon-desk-character', version: 1, character: out }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${String(doc.name || 'personagem').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'personagem'}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1500);
}

// escolhe um arquivo e devolve o documento convertido
export function pickCharacterFile(comp) {
  return new Promise((resolve, reject) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      try {
        resolve(parseCharacterFile(JSON.parse(await f.text()), comp));
      } catch (e) {
        reject(e);
      }
    };
    inp.click();
  });
}
