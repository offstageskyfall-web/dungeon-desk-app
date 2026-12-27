// Condições da quinta edição (e algumas marcas úteis) com ícone e cor, usadas nos tokens e no combate.
// O texto de cada uma é um resumo curto escrito para o app.
export const CONDITIONS = [
  { id: 'Agarrado', icon: 'grab', color: '#c97b2a', tip: 'Deslocamento 0.' },
  { id: 'Amedrontado', icon: 'frown', color: '#8e5bd1', tip: 'Desvantagem enquanto vê a fonte do medo; não pode se aproximar dela.' },
  { id: 'Atordoado', icon: 'zap', color: '#e0b020', tip: 'Incapacitado, fala mal; falha em testes de FOR e DES; ataques contra têm vantagem.' },
  { id: 'Caído', icon: 'arrow-down-to-line', color: '#8a6d4b', tip: 'Só rasteja; desvantagem nos ataques; ataques corpo a corpo contra têm vantagem.' },
  { id: 'Cego', icon: 'eye-off', color: '#5d6b78', tip: 'Falha no que depende de visão; desvantagem nos ataques; ataques contra têm vantagem.' },
  { id: 'Contido', icon: 'link-2', color: '#a0522d', tip: 'Deslocamento 0; desvantagem em ataques e DES; ataques contra têm vantagem.' },
  { id: 'Enfeitiçado', icon: 'heart', color: '#d94f8a', tip: 'Não ataca quem o enfeitiçou; essa criatura tem vantagem social com ele.' },
  { id: 'Envenenado', icon: 'flask-conical', color: '#4caf50', tip: 'Desvantagem em ataques e testes de habilidade.' },
  { id: 'Exausto', icon: 'battery-low', color: '#b07d48', tip: 'Penalidades por nível de exaustão.' },
  { id: 'Incapacitado', icon: 'ban', color: '#9e3b3b', tip: 'Não pode agir nem reagir.' },
  { id: 'Inconsciente', icon: 'moon', color: '#3f51b5', tip: 'Incapacitado e caído; ataques contra têm vantagem; acerto próximo é crítico.' },
  { id: 'Invisível', icon: 'ghost', color: '#78909c', tip: 'Não pode ser visto; vantagem nos ataques; ataques contra têm desvantagem.' },
  { id: 'Paralisado', icon: 'snowflake', color: '#29b6f6', tip: 'Incapacitado, não se move; ataques contra têm vantagem; acerto próximo é crítico.' },
  { id: 'Petrificado', icon: 'mountain', color: '#9e9e9e', tip: 'Virou pedra: incapacitado e resistente a todo dano.' },
  { id: 'Surdo', icon: 'ear-off', color: '#607d8b', tip: 'Falha no que depende de audição.' },
  { id: 'Concentrando', icon: 'brain', color: '#26a69a', tip: 'Mantendo uma magia; dano pede teste de CON.' },
  { id: 'Marcado', icon: 'flag', color: '#e53935', tip: 'Marca livre (alvo, maldição, presa...).' },
  { id: 'Abençoado', icon: 'sparkles', color: '#fbc02d', tip: 'Marca livre (bênção, inspiração...).' },
  { id: 'Em chamas', icon: 'flame', color: '#ff7043', tip: 'Marca livre (queimando, dano contínuo).' },
  { id: 'Sangrando', icon: 'heart-pulse', color: '#c62828', tip: 'Marca livre (sangramento, morrendo...).' }
];
export const CONDITION_NAMES = CONDITIONS.map((c) => c.id);
export const conditionInfo = (id) => CONDITIONS.find((c) => c.id === id) || { id, icon: 'circle-alert', color: '#777', tip: '' };

// Cores dos anéis de status (estilo "anéis coloridos": o grupo decide o que cada cor significa)
export const RING_COLORS = [
  ['#e53935', 'Vermelho'], ['#fb8c00', 'Laranja'], ['#fdd835', 'Amarelo'], ['#43a047', 'Verde'],
  ['#1e88e5', 'Azul'], ['#8e24aa', 'Roxo'], ['#ec407a', 'Rosa'], ['#eeeeee', 'Branco']
];

// Ícones como imagens (para desenhar no canvas), lidos do mesmo sprite usado na interface
let symbols = null;
const imgs = new Map();
let loading = null;
function loadSprite(onReady) {
  if (symbols || loading) return;
  loading = fetch('/shared/icons.svg')
    .then((r) => r.text())
    .then((txt) => {
      symbols = new Map();
      for (const m of txt.matchAll(/<symbol id="i-([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/g)) symbols.set(m[1], m[2]);
      onReady && onReady();
    })
    .catch(() => {});
}
// devolve uma imagem branca do ícone (ou null enquanto carrega)
export function iconImage(name, onReady) {
  if (!symbols) {
    loadSprite(onReady);
    return null;
  }
  let img = imgs.get(name);
  if (!img) {
    const inner = symbols.get(name) || symbols.get('circle-alert') || '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
    img = new Image();
    img.onload = () => onReady && onReady();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    imgs.set(name, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}
