<div align="center">

<img src="public/icon.svg" width="88" alt="Logo do Dungeon Desk">

# Dungeon Desk

**Código-fonte da mesa virtual para quem conta histórias.**

Mapas com visão por personagem, fichas, combate, dados 3D, voz e música em um só app para Windows.<br>
Gratuito, sob a GPL v3 e compatível com a quinta edição.

[![Baixar para Windows](https://img.shields.io/badge/Baixar_para_Windows-e30613?style=for-the-badge)](https://github.com/offstageskyfall-web/dungeon-desk-releases/releases/latest)
[![Conhecer o app](https://img.shields.io/badge/Conhecer_o_app-22282e?style=for-the-badge)](https://github.com/offstageskyfall-web/dungeon-desk-releases)

<img src="https://raw.githubusercontent.com/offstageskyfall-web/dungeon-desk-releases/main/imagens/mesa-do-mestre.webp" alt="Tela do Mestre: mapa da gruta com os personagens, ordem de iniciativa e rolagens ao lado">

<sub>Créditos da arte na [página do app](https://github.com/offstageskyfall-web/dungeon-desk-releases#créditos).</sub>

</div>

**Quer só usar?** Baixe o instalador pelo botão acima. Esta página é para quem quer rodar, estudar ou mudar o código.

## Rodar

```
npm install
npm start
```

O Electron é baixado na primeira vez que você roda `npm start`. Antes de gerar o instalador sem ter aberto o app, rode `npx install-electron --no`.

## Como funciona

- O app do Mestre (Electron) sobe um servidor HTTPS local na porta **7337** (ou a próxima livre).
- Os jogadores entram pelo **navegador** em `https://<IP-do-mestre>:7337/` — botão **🔗 Convidar jogadores** mostra os endereços.
- O certificado é autoassinado: no navegador do jogador, clique em *Avançado → Continuar*. HTTPS é necessário para o microfone.
- **Pela internet**: em *Convidar → Abrir para internet* o app cria um link `https://…trycloudflare.com` (Cloudflare Quick Tunnel, gratuito, sem conta, certificado válido). O link muda a cada abertura e funciona enquanto o app estiver aberto. Defina uma senha da sala. O `cloudflared.exe` (Apache 2.0, assinado pela Cloudflare) fica em `bin/` e é embutido no instalador.
- Voz pela internet: vai direto entre os computadores (WebRTC). Se duas pessoas não se ouvirem (4G, CGNAT, rede corporativa), configure um servidor TURN em *Convidar → Avançado*.
- Dados ficam em `%APPDATA%\mesa-do-mestre\mesa-data\data.json` (mapas enviados em `uploads\`).

## Módulos

- **Campanhas**: painel, sessões (anotações com markdown simples), personagens, NPCs, locais.
- **Encontros**: monte com criaturas do bestiário; dificuldade calculada pelo nível do grupo (regras 5e).
- **Combate**: iniciativa, rodadas, PV (dano/cura), CA, condições, ocultar dos jogadores, bloco de estatísticas do turno atual. Jogadores veem a ordem e apenas o estado (Ileso/Ferido/Sangrando) dos monstros.
- **Compêndio**: bestiário, magias e itens mágicos do SRD 5.1/5.2.1 (CC-BY-4.0), + conteúdo importado e cadastro próprio.
- **Tabelas**: tesouro individual, pilhas de tesouro por ND e tabelas de itens mágicos (valores do próprio app), com rolagem automática que já sorteia os itens.
- **Mesa virtual**: mapa (imagem), grade, tokens, régua (Shift+arrastar), ping (duplo clique), tokens ocultos.
- **Chat e dados**: `/r 2d20kh1+5 ataque`, `d20adv`, `4d6dl1`, rolagens ocultas/privadas, críticos destacados.
- **Som da mesa**: barra inferior do Mestre com botões ligados a vídeos ou playlists do YouTube; ao clicar, toca para todos em sincronia (cada aparelho usa o player oficial do YouTube, então precisa de internet). Jogadores têm volume e mudo próprios.
- **Voz**: WebRTC em malha; com áudio espacial ligado, cada jogador ouve os outros pela distância entre os tokens (com pan estéreo). O Mestre é ouvido sempre. Tecla **M** liga/desliga o microfone; volume individual por pessoa.

## Conteúdo do compêndio

O app só leva material do SRD 5.1 e 5.2.1 (CC-BY-4.0), em `server/data/packs/srd-*.json`. A atribuição obrigatória está em `CREDITOS.md` e em Configurações › Conteúdo: não alterar o texto.
**Não coloque aqui conteúdo que não seja do SRD ou próprio**: tudo o que está em `server/` e `public/` vai no instalador.

O Mestre importa conteúdo extra em *Configurações › Conteúdo* (arquivo `.ddconteudo` ou `.json`). Ele fica em `mesa-data/conteudo/<id>.json`, soma-se ao núcleo e item com o mesmo `id` substitui o do núcleo. Formato:

```json
{ "format": "dungeon-desk-conteudo", "version": 1, "meta": { "id": "meu-pacote", "name": "Meu pacote" },
  "races": [], "classes": [], "subclasses": [], "backgrounds": [], "feats": [], "spells": [], "monsters": [], "magicItems": [], "tables": {} }
```

Os campos de cada lista são os mesmos dos arquivos `srd-*.json`. Subclasses apontam para a classe por `classId`. A validação está em `server/data/packs.js` (`cleanPack`).

## Desenvolvimento

O `bin/cloudflared.exe` não vai para o repositório (é grande): baixe a versão Windows amd64 em github.com/cloudflare/cloudflared/releases e coloque em `bin/` antes de gerar o instalador.

Tipografia: Roboto / Roboto Condensed; blocos de estatística com Alegreya SC / Alegreya Sans. As fontes (SIL OFL) e os ícones (Lucide, ISC) ficam embutidos em `public/fonts` e `public/shared/icons.svg`; para adicionar ícones, edite a lista em `scripts/build-assets.js` e rode `npm run assets`.

Os dados 3D da mesa usam three.js (MIT), copiado em `public/vendor` (licença em `public/vendor/three-LICENSE.txt`) e cannon-es (MIT). Os sons são gravações CC0 (créditos em `public/sounds/*/CREDITOS.txt`).

`npm run server` roda só o servidor (dados em `dev-data/`). Com `MDM_HTTP=1` ele usa HTTP puro em localhost.
F12 abre as DevTools no app; F5 recarrega.

O backup no Google Drive só funciona com uma credencial sua: veja `docs/google-drive.md`. Sem ela, o resto do app funciona normalmente.

## Atualizar o app

- Gere uma versão nova com `npm run release`: cria o instalador em `dist/` e um `dist/latest.json` com a data do build.
- Ao abrir, o app verifica sozinho se há versão nova e oferece **Atualizar agora** (fecha, instala em modo silencioso e reabre) ou **Depois**.
- **GitHub:** com `build.publish` configurado no package.json (`provider: github`, repositório público só de versões) e a variável `GH_TOKEN`, o `npm run release` publica a versão e sobe o número dela; o app instalado passa a baixar as atualizações do GitHub em segundo plano e pede para reiniciar quando estiverem prontas.

## Problemas conhecidos

- Voz em malha funciona bem até ~8 pessoas; mais que isso exigiria um servidor de mídia (SFU).

## Licença e créditos

Copyright (C) 2026 offstageskyfall-web. O código é software livre sob a [GNU GPL versão 3](LICENSE): você pode usar, estudar, mudar e redistribuir, e versões modificadas que forem distribuídas precisam continuar abertas. Não há garantia de nenhum tipo. O material de terceiros (regras do SRD, ícones, fontes, sons e bibliotecas) segue as licenças listadas em [CREDITOS.md](CREDITOS.md).

O Dungeon Desk é um projeto independente, sem vínculo com editoras de RPG.
