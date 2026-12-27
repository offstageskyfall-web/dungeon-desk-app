// Gera os SVGs dos ícones de criatura (brancos, com margem) em public/shared/creature-icons/.
// Fonte: pacote @iconify-json/game-icons (game-icons.net, licença CC BY 3.0). Rodar: node scripts/build-creature-icons.js
const fs = require('fs');
const path = require('path');

(async () => {
  const root = path.join(__dirname, '..');
  const { ALL_ICONS } = await import('file:///' + path.join(root, 'public', 'shared', 'creature-icons.js').replace(/\\/g, '/'));
  const set = require(path.join(root, 'node_modules', '@iconify-json', 'game-icons', 'icons.json'));
  const out = path.join(root, 'public', 'shared', 'creature-icons');
  fs.mkdirSync(out, { recursive: true });
  const W = set.width || 512;
  const H = set.height || 512;
  let n = 0;
  for (const name of ALL_ICONS) {
    const ic = set.icons[name];
    if (!ic) {
      console.warn('ícone não encontrado:', name);
      continue;
    }
    const w = ic.width || W;
    const h = ic.height || H;
    // 80% do tamanho, centralizado, em branco (o círculo colorido do token fica atrás)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="256" height="256" style="color:#fff"><g transform="translate(${w * 0.1} ${h * 0.1}) scale(0.8)" fill="#fff">${ic.body.replace(/currentColor/g, '#fff')}</g></svg>`;
    fs.writeFileSync(path.join(out, name + '.svg'), svg);
    n++;
  }
  fs.writeFileSync(path.join(out, 'LICENSE.txt'), 'Ícones de game-icons.net (Lorc, Delapouite e colaboradores).\nLicença Creative Commons Attribution 3.0 Unported (CC BY 3.0): https://creativecommons.org/licenses/by/3.0/\nFonte: https://game-icons.net\n');
  console.log(`${n} ícones gerados em ${out}`);
})();
