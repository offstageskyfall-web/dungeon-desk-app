// Dados de referência do Mestre: regras rápidas e tabelas (preços, itens mágicos, pergaminhos, recompensas).
// Mecânicas da quinta edição (SRD 5.1 e 5.2.1, CC-BY-4.0); textos resumidos com palavras próprias. Preços por raridade e
// tesouro são valores do próprio app. Conteúdo importado pode trazer as próprias tabelas (setTables).

import { setTreasure } from './gm-treasure-data.js';
import { addNames } from '/shared/monster-names-en.js';

export const RULES = [
  { id: 'condicoes', title: 'Condições', items: [
    ['Agarrado', ['Deslocamento vira 0 e não recebe bônus de deslocamento.', 'Termina se quem agarra ficar incapacitado ou se a criatura for afastada do alcance dele.']],
    ['Amedrontado', ['Desvantagem em testes de atributo e ataques enquanto vir a fonte do medo.', 'Não pode se aproximar voluntariamente da fonte do medo.']],
    ['Atordoado', ['Incapacitado, não se move e fala com dificuldade.', 'Falha automaticamente em resistências de Força e Destreza.', 'Ataques contra ele têm vantagem.']],
    ['Caído', ['Só pode rastejar, a menos que se levante (custa metade do deslocamento).', 'Desvantagem nos próprios ataques.', 'Ataques a até 1,5 m contra ele têm vantagem; mais longe, desvantagem.']],
    ['Cego', ['Não enxerga e falha em testes que dependem de visão.', 'Ataques contra ele têm vantagem; os dele, desvantagem.']],
    ['Contido', ['Deslocamento 0.', 'Ataques contra ele têm vantagem; os dele, desvantagem.', 'Desvantagem em resistências de Destreza.']],
    ['Enfeitiçado', ['Não pode atacar quem o enfeitiçou nem mirá-lo com efeitos nocivos.', 'Quem enfeitiçou tem vantagem em testes sociais contra ele.']],
    ['Envenenado', ['Desvantagem em jogadas de ataque e testes de atributo.']],
    ['Incapacitado', ['Não pode realizar ações nem reações.']],
    ['Inconsciente', ['Incapacitado, não se move nem fala e não percebe o entorno; larga o que segura e cai.', 'Falha em resistências de Força e Destreza.', 'Ataques contra ele têm vantagem; acertos a até 1,5 m são críticos.']],
    ['Invisível', ['Não pode ser visto sem magia ou sentido especial; conta como fortemente obscurecido para se esconder.', 'Ataques contra ele têm desvantagem; os dele, vantagem.']],
    ['Paralisado', ['Incapacitado, não se move nem fala.', 'Falha em resistências de Força e Destreza.', 'Ataques contra ele têm vantagem; acertos a até 1,5 m são críticos.']],
    ['Petrificado', ['Vira pedra (peso ×10), incapacitado e alheio ao entorno.', 'Ataques contra ele têm vantagem; falha em resistências de Força e Destreza.', 'Resistência a todo dano e imune a veneno e doença (efeitos em curso ficam suspensos).']],
    ['Surdo', ['Não ouve e falha em testes que dependem de audição.']],
    ['Exaustão', ['Níveis cumulativos: 1 desvantagem em testes de atributo; 2 deslocamento pela metade; 3 desvantagem em ataques e resistências; 4 PV máximo pela metade; 5 deslocamento 0; 6 morte.', 'Um descanso longo com comida e água reduz 1 nível.']]
  ]},
  { id: 'turno', title: 'Estrutura do turno', items: [
    ['Rodada', ['Cada rodada representa cerca de 6 segundos: todos agem uma vez, na ordem da iniciativa.']],
    ['Iniciativa', ['No início do combate, cada um faz um teste de Destreza; a ordem vai do maior para o menor.', 'Empate: o Mestre decide entre monstros; entre personagens, os jogadores escolhem (ou rolam de novo).', 'Grupos de criaturas iguais costumam agir juntos, com uma rolagem só.']],
    ['Surpresa', ['Quem não percebeu a ameaça (Furtividade dos inimigos contra a Percepção passiva) fica surpreso.', 'Surpreso: não se move nem age no primeiro turno e só pode usar reação depois que esse turno terminar.', 'Num grupo, pode haver quem esteja surpreso e quem não esteja.']],
    ['O que cabe no turno', ['Deslocamento + uma ação.', 'Uma ação bônus, se alguma habilidade ou magia der uma.', 'Uma interação simples com um objeto (sacar a arma, abrir uma porta, pegar algo do chão); uma segunda exige a ação Usar um Objeto.', 'Falar algumas frases e fazer gestos rápidos não custa nada.']],
    ['Dividir o deslocamento', ['Dá para mover um pouco, agir e mover o resto.', 'Com vários ataques na mesma ação, dá para mover entre um ataque e outro.']],
    ['Ação bônus', ['Só existe quando algo concede (ex.: atacar com a segunda arma, certas magias e habilidades).', 'No máximo uma por turno; você escolhe quando usar, a menos que a regra diga o momento.']],
    ['Reação', ['Uma por rodada, inclusive no turno de outra criatura (ex.: ataque de oportunidade, ação Preparar, certas magias).', 'Volta a ficar disponível no início do seu turno.']]
  ]},
  { id: 'acoes', title: 'Ações em combate', items: [
    ['Atacar', ['Um ataque corpo a corpo ou à distância (mais, com Ataque Extra).']],
    ['Conjurar uma Magia', ['Magia com tempo de conjuração de 1 ação.']],
    ['Disparada', ['Ganha deslocamento extra igual ao seu deslocamento neste turno.']],
    ['Desengajar', ['Seu movimento não provoca ataques de oportunidade neste turno.']],
    ['Esquivar', ['Até seu próximo turno, ataques contra você têm desvantagem (se você os vir) e você tem vantagem em resistências de Destreza.']],
    ['Ajudar', ['Dá vantagem ao próximo teste de um aliado numa tarefa, ou ao próximo ataque dele contra uma criatura a até 1,5 m de você.']],
    ['Esconder', ['Teste de Destreza (Furtividade) para ficar oculto.']],
    ['Preparar', ['Define um gatilho e uma ação; quando o gatilho ocorre, usa a reação para agir (magias preparadas exigem concentração).']],
    ['Procurar', ['Teste de Sabedoria (Percepção) ou Inteligência (Investigação) para encontrar algo.']],
    ['Usar um Objeto', ['Interagir com um segundo objeto ou usar um item que exige ação.']],
    ['Agarrar / Empurrar', ['Substitui um ataque: Atletismo contra Atletismo ou Acrobacia do alvo (até um tamanho maior que você). Empurrar derruba ou afasta 1,5 m.']],
    ['Ataque de oportunidade', ['Reação quando uma criatura hostil visível sai do seu alcance.']],
    ['Duas armas', ['Atacando com arma leve, pode usar a ação bônus para atacar com outra arma leve na outra mão (sem somar o modificador ao dano, se positivo).']]
  ]},
  { id: 'movimento', title: 'Movimento especial', items: [
    ['Ficar caído e levantar', ['Jogar-se no chão não gasta deslocamento.', 'Levantar custa metade do deslocamento; com deslocamento 0, não dá para levantar.']],
    ['Rastejar', ['Cada 1,5 m rastejando custa 3 m de deslocamento (4,5 m em terreno difícil).']],
    ['Escalar e nadar', ['Sem deslocamento de escalada ou natação, cada 1,5 m custa 3 m (4,5 m em terreno difícil).', 'Paredes lisas, água agitada e situações perigosas pedem teste de Força (Atletismo).']],
    ['Passar por outras criaturas', ['Pelo espaço de um aliado ou de uma criatura neutra, pode passar (conta como terreno difícil).', 'Pelo espaço de um inimigo, só se ele for pelo menos dois tamanhos maior ou menor que você.', 'Não dá para terminar o movimento no espaço de outra criatura.']],
    ['Trocar de tipo de deslocamento', ['Ao mudar (andar, depois voar ou nadar), desconte o que já usou do novo deslocamento; se não sobrar nada, para.']],
    ['Voo', ['Quem está voando e cai, fica com deslocamento 0 ou é derrubado despenca, a menos que consiga pairar ou esteja preso por magia.']],
    ['Espaço ocupado', ['Miúdo ocupa 0,75 m, Pequeno e Médio 1,5 m, Grande 3 m, Enorme 4,5 m, Imenso 6 m ou mais.', 'Uma criatura pode se espremer num espaço de um tamanho menor (veja Espremer-se em Cobertura e terreno).']]
  ]},
  { id: 'ataques', title: 'Ataques', items: [
    ['Jogada de ataque', ['d20 + modificador do atributo + bônus de proficiência (se tiver proficiência com a arma ou é magia). Acerta se igualar ou passar a CA.', 'Corpo a corpo usa Força; à distância usa Destreza; armas com acuidade deixam escolher.']],
    ['Alcance da arma', ['Corpo a corpo alcança 1,5 m (3 m com armas de haste, como alabarda e lança longa).', 'À distância há dois números: até o primeiro, normal; até o segundo, com desvantagem; além disso, não alcança.']],
    ['Inimigo colado', ['Ataque à distância com uma criatura hostil a até 1,5 m que esteja vendo você e não esteja incapacitada: desvantagem.']],
    ['Alvo que você não vê', ['Desvantagem no ataque. Se você errar o lugar onde ele está, erra automaticamente (o Mestre só diz que errou).']],
    ['Atacante que não é visto', ['Vantagem no ataque. Depois de atacar (acertando ou não), sua posição fica revelada.']],
    ['Ataque desarmado', ['Soco, chute, cabeçada: sempre com proficiência; dano de concussão igual a 1 + modificador de Força.']],
    ['Nocautear', ['Ao levar uma criatura a 0 PV com um ataque corpo a corpo, você pode deixá-la inconsciente e estável em vez de matá-la.']],
    ['Ataques de oportunidade', ['Quando um inimigo que você vê sai do seu alcance, você pode usar a reação para um ataque corpo a corpo.', 'Desengajar, ser teleportado ou ser movido à força (empurrado) não provoca.']]
  ]},
  { id: 'magias', title: 'Conjurando magias', items: [
    ['Tempo de conjuração', ['A maioria leva 1 ação; algumas, 1 ação bônus ou 1 reação; outras, minutos ou horas (exigem concentração durante a conjuração).']],
    ['Magia com ação bônus', ['Se conjurar uma magia com ação bônus no turno, a única outra magia desse turno pode ser um truque de 1 ação.']],
    ['Componentes', ['Verbal (V): precisa falar; amordaçado ou em silêncio mágico, não conjura.', 'Somático (S): precisa de pelo menos uma mão livre para os gestos.', 'Material (M): uma bolsa de componentes ou um foco substitui os materiais sem preço; os que têm preço ou são consumidos precisam estar à mão.']],
    ['Rituais', ['Magias marcadas como ritual podem ser conjuradas sem gastar espaço de magia, levando 10 minutos a mais (se a classe permitir).']],
    ['CD e ataque de magia', ['CD da resistência = 8 + bônus de proficiência + modificador do atributo de conjuração.', 'Ataque de magia = bônus de proficiência + modificador do atributo de conjuração.']],
    ['Espaços e nível superior', ['Conjurar gasta um espaço do nível da magia ou maior; num espaço maior, muitas magias ficam mais fortes.', 'Truques não gastam espaço. Os espaços voltam no descanso longo (o bruxo recupera os dele no descanso curto).']],
    ['Alvos', ['É preciso ter um caminho livre até o alvo: cobertura total impede.', 'Conjurar usando armadura sem proficiência nela não é possível.']],
    ['Áreas de efeito', ['Cone: a largura em qualquer ponto é igual à distância até a origem; a origem não é atingida, a menos que você queira.', 'Cubo: a origem fica numa face; o tamanho é o lado. Cilindro: raio e altura a partir do ponto. Esfera: raio a partir do ponto (a origem é atingida).', 'Linha: comprimento e largura a partir da origem. Na grade, cada quadrado vale 1,5 m.']],
    ['Concentração', ['Só uma magia de concentração por vez; começar outra encerra a primeira. Detalhes em Descanso, morte e concentração.']]
  ]},
  { id: 'cobertura', title: 'Cobertura e terreno', items: [
    ['Meia cobertura', ['+2 na CA e em resistências de Destreza (mureta, móvel, outra criatura).']],
    ['Três quartos', ['+5 na CA e em resistências de Destreza (seteira, tronco grosso).']],
    ['Cobertura total', ['Não pode ser alvo direto de ataques nem magias.']],
    ['Terreno difícil', ['Cada 1,5 m custa 3 m de deslocamento.']],
    ['Espremer-se', ['Num espaço de um tamanho menor: cada 1,5 m custa 3 m, desvantagem em ataques e resistências de Destreza, e ataques contra você têm vantagem.']]
  ]},
  { id: 'visao', title: 'Visão e luz', items: [
    ['Penumbra', ['Área levemente obscurecida: desvantagem em Percepção baseada em visão.']],
    ['Escuridão', ['Área fortemente obscurecida: quem está dentro fica efetivamente cego para o que está lá.']],
    ['Visão no escuro', ['Enxerga na escuridão como se fosse penumbra, e na penumbra como luz plena, até o alcance; sem cores.']],
    ['Percepção às cegas', ['Percebe o entorno sem depender de visão, até o alcance.']],
    ['Sentido sísmico', ['Detecta criaturas e vibrações em contato com o mesmo chão.']],
    ['Visão verdadeira', ['Enxerga na escuridão mágica, vê invisíveis, ilusões, metamorfos e o Plano Etéreo, até o alcance.']]
  ]},
  { id: 'esconder', title: 'Esconder-se e perceber', items: [
    ['Quando dá para se esconder', ['É preciso não estar sendo visto com clareza: atrás de cobertura total ou numa área fortemente obscurecida (ou com uma habilidade que permita).', 'Não dá para se esconder de quem está vendo você claramente.']],
    ['Teste', ['Ação Esconder: teste de Destreza (Furtividade). Quem procura usa a Percepção passiva, ou faz um teste de Sabedoria (Percepção) com a ação Procurar.']],
    ['Escondido', ['Seus ataques têm vantagem e os ataques contra você, desvantagem (para quem não sabe onde você está).', 'Atacar (acertando ou não), fazer barulho ou sair à vista revela a posição.']],
    ['Percepção passiva', ['10 + modificadores de Sabedoria (Percepção): +5 com vantagem, –5 com desvantagem.', 'É o que a criatura nota sem procurar; viajando em ritmo rápido, –5.']],
    ['Sentidos especiais', ['Percepção às cegas e visão verdadeira podem revelar quem está escondido ou invisível dentro do alcance.']],
    ['Ficou à vista?', ['Andar até um inimigo em campo aberto costuma revelar. O Mestre decide pela situação (distração, sombra, multidão).']]
  ]},
  { id: 'descanso', title: 'Descanso, morte e concentração', items: [
    ['Descanso curto', ['Pelo menos 1 hora; pode gastar Dados de Vida (rola + mod. de Constituição cada) para recuperar PV.']],
    ['Descanso longo', ['Pelo menos 8 horas (até 2 de atividade leve); recupera todos os PV e metade dos Dados de Vida (mínimo 1). Só um a cada 24 horas.']],
    ['Cair a 0 PV', ['Fica inconsciente. Se o dano restante for igual ou maior que o PV máximo, morre na hora.']],
    ['Testes contra a morte', ['No início do turno, d20: 10+ sucesso, 9– falha. 3 sucessos estabiliza; 3 falhas morre. 1 natural = 2 falhas; 20 natural = volta com 1 PV.', 'Sofrer dano a 0 PV causa uma falha (crítico causa duas).']],
    ['Estabilizar', ['Ação com Sabedoria (Medicina) CD 10 ou kit de curandeiro. Estável recupera 1 PV após 1d4 horas.']],
    ['Concentração', ['Ao sofrer dano: resistência de Constituição CD 10 ou metade do dano (o que for maior). Perde ao ficar incapacitado, morrer ou conjurar outra magia de concentração.']]
  ]},
  { id: 'pv', title: 'Pontos de vida e cura', items: [
    ['Cura', ['Soma aos PV atuais, sem passar do máximo.', 'Uma criatura a 0 PV que recebe qualquer cura volta a ficar consciente com os PV recebidos.']],
    ['PV temporários', ['Funcionam como um escudo: o dano tira deles primeiro.', 'Não se somam: com uma fonte nova, você escolhe ficar com a antiga ou com a nova.', 'Cura não recupera PV temporários; eles não contam para levantar quem está a 0 PV e somem num descanso longo (ou quando a fonte disser).']],
    ['Dano a 0 PV', ['Cada dano sofrido a 0 PV conta como uma falha no teste contra a morte; um crítico conta como duas.', 'Se esse dano for igual ou maior que o PV máximo, a morte é imediata.']],
    ['PV máximo reduzido', ['Alguns efeitos baixam o PV máximo; a redução dura até um descanso longo, a menos que o efeito diga outra coisa. Se chegar a 0, a criatura morre.']],
    ['Dados de vida', ['Gastos no descanso curto para recuperar PV (rola o dado + modificador de Constituição). Metade volta no descanso longo.']]
  ]},
  { id: 'testes', title: 'Testes e dificuldades', items: [
    ['CDs típicas', ['Muito fácil 5 • Fácil 10 • Média 15 • Difícil 20 • Muito difícil 25 • Quase impossível 30.']],
    ['Vantagem e desvantagem', ['Rola 2d20 e usa o maior (vantagem) ou o menor (desvantagem). Várias fontes não se acumulam; se houver as duas, se anulam.']],
    ['Teste passivo', ['10 + todos os modificadores do teste (+5 com vantagem, –5 com desvantagem).']],
    ['Testes em grupo', ['Se metade ou mais do grupo passar, o grupo passa.']],
    ['Inspiração', ['Concedida pelo Mestre; gaste para ter vantagem num ataque, resistência ou teste de atributo.']],
    ['Crítico', ['20 natural no ataque acerta sempre e dobra os dados de dano; 1 natural erra sempre.']]
  ]},
  { id: 'viagem', title: 'Viagem e ambiente', items: [
    ['Ritmo rápido', ['120 m/min • 6 km/h • 48 km/dia. –5 em Percepção passiva.']],
    ['Ritmo normal', ['90 m/min • 4,5 km/h • 36 km/dia.']],
    ['Ritmo lento', ['60 m/min • 3 km/h • 27 km/dia. Permite usar Furtividade.']],
    ['Marcha forçada', ['Além de 8 horas: a cada hora extra, resistência de Constituição (CD 10 + 1 por hora) ou 1 nível de exaustão.']],
    ['Queda', ['1d6 de concussão a cada 3 m (máximo 20d6); cai no chão (caído).']],
    ['Sufocamento', ['Prende a respiração por 1 + mod. de Constituição minutos (mínimo 30 s). Depois, sobrevive mod. de Constituição rodadas (mínimo 1) e cai a 0 PV.']],
    ['Comida e água', ['Precisa de 0,5 kg de comida e 4 litros de água por dia (8 no calor). A falta causa exaustão.']],
    ['Salto', ['Distância: valor de Força em pés (≈ ×0,3 m) com 3 m de corrida; altura: 3 + mod. de Força em pés. Metade sem corrida.']]
  ]},
  { id: 'dano', title: 'Tipos de dano e tamanhos', items: [
    ['Físicos', ['Concussão, cortante, perfurante.']],
    ['Elementais', ['Ácido, elétrico, fogo, frio, trovejante.']],
    ['Outros', ['Força, necrótico, psíquico, radiante, veneno.']],
    ['Resistência e vulnerabilidade', ['Resistência corta o dano pela metade; vulnerabilidade dobra. Aplicadas depois dos outros modificadores.']],
    ['Tamanhos', ['Miúdo 0,75 m • Pequeno e Médio 1,5 m • Grande 3 m • Enorme 4,5 m • Imenso 6 m ou mais.']],
    ['Dano a objetos', ['Objeto frágil: CA 11–13, PV 1d4 a 3d6 conforme o tamanho; resistente: CA 15–19, PV maiores. Imune a veneno e psíquico.']]
  ]},
  { id: 'montado', title: 'Combate montado e subaquático', items: [
    ['Montar e desmontar', ['Custa metade do seu deslocamento, uma vez por turno.', 'A montaria precisa ser pelo menos um tamanho maior que você e ter anatomia que permita ser montada.']],
    ['Montaria controlada', ['Só montarias treinadas. Ela age na sua iniciativa e só pode Disparar, Desengajar ou Esquivar.', 'Move-se como você mandar.']],
    ['Montaria independente', ['Mantém a própria iniciativa e age como quiser (pode fugir ou atacar).']],
    ['Cair da sela', ['Se a montaria for derrubada ou você for empurrado, resistência de Destreza CD 10 ou cai caído a até 1,5 m.', 'Se um efeito mover a montaria contra a vontade dela, o mesmo teste vale para você.', 'Ataques de oportunidade provocados pela montaria podem mirar você ou ela.']],
    ['Debaixo d\'água', ['Ataque corpo a corpo sem deslocamento de natação: desvantagem, exceto com adaga, azagaia, espada curta, lança ou tridente.', 'Ataque à distância: erra automaticamente além do alcance normal; dentro dele, desvantagem, exceto com bestas, rede ou armas de arremesso como azagaia, lança, tridente e dardo.', 'Criaturas e objetos totalmente submersos têm resistência a dano de fogo.']]
  ]},
  { id: 'armadilhas', title: 'Armadilhas', items: [
    ['Achar e desarmar', ['Percepção passiva ou ativa contra a CD da armadilha para notar o gatilho.', 'Investigação para entender como funciona; ferramentas de ladrão (Destreza) ou Arcanismo (armadilhas mágicas) para desarmar.', 'Armadilha mágica também pode ser desfeita com dissipar magia (teste de conjuração contra a CD).']],
    ['Gravidade', ['Contratempo: dificilmente mata personagens do nível indicado.', 'Perigosa: pode ferir seriamente.', 'Mortal: pode matar.']],
    ['CD e bônus de ataque', ['Contratempo: CD 10–11, ataque +3 a +5.', 'Perigosa: CD 12–15, ataque +6 a +8.', 'Mortal: CD 16–20, ataque +9 a +12.']],
    ['Dano por nível (contratempo / perigosa / mortal)', ['Níveis 1–4: 1d10 / 2d10 / 4d10.', 'Níveis 5–10: 2d10 / 4d10 / 10d10.', 'Níveis 11–16: 4d10 / 10d10 / 18d10.', 'Níveis 17–20: 10d10 / 18d10 / 24d10.']]
  ]},
  { id: 'venenos', title: 'Venenos', items: [
    ['Tipos', ['Contato: basta tocar (vale até 1 minuto depois de aplicado num objeto).', 'Ingerido: precisa engolir uma dose inteira (comida ou bebida).', 'Inalado: pó ou gás num cubo de 1,5 m; prender a respiração não ajuda.', 'Ferimento: aplicado numa arma ou munição; vale até acertar ou ser limpo.']],
    ['Aplicar', ['Cobrir uma arma ou até 3 munições com uma dose leva uma ação.']],
    ['Contato', ['Muco de rastejador (200 po): CD 13 ou envenenado e paralisado por 1 minuto (repete no fim de cada turno).', 'Óleo de taggit (400 po): CD 13 ou envenenado por 24 h e inconsciente enquanto durar (acorda se sofrer dano).']],
    ['Ingerido', ['Sangue de assassino (150 po): CD 10 ou 1d12 de veneno e envenenado por 24 h; metade do dano se passar.', 'Lágrimas da meia-noite (1.500 po): só age à meia-noite; CD 17 ou 9d6 de veneno, metade se passar.', 'Tintura pálida (250 po): CD 16 ou 3 (1d6) de veneno e envenenado; repete a cada 24 h; cura após 7 sucessos.', 'Torpor (600 po): CD 15 ou envenenado por 4d6 horas e incapacitado.', 'Soro da verdade (150 po): CD 11 ou envenenado por 1 h e não consegue mentir de propósito.']],
    ['Inalado', ['Fumaça de othur queimado (500 po): CD 13 ou 10 (3d6) de veneno; repete no início de cada turno (1d6 a cada falha) até 3 sucessos.', 'Essência de éter (300 po): CD 15 ou envenenado por 8 h e inconsciente (acorda com dano ou sacudido).', 'Malícia (250 po): CD 15 ou envenenado e cego por 1 h.']],
    ['Ferimento', ['Veneno drow (200 po): CD 13 ou envenenado por 1 h; falha por 5 ou mais também deixa inconsciente.', 'Veneno de serpente (200 po): CD 11 ou 10 (3d6) de veneno, metade se passar.', 'Veneno de verme púrpura (2.000 po): CD 19 ou 42 (12d6) de veneno, metade se passar.', 'Veneno de serpe (1.200 po): CD 15 ou 24 (7d6) de veneno, metade se passar.']]
  ]},
  { id: 'loucura', title: 'Loucura', items: [
    ['Quando acontece', ['Efeitos de horror, magia de outros planos ou criaturas alienígenas pedem uma resistência (geralmente Sabedoria ou Carisma).', 'Falhar causa loucura de curto prazo, longo prazo ou indefinida, conforme a gravidade.']],
    ['Duração', ['Curto prazo: 1d10 minutos.', 'Longo prazo: 1d10 × 10 horas.', 'Indefinida: até ser curada.']],
    ['Efeitos (o Mestre escolhe ou sorteia)', ['Curto prazo: ficar paralisado, atordoado ou incapacitado, gritar, fugir em pânico, ter alucinações, balbuciar.', 'Longo prazo: compulsões, medos intensos, desvantagem em certos testes, amnésia parcial, tremores.', 'Indefinida: uma mudança duradoura de personalidade (manias, desconfiança, convicções estranhas) que o jogador interpreta.']],
    ['Cura', ['Acalmar emoções suprime os efeitos enquanto dura.', 'Restauração menor cura loucura de curto e longo prazo.', 'Restauração maior ou magia mais poderosa cura a indefinida.']]
  ]},
  { id: 'despesas', title: 'Despesas e estilo de vida', items: [
    ['Custo por dia', ['Miserável: grátis (sem teto, à mercê do tempo e de doenças).', 'Esquálido: 0,1 po.', 'Pobre: 0,2 po.', 'Modesto: 1 po.', 'Confortável: 2 po.', 'Rico: 4 po.', 'Aristocrático: 10 po ou mais.']],
    ['O que muda', ['O estilo de vida cobre comida, moradia, roupas e manutenção do equipamento.', 'Afeta como os outros reagem ao personagem e quem ele consegue contatar.']],
    ['Entre aventuras', ['Pode-se trabalhar num ofício para manter um estilo modesto (ou confortável, com proficiência adequada).', 'Também dá para treinar um idioma ou ferramenta (250 dias e 1 po por dia), fabricar itens ou se recuperar de doenças e venenos.']],
    ['Ferramentas comuns', ['Ferramentas de artesão (ferreiro, carpinteiro, alquimista, cozinheiro etc.): 1 a 50 po.', 'Kit de disfarce 25 po • kit de falsificação 15 po • kit de herbalismo 5 po • kit de envenenador 50 po.', 'Ferramentas de ladrão 25 po • ferramentas de navegador 25 po • instrumentos musicais 2 a 35 po • jogos (dados, cartas, xadrez) 0,1 a 1 po.']]
  ]},
  { id: 'bugigangas', title: 'Bugigangas (d20)', items: [
    ['1–5', ['1. Um dente de dragão pequeno demais para ser de verdade.', '2. Um botão de prata com um olho desenhado que parece piscar.', '3. Um mapa rasgado de um lugar que ninguém conhece.', '4. Uma chave sem fechadura, morna ao toque.', '5. Um dado de osso com seis faces iguais.']],
    ['6–10', ['6. Um frasco com uma gota de chuva que nunca evapora.', '7. Uma pena que cai devagar demais.', '8. Um anel de latão gravado com o seu nome.', '9. Uma moeda de um reino extinto, com a cara apagada.', '10. Uma concha onde se ouve uma conversa distante.']],
    ['11–15', ['11. Um dedal de vidro que zune baixinho.', '12. Um retrato em miniatura de alguém parecido com você.', '13. Uma vela que acende sozinha à meia-noite.', '14. Um pedaço de corda com sete nós impossíveis de desatar.', '15. Uma bússola que aponta para o último lugar onde você dormiu.']],
    ['16–20', ['16. Um bilhete de teatro para uma peça que ainda não estreou.', '17. Uma pedra lisa que flutua na água.', '18. Uma caixinha de música que toca uma canção triste.', '19. Um olho de vidro de alguma criatura grande.', '20. Uma carta lacrada endereçada a você, de uma letra que você não reconhece.']]
  ]},
  { id: 'planos', title: 'Planos de existência', items: [
    ['Plano Material', ['O mundo da campanha, onde vivem os mortais.']],
    ['Ecos do Material', ['Agrestia das Fadas (Faéria): versão vibrante e emotiva do mundo, lar dos feéricos.', 'Pendor das Sombras (Sombral): versão escura e desbotada, ligada à morte e à melancolia.']],
    ['Planos de transição', ['Plano Etéreo: névoa que se sobrepõe ao Material e aos planos internos; serve para atravessar paredes e viajar.', 'Plano Astral: vazio prateado entre os planos externos, onde o pensamento vira movimento.']],
    ['Planos internos', ['Elementais do Ar, da Terra, do Fogo e da Água, cercados pelo Caos Elemental.']],
    ['Planos externos', ['Reinos dos deuses e das ideias, organizados pela tendência: dos Planos Superiores (bem) aos Inferiores (mal), como Monte Celestia, Arbórea, Limbo, Abismo, Nove Infernos e Mecanus.']],
    ['Planos positivo e negativo', ['A fonte da vida e a da morte, que envolvem todo o resto.']]
  ]}
];

