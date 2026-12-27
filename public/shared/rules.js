// Motor de regras da ficha (quinta edição, SRD) (navegador + Node). Calcula tudo que é derivado do que o jogador escolheu.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const ABILITIES = [
    { key: 'for', name: 'Força', short: 'FOR' },
    { key: 'des', name: 'Destreza', short: 'DES' },
    { key: 'con', name: 'Constituição', short: 'CON' },
    { key: 'int', name: 'Inteligência', short: 'INT' },
    { key: 'sab', name: 'Sabedoria', short: 'SAB' },
    { key: 'car', name: 'Carisma', short: 'CAR' }
  ];
  const AB_BY_NAME = Object.fromEntries(ABILITIES.map((a) => [a.name, a.key]));

  const SKILLS = [
    ['Acrobacia', 'des'], ['Adestrar Animais', 'sab'], ['Arcanismo', 'int'], ['Atletismo', 'for'], ['Atuação', 'car'],
    ['Enganação', 'car'], ['Furtividade', 'des'], ['História', 'int'], ['Intimidação', 'car'], ['Intuição', 'sab'],
    ['Investigação', 'int'], ['Medicina', 'sab'], ['Natureza', 'int'], ['Percepção', 'sab'], ['Persuasão', 'car'],
    ['Prestidigitação', 'des'], ['Religião', 'int'], ['Sobrevivência', 'sab']
  ].map(([name, ab]) => ({ name, ab }));

  const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
  const POINT_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  const POINT_BUDGET = 27;

  // Armaduras (SRD): base, tipo e limite de Destreza
  const ARMORS = [
    { id: 'nenhuma', name: 'Sem armadura', base: 10, dex: 99, type: 'nenhuma' },
    { id: 'acolchoada', name: 'Acolchoada', base: 11, dex: 99, type: 'leve', stealth: true },
    { id: 'couro', name: 'Couro', base: 11, dex: 99, type: 'leve' },
    { id: 'couro-batido', name: 'Couro batido', base: 12, dex: 99, type: 'leve' },
    { id: 'gibao', name: 'Gibão de peles', base: 12, dex: 2, type: 'média' },
    { id: 'camisao', name: 'Camisão de malha', base: 13, dex: 2, type: 'média' },
    { id: 'brunea', name: 'Brunea', base: 14, dex: 2, type: 'média', stealth: true },
    { id: 'peitoral', name: 'Peitoral', base: 14, dex: 2, type: 'média' },
    { id: 'meia', name: 'Meia-armadura', base: 15, dex: 2, type: 'média', stealth: true },
    { id: 'aneis', name: 'Cota de anéis', base: 14, dex: 0, type: 'pesada', stealth: true },
    { id: 'malha', name: 'Cota de malha', base: 16, dex: 0, type: 'pesada', stealth: true, str: 13 },
    { id: 'talas', name: 'Cota de talas', base: 17, dex: 0, type: 'pesada', stealth: true, str: 15 },
    { id: 'placas', name: 'Placas', base: 18, dex: 0, type: 'pesada', stealth: true, str: 15 }
  ];

  // Espaços de magia por nível de personagem (índice 0 = nível 1)
  const FULL = [[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
  const HALF = [[], [2], [3], [3], [4, 2], [4, 2], [4, 3], [4, 3], [4, 3, 2], [4, 3, 2], [4, 3, 3], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2]];
  const THIRD = [[], [], [2], [3], [3], [3], [4, 2], [4, 2], [4, 2], [4, 3], [4, 3], [4, 3], [4, 3, 2], [4, 3, 2], [4, 3, 2], [4, 3, 3], [4, 3, 3], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 1]];
  // Bruxo: [quantidade de espaços, nível dos espaços]
  const PACT = [[1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5]];

  const clampLvl = (l) => Math.max(1, Math.min(20, Number(l) || 1));
  const mod = (score) => Math.floor((Number(score || 10) - 10) / 2);
  const fmt = (n) => (n >= 0 ? '+' : '') + n;
  const profBonus = (level) => 2 + Math.floor((clampLvl(level) - 1) / 4);
  const byLevel = (arr, level) => (Array.isArray(arr) ? arr[clampLvl(level) - 1] : arr);

  function slotsFor(progression, level) {
    const i = clampLvl(level) - 1;
    if (progression === 'full') return FULL[i];
    if (progression === 'half') return HALF[i];
    if (progression === 'third') return THIRD[i];
    if (progression === 'artificer') return i < 2 ? [2] : HALF[i];
    if (progression === 'pact') {
      const [n, lv] = PACT[i];
      const out = Array(lv).fill(0);
      out[lv - 1] = n;
      return out;
    }
    return [];
  }

  // bônus racial flexível em uso: algumas raças importadas deixam escolher +2/+1 ou +1/+1/+1 (asiChoice.alt)
  function raceAsiChoice(race, subrace, sheet) {
    const c = (subrace && subrace.asiChoice) || (race && race.asiChoice) || null;
    return c && c.alt && sheet && sheet.asiMode === 'alt' ? c.alt : c;
  }

  function find(list, id) {
    return (list || []).find((x) => x.id === id) || null;
  }

  // Junta o conteúdo da ficha com o compêndio e devolve todos os valores calculados.
  function compute(sheet, comp) {
    sheet = sheet || {};
    comp = comp || {};
    // multiclasse: a classe principal (classId/level) + as outras em sheet.multi [{ classId, subclassId, level }]
    const clsLvl = clampLvl(sheet.level);
    const multi = (Array.isArray(sheet.multi) ? sheet.multi : [])
      .map((m) => ({ classId: m.classId, cls: find(comp.classes, m.classId), sub: find(comp.subclasses, m.subclassId), level: clampLvl(m.level) }))
      .filter((m) => m.cls && m.cls.id !== sheet.classId);
    const level = Math.min(20, clsLvl + multi.reduce((n, m) => n + m.level, 0)); // nível do personagem (soma)
    const race = find(comp.races, sheet.raceId);
    const subrace = race ? find(race.subraces, sheet.subraceId) : null;
    const cls = find(comp.classes, sheet.classId);
    const sub = find(comp.subclasses, sheet.subclassId);
    const bg = find(comp.backgrounds, sheet.backgroundId);
    const prof = profBonus(level);

    // ---- atributos ----
    const base = Object.assign({ for: 10, des: 10, con: 10, int: 10, sab: 10, car: 10 }, sheet.base || {});
    const bonus = { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0 };
    const add = (obj) => Object.entries(obj || {}).forEach(([k, v]) => k in bonus && (bonus[k] += Number(v) || 0));
    if (race) add(race.asi);
    if (subrace) add(subrace.asi);
    // bônus flexíveis: +1 em cada (meio-elfo, humano variante) ou o valor da raça (ex.: +2)
    // valores diferentes por escolha (ex.: um draconato importado: o 1º escolhido +2, o 2º +1)
    const fc = raceAsiChoice(race, subrace, sheet) || {};
    const freeAmt = fc.amount || 1;
    (sheet.asiFree || []).forEach((k, i) => k in bonus && (bonus[k] += (Array.isArray(fc.amounts) && fc.amounts[i]) || freeAmt));
    const asiSlots = cls ? (cls.asiLevels || [4, 8, 12, 16, 19]).filter((l) => l <= clsLvl) : [];
    // incrementos das outras classes: chave "classe:nível" em sheet.asi
    const asiMulti = multi.flatMap((m) => (m.cls.asiLevels || [4, 8, 12, 16, 19]).filter((l) => l <= m.level).map((l) => ({ key: `${m.cls.id}:${l}`, classId: m.cls.id, className: m.cls.name, level: l })));
    const feats = [];
    const featSaves = [];
    [...asiSlots, ...asiMulti.map((x) => x.key)].forEach((l) => {
      const c = (sheet.asi || {})[l];
      if (!c) return;
      if (c.type === 'feat') {
        const f = find(comp.feats, c.featId);
        if (f) feats.push(Object.assign({ gainedAt: typeof l === 'number' ? l : Number(String(l).split(':')[1]) || 1 }, f));
        if (c.featAb && c.featAb in bonus) bonus[c.featAb] += 1;
        if (f && f.saveFromAsi && c.featAb) featSaves.push(c.featAb);
      } else {
        if (c.a in bonus) bonus[c.a] += c.b && c.b !== c.a ? 1 : 2;
        if (c.b && c.b !== c.a && c.b in bonus) bonus[c.b] += 1;
      }
    });
    if (sheet.raceFeatId) {
      const f = find(comp.feats, sheet.raceFeatId);
      if (f) feats.push(Object.assign({ gainedAt: 1 }, f));
      if (sheet.raceFeatAb && sheet.raceFeatAb in bonus) bonus[sheet.raceFeatAb] += 1;
      if (f && f.saveFromAsi && sheet.raceFeatAb) featSaves.push(sheet.raceFeatAb);
    }
    const scores = {};
    const mods = {};
    // Limite normal 20; capacidades de 20º nível (ex.: Campeão Primitivo +4 FOR/CON) sobem o limite para 24.
    const capstone = cls && clsLvl >= 20 && cls.capstoneAbilities ? cls.capstoneAbilities : {};
    ABILITIES.forEach(({ key }) => {
      const raw = base[key] + bonus[key];
      scores[key] = capstone[key] ? Math.min(raw + capstone[key], 24) : Math.min(raw, 20);
      mods[key] = mod(scores[key]);
    });

    // ---- proficiências ----
    const saves = new Set(cls ? cls.saves || [] : []);
    const skillSet = new Set([...(sheet.skills || []), ...(bg ? bg.skills || [] : []), ...(race ? race.skills || [] : []), ...(subrace ? subrace.skills || [] : []), ...(sheet.extraSkills || [])]);
    featSaves.forEach((s) => saves.add(s));
    // Monge 14º (Alma de Diamante): proficiência em todas as resistências; Ladino 15º: Sabedoria
    if (cls && cls.id === 'monge' && clsLvl >= 14) ABILITIES.forEach((a) => saves.add(a.key));
    if (cls && cls.id === 'ladino' && clsLvl >= 15) saves.add('sab');
    const expertise = new Set(sheet.expertise || []);
    const jack = (cls && cls.jackOfAllTrades && clsLvl >= cls.jackOfAllTrades) || multi.some((m) => m.cls.jackOfAllTrades && m.level >= m.cls.jackOfAllTrades);
    const skills = SKILLS.map((s) => {
      const p = skillSet.has(s.name);
      const e = p && expertise.has(s.name);
      const bonusVal = mods[s.ab] + (e ? prof * 2 : p ? prof : jack ? Math.floor(prof / 2) : 0) + Number((sheet.skillBonus || {})[s.name] || 0);
      return { name: s.name, ab: s.ab, prof: p, expert: e, bonus: bonusVal };
    });
    const saveList = ABILITIES.map((a) => ({ key: a.key, name: a.name, prof: saves.has(a.key), bonus: mods[a.key] + (saves.has(a.key) ? prof : 0) + Number(sheet.saveBonus || 0) }));
    const perception = skills.find((s) => s.name === 'Percepção');
    const passive = 10 + perception.bonus + (feats.some((f) => f.id === 'observador') ? 5 : 0);

    // ---- PV ----
    const hitDie = cls ? cls.hitDie : 8;
    const perLevelExtra = (subrace && subrace.hpPerLevel ? subrace.hpPerLevel : 0) + (sub && sub.hpPerLevel ? sub.hpPerLevel : 0) + (feats.some((f) => f.id === 'robusto') ? 2 : 0);
    const avg = Math.floor(hitDie / 2) + 1;
    let maxHp = hitDie + mods.con + perLevelExtra;
    for (let l = 2; l <= clsLvl; l++) {
      const rolled = Number((sheet.hpRolls || {})[l]) || avg;
      maxHp += Math.max(1, rolled + mods.con) + perLevelExtra;
    }
    // níveis nas outras classes: dado de vida de cada uma (rolado ou média)
    for (const m of multi) {
      const mAvg = Math.floor(m.cls.hitDie / 2) + 1;
      const mExtra = (subrace && subrace.hpPerLevel ? subrace.hpPerLevel : 0) + (m.sub && m.sub.hpPerLevel ? m.sub.hpPerLevel : 0) + (feats.some((f) => f.id === 'robusto') ? 2 : 0);
      for (let n = 1; n <= m.level; n++) maxHp += Math.max(1, (Number((sheet.hpRolls || {})[`${m.cls.id}:${n}`]) || mAvg) + mods.con) + mExtra;
    }
    const hitDice = [{ die: hitDie, n: clsLvl }, ...multi.map((m) => ({ die: m.cls.hitDie, n: m.level }))];
    if (sheet.hpMode === 'manual' && sheet.maxHpManual) maxHp = Number(sheet.maxHpManual);

    // ---- CA ----
    const armor = ARMORS.find((a) => a.id === (sheet.armor || 'nenhuma')) || ARMORS[0];
    let ac;
    if (armor.id === 'nenhuma') {
      const ud = cls && cls.unarmoredDefense; // ex.: 'con' (bárbaro) ou 'sab' (monge)
      const sd = sub && sub.unarmoredBase; // ex.: 13 (linhagem dracônica)
      ac = (sd || 10) + mods.des + (ud && !(ud === 'sab' && sheet.shield) ? mods[ud] : 0);
    } else {
      ac = armor.base + Math.min(mods.des, armor.dex === 0 ? 0 : armor.dex + (armor.type === 'média' && feats.some((f) => f.id === 'maestria-armadura-media') ? 1 : 0));
    }
    // armadura natural da raça (ex.: 13 + Des, ou um valor fixo): vale se for melhor que a CA normal
    const na = (subrace && subrace.naturalArmor) || (race && race.naturalArmor);
    if (na && Number(na.base)) ac = Math.max(ac, Number(na.base) + (na.dex ? mods.des : 0));
    if (sheet.shield) ac += 2;
    if ((sheet.fightingStyles || []).includes('Defesa') && armor.id !== 'nenhuma') ac += 1;
    ac += Number(sheet.acBonus || 0);
    if (sheet.acManual) ac = Number(sheet.acManual);

    // ---- deslocamento, iniciativa ----
    let speed = (subrace && subrace.speed) || (race ? race.speed : 9);
    if (cls && cls.fastMovement && clsLvl >= cls.fastMovement.level && armor.type !== 'pesada') speed += cls.fastMovement.bonus;
    if (cls && cls.unarmoredMovement && armor.id === 'nenhuma' && !sheet.shield) speed += byLevel(cls.unarmoredMovement, clsLvl) || 0;
    if (feats.some((f) => f.id === 'mobilidade')) speed += 3;
    const initiative = mods.des + (feats.some((f) => f.id === 'alerta') ? 5 : 0) + (jack ? Math.floor(prof / 2) : 0) + Number(sheet.initBonus || 0);

    // ---- magia ----
    let spellcasting = null;
    const activeAt = (x, lv) => x && lv >= (x.fromLevel || 1);
    const scOf = (c2, s2, lv) => (activeAt(c2 && c2.spellcasting, lv) ? c2.spellcasting : activeAt(s2 && s2.spellcasting, lv) ? s2.spellcasting : null);
    const sc = scOf(cls, sub, clsLvl);
    // conjuradores de várias classes: espaços pela tabela de multiclasse (o pacto do bruxo fica à parte)
    const casters = [{ sc, lv: clsLvl }, ...multi.map((m) => ({ sc: scOf(m.cls, m.sub, m.level), lv: m.level }))].filter((x) => x.sc);
    const slotCasters = casters.filter((x) => x.sc.progression !== 'pact');
    const casterLevel = slotCasters.reduce((n, x) => n + (x.sc.progression === 'full' ? x.lv : x.sc.progression === 'half' ? Math.floor(x.lv / 2) : x.sc.progression === 'artificer' ? Math.ceil(x.lv / 2) : x.sc.progression === 'third' ? Math.floor(x.lv / 3) : 0), 0);
    const multiSlots = slotCasters.length >= 2 && casterLevel > 0 ? FULL[Math.min(20, casterLevel) - 1] : null;
    const pactCaster = casters.find((x) => x.sc.progression === 'pact');
    const pactSlots = pactCaster && casters.length >= 2 ? slotsFor('pact', pactCaster.lv) : null;
    if (sc) {
      const ab = sc.ability;
      const slots = multiSlots && sc.progression !== 'pact' ? multiSlots : slotsFor(sc.progression, clsLvl);
      const maxSpellLevel = sc.progression === 'pact' ? slots.length : slots.length;
      let known = sc.known ? byLevel(sc.known, clsLvl) : null;
      let prepared = null;
      if (sc.type === 'prepared' || sc.type === 'spellbook') {
        const lvlFactor = sc.progression === 'half' ? Math.floor(clsLvl / 2) : sc.progression === 'artificer' ? Math.ceil(clsLvl / 2) : clsLvl;
        prepared = Math.max(1, mods[ab] + lvlFactor);
      }
      spellcasting = {
        ability: ab, type: sc.type, progression: sc.progression, list: sc.list || (cls ? cls.name : ''), dc: 8 + prof + mods[ab], attack: prof + mods[ab],
        cantrips: sc.cantrips ? byLevel(sc.cantrips, clsLvl) || 0 : 0, known, prepared, slots, maxSpellLevel, pactSlots,
        listNames: sc.listNames || [], extraList: sub && sub.extraSpellList ? sub.extraSpellList : null,
        bonusSpells: sub && sub.spells ? Object.entries(sub.spells).filter(([l]) => Number(l) <= clsLvl).flatMap(([, list]) => list) : [],
        mysticArcanum: cls && cls.mysticArcanum ? cls.mysticArcanum.filter((x) => x.level <= clsLvl).map((x) => x.spellLevel) : []
      };
    }

    // magia das outras classes (CD, ataque, truques e magias conhecidas/preparadas de cada uma)
    const multiCasting = multi
      .map((m) => {
        const s2 = scOf(m.cls, m.sub, m.level);
        if (!s2) return null;
        const lf = s2.progression === 'half' ? Math.floor(m.level / 2) : s2.progression === 'artificer' ? Math.ceil(m.level / 2) : m.level;
        return { className: m.cls.name, classId: m.cls.id, ability: s2.ability, type: s2.type, progression: s2.progression, dc: 8 + prof + mods[s2.ability], attack: prof + mods[s2.ability], cantrips: s2.cantrips ? byLevel(s2.cantrips, m.level) || 0 : 0, known: s2.known ? byLevel(s2.known, m.level) : null, prepared: s2.type === 'prepared' || s2.type === 'spellbook' ? Math.max(1, mods[s2.ability] + lf) : null, slots: multiSlots || slotsFor(s2.progression, m.level) };
      })
      .filter(Boolean);
    // só a outra classe conjura: usa a magia dela como principal
    if (!spellcasting && multiCasting.length) {
      const mc = multiCasting[0];
      spellcasting = Object.assign({ list: mc.className, listNames: [], extraList: null, bonusSpells: [], mysticArcanum: [], maxSpellLevel: (mc.slots || []).length, pactSlots }, mc);
    }

    // ---- características ----
    const features = [];
    if (race) (race.traits || []).forEach((t) => features.push(Object.assign({ source: race.name, kind: 'raça', level: 1 }, t)));
    if (subrace) (subrace.traits || []).forEach((t) => features.push(Object.assign({ source: subrace.name, kind: 'raça', level: 1 }, t)));
    if (cls) (cls.features || []).filter((f) => f.level <= clsLvl).forEach((f) => features.push(Object.assign({ source: cls.name, kind: 'classe' }, f)));
    if (sub) (sub.features || []).filter((f) => f.level <= clsLvl).forEach((f) => features.push(Object.assign({ source: sub.name, kind: 'subclasse' }, f)));
    for (const m of multi) {
      (m.cls.features || []).filter((f) => f.level <= m.level).forEach((f) => features.push(Object.assign({ source: m.cls.name, kind: 'classe', multi: true }, f)));
      if (m.sub) (m.sub.features || []).filter((f) => f.level <= m.level).forEach((f) => features.push(Object.assign({ source: m.sub.name, kind: 'subclasse', multi: true }, f)));
    }
    if (bg && bg.feature) features.push(Object.assign({ source: bg.name, kind: 'antecedente', level: 1 }, bg.feature));
    feats.forEach((f) => features.push({ source: 'Talento', kind: 'talento', level: f.gainedAt, name: f.name, desc: f.desc }));

    const resOf = (c2, lv) => (c2 ? (c2.resources || []).map((r) => ({ name: r.name, value: byLevel(r.byLevel, lv), short: r.short, classId: c2.id })).filter((r) => r.value !== null && r.value !== undefined && r.value !== '' && r.value !== 0) : []);
    const resources = [...resOf(cls, clsLvl), ...multi.flatMap((m) => resOf(m.cls, m.level))];

    return {
      level, prof, race, subrace, cls, sub, bg, scores, mods, bonus, saves: saveList, skills, passive, maxHp, hitDie, ac, armor, speed, initiative,
      spellcasting, features, resources, feats, asiSlots, needsSubclass: !!(cls && clsLvl >= (cls.subclassLevel || 3) && !sub),
      clsLvl, multi: multi.map((m) => ({ classId: m.cls.id, className: m.cls.name, level: m.level, sub: m.sub, needsSubclass: m.level >= (m.cls.subclassLevel || 3) && !m.sub })), asiMulti, hitDice, multiCasting, pactSlots, casterLevel
    };
  }

  // Multiclasse (SRD): atributo mínimo 13 na classe atual e na nova, e o que se ganha ao entrar
  const MULTI_REQ = {
    barbaro: [['for']], bardo: [['car']], bruxo: [['car']], clerigo: [['sab']], druida: [['sab']], feiticeiro: [['car']],
    guerreiro: [['for', 'des']], ladino: [['des']], mago: [['int']], monge: [['des'], ['sab']], paladino: [['for'], ['car']], patrulheiro: [['des'], ['sab']], artifice: [['int']]
  };
  const MULTI_PROF = {
    barbaro: { text: 'Escudos, armas simples e marciais' }, bardo: { text: 'Armadura leve, um instrumento musical', skills: 1 }, bruxo: { text: 'Armadura leve, armas simples' },
    clerigo: { text: 'Armadura leve e média, escudos' }, druida: { text: 'Armadura leve e média, escudos' }, feiticeiro: { text: 'Nenhuma proficiência nova' },
    guerreiro: { text: 'Armadura leve e média, escudos, armas simples e marciais' }, ladino: { text: 'Armadura leve, ferramentas de ladrão', skills: 1 }, mago: { text: 'Nenhuma proficiência nova' },
    monge: { text: 'Armas simples, espadas curtas' }, paladino: { text: 'Armadura leve e média, escudos, armas simples e marciais' }, patrulheiro: { text: 'Armadura leve e média, escudos, armas simples e marciais', skills: 1 },
    artifice: { text: 'Armadura leve e média, escudos, ferramentas de ladrão e de funileiro' }
  };
  // [[a, b]] = a OU b; [[a], [b]] = a E b
  function multiReqOk(classId, scores) {
    const req = MULTI_REQ[classId];
    if (!req) return { ok: true, text: '' };
    const names = (k) => (ABILITIES.find((a) => a.key === k) || {}).short;
    const ok = req.every((alt) => alt.some((k) => (scores[k] || 0) >= 13));
    return { ok, text: req.map((alt) => alt.map(names).join(' ou ') + ' 13').join(' e ') };
  }

  return { raceAsiChoice, ABILITIES, AB_BY_NAME, SKILLS, STANDARD_ARRAY, POINT_COST, POINT_BUDGET, ARMORS, mod, fmt, profBonus, slotsFor, compute, byLevel, MULTI_REQ, MULTI_PROF, multiReqOk };
});
