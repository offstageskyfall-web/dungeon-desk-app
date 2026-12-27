// Gera o instalador e grava dist/latest.json (atualização pela pasta local).
// Com GitHub configurado (build.publish no package.json + variável GH_TOKEN), também sobe a versão para o
// repositório público de versões, de onde o app instalado se atualiza sozinho.
// Uso: npm run release
//
// Publicação: o envio do electron-builder falhava com frequência no meio (ENOTFOUND uploads.github.com) e deixava
// no ar uma versão sem o latest.yml; os apps instalados davam erro ao procurar atualização. Agora a versão é
// criada como RASCUNHO pelo `gh`, os arquivos sobem com novas tentativas, e só depois de conferidos ela é publicada.
const { execSync, execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const pkgFile = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8').replace(/^﻿/, ''));
const pub = pkg.build && pkg.build.publish;
const github = !!pub;
const publish = github && !!process.env.GH_TOKEN;
// npm run release:retry → só reenvia a versão atual (sem gerar outro instalador nem subir o número)
const retryOnly = process.argv.includes('--retry');

// O atualizador do GitHub compara números de versão: cada publicação sobe o último número (0.1.3 → 0.1.4)
if (publish && !retryOnly) {
  const v = pkg.version.split('.').map(Number);
  v[2] = (v[2] || 0) + 1;
  pkg.version = v.join('.');
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
  console.log('Versão:', pkg.version);
}

const buildTime = Date.now();
const productName = (pkg.build && pkg.build.productName) || pkg.name;
const file = `${productName} Setup ${pkg.version}.exe`;
const electronDist = path.join(root, 'node_modules', 'electron', 'dist');
if (retryOnly) {
  if (!github) throw new Error('Sem build.publish no package.json.');
  publishGithub();
  process.exit(0);
}

const args = ['electron-builder', '--win', 'nsis', '--x64', `-c.extraMetadata.buildTime=${buildTime}`, '--publish', 'never'];
// usa o Electron já extraído (contorna um erro de descompactação do cache neste computador)
if (fs.existsSync(path.join(electronDist, 'electron.exe'))) args.push('"-c.electronDist=node_modules/electron/dist"');
execSync('npx ' + args.join(' '), { cwd: root, stdio: 'inherit' });

fs.writeFileSync(path.join(dist, 'latest.json'), JSON.stringify({ buildTime, version: pkg.version, file }, null, 2));

if (publish) publishGithub();
console.log(`\nPronto: dist/${file} (build ${new Date(buildTime).toLocaleString('pt-BR')})${publish ? ' — publicado no GitHub' : github ? ' — GitHub configurado, mas sem GH_TOKEN: não publicado' : ''}`);

function publishGithub() {
  const repo = `${pub.owner}/${pub.repo}`;
  const tag = `v${pkg.version}`;
  // nomes com hífen, como o electron-updater espera (ele troca espaço por "-")
  const exeName = file.replace(/ /g, '-');
  const exe = path.join(dist, exeName);
  if (!fs.existsSync(path.join(dist, file))) throw new Error(`Instalador não encontrado: dist/${file}`);
  fs.copyFileSync(path.join(dist, file), exe);
  fs.copyFileSync(path.join(dist, file + '.blockmap'), exe + '.blockmap');
  const buf = fs.readFileSync(exe);
  const sha512 = crypto.createHash('sha512').update(buf).digest('base64');
  const yml = path.join(dist, 'latest.yml');
  fs.writeFileSync(
    yml,
    `version: ${pkg.version}\nfiles:\n  - url: ${exeName}\n    sha512: ${sha512}\n    size: ${buf.length}\npath: ${exeName}\nsha512: ${sha512}\nreleaseDate: '${new Date().toISOString()}'\n`
  );
  const files = [exe, exe + '.blockmap', yml];
  const gh = (...a) => execFileSync('gh', [...a, '-R', repo], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const retry = (what, fn) => {
    for (let i = 1; ; i++) {
      try {
        return fn();
      } catch (e) {
        if (i >= 6) throw new Error(`${what} falhou ${i} vezes. A versão ficou como rascunho em ${repo}; rode "npm run release:retry" quando a internet voltar.`);
        console.log(`  ${what} falhou (tentativa ${i}); tentando de novo em ${i * 5}s…`);
        execSync(process.platform === 'win32' ? `ping -n ${i * 5 + 1} 127.0.0.1 >nul` : `sleep ${i * 5}`);
      }
    }
  };
  // já existe (publicada ou rascunho)? A lista da API mostra também os rascunhos, que "release view" pode não achar.
  // O GitHub às vezes responde erro 500 e cria o rascunho mesmo assim: antes de tentar de novo, confere de novo,
  // senão ficam vários rascunhos repetidos da mesma versão.
  const hasRelease = () => {
    try {
      const out = execFileSync('gh', ['api', `repos/${repo}/releases?per_page=50`, '--jq', '.[].tag_name'], { encoding: 'utf8' });
      return out.split(/\r?\n/).includes(tag);
    } catch {
      return false;
    }
  };
  const exists = hasRelease();
  console.log(`\nPublicando ${tag} em ${repo}…`);
  if (!exists)
    retry('Criar o rascunho', () => {
      if (hasRelease()) return; // a tentativa anterior "falhou" mas criou
      gh('release', 'create', tag, '--draft', '--title', pkg.version, '--notes', '');
    });
  else gh('release', 'edit', tag, '--draft=true'); // tira do ar enquanto troca os arquivos
  retry('Enviar os arquivos', () => gh('release', 'upload', tag, ...files, '--clobber'));
  verifyAndPublish(gh, tag, files, buf.length);
}

function verifyAndPublish(gh, tag, files, exeSize) {
  const assets = JSON.parse(gh('release', 'view', tag, '--json', 'assets')).assets;
  for (const f of files) {
    const a = assets.find((x) => x.name === path.basename(f));
    const size = fs.statSync(f).size;
    if (!a || a.state !== 'uploaded' || a.size !== size) throw new Error(`Arquivo ${path.basename(f)} não chegou inteiro ao GitHub; a versão ficou como rascunho. Rode "npm run release:retry".`);
  }
  gh('release', 'edit', tag, '--draft=false', '--latest');
  console.log(`  ${tag} publicada (instalador de ${(exeSize / 1048576).toFixed(1)} MB + latest.yml conferidos).`);
}
