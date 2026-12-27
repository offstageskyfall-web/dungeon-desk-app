// Executa o servidor sem Electron (útil para desenvolvimento): npm run server
const path = require('path');
const { startServer } = require('./server');
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));

const insecure = process.env.MDM_HTTP === '1';
const proto = insecure ? 'http' : 'https';
startServer({ dataDir: path.join(__dirname, '..', 'dev-data'), port: Number(process.env.PORT) || 7337, insecure, cloudflaredPath: path.join(__dirname, '..', 'bin', 'cloudflared.exe') }).then((s) => {
  console.log(`Mestre:   ${proto}://localhost:${s.port}/gm/?key=${s.gmKey}`);
  console.log(`Jogadores: ${proto}://localhost:${s.port}/`);
});
