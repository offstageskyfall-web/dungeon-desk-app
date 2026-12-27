# Backup no Google Drive: criar a credencial do Google

O backup na nuvem usa o login do Google. Para isso o app precisa de uma credencial própria, criada uma vez só, com a sua conta Google, no Google Cloud. Ela fica no arquivo `google-oauth.json`, na pasta do projeto, e entra no instalador quando você roda `npm run release`. O arquivo não vai para o git.

## Passo a passo (uns 10 minutos)

1. Entre em https://console.cloud.google.com com a sua conta Google.
2. No topo da página, abra o seletor de projetos → **Novo projeto** → nome **Dungeon Desk** → **Criar**. Confira se o projeto novo está selecionado.
3. Menu ☰ → **APIs e serviços** → **Biblioteca** → procure **Google Drive API** → **Ativar**.
4. Menu ☰ → **Google Auth Platform** (em algumas contas aparece como **Tela de permissão OAuth**) → **Começar**:
   - **Informações do app:** nome **Dungeon Desk** e o seu e-mail de suporte.
   - **Público:** **Externo**.
   - **Dados de contato:** o seu e-mail.
   - Aceite a política e clique em **Criar**.
5. Em **Acesso a dados** → **Adicionar ou remover escopos**, marque só estes três e salve:
   - `.../auth/drive.file` (ver, editar, criar e excluir só os arquivos do Google Drive que você usa com este app)
   - `openid`
   - `.../auth/userinfo.email`
6. Em **Público**:
   - Para testar só você: em **Usuários de teste**, adicione o seu e-mail. Nesse modo o login vale por 7 dias e depois o app pede para conectar de novo.
   - Para os outros Mestres usarem e o login não expirar: clique em **Publicar app**. Como o app usa só a permissão `drive.file`, o Google não exige a auditoria de segurança. Pode aparecer um aviso de "app não verificado" até o Google revisar o nome e o ícone do app.
7. Em **Clientes** → **Criar cliente**: tipo **App para computador**, nome **Dungeon Desk** → **Criar**.
8. Clique em **Fazer download do JSON** e salve o arquivo como:

   `google-oauth.json`, na pasta do projeto (ao lado do `package.json`)

Não cole o conteúdo desse arquivo em conversas nem em mensagens.

## Como funciona no app

Configurações → **Backups** → **Nuvem (Google Drive)** → **Conectar Google Drive**. O login abre no navegador do sistema. Depois disso:

- **Dados:** vão compactados a cada backup (diário, de fim de sessão e manual) e ao abrir o app, se fizer mais de 12 h desde o último envio. Ficam guardadas as 30 cópias mais recentes; as antigas vão para a lixeira do Drive.
- **Imagens, mapas e livros:** vão uma vez cada. Só são enviados de novo se mudarem.
- **Restaurar:** "Cópias na nuvem" lista as cópias, e "Restaurar" baixa também as imagens e livros que faltarem. Isso serve também para um computador novo.
- **Segurança:** o acesso fica guardado criptografado pelo Windows, em `mesa-data/nuvem-acesso.json`, fora dos dados e dos backups. "Desconectar" revoga o acesso no Google.
- **Arquivos no Drive:** ficam na pasta **Dungeon Desk - Backup** do seu Drive.