const cols = (head, rows) => ({ head, rows });

export const PRICES = {
  armor: cols(['Armadura', 'Preço', 'CA', 'Força', 'Furtividade', 'Peso'], [
    ['— Leves —'], ['Acolchoada', '5 po', '11 + Des', '—', 'Desvantagem', '4 kg'], ['Couro', '10 po', '11 + Des', '—', '—', '5 kg'], ['Couro batido', '45 po', '12 + Des', '—', '—', '6,5 kg'],
    ['— Médias —'], ['Gibão de peles', '10 po', '12 + Des (máx. 2)', '—', '—', '6 kg'], ['Camisão de malha', '50 po', '13 + Des (máx. 2)', '—', '—', '10 kg'], ['Brunea', '50 po', '14 + Des (máx. 2)', '—', 'Desvantagem', '22,5 kg'],
    ['Peitoral', '400 po', '14 + Des (máx. 2)', '—', '—', '10 kg'], ['Meia-armadura', '750 po', '15 + Des (máx. 2)', '—', 'Desvantagem', '20 kg'],
    ['— Pesadas —'], ['Cota de anéis', '30 po', '14', '—', 'Desvantagem', '20 kg'], ['Cota de malha', '75 po', '16', 'For 13', 'Desvantagem', '27,5 kg'], ['Cota de talas', '200 po', '17', 'For 15', 'Desvantagem', '30 kg'], ['Placas', '1.500 po', '18', 'For 15', 'Desvantagem', '32,5 kg'],
    ['— Escudo —'], ['Escudo', '10 po', '+2', '—', '—', '3 kg']
  ]),
  weapons: cols(['Arma', 'Preço', 'Dano', 'Propriedades'], [
    ['— Simples corpo a corpo —'], ['Adaga', '2 po', '1d4 perfurante', 'Acuidade, leve, arremesso (6/18 m)'], ['Azagaia', '0,5 po', '1d6 perfurante', 'Arremesso (9/36 m)'], ['Bordão', '0,2 po', '1d6 concussão', 'Versátil (1d8)'],
    ['Clava', '0,1 po', '1d4 concussão', 'Leve'], ['Clava grande', '0,2 po', '1d8 concussão', 'Duas mãos'], ['Foice curta', '1 po', '1d4 cortante', 'Leve'], ['Lança', '1 po', '1d6 perfurante', 'Arremesso (6/18 m), versátil (1d8)'],
    ['Maça', '5 po', '1d6 concussão', '—'], ['Machadinha', '5 po', '1d6 cortante', 'Leve, arremesso (6/18 m)'], ['Martelo leve', '2 po', '1d4 concussão', 'Leve, arremesso (6/18 m)'],
    ['— Simples à distância —'], ['Arco curto', '25 po', '1d6 perfurante', 'Munição (24/96 m), duas mãos'], ['Besta leve', '25 po', '1d8 perfurante', 'Munição (24/96 m), recarga, duas mãos'], ['Dardo', '0,05 po', '1d4 perfurante', 'Acuidade, arremesso (6/18 m)'], ['Funda', '0,1 po', '1d4 concussão', 'Munição (9/36 m)'],
    ['— Marciais corpo a corpo —'], ['Alabarda', '20 po', '1d10 cortante', 'Pesada, alcance, duas mãos'], ['Chicote', '2 po', '1d4 cortante', 'Acuidade, alcance'], ['Cimitarra', '25 po', '1d6 cortante', 'Acuidade, leve'],
    ['Espada curta', '10 po', '1d6 perfurante', 'Acuidade, leve'], ['Espada grande', '50 po', '2d6 cortante', 'Pesada, duas mãos'], ['Espada longa', '15 po', '1d8 cortante', 'Versátil (1d10)'], ['Glaive', '20 po', '1d10 cortante', 'Pesada, alcance, duas mãos'],
    ['Lança de montaria', '10 po', '1d12 perfurante', 'Alcance, especial'], ['Lança longa (pique)', '5 po', '1d10 perfurante', 'Pesada, alcance, duas mãos'], ['Maça estrela', '15 po', '1d8 perfurante', '—'], ['Machado de batalha', '10 po', '1d8 cortante', 'Versátil (1d10)'],
    ['Machado grande', '30 po', '1d12 cortante', 'Pesada, duas mãos'], ['Malho', '10 po', '2d6 concussão', 'Pesada, duas mãos'], ['Mangual', '10 po', '1d8 concussão', '—'], ['Martelo de guerra', '15 po', '1d8 concussão', 'Versátil (1d10)'],
    ['Picareta de guerra', '5 po', '1d8 perfurante', '—'], ['Rapieira', '25 po', '1d8 perfurante', 'Acuidade'], ['Tridente', '5 po', '1d6 perfurante', 'Arremesso (6/18 m), versátil (1d8)'],
    ['— Marciais à distância —'], ['Arco longo', '50 po', '1d8 perfurante', 'Munição (45/180 m), pesada, duas mãos'], ['Besta de mão', '75 po', '1d6 perfurante', 'Munição (9/36 m), leve, recarga'], ['Besta pesada', '50 po', '1d10 perfurante', 'Munição (30/120 m), pesada, recarga, duas mãos'],
    ['Rede', '1 po', '—', 'Arremesso (1,5/4,5 m), especial'], ['Zarabatana', '10 po', '1 perfurante', 'Munição (7,5/30 m), recarga']
  ]),
  gear: cols(['Item', 'Preço', 'Peso'], [
    ['Ácido (frasco)', '25 po', '0,5 kg'], ['Algemas', '2 po', '3 kg'], ['Água benta (frasco)', '25 po', '0,5 kg'], ['Antídoto (frasco)', '50 po', '—'], ['Arpéu', '2 po', '2 kg'], ['Bolsa de componentes', '25 po', '1 kg'],
    ['Cadeado', '10 po', '0,5 kg'], ['Cantil', '0,2 po', '2,5 kg'], ['Corda de cânhamo (15 m)', '1 po', '5 kg'], ['Corda de seda (15 m)', '10 po', '2,5 kg'], ['Corrente (3 m)', '5 po', '5 kg'], ['Espelho de aço', '5 po', '0,25 kg'],
    ['Esferas de metal (saco com 1.000)', '1 po', '1 kg'], ['Estrepes (saco com 20)', '1 po', '1 kg'], ['Ferramentas de ladrão', '25 po', '0,5 kg'], ['Fogo alquímico (frasco)', '50 po', '0,5 kg'], ['Foco arcano (orbe)', '20 po', '1,5 kg'],
    ['Grimório', '50 po', '1,5 kg'], ['Kit de curandeiro', '5 po', '1,5 kg'], ['Kit de disfarce', '25 po', '1,5 kg'], ['Kit de herbalismo', '5 po', '1,5 kg'], ['Lamparina', '0,5 po', '0,5 kg'], ['Lanterna coberta', '5 po', '1 kg'],
    ['Lanterna furta-fogo', '10 po', '1 kg'], ['Livro', '25 po', '2,5 kg'], ['Luneta', '1.000 po', '0,5 kg'], ['Lupa', '100 po', '—'], ['Mochila', '2 po', '2,5 kg'], ['Óleo (frasco)', '0,1 po', '0,5 kg'],
    ['Pé de cabra', '2 po', '2,5 kg'], ['Pederneira', '0,5 po', '—'], ['Poção de cura', '50 po', '0,25 kg'], ['Rações (1 dia)', '0,5 po', '1 kg'], ['Saco de dormir', '1 po', '3,5 kg'], ['Símbolo sagrado (amuleto)', '5 po', '0,5 kg'],
    ['Tenda para duas pessoas', '2 po', '10 kg'], ['Tinta (frasco) e pena', '10,02 po', '—'], ['Tocha', '0,01 po', '0,5 kg'], ['Vela', '0,01 po', '—'], ['Veneno básico (frasco)', '100 po', '—']
  ]),
  services: cols(['Serviço / montaria', 'Preço'], [
    ['Hospedagem por dia: pobre / modesta / confortável', '0,1 po / 0,5 po / 0,8 po'], ['Hospedagem por dia: rica / aristocrática', '2 po / 4 po'], ['Refeição comum', '0,3 po'], ['Caneca de cerveja', '0,04 po'], ['Garrafa de vinho comum / fino', '0,2 po / 10 po'],
    ['Trabalhador (por dia)', '0,2 po'], ['Especialista contratado (por dia)', '2 po'], ['Mensageiro (por 1,5 km)', '0,02 po'], ['Passagem de navio (por 1,5 km)', '0,1 po'], ['Conjuração de magia (1º nível, em templo)', '10–50 po'],
    ['Cavalo de montaria', '75 po'], ['Cavalo de guerra', '400 po'], ['Pônei', '30 po'], ['Mula', '8 po'], ['Carroça', '35 po'], ['Sela de montaria', '10 po']
  ])
};

