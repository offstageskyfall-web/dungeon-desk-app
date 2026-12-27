// Copia as fontes usadas e gera um sprite SVG com os ícones (Lucide, licença ISC) para public/.
// Uso: node scripts/build-assets.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const nm = path.join(root, 'node_modules');
const fontsOut = path.join(root, 'public', 'fonts');
fs.mkdirSync(fontsOut, { recursive: true });

const FONTS = [
  ['roboto', 'Roboto', 400, 'normal'],
  ['roboto', 'Roboto', 500, 'normal'],
  ['roboto', 'Roboto', 700, 'normal'],
  ['roboto', 'Roboto', 400, 'italic'],
  ['roboto-condensed', 'Roboto Condensed', 700, 'normal'],
  ['roboto-condensed', 'Roboto Condensed', 400, 'normal'],
  ['alegreya-sc', 'Alegreya SC', 700, 'normal'],
  ['alegreya-sans', 'Alegreya Sans', 400, 'normal'],
  ['alegreya-sans', 'Alegreya Sans', 700, 'normal'],
  ['alegreya-sans', 'Alegreya Sans', 400, 'italic'],
  ['alegreya-sans', 'Alegreya Sans', 700, 'italic']
];

let css = '/* Gerado por scripts/build-assets.js — fontes sob SIL Open Font License */\n';
for (const [pkg, family, weight, style] of FONTS) {
  for (const subset of ['latin', 'latin-ext']) {
    const file = `${pkg}-${subset}-${weight}-${style}.woff2`;
    const src = path.join(nm, '@fontsource', pkg, 'files', file);
    if (!fs.existsSync(src)) {
      console.warn('fonte não encontrada:', file);
      continue;
    }
    fs.copyFileSync(src, path.join(fontsOut, file));
    const range = subset === 'latin'
      ? 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
      : 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
    css += `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:swap;src:url(/fonts/${file}) format('woff2');unicode-range:${range}}\n`;
  }
}
fs.writeFileSync(path.join(fontsOut, 'fonts.css'), css);
// licenças exigidas pelas fontes (SIL OFL) e pelos ícones (Lucide, ISC)
const oflPkgs = ['roboto', 'roboto-condensed', 'alegreya-sans', 'alegreya-sc'];
const ofl = oflPkgs.map((p) => fs.readFileSync(path.join(nm, '@fontsource', p, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n'));
const cut = ofl[0].indexOf('This Font Software is licensed');
fs.writeFileSync(path.join(fontsOut, 'OFL.txt'), ofl.map((t, i) => `${oflPkgs[i]}: ${t.split('\n')[0]}\n`).join('\n') + '\n' + ofl[0].slice(cut));
fs.copyFileSync(path.join(nm, 'lucide-static', 'LICENSE'), path.join(root, 'public', 'shared', 'icons-LICENSE.txt'));

const ICONS = [
  'castle', 'cast', 'git-branch', 'scan', 'history', 'undo-2', 'redo-2', 'sliders-horizontal', 'scroll-text', 'shield', 'drama', 'map', 'swords', 'compass', 'sword', 'skull', 'sparkles', 'link', 'message-square',
  'mic', 'mic-off', 'headphones', 'headphone-off', 'phone-off', 'plus', 'dices', 'eye', 'eye-off', 'trash-2', 'pencil', 'play',
  'chevron-left', 'chevron-right', 'image-up', 'users', 'map-pin', 'volume-2', 'volume-x', 'music', 'list-music', 'skip-back', 'skip-forward', 'pause', 'square', 'repeat', 'download', 'check', 'triangle-alert', 'layers', 'focus', 'cloud-fog', 'eraser', 'paintbrush', 'settings', 'keyboard', 'info', 'x', 'log-in', 'book-open', 'heart', 'minus',
  'user', 'crown', 'ruler', 'send', 'grid-3x3', 'search', 'flag', 'lock', 'radio', 'lightbulb', 'hand', 'circle-alert',
  'list-x', 'maximize', 'minimize', 'panel-left-close', 'panel-left-open', 'armchair', 'grip-horizontal', 'chevron-down', 'chevron-up', 'user-x', 'list', 'flame', 'house', 'save',
  'scale', 'table-2', 'coins', 'gem', 'arrow-left-right', 'panel-right-close', 'panel-right-open', 'id-card', 'gavel', 'refresh-cw', 'coffee', 'bed', 'paw-print', 'sun',
  'grab', 'frown', 'zap', 'arrow-down-to-line', 'link-2', 'flask-conical', 'battery-low', 'ban', 'moon', 'ghost', 'snowflake', 'mountain', 'ear-off', 'brain', 'heart-pulse',
  'rotate-cw', 'rotate-ccw', 'copy', 'bring-to-front', 'send-to-back', 'lock-open', 'circle-dashed', 'tag', 'palette', 'maximize-2', 'sticker',
  'door-open', 'door-closed', 'brick-wall', 'scissors', 'app-window', 'spline', 'glasses', 'square-dashed-bottom', 'file-up', 'venetian-mask', 'paint-roller', 'lamp-wall-up', 'eye-closed',
  'notebook-pen', 'magnet', 'star', 'chevrons-up-down', 'scaling', 'navigation-2', 'picture-in-picture-2', 'calendar-days', 'waypoints', 'network', 'list-tree', 'file-text', 'hash', 'book-marked', 'workflow', 'bold', 'italic', 'heading', 'list-checks', 'quote', 'image', 'corner-down-right', 'grip-vertical', 'columns-2', 'arrow-up-right', 'square-check', 'group',
  'library', 'zoom-in', 'zoom-out', 'bookmark', 'bookmark-plus', 'panel-left', 'panel-right', 'ellipsis', 'crop', 'sticky-note', 'unlink', 'clapperboard', 'clipboard-paste', 'circle-help', 'user-cog', 'images',
  'folder', 'folder-open', 'folder-plus', 'external-link', 'wand-sparkles', 'cloud-rain', 'cloud-lightning', 'cloud-snow', 'wind', 'leaf', 'droplets', 'sparkle', 'cloud-hail', 'tornado', 'cloud', 'cloud-upload', 'cloud-download', 'cloud-off', 'unplug', 'video', 'video-off', 'bomb', 'bow-arrow', 'axe', 'octagon-alert', 'target'
];
let sprite = '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">\n';
for (const name of ICONS) {
  const file = path.join(nm, 'lucide-static', 'icons', name + '.svg');
  if (!fs.existsSync(file)) {
    console.warn('ícone não encontrado:', name);
    continue;
  }
  const svg = fs.readFileSync(file, 'utf8');
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<!--[\s\S]*?-->/g, '').trim();
  sprite += `<symbol id="i-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</symbol>\n`;
}
// ícones desenhados para o app (mesmo traço dos do Lucide)
const CUSTOM = {
  // cartola de boca para cima com a varinha saindo dela: aba Invocações da ficha rápida
  'top-hat-wand': '<ellipse cx="10" cy="9.5" rx="8" ry="3" fill="currentColor" fill-opacity=".3" /><path d="M5 12v7.5A1.5 1.5 0 0 0 6.5 21h7a1.5 1.5 0 0 0 1.5-1.5V12" /><path d="M5 17.5h10" /><path d="m10.5 9.5 8-7.5" /><path d="M21.5 5v3.5" /><path d="M19.75 6.75h3.5" />'
};
for (const [name, inner] of Object.entries(CUSTOM)) sprite += `<symbol id="i-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</symbol>\n`;
sprite += '</svg>\n';
fs.writeFileSync(path.join(root, 'public', 'shared', 'icons.svg'), sprite);
// leitor de PDF (pdf.js, licença Apache 2.0): biblioteca, worker, mapas de caracteres e fontes padrão
const pdfSrc = path.join(nm, 'pdfjs-dist');
const pdfOut = path.join(root, 'public', 'vendor', 'pdfjs');
fs.mkdirSync(pdfOut, { recursive: true });
for (const f of ['build/pdf.min.mjs', 'build/pdf.worker.min.mjs', 'LICENSE']) fs.copyFileSync(path.join(pdfSrc, f), path.join(pdfOut, path.basename(f)));
for (const dir of ['cmaps', 'standard_fonts']) fs.cpSync(path.join(pdfSrc, dir), path.join(pdfOut, dir), { recursive: true });
console.log('Fontes, ícones e pdf.js gerados.');
