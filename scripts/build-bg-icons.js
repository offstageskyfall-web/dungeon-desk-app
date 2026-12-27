// Gera public/shared/bg-icons.svg: um sprite com ícones de RPG (game-icons.net, CC BY 3.0)
// usados na malha flutuante do fundo da tela de entrada do jogador.
// Uso: node scripts/build-bg-icons.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const set = require(path.join(root, 'node_modules', '@iconify-json', 'game-icons', 'icons.json'));

const NAMES = [
  'dice-twenty-faces-twenty', 'd4', 'dice-eight-faces-eight', 'perspective-dice-six-faces-random',
  'spell-book', 'book-cover', 'scroll-unfurled', 'scroll-quill',
  'broadsword', 'battle-axe', 'round-shield',
  'wizard-staff', 'crystal-ball', 'pointy-hat',
  'treasure-map', 'open-treasure-chest', 'torch', 'dungeon-gate', 'beer-stein'
];

const symbols = NAMES.map((n) => {
  const ic = set.icons[n];
  if (!ic) throw new Error('ícone não encontrado: ' + n);
  const w = ic.width || set.width || 512;
  const h = ic.height || set.height || 512;
  return `<symbol id="bg-${n}" viewBox="0 0 ${w} ${h}">${ic.body}</symbol>`;
});

const out = path.join(root, 'public', 'shared', 'bg-icons.svg');
fs.writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg"><!-- game-icons.net (Lorc, Delapouite e colaboradores), CC BY 3.0 -->${symbols.join('')}</svg>\n`);
console.log(NAMES.length + ' ícones →', out);
