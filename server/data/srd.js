// Núcleo de regras do app: System Reference Document (SRD) 5.1 e 5.2.1, licença CC-BY-4.0 (atribuição completa em CREDITOS.md
// e em Configurações › Conteúdo). Textos resumidos e traduzidos livremente. O resto entra por importação do Mestre.

const m = (o) => Object.assign({ source: 'SRD 5.1', srd: true }, o);

const monsters = [
  m({ id: 'srd-goblin', name: 'Goblin', size: 'Pequeno', type: 'Humanoide (goblinoide)', alignment: 'Neutro e mau', ac: 15, acNote: 'armadura de couro, escudo', hp: 7, hpDice: '2d6', speed: '9 m', abilities: [8, 14, 10, 10, 8, 8], skills: 'Furtividade +6', senses: 'Visão no escuro 18 m, Percepção passiva 9', languages: 'Comum, Goblin', cr: '1/4', xp: 50,
    traits: [{ name: 'Fuga Ágil', desc: 'Pode usar Desengajar ou Esconder como ação bônus em cada turno.' }],
    actions: [{ name: 'Cimitarra', desc: 'Ataque corpo a corpo: +4 para acertar, 1,5 m. Dano: 5 (1d6+2) cortante.' }, { name: 'Arco Curto', desc: 'Ataque à distância: +4 para acertar, 24/96 m. Dano: 5 (1d6+2) perfurante.' }] }),
  m({ id: 'srd-kobold', name: 'Kobold', size: 'Pequeno', type: 'Humanoide (kobold)', alignment: 'Leal e mau', ac: 12, hp: 5, hpDice: '2d6-2', speed: '9 m', abilities: [7, 15, 9, 8, 7, 8], senses: 'Visão no escuro 18 m, Percepção passiva 8', languages: 'Comum, Dracônico', cr: '1/8', xp: 25,
    traits: [{ name: 'Sensibilidade à Luz Solar', desc: 'Desvantagem em ataques e Percepção baseada em visão sob luz solar.' }, { name: 'Tática de Matilha', desc: 'Vantagem no ataque se um aliado não incapacitado estiver a 1,5 m do alvo.' }],
    actions: [{ name: 'Adaga', desc: 'Corpo a corpo: +4, 1,5 m. Dano: 4 (1d4+2) perfurante.' }, { name: 'Funda', desc: 'Distância: +4, 9/36 m. Dano: 4 (1d4+2) concussão.' }] }),
  m({ id: 'srd-bandit', name: 'Bandido', size: 'Médio', type: 'Humanoide (qualquer raça)', alignment: 'Qualquer não leal', ac: 12, acNote: 'armadura de couro', hp: 11, hpDice: '2d8+2', speed: '9 m', abilities: [11, 12, 12, 10, 10, 10], senses: 'Percepção passiva 10', languages: 'Um idioma qualquer (geralmente Comum)', cr: '1/8', xp: 25,
    traits: [], actions: [{ name: 'Cimitarra', desc: 'Corpo a corpo: +3, 1,5 m. Dano: 4 (1d6+1) cortante.' }, { name: 'Besta Leve', desc: 'Distância: +3, 24/96 m. Dano: 5 (1d8+1) perfurante.' }] }),
  m({ id: 'srd-bandit-captain', name: 'Capitão Bandido', size: 'Médio', type: 'Humanoide (qualquer raça)', alignment: 'Qualquer não leal', ac: 15, acNote: 'couro batido', hp: 65, hpDice: '10d8+20', speed: '9 m', abilities: [15, 16, 14, 14, 11, 14], saves: 'For +4, Des +5, Sab +2', skills: 'Atletismo +4, Enganação +4', senses: 'Percepção passiva 10', languages: 'Dois idiomas quaisquer', cr: '2', xp: 450,
    traits: [], actions: [{ name: 'Ataques Múltiplos', desc: 'Faz três ataques: dois com cimitarra e um com adaga.' }, { name: 'Cimitarra', desc: 'Corpo a corpo: +5, 1,5 m. Dano: 6 (1d6+3) cortante.' }, { name: 'Adaga', desc: 'Corpo a corpo ou distância: +5, 1,5 m ou 6/18 m. Dano: 5 (1d4+3) perfurante.' }],
    reactions: [{ name: 'Aparar', desc: 'Soma +2 na CA contra um ataque corpo a corpo que o atingiria, se estiver empunhando uma arma.' }] }),
  m({ id: 'srd-guard', name: 'Guarda', size: 'Médio', type: 'Humanoide (qualquer raça)', alignment: 'Qualquer', ac: 16, acNote: 'camisão de malha, escudo', hp: 11, hpDice: '2d8+2', speed: '9 m', abilities: [13, 12, 12, 10, 11, 10], skills: 'Percepção +2', senses: 'Percepção passiva 12', languages: 'Um idioma qualquer', cr: '1/8', xp: 25,
    traits: [], actions: [{ name: 'Lança', desc: 'Corpo a corpo ou distância: +3, 1,5 m ou 6/18 m. Dano: 4 (1d6+1) perfurante, ou 5 (1d8+1) com duas mãos.' }] }),
  m({ id: 'srd-cultist', name: 'Cultista', size: 'Médio', type: 'Humanoide (qualquer raça)', alignment: 'Qualquer não bom', ac: 12, acNote: 'armadura de couro', hp: 9, hpDice: '2d8', speed: '9 m', abilities: [11, 12, 10, 10, 11, 10], skills: 'Enganação +2, Religião +2', senses: 'Percepção passiva 10', languages: 'Um idioma qualquer', cr: '1/8', xp: 25,
    traits: [{ name: 'Devoção Sombria', desc: 'Vantagem em salvaguardas contra ser enfeitiçado ou amedrontado.' }],
    actions: [{ name: 'Cimitarra', desc: 'Corpo a corpo: +3, 1,5 m. Dano: 4 (1d6+1) cortante.' }] }),
  m({ id: 'srd-skeleton', name: 'Esqueleto', size: 'Médio', type: 'Morto-vivo', alignment: 'Leal e mau', ac: 13, acNote: 'restos de armadura', hp: 13, hpDice: '2d8+4', speed: '9 m', abilities: [10, 14, 15, 6, 8, 5], senses: 'Visão no escuro 18 m, Percepção passiva 9', languages: 'Entende os idiomas que conhecia em vida, mas não fala', cr: '1/4', xp: 50,
    traits: [{ name: 'Vulnerabilidades', desc: 'Dano de concussão. Imune a veneno e exaustão.' }],
    actions: [{ name: 'Espada Curta', desc: 'Corpo a corpo: +4, 1,5 m. Dano: 5 (1d6+2) perfurante.' }, { name: 'Arco Curto', desc: 'Distância: +4, 24/96 m. Dano: 5 (1d6+2) perfurante.' }] }),
  m({ id: 'srd-zombie', name: 'Zumbi', size: 'Médio', type: 'Morto-vivo', alignment: 'Neutro e mau', ac: 8, hp: 22, hpDice: '3d8+9', speed: '6 m', abilities: [13, 6, 16, 3, 6, 5], saves: 'Sab +0', senses: 'Visão no escuro 18 m, Percepção passiva 8', languages: 'Entende os idiomas que conhecia em vida, mas não fala', cr: '1/4', xp: 50,
    traits: [{ name: 'Fortitude dos Mortos-Vivos', desc: 'Se o dano o reduzir a 0 PV, faz salvaguarda de Constituição CD 5 + dano sofrido (exceto radiante ou crítico). Se passar, fica com 1 PV.' }],
    actions: [{ name: 'Pancada', desc: 'Corpo a corpo: +3, 1,5 m. Dano: 4 (1d6+1) concussão.' }] }),
  m({ id: 'srd-wolf', name: 'Lobo', size: 'Médio', type: 'Fera', alignment: 'Sem alinhamento', ac: 13, acNote: 'armadura natural', hp: 11, hpDice: '2d8+2', speed: '12 m', abilities: [12, 15, 12, 3, 12, 6], skills: 'Percepção +3, Furtividade +4', senses: 'Percepção passiva 13', languages: '—', cr: '1/4', xp: 50,
    traits: [{ name: 'Audição e Faro Aguçados', desc: 'Vantagem em Percepção que use audição ou olfato.' }, { name: 'Tática de Matilha', desc: 'Vantagem no ataque se um aliado estiver a 1,5 m do alvo.' }],
    actions: [{ name: 'Mordida', desc: 'Corpo a corpo: +4, 1,5 m. Dano: 7 (2d4+2) perfurante. Alvo faz salvaguarda de Força CD 11 ou fica caído.' }] }),
  m({ id: 'srd-dire-wolf', name: 'Lobo Atroz', size: 'Grande', type: 'Fera', alignment: 'Sem alinhamento', ac: 14, acNote: 'armadura natural', hp: 37, hpDice: '5d10+10', speed: '15 m', abilities: [17, 15, 15, 3, 12, 7], skills: 'Percepção +3, Furtividade +4', senses: 'Percepção passiva 13', languages: '—', cr: '1', xp: 200,
    traits: [{ name: 'Tática de Matilha', desc: 'Vantagem no ataque se um aliado estiver a 1,5 m do alvo.' }],
    actions: [{ name: 'Mordida', desc: 'Corpo a corpo: +5, 1,5 m. Dano: 10 (2d6+3) perfurante. Salvaguarda de Força CD 13 ou fica caído.' }] }),
  m({ id: 'srd-giant-spider', name: 'Aranha Gigante', size: 'Grande', type: 'Fera', alignment: 'Sem alinhamento', ac: 14, acNote: 'armadura natural', hp: 26, hpDice: '4d10+4', speed: '9 m, escalar 9 m', abilities: [14, 16, 12, 2, 11, 4], skills: 'Furtividade +7', senses: 'Visão às cegas 3 m, Visão no escuro 18 m, Percepção passiva 10', languages: '—', cr: '1', xp: 200,
    traits: [{ name: 'Escalada de Aranha', desc: 'Escala superfícies difíceis, inclusive de cabeça para baixo, sem testes.' }, { name: 'Andar na Teia', desc: 'Ignora restrições de movimento causadas por teias.' }],
    actions: [{ name: 'Mordida', desc: 'Corpo a corpo: +5, 1,5 m. Dano: 7 (1d8+3) perfurante + salvaguarda de Constituição CD 11; falha: 9 (2d8) veneno, metade se passar.' }, { name: 'Teia (Recarga 5–6)', desc: 'Distância: +5, 9/18 m. O alvo fica contido pela teia (CD 12 de Força para escapar; CA 10, 5 PV).' }] }),
  m({ id: 'srd-orc', name: 'Orc', size: 'Médio', type: 'Humanoide (orc)', alignment: 'Caótico e mau', ac: 13, acNote: 'gibão de peles', hp: 15, hpDice: '2d8+6', speed: '9 m', abilities: [16, 12, 16, 7, 11, 10], skills: 'Intimidação +2', senses: 'Visão no escuro 18 m, Percepção passiva 10', languages: 'Comum, Orc', cr: '1/2', xp: 100,
    traits: [{ name: 'Agressivo', desc: 'Ação bônus: move-se até seu deslocamento em direção a um inimigo que possa ver.' }],
    actions: [{ name: 'Machado Grande', desc: 'Corpo a corpo: +5, 1,5 m. Dano: 9 (1d12+3) cortante.' }, { name: 'Azagaia', desc: 'Corpo a corpo ou distância: +5, 1,5 m ou 9/36 m. Dano: 6 (1d6+3) perfurante.' }] }),
  m({ id: 'srd-hobgoblin', name: 'Hobgoblin', size: 'Médio', type: 'Humanoide (goblinoide)', alignment: 'Leal e mau', ac: 18, acNote: 'cota de malha, escudo', hp: 11, hpDice: '2d8+2', speed: '9 m', abilities: [13, 12, 12, 10, 10, 9], senses: 'Visão no escuro 18 m, Percepção passiva 10', languages: 'Comum, Goblin', cr: '1/2', xp: 100,
    traits: [{ name: 'Vantagem Marcial', desc: 'Uma vez por turno, causa 7 (2d6) de dano extra se um aliado estiver a 1,5 m do alvo.' }],
    actions: [{ name: 'Espada Longa', desc: 'Corpo a corpo: +3, 1,5 m. Dano: 5 (1d8+1) cortante.' }, { name: 'Arco Longo', desc: 'Distância: +3, 45/180 m. Dano: 5 (1d8+1) perfurante.' }] }),
  m({ id: 'srd-gnoll', name: 'Gnoll', size: 'Médio', type: 'Humanoide (gnoll)', alignment: 'Caótico e mau', ac: 15, acNote: 'gibão de peles, escudo', hp: 22, hpDice: '5d8', speed: '9 m', abilities: [14, 12, 11, 6, 10, 7], senses: 'Visão no escuro 18 m, Percepção passiva 10', languages: 'Gnoll', cr: '1/2', xp: 100,
    traits: [{ name: 'Fúria Sanguinária', desc: 'Ao reduzir uma criatura a 0 PV em seu turno, pode mover metade do deslocamento e fazer um ataque de mordida como ação bônus.' }],
    actions: [{ name: 'Mordida', desc: 'Corpo a corpo: +4, 1,5 m. Dano: 4 (1d4+2) perfurante.' }, { name: 'Lança', desc: 'Corpo a corpo ou distância: +4. Dano: 5 (1d6+2) perfurante.' }] }),
  m({ id: 'srd-bugbear', name: 'Bugbear', size: 'Médio', type: 'Humanoide (goblinoide)', alignment: 'Caótico e mau', ac: 16, acNote: 'gibão de peles, escudo', hp: 27, hpDice: '5d8+5', speed: '9 m', abilities: [15, 14, 13, 8, 11, 9], skills: 'Furtividade +6, Sobrevivência +2', senses: 'Visão no escuro 18 m, Percepção passiva 10', languages: 'Comum, Goblin', cr: '1', xp: 200,
    traits: [{ name: 'Brutal', desc: 'Armas corpo a corpo causam um dado extra de dano (já incluso).' }, { name: 'Ataque Surpresa', desc: 'Se surpreender o alvo e acertar na primeira rodada, causa 7 (2d6) extra.' }],
    actions: [{ name: 'Maça Estrela', desc: 'Corpo a corpo: +4, 1,5 m. Dano: 11 (2d8+2) perfurante.' }] }),
  m({ id: 'srd-ogre', name: 'Ogro', size: 'Grande', type: 'Gigante', alignment: 'Caótico e mau', ac: 11, acNote: 'gibão de peles', hp: 59, hpDice: '7d10+21', speed: '12 m', abilities: [19, 8, 16, 5, 7, 7], senses: 'Visão no escuro 18 m, Percepção passiva 8', languages: 'Comum, Gigante', cr: '2', xp: 450,
    traits: [], actions: [{ name: 'Clava Grande', desc: 'Corpo a corpo: +6, 1,5 m. Dano: 13 (2d8+4) concussão.' }, { name: 'Azagaia', desc: 'Corpo a corpo ou distância: +6. Dano: 11 (2d6+4) perfurante.' }] }),
  m({ id: 'srd-owlbear', name: 'Urso-Coruja', size: 'Grande', type: 'Monstruosidade', alignment: 'Sem alinhamento', ac: 13, acNote: 'armadura natural', hp: 59, hpDice: '7d10+21', speed: '12 m', abilities: [20, 12, 17, 3, 12, 7], skills: 'Percepção +3', senses: 'Visão no escuro 18 m, Percepção passiva 13', languages: '—', cr: '3', xp: 700,
    traits: [{ name: 'Visão e Faro Aguçados', desc: 'Vantagem em Percepção que use visão ou olfato.' }],
    actions: [{ name: 'Ataques Múltiplos', desc: 'Dois ataques: um de bico e um de garras.' }, { name: 'Bico', desc: 'Corpo a corpo: +7, 1,5 m. Dano: 10 (1d10+5) perfurante.' }, { name: 'Garras', desc: 'Corpo a corpo: +7, 1,5 m. Dano: 14 (2d8+5) cortante.' }] }),
  m({ id: 'srd-mimic', name: 'Mímico', size: 'Médio', type: 'Monstruosidade (metamorfo)', alignment: 'Neutro', ac: 12, acNote: 'armadura natural', hp: 58, hpDice: '9d8+18', speed: '4,5 m', abilities: [17, 12, 15, 5, 13, 8], skills: 'Furtividade +5', senses: 'Visão no escuro 18 m, Percepção passiva 11', languages: '—', cr: '2', xp: 450,
    traits: [{ name: 'Metamorfo', desc: 'Pode usar sua ação para se transformar em um objeto ou voltar à forma amorfa.' }, { name: 'Adesivo', desc: 'Criaturas que o tocam ficam grudadas (agarradas, CD 13 para escapar).' }, { name: 'Aparência Falsa', desc: 'Imóvel, é indistinguível de um objeto comum.' }],
    actions: [{ name: 'Pseudópode', desc: 'Corpo a corpo: +5, 1,5 m. Dano: 7 (1d8+3) concussão; o alvo fica grudado.' }, { name: 'Mordida', desc: 'Corpo a corpo: +5, 1,5 m. Dano: 7 (1d8+3) perfurante + 4 (1d8) ácido.' }] }),
  m({ id: 'srd-troll', name: 'Troll', size: 'Grande', type: 'Gigante', alignment: 'Caótico e mau', ac: 15, acNote: 'armadura natural', hp: 84, hpDice: '8d10+40', speed: '9 m', abilities: [18, 13, 20, 7, 9, 7], skills: 'Percepção +2', senses: 'Visão no escuro 18 m, Percepção passiva 12', languages: 'Gigante', cr: '5', xp: 1800,
    traits: [{ name: 'Faro Aguçado', desc: 'Vantagem em Percepção baseada em olfato.' }, { name: 'Regeneração', desc: 'Recupera 10 PV no início do turno. Dano de ácido ou fogo impede a regeneração no próximo turno. Só morre se começar o turno com 0 PV sem regenerar.' }],
    actions: [{ name: 'Ataques Múltiplos', desc: 'Três ataques: uma mordida e dois de garras.' }, { name: 'Mordida', desc: 'Corpo a corpo: +7, 1,5 m. Dano: 7 (1d6+4) perfurante.' }, { name: 'Garras', desc: 'Corpo a corpo: +7, 1,5 m. Dano: 11 (2d6+4) cortante.' }] }),
  m({ id: 'srd-young-red-dragon', name: 'Dragão Vermelho Jovem', size: 'Grande', type: 'Dragão', alignment: 'Caótico e mau', ac: 18, acNote: 'armadura natural', hp: 178, hpDice: '17d10+85', speed: '12 m, escalar 12 m, voo 24 m', abilities: [23, 10, 21, 14, 11, 19], saves: 'Des +4, Con +9, Sab +4, Car +8', skills: 'Percepção +8, Furtividade +4', senses: 'Visão às cegas 9 m, Visão no escuro 36 m, Percepção passiva 18', languages: 'Comum, Dracônico', cr: '10', xp: 5900,
    traits: [{ name: 'Imunidade', desc: 'Imune a dano de fogo.' }],
    actions: [{ name: 'Ataques Múltiplos', desc: 'Três ataques: uma mordida e dois de garras.' }, { name: 'Mordida', desc: 'Corpo a corpo: +10, 3 m. Dano: 17 (2d10+6) perfurante + 3 (1d6) fogo.' }, { name: 'Garras', desc: 'Corpo a corpo: +10, 1,5 m. Dano: 13 (2d6+6) cortante.' }, { name: 'Sopro de Fogo (Recarga 5–6)', desc: 'Cone de 9 m. Salvaguarda de Destreza CD 17: 56 (16d6) de fogo na falha, metade no sucesso.' }] })
];

