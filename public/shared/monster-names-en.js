// Nomes em inglês das criaturas → identificador no bestiário do app (para reconhecer imagens nomeadas em inglês,
// como "Owlbear.webp" ou "Adult Red Dragon.png"). Só nomes, para casar arquivos com criaturas.
const EN = {
  'gibbering mouther': 'abocanhador-matraqueante', 'aboleth': 'abolete', 'deva': 'deva', 'planetar': 'planetario', 'solar': 'solar', 'ankheg': 'ankheg',
  'wight': 'inumano', 'shambling mound': 'arbusto-errante', 'azer': 'azer', 'basilisk': 'basilisco', 'behir': 'behir', 'night hag': 'bruxa-da-noite',
  'sea hag': 'bruxa-do-mar', 'green hag': 'bruxa-verde', 'bugbear': 'bugbear', 'bulette': 'bulette', 'invisible stalker': 'cacador-invisivel',
  'hell hound': 'cao-infernal', 'ghoul': 'carnical', 'ghast': 'livido', 'centaur': 'centauro', 'chuul': 'chuul', 'cockatrice': 'cocatriz', 'couatl': 'couatl',
  'balor': 'balor', 'dretch': 'dretch', 'glabrezu': 'glabrezu', 'hezrou': 'hezrou', 'marilith': 'marilith', 'nalfeshnee': 'nalfeshnee', 'quasit': 'quasit',
  'vrock': 'vrock', 'barbed devil': 'diabo-farpado', 'bearded devil': 'diabo-barbado', 'bone devil': 'diabo-dos-ossos', 'chain devil': 'diabo-das-correntes',
  'erinyes': 'erinia', 'horned devil': 'diabo-de-chifres', 'ice devil': 'diabo-do-gelo', 'imp': 'diabrete', 'lemure': 'lemure',
  'pit fiend': 'senhor-das-profundezas', 'plesiosaurus': 'plesiossauro', 'tyrannosaurus rex': 'tiranossauro', 'tyrannosaurus': 'tiranossauro',
  'triceratops': 'triceratops', 'dryad': 'driade', 'drider': 'drider', 'duergar': 'duergar', 'doppelganger': 'duplo', 'water elemental': 'elemental-da-agua',
  'earth elemental': 'elemental-da-terra', 'air elemental': 'elemental-do-ar', 'fire elemental': 'elemental-do-fogo', 'drow': 'drow', 'treant': 'ente',
  'androsphinx': 'androesfinge', 'gynosphinx': 'ginoesfinge', 'wraith': 'aparicao', 'skeleton': 'esqueleto', 'minotaur skeleton': 'esqueleto-de-minotauro',
  'warhorse skeleton': 'esqueleto-de-cavalo-de-guerra', 'roper': 'estrangulador', 'ettercap': 'ettercap', 'ettin': 'ettin', 'ghost': 'fantasma',
  'will o wisp': 'fogo-fatuo', 'will o the wisp': 'fogo-fatuo', 'violet fungus': 'fungo-violeta', 'shrieker': 'guinchador', 'gargoyle': 'gargula',
  'djinni': 'djinni', 'efreeti': 'efreeti', 'hill giant': 'gigante-da-colina', 'storm giant': 'gigante-da-tempestade', 'cloud giant': 'gigante-das-nuvens',
  'stone giant': 'gigante-de-pedra', 'fire giant': 'gigante-do-fogo', 'frost giant': 'gigante-do-gelo', 'gnoll': 'gnoll',
  'deep gnome': 'gnomo-das-profundezas-svirfneblin', 'svirfneblin': 'gnomo-das-profundezas-svirfneblin', 'goblin': 'goblin', 'clay golem': 'golem-de-barro',
  'flesh golem': 'golem-de-carne', 'iron golem': 'golem-de-ferro', 'stone golem': 'golem-de-pedra', 'gorgon': 'gorgon', 'grick': 'grick', 'griffon': 'grifo',
  'griffin': 'grifo', 'grimlock': 'grimlock', 'shield guardian': 'guardiao-do-escudo', 'harpy': 'harpia', 'hydra': 'hidra', 'hippogriff': 'hipogrifo',
  'hobgoblin': 'hobgoblin', 'homunculus': 'homunculo', 'kobold': 'kobold', 'kraken': 'kraken', 'lamia': 'lamia', 'wereboar': 'homem-javali',
  'wererat': 'homem-rato', 'weretiger': 'homem-tigre', 'werebear': 'homem-urso', 'werewolf': 'lobisomem', 'lich': 'lich', 'gelatinous cube': 'cubo-gelatinoso',
  'ochre jelly': 'gosma-ocre', 'gray ooze': 'limo-cinzento', 'black pudding': 'pudim-negro', 'magmin': 'magmin', 'manticore': 'manticora', 'cloaker': 'mantor',
  'darkmantle': 'manto-negro', 'medusa': 'medusa', 'half red dragon veteran': 'meio-dragao-vermelho-veterano', 'dust mephit': 'mephit-da-poeira',
  'ice mephit': 'mephit-do-gelo', 'magma mephit': 'mephit-do-magma', 'steam mephit': 'mephit-do-vapor', 'mimic': 'mimico', 'minotaur': 'minotauro',
  'rust monster': 'monstro-da-ferrugem', 'mummy': 'mumia', 'mummy lord': 'senhor-das-mumias', 'spirit naga': 'naga-espiritual', 'guardian naga': 'naga-guardia',
  'animated armor': 'armadura-animada', 'flying sword': 'espada-voadora', 'rug of smothering': 'tapete-sufocador', 'ogre': 'ogro', 'oni': 'oni', 'orc': 'orc',
  'otyugh': 'otyugh', 'pegasus': 'pegaso', 'nightmare': 'pesadelo', 'merfolk': 'povo-do-mar', 'lizardfolk': 'povo-lagarto', 'pseudodragon': 'pseudodragao',
  'chimera': 'quimera', 'rakshasa': 'rakshasa', 'remorhaz': 'remorhaz', 'roc': 'roca', 'sahuagin': 'sahuagin', 'salamander': 'salamandra', 'satyr': 'satiro',
  'merrow': 'sirenideo', 'shadow': 'sombra', 'sprite': 'sprite', 'stirge': 'stirge', 'succubus': 'sucubo-incubo', 'incubus': 'sucubo-incubo',
  'tarrasque': 'tarrasque', 'dragon turtle': 'tartaruga-dragao', 'troll': 'troll', 'unicorn': 'unicornio', 'owlbear': 'urso-coruja', 'vampire': 'vampiro',
  'vampire spawn': 'cria-vampirica', 'purple worm': 'verme-purpura', 'wyvern': 'wyvern', 'xorn': 'xorn', 'zombie': 'zumbi', 'ogre zombie': 'ogro-zumbi',
  'vulture': 'abutre', 'giant vulture': 'abutre-gigante', 'eagle': 'aguia', 'giant eagle': 'aguia-gigante', 'elk': 'alce', 'giant elk': 'alce-gigante',
  'spider': 'aranha', 'giant spider': 'aranha-gigante', 'phase spider': 'aranha-interplanar', 'giant wolf spider': 'aranha-lobo-gigante',
  'awakened shrub': 'arbusto-desperto', 'weasel': 'arminho', 'giant weasel': 'arminho-gigante', 'awakened tree': 'arvore-desperta', 'baboon': 'babuino',
  'killer whale': 'baleia-assassina', 'giant fire beetle': 'besouro-de-fogo-gigante', 'axe beak': 'bico-de-machado', 'goat': 'bode', 'giant goat': 'bode-gigante',
  'death dog': 'cao-da-morte', 'blink dog': 'cao-teleportador', 'camel': 'camelo', 'crab': 'caranguejo', 'giant crab': 'caranguejo-gigante',
  'draft horse': 'cavalo-de-carga', 'warhorse': 'cavalo-de-guerra', 'riding horse': 'cavalo-de-montaria', 'sea horse': 'cavalo-marinho',
  'giant sea horse': 'cavalo-marinho-gigante', 'giant centipede': 'centopeia-gigante', 'jackal': 'chacal', 'constrictor snake': 'cobra-constritora',
  'giant constrictor snake': 'cobra-constritora-gigante', 'flying snake': 'cobra-voadora', 'owl': 'coruja', 'giant owl': 'coruja-gigante', 'raven': 'corvo',
  'crocodile': 'crocodilo', 'giant crocodile': 'crocodilo-gigante', 'elephant': 'elefante', 'swarm of ravens': 'enxame-de-corvos',
  'swarm of insects': 'enxame-de-insetos', 'swarm of bats': 'enxame-de-morcegos', 'swarm of quippers': 'enxame-de-piranhas', 'swarm of rats': 'enxame-de-ratos',
  'swarm of poisonous snakes': 'enxame-de-serpentes-venenosas', 'scorpion': 'escorpiao', 'giant scorpion': 'escorpiao-gigante', 'hawk': 'falcao',
  'blood hawk': 'falcao-de-sangue', 'cat': 'gato', 'ape': 'gorila', 'giant ape': 'gorila-gigante', 'hyena': 'hiena', 'giant hyena': 'hiena-gigante',
  'boar': 'javali', 'giant boar': 'javali-gigante', 'lizard': 'lagarto', 'giant lizard': 'lagarto-gigante', 'lion': 'leao', 'wolf': 'lobo',
  'dire wolf': 'lobo-atroz', 'winter wolf': 'lobo-invernal', 'mammoth': 'mamute', 'mastiff': 'mastim', 'bat': 'morcego', 'giant bat': 'morcego-gigante',
  'mule': 'mula', 'panther': 'pantera', 'quipper': 'piranha', 'octopus': 'polvo', 'giant octopus': 'polvo-gigante', 'pony': 'ponei', 'giant frog': 'ragigante',
  'rat': 'rato', 'giant rat': 'rato-gigante', 'rhinoceros': 'rinoceronte', 'frog': 'sapo', 'giant toad': 'sapo-gigante', 'poisonous snake': 'serpente-venenosa',
  'giant poisonous snake': 'serpente-venenosa-gigante', 'badger': 'texugo', 'giant badger': 'texugo-gigante', 'tiger': 'tigre',
  'saber toothed tiger': 'tigre-dentes-de-sabre', 'hunter shark': 'tubarao-cacador', 'reef shark': 'tubarao-dos-arrecifes', 'giant shark': 'tubarao-gigante',
  'brown bear': 'urso-marrom', 'black bear': 'urso-negro', 'polar bear': 'urso-polar', 'deer': 'veado', 'giant wasp': 'vespa-gigante', 'worg': 'worg',
  'acolyte': 'acolito', 'mage': 'arcano', 'archmage': 'arquimago', 'assassin': 'assassino', 'bandit': 'bandido', 'scout': 'batedor',
  'bandit captain': 'capitao-dos-bandidos', 'knight': 'cavaleiro', 'cultist': 'cultista', 'druid': 'druida', 'spy': 'espiao', 'cult fanatic': 'fanatico-do-culto',
  'berserker': 'furioso', 'gladiator': 'gladiador', 'guard': 'guarda', 'tribal warrior': 'guerreiro-tribal', 'noble': 'nobre', 'commoner': 'plebeu',
  'thug': 'rufiao', 'priest': 'sacerdote', 'veteran': 'veterano', 'specter': 'espectro', 'deep gnome svirfneblin': 'gnomo-das-profundezas-svirfneblin',
  'swarm of snakes': 'enxame-de-serpentes-venenosas', 'marillith': 'marilith', 'remoraz': 'remorhaz', 'otugh': 'otyugh'
};

// dragões: "<idade> <cor> dragon" → dragao-<cor>-<idade> (metálicos: dragao-de-<metal>-<idade>)
const COLOR = { red: 'vermelho', blue: 'azul', green: 'verde', black: 'negro', white: 'branco' };
const METAL = { brass: 'latao', bronze: 'bronze', copper: 'cobre', gold: 'ouro', silver: 'prata' };
const AGE = { wyrmling: 'filhote', young: 'jovem', adult: 'adulto', ancient: 'anciao' };

// nomes vindos de conteúdo importado
export function addNames(map) {
  Object.assign(EN, map || {});
}
// nome em inglês já normalizado (minúsculo, sem acento, só letras/números e espaços) → identificador sem prefixo
export function enSlug(n) {
  if (EN[n]) return EN[n];
  const m = /^(?:(young|adult|ancient) )?(red|blue|green|black|white|brass|bronze|copper|gold|silver) dragon(?: (wyrmling))?$/.exec(n);
  if (m) {
    const age = AGE[m[1] || m[3] || 'adult'];
    return COLOR[m[2]] ? `dragao-${COLOR[m[2]]}-${age}` : `dragao-de-${METAL[m[2]]}-${age}`;
  }
  return null;
}