export let RARITIES = [
  { id: 'comum', name: 'Comum', price: '40–120 po', range: [40, 120], level: '1º+' },
  { id: 'incomum', name: 'Incomum', price: '150–600 po', range: [150, 600], level: '1º+' },
  { id: 'raro', name: 'Raro', price: '800–6.000 po', range: [800, 6000], level: '5º+' },
  { id: 'muito raro', name: 'Muito raro', price: '8.000–45.000 po', range: [8000, 45000], level: '10º+' },
  { id: 'lendário', name: 'Lendário', price: '60.000+ po', range: [60000, 220000], level: '16º+' }
];

// Pergaminhos de magia: raridade e CD/ataque (SRD); preço sugerido pelo app
export let SCROLLS = cols(['Nível da magia', 'Raridade', 'CD de resistência', 'Bônus de ataque', 'Preço sugerido'], [
  ['Truque', 'Comum', '13', '+5', '40 po'], ['1º', 'Comum', '13', '+5', '80 po'], ['2º', 'Incomum', '13', '+5', '180 po'],
  ['3º', 'Incomum', '15', '+7', '400 po'], ['4º', 'Raro', '15', '+7', '1.000 po'], ['5º', 'Raro', '17', '+9', '2.200 po'],
  ['6º', 'Muito raro', '17', '+9', '8.000 po'], ['7º', 'Muito raro', '18', '+10', '14.000 po'], ['8º', 'Muito raro', '18', '+10', '25.000 po'],
  ['9º', 'Lendário', '19', '+11', '60.000 po']
]);

