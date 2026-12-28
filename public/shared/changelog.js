// Notas de atualização: aparecem uma vez quando uma versão nova é instalada (e ficam em Configurações > Novidades).
// Mais recente primeiro. Cada item é uma frase curta sobre o que mudou.
export const CHANGELOG = [
  {
    version: '0.1.101',
    date: '2026-12-28',
    items: [
      'Mapas com muitas armadilhas ficaram bem mais leves: arrastar o mapa, dar zoom e mover tokens continuam fluidos mesmo com 200 armadilhas na cena. Vale para o Mestre e para os jogadores.',
      'A mesa abre sem a travada de cerca de um segundo: os dados 3D agora são preparados aos poucos, em segundo plano.'
    ]
  },
  {
    version: '0.1.100',
    date: '2026-12-27',
    items: [
      'Segurança: a base do app (Electron) foi atualizada da versão 33 para a 45, com as correções mais recentes do navegador embutido. Campanhas, fichas, preferências e o acesso ao Google Drive continuam como estavam.',
      'O instalador ficou cerca de 30 MB maior por causa dessa atualização.'
    ]
  },
  {
    version: '0.1.99',
    date: '2026-12-27',
    items: [
      'O Dungeon Desk agora tem o código aberto, com a licença GNU GPL versão 3. O endereço está em Configurações › Conteúdo, junto dos créditos.',
      'Dados: o som de reserva, usado quando a rolagem 3D não aparece, agora é uma das gravações novas.',
      'Segurança: bibliotecas da conexão com os jogadores, do certificado e da atualização automática foram atualizadas para versões sem falhas conhecidas.'
    ]
  },
  {
    version: '0.1.98',
    date: '2026-12-27',
    items: [
      'O app agora vem só com as regras abertas da quinta edição (SRD): 12 classes, 9 raças, 319 magias, 317 criaturas e 240 itens mágicos, tudo pronto para jogar e livre para usar.',
      'Novo: Configurações › Conteúdo. Importe um arquivo com raças, subclasses, magias, criaturas, itens e tabelas próprios. Ele se junta ao compêndio do Mestre e dos jogadores, fica só no seu computador e continua valendo depois das atualizações.',
      'Se uma ficha, um encontro ou um token usa algo que não está no SRD, o app avisa ao abrir. Nada foi apagado: ao importar o conteúdo, tudo volta como estava.',
      'Encontros: a dificuldade segue o orçamento de XP do SRD (Baixa, Moderada e Alta).',
      'Tabelas: tesouro individual, pilhas de tesouro, gemas, objetos de arte e faixas de preço são novos, feitos para o app.',
      'Algumas magias e itens têm o nome da versão aberta, como Mão Arcana, Flecha Ácida e Sacola Prestativa.',
      'Importar imagens: "wight", "wraith", "cloaker" e "darkmantle" agora vão para as criaturas certas.',
      'Os créditos e licenças do app estão em Configurações › Conteúdo.'
    ]
  },
  {
    version: '0.1.97',
    date: '2026-12-26',
    items: [
      'Sons novos em duas transformações: o Morto-vivo ganhou um rosnado mais ameaçador e o Horror cósmico, um uivo gigante. O impacto dos dois ficou mais limpo.',
      'Segunda forma: assim que o token cai na mesa, a arte da forma nova sai de dentro dele, aparece grande para todos por alguns segundos e volta para o token. Se o Mestre deixou o monstro escondido, só ele vê.',
      'Segunda forma: acabou a travada na primeira transformação da sessão. A ficha nova do Mestre abre quando a arte volta para o token.',
      'Armadilhas: o menu e a janela de edição podem ser arrastados pela barra do título, e o menu reabre onde você o deixou.',
      'Armadilhas: a opção "Com glifo mágico" voltou para as mágicas. Espinhos, lâminas, pedras e fosso continuam sem carga.'
    ]
  },
  {
    version: '0.1.96',
    date: '2026-12-26',
    items: [
      'Segunda forma com temas: escolha o efeito da transformação entre Brasas, Dracônico, Sombrio, Horror cósmico, Gélido, Tempestade, Celestial, Morto-vivo e Titã. Cada um tem cores, efeitos e som próprios, e o editor mostra a prévia na hora.',
      'A transformação agora tem som: o monstro cai, salta e bate na mesa com um impacto forte. Quem não enxerga o monstro também não ouve.',
      'Sons novos nas armadilhas: o gelo quebra de verdade, o ácido corrói, a lâmina corta o ar a cada passada e o radiante golpeia com peso. Elétrico e necrótico ganharam impacto, e o trovejante termina limpo.',
      'Espinhos, lâminas, pedras e fosso disparam na hora, sem a carga de glifo. A opção "Com glifo mágico" saiu do editor: só os glifos de vigilância carregam antes de disparar.',
      'O volume das armadilhas agora se chama Armadilhas e monstros e vale também para as transformações.'
    ]
  },
  {
    version: '0.1.95',
    date: '2026-12-25',
    items: [
      'As armadilhas agora têm som: cada tipo toca uma gravação própria junto com a animação, para a mesa toda. O fogo explode, o gelo trinca, o raio estala, o gás vaza, as pedras desabam e o alçapão bate.',
      'Virotes, flechas e dardos fazem barulho no instante em que cada um crava. O glifo de vigilância carrega antes de disparar.',
      'O volume é seu: os jogadores ajustam ou silenciam as Armadilhas no botão Áudio. O Mestre faz isso em Configurações > Áudio. Quem está Surdo não ouve.'
    ]
  },
  {
    version: '0.1.94',
    date: '2026-12-25',
    items: [
      'Armadilhas interativas: no novo botão Armadilhas da barra da mesa, o Mestre escolhe um modelo e marca os quadrados no mapa. Quando um token pisa ali, ele para, a armadilha dispara e a mesa inteira vê a animação. A rolagem aparece só para o Mestre. Os jogadores não veem a armadilha antes de ela disparar.',
      'São 18 modelos prontos. Glifos de vigilância: fogo, frio, elétrico, ácido, trovejante, necrótico, radiante, força e psíquico. Mecânicas: virotes, flechas, dardos, chamas, espinhos, lâmina, pedras, fosso e veneno.',
      'Cada armadilha tem a sua animação, com luz, fumaça, faíscas e tremor da tela: a explosão deixa o chão queimado, o frio cobre o piso de gelo e cristais, o ácido espalha uma poça borbulhando, o alçapão se abre e as pedras despencam do teto. No celular e em computadores mais fracos, os efeitos ficam mais leves sozinhos.',
      'Tudo pode ser mudado: teste de resistência ou ataque, CD, dano, condição, quem é atingido (só quem pisou, a área ou um raio) e se dispara uma vez ou sempre. Os botões Leve, Perigosa e Mortal ajustam CD e dano pelo nível do grupo.',
      'O resultado chega num cartão no canto da tela do Mestre, com o teste de cada alvo já com o bônus da ficha. O dano só é aplicado quando o Mestre clica, e dá para mudar o valor antes.',
      'No mapa, o Mestre arrasta o selo da armadilha para mover e usa o botão direito para disparar na hora, desarmar, revelar ou duplicar. Ctrl+Z também desfaz mudanças nas armadilhas.',
      'Segunda fase: um monstro pode voltar com outra ficha depois de cair a 0 pontos de vida. Clique com o botão direito no token, escolha Segunda fase e mude só o que quiser: nome, imagem, vida, CA, tamanho, atributos, ações, traços e defesas. O que você não mudar continua igual.',
      'Quando ele cai, o token perde a cor, salta, gira de ponta-cabeça no ar e bate na mesa já na forma nova, rachando o chão. Os jogadores veem a animação, mas não a ficha nem o aviso de que existe uma segunda fase.',
      'O Mestre recebe a ficha nova num cartão com os dados prontos para rolar e um botão para voltar à primeira fase. Pelo menu do token também dá para começar a segunda fase na hora ou só ver a animação antes da sessão.',
      'No Bestiário, o botão Segunda fase vale para todos os tokens daquela criatura. Nas criaturas do livro, o app cria uma cópia sua.',
      'Combate: um token adicionado pelo botão direito já entra com a vida, a CA e a ficha que tem na mesa. Antes, o dano dado pelo token não contava nesse caso.',
      'Bestiário: criar uma variante mantém as resistências, imunidades e vulnerabilidades da criatura original. Em janelas menores, os botões da ficha quebram a linha em vez de sair da tela.',
      'Novidades: a data das últimas versões aparecia como "Invalid Date". Corrigido.',
    ],
  },
  {
    version: '0.1.93',
    date: '2026-12-19',
    items: [
      'Câmeras: o botão de minimizar (−) faz a janela deslizar para dentro da barra de voz. Lá aparece um botão de câmera com o número de janelas guardadas, e um clique nele traz todas de volta, deslizando. A janela continua minimizada mesmo depois de reabrir o app.',
      'Jogadores: clicar ou tocar num ponto vazio do mapa tira a seleção do seu token. Arrastar o vazio continua movendo o mapa.',
      'Jogadores: o alcance da voz e do som do seu token (o círculo tracejado com o brilho azul) não fica mais na tela o tempo todo. Ele aparece só quando o token está selecionado ou sendo arrastado. No botão Áudio dá para escolher Ao selecionar, Sempre ou Nunca.',
      'Magias: cada tipo de dano tem a cor do seu elemento: fogo laranja, frio azul-gelo, ácido verde-limão, elétrico azul, veneno verde, psíquico rosa, trovejante violeta, força vermelha, radiante dourado e necrótico verde-acinzentado. Os danos físicos ficam em cinza.',
    ],
  },
  {
    version: '0.1.92',
    date: '2026-12-19',
    items: [
      'Bestiário, Tabelas e Regras abrem bem mais rápido: a lista de criaturas aparece aos poucos enquanto você rola, e as tabelas montam cada parte só quando você chega nela. Em computadores mais fracos, as Tabelas levavam uns 2 segundos para abrir e agora levam menos de meio segundo.',
      'No celular e no tablet, os botões pequenos ficaram mais fáceis de acertar com o dedo: inspiração, recursos, recolher o chat, os botões das câmeras, Dano e Cura, os dados, Enviar e a lingueta das cadeiras. No computador, o visual não muda.',
      'Câmeras: com 3 ou mais câmeras, elas já abrem juntas numa janela só. As janelas aparecem no canto do mapa, e não mais em cima do painel de apoio do Mestre. Separar e juntar continuam no botão da janela, e o app lembra a sua escolha.',
      'No celular, a barra de cima ficou com duas fileiras em vez de três, e Área, Desenho e Régua ficam guardadas no botão da régua no canto do mapa. O mapa ganhou mais espaço na tela.',
      'Tela cheia agora tem atalho: a tecla Z entra e sai, para o Mestre e para os jogadores (o Mestre pode trocar a tecla em Configurações › Atalhos). As dicas no pé do mapa somem sozinhas depois de alguns segundos; a lista completa continua na tecla ?.',
      'O mapa gasta menos quando nada se mexe: tochas tremulando e imagens animadas são redesenhadas menos vezes por segundo, sem diferença visível. Efeitos leves (metade das partículas de clima) ligam sozinhos no celular, no tablet e em computadores que não estão dando conta. Dá para escolher Automático, Completos ou Leves: os jogadores no botão Áudio e o Mestre em Configurações › Áudio.',
      'Arrastar tokens ficou mais leve em computadores fracos.',
      'Tutoriais refeitos, com textos mais curtos. O do Mestre entra na Mesa virtual e mostra os controles de verdade: menu da mesa, Tokens do grupo, Visão e luz, grade, tela cheia e painel de apoio. Também fala de câmeras, sons ambiente e backup no Google Drive.',
      'O tutorial dos jogadores agora fala de câmera, invocações e como subir de nível. Quem ainda não tem personagem é levado primeiro a criar um. No celular e no tablet, os textos falam em tocar e nas abas da tela. A contagem dos passos não pula mais números.',
    ],
  },
  {
    version: '0.1.91',
    date: '2026-12-19',
    items: [
      'Câmeras na voz: quem está na voz pode ligar a câmera pelo novo botão ao lado do microfone. Cada pessoa aparece na sua própria janela, que dá para arrastar, aumentar, minimizar ou fechar. Se preferir, o botão "Juntar" coloca todas numa janela só, e "Separar" volta. Quem está falando ganha a borda verde. A câmera começa sempre desligada.',
      'Quem está na voz sem câmera aparece com a imagem do personagem. Essa imagem agora também aparece nas outras miniaturas de jogador: na barra de voz, nas cadeiras da mesa, na fila de chamados e no "Grupo" do painel do Mestre. Ela vem da arte da ficha ou, se a ficha não tiver arte, da imagem do token.',
      'O vídeo é leve e fica atrás da voz na internet: se a conexão apertar, a imagem perde qualidade antes de a voz picotar. Com internet fraca, o botão de olho para de receber o vídeo dos outros. Fechar a janela de uma pessoa também para de receber o vídeo dela. No celular e no tablet, o vídeo dos outros começa desligado: em vez de janelas com fotos cobrindo o mapa, aparece só um aviso pequeno "N câmeras ligadas", com o botão para mostrar. No celular, as câmeras abrem juntas numa janela só, menor.',
      'A página de downloads agora tem o nome do app: github.com/offstageskyfall-web/dungeon-desk-releases. O endereço antigo continua levando para lá, e as atualizações seguem chegando normalmente.',
    ],
  },
  {
    version: '0.1.90',
    date: '2026-12-18',
    items: [
      'Backup na nuvem pelo Google Drive (Configurações › Backups). Conecte a sua conta Google e o app envia uma cópia dos dados a cada backup (diário, fim de sessão e manual). As imagens, mapas e livros vão uma vez cada, e só voltam a ser enviados se mudarem. O app só enxerga os arquivos que ele mesmo cria no seu Drive.',
      'Restaurar da nuvem: "Cópias na nuvem" lista as últimas 30 cópias. Ao restaurar, o app baixa também as imagens e livros que faltarem, o que serve para passar tudo para um computador novo. O estado atual é guardado antes, então dá para desfazer.',
    ],
  },
  {
    version: '0.1.89',
    date: '2026-12-14',
    items: [
      'Os dados agora são lançados como um punhado saindo da mão, de um lado sorteado da caixa (ou soltos do alto), com força e direção diferentes para cada dado. Antes eram jogados fortes demais e se amontoavam contra uma parede.',
      'O feltro segura os dados como um feltro de verdade: eles quicam menos e param onde caem, em vez de deslizar até a borda.',
      'Som novo dos dados, com gravações reais de estúdio: cada tipo de dado (d4 a d20) tem o seu som, e o som muda com a quantidade de dados rolados. Ele começa junto com a primeira batida dos dados na caixa. Gravações do pacote livre "SFX Pack - Rolling Dice", de Halfwits & Failed Crits.',
      'A madeira da caixa ficou marrom, cor de nogueira, com veios e anéis visíveis. Antes ela parecia cinza.',
    ],
  },
  {
    version: '0.1.88',
    date: '2026-12-14',
    items: [
      'Caixa de rolagem: a cada rolagem aparece no meio da mesa uma caixa funda de madeira escura com fundo de feltro preto, vista na diagonal, como quem está sentado à mesa. Os dados rolam, quicam nas paredes e ficam só lá dentro. Ela cresce quando a rolagem tem muitos dados e some junto com eles.',
      'Rolagens grandes com vários tipos de dado (por exemplo 20d6 + 3d8 + 2d20) agora mostram todos os tipos na animação. Antes os primeiros dados ocupavam todas as vagas e os outros tipos não apareciam. O limite de dados animados subiu de 24 para 36; o resultado no chat sempre conta todos.',
      'Rolagens mais leves: a física dos dados agora é calculada em paralelo, sem travar a tela. Antes, uma rolagem grande num computador fraco ou tablet congelava a mesa por 2 a 3 segundos antes dos dados aparecerem; agora a caixa aparece na hora e os dados entram em menos de meio segundo.',
      'Jogador: o nome da campanha na barra de cima começa escondido. Um toque no logo mostra (e a escolha fica lembrada nas telas Início e Minha ficha).'
    ]
  },
  {
    version: '0.1.87',
    date: '2026-12-14',
    items: [
      'Tablet e celular: encostar o dedo no token, esperar um pouco e só então arrastar agora move o token. Antes, a espera virava "ver a arte" e o token não saía do lugar. A arte do token abre ao segurar e soltar sem arrastar.',
      'Toque: o dedo ganhou uma folga em volta dos tokens, para pegar tokens pequenos ou com o mapa afastado sem errar.',
      'Tablet: a barra de cima cabe numa linha (Layout, cadeira e voz viram só ícone), o anel de cadeiras em volta do mapa ficou mais fino para o mapa crescer, e as abas da ficha e os botões de dados ficaram com altura de dedo. As dicas embaixo do mapa mostram os gestos de toque no lugar dos atalhos de teclado.',
      'Jogador: botão Régua na lateral do mapa, junto de Área e Desenho, com a barra de Desfazer, Apagar e Sair. Antes ela só abria pela tecla R ou pelo menu do token.',
      'Modo dividido com a ficha à direita: arrastar a borda da ficha mudava a largura do chat (e vice-versa). Agora cada borda muda a própria coluna.',
      'Jogador: o nome da campanha some sozinho (deslizando) ao entrar na mesa virtual, para sobrar espaço. Um toque no logo mostra de novo; nas outras telas ele segue a sua escolha.',
      'Invocações: a opção Qualquer criatura explica melhor para que serve.'
    ]
  },
  {
    version: '0.1.86',
    date: '2026-12-14',
    items: [
      'Jogador: ande com o seu token pelo teclado. W anda para a frente, S para trás, A e D para os lados, e segurar a tecla continua andando. Q e E giram o token 45°: virado na diagonal, o W anda na diagonal. Paredes bloqueiam o passo. Com um token seu selecionado (uma invocação, por exemplo), as teclas movem esse.',
      'Por causa do WASD, os atalhos do Desenho e da Área de efeito do jogador passaram a ser Shift+D e Shift+A.',
      'Ficha rápida: a aba Invocações ganhou um ícone de cartola de boca para cima com uma varinha saindo dela, fica logo depois de Magias e só aparece para personagens conjuradores.',
      'Invocação posta na mesa durante um combate entra na iniciativa logo depois de quem a invocou, com a mesma iniciativa, e continua colada nele quando o Mestre reordena. Se o personagem entra no combate depois, as invocações dele na mesa entram junto.',
      'O dano e a cura que o Mestre dá numa invocação pela iniciativa aparecem no cartão da criatura na ficha do jogador, e a mesa vê a vida e a CA das invocações dos jogadores.',
      'Jogador: clicar no logo do canto superior esquerdo mostra ou esconde o nome da campanha, deslizando para o lado. A escolha fica lembrada no aparelho.'
    ]
  },
  {
    version: '0.1.85',
    date: '2026-12-14',
    items: [
      'Forma Selvagem: clique na bolinha da Forma Selvagem (na ficha rápida ou na completa) para escolher em que animal se transformar. A lista já segue os limites do seu nível de druida (ND máximo, voo e natação; o Círculo da Lua vai mais longe) e mostra a ficha do animal antes de escolher. O uso só é gasto ao escolher.',
      'Transformado, a aba Combate mostra a forma no topo, com os PV da forma: o dano sai dela primeiro, e quando ela cai o dano que sobra passa para o personagem. O token na mesa mostra a forma (nome, tamanho e a arte do animal, se houver), e o botão Voltar desfaz.',
      'Nova aba Invocações na ficha rápida (aparece para druidas e para quem tem magias que trazem criaturas): o botão Invocar mostra as suas magias (Convocar Familiar, Conjurar Animais, Convocar Montaria, Animar Mortos, Conjurar Elemental...) e só as criaturas que cada uma permite, com quantidade quando a magia traz várias.',
      'Cada criatura invocada tem a sua ficha na aba (atributos, ataques e dados clicáveis para rolar), a própria vida com dano e cura, e um botão para pôr o token na mesa ao lado do seu: você move o token, e a mesa vê a vida e a CA dele. Dispensar tira da ficha e da mesa.',
      'Magias com ficha própria do espírito (Invocar Fera, Invocar Elemental...) e qualquer outra criatura podem ser anotadas como Criatura personalizada (nome, CA, PV e ataques, que viram rolagens).'
    ]
  },
  {
    version: '0.1.84',
    date: '2026-12-12',
    items: [
      'Ficha do jogador na lateral da mesa: agora dá para editar ali mesmo, pelo botão Editar de cada parte, os ataques (adicionar, mudar e tirar), o dinheiro (com botões +1, +10...), o equipamento, os idiomas e proficiências e as anotações. Também tem um botão Temp. para os PV temporários e um lápis no topo que abre a ficha completa.',
      'Iniciativa (painel de apoio e tela cheia): clique na barra de vida de um combatente para dar dano ou curar (com botões rápidos -10 a +10) e para mudar os PV atuais e máximos. Combatente sem vida cadastrada ganha um botão PV para definir.',
      'Régua: com a ferramenta Medir ligada aparece uma barra no topo do mapa com a distância total e os botões Desfazer (tira a última parada), Apagar (começa outra medição) e Sair. Os botões são grandes no celular, e não é mais preciso o botão direito para sair.',
      'Condição Surdo: o jogador cujo personagem fica Surdo (no token ou no combate) para de ouvir todos os sons da mesa (vozes, música, sons do mapa e dados) até a condição acabar. Um aviso aparece quando começa e quando termina, e o volume volta ao que estava.'
    ]
  },
  {
    version: '0.1.83',
    date: '2026-12-10',
    items: [
      'Músicas: um link de vídeo aberto dentro de uma playlist (watch?v=...&list=...) agora toca o vídeo. Antes o app tentava tocar a playlist inteira, que muitas vezes é privada ou um "mix" automático do YouTube, e a música não tocava.'
    ]
  },
  {
    version: '0.1.82',
    date: '2026-12-10',
    items: [
      'Clique numa etiqueta (no cartão ou na ficha do NPC, ou num bloco do Caderno) para abrir o bloco dela no Caderno, dentro da pasta "Etiquetas": lá você escreve a descrição da etiqueta e vê todos os NPCs e blocos que a usam. Clique num NPC da lista para abrir a ficha dele.',
      'No Mapa do Caderno, cada etiqueta vira uma esfera maior, da cor dela, ligada aos NPCs e blocos que a usam. Clique na esfera para abrir o bloco da etiqueta; dá para esconder as etiquetas pela caixinha no canto.',
      'No Caderno, um [[NPC]] citado no texto agora abre a ficha dele, e não só a lista de NPCs.'
    ]
  },
  {
    version: '0.1.81',
    date: '2026-12-10',
    items: [
      'Etiquetas coloridas para anotar características importantes, como "Em guerra com o Clã Rubro" ou "Líder da Guilda dos Ladrões". Escreva e aperte Enter; a lista sugere as etiquetas que você já usou (mesmo texto, mesma cor). Clique na bolinha da etiqueta para trocar a cor e no × para tirar.',
      'NPCs: campo Etiquetas no cadastro (só o Mestre vê). As etiquetas aparecem no cartão do NPC, e a fileira de etiquetas no topo da lista filtra: clique numa para ver só os NPCs que a têm.',
      'NPCs: clicar num NPC abre a ficha dele, no mesmo pergaminho das criaturas do Bestiário: imagem, papel, atitude, onde encontrar, etiquetas, aparência e segredos (dados como 2d6 viram botões de rolar). Editar, Mostrar aos jogadores e Pôr na mesa ficam nos botões do topo, e depois de salvar a edição você volta para a ficha.',
      'Fichas em pergaminho (criaturas do Bestiário, NPCs e as fichas no painel de apoio) com papel envelhecido de verdade: relevo de papel levemente amassado, amarelado que escurece nas bordas, alguns pontinhos marrons de umidade nos cantos e filetes de cobre gastos.',
      'Caderno: cada bloco ganhou etiquetas logo abaixo do título. Elas aparecem como pontinhos coloridos na árvore e nos cartões do Quadro, e a seção Etiquetas (embaixo da árvore) filtra os blocos. As #palavras-chave escritas no texto continuam funcionando, agora numa seção própria.'
    ]
  },
  {
    version: '0.1.79',
    date: '2026-12-09',
    items: [
      'Tela cheia de verdade: o botão Tela cheia da mesa (Mestre e jogadores) agora ocupa a tela inteira, sem a barra de título e a barra de tarefas do Windows. Antes só o layout da mesa mudava, porque o app recusava o pedido de tela cheia. Esc sai.'
    ]
  },
  {
    version: '0.1.78',
    date: '2026-12-09',
    items: [
      'Novo menu Cenas (em Campanha): cada cena guardada na mesa virtual aparece como um cartão próprio, com a miniatura do mapa, os tokens e as camadas. Dá para abrir na mesa, atualizar com a mesa atual, renomear, reordenar e excluir, além de guardar a mesa como cena nova ou começar uma cena vazia.',
      'O menu "Encontros/Cenas" passou a se chamar só Encontros.',
      'Legenda da mesa sem o "? atalhos" (a tecla ? continua abrindo a lista de atalhos).'
    ]
  },
  {
    version: '0.1.77',
    date: '2026-12-09',
    items: [
      'Ajustes da mesa: a escolha da régua não passa mais da borda do bloco, e as linhas Régua, Voz, Alcance, Abafar, Andares e Sons do mapa ficam alinhadas com Tokens e Escala, sem recuo.'
    ]
  },
  {
    version: '0.1.76',
    date: '2026-12-09',
    items: [
      'Cenas: o menu do botão direito num cartão de cena agora fecha ao clicar fora (na faixa, no mapa ou em qualquer lugar) e com Esc.',
      'Cenas montadas com camadas: o cartão conta só os tokens da camada ativa (mais os dos jogadores), como aparecem na mesa, e mostra quantas camadas a cena tem.',
      'Barra flutuante sobre a seleção com o visual do menu lateral da mesa: pílula escura, botões redondos, vermelho no ativo e o nome de cada botão ao passar o mouse.',
      'Sons no mapa ficam presos ao mapa: ao pôr outro mapa na mesa (iniciar um encontro, enviar um mapa dos Locais) os sons e notas do mapa anterior saem, e remover uma camada leva os sons dela.',
      'Cada campanha tem a sua mesa virtual: trocar de campanha guarda a mesa atual (mapa, tokens, sons, desenhos, cenas) e traz a da outra campanha; ao voltar, tudo está como você deixou.'
    ]
  },
  {
    version: '0.1.75',
    date: '2026-12-09',
    items: [
      'Barra flutuante sobre a seleção: ao clicar num token aparece, logo acima dele, uma barrinha com ocultar, condições, aparência, travar, duplicar, trazer para frente, combate, mais opções e excluir. O jogador também tem a dele no próprio token (condições, visão e régua).',
      'Régua com paradas: tecla R (ou o botão Medir distância) e cada clique marca uma parada, com a distância de cada trecho e o total. Shift + arrastar continua medindo; Esc ou duplo clique termina, botão direito tira a última parada. Em Ajustes da mesa dá para escolher a regra da diagonal: 1,5 m (D&D 5e), alternada 1,5/3 m ou distância real.',
      'A régua dos jogadores aparece para todos na mesa, com o nome de quem está medindo.',
      'Atalhos de uma tecla na mesa: V selecionar, R régua, D desenho, T rótulo, A área de efeito, F visão e paredes, G ímã da grade, S cenas. Aperte ? para ver todos os atalhos (Mestre e jogadores). As teclas podem ser trocadas em Configurações › Atalhos.',
      'Copiar, colar e duplicar tokens: Ctrl+C, Ctrl+V (cola onde está o mouse) e Ctrl+D (duplica ao lado), também pelo botão direito. As cópias ganham número no nome (Goblin 2, Goblin 3...).',
      'Rótulos no mapa (Desenho › Rótulo ou tecla T): escreva nomes como "Taverna" ou "Ponte quebrada" direto no mapa, em três tamanhos e várias cores; eles crescem e diminuem com o zoom. Clique para editar, arraste para mover. O Mestre pode marcar "Só eu vejo" para anotações que os jogadores não enxergam.',
      'Notas no mapa: botão direito › "Nota aqui" cria um post-it com título e texto. Ela fica escondida até o Mestre revelar; aí os jogadores veem o ícone e, ao clicar, leem o texto.',
      'Prender token a outro (botão direito › Organizar): um cavaleiro preso ao cavalo, uma tocha a um personagem... Ao mover o principal, os presos vão junto. "Soltar" desfaz.',
      'Cenas (botão de claquete no menu da mesa ou tecla S): guarde a mesa inteira (mapa, tokens, paredes, desenhos, névoa, clima) como cena e troque entre elas com um clique. A cena atual é guardada antes de trocar, e os jogadores recebem um aviso e vão junto.',
      'Permissões dos jogadores em Ajustes da mesa: escolha se eles podem desenhar, pôr áreas de efeito, pingar, mostrar a régua aos colegas e girar ou redimensionar o próprio token.'
    ]
  },
  {
    version: '0.1.74',
    date: '2026-12-08',
    items: [
      '"Barra de vida e CA" no token (Personalizar › Aparência): em vez da barrinha verde em cima do token, os jogadores passam a ver o mesmo painel sob o token que o Mestre vê, com a CA e a barra de PV (do combate, da ficha ou do bestiário), atualizado com dano e cura.'
    ]
  },
  {
    version: '0.1.73',
    date: '2026-12-08',
    items: [
      'Ficha: removido o botão "Subir" repetido ao lado do Nível; fica só o "Subir de nível" no topo da ficha (aumentar o número do nível também abre o assistente).',
      'Barra de vida no token (Personalizar › Aparência) agora mostra os mesmos PV do painel sob o token: os do combate, da ficha ou do bestiário, e acompanha dano e cura na hora, também para os jogadores. Os campos de PV manuais só aparecem em tokens avulsos.',
      'Dados 3D: acabou a travada na primeira rolagem. O app prepara os dados, as texturas, a física e o som com calma enquanto a mesa abre, então a primeira rolagem já sai tão lisa quanto as seguintes.'
    ]
  },
  {
    version: '0.1.72',
    date: '2026-12-06',
    items: [
      'Mestre: corrigidos cliques que se perdiam no menu Visão e paredes (como o de personalizar o clima) quando havia jogadores mexendo na mesa. O painel era redesenhado a cada movimento; agora ele só se redesenha quando algo nele muda.',
      'Menu Visão e paredes separado em abas: Paredes (ferramentas, importar UVTT, apagar), Névoa e luz (ligar a névoa dinâmica, cenário escuro, explorado, portas, ver como os jogadores) e Clima. Na aba Clima os ajustes (intensidade, vento, velocidade, tom, cor, raios) ficam sempre à mostra. Um pontinho verde na aba indica névoa ligada ou clima ativo.',
      'Ajustes da mesa organizados em dois blocos: Mapa e grade (tamanho dos tokens, escala e remover o mapa) e Áudio (voz espacial, alcance, abafar, andares e volume dos sons do mapa). O "Remover o mapa da mesa" virou um link discreto, longe dos controles, para não ser clicado sem querer.',
      'Mestre: os painéis de Desenho e Área de efeito agora abrem ao lado do menu lateral da mesa, e não mais por baixo dele quando o menu se abre ao passar o mouse (também em tela cheia).',
      'Mestre: o botão direito no mapa vazio ganhou mais atalhos: Pingar aqui (todos veem), Trazer o grupo para cá (os tokens dos jogadores ocupam as casas em volta do ponto), Área de efeito, Desenhar e Centralizar a mesa, além de criar token, luz e som.',
      'Jogadores: os botões "Dividir" e "Ficha à direita" da barra de cima viraram um só, Layout, com um menu claro: ficha à esquerda ou à direita e dividir a ficha e o chat em lados opostos da tela.',
      'Ficha rápida da mesa: a aba ativa mostra o nome ao lado do ícone (Combate, Perícias, Magias...), e os três ícones do topo viraram um menu ⋯ com nomes: Descansar, Abrir a ficha completa e Mudar de lado.',
      'Mestre: o botão direito no token ficou mais enxuto. No topo ficam Personalizar, Editar, Ocultar, Combate e Excluir; o resto foi para submenus que abrem ao lado ao passar o mouse: Visibilidade (visão e luz, visível só para...), Organizar (duplicar, travar, frente/trás e camadas) e Áudio do token. Vale também para vários tokens selecionados e para os sons do mapa.',
      'Painel Personalizar do token com abas: Condições, Aparência, Aura e Visão e luz (o jogador vê Condições e Visão e luz). Cada aba cabe na tela sem rolar, a aba Condições mostra quantas estão ativas e o painel lembra a última aba usada.'
    ]
  },
  {
    version: '0.1.71',
    date: '2026-12-06',
    items: [
      'Ficha rápida da mesa: os testes contra a morte (que aparecem com 0 PV) agora têm contadores de 3 sucessos e 3 falhas, clicáveis e salvos na ficha. Com 3 sucessos aparece o selo "Estável"; com 3 falhas, "Morto". Recuperar PV zera os contadores.'
    ]
  },
  {
    version: '0.1.70',
    date: '2026-12-06',
    items: [
      'Jogadores: o mini player da música da mesa agora fica embutido na barra de cima, ao lado do botão Áudio, em vez de flutuar no canto da tela. Ele é bem compacto: mostra só a miniatura e o mudo, e o nome da música e o volume (só neste aparelho) aparecem ao passar o mouse. O botão Ouvir aparece quando o navegador bloqueia o som.',
      'Jogadores: passar o mouse sobre um monstro não abre mais o aviso de estado (Ileso, Ferido, Sangrando, Quase morto, Caído).',
      'Voz da mesa: o avatar de cada pessoa na chamada agora mostra a imagem do token dela, em vez das iniciais. Quem não tem token com imagem (como o Mestre, normalmente) continua com as iniciais.',
      'Mesa: o token com áudio anexado mostra o alcance desse som com um anel laranja pontilhado e o texto "áudio até X m", como já acontece com o alcance da voz. Aparece no seu próprio token e, para o Mestre, no token selecionado.'
    ]
  },
  {
    version: '0.1.69',
    date: '2026-12-06',
    items: [
      'Condições nos tokens: ao passar o mouse sobre o selo de uma condição, ele se estica para fora do token e mostra o nome (Invisível, Envenenado...). No selo "+N", aparecem as condições que não couberam.',
      'Desenho na mesa: a ferramenta Escuridão passou a se chamar Névoa e ganhou cores (escura, cinza, branca, venenosa, arcana, sangue, gélida e dourada), para fumaça, nuvem venenosa, neblina mágica e afins. O formato Círculo saiu, porque o pincel já faz o mesmo papel. As névoas já desenhadas continuam como estavam.'
    ]
  },
  {
    version: '0.1.68',
    date: '2026-12-06',
    items: [
      'Barra de músicas: para mudar a ordem dos botões, é só segurar um botão e arrastar até o lugar desejado. O clique normal continua tocando a música, e os itens "Mover para a esquerda/direita" saíram do menu do botão direito.'
    ]
  },
  {
    version: '0.1.67',
    date: '2026-12-06',
    items: [
      'Encontros/Cenas: o botão "Novo grupo" voltou a funcionar. Ele cria a pasta e abre o encontro novo já dentro dela.',
      '"Salvar como meu clima" agora guarda o nome que você digita.',
      'O bloco do apoio passou a se chamar só "Encontros".',
      'Menu de temas dos dados: abre na hora, sem congelar o app. As prévias 3D dos temas são preparadas aos poucos, em segundo plano, logo depois que o app abre. Se você abrir o menu antes disso, ele já aparece com as cores, e as prévias vão surgindo.',
      'Livros: as capas dos PDFs agora ficam guardadas como imagem na pasta dos livros. A tela Livros abre na hora com todas as capas, sem reabrir cada PDF. As capas que faltam (livros novos ou já adicionados) são geradas uma por vez, em segundo plano, alguns segundos depois de abrir o app.'
    ]
  },
  {
    version: '0.1.66',
    date: '2026-12-06',
    items: [
      'Régua (Medir quadrado) e tamanho do quadrado: com o ímã ligado, os tokens agora se encaixam na grade nova depois do ajuste, em vez de ficarem fora dos quadrados. Os pinos de som e as marcações também acompanham a nova escala, e o alcance dos sons cresce ou diminui junto.',
      'Cores dos dados: arrastar o indicador na barra de cores ficou leve. A cor só é aplicada quando o indicador para (ou quando você fecha o seletor), em vez de recarregar os dados a cada tom no caminho.',
      'O pincel de névoa antigo foi removido. A mesa usa só a névoa dinâmica (visão, paredes, portas e luz), no botão "Visão e luz" da mesa virtual e no bloco "Visão e paredes" do apoio. Áreas pintadas com o pincel antigo deixam de cobrir o mapa: para esconder partes do mapa, use paredes e a névoa dinâmica.',
      'Barra de músicas: o botão direito num botão de música abre uma lista flutuante com as faixas dele. Clique numa faixa para tocar a partir dela; a que está tocando fica marcada.',
      'Apelidos nas faixas: no lápis ao lado de cada faixa (ou no campo "Apelido" do menu Sons) você dá um nome curto, como "Luta no porão" ou "Taverna calma", para achar a música certa na hora. As opções do botão (adicionar música, mover, excluir) continuam no fim da lista.',
      'Mestre: botão "Rolagem visível / Rolagem oculta" nas fichas de monstros, NPCs e personagens. Com ele em "oculta", toda rolagem feita pela ficha vai só para você e os jogadores não veem o dado, sem precisar segurar Shift. A escolha vale para todas as fichas e fica salva.',
      'Áudio no token: com o botão direito num token (de jogador, NPC ou monstro), escolha "Anexar áudio ao token" e envie um arquivo, como um grito de guerra ou um rugido. Aparece um botãozinho de play embaixo do token: você e o jogador dono do token podem tocar. O som sai do token e anda com ele, com alcance, volume e opção "uma vez" ou "em loop" ajustáveis no mesmo menu.',
      'Magias na mesa: clicar numa magia da ficha de um monstro ou NPC abre um menu de efeito. As condições citadas no texto da magia (Cego, Amedrontado, Paralisado...) já vêm marcadas. Escolha os alvos entre os tokens da mesa (os selecionados já vêm marcados) e clique em Aplicar, ou em Tirar quando o efeito acabar. O cartão da magia ganhou o botão "Aplicar na mesa", e "Abrir em Magias" continua no menu.',
      'Na ficha do personagem (aba Magias), as magias escolhidas ganharam um botão de raio que abre o mesmo menu. O jogador pode aplicar a condição nos tokens que enxerga na mesa, e o chat registra quem aplicou o quê.',
      'Novo bloco "Encontros" no painel de apoio: lista os encontros montados em Encontros/Cenas, com as criaturas e a dificuldade. Um clique na espada começa o combate (tokens na mesa e criaturas na iniciativa), sem sair da mesa.',
      'Grupos de encontros: em Encontros/Cenas, "Novo grupo" cria uma pasta de encontros aleatórios (ex.: Estrada à noite, Cripta). Cada encontro ganhou os campos "Grupo" e "Chance", em que chance 2 ocupa duas faces do dado. As pastas abrem e fecham, e o botão Sortear rola o dado do grupo e mostra o encontro sorteado com o botão Iniciar.',
      'No bloco Encontros do apoio, escolha um grupo para ver a tabela com as faixas do dado e usar "Sortear encontro", como nas tabelas.',
      'Seis climas novos na mesa: Granizo, Nevasca, Cinzas caindo, Tempestade de areia, Folhas ao vento e Vaga-lumes, além de Chuva, Chuva forte, Neve, Neblina e Brasas.',
      'Climas personalizáveis: no painel "Visão e luz", o botão de ajustes ao lado do Clima regula intensidade (quantidade), vento (força e para que lado sopra), velocidade, tom da cena, cor das partículas e raios nas chuvas. Todos os jogadores veem igual. "Salvar como meu clima" guarda a combinação com um nome, e ela aparece como atalho embaixo do Clima.'
    ]
  },
  {
    version: '0.1.65',
    date: '2026-12-05',
    items: [
      'Conexão mais firme em quedas de internet: quem cai e volta em até 45 segundos (trocar do wi-fi para o 4G, elevador, roteador reiniciando) continua na mesa, na cadeira e na voz. Os colegas não perdem o seu áudio e você não precisa entrar de novo.',
      'Reconexão bem mais rápida: quando a internet volta, ou quando você volta para o app no celular, o Dungeon Desk reconecta na hora (cerca de meio segundo, antes eram de 2 a 4 segundos).',
      'Quedas curtas não mostram mais o aviso "Conexão perdida": ele só aparece se a conexão não voltar em 4 segundos.'
    ]
  },
  {
    version: '0.1.64',
    date: '2026-12-05',
    items: [
      'Desenho › Escuridão: escuridão mágica na mesa com o pincel esfumaçado da névoa. Em "Pincel" você arrasta para pintar a área (largura de 3 a 15 m). Em "Círculo" um clique cria um círculo de escuridão (raio de 1,5 a 36 m; 4,5 m é a magia Escuridão).',
      'A escuridão escurece a área, mas é translúcida: os jogadores ainda veem o mapa e os tokens através dela, e o Mestre vê mais claro. Mestre e jogadores podem criar; apaga com a borracha do Desenho, e o desfazer do Mestre também funciona.'
    ]
  },
  {
    version: '0.1.63',
    date: '2026-12-04',
    items: [
      'Mesa do jogador: novo botão "Dividir" no topo põe a ficha de um lado da tela e o chat com os dados do outro, com o mapa no meio. O botão "Trocar lados" inverte as duas colunas.',
      'A largura do chat pode ser ajustada arrastando a borda dele (duplo clique volta ao padrão). A escolha fica salva para as próximas sessões.',
      'Funciona também em tela cheia. No celular e em janelas estreitas continua tudo empilhado, com as abas Mapa, Ficha e Chat.'
    ]
  },
  {
    version: '0.1.62',
    date: '2026-12-04',
    items: [
      'Fichas de criaturas: as magias citadas viraram links. Passe o mouse sobre o nome (ex.: "bola de fogo" na Conjuração do Lich) para ver a magia num cartão flutuante, com nível, tempo de conjuração, alcance, componentes, duração e o texto. Clique no nome (ou em "Abrir em Magias") para ir direto à magia na tela Magias.',
      'Vale para as listas de conjuração (À vontade, 1/dia, espaços por nível) e para menções no meio do texto, como "até restauração maior" ou "dissipar magia encerra". São cerca de 1.460 magias marcadas em mais de 230 criaturas, inclusive grafias diferentes da tradução (ex.: "telecinese", "transição planar", "luzes dançantes") e nomes com erros de digitalização do livro.',
      'Também funciona nas fichas mostradas no combate e no painel lateral, e nas criaturas que você criou, com as suas magias próprias.'
    ]
  },
  {
    version: '0.1.61',
    date: '2026-12-04',
    items: [
      'Imagem do token: ao escolher a foto, abre uma janela de corte. Arraste para posicionar, aproxime com a roda do mouse (ou a barra, ou pinçando com dois dedos) e veja no círculo como o token vai ficar. Há atalhos para "Preencher o círculo" e "Imagem inteira" (sem cortar nada, com sobra transparente).',
      'O corte aparece na arte do personagem (ficha, também para os jogadores), em "Imagem do token" das criaturas do Bestiário e ao soltar uma imagem na mesa para criar um token.',
      'NPCs e criaturas próprias: ao enviar a primeira imagem (a que vira o token), o corte abre na hora. A imagem original continua inteira para mostrar aos jogadores; o token usa só o recorte. O botão "Ajustar token" refaz o corte quando quiser.',
      'Tokens com imagens retangulares não ficam mais achatados na mesa: a imagem preenche o círculo pelo centro, sem distorcer. Isso vale também para os tokens que já estavam na mesa.'
    ]
  },
  {
    version: '0.1.60',
    date: '2026-12-04',
    items: [
      'Novo: Livros, um leitor de PDF dentro do app (no menu lateral, no lugar de Folhetos). Adicione seus livros e suplementos em PDF (botão Adicionar PDF ou arrastando os arquivos para a tela) e consulte sem sair da mesa. Os arquivos ficam só neste computador: não vão para os jogadores nem para os backups de campanha.',
      'Folhetos saiu do menu lateral. Os folhetos que você já criou continuam abrindo pelos links do Caderno, e os jogadores ainda veem os que receberam.',
      'O leitor lembra a página onde você parou em cada livro e mostra a capa na biblioteca.',
      'No leitor: ir direto para uma página, zoom (largura, página inteira ou porcentagem; também com Ctrl + roda do mouse), sumário do próprio PDF, marcadores com nome e busca no texto do livro inteiro (sem diferença de acentos ou maiúsculas, com Ctrl+F). Os resultados aparecem com um trecho do texto e ficam destacados na página; Enter de novo pula para o próximo.',
      'Dá para selecionar e copiar o texto das páginas (em PDFs que têm texto; PDFs escaneados como imagem não permitem busca nem cópia).'
    ]
  },
  {
    version: '0.1.59',
    date: '2026-12-04',
    items: [
      'Raças com bônus de atributo flexível: escolha entre +2 num atributo e +1 em outro, ou +1 em três atributos diferentes, com os botões que aparecem no passo Raça.',
      'A armadura natural da raça entra na CA. A visão no escuro da raça também vai sozinha para o token na mesa.',
      'Cartões de raça: a linha vermelha das sub-raças ficou menor e resumida (até 3 nomes e "+N"); a lista completa aparece ao passar o mouse.',
      'Camadas: tokens e sons de uma camada escondida agora somem também do mapa do Mestre (antes ficavam apagados por cima do mapa à mostra). Para achá-los, use o ⇄ Mover no painel Camadas.',
      'Mover entre camadas: as camadas aparecem numeradas de cima para baixo e com a quantidade de itens, para não confundir duas camadas com o mesmo nome.',
      'Regras (consulta do Mestre): novos tópicos das Regras Básicas que faltavam. Combate montado e subaquático, armadilhas (CD, ataque e dano por nível), venenos (tipos, preços e efeitos), loucura, despesas e estilo de vida (com ferramentas), uma tabela d20 de bugigangas e um resumo dos planos de existência.'
    ]
  },
  {
    version: '0.1.58',
    date: '2026-12-04',
    items: [
      'Camadas da mesa: novo botão ⇄ no painel Camadas abre, ali mesmo, a ferramenta "Mover entre camadas". Escolha de qual camada e para qual, marque os tokens e sons (vem tudo marcado) e clique em Mover. Também dá para pegar o que está "Sem camada" (aparece em todas) e mandar para um andar.',
      'Sons do mapa agora pertencem a uma camada, como os tokens: um som novo vai para a camada ativa, e o som de um andar escondido não toca (nem para o Mestre, nem para os jogadores) e aparece apagado no mapa do Mestre. Pelo botão direito no som também dá para mudar a camada dele. Os sons que já estavam na mesa ficam "Sem camada" até você movê-los.',
      'A lista de camadas mostra quantos sons cada uma tem, além dos tokens.'
    ]
  },
  {
    version: '0.1.57',
    date: '2026-12-04',
    items: [
      'Dados 3D: a primeira rolagem da sessão não precisa mais preparar os gráficos de novo (o preparo feito ao abrir a mesa estava sendo descartado), o que podia dar um pequeno engasgo e mensagens de erro do WebGL no console.',
      'Desfazer da mesa do Mestre: um desenho com pontos inválidos não é mais guardado ao restaurar a mesa.',
      'Fichas: um jogador só pode apagar as fichas que ele mesmo criou. O personagem de um colega que você assumiu enquanto ele estava fora da mesa não pode mais ser apagado por você (o botão de excluir some); o Mestre continua podendo apagar qualquer ficha.'
    ]
  },
  {
    version: '0.1.56',
    date: '2026-12-04',
    items: [
      'Cadeiras no celular: a lingueta das cadeiras sumia no Android e no iPhone, em pé e deitado (e em tablets pequenos em pé), junto com as cadeiras. Assim o jogador não tinha como sentar para ter o áudio por cadeira. Agora ela aparece. No celular as cadeiras ficam menores e começam recolhidas, para o mapa continuar com a tela toda: toque na lingueta para mostrar, escolha a cadeira e toque de novo para esconder. Enquanto você está sem cadeira, a lingueta pulsa.',
      'A lingueta das cadeiras ficou mais fácil de acertar com o dedo, e recolhida ela não fica mais com a ponta cortada no alto da tela.',
      'Tela cheia com o celular deitado nos aparelhos mais largos (como Pixel 8 e iPhone Pro Max): a barra de cima e a coluna da ficha cobriam o alto do mapa e as cadeiras. Agora o mapa fica abaixo da barra, ao lado da ficha.',
      'Voz com fone Bluetooth: quando o fone desliga, acaba a bateria ou sai de alcance e o navegador encerra o microfone, a voz passa sozinha para o microfone do aparelho e aparece um aviso dizendo qual ficou. Antes você continuava falando sem ninguém ouvir, sem nenhum aviso. No computador, quando o fone volta (ou o microfone escolhido nas configurações reaparece), a voz volta para ele. Quem estava no mudo continua no mudo na troca.',
      'Se o celular pausar o som da mesa (fone desconectado, botão do fone) ou o sistema suspender o áudio da página, as vozes voltam a tocar sozinhas em poucos segundos. Antes você parava de ouvir todo mundo até recarregar a página.',
      'Depois de uma ligação no iPhone, a voz, os sons do mapa, o som dos dados, o sino de atenção e o aviso de alguém entrando na voz voltam a tocar. Antes eles ficavam mudos até recarregar a página.',
      'Música da mesa: se a música parar só no seu aparelho (fone desconectado, ligação, troca de app), o cartão da música avisa "A música parou neste aparelho" e o botão Ouvir volta a tocar no ponto em que a mesa está. Antes ela ficava parada sem aviso. No Mestre, o ▶ nesse caso volta a tocar só para ele; antes ele pausava a música para todos.'
    ]
  },
  {
    version: '0.1.55',
    date: '2026-12-04',
    items: [
      'Backup da campanha com a mesa virtual: o arquivo .ddesk agora guarda o estado atual da mesa, com os mapas e as camadas (inclusive as escondidas), as paredes, portas e janelas, a névoa, os tokens, os desenhos, as áreas de efeito e os sons do mapa. Vale para o backup da campanha que está aberta.',
      'Ao importar um backup que traz a mesa, o Dungeon Desk pergunta se ela deve ser carregada no lugar da mesa atual. Antes de trocar, ele faz um backup automático da mesa atual. Em "Cancelar", só a campanha é importada, como antes. Os tokens dos personagens continuam ligados às fichas da campanha importada.',
      'Voz no iPhone e no iPad: o Safari não deixa o site mudar o volume, então ensurdecer, volume zero de um colega e alguém longe demais no mapa não silenciavam a voz. Agora silenciam.',
      'Voz sem cortes quando a internet oscila: se a conexão de alguém com o servidor do Mestre cair por alguns segundos (internet, Wi-Fi ou túnel instável), a voz não corta mais para ninguém e os sons de saída e entrada não tocam à toa. O áudio vai direto entre as pessoas e continua enquanto a conexão volta. Se a pessoa não voltar em 12 segundos, ela sai da mesa como antes.',
      'Fechar ou recarregar a página tira a pessoa da voz na hora, e uma conversa de voz que trava se refaz mais rápido.',
      'Ficha rápida da mesa com personagem cadastrado pelo Mestre (só com CA, PV, iniciativa e nível, sem raça e classe na ficha): ela mostrava PV máximo 7, CA 9, iniciativa -1 e 1 dado de vida d8. Pior: curar ou fazer um descanso longo por ali deixava o personagem com 7 PV. Agora valem os números cadastrados. O dado de vida sai da classe digitada (ex.: Guerreiro, d10) e os testes pedidos pelo Mestre não usam mais -1 em tudo.',
      'Chat dos jogadores: ao abrir a mesa, o chat mostrava as mensagens mais antigas, e as novas, inclusive as rolagens, não apareciam sem rolar até o fim. Agora ele abre nas mais recentes e acompanha as novas. Se você rolar para cima para ler, ele não puxa você de volta.',
      'Na lista "Minhas fichas" do jogador, CA e PV apareciam grudados ("CA 18PV 31/31").',
      'PV em combate: quando o jogador tomava dano ou se curava pela ficha rápida, a lista de iniciativa (dele e dos outros), o selo do personagem na barra de cima e o painel de combate do Mestre continuavam com os PV antigos. O mesmo acontecia quando o Mestre editava os PV na ficha. Agora tudo acompanha.',
      'Barra de cima do jogador na mesa: em telas entre 1100 e 1900 pixels de largura (notebooks e monitores comuns), os botões da direita ("Meu token", "Tela cheia", lado da ficha) ficavam cortados para fora da tela, e a lista de iniciativa sumia. Agora a barra compacta os botões (só o ícone, com a explicação ao passar o mouse) e, se mesmo assim faltar espaço, usa uma segunda linha. Em combate, a iniciativa ganha uma linha própria, com todos os combatentes à vista.',
      'Celular deitado: a barra de cima cortava botões quando havia várias pessoas na voz, e a lista de iniciativa não aparecia. Agora a fila de rostos da voz rola para o lado e a iniciativa aparece numa linha fina embaixo da barra. Com o celular em pé, a fila de rostos também não passa mais da borda da tela.',
      'Proteção do servidor do Mestre: um participante conectado (com um app com defeito ou de propósito) podia mandar uma ficha com dados "embutidos" milhares de vezes uns nos outros. A partir daí, o Dungeon Desk parava de salvar a campanha em disco, e tudo o que acontecesse depois se perdia ao fechar. A lista de personagens do Mestre também dava erro. Agora esses dados são recusados na entrada, inclusive ao importar um backup.',
      'Caderno do Mestre em janela estreita (com o painel da direita aberto): o botão "Mapa" ficava cortado na borda. Agora os modos Texto, Quadro e Mapa quebram linha quando não cabem.',
      'Mesa com um desenho malformado (vindo de um backup de outra origem ou editado à mão): mudar o tamanho da grade ou a escala do mapa parava no meio. As paredes mudavam de escala e os tokens não, a grade nova não era aplicada, e tentar de novo desalinhava as paredes mais uma vez. A borracha também parava de funcionar. Agora o desenho malformado é ignorado, e a importação de backup e o desfazer do Mestre não aceitam mais desenhos assim.',
      'Backup com a mesa danificado (um item vazio na lista de mapas, tokens, paredes, áreas ou marcadores): a importação dava um erro técnico em inglês, mas a mesa já tinha sido trocada. A partir daí, nada do que o Mestre fazia na mesa chegava aos jogadores nem era salvo, e quem entrava ficava sem a mesa. Agora os itens danificados ficam de fora e o resto da mesa é carregado normalmente. Uma mesa que já estava salva assim é consertada ao abrir o Dungeon Desk.',
      'Os avisos que aparecem embaixo da tela (como "rolado no chat" ou "salvo") tapavam por 3 segundos os botões que estavam por baixo deles, como os controles de música do Mestre e os botões de som. Agora o clique atravessa o aviso.',
      'Chat: uma rolagem com muitos dados de uma vez ("1d4+1d6+1d8+...") esticava o chat para o lado, e o fim da mensagem só aparecia rolando na horizontal. Agora a descrição quebra linha dentro da mensagem.',
      'Sessões longas: o chat guardava na tela todas as mensagens desde a entrada da pessoa e ficava cada vez mais pesado, principalmente no celular. Agora ele mostra as últimas 300, as mesmas que o servidor guarda, e quem está lendo mensagens antigas não vê o texto pular quando chegam novas.',
      'Combate malformado (vindo de um app do Mestre com defeito ou de um arquivo de dados editado à mão): a partir dele, nenhum jogador conseguia entrar ou voltar para a mesa. A página abria sem o mapa e sem o chat. Agora o combate é conferido ao chegar ao servidor e ao abrir o Dungeon Desk, e um combate salvo assim é consertado sozinho.',
      'Proteção do servidor do Mestre: um participante conectado (com um app com defeito ou de propósito) podia criar fichas com uma identificação inválida (um número, um objeto ou um nome reservado), que depois ninguém conseguia abrir. Agora essas fichas são recusadas.',
      'Rolagens gigantes: uma expressão com milhares de termos ("1d6+1d6+..." repetido milhares de vezes) travava o servidor por um instante e mandava para todos uma mensagem enorme, que pesava no chat. Agora uma rolagem aceita até 1000 dados e 1000 caracteres, e passar disso mostra um aviso. O seletor de dados do chat continua funcionando em qualquer combinação.',
      'Importar um backup com um item vazio na lista de fichas, NPCs, locais, sessões, encontros, folhetos, notas ou monstros parava no meio com um erro técnico em inglês, e a campanha ficava criada pela metade, sem nada dentro. Agora os itens vazios ficam de fora e o resto é importado. Um arquivo de dados com itens assim também é consertado ao abrir o Dungeon Desk.',
      'Mapa num computador ou celular sobrecarregado, com a tela atualizando muito devagar: arrastar um token logo depois de apertar podia virar "segurar". A arte do token abria e ele não saía do lugar. Agora um movimento que chega atrasado ainda conta como arrasto. Segurar parado continua abrindo a arte.'
    ]
  },
  {
    version: '0.1.54',
    date: '2026-12-03',
    items: [
      'Voz em tablets e celulares (Android, iPhone, iPad): novo modo leve, ligado sozinho nesses aparelhos. As vozes tocam direto pelo sistema, o que deixa o cancelamento de eco do aparelho funcionar e alivia o processador. Isso corrige o áudio picotado, robótico ou com eco. Nesses aparelhos, a voz não muda mais de direção nem fica abafada com a distância, mas o volume pela distância, o volume de cada pessoa, o controle "Vozes" e o ensurdecer continuam valendo.',
      'Se o navegador do aparelho bloquear o som de um colega, ele volta a tocar no próximo toque na tela.'
    ]
  },
  {
    version: '0.1.53',
    date: '2026-12-03',
    items: [
      'Voz mais estável com 3 ou mais pessoas: quando várias pessoas entravam na voz ao mesmo tempo, às vezes uma dupla ficava sem se ouvir. Agora cada dupla tem um único lado que inicia a conexão, e respostas atrasadas de tentativas antigas são descartadas.',
      'A voz se refaz sozinha: se a internet oscilar ou a conexão com o servidor do Mestre cair, você volta para a voz automaticamente, sem precisar sair e entrar de novo. Uma conversa entre duas pessoas que trava também é refeita sozinha, com novas tentativas espaçadas.',
      'A voz agora tem prioridade de rede sobre o resto da página, para cortar menos quando a conexão está fraca.',
      'Enquanto o áudio com alguém está se conectando, o avatar fica piscando com uma borda tracejada (ou aparece "conectando…" na lista da voz do Mestre).',
      'Se o áudio com alguém não conectar depois de várias tentativas, aparece um aviso. Para o Mestre, o aviso sugere configurar um servidor TURN em Convidar › Avançado, que resolve redes que bloqueiam a conexão direta (4G, CGNAT, redes de empresa).',
      'Sons de entrada e saída da voz: um toque curto subindo quando alguém entra na voz (ou quando você entra) e descendo quando alguém sai. O volume segue o controle "Vozes" do Áudio.'
    ]
  },
  {
    version: '0.1.52',
    date: '2026-12-03',
    items: [
      'Pedir atenção: novo botão do Mestre para quando a mesa estiver divagando. Fica na barra lateral (ao lado da engrenagem, em qualquer menu) e na barra da Mesa Virtual. Os jogadores veem um aviso em tela cheia com um sino e respondem "Estou aqui". O Mestre acompanha num painel quem já respondeu. Quando todos respondem, o painel fecha sozinho. "Encerrar" (ou clicar de novo no botão) fecha o aviso de todos. Quem entrar na mesa no meio do pedido também recebe o aviso.'
    ]
  },
  {
    version: '0.1.51',
    date: '2026-12-02',
    items: [
      'Mesa com camadas: os jogadores viam a tela toda preta quando o token do personagem estava numa camada escondida, com a névoa dinâmica ligada. Agora o token do próprio personagem continua valendo em qualquer camada, e o jogador vê os mapas visíveis normalmente.',
      'Paredes por camada: as paredes, portas e janelas desenhadas pertencem à camada ativa. Ao esconder a camada, elas somem e deixam de bloquear visão e movimento, então as paredes da masmorra não aparecem mais por cima da cidade. Os jogadores também não recebem as paredes das camadas escondidas.',
      'Mesas que já tinham paredes antes das camadas: o painel Visão e paredes mostra o botão "Ligar paredes sem camada" para passá-las para a camada ativa. Quando uma mesa de mapa único ganha uma segunda camada, as paredes dela passam sozinhas para o mapa original.',
      'Com várias camadas, "Apagar paredes" apaga só as da camada ativa. Remover uma camada apaga as paredes dela.',
      'Portas e janelas desenhadas por cima de uma parede: a porta aberta continuava bloqueada pela parede de baixo. Agora a parede é cortada no trecho da porta, no editor de paredes do mapa, no editor de cenas e na mesa. Mapas antigos que já tinham porta em cima de parede também passam a funcionar.',
      'Desfazer da mesa (Ctrl+Z): voltava várias ações de uma vez, ou nada, depois de arrastar tokens, criar áreas ou desenhar. Agora desfaz uma ação por vez, e o Refazer avança do mesmo jeito.',
      'Monstros Grandes, Enormes ou Imensos vindos de um encontro, ou adicionados pelo Combate com posicionamento, entravam na mesa com o tamanho de um quadrado. Agora ocupam 2×2, 3×3 ou 4×4, também no editor de cenas, e as posições automáticas deixam espaço entre eles.',
      'Menu do token: "Adicionar ao combate" num token que já estava no combate o colocava duas vezes. Agora o menu mostra "Tirar do combate" nesse caso.',
      'Mesa: ao começar um encontro com cenário, a camada do mapa recebe o nome do cenário em vez de "Mapa".',
      'Desenho › Texto: confirmar com Enter gerava um erro interno (o texto era salvo, mas o campo tentava fechar duas vezes).',
      'Combate › Condições: salvar o diálogo de condições dava erro e não guardava nada (por causa de "Em chamas", que tem espaço no nome). Agora salva no combatente e no token.',
      'Começar um encontro sem cenário com criaturas de outro encontro ainda na lista do Combate: agora o Dungeon Desk pergunta se você quer tirá-las antes, em vez de misturar os monstros.',
      'Visão no escuro automática: tokens de personagem de anões, elfos, gnomos, meio-elfos, meio-orcs e tiefling recebem o alcance da visão no escuro da raça da ficha (18 m, ou 36 m para drow). Num cenário escuro com névoa dinâmica, eles passam a enxergar ao redor sem precisar configurar o token. O valor ainda pode ser mudado no painel do token.',
      'Paredes: arrastando o token rápido contra uma parede, ele às vezes parava longe dela. Agora ele vai até encostar na parede.',
      'Ficha rápida do jogador: personagens criados só com nome, raça e classe mostravam "nível 1". Agora mostram o nível cadastrado.',
      'Painel: durante uma sessão ao vivo, o bloco "Última sessão" mostrava a própria sessão em andamento. Agora mostra a anterior. Ao iniciar uma sessão, a data dela passa a ser o dia em que foi jogada.',
      'Minha ficha: abrir e salvar um personagem cadastrado só com nome, raça, classe, CA e PV (sem a ficha completa) apagava a raça e a classe e trocava o nível, a CA e os PV por "nível 1, CA 9, PV 7". Agora os valores cadastrados são mantidos até você completar a ficha, e o topo da ficha mostra esses valores.'
    ]
  },
  {
    version: '0.1.50',
    date: '2026-12-02',
    items: [
      'Anotações da sessão: um bloco criado ou editado no Caderno aparece na hora no painel de apoio (antes só aparecia ao reabrir o painel), e o que você muda no painel também atualiza o Caderno.',
      'Caderno: os cartões dos blocos de anotação ficaram maiores, com mais espaço para escrever.',
      'Névoa dinâmica › "Guardar o que já foi explorado" revelava o mapa inteiro. O botão Zerar não apagava nada de verdade e a área antiga sempre voltava. Agora o Zerar funciona, ligar a opção começa do zero, e nada é guardado enquanto o mapa não tem paredes ou enquanto você desenha paredes.',
      'Paredes desenhadas na mesa virtual (menu Névoa e visão) agora ficam salvas no mapa de origem: no mapa de combate do Local ou na cena do Encontro. Da próxima vez que você mandar esse mapa para a mesa, elas voltam junto.',
      'Tirar a névoa pintada ao abrir uma cena sem névoa e "limpar todos" os pedidos de atenção também eram ignorados; agora funcionam.',
      'Jogadores: o alto-falante ao lado de "Escolha os dados" saiu do chat. O volume dos dados fica no botão Áudio, lá em cima.'
    ]
  },
  {
    version: '0.1.49',
    date: '2026-12-02',
    items: [
      'Criação de personagem: as sub-raças ficaram bem visíveis. Cada cartão de raça mostra as opções (ex.: "2 sub-raças: da Colina, da Montanha"), e ao escolher a raça aparece logo abaixo um bloco destacado "Escolha a sub-raça", com cartões e o aviso "falta escolher".',
      'Jogadores: botão "Como usar" (i) na barra de cima refaz o tutorial da mesa quando quiser (antes ele só aparecia uma vez, na primeira entrada). O último passo do tutorial mostra onde fica esse botão.',
      'Mesa virtual: o menu flutuante agora fecha ao escolher uma ferramenta (antes ficava aberto por cima do painel dela) e só reabre quando o mouse sai e volta. A legenda de baixo do mapa mostra a tecla de centralizar.',
      'Tela cheia do Mestre com a segunda coluna do painel de apoio à esquerda: a barra de música cobria o rodapé da coluna, e o botão "Adicionar bloco" sumia. Agora a barra começa depois da coluna.',
      'Medir quadrado mais preciso: a medida feita à mão (que sempre erra 1–2 px e acumulava o erro, certo onde se mediu e torto do outro lado do mapa) agora é só o ponto de partida. O app lê a grade desenhada na imagem e acerta o tamanho exato do quadrado no mapa inteiro, na mesa e no editor de cenas. Se a imagem não tiver uma grade legível, vale a sua medida, e o aviso sugere medir vários quadrados de uma vez.',
      'Bestiário › Importar imagens: reconhece mais nomes de arquivo em inglês, como "Specter", "Flame Skull", "Hooked Horror", "Deep Gnome (Svirfneblin)", "Lizard King or Queen" e grafias alternativas ("Barigura", "Marillith", "Remoraz", "Otugh").'
    ]
  },
  {
    version: '0.1.48',
    date: '2026-12-02',
    items: [
      'Mesa virtual: "Área de efeito" e "Desenho" entraram no menu flutuante (a mini barra separada do mapa saiu; com as cadeiras escondidas as duas barras ficavam coladas). "Remover mapa" foi para Ajustes da mesa, e em janelas mais baixas o menu fica compacto para caber inteiro.',
      'Centralizar a mesa: tecla C (dá para trocar em Configurações › Atalhos) ou o botão no menu enquadram o mapa inteiro na tela.',
      'Locais: botão "Mostrar" nos cartões e em cada imagem ou mapa da galeria abre a imagem na tela dos jogadores conectados, como nos NPCs. Local da campanha vai com a descrição para os jogadores; mapa de combate vai só com a imagem.',
      'Marcadores do Caderno agora ficam nos mapas e imagens dos Locais: abra a imagem grande, clique em "Marcador do Caderno" e no ponto certo para ligar um bloco (ex.: a sala do tesouro). Clicar no marcador mostra o bloco, com Abrir no Caderno e Remover; arrastar muda o lugar. São só seus, para planejar: não vão para a mesa nem para os jogadores. Eles saíram da mesa virtual (os sons no mapa continuam).',
      'Tutoriais: botão "Como usar" na lista de Locais e dentro de cada local (imagens, Mostrar aos jogadores e marcadores). O tutorial do Mestre fala do menu flutuante, desfazer/refazer, centralizar (C), arrastar imagens, sons no mapa e backups; o do jogador ganhou o passo do mixer de Áudio.'
    ]
  },
  {
    version: '0.1.47',
    date: '2026-12-02',
    items: [
      'Mesa virtual: as ferramentas saíram da barra de cima e viraram um menu flutuante e arredondado à esquerda do mapa, só com ícones; ao passar o mouse ele se abre mostrando o nome de cada um (o mapa ganha a altura toda). Tamanho dos tokens, escala e áudio ficam em "Ajustes da mesa". Na tela cheia o menu continua flutuando, com a voz no topo.',
      'Desfazer e refazer na mesa (Ctrl+Z / Ctrl+Y, ou os botões da barra): mover, criar, apagar e editar tokens, desenhos e áreas.',
      'Arraste imagens do computador direto para a mesa: cada uma vira um token onde você soltou (oculto ou visível) ou um mapa novo.',
      'Marcadores do Caderno no mapa: botão direito no mapa › "Marcador do Caderno aqui". Clicar no marcador mostra o bloco e abre no Caderno; dá para revelar só o nome aos jogadores.',
      'Sons no mapa: botão direito › "Som ambiente aqui" e escolha um áudio (MP3, OGG, WAV). Quanto mais perto do som o token estiver, mais alto se ouve. Cada som toca em loop ou uma vez, com um botão de tocar/pausar que aparece ao passar o mouse no pino. O volume passa por um limitador (como o dos dados) para nunca estourar, e cada um ajusta o volume dos sons em Ajustes da mesa.',
      'Jogadores: botão "Áudio" na barra de cima abre um mixer com volume e mudo separados para Vozes, Música, Sons do mapa e Dados (vale só para aquele aparelho; o volume da música continua junto com o do mini player).',
      'Celular e tablet (jogador): no celular, a barra de cima ficou compacta, com botões de toque maiores, "Meu token" e "Tela cheia" só com ícone e a iniciativa numa linha própria (antes ficava espremida). O tablet em pé ganhou o layout do celular: mapa na tela toda, com as cadeiras, e abas Ficha / Chat embaixo. Com o celular deitado, a barra fica numa linha só e o mapa ganha espaço. No iPhone, tocar num campo não dá mais zoom sozinho, e a altura acompanha a barra do navegador.',
      'Telas cheias: a do celular/tablet estava quebrada (o mapa sumia) e agora funciona. Na do jogador, o botão da barra vira "Sair" (sem botão repetido sobre o mapa), somem o nome da campanha, as abas Início/Minha ficha e a lista de iniciativa repetida. Na do Mestre, o aviso de sessão ao vivo aparece na barra da mesa e o painel de ajustes fica por cima do mapa.',
      'Vida e CA dos tokens: os jogadores veem as dos personagens e dos NPCs; as dos monstros, só o Mestre (para os jogadores, no máximo o estado no combate, como "ferido").',
      'Seus dados mais protegidos: backup automático todo dia (os últimos 7) e a cada sessão encerrada (os últimos 10), com "Restaurar" em Configurações › Backups. Se o arquivo de dados se danificar (por exemplo, quando o PC desliga de repente), o app recupera do backup mais recente e avisa, em vez de começar vazio.',
      'Estabilidade: o app não abre duas vezes (a segunda janela gravava por cima dos dados da primeira); um erro inesperado ou um envio malformado de um jogador não derruba mais o app (fica registrado em erros.log); o salvamento não trava mais a mesa.',
      'Segurança da sala: depois de 5 senhas erradas, é preciso esperar 1 minuto; pings, desenhos e mensagens têm limite de frequência por jogador.'
    ]
  },
  {
    version: '0.1.46',
    date: '2026-12-01',
    items: [
      'Entrada do jogador: todas as fichas da campanha aparecem para escolher, com o nome do jogador. Antes, quem entrava pelo link da internet (que muda a cada vez) ou por outro aparelho não via a própria ficha, como se não houvesse personagens. Ao escolher, a ficha passa a ser desse jogador. Se outra pessoa já estiver na mesa com ela, a ficha aparece como "na mesa agora" e não pode ser escolhida.',
      'NPCs: botão "Mostrar" na imagem do cartão (e "Mostrar aos jogadores" na ficha do NPC) abre a imagem e a aparência do NPC na tela de todos os jogadores conectados.',
      'NPCs: "Pôr na mesa" pela ficha do NPC criava o token sem a imagem (e sem o nome) e ainda salvava um NPC vazio. Agora o token vai com a imagem, o nome, a cor e o fundo transparente.',
      'Caderno: o painel da sessão não tem mais "Encontros planejados"; os encontros continuam em Encontros/Cenas.',
      'Ficha do jogador sem personagem: a malha de ícones agora cobre a coluna inteira, não só uma faixa no meio.',
      'Tela cheia do Mestre: o botão da barra de cima vira só "Sair", para a barra não aumentar de tamanho.'
    ]
  },
  {
    version: '0.1.44',
    date: '2026-12-01',
    items: [
      'Convidar pela internet: quando a Cloudflare recusa criar o link gratuito (erro 429, comum em horários de muito uso) ou a rede falha, o app tenta de novo sozinho por até uns 3 minutos, mostrando a contagem e um botão Cancelar. Se mesmo assim não der, aparece uma explicação clara do que houve, em vez de "cloudflared encerrou (código 1)".'
    ]
  },
  {
    version: '0.1.43',
    date: '2026-12-01',
    items: [
      'Caderno: os blocos de anotação da sessão saíram do painel lateral e agora ficam embaixo do texto da sessão, como cartões lado a lado (dá para recolher a faixa). Na mesa virtual, eles continuam no painel de apoio, em "Anotações da sessão".',
      'Caderno: o campo de data do bloco da sessão não fica mais cortado no painel lateral.'
    ]
  },
  {
    version: '0.1.42',
    date: '2026-11-30',
    items: [
      'Sessões agora moram no Caderno, e o menu Sessões saiu (era repetido). O modelo "Sessão planejada" (+ Bloco) cria uma sessão de verdade; as sessões que você já tinha entram sozinhas na pasta "Sessões", no topo do Caderno.',
      'No bloco da sessão, o texto são as anotações. O painel ao lado traz iniciar e encerrar a sessão, número, data, resumo para os jogadores, "oculta dos jogadores", encontros planejados (com Iniciar) e os blocos de anotação da sessão, que continuam aparecendo no painel de apoio. O aviso "sessão em andamento" do menu abre a sessão no Caderno.',
      'Painel: dois blocos lado a lado, Última sessão (número, data, duração e resumo) e Próxima sessão (a de menor número ainda não jogada, com Iniciar sessão, Convidar e Planejar). Durante o jogo, a Próxima vira Sessão ao vivo, com Encerrar. A premissa da campanha ficou numa faixa compacta, com "mais" para ler tudo.',
      'Sessões numeradas: uma sequência #1 #2 #3 mostra em qual sessão você está (jogadas com ✓, a próxima em destaque e a ao vivo pulsando), no Painel e no bloco da sessão no Caderno. Clique num número para abrir ou escolher aquela sessão. A árvore do Caderno também mostra o # de cada sessão, e o bloco ganhou a opção Já jogada.',
      'Caderno em tela estreita: o painel do bloco desce para baixo do texto, em vez de sumir.',
      'Tela cheia do Mestre: não aparece mais um segundo botão de sair; fica só o da barra de cima.'
    ]
  },
  {
    version: '0.1.41',
    date: '2026-11-29',
    items: [
      'Desempenho: com um clima ligado, a mesa inteira (mapa, tokens, névoa e luzes) era redesenhada a cada quadro. Agora o clima fica numa camada própria por cima do mapa, desenhada com menos pixels (a neblina, bem menos), e o mapa só é redesenhado quando algo muda.',
      'Jogadores também podem usar as esferas no próprio token: girar e mudar o tamanho direto no mapa. As esferas ficaram maiores e quase pretas, com borda clara, e cada uma tem um ícone próprio (girar, redimensionar e endireitar).',
      'Painel de apoio do Mestre: o botão de desanexar um bloco (virar janela flutuante) ganhou um ícone que mostra isso. A lingueta das cadeiras ficou vermelha.',
      'Jogador: a largura da coluna da ficha e do chat pode ser ajustada arrastando a borda dela (fica lembrada; duplo clique volta ao padrão).',
      'Ficha rápida do jogador: interagir (inspiração, dano, espaços de magia...) não volta mais a ficha para o topo, e o que estava aberto continua aberto.'
    ]
  },
  {
    version: '0.1.40',
    date: '2026-11-29',
    items: [
      'Climas da mesa refeitos. Chuva em três camadas de profundidade, com vento em rajadas, respingos no chão e um tom mais frio na cena. Chuva forte com raios de verdade (o raio ramificado desenhado, clarão duplo e escurecimento entre eles).',
      'Neve com flocos macios em camadas, balançando cada um no seu ritmo, rajadas de vento e geada nas bordas. Neblina em camadas de nuvens suaves que andam em direções diferentes e "respiram". Brasas que sobem brilhando com rastro, tremulam, esfriam do amarelo ao vermelho e soltam faíscas, com um brilho quente vindo de baixo.'
    ]
  },
  {
    version: '0.1.39',
    date: '2026-11-29',
    items: [
      'Temas dos dados refeitos com base nos estilos de dados mais vendidos: mesclados de duas cores (roxo e turquesa, vermelho e preto, verde e preto), perolados (celeste, violeta e rosa), salpicados (espaço e vulcão), translúcidos (esmeralda, rubi e ametista), metal (ouro velho e prata) e opacos (branco e preto). Também "Na sua cor" e "Mesclado na sua cor", com duas cores à sua escolha. Números grandes com contorno forte, para ler de longe. O menu (bolinha ao lado de "Escolha os dados") mostra cada tema desenhado de verdade, agrupado por estilo. Quem tinha escolhido um tema antigo passa para o mais parecido.',
      'Dados com física de verdade: quicam no chão, batem nas bordas da mesa e uns nos outros e param onde a física mandar, com o resultado do servidor na face de cima. Rolagens seguidas desviam dos dados que ainda estão na mesa.'
    ]
  },
  {
    version: '0.1.38',
    date: '2026-11-29',
    items: [
      'Caderno: o botão "+ Bloco" voltava cortado no topo da árvore; o "Como usar" foi para a barra de cima, ao lado de Texto, Quadro e Mapa.',
      'Caderno: os botões de formatação (link, negrito, título...) inseriam no começo do bloco quando o cursor não estava no texto. Agora usam a última posição do cursor (ou o fim do texto), e um link vazio [[]] não aparece mais na leitura nem estraga o título.',
      'Ficha rápida da mesa, aba Características: agora também separada por origem (Classe, Subclasse, Raça, Antecedente e Talentos), com filtros, cor e ícone de cada origem, o nível de cada característica e uma prévia do que ela faz.',
      'Malha de ícones: os ícones não andam mais aos saltinhos. Bem devagar, o navegador encaixava a camada no pixel inteiro; agora ela desliza entre os pixels, suave, inclusive a faixa do topo das janelas.',
      'Dados 3D: agora percorrem a mesa e giram na medida do caminho, rolando como de verdade, em vez de girar no lugar. Estilos novos: ricochete (batem na borda e voltam), queda que ainda desliza até parar e varrida (entram pelo alto num arco largo), além do arremesso e do rolar.',
      'Dados 3D com modelo novo: quinas arredondadas de verdade, números gravados, reflexos de ambiente (metal, verniz e vidro brilham como objetos reais) e texturas próprias.',
      'Skins de dados: clique na bolinha ao lado de "Escolha os dados" e escolha entre 16 temas (Clássico, Marfim, Obsidiana, Ouro velho, Aço, Cobre, Cristal, Gemas, Galáxia, Mármore, Madeira, Redemoinho, Brilha no escuro, Pedra rúnica, Brasa e Gelo). Clássico, Cristal, Gemas e Redemoinho usam a sua cor. Todos na mesa veem os seus dados com a sua skin, inclusive nos testes pedidos pelo Mestre.'
    ]
  },
  {
    version: '0.1.37',
    date: '2026-11-29',
    items: [
      'A malha de ícones das faixas ficou bem mais fluida (agora desliza sem engasgar, inclusive nas áreas grandes) e com os ícones bem mais juntos.',
      'Ficha rápida do jogador: a inspiração virou uma bolinha igual à dos espaços de magia, que acende em dourado com um clique (e apaga ao gastar). A foto do personagem virou a bolinha do token, igual à da mesa: clique nela para deixar o token sem cor de fundo (só a imagem) ou voltar a cor.',
      'Criar ficha, passo Atributos: a distribuição automática virou um cartão em destaque, que mostra a ordem dos atributos da classe e distribui os valores com um clique.',
      'Ficha, aba Características: agora separada por origem (Classe, Subclasse, Raça, Antecedente e Talentos), cada uma com cor e ícone, filtros no topo, busca, o nível de cada característica e uma prévia do que ela faz antes de abrir. Os usos que recarregam ficam num quadro próprio no alto.',
      'Tutoriais do Mestre e do jogador atualizados com as novidades: Caderno, grade e esferas do token, Regras, voz no canto, chamados, Chamar o Mestre, inspiração e a bolinha do token.',
      'Caderno e Encontros/Cenas ganharam um botão "Como usar": um tutorial que mostra cada parte de perto, o que dá para fazer e um roteiro de uso. Também há um no editor de cada encontro e no cenário (posições, névoa, paredes e grade).',
      'Dados 3D novos: quinas chanfradas, acabamento brilhante, números com contorno e sombra no chão que acompanha o quique. Cinco jeitos de rolar, sorteados a cada rolagem (arremesso, queda do alto, rolando pelo chão, espiral e chacoalho na mão). Várias rolagens ao mesmo tempo agora param em lugares diferentes da mesa, e a animação ficou mais leve.'
    ]
  },
  {
    version: '0.1.36',
    date: '2026-11-29',
    items: [
      'Mestre: ao selecionar um token aparecem 3 esferas cinza em volta dele (com um espaço da borda) para editar direto no mapa. A de cima gira (arraste em volta do token; de 15° em 15°, com Shift livre); a da direita muda o tamanho (arraste para fora ou para dentro; de ¼ em ¼ de quadrado, com Shift ajuste fino) e o token continua alinhado à grade; a da esquerda endireita (volta a rotação para 0°). Os jogadores veem a mudança na hora.',
      'Medir quadrado, ao lado do botão Mapa da Mesa Virtual: arraste de canto a canto sobre um quadrado da grade desenhada no mapa (ou um bloco de vários, dizendo quantos) e o mapa se ajusta para cada quadrado valer 1,5 m, inclusive onde a grade começa. A grade aparece por alguns segundos para conferir.',
      'Ímã: com ele ligado (botão do ímã, ao lado), os tokens se encaixam na grade ao soltar, para o Mestre e para os jogadores. Liga sozinho depois de medir. Os mesmos botões estão no cenário dos encontros e no editor de paredes do mapa (e o ímã vai junto quando o mapa ou o encontro vai para a mesa).',
      'Regras (menu Consulta): 6 seções novas. Estrutura do turno (iniciativa, surpresa, ação bônus, reação), Movimento especial (levantar, rastejar, escalar, nadar, passar por criaturas), Ataques (alcance, desvantagens, alvo invisível, ataque desarmado, nocautear), Conjurando magias (componentes, rituais, CD, áreas de efeito), Esconder-se e perceber, e Pontos de vida e cura (PV temporários).'
    ]
  },
  {
    version: '0.1.35',
    date: '2026-11-29',
    items: [
      'Atualização automática mais confiável: se a busca por versão nova falhar, o app agora avisa no canto da tela, com "Tentar de novo" e "Baixar no site", e tenta de novo sozinho a cada 10 minutos (antes o erro ficava escondido e a versão nova não chegava).',
      'Mestre: o botão de entrar na voz saiu da barra de cima e foi para o canto inferior esquerdo do menu, deixando mais espaço para as ferramentas da Mesa Virtual. Com o menu recolhido vira só o botão do microfone; na tela cheia a voz aparece no topo, à esquerda.',
      'Uma versão publicada com o app aberto também aparece, sem precisar fechar e abrir. O app guarda um registro das buscas (update.log na pasta de dados), para descobrir o motivo quando uma atualização não chegar.'
    ]
  },
  {
    version: '0.1.34',
    date: '2026-11-28',
    items: [
      'Caderno da campanha (menu Caderno): monte a campanha em blocos de texto com várias camadas, um bloco dentro do outro (Campanha → Arco → Capítulo → Cena...). A árvore à esquerda organiza tudo; arraste para mudar a ordem ou colocar um bloco dentro de outro.',
      'Texto em markdown com [[links]] entre blocos (e para NPCs, locais, personagens, sessões, encontros e folhetos), prévia ao passar o mouse, "Mencionado em", #etiquetas, tarefas que marcam com um clique, caixas de destaque (> [!segredo]), tabelas, imagens coladas direto e rolagens como 2d6+3. Ao digitar [[ aparecem sugestões; um link para um bloco que não existe cria o bloco ao clicar.',
      'Quadro: os blocos de dentro viram cartões num quadro infinito. Arraste, redimensione, ligue com setas (com texto), reúna em grupos e entre num cartão para ver o quadro da camada de dentro.',
      'Mapa: o grafo de todos os blocos e ligações. Modelos prontos para arco, capítulo, cena, facção, personagem, local, mistério e item. O caderno vai junto no backup da campanha.',
      'Chamar o Mestre: botão da mão na barra de cima do jogador. Quem chama entra numa fila (chamar de novo não perde o lugar) e vê a sua posição; o botão fica verde quando é o próximo. O Mestre recebe um aviso com som em qualquer menu, com a fila em ordem: "Atender" tira o primeiro e avisa o jogador, e dá para atender fora da ordem, tirar alguém ou limpar a fila.'
    ]
  },
  {
    version: '0.1.33',
    date: '2026-11-28',
    items: [
      'A malha de ícones da tela de entrada agora aparece em outros lugares: no destaque da campanha no Início do jogador, no cabeçalho do Subir de nível, nas telas vazias ("O Mestre ainda não abriu uma campanha", ficha rápida sem personagem e as boas-vindas do Mestre).',
      'Folhetos entregues, pedidos de teste e a primeira tela do tutorial ganharam uma faixa de ícones bem juntos no topo, que desliza devagar. O aviso "É o seu turno!" também.'
    ]
  },
  {
    version: '0.1.32',
    date: '2026-11-28',
    items: [
      'Lugares (jogador): ao abrir um lugar, a imagem aparece com a descrição direto ao lado. As miniaturas (ou as setas do teclado) trocam a imagem, e clicar nela abre em tamanho real.',
      'Tutorial do jogador agora passeia por dentro da mesa: o mapa, Área e Desenho, a iniciativa, a ficha (vida, abas e atalhos), os dados, o chat e os botões do topo. Quem já tinha visto o tutorial antigo vê o novo uma vez.',
      'Removido o sistema de alvos (botão Alvo, atalho T, miras no mapa e os botões de dano no chat).'
    ]
  },
  {
    version: '0.1.31',
    date: '2026-11-28',
    items: [
      'Subir de nível: ao aumentar o nível na ficha (ou no botão "Subir de nível"), abre um assistente que mostra tudo o que o personagem ganha: PV (média ou rolar o dado), bônus de proficiência, características novas, subclasse, incremento de atributo ou talento, espaços de magia, truques e recursos.',
      'Multiclasse: no mesmo assistente, escolha outra classe. Ele confere os pré-requisitos de atributo, mostra as proficiências que você recebe e calcula PV, dados de vida e espaços de magia combinados. A ficha mostra "Mago 4 / Guerreiro 1".',
      'Baixar o nível na ficha desfaz o último nível ganho.'
    ]
  },
  {
    version: '0.1.29',
    date: '2026-11-28',
    items: [
      'Blocos do painel de apoio podem ser desanexados: o botão no cabeçalho do bloco vira uma janela flutuante que você arrasta pela barra de título e redimensiona pelo canto. O botão "Anexar de volta" devolve o bloco ao painel. As janelas voltam no mesmo lugar quando o app abre.'
    ]
  },
  {
    version: '0.1.28',
    date: '2026-11-28',
    items: [
      'Áreas de efeito na mesa (Mestre e jogadores): círculo, cone, linha e cubo em metros. Os tokens dentro da área ganham um anel. Clique no × da área para tirar.',
      'Desenho na mesa: lápis, linha, retângulo, círculo, texto e borracha, com cores e espessuras. Todos veem; cada um apaga os seus e o Mestre apaga tudo.',
      'Alvos: botão Alvo (ou T com o mouse sobre o token) marca os alvos, com uma mira na cor de quem marcou. As rolagens levam os alvos: no chat do Mestre aparece a CA, se acertou, e os botões Dano, ½ e Cura que aplicam direto.',
      'Pedir teste: o Mestre pede uma perícia, atributo ou resistência (com CD, secreto ou não, para todos ou alguns). O jogador recebe uma janela com o bônus da ficha e rola com ou sem vantagem; os resultados chegam numa lista com passou/falhou.',
      'Folhetos: cartas, pistas e imagens que o Mestre entrega a todos ou a alguns personagens. Aparecem na hora e ficam guardados na página inicial do jogador.',
      'Backup da campanha: Exportar backup salva tudo num arquivo .ddesk (com mapas e imagens); Importar backup traz como uma cópia, sem sobrescrever nada.',
      'Importar fichas do Foundry VTT (ator dnd5e), do D&D Beyond (JSON do personagem) ou de outro Dungeon Desk; exportar a ficha pelo botão no cabeçalho.',
      'Celular: na mesa, o mapa ocupa a tela toda, a ficha e o chat sobem de baixo (barra Mapa / Ficha / Chat) e dois dedos dão zoom e movem o mapa.',
      'Tutorial guiado no primeiro uso, para o Mestre e para os jogadores (dá para rever em Configurações › Novidades).',
      'Luz colorida (fogo, azul, verde, roxa...) com opção de tremular, e clima na cena: chuva, chuva forte, neve, neblina e brasas.',
      'Mapas e tokens animados: envie um vídeo WEBM ou MP4 (ou GIF) como mapa ou imagem do token e ele roda em loop na mesa.'
    ]
  },
  {
    version: '0.1.27',
    date: '2026-11-22',
    items: [
      'Névoa dinâmica: corrigido o erro em que a visão mudava conforme o quadrado do token, mesmo numa sala fechada (parte da sala sumia ou um "corte" atravessava a sala). Os cantos das paredes eram descartados por engano ao otimizar a visão.',
      'Luz vazando pelas paredes em feixes e triângulos: as paredes agora se sobrepõem um pouco nas pontas, e pontas soltas e portas que não encostavam na parede são ligadas automaticamente (ao detectar, ao salvar e ao mandar o mapa para a mesa).',
      'Depois de atualizar, use "Zerar" na área explorada para apagar os vazamentos antigos que ficaram gravados.'
    ]
  },
  {
    version: '0.1.26',
    date: '2026-11-22',
    items: [
      'Editor de paredes: nova ferramenta Medir. Arraste de canto a canto por cima de um quadrado da grade do mapa (ou de um bloco de vários, dizendo quantos na largura e na altura) e a malha inteira se ajusta, inclusive o ponto onde ela começa. Substitui o "Achar grade" automático, que errava muito.',
      'Mapas com grade que não é perfeitamente quadrada (imagem um pouco esticada) agora ficam certos: a largura e a altura do quadrado são medidas separadamente, e a mesa desenha o mapa com essa proporção.',
      'Opção "vale 1,5 m / 3 m" para mapas em que cada quadrado vale 10 pés: na mesa, cada quadrado do mapa vira dois quadrados de token.',
      'Na mesa, a ferramenta de parede encaixa nos cantos da grade medida do mapa.'
    ]
  },
  {
    version: '0.1.25',
    date: '2026-11-22',
    items: [
      'Névoa dinâmica muito mais leve: o cálculo da visão ficou cerca de 7 vezes mais rápido com um token andando, e quase não custa nada quando nada muda. Conferir se os tokens estão à vista ficou mais de 100 vezes mais rápido.',
      'A varinha mágica e a detecção automática geram contornos bem mais simples (cerca de metade das paredes), emendando trechos alinhados.',
      'Ao mandar um mapa para a mesa ou iniciar um encontro, as paredes alinhadas são emendadas automaticamente (sem mudar o desenho).',
      'Mesa virtual: Tokens e Escala viraram controles deslizantes que já mostram o resultado enquanto você arrasta. Tokens muda só o tamanho dos tokens (eles continuam no mesmo lugar e as paredes não saem do lugar); Escala aumenta ou diminui o mapa, e as paredes e os tokens acompanham.'
    ]
  },
  {
    version: '0.1.24',
    date: '2026-11-22',
    items: [
      'Tudo da névoa fica no botão Névoa da mesa virtual, com duas abas: Pincel e Visão e paredes (o botão Visão saiu).',
      'Mapas de combate com paredes: em Locais › Mapas de combate, cada mapa tem o botão Paredes. As paredes, portas, luzes e o escuro ficam guardados no mapa e vão junto para a mesa e para os encontros que usam esse mapa.',
      'Detecção de paredes numa imagem comum: "Detectar automaticamente" acha as salas fechadas sozinho, e a Varinha preenche a sala/caverna onde você clicar e transforma a borda em parede (Shift+clique tira). Portas vermelhas desenhadas no mapa viram portas. Funciona melhor em mapas com paredes escuras e grossas; em mapas desenhados à mão, use a varinha e ajuste com as ferramentas.',
      'O editor de paredes acha a grade desenhada no mapa (tamanho do quadrado) e escolhe sozinho o contraste das paredes; dá para ajustar os dois.',
      'Importar Universal VTT também nos mapas de combate (Enviar mapas), incluindo o novo formato UVTT v2 (.uvtt2z): curvas, portas trancadas, portas secretas (entram como parede), paredes de um lado só e luzes.'
    ]
  },
  {
    version: '0.1.23',
    date: '2026-11-22',
    items: [
      'Névoa dinâmica (botão Visão na mesa virtual): cada jogador só vê o que o próprio token enxerga, e as paredes bloqueiam a visão. Tokens fora da vista somem para ele.',
      'Ferramentas de parede: Parede (clique ponto a ponto, encaixa na grade; Ctrl solta), Porta, Janela (deixa ver, não deixa passar), Parede de um lado só, Sala (pinte os quadrados e as paredes surgem em volta), Vão (abre um trecho numa parede) e Apagar. Ctrl+Z desfaz; botão direito na parede muda o tipo, tranca a porta ou troca o lado.',
      'Portas: duplo clique no ícone abre e fecha. Jogadores abrem as portas que estão vendo (as trancadas, só o Mestre).',
      'Os tokens não atravessam paredes nem portas fechadas (o Mestre atravessa, se quiser).',
      'Área explorada: o que o grupo já viu continua aparecendo, mais escuro, até o Mestre zerar.',
      'Cenário escuro: sem luz ninguém enxerga. Tokens podem ter luz (vela, tocha, lampião, lanterna, magia de luz, luz do dia ou valores livres) e visão no escuro, que mostra o mapa em tons de cinza. Botão direito no mapa › Pôr uma luz aqui.',
      'Visão de cada token: alcance, visão no escuro, visão em cone (segue a rotação) e "compartilhar com todos". Personagens dos jogadores já enxergam por padrão; o jogador ajusta a luz e a visão do próprio token.',
      '"Ver como os jogadores": o Mestre confere na tela dele como o grupo está vendo.',
      'Importar mapas Universal VTT (.uvtt, .dd2vtt do Dungeondraft, .df2vtt): a imagem, as paredes, as portas e as luzes já vêm prontas.',
      'Tokens visíveis só para alguns: botão direito no token › Visível só para... e escolha os personagens que enxergam.',
      'Editor de cenário dos encontros: novo modo Paredes (parede, porta, janela, apagar) e opção de cenário escuro; ao iniciar o encontro, as paredes vão para a mesa e a névoa dinâmica liga.'
    ]
  },
  {
    version: '0.1.22',
    date: '2026-11-21',
    items: [
      'Novo subtítulo na tela de entrada do jogador: "Entre em masmorras, role dados e mate dragões."',
      'Som mais limpo: o som dos dados ficou mais baixo, várias rolagens ao mesmo tempo tocam um som só, e os dados e a voz ganharam um limitador que segura os picos que estouravam.',
      'Novo botão de silenciar o som dos dados no chat, ao lado da cor dos dados (vale só para o seu aparelho).'
    ]
  },
  {
    version: '0.1.21',
    date: '2026-11-21',
    items: [
      'Fundo da tela de entrada do jogador: a malha de ícones agora desliza devagar na diagonal, sem emendas, e os ícones ficam espalhados por igual (nada grudado nem buracos), sem dois iguais lado a lado.'
    ]
  },
  {
    version: '0.1.20',
    date: '2026-11-21',
    items: [
      'Tela de entrada do jogador com novo fundo: uma malha de ícones de RPG (dados, grimórios, pergaminhos, armas, escudo, chapéu de mago, baú, mapa do tesouro...) flutuando bem devagar, no lugar do quadriculado. Ícones de game-icons.net (CC BY 3.0).'
    ]
  },
  {
    version: '0.1.19',
    date: '2026-11-21',
    items: [
      'Ao confirmar a troca de cenário (iniciar um encontro carregando o mapa na mesa), a lista de combate é limpa: ficam só as criaturas da nova cena e os personagens dos jogadores, e o combate volta para a rodada 1.',
      'Anotações da sessão: botão de confirmado em cada bloco, ao lado da lixeira. Ao confirmar, a lingueta fica vermelha, o bloco fecha e o próximo abre, mostrando a progressão da sessão.',
      'Ao encerrar a sessão, o chat também é limpo para todos.'
    ]
  },
  {
    version: '0.1.18',
    date: '2026-11-21',
    items: [
      'Todas as criaturas do bestiário já vêm com um ícone de token (lobo, dragão, esqueleto, goblin...), escolhido pelo nome ou pelo tipo da criatura. Ícones de game-icons.net (CC BY 3.0).',
      'Bestiário › Importar imagens: escolha várias imagens suas e o app liga cada uma à criatura pelo nome do arquivo (em português ou em inglês, ex.: "Owlbear.png", "Adult Red Dragon.webp"). Elas viram o token e a imagem da ficha e ficam só no seu computador.',
      'Na ficha de cada criatura do livro, "Imagem do token" troca a imagem dela e "Usar ícone" volta ao ícone padrão.',
      'Ficha do jogador: as habilidades de classe recarregáveis (Fúria, Surto de Ação, Canalizar Divindade, Pontos de Chi, Forma Selvagem...) viraram contadores, com a quantidade certa para o nível (ex.: Surto de Ação 1 no 2º nível de guerreiro e 2 no 17º).',
      'Novo botão Descanso na ficha: curto (gasta dados de vida para recuperar PV e recupera as habilidades de descanso curto), longo (PV cheios, todas as habilidades e espaços de magia, metade dos dados de vida) e completo (igual ao longo, com todos os dados de vida).'
    ]
  },
  {
    version: '0.1.17',
    date: '2026-11-21',
    items: [
      'Sessões: nova aba "Blocos de anotação" na criação/edição da sessão, para pequenos blocos (NPCs da cena, pistas, falas, loot...).',
      'Novo bloco no painel de apoio, "Anotações da sessão", com duas versões: Anotações livres (uma caixa de texto em branco) ou Sessão (os blocos de anotação da sessão escolhida, editáveis durante o jogo).',
      'O painel de apoio não tem mais os blocos Itens mágicos e Conversor de unidades; o conversor agora fica no menu lateral, em Consulta › Conversor.'
    ]
  },
  {
    version: '0.1.16',
    date: '2026-11-20',
    items: [
      'Editor de encontro: botão de olho em cada criatura para deixá-la visível ou oculta para os jogadores; as ocultas entram escondidas na mesa e no combate ao iniciar o encontro (e aparecem translúcidas no editor de cenário).',
      'A caixa de quantidade das criaturas não tem mais as setinhas; use os botões − e +.',
      'Locais em duas categorias: Locais da campanha (os jogadores veem na página principal, com imagens e descrição) e Mapas de combate (só o Mestre; usados nos encontros).',
      'Ao escolher o mapa de um encontro, aparecem os mapas de combate, com a opção de enviar um mapa novo ali mesmo ou usar uma imagem de um local. Locais antigos podem ser movidos de categoria pelo botão "Mover" na edição.'
    ]
  },
  {
    version: '0.1.15',
    date: '2026-11-20',
    items: [
      'Editor de encontro mais claro: criaturas com imagem e botões de mais/menos, barra de dificuldade com os níveis marcados e o cenário num painel próprio com o botão "Posicionar tokens".',
      'Editor de cenário com a lista de tokens do encontro ao lado: "+ Criatura" adiciona do bestiário e o botão de alfinete posiciona com um clique no mapa (um por um ou todos de uma vez). Esc cancela o posicionamento.',
      'Menu lateral: Regras e Tabelas foram para um grupo próprio, "Consulta".',
      'Na seleção de fichas do painel de apoio, os nomes dos grupos (Personagens, NPCs, Monstros) aparecem em branco.'
    ]
  },
  {
    version: '0.1.14',
    date: '2026-11-19',
    items: [
      'Corrigido de vez: depois de encolher um bloco do painel de apoio e fechar outros, o que sobrava ficava pequeno, com um vazio embaixo que não dava para aumentar. Agora os blocos sempre preenchem a coluna inteira.'
    ]
  },
  {
    version: '0.1.13',
    date: '2026-11-19',
    items: [
      'Corrigido: os blocos do painel de apoio podiam passar do fim da tela e deixar de aumentar depois de encolher ou fechar um bloco. Agora o conteúdo rola dentro do bloco.',
      'Novo "Adicionar bloco" no rodapé de cada coluna; um espaço vazio já mostra a lista do que dá para colocar nele.',
      'Tela cheia mostra a barra de ferramentas da mesa no topo (mapa, névoa, tokens), com o botão de sair.',
      'Botão Token: crie um token em branco, de um monstro do bestiário (com imagem, PV e CA, e opção de pôr no combate) ou de um NPC; depois é só clicar no mapa onde ele vai aparecer.',
      'Botão Tokens do grupo: escolha quais personagens da campanha colocar e clique no mapa para escolher o lugar (quem já está na mesa é movido).'
    ]
  },
  {
    version: '0.1.12',
    date: '2026-11-18',
    items: [
      'Role direto das fichas: nas fichas de monstros, NPCs e personagens, clique no bônus de ataque (ex.: +15) para rolar o acerto e no dano (ex.: 4d6+8) para rolar o dano.',
      'Atributos, salvaguardas, perícias, iniciativa e pontos de vida também são clicáveis. Shift+clique rola oculto; Ctrl+clique com vantagem; Alt+clique com desvantagem.',
      'Novo assistente de criação de personagem, passo a passo: Classe, Raça, Antecedente, Atributos, Perícias, Magias, Detalhes e Resumo, com cartões explicativos e as pendências de cada etapa.',
      'No passo Atributos, o botão "Sugerir valores" distribui os números de acordo com a classe. A ficha completa continua disponível, e o botão Assistente reabre o passo a passo a qualquer momento.',
      'Áudio por token remodelado: a voz de cada um sai do próprio token, com direção (esquerda, direita, frente, trás), fica mais baixa e abafada com a distância e some além do alcance.',
      'Novas opções do áudio por token: quanto abafar com a distância e se tokens em andares diferentes se ouvem abafado ou não se ouvem. O anel no mapa mostra até onde a voz chega (o Mestre vê o do token selecionado).',
      'Painel de apoio com quantos blocos você quiser em cada coluna (de 1 a 6): use "+ Bloco" no rodapé da coluna e o × do bloco para removê-lo; o botão de setas troca o conteúdo.',
      'Projeção da arte dos tokens: segure o clique num token para mostrar a imagem dele em tela grande. O Mestre projeta para todos os jogadores (e fecha para todos); o jogador vê só para ele.'
    ]
  },
  {
    version: '0.1.11',
    date: '2026-11-18',
    items: [
      'Novos blocos no painel de apoio: Iniciativa (ordem, rodada, turno, PV, CA e condições, com anterior/próximo) e Névoa de guerra (o pincel completo, sem painel flutuante sobre o mapa).',
      'A lista de iniciativa flutuante do Mestre na tela cheia saiu; use o bloco Iniciativa (os jogadores continuam com a deles).',
      'Mixer de sons de fundo mais compacto: uma linha por som, com tocar/parar e volume.'
    ]
  },
  {
    version: '0.1.10',
    date: '2026-11-18',
    items: [
      'Nova barra de música no estilo player: música à esquerda, controles e progresso no centro, volume à direita.',
      'Sons de fundo ganharam um mixer próprio, longe do player: adicione o bloco "Sons de fundo (mixer)" no painel de apoio, com um quadro por som, volume e botão de parar.',
      'Menu Sons sem categorias: as abas agora são Todos, Músicas e Sons de fundo.',
      'Personagens e NPCs podem ter token com fundo transparente; NPCs ganharam imagem, cor do token e o botão "Pôr na mesa".',
      'Fichas de monstro com imagem: aparece na ficha e vira o token quando a criatura vai para a mesa.'
    ]
  },
  {
    version: '0.1.9',
    date: '2026-11-18',
    items: [
      'Névoa de guerra com cara de neblina de verdade e novo pincel Esfumaçado, de bordas irregulares (cada passada adiciona ou tira um pouco).',
      'Pincel da névoa com mais ferramentas: redondo, quadrado, retângulo e laço; borda suave; desfazer (Ctrl+Z); tamanho com [ e ]; Q alterna revelar/ocultar; opacidade da névoa na sua tela.',
      'O editor de cenário dos encontros usa o mesmo painel de névoa da mesa virtual; segure Ctrl e arraste para mover o mapa (Ctrl + roda dá zoom).',
      'Tokens com fundo transparente: mostra só a imagem (ideal para PNG recortado), sem o círculo colorido.',
      'Escolha de cor com paleta clicável e opção de cor livre nos tokens, personagens e botões de som.',
      'Barra de música reorganizada: a música e os sons de fundo ficam em blocos separados, e os botões aparecem agrupados.'
    ]
  },
  {
    version: '0.1.8',
    date: '2026-11-18',
    items: [
      'Mesa virtual: arraste no espaço vazio para selecionar vários tokens e movê-los juntos (Ctrl+clique soma; Delete apaga; Esc limpa). O mapa agora se move arrastando com o botão direito ou o do meio.',
      'Botão direito com vários tokens selecionados: ocultar, travar, duplicar, mudar de camada, pôr no combate ou excluir todos de uma vez.',
      'Mini painel sob o token com a barra de vida e a CA; o Mestre aplica dano e cura direto por ele.',
      'A 2ª coluna do painel de apoio pode ficar do lado esquerdo (botão com setas abaixo da lingueta cinza).',
      'Fichas de monstro no painel de apoio: crie um monstro novo ou edite (ou crie uma variante) direto da ficha aberta.',
      'Sessões: escolha quais encontros e combates estão planejados e inicie cada um pela sessão.',
      'Botão Iniciar/Encerrar sessão; ao encerrar, todos os jogadores saem da mesa virtual e da voz, as cadeiras ficam livres e a música para.'
    ]
  },
  {
    version: '0.1.7',
    date: '2026-11-18',
    items: [
      'Menu Sons: organize os botões de música em categorias, com cor, atalho e várias músicas em cada um.',
      'Playlists dentro do app: um botão pode ter várias músicas (vídeos ou playlists do YouTube) que tocam em sequência.',
      'Adicione músicas a botões já criados pelo menu Sons ou pelo botão direito na barra de som.',
      'Tocar junto: marque um botão como camada (chuva, taverna, fogueira) para tocar ao mesmo tempo que a música principal, com volume próprio.',
      'Tokens personalizáveis: botão direito > Personalizar para marcar condições com ícones, anéis de status coloridos, aura, tamanho, rotação, barra de vida e esconder o nome.',
      'Condições do token e do combate andam juntas; o jogador pode marcar condições e anéis no próprio token.',
      'Tokens: duplicar (com numeração automática), travar no lugar e trazer para frente ou enviar para trás.',
      'Botão de Configurações no canto inferior esquerdo.',
      'Escolha qual microfone o app usa e ligue ou desligue a supressão de ruído, o cancelamento de eco e o ganho automático.',
      'Opção para silenciar o som da rolagem de dados.',
      'Atalhos de teclado para tocar botões de som, pausar e parar a música.',
      'Estas notas de atualização, mostradas sempre que uma versão nova for instalada.'
    ]
  },
  {
    version: '0.1.6',
    date: '2026-11-17',
    items: ['Névoa de guerra: pinte a névoa no cenário do encontro e revele as áreas aos jogadores durante a sessão.']
  },
  {
    version: '0.1.5',
    date: '2026-11-17',
    items: ['A segunda coluna do painel de apoio abre e fecha por uma lingueta cinza.', 'Corrigida a coluna original que sumia com a segunda fechada.']
  },
  {
    version: '0.1.4',
    date: '2026-11-17',
    items: ['Segunda coluna no painel de apoio, com mais 3 blocos.']
  },
  {
    version: '0.1.3',
    date: '2026-11-17',
    items: [
      'Corrigida a troca entre playlists na barra de som.',
      'Várias fichas no mesmo bloco do painel de apoio, com rolagem lateral.',
      'Vários mapas na mesa virtual como camadas (andares), que podem ser escondidos.'
    ]
  },
  {
    version: '0.1.2',
    date: '2026-11-17',
    items: ['O app agora se chama Dungeon Desk, com ícone novo.', 'Atualização automática pelo GitHub ao abrir o app.']
  }
];

// compara versões "1.2.3"
export function cmpVersion(a, b) {
  const pa = String(a || '0').split('.').map(Number);
  const pb = String(b || '0').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
