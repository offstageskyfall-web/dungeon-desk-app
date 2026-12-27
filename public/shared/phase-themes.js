// Temas da transformação (segunda forma): cores, efeitos na placa de vídeo e o som de cada um.
// hot: faíscas (clara, média, escura). heat: brilho que se junta antes do salto. wave: onda da batida [borda, corpo].
// big: batida maior (onda, poeira e tremor). debris: pedras que voam. tentacles: tentáculos de sombra.
// ground / air / glow: efeitos de trap-gl.js no chão, na fumaça e na luz. Os nomes também estão em server/phase.js.
export const PHASE_THEMES = {
  brasas: { name: 'Brasas', tip: 'O chão racha em brasa', hot: ['255,246,214', '255,150,60', '214,34,24'], heat: '255,60,24', flash: '255,190,120', wave: ['255,238,205', '255,140,70'], ground: 'thunder', dust: [0.6, 0.53, 0.46] },
  draconico: { name: 'Dracônico', tip: 'Chamas e um rugido de dragão', hot: ['255,250,200', '255,170,40', '235,60,10'], heat: '255,110,20', flash: '255,200,90', wave: ['255,244,190', '255,130,20'], ground: 'fire', air: 'fire', glow: 'fire', pre: 'fire', reach: 1.25, dur: 3200 },
  sombrio: { name: 'Sombrio', tip: 'Fumaça escura e luz roxa', hot: ['236,214,255', '168,84,255', '84,24,170'], heat: '130,40,230', flash: '180,110,255', wave: ['226,196,255', '130,50,230'], ground: 'shadow', air: 'shadow', glow: 'shadow', pre: 'shadow', dark: 0.5, reach: 1.1, dur: 3400 },
  cosmico: { name: 'Horror cósmico', tip: 'Tentáculos de sombra saem de um abismo negro', hot: ['190,255,240', '90,70,160', '24,12,50'], heat: '70,30,120', flash: '110,80,190', wave: ['120,220,210', '50,24,96'], ground: 'abyss', air: 'abyss', glow: 'abyss', pre: 'abyss', tentacles: true, dark: 0.6, reach: 0.8, dur: 4200 },
  gelido: { name: 'Gélido', tip: 'O chão congela e estala', hot: ['255,255,255', '170,228,255', '70,150,230'], heat: '110,200,255', flash: '200,240,255', wave: ['245,253,255', '110,200,255'], ground: 'cold', air: 'cold', glow: 'cold', reach: 1, dur: 3400 },
  tempestade: { name: 'Tempestade', tip: 'Raios caem em volta', hot: ['255,255,255', '150,190,255', '70,90,240'], heat: '90,130,255', flash: '200,215,255', wave: ['240,246,255', '100,140,255'], ground: 'lightning', air: 'lightning', glow: 'lightning', reach: 1.3, dur: 2600 },
  celestial: { name: 'Celestial', tip: 'Luz dourada e um coro', hot: ['255,255,240', '255,222,130', '230,160,50'], heat: '255,205,100', flash: '255,240,190', wave: ['255,252,230', '255,205,100'], ground: 'thunder', glow: 'radiant', dust: [0.72, 0.66, 0.5], reach: 1.2, dur: 3000 },
  mortovivo: { name: 'Morto-vivo', tip: 'Névoa verde e podre', hot: ['220,255,225', '90,230,130', '20,110,60'], heat: '50,200,100', flash: '130,255,170', wave: ['210,255,220', '50,190,100'], ground: 'necrotic', air: 'necrotic', glow: 'necrotic', pre: 'necrotic', dark: 0.4, reach: 1.05, dur: 3200 },
  titan: { name: 'Titã', tip: 'O chão se parte, pedras voam e a mesa treme', hot: ['255,244,214', '222,184,122', '128,98,66'], heat: '190,130,60', flash: '255,226,170', wave: ['255,240,208', '176,146,104'], ground: 'thunder', dust: [0.56, 0.49, 0.41], big: 1.55, debris: true, reach: 1.7, dur: 3800 }
};
export const themeOf = (k) => PHASE_THEMES[k] || PHASE_THEMES.brasas;
export const themeKey = (k) => (PHASE_THEMES[k] ? k : 'brasas');