export let GEMS = {
  10: ['Quartzo leitoso', 'Ágata listrada', 'Olho-de-tigre', 'Malaquita', 'Hematita', 'Turquesa opaca'],
  50: ['Citrino', 'Jaspe', 'Ônix', 'Pedra-da-lua', 'Cornalina', 'Quartzo rosa'],
  100: ['Âmbar com inseto', 'Ametista', 'Coral', 'Granada', 'Jade', 'Pérola'],
  500: ['Água-marinha', 'Topázio', 'Peridoto', 'Turmalina bicolor', 'Pérola negra'],
  1000: ['Esmeralda', 'Opala', 'Safira', 'Rubi'],
  4000: ['Diamante', 'Safira-estrela', 'Rubi sangue-de-pombo', 'Esmeralda sem falhas']
};
export let ART = {
  20: ['Colher de prata com brasão', 'Flauta de osso polido', 'Lenço de seda bordado', 'Caixinha de laca', 'Pente de chifre entalhado'],
  100: ['Castiçal de prata', 'Tabuleiro de jogo em marfim e ébano', 'Máscara de teatro pintada', 'Broche esmaltado', 'Livro de horas iluminado'],
  400: ['Taça de vidro e ouro', 'Tapete de lã de terras distantes', 'Harpa pequena com detalhes em prata', 'Relicário vazio dourado'],
  1500: ['Retrato de uma rainha esquecida', 'Colar de ouro trançado', 'Elmo de parada com plumas e gemas', 'Astrolábio de ouro'],
  5000: ['Coroa de um reino extinto', 'Trono portátil folheado a ouro', 'Estátua de jade de um herói', 'Manto cerimonial com fios de platina']
};

