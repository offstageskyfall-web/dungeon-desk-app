// Temas dos dados 3D, inspirados nos estilos de dados de RPG mais vendidos: mesclados de duas cores,
// perolados, salpicados, translúcidos, metal e opacos clássicos. Cada pessoa escolhe o seu (lembrado neste
// aparelho) e ele vai junto com cada rolagem, então todos veem os dados de cada um com o tema dele.
// O número tem de ser lido de longe: cor de contraste escolhida para cada tema + contorno forte.
//   body/body2: cores do corpo ('player' = cor 1 escolhida, 'player2' = cor 2) • dots: cores do salpicado
//   num / line: número e contorno ('auto' = branco ou preto, o que contrastar mais)
//   finish: 'opaco' | 'mescla' | 'perola' | 'salpico' | 'vidro' | 'metal'

export const DICE_SKINS = [
  { id: 'sua-cor', name: 'Na sua cor', group: 'Sua cor', body: 'player', num: 'auto', finish: 'opaco' },
  { id: 'mescla-sua', name: 'Mesclado na sua cor', group: 'Sua cor', body: 'player', body2: 'player2', num: 'auto', finish: 'mescla' },
  { id: 'roxo-turquesa', name: 'Roxo e turquesa', group: 'Mesclados', body: '#5b2a86', body2: '#1fa8a0', num: '#f4c34f', line: '#1a0a2a', finish: 'mescla' },
  { id: 'vermelho-preto', name: 'Vermelho e preto', group: 'Mesclados', body: '#b3161f', body2: '#141414', num: '#f4c34f', line: '#000000', finish: 'mescla' },
  { id: 'verde-preto', name: 'Verde e preto', group: 'Mesclados', body: '#1f7a3a', body2: '#101512', num: '#f4c34f', line: '#000000', finish: 'mescla' },
  { id: 'perola-celeste', name: 'Perolado celeste', group: 'Perolados', body: '#6fa8dc', num: '#ffffff', line: '#123a63', finish: 'perola' },
  { id: 'perola-violeta', name: 'Perolado violeta', group: 'Perolados', body: '#8a5bc4', num: '#f4c34f', line: '#2a0f45', finish: 'perola' },
  { id: 'perola-rosa', name: 'Perolado rosa', group: 'Perolados', body: '#e07aa6', num: '#ffffff', line: '#5a1232', finish: 'perola' },
  { id: 'espaco', name: 'Salpicado espaço', group: 'Salpicados', body: '#121423', dots: ['#7fb3ff', '#ffffff'], num: '#ffffff', line: '#000000', finish: 'salpico' },
  { id: 'vulcao', name: 'Salpicado vulcão', group: 'Salpicados', body: '#2a1410', dots: ['#ff6a1a', '#ffd34a'], num: '#ffffff', line: '#000000', finish: 'salpico' },
  { id: 'esmeralda', name: 'Esmeralda', group: 'Translúcidos', body: '#19a35b', num: '#ffffff', line: '#043018', finish: 'vidro' },
  { id: 'rubi', name: 'Rubi', group: 'Translúcidos', body: '#c0122e', num: '#f4c34f', line: '#2a0008', finish: 'vidro' },
  { id: 'ametista', name: 'Ametista', group: 'Translúcidos', body: '#7b3fc2', num: '#ffffff', line: '#22073f', finish: 'vidro' },
  { id: 'ouro', name: 'Metal ouro velho', group: 'Metal', body: '#c99a3c', num: '#140d02', line: '#fff0c4', finish: 'metal' },
  { id: 'prata', name: 'Metal prata', group: 'Metal', body: '#b9c1c8', num: '#a3121c', line: '#ffffff', finish: 'metal' },
  { id: 'branco', name: 'Opaco branco', group: 'Opacos', body: '#ecebe7', num: '#151515', line: '#ffffff', finish: 'opaco' },
  { id: 'preto', name: 'Opaco preto', group: 'Opacos', body: '#151515', num: '#ffffff', line: '#000000', finish: 'opaco' }
];

// temas antigos → o mais parecido
const LEGACY = {
  classico: 'sua-cor', redemoinho: 'mescla-sua', marfim: 'branco', obsidiana: 'preto', aco: 'prata', cobre: 'ouro', cristal: 'rubi', gemas: 'rubi',
  galaxia: 'espaco', marmore: 'branco', madeira: 'vulcao', brilho: 'esmeralda', runa: 'espaco', brasa: 'vulcao', gelo: 'perola-celeste',
  rubro: 'vermelho-preto', noite: 'preto', oceano: 'perola-celeste', floresta: 'verde-preto', arcano: 'roxo-turquesa', sol: 'sua-cor', abobora: 'vulcao', rosa: 'perola-rosa', neon: 'verde-preto'
};
export const skinById = (id) => DICE_SKINS.find((s) => s.id === (LEGACY[id] || id)) || DICE_SKINS[0];

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// número branco ou preto, o que contrastar mais com a cor (média das duas no mesclado)
export function autoNum(hex, hex2) {
  const l = hex2 ? (lum(hex) + lum(hex2)) / 2 : lum(hex);
  return l > 0.52 ? { num: '#141414', line: '#ffffff' } : { num: '#ffffff', line: '#141414' };
}
// cores efetivas de um tema (resolve as cores escolhidas pela pessoa)
export function skinColors(s, c1, c2) {
  const pick = (v) => (v === 'player' ? c1 : v === 'player2' ? c2 : v);
  const body = pick(s.body);
  const body2 = s.body2 ? pick(s.body2) : null;
  const a = s.num === 'auto' ? autoNum(body, body2) : null;
  return { body, body2, dots: s.dots || null, num: a ? a.num : s.num, line: a ? a.line : s.line };
}

// ---- preferência de cada pessoa (neste aparelho) ----
const CKEY = 'mdm.diceColor';
const C2KEY = 'mdm.diceColor2';
const SKEY = 'mdm.diceSkin';
const okHex = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
export function getDiceColor() {
  try {
    const v = localStorage.getItem(CKEY);
    if (okHex(v)) return v;
  } catch {}
  return '#b8312f';
}
export function getDiceColor2() {
  try {
    const v = localStorage.getItem(C2KEY);
    if (okHex(v)) return v;
  } catch {}
  return '#1b1b1f';
}
export function getDiceSkin() {
  try {
    const v = localStorage.getItem(SKEY);
    if (v) return skinById(v).id;
  } catch {}
  return 'sua-cor';
}
export function setDicePrefs({ color, color2, skin } = {}) {
  try {
    if (color) localStorage.setItem(CKEY, color);
    if (color2) localStorage.setItem(C2KEY, color2);
    if (skin) localStorage.setItem(SKEY, skin);
  } catch {}
}
// amostra simples (enquanto a prévia 3D não fica pronta)
export function skinSwatch(s, c1, c2) {
  const c = skinColors(s, c1, c2);
  return c.body2 ? `linear-gradient(135deg, ${c.body} 45%, ${c.body2} 55%)` : `radial-gradient(circle at 35% 30%, ${c.body}, ${c.body} 55%, #00000066 120%)`;
}