const { loadPacks } = require('./packs');

// "srd: true" numa magia significa "embutida" (não editável); a origem real fica em "source".
// O objeto exportado é sempre o mesmo: reload() troca o conteúdo quando o Mestre importa ou remove um arquivo.
const SRD = { monsters: [], spells: [], packs: null, tables: {} };
SRD.reload = (userDir) => {
  const P = loadPacks(userDir);
  const low = (x) => String(x.name).toLowerCase();
  // criaturas dos pacotes substituem as da amostra com o mesmo nome; os ids antigos (encontros já salvos)
  // continuam válidos como apelidos ocultos das listas
  const byName = new Map();
  for (const x of P.monsters) if (!byName.has(low(x))) byName.set(low(x), x);
  const aliases = monsters.filter((x) => byName.has(low(x))).map((x) => Object.assign({}, byName.get(low(x)), { id: x.id, alias: true }));
  SRD.monsters = [...new Map([...monsters.filter((x) => !byName.has(low(x))), ...P.monsters, ...aliases].map((x) => [x.id, x])).values()];
  SRD.spells = P.spells.map((x) => Object.assign({}, x, { srd: true }));
  SRD.packs = P;
  SRD.tables = P.tables;
  return SRD;
};
SRD.reload();

module.exports = SRD;