// Tesouro individual (por ND do inimigo): [até d100, partes [dados, multiplicador, moeda]]
export let INDIVIDUAL = [
  { id: 'ind-0', title: 'Tesouro individual — ND 0–4', rows: [[25, [['2d6', 1, 'pp']]], [70, [['2d6', 1, 'po']]], [95, [['4d6', 1, 'po']]], [100, [['1d6', 10, 'po']]]] },
  { id: 'ind-5', title: 'Tesouro individual — ND 5–10', rows: [[25, [['2d6', 10, 'po']]], [75, [['4d6', 10, 'po']]], [100, [['2d4', 50, 'po']]]] },
  { id: 'ind-11', title: 'Tesouro individual — ND 11–16', rows: [[30, [['2d6', 100, 'po']]], [80, [['4d6', 100, 'po']]], [100, [['2d6', 250, 'po']]]] },
  { id: 'ind-17', title: 'Tesouro individual — ND 17+', rows: [[30, [['2d4', 1000, 'po']]], [80, [['4d4', 1000, 'po']]], [100, [['2d6', 2000, 'po']]]] }
];

// Dificuldade de encontro: XP por personagem de cada nível.
// mode 'budget' (SRD 5.2.1): até o valor de cada coluna; 'threshold': a partir do valor de cada coluna.
export let ENCOUNTER = {
  mode: 'budget', multiplier: false, names: ['Baixa', 'Moderada', 'Alta'],
  levels: [[50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100], [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100], [1300, 2000, 2600], [1600, 2300, 3100],
    [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800], [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000]]
};

// tabelas vindas de conteúdo importado substituem as do app
export function setTables(t) {
  t = t || {};
  if (t.rarities) RARITIES = t.rarities;
  if (t.scrolls) SCROLLS = t.scrolls;
  if (t.gems) GEMS = t.gems;
  if (t.art) ART = t.art;
  if (t.individual) INDIVIDUAL = t.individual;
  if (t.encounter) ENCOUNTER = t.encounter;
  setTreasure(t);
  addNames(t.monsterNames);
}

// Valor de cada moeda em peças de ouro (o app só usa po)
export const COIN_RATE = { pc: 0.01, pp: 0.1, pe: 0.5, po: 1, pl: 10 };
