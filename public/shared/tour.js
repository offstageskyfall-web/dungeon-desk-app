// Tutorial guiado: destaca uma parte da tela por vez, com uma explicação curta (Próximo / Voltar / Pular).
// steps: [{ sel, title, text }] — passos cujo elemento não está na tela são pulados.
// before(step): chamado antes de cada passo (ex.: trocar de aba para mostrar a parte certa da tela).
// when: só mostra o passo com essa marca (flags: 'touch' = tela de toque, 'mouse', 'noChar', 'hasChar'...).
// textT/htmlT: texto do passo em telas de toque (tocar em vez de clicar, abas do celular).
import { esc, icon } from './util.js';

const KEY = 'mdm.tour.';
export const tourDone = (name) => {
  try {
    return localStorage.getItem(KEY + name) === '1';
  } catch {
    return true;
  }
};
const markDone = (name) => {
  try {
    localStorage.setItem(KEY + name, '1');
  } catch {}
};

// host: onde o tour é desenhado (padrão: body). Para um tour dentro de uma janela (<dialog> aberta com showModal),
// passe a própria janela: o que fica fora dela não aparece por cima.
export function startTour(name, steps, { onEnd, before, host = null, flags = [] } = {}) {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const fl = new Set([...flags, touch ? 'touch' : 'mouse']);
  const shown = (s) => {
    if (!s.sel) return true;
    const el = document.querySelector(s.sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  // elementos que nem existem saem da conta; os escondidos são pulados na hora (podem aparecer depois do before)
  // passos de outra tela (view) só são conferidos depois de abri-la
  const list = steps.filter((s) => (!s.when || fl.has(s.when)) && (!s.sel || s.view || document.querySelector(s.sel)));
  if (!list.length) return;
  let i = 0;
  let busy = false;
  let over = false;
  const root = document.createElement('div');
  root.className = 'tour';
  root.innerHTML = '<div class="tour-hole"></div><div class="tour-tip" role="dialog"></div>';
  (host || document.body).appendChild(root);
  const hole = root.querySelector('.tour-hole');
  const tip = root.querySelector('.tour-tip');
  const end = () => {
    if (over) return;
    over = true;
    markDone(name);
    window.removeEventListener('resize', place);
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    if (onEnd) onEnd();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      end();
    } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      go(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      go(-1);
    }
  };
  function place() {
    const s = list[i];
    const el = s.sel ? document.querySelector(s.sel) : null;
    const pad = 6;
    tip.classList.remove('mesh-frame');
    if (el) {
      const r = el.getBoundingClientRect();
      Object.assign(hole.style, { display: 'block', left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
      // balão: à direita do elemento se couber, senão embaixo, senão em cima
      const tw = Math.min(320, window.innerWidth - 24);
      tip.style.width = tw + 'px';
      const th = tip.offsetHeight || 160;
      let x = r.right + 14;
      let y = r.top;
      if (x + tw > window.innerWidth - 12) {
        x = Math.min(Math.max(12, r.left), window.innerWidth - tw - 12);
        y = r.bottom + 14;
        if (y + th > window.innerHeight - 12) y = Math.max(12, r.top - th - 14);
      }
      y = Math.max(12, Math.min(y, window.innerHeight - th - 12));
      Object.assign(tip.style, { left: x + 'px', top: y + 'px', transform: 'none' });
    } else {
      hole.style.display = 'none';
      tip.classList.add('mesh-frame');
      Object.assign(tip.style, { left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: Math.min(380, window.innerWidth - 24) + 'px' });
    }
  }
  function draw() {
    const s = list[i];
    const body = (touch && (s.htmlT || (s.textT && esc(s.textT)))) || s.html || esc(s.text);
    tip.innerHTML = `<div class="tour-step">${i + 1} de ${list.length}</div><h4>${esc(s.title)}</h4><p>${body}</p>
      <div class="tour-btns"><button type="button" class="btn small ghost" data-t="skip">Pular tutorial</button><span class="spacer"></span>${i ? `<button type="button" class="btn small" data-t="back">${icon('chevron-left', 'sm')} Voltar</button>` : ''}<button type="button" class="btn small primary" data-t="next">${i === list.length - 1 ? 'Começar!' : 'Próximo'} ${i === list.length - 1 ? '' : icon('chevron-right', 'sm')}</button></div>`;
    tip.querySelector('[data-t=skip]').onclick = end;
    tip.querySelector('[data-t=next]').onclick = () => go(1);
    const bk = tip.querySelector('[data-t=back]');
    if (bk) bk.onclick = () => go(-1);
    place();
    requestAnimationFrame(place);
  }
  async function show(idx, d) {
    if (busy) return;
    busy = true;
    try {
      while (idx >= 0 && idx < list.length && !over) {
        const s = list[idx];
        if (before) await before(s);
        if (shown(s)) {
          i = idx;
          draw();
          return;
        }
        // passo que não apareceu sai da lista: a contagem "N de M" segue sem pular números
        list.splice(idx, 1);
        if (d < 0) idx--;
      }
      if (idx >= list.length) end();
    } finally {
      busy = false;
    }
  }
  const go = (d) => show(i + d, d);
  root.addEventListener('pointerdown', (e) => {
    if (!tip.contains(e.target)) e.stopPropagation();
  });
  window.addEventListener('resize', place);
  document.addEventListener('keydown', onKey, true);
  show(0, 1);
}

// ---------- roteiros ----------
export const GM_TOUR = [
  { title: 'Bem-vindo ao Dungeon Desk!', text: 'Um passeio rápido: onde preparar a campanha, como funciona a mesa virtual por dentro e como chamar os jogadores. Leva uns dois minutos.' },
  { sel: '.camp-pick', title: 'Campanhas', text: 'Escolha ou crie a campanha aqui. Tudo o que você preparar fica dentro dela.' },
  { sel: 'a[data-view="notebook"]', title: 'Caderno', html: 'Monte a campanha em blocos (arco, capítulo, cena) ligados com <b>[[links]]</b>. As sessões de jogo também ficam aqui. Lá dentro há um <b>Como usar</b>.' },
  { sel: 'a[data-view="characters"]', title: 'Personagens', text: 'As fichas do grupo: crie passo a passo ou importe do Foundry e do D&D Beyond. Os jogadores também montam e sobem de nível as fichas deles.' },
  { sel: 'a[data-view="locations"]', title: 'Locais e mapas', html: 'Lugares da campanha e mapas de combate com paredes, portas e luzes. <b>Mostrar</b> abre uma imagem na tela dos jogadores.' },
  { sel: 'a[data-view="encounters"]', title: 'Encontros', text: 'Monte o combate com mapa e criaturas, já posicionados. Na sessão, um clique carrega tudo na mesa e abre a iniciativa.' },
  { view: 'table', sel: '#map', title: 'A mesa virtual', html: 'Arraste uma imagem do computador para cá para virar mapa ou token. O <b>botão direito</b> no mapa põe tokens, luzes e <b>sons ambiente</b>, que ficam mais altos perto de cada token.' },
  { view: 'table', sel: '#tableTools', title: 'Menu da mesa', html: 'Todas as ferramentas ficam aqui: passe o mouse para ver o nome e a tecla de cada uma. <b>Atalhos</b> lista todas as teclas.' },
  { view: 'table', sel: '#addParty', title: 'Tokens do grupo', text: 'Escolha os personagens da campanha e clique no mapa onde o grupo começa. Cada jogador passa a mover o próprio token.' },
  { view: 'table', sel: '#fogBtn', title: 'Visão e luz', html: 'Paredes, portas, escuridão, luzes e <b>clima</b> (chuva, neve, brasas...). Com a visão ligada, cada jogador só vê o que o token dele enxerga.' },
  { view: 'table', sel: '#gridMeasure', title: 'Grade', html: '<b>Medir quadrado</b>: arraste sobre um quadrado desenhado no mapa e cada um passa a valer 1,5 m. O <b>Ímã</b>, logo abaixo, encaixa os tokens ao soltar.' },
  { view: 'table', sel: '#fsBtn', title: 'Tela cheia', html: 'Deixa só o mapa, para jogar sem distrações. A tecla <b>Z</b> entra e sai.' },
  { view: 'table', sel: '#right', title: 'Painel de apoio', text: 'Blocos que você escolhe para consultar sem sair da mesa: fichas, iniciativa, chat e rolagens, regras, anotações, sons e encontros.' },
  { sel: 'a[data-view="sounds"]', title: 'Sons', text: 'Músicas e sons de fundo tocados para toda a mesa ao mesmo tempo.' },
  { sel: 'a[data-view="rules"]', title: 'Consulta', text: 'Regras, Tabelas, Bestiário, Magias e Itens mágicos, com busca. Bom para tirar uma dúvida no meio do combate.' },
  { sel: '#shareBtn', title: 'Convidar jogadores', text: 'Gera o link da mesa. Os jogadores entram pelo navegador, no computador, no tablet ou no celular, sem instalar nada.' },
  { sel: '#gmVoiceDock', title: 'Voz e câmeras', html: 'Entre na voz da mesa por aqui. O botão da <b>câmera</b> liga o seu vídeo; quem está sem câmera aparece com a imagem do personagem.' },
  { title: 'Chamados dos jogadores', html: 'Quando um jogador aperta <b>Chamar o Mestre</b>, aparece no topo uma <b>fila de chamados</b> com um som, em qualquer tela. <b>Atender</b> avisa o jogador.' },
  { sel: '#setBtn', title: 'Configurações', html: 'Microfone, atalhos, <b>backups</b> (automáticos e na nuvem, pelo Google Drive), novidades e o botão para rever este tutorial. Boa sessão!' }
];
// view: aba do jogador que precisa estar aberta; mt: painel no celular (map, sheet ou chat)
export const PLAYER_TOUR = [
  { title: 'Bem-vindo à mesa!', text: 'Um passeio rápido: primeiro as abas do topo, depois a mesa por dentro, com o mapa, a sua ficha, os dados e a voz.' },
  { sel: '.pnav [data-go="home"]', title: 'Início', text: 'A campanha, o grupo, as sessões, os lugares e os folhetos que o Mestre te entregar.' },
  { when: 'noChar', sel: '.pnav [data-go="sheet"]', title: 'Crie o seu personagem', html: 'Você ainda não tem personagem. Comece por aqui: <b>Minha ficha</b> monta o personagem passo a passo, ou importa do Foundry e do D&D Beyond.' },
  { when: 'hasChar', sel: '.pnav [data-go="sheet"]', title: 'Minha ficha', html: 'A ficha completa. É aqui que você <b>sobe de nível</b>: o app mostra o que muda e pede só as escolhas novas.' },
  { sel: '.pnav [data-go="table"]', title: 'Mesa', text: 'Onde o jogo acontece. Vamos entrar e ver o que tem lá dentro.' },
  { view: 'table', mt: 'map', sel: '#map', title: 'O mapa', html: '<b>Arraste</b> seu token para andar (ou use <b>WASD</b>), a <b>roda do mouse</b> dá zoom e o <b>duplo clique</b> faz um sinal que todos veem.', htmlT: '<b>Arraste</b> seu token para andar. <b>Dois dedos</b> movem o mapa e dão zoom, e o <b>toque duplo</b> faz um sinal que todos veem.' },
  { view: 'table', mt: 'map', sel: '.mt-bar', title: 'Área, Desenho e Régua', text: 'Área marca o alcance de uma magia e destaca quem está dentro. Desenho rabisca no mapa para todos verem. Régua mede a distância com paradas.', textT: 'No botão da régua ficam Área (alcance de magias), Desenho (rabiscar no mapa) e Régua (medir a distância com paradas).' },
  { view: 'table', mt: 'map', sel: '#initStrip', title: 'Iniciativa', text: 'Em combate, a ordem dos turnos aparece aqui. Na sua vez, o aviso "É o seu turno!" surge no mapa.' },
  { when: 'hasChar', view: 'table', mt: 'sheet', sel: '#quickSheet', title: 'Sua ficha na mesa', text: 'A ficha fica ao lado do mapa. Clique em qualquer número (ataque, atributo, perícia ou resistência) para rolar no chat.', textT: 'Na aba Ficha, embaixo, fica a sua ficha. Toque em qualquer número (ataque, atributo, perícia ou resistência) para rolar no chat.' },
  { when: 'hasChar', view: 'table', mt: 'sheet', sel: '#quickSheet .qs-hp-ctl', title: 'Vida', text: 'Digite um valor e aperte Dano ou Cura. Logo abaixo ficam as condições, os recursos que recarregam (como a Forma Selvagem) e os ataques.' },
  { when: 'hasChar', view: 'table', mt: 'sheet', sel: '#quickSheet .qs-tabs', title: 'Abas da ficha', html: 'Combate, Perícias, Magias, <b>Invocações</b>, Inventário e Notas. Em Invocações ficam as criaturas que você conjura, que aparecem no mapa como tokens seus.' },
  { when: 'hasChar', view: 'table', mt: 'sheet', sel: '#quickSheet .qs-insp', title: 'Inspiração', text: 'Quando o Mestre te der inspiração, aperte a bolinha para acender. Ao gastar, aperte de novo para apagar.' },
  { view: 'table', mt: 'chat', sel: '#side .dice-quick', title: 'Dados', text: 'Clique nos dados para escolher: cada clique soma mais um, e o botão direito tira um. Depois aperte Rolar e todos veem os dados 3D.', textT: 'Toque nos dados para escolher: cada toque soma mais um. Depois aperte Rolar e todos veem os dados 3D.' },
  { view: 'table', mt: 'chat', sel: '#side .chat-form', title: 'Chat', text: 'Converse com o grupo. Digite +5 para somar um bônus na próxima rolagem. Quando o Mestre pedir um teste, abre uma janela pronta para rolar.' },
  { view: 'table', mt: 'map', sel: '#pVoice', title: 'Voz e câmera', html: 'Entre na voz da mesa por aqui (use fones para evitar eco). O botão da <b>câmera</b> liga o seu vídeo; sem câmera, aparece a imagem do seu personagem.' },
  { view: 'table', mt: 'map', sel: '#mixBtn', title: 'Áudio', html: 'O volume das <b>vozes</b>, da <b>música</b>, dos <b>sons do mapa</b>, das <b>armadilhas</b> e dos <b>dados</b>, só no seu aparelho. Também escolhe os <b>efeitos do mapa</b> (leves poupam bateria).' },
  { view: 'table', mt: 'map', sel: '#callGM', title: 'Chamar o Mestre', text: 'Aperte a mão para entrar na fila de chamados e ver a sua posição. Quando for o próximo, o botão fica verde.' },
  { view: 'table', mt: 'map', sel: '#fsBtn', title: 'Tela cheia', html: 'Deixa só o mapa, os dados e a iniciativa. No computador, a tecla <b>Z</b> entra e sai.', htmlT: 'Deixa só o mapa, os dados e a iniciativa. Aperte de novo para sair.' },
  { view: 'table', mt: 'map', sel: '#tourBtn', title: 'Rever o tutorial', text: 'Quando quiser ver este passeio de novo, é só apertar este botão. Boa aventura!' }
];

// ---------- tutoriais dos menus mais complexos (botão "Como usar") ----------
export const NOTEBOOK_TOUR = [
  { title: 'Caderno da campanha', html: 'Aqui você <b>monta a campanha</b> em blocos de texto, como um caderno de anotações: um bloco pode ter outros dentro (campanha, arcos, capítulos, cenas). Tudo fica salvo na campanha e vai junto no backup. Só você vê.' },
  { sel: '.cdn-tree', title: 'Árvore de blocos', html: 'Cada linha é um bloco; a setinha mostra os blocos de dentro. <b>Arraste</b> para mudar a ordem ou soltar um bloco dentro de outro. O <b>botão direito</b> renomeia, muda a cor, cria um bloco de dentro ou apaga.' },
  { sel: '.cdn-lhead [data-new]', title: 'Novo bloco', html: 'Cria um bloco <b>dentro do bloco aberto</b>. Dá para começar em branco ou com um <b>modelo</b> já com as seções certas: arco, capítulo, cena, facção, personagem, local, mistério e item.' },
  { sel: '.cdn-tree', title: 'Sessões de jogo', html: 'O modelo <b>Sessão planejada</b> cria uma sessão de verdade (as antigas ficam na pasta <b>Sessões</b>). O texto do bloco são as anotações; no painel ao lado ficam <b>Iniciar/Encerrar sessão</b>, a sequência #1 #2 #3, número, data e resumo para os jogadores. Embaixo do texto ficam os <b>blocos de anotação</b> para usar durante o jogo (na mesa, eles aparecem no painel de apoio).' },
  { sel: '.cdn-q', title: 'Busca e etiquetas', html: 'Procura em todos os títulos e textos. As <b>#etiquetas</b> que você escreve nos blocos aparecem logo abaixo da árvore e filtram com um clique.' },
  { sel: '.cdn-crumbs', title: 'Onde você está', html: 'O caminho até o bloco aberto. Clique em qualquer parte para subir de nível.' },
  { mode: 'text', sel: '.cdn-tools', title: 'Modo Texto', html: 'Botões de formatação e, à direita, os modos <b>editar</b>, <b>lado a lado</b> e <b>leitura</b> (Ctrl+E alterna). Na sessão, use a leitura para consultar sem medo de apagar nada.' },
  { mode: 'text', sel: '.cdn-panes', title: 'Escrevendo', html: 'Digite <b>[[</b> para ligar a outro bloco ou a um NPC, local, personagem, sessão, encontro ou folheto (passar o mouse mostra uma prévia). <b>#palavra</b> vira etiqueta, <b>&gt; [!segredo]</b> cria uma caixa de segredo, <b>- [ ]</b> vira tarefa e <b>2d6+3</b> vira uma rolagem clicável. Cole imagens direto no texto.' },
  { mode: 'text', sel: '.cdn-side', title: 'Painel do bloco', html: 'Os blocos de dentro, onde este bloco é <b>mencionado</b>, os links que ele faz e as etiquetas. Bom para achar tudo o que se liga a um NPC ou lugar.' },
  { mode: 'board', sel: '.cdn-body', title: 'Modo Quadro', html: 'Os blocos de dentro viram <b>cartões</b> num quadro livre. Arraste e mude o tamanho; puxe da borda de um cartão até outro para criar uma <b>seta</b> (com texto, se quiser); junte cartões em <b>grupos</b>. Duplo clique no vazio cria um cartão; entrar num cartão mostra o quadro da camada de dentro.' },
  { mode: 'graph', sel: '.cdn-body', title: 'Modo Mapa', html: 'Todas as ligações da campanha de uma vez: tracejado é "está dentro de", linha cheia é um <b>[[link]]</b>. Arraste os pontos para organizar e clique para abrir o bloco.' },
  { mode: 'text', title: 'Como usar na prática', html: '1. Escreva a ideia geral na <b>Visão geral</b>.<br>2. Crie um <b>Arco</b> para cada grande história e, dentro deles, <b>Capítulos</b> e <b>Cenas</b>.<br>3. Ligue NPCs, locais e encontros com <b>[[ ]]</b>.<br>4. Use o <b>Quadro</b> para desenhar o fluxo da sessão e as escolhas dos jogadores.<br>5. Na sessão, abra a cena em <b>modo leitura</b> e siga os links.' }
];

export const ENCOUNTERS_TOUR = [
  { title: 'Encontros e cenas', html: 'Prepare antes da sessão os combates e as cenas: quais criaturas, quantas, a <b>dificuldade</b> para o seu grupo, o <b>mapa</b>, onde cada um começa, a névoa e as paredes. Na hora, um clique carrega tudo na mesa.' },
  { sel: '.view-head .tag', title: 'O seu grupo', html: 'A dificuldade é calculada com o número de personagens e os níveis deles (os da aba Personagens).' },
  { sel: '#add', title: 'Novo encontro', html: 'Abre o editor: dê um nome, adicione criaturas do bestiário (ou as suas) e escolha um mapa dos <b>Locais</b>.' },
  { sel: '.item-card', title: 'Cada encontro', html: 'Mostra o mapa, as criaturas e o XP (normal e ajustado). Clique no cartão para editar.' },
  { sel: '.item-card [data-run]', title: 'Iniciar', html: '<b>Iniciar</b> manda o mapa para a mesa com os tokens no lugar, a névoa e as paredes, e já abre o combate com as criaturas na iniciativa.' },
  { title: 'Dentro do editor', html: 'No editor de um encontro e no editor do cenário há outro botão <b>Como usar</b>, que mostra cada parte de perto: criaturas e dificuldade, posições, névoa, paredes, a grade do mapa e o ímã.' }
];

export const ENC_EDITOR_TOUR = [
  { sel: '#eName', title: 'Nome', html: 'Um nome que você reconheça na hora (ex.: Emboscada na estrada).' },
  { sel: '.enc-mons', title: 'Criaturas', html: 'Cada criatura com a quantidade (− e +). O <b>olho</b> deixa a criatura oculta dos jogadores quando o encontro começa (boa para emboscadas e reforços).' },
  { sel: '#addMon', title: 'Adicionar criatura', html: 'Escolha do bestiário (com filtro por nome e ND) ou das criaturas que você criou.' },
  { sel: '.enc-diff', title: 'Dificuldade', html: 'Calculada pelo XP das criaturas e pelos níveis do grupo, com o ajuste para vários inimigos. A barra mostra onde o encontro cai entre Fácil, Médio, Difícil e Mortal.' },
  { sel: '#pickScene', title: 'Mapa da cena', html: 'Escolha um mapa dos <b>Locais</b>. Se o mapa já tiver paredes, luzes e grade medida, o cenário nasce com tudo isso.' },
  { sel: '#placeToks', title: 'Posicionar tokens', html: 'Abre o cenário: arraste as criaturas e o grupo para onde começam, pinte a <b>névoa</b>, desenhe <b>paredes</b> e meça a grade. Lá dentro há outro <b>Como usar</b>.' },
  { sel: '#eNotes', title: 'Notas', html: 'Tática das criaturas, terreno, tesouro, o que acontece se fugirem. Fica com o encontro para consultar na hora.' }
];

export const SCENE_TOUR = [
  { sel: '.scene-side', title: 'Lista de tokens', html: 'Criaturas e personagens do encontro. O alfinete <b>posiciona</b>: clique nele e depois no mapa. "todas" posiciona o grupo inteiro de uma vez. <b>+ Criatura</b> adiciona mais.' },
  { sel: '.scene-stage', title: 'O mapa', html: '<b>Arraste</b> os tokens para onde começam. <b>Ctrl + arrastar</b> move o mapa e <b>Ctrl + roda</b> dá zoom.' },
  { sel: '.scene-top [data-a=measure]', title: 'Medir quadrado e ímã', html: 'Arraste sobre um quadrado da grade desenhada no mapa para cada um valer 1,5 m. O <b>ímã</b> ao lado encaixa os tokens nos quadrados.' },
  { sel: '.scene-top [data-k=gridSize]', title: 'Tamanho e escala', html: '<b>Tokens</b> muda o tamanho de um token Médio; <b>Escala do mapa</b> ajusta a imagem (o Medir quadrado faz isso sozinho).' },
  { sel: '.scene-top [data-a=fog]', title: 'Névoa', html: 'Pinte o que os jogadores ainda não veem. Na sessão, você revela pela mesa virtual.' },
  { sel: '.scene-top [data-a=walls]', title: 'Paredes', html: 'Paredes, portas e janelas para a <b>névoa dinâmica</b>: cada um só vê o que o token dele enxerga.' },
  { sel: '.modal-actions [data-a=ok]', title: 'Salvar posições', html: 'Guarda tudo no encontro. Ao <b>Iniciar</b>, a mesa abre exatamente assim.' }
];

export const LOCATIONS_TOUR = [
  { title: 'Locais', html: 'Os lugares da campanha (que os jogadores veem na página inicial, com imagens e descrição) e os <b>mapas de combate</b>, que só você vê e que servem de cenário nos encontros.' },
  { sel: '.loc-tabs', title: 'Duas categorias', html: '<b>Locais da campanha</b>: cidades, tavernas, masmorras... <b>Mapas de combate</b>: os mapas usados nos encontros, com paredes, portas e luzes.' },
  { sel: '#add', title: 'Novo local ou mapa', html: 'Cadastre o local (nome, tipo, região, descrição para os jogadores e notas só suas) e depois envie as imagens dentro dele.' },
  { sel: '#cards .item-card', title: 'Cada cartão', html: 'Clique para abrir. Passando o mouse na imagem aparece <b>Mostrar</b>: a imagem abre na tela dos jogadores conectados (local da campanha vai com a descrição; mapa de combate, só a imagem).' },
  { title: 'Marcadores do Caderno', html: 'Dentro de um local, clique numa imagem para vê-la grande. Lá, <b>Marcador do Caderno</b> e um clique no ponto da imagem ligam um bloco do Caderno àquele lugar (ex.: a sala do tesouro, a cela do prisioneiro). Clicar no marcador mostra o bloco e abre no Caderno; arrastar move. Os marcadores são <b>só seus</b>, para planejar: não vão para a mesa nem para os jogadores.' }
];

export const LOCATION_PAGE_TOUR = [
  { sel: '.loc-text', title: 'Textos do local', html: 'A <b>descrição para os jogadores</b> (eles leem na página inicial) e as <b>notas do Mestre</b>, que só você vê. <b>Editar</b>, no alto, muda os dois.' },
  { sel: 'label:has(#locFiles)', title: 'Enviar imagens', html: 'Ilustrações do local ou mapas. Nos mapas de combate dá para enviar também arquivos Universal VTT (.uvtt, .dd2vtt), que já vêm com paredes e luzes.' },
  { sel: '.loc-img .thumb', title: 'Imagem grande e marcadores', html: 'Clique na imagem para abrir em tamanho grande. Lá, <b>Marcador do Caderno</b> e um clique no ponto certo ligam um bloco do Caderno. Clicar no marcador mostra o bloco (com Abrir no Caderno e Remover); arrastar muda o lugar. O número no canto mostra quantos marcadores a imagem tem.' },
  { sel: '.loc-img [data-show]', title: 'Mostrar aos jogadores', html: 'Abre esta imagem na tela de todos os jogadores conectados, na hora.' },
  { sel: '.loc-img [data-table]', title: 'Usar na mesa', html: 'Manda a imagem como mapa da mesa virtual (mapas de combate vão com as paredes e a grade medida). Os marcadores do Caderno não vão junto.' }
];

// Tutorial do Mestre: abre a tela de cada passo (ex.: Mesa virtual) e, no fim, volta para a tela em que estava.
export function startGmTour() {
  const cur = document.querySelector('.nav a.active[data-view]');
  const back = cur && cur.dataset.view;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const go = async (v) => {
    const a = document.querySelector(`.nav a[data-view="${v}"]`);
    if (a && !a.classList.contains('active')) {
      a.click();
      await wait(700);
    }
  };
  startTour('gm', GM_TOUR, {
    before: async (st) => {
      if (st.view) await go(st.view);
    },
    onEnd: () => {
      if (back) go(back);
    }
  });
}
