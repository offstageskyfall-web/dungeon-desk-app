// Envia o código atual (último commit) para o repositório público, sem o histórico do repositório de trabalho.
// Cada envio vira um commit novo lá, com os mesmos arquivos daqui. Uso: node scripts/abrir-codigo.js [--enviar]
// Sem --enviar, só confere e mostra o que seria enviado.
const { execFileSync } = require('child_process');
const path = require('path');
const pkg = require('../package.json');
const URL_PUBLICO = pkg.repository.url;
const git = (...a) => execFileSync('git', a, { cwd: path.join(__dirname, '..'), encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] }).trim();

if (git('status', '--porcelain')) throw new Error('Há mudanças sem commit. Faça o commit antes.');
const files = git('ls-tree', '-r', '--name-only', 'HEAD').split('\n');
// nada de credencial, conteúdo importado ou pacote fora do SRD
const ruins = files.filter((f) => /google-oauth|\.ddconteudo$|\.(env|pem|key|pfx|p12)$/i.test(f) || (f.startsWith('server/data/packs/') && !/\/srd-[a-z]+\.json$/.test(f)));
if (ruins.length) throw new Error('Estes arquivos não podem ficar públicos:\n' + ruins.join('\n'));
if (!files.includes('LICENSE')) throw new Error('Falta o arquivo LICENSE.');

const remoto = git('ls-remote', URL_PUBLICO, 'refs/heads/main').split(/\s/)[0];
if (remoto) git('fetch', '--no-tags', URL_PUBLICO, remoto);
const tree = git('rev-parse', 'HEAD^{tree}');
if (remoto && git('rev-parse', `${remoto}^{tree}`) === tree) {
  console.log('O repositório público já está igual.');
  process.exit(0);
}
const commit = git('commit-tree', tree, ...(remoto ? ['-p', remoto] : []), '-m', `Dungeon Desk ${pkg.version}`);
console.log(`${files.length} arquivos, commit ${commit.slice(0, 7)} (${remoto ? 'sobre o anterior' : 'primeiro, sem histórico'}) → ${URL_PUBLICO}`);
if (process.argv.includes('--enviar')) {
  git('push', URL_PUBLICO, `${commit}:refs/heads/main`);
  console.log('Enviado.');
}
