// Acha as magias citadas nos textos das fichas de criaturas (listas de conjuração e menções soltas).
// Funções puras: recebem a lista de magias e devolvem trechos [início, fim, magia] do texto original.

// grafias usadas nas fichas (tradução diferente ou erro de digitalização) → nome da magia no compêndio
const ALIASES = {
  'transição planar': 'Viagem Planar',
  'mudança de plano': 'Viagem Planar',
  'telecinese': 'Telecinésia',
  'luzes dançantes': 'Globos de Luz',
  'detectar bem e mal': 'Detectar o Bem e Mal',
  'detectar o bem e o mal': 'Detectar o Bem e Mal',
  'detectar mal e bem': 'Detectar o Bem e Mal',
  'proteção contra o bem e o mal': 'Proteção contra o Bem e Mal',
  'dissipar o bem e o mal': 'Dissipar o Bem e Mal',
  'dissipar o mal e bem': 'Dissipar o Bem e Mal',
  'controlar água': 'Controlar a Água',
  'teleporte': 'Teletransporte',
  'teleportar': 'Teletransporte',
  'mão mágica': 'Mãos Mágicas',
  'portais arcanos': 'Portal Arcano',
  'línguas': 'Idiomas',
  'nuvem fétida': 'Névoa Fétida',
  'fundir-se às rochas': 'Mesclar-se às Rochas',
  'força espectral': 'Força Fantasmagórica',
  'indetectável': 'Dificultar Detecção',
  'prestidigitação arcana': 'Prestidigitação',
  'polimorfa': 'Metamorfose',
  'polimorfia': 'Metamorfose',
  'emaranhar': 'Constrição',
  'falar com mortos': 'Falar com os Mortos',
  'escalada de aranha': 'Patas de Aranha',
  'muralha de energia': 'Muralha de Força',
  'voar': 'Voo',
  'imagem menor': 'Ilusão Menor',
  'dominar fera': 'Dominar Besta',
  'passo arbóreo': 'Caminhar em Árvores',
  'arte druídica': 'Druidismo',
  'caminhar sobre as águas': 'Andar na Água',
  'amigos': 'Amizade',
  'turvar': 'Nublar',
  'defensor da fé': 'Guardião da Fé',
  'concha antivida': 'Cúpula Antivida',
  'inverter gravidade': 'Inverter a Gravidade',
  'tempestade glacial': 'Tempestade de Gelo',
  'raio teleguiado': 'Raio Guiador',
  'crescimento de plantas': 'Ampliar Plantas',
  'sentido feral': 'Sentido Bestial',
  'revivifcar': 'Revivificar',
  'curar ferimento': 'Curar Ferimentos',
  'globo de luz': 'Globos de Luz',
  'localizar objetos': 'Localizar Objeto',
  'espírito guardião': 'Espíritos Guardiões',
  'palavra de cura em massa': 'Palavra Curativa em Massa',
  'animar os mortos': 'Animar Mortos',
  'passo sem rastro': 'Passos sem Pegadas',
  'criar comida e água': 'Criar Alimentos',
  'ogo das fadas': 'Fogo das Fadas',
  'indetectave': 'Dificultar Detecção'
};
// frases comuns que coincidem com nomes de magia mas, fora das listas de conjuração, quase nunca são a magia
const LOOSE_STOP = new Set(['luzdodia', 'causarmedo', 'luzsolar', 'visaonoescuro', 'armamagica', 'alterarforma', 'raiodefogo', 'raioarcano', 'mudarforma', 'iradanatureza']);

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const squash = (s) => fold(s).replace(/[^a-z0-9]/g, '');
const isWordCh = (c) => !!c && /[\p{L}\p{N}]/u.test(c);

// item de lista de conjuração: antes vem ":" "," ou "e"/"ou"; depois vem "," "." ";" "(" "*", fim, ou "e"/"ou"
function inList(t, a, b) {
  const before = t.slice(Math.max(0, a - 6), a).replace(/\s+$/, '');
  const after = t.slice(b, b + 6).replace(/^\s+/, '');
  const okB = !before || /[:,;]$/.test(before) || /(^|\s)(e|ou)$/i.test(before);
  const okA = !after || /^[,.;:()*/]/.test(after) || /^(e|ou)(\s|$)/i.test(after) || /^\d/.test(after) || /^\p{Lu}/u.test(after);
  return okB && okA;
}

let cache = null;
// índice: chave sem espaços/acentos → magia; guardado enquanto a lista de magias não mudar
export function spellIndex(spells) {
  if (cache && cache.src === spells && cache.n === spells.length) return cache;
  const byName = new Map();
  for (const s of spells) if (s && s.name && !byName.has(squash(s.name))) byName.set(squash(s.name), s);
  const keys = [];
  const add = (key, s, words) => {
    if (key.length < 3 || !s) return;
    keys.push({ key, s, multi: words > 1 });
  };
  for (const [k, s] of byName) add(k, s, String(s.name).trim().split(/\s+/).length);
  for (const [alias, target] of Object.entries(ALIASES)) {
    const s = byName.get(squash(target));
    if (s && !byName.has(squash(alias))) add(squash(alias), s, alias.split(/\s+/).length);
  }
  keys.sort((a, b) => b.key.length - a.key.length);
  cache = { src: spells, n: spells.length, keys, byId: new Map(spells.map((s) => [s.id, s])) };
  return cache;
}

// É um bloco de conjuração? (nome "Conjuração", "Magia Inata"... ou listas "À vontade:", "1/dia cada:")
export function isCastingEntry(e) {
  const n = fold(e && e.name);
  const d = fold(e && e.desc);
  return (/conjura|^magias?\b|inata|psion|spellcast/.test(n) && !/resist/.test(n)) || /(a vontade|\d+\s*\/\s*dia|truques?|\d+o? nivel[^:]{0,30})\s*(\([^)]*\))?\s*:/.test(d);
}

// Trechos com magia no texto: [{ a, b, s }] (a..b no texto original), sem sobreposição
export function findSpells(text, spells, { casting = false } = {}) {
  const t = String(text || '');
  if (!t || !spells || !spells.length) return [];
  const idx = spellIndex(spells);
  // texto "espremido" (só letras/números, sem acento) com o mapa de volta para o original
  let sq = '';
  const pos = [];
  for (let i = 0; i < t.length; i++) {
    const c = fold(t[i]).replace(/[^a-z0-9]/g, '');
    for (const ch of c) {
      sq += ch;
      pos.push(i);
    }
  }
  const used = new Uint8Array(t.length);
  const out = [];
  for (const { key, s, multi } of idx.keys) {
    if (!multi && !casting) continue; // nome de uma palavra só vale em lista de conjuração
    if (!casting && LOOSE_STOP.has(key)) continue;
    let from = 0;
    let at;
    while ((at = sq.indexOf(key, from)) >= 0) {
      from = at + 1;
      const a = pos[at];
      const b = pos[at + key.length - 1] + 1;
      if (isWordCh(t[a - 1]) || isWordCh(t[b])) continue; // pedaço de outra palavra
      const span = t.slice(a, b);
      if (!multi && /\s/.test(span)) continue; // magia de uma palavra não pode juntar duas palavras
      if (!multi && !inList(t, a, b)) continue; // palavra solta ("resistência", "luz") só vale como item de lista
      if (span.length > key.length * 2 + 4) continue;
      let busy = false;
      for (let i = a; i < b; i++) if (used[i]) { busy = true; break; }
      if (busy) continue;
      for (let i = a; i < b; i++) used[i] = 1;
      out.push({ a, b, s });
    }
  }
  return out.sort((x, y) => x.a - y.a);
}
