// Ícone de token para cada criatura do compêndio, escolhido pelo nome e, se não houver um específico, pelo tipo.
// Ícones de game-icons.net (Lorc, Delapouite e colaboradores), licença CC BY 3.0 — https://game-icons.net
// Os SVGs ficam em /shared/creature-icons/<nome>.svg (gerados por scripts/build-creature-icons.js).

export const ICON_CREDIT = 'Ícones de criaturas: game-icons.net (Lorc, Delapouite e colaboradores), licença CC BY 3.0.';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// [expressão no nome (sem acentos, minúsculo), ícone]. A primeira que casar vence: as mais específicas vêm antes.
const BY_NAME = [
  [/lobisomem|licantropo/, 'werewolf'],
  [/homem urso|ursomem/, 'bear-head'],
  [/goblin|hobgoblin|bugbear/, 'goblin-head'],
  [/\borc\b|\borcs\b|orog/, 'orc-head'],
  [/serpe|wyvern/, 'wyvern'],
  [/dragao marinho|tartaruga dragao/, 'sea-dragon'],
  [/drag|draco|wyrmling|dracolich/, 'dragon-head'],
  [/hidra/, 'hydra'],
  [/esqueleto|minotauro esqueleto/, 'skeleton'],
  [/zumbi/, 'shambling-zombie'],
  [/mumia/, 'mummy-head'],
  [/vampir/, 'vampire-dracula'],
  [/lich|demilich|carnical|carniçal|ghoul|ghast|lacedon/, 'crowned-skull'],
  [/fantasma|espectro|aparicao|banshee|assombr|poltergeist|sombra|wraith/, 'ghost'],
  [/minotauro/, 'minotaur'],
  [/golem de ferro|golem de metal/, 'metal-golem-head'],
  [/golem de pedra|golem de barro|golem de argila/, 'rock-golem'],
  [/golem|homunculo|animado|armadura animada|espada voadora|guardiao escudo/, 'robot-golem'],
  [/balor|marilith|vrock|hezrou|glabrezu|nalfeshnee|quasit|dretch|manes|demonio/, 'daemon-skull'],
  [/diabo|diabrete|erinia|barbazu|osyluth|cornugon|gelugon|lemure|imp\b|cambion|rakshasa|succubo|incubo|cao infernal/, 'devil-mask'],
  [/ciclope/, 'cyclops'],
  [/^gigante|ettin/, 'giant'],
  [/ogro|ogre|oni\b/, 'ogre'],
  [/troll/, 'troll'],
  [/medusa|gorgona/, 'medusa-head'],
  [/harpia/, 'harpy'],
  [/grifo|hipogrifo/, 'griffin-symbol'],
  [/pegaso/, 'pegasus'],
  [/unicornio/, 'unicorn'],
  [/centauro/, 'centaur'],
  [/sereia|tritao|merrow|sahuagin/, 'mermaid'],
  [/mimico/, 'mimic-chest'],
  [/cubo gelatinoso|pudim|gosma|limo|lodo|geleia|ooze/, 'transparent-slime'],
  [/olho/, 'evil-eyes'],
  [/abolete|cerebro|aboleth/, 'brain-tentacle'],
  [/kraken|polvo|lula/, 'giant-squid'],
  [/tubarao/, 'shark-jaws'],
  [/agua viva/, 'jellyfish'],
  [/caranguejo/, 'crab'],
  [/aranha|ettercap/, 'spider-face'],
  [/escorpiao/, 'scorpion'],
  [/besouro|ankheg|bulette|ancora/, 'beetle-shell'],
  [/vespa|abelha|mosquito|estirge|stirge/, 'wasp-sting'],
  [/centopeia/, 'centipede'],
  [/verme|minhoca|purpura|cria/, 'worm-mouth'],
  [/serpente|cobra|naga|vibora|basilisco/, 'snake'],
  [/sapo|\bra\b/, 'frog'],
  [/salamandra/, 'salamander'],
  [/homem lagarto|lagarto|crocodilo|jacare|kobold/, 'lizardman'],
  [/dinossauro|tiranossauro|alossauro|tricerat|pteranodonte|plesiossauro|anquilossauro/, 'dinosaur-rex'],
  [/lobo|worg|warg|cachorro|cao|chacal|mastim/, 'wolf-head'],
  [/gnoll|hiena/, 'hyena-head'],
  [/urso|corujurso/, 'bear-head'],
  [/leao/, 'lion'],
  [/tigre/, 'tiger-head'],
  [/gato|pantera|leopardo|jaguar|lince|felino|deslocador/, 'cat'],
  [/javali|porco/, 'boar'],
  [/cavalo|egua|ponei|mula|burro|camelo/, 'horse-head'],
  [/cervo|alce|veado|antilope|bode|cabra/, 'deer-head'],
  [/elefante|mamute|mastodonte|rinoceronte/, 'elephant-head'],
  [/gorila|macaco|simio|babuino/, 'gorilla'],
  [/raposa/, 'fox-head'],
  [/rato|ratazana/, 'rat'],
  [/morcego/, 'bat'],
  [/corvo|gralha/, 'raven'],
  [/aguia|falcao|gaviao|coruja|abutre|passaro|ave\b|roca\b/, 'eagle-head'],
  [/cogumelo|fungo|miconide|violeta|mofo/, 'mushroom-gills'],
  [/arvore|ent\b|arbusto|planta|vinha|trepadeira|galhudo|gulthias/, 'carnivorous-plant'],
  [/djinni|genio|efreeti|\bdao\b|marid/, 'djinn'],
  [/gargula/, 'gargoyle'],
  [/fada|duende|sprite|pixie|driade|satiro|dragao fada|bruxinho/, 'fairy'],
  [/bruxa|megera|hag/, 'witch-face'],
  [/anjo|deva|planetario|solar|couatl|empireo/, 'angel-wings'],
  [/elemental do fogo|fogo|chama|magmin|mefit de magma|azer/, 'fire-silhouette'],
  [/elemental da agua|anomalia da agua|agua/, 'wave-crest'],
  [/elemental do ar|vento|ar\b|tempestade|turbilhao/, 'tornado'],
  [/elemental da terra|terra|xorn|pedra/, 'rock-golem'],
  [/pirata/, 'pirate-skull'],
  [/bandido|ladrao|assassino|espiao|capanga|bruto/, 'bandit'],
  [/cultista|fanatico|sacerdote|acolito|clerigo/, 'cultist'],
  [/arquimago|mago|feiticeiro|aprendiz/, 'wizard-face'],
  [/druida/, 'hooded-figure'],
  [/cavaleiro|guarda|soldado|veterano|gladiador|capitao|campeao|berserker|guerreiro/, 'swordman'],
  [/batedor|arqueiro|cacador|explorador/, 'bowman'],
  [/anao|duergar/, 'dwarf-face'],
  [/elfo|drow/, 'elf-ear'],
  [/nobre|plebeu|campones|aldeao|mercador|comerciante/, 'person'],
  [/enxame/, 'bee']
];

const BY_TYPE = {
  humanoide: 'cowled', aberracao: 'tentacles-skull', celestial: 'angel-wings', monstruosidade: 'evil-minion',
  elemental: 'fire-silhouette', 'morto vivo': 'skeleton', planta: 'carnivorous-plant', corruptor: 'daemon-skull',
  fada: 'fairy', gigante: 'giant', besta: 'paw', dragao: 'dragon-head', constructo: 'robot-golem', limo: 'transparent-slime', enxame: 'bee'
};

export function iconFor(m) {
  if (m && m.icon) return m.icon; // definido pelo conteúdo importado
  const n = norm(m && m.name);
  for (const [re, ic] of BY_NAME) if (re.test(n)) return ic;
  const ty = norm(m && m.type);
  for (const k of Object.keys(BY_TYPE)) if (ty.startsWith(k)) return BY_TYPE[k];
  return 'evil-minion';
}

// todos os ícones usados (para o script que gera os SVGs)
export const ALL_ICONS = [...new Set([...BY_NAME.map((x) => x[1]), ...Object.values(BY_TYPE), 'evil-minion'])];
export const iconUrl = (m) => `/shared/creature-icons/${iconFor(m)}.svg`;
