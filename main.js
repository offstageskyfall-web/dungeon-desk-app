// Processo principal do Electron (Dungeon Desk): sobe o servidor local da mesa e abre a janela do mestre.
const { app, BrowserWindow, session, shell, Menu, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { startServer } = require('./server/server');

// Pasta de dados fixa (campanhas, mapas…): continua a mesma mesmo com a troca de nome do app
app.setPath('userData', path.join(app.getPath('appData'), 'mesa-do-mestre'));

// Uma instância só: duas janelas abertas subiriam dois servidores gravando no mesmo arquivo de dados
// (um apagaria o que o outro salvou). Abrir de novo só traz a janela que já está aberta para a frente.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});

// Erros inesperados não derrubam o app: ficam registrados em erros.log (pasta de dados) para investigar
const errFile = () => path.join(app.getPath('userData'), 'erros.log');
function elog(kind, err) {
  try {
    const f = errFile();
    if (fs.existsSync(f) && fs.statSync(f).size > 512 * 1024) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, `${new Date().toISOString()} [${kind}] v${app.getVersion()} ${(err && err.stack) || String(err)}\n`);
  } catch {}
}
process.on('uncaughtException', (e) => elog('uncaughtException', e));
process.on('unhandledRejection', (e) => elog('unhandledRejection', e));

// ---------- Atualização automática ----------
// Ao abrir, o app procura versão nova sozinho. Dois modos:
//  • GitHub (quando build.publish está configurado no package.json): usa electron-updater com o repositório
//    público de versões; baixa em segundo plano e pede para reiniciar quando estiver pronta.
//  • Pasta local (padrão enquanto não há GitHub): compara a data do build com dist/latest.json e roda o
//    instalador em modo silencioso.
const BUILD_TIME = Number(require('./package.json').buildTime) || 0;
const cfgFile = () => path.join(app.getPath('userData'), 'update.json');
const readCfg = () => {
  try {
    return JSON.parse(fs.readFileSync(cfgFile(), 'utf8'));
  } catch {
    return {};
  }
};
const defaultFolder = () => path.join(app.getPath('documents'), 'mesa-do-mestre', 'dist');
const updateFolder = () => readCfg().folder || defaultFolder();
// electron-builder grava resources/app-update.yml quando há "publish" configurado
const githubMode = () => app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));

function findLatest(folder) {
  const info = path.join(folder, 'latest.json');
  if (!fs.existsSync(folder)) throw new Error(`Pasta de atualizações não encontrada: ${folder}`);
  let meta = null;
  try {
    meta = JSON.parse(fs.readFileSync(info, 'utf8'));
  } catch {}
  if (meta && meta.file && fs.existsSync(path.join(folder, meta.file))) return { buildTime: Number(meta.buildTime) || 0, file: path.join(folder, meta.file) };
  const exes = fs.readdirSync(folder).filter((f) => /setup.*\.exe$/i.test(f)).map((f) => ({ file: path.join(folder, f), buildTime: fs.statSync(path.join(folder, f)).mtimeMs }));
  exes.sort((a, b) => b.buildTime - a.buildTime);
  if (!exes.length) throw new Error('Nenhum instalador encontrado na pasta de atualizações.');
  return exes[0];
}

// Estado do GitHub (atualizado pelos eventos do electron-updater)
const gh = { state: 'idle', version: null, progress: 0, error: null, at: 0 };
let autoUpdater = null;
// Registro em update.log (pasta de dados do app), para descobrir por que uma atualização não chegou
const logFile = () => path.join(app.getPath('userData'), 'update.log');
function ulog(level, ...a) {
  try {
    const f = logFile();
    if (fs.existsSync(f) && fs.statSync(f).size > 256 * 1024) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, `${new Date().toISOString()} [${level}] v${app.getVersion()} ${a.map((x) => (x && x.stack) || String(x)).join(' ')}\n`);
  } catch {}
}
function ghCheck() {
  gh.at = Date.now();
  autoUpdater.checkForUpdates().catch(() => {}); // o erro chega pelo evento 'error'
}
let retryTimer = null;
function initGithub() {
  if (autoUpdater || !githubMode()) return;
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.logger = { info: (...a) => ulog('info', ...a), warn: (...a) => ulog('warn', ...a), error: (...a) => ulog('error', ...a), debug: () => {} };
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => Object.assign(gh, { state: 'checking', error: null }));
  autoUpdater.on('update-not-available', () => Object.assign(gh, { state: 'none' }));
  autoUpdater.on('update-available', (i) => Object.assign(gh, { state: 'downloading', version: i.version, progress: 0 }));
  autoUpdater.on('download-progress', (p) => (gh.progress = Math.round(p.percent || 0)));
  autoUpdater.on('update-downloaded', (i) => Object.assign(gh, { state: 'ready', version: i.version, progress: 100 }));
  autoUpdater.on('error', (e) => {
    Object.assign(gh, { state: 'error', error: String((e && e.message) || e).split('\n')[0].slice(0, 300) });
    // falhou (sem internet, GitHub fora do ar…): tenta de novo em 10 minutos em vez de esperar uma hora
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => gh.state === 'error' && ghCheck(), 10 * 60 * 1000);
  });
  ghCheck();
  setInterval(() => !['ready', 'downloading', 'checking'].includes(gh.state) && ghCheck(), 60 * 60 * 1000);
}

const updater = {
  async check({ force = false } = {}) {
    if (githubMode()) {
      initGithub();
      // "Tentar de novo" no app: refaz a busca se a última falhou ou não achou nada
      if (force && ['error', 'none'].includes(gh.state) && Date.now() - gh.at > 5000) {
        Object.assign(gh, { state: 'checking', error: null });
        ghCheck();
      }
      return { mode: 'github', current: app.getVersion(), state: gh.state, version: gh.version, progress: gh.progress, error: gh.error, available: gh.state === 'ready' };
    }
    const folder = updateFolder();
    const out = { mode: 'folder', current: BUILD_TIME, folder, packaged: app.isPackaged };
    const latest = findLatest(folder);
    out.latest = latest.buildTime;
    out.file = path.basename(latest.file);
    out.available = app.isPackaged && latest.buildTime > BUILD_TIME + 120000;
    return out;
  },
  async setFolder(folder) {
    folder = folder.trim() || defaultFolder();
    if (!fs.existsSync(folder)) throw new Error('Essa pasta não existe.');
    fs.writeFileSync(cfgFile(), JSON.stringify(Object.assign(readCfg(), { folder })));
    return updater.check();
  },
  async install() {
    if (!app.isPackaged) throw new Error('No modo de desenvolvimento não dá para instalar; use o app instalado.');
    if (githubMode()) {
      if (gh.state !== 'ready') throw new Error('A atualização ainda está baixando.');
      setTimeout(() => {
        if (srv) srv.close();
        autoUpdater.quitAndInstall(true, true); // instalação silenciosa e reabre o app
      }, 600);
      return;
    }
    const { file } = findLatest(updateFolder());
    const child = spawn(file, ['/S', '--force-run'], { detached: true, stdio: 'ignore' });
    child.unref();
    setTimeout(() => {
      if (srv) srv.close();
      app.quit();
    }, 800);
  }
};

let win;
let srv;

app.on('certificate-error', (event, _wc, url, _err, _cert, callback) => {
  // O servidor usa certificado autoassinado; confiamos apenas no nosso próprio host local.
  if (url.startsWith('https://localhost:') || url.startsWith('https://127.0.0.1:')) {
    event.preventDefault();
    callback(true);
  } else {
    callback(false);
  }
});

async function createWindow() {
  const cloudflaredPath = app.isPackaged ? path.join(process.resourcesPath, 'bin', 'cloudflared.exe') : path.join(__dirname, 'bin', 'cloudflared.exe');
  // backup no Google Drive: o acesso é criptografado pelo Windows; o login abre no navegador do sistema
  const cloud = {
    secure: {
      available: () => safeStorage.isEncryptionAvailable(),
      encrypt: (s) => safeStorage.encryptString(s).toString('base64'),
      decrypt: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')),
    },
    openExternal: (url) => shell.openExternal(url),
    clientFile: path.join(__dirname, 'google-oauth.json'),
  };
  srv = await startServer({ dataDir: path.join(app.getPath('userData'), 'mesa-data'), cloudflaredPath, updater, cloud });

  // Confia somente no certificado gerado por este app, em localhost (inclui conexões WebSocket).
  const norm = (pem) => String(pem || '').replace(/\s+/g, '');
  const ownCert = norm(srv.certPem);
  session.defaultSession.setCertificateVerifyProc((req, cb) => {
    const local = req.hostname === 'localhost' || req.hostname === '127.0.0.1';
    if (local && req.certificate && norm(req.certificate.data) === ownCert) cb(0);
    else cb(-3); // -3 = usar a verificação padrão do Chromium
  });

  // microfone, copiar e tela cheia (o botão Tela cheia da mesa pede a tela inteira; sem isso só o layout mudava)
  const ALLOWED = ['media', 'clipboard-sanitized-write', 'fullscreen'];
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(ALLOWED.includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media' || permission === 'fullscreen');

  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#14110f',
    title: 'Dungeon Desk',
    icon: fs.existsSync(path.join(__dirname, 'build', 'icon.ico')) ? path.join(__dirname, 'build', 'icon.ico') : undefined,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  Menu.setApplicationMenu(null);

  // a página travou ou o processo dela caiu: registra e recarrega (o servidor continua de pé)
  win.webContents.on('render-process-gone', (_e, d) => {
    elog('render-process-gone', `${d.reason} (código ${d.exitCode})`);
    if (d.reason !== 'clean-exit' && win && !win.isDestroyed()) setTimeout(() => win.reload(), 800);
  });
  win.webContents.on('unresponsive', () => elog('unresponsive', 'a janela parou de responder'));

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
    if (input.type === 'keyDown' && input.key === 'F5') win.webContents.reload();
  });

  await win.loadURL(`https://localhost:${srv.port}/gm/?key=${srv.gmKey}`);
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  await createWindow();
  initGithub(); // começa a procurar atualização no GitHub logo ao abrir
});
app.on('window-all-closed', () => {
  if (srv) srv.close();
  app.quit();
});

// exposto para testes
module.exports = { updater };
