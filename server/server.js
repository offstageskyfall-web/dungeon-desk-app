// Servidor local da mesa: API do mestre, arquivos estáticos e tempo real (Socket.IO).
// Os jogadores acessam pelo navegador em https://<ip-do-mestre>:<porta>/
const express = require('express');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const selfsigned = require('selfsigned');
const { Server } = require('socket.io');
const { Store, defaultTable, cleanTable, cleanCombat } = require('./store');
const { GDrive } = require('./gdrive');
const SRD = require('./data/srd');
const { cleanPack, listUser, loadPacks } = require('./data/packs');
const Dice = require('../public/shared/dice.js');
const Traps = require('./traps');
const Phase = require('./phase');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function lanIPs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

function loadOrCreateCert(dataDir) {
  const file = path.join(dataDir, 'cert.json');
  const ips = lanIPs();
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (c.ips.join(',') === ips.join(',') && c.expires > Date.now() + 86400000) return c;
  } catch {}
  const altNames = [{ type: 2, value: 'localhost' }, { type: 7, ip: '127.0.0.1' }, ...ips.map((ip) => ({ type: 7, ip }))];
  const pems = selfsigned.generate([{ name: 'commonName', value: 'Dungeon Desk' }], {
    days: 825,
    keySize: 2048,
    algorithm: 'sha256',
    extensions: [{ name: 'subjectAltName', altNames }]
  });
  const c = { key: pems.private, cert: pems.cert, ips, expires: Date.now() + 800 * 86400000 };
  fs.writeFileSync(file, JSON.stringify(c));
  return c;
}

const CONDITIONS_HP = (c) => {
  if (!c.maxHp) return '';
  const r = c.hp / c.maxHp;
  if (c.hp <= 0) return 'Caído';
  if (r >= 1) return 'Ileso';
  if (r > 0.5) return 'Ferido';
  if (r > 0.25) return 'Sangrando';
  return 'Quase morto';
};
// id vindo de um cliente: letras, números, - e _ (nada de objetos, números ou nomes especiais do JavaScript)
const okId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id);

const { Tunnel } = require('./tunnel');
// ímã da grade (mesma conta de public/shared/grid-measure.js): canto do token encaixado na malha
function snapTokenPos(x, y, size = 1, gridOff = null) {
  const o = gridOff || { x: 0, y: 0 };
  const half = size / 2;
  const even = Number.isInteger(size) && size % 2 === 0;
  const fit = (c, g) => (even ? Math.round(c - g) + g : Math.floor(c - g) + 0.5 + g);
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return { x: r3(fit(x + half, o.x) - half), y: r3(fit(y + half, o.y) - half) };
}

// Dados aninhados fundo demais (milhares de níveis, vindos de um cliente com defeito ou mal-intencionado) estouram
// a pilha do JSON.stringify: a mesa inteira para de salvar e as listas do Mestre dão erro. O app nunca passa de ~12 níveis.
const MAX_DEPTH = 64;
function tooDeep(...vals) {
  const stack = vals.map((v) => [v, 1]);
  while (stack.length) {
    const [v, d] = stack.pop();
    if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v) || v instanceof ArrayBuffer) continue;
    if (d > MAX_DEPTH) return true;
    if (Array.isArray(v)) for (let i = 0; i < v.length; i++) stack.push([v[i], d + 1]);
    else for (const k of Object.keys(v)) stack.push([v[k], d + 1]);
  }
  return false;
}

function iceServersOf(room) {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const t = room && room.turn;
  if (t && t.urls) {
    list.push({ urls: String(t.urls).split(/[\s,]+/).filter(Boolean), username: t.username || undefined, credential: t.credential || undefined });
  }
  return list;
}

// versão do app (para as notas de atualização)
const APP_VERSION = (() => {
  try {
    return require('../package.json').version;
  } catch {
    return '0.0.0';
  }
})();

async function startServer({ dataDir, port = 7337, insecure = false, cloudflaredPath = null, updater = null, cloud = null } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const store = new Store(path.join(dataDir, 'data.json'));
  const live = store.data.live;
  // marcadores do Caderno saíram da mesa virtual: limpa os que ficaram de versões anteriores
  if (Array.isArray(live.table.pins)) live.table.pins = live.table.pins.filter((p) => p && (p.kind === 'sound' || p.kind === 'memo'));
  // o pincel de névoa antigo foi removido (fica a névoa dinâmica: visão, paredes e luz); máscara antiga não vale mais
  live.table.fog = null;
  const gmKey = crypto.randomBytes(16).toString('hex');
  const { key, cert } = loadOrCreateCert(dataDir);

  const app = express();
  // ---------- Backup da campanha: importar (antes do limite de 40 MB, porque um backup com mapas é maior) ----------
  app.post('/api/gm/backup/import', (req, res, next) => (req.get('x-gm-key') === gmKey ? next() : res.status(401).json({ error: 'Não autorizado' })), express.json({ limit: '1gb' }), (req, res) => {
    if (tooDeep(req.body)) return res.status(400).json({ error: 'Backup inválido' });
    try {
      res.json(importBackup(req.body, { loadTable: req.query.table === '1' }));
    } catch (e) {
      res.status(400).json({ error: e.message || 'Backup inválido' });
    }
  });
  // ---------- Livros em PDF do Mestre (leitor dentro do app) ----------
  // Ficam em dados/books, fora dos backups de campanha (são do Mestre, não de uma campanha, e podem ser grandes).
  const booksDir = path.join(dataDir, 'books');
  fs.mkdirSync(booksDir, { recursive: true });
  const booksIndex = path.join(booksDir, 'books.json');
  // ---------- Conteúdo importado pelo Mestre (soma-se ao núcleo SRD; fica fora do app e sobrevive às atualizações) ----------
  const contentDir = path.join(dataDir, 'conteudo');
  fs.mkdirSync(contentDir, { recursive: true });
  SRD.reload(contentDir);
  const readBooks = () => {
    try {
      const l = JSON.parse(fs.readFileSync(booksIndex, 'utf8'));
      return Array.isArray(l) ? l.filter((b) => b && typeof b.id === 'string' && /^[\w-]+$/.test(b.id)) : [];
    } catch {
      return [];
    }
  };
  const writeBooks = (list) => {
    fs.writeFileSync(booksIndex + '.tmp', JSON.stringify(list, null, 1));
    fs.renameSync(booksIndex + '.tmp', booksIndex);
  };
  const gmGate = (req, res, next) => (req.get('x-gm-key') === gmKey ? next() : res.status(401).json({ error: 'Não autorizado' }));
  // envio: o corpo é o próprio arquivo (sem JSON/base64), gravado aos poucos no disco
  app.post('/api/gm/books', gmGate, (req, res) => {
    const id = Store.id();
    const tmp = path.join(booksDir, id + '.part');
    const out = fs.createWriteStream(tmp);
    const MAX = 1024 * 1024 * 1024;
    let size = 0;
    let head = Buffer.alloc(0);
    let failed = false;
    const fail = (status, msg) => {
      if (failed) return;
      failed = true;
      out.destroy();
      fs.rm(tmp, { force: true }, () => {});
      if (!res.headersSent) res.status(status).json({ error: msg });
    };
    req.on('data', (chunk) => {
      size += chunk.length;
      if (head.length < 5) head = Buffer.concat([head, chunk.subarray(0, 5)]);
      if (size > MAX) {
        fail(413, 'Arquivo grande demais (máximo 1 GB)');
        req.destroy();
      }
    });
    req.on('aborted', () => fail(400, 'Envio interrompido'));
    req.pipe(out);
    out.on('error', () => fail(500, 'Não foi possível gravar o arquivo'));
    out.on('finish', () => {
      if (failed) return;
      if (head.subarray(0, 5).toString('latin1') !== '%PDF-') return fail(400, 'Este arquivo não é um PDF');
      fs.renameSync(tmp, path.join(booksDir, id + '.pdf'));
      let name = '';
      try {
        name = decodeURIComponent(req.get('x-file-name') || '');
      } catch {}
      name = name.replace(/\.pdf$/i, '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120) || 'Livro sem nome';
      const book = { id, name, size, pages: 0, lastPage: 1, bookmarks: [], added: Date.now(), opened: 0 };
      const list = readBooks();
      list.push(book);
      writeBooks(list);
      res.json(book);
    });
  });
  app.get('/api/gm/books', gmGate, (_req, res) =>
    res.json(readBooks().filter((b) => fs.existsSync(path.join(booksDir, b.id + '.pdf'))).map((b) => Object.assign({}, b, { cover: fs.existsSync(path.join(booksDir, b.id + '.jpg')) })))
  );
  // capa (1ª página em miniatura) guardada como imagem: a biblioteca mostra na hora, sem abrir o PDF.
  // Para <img> aceita a chave na própria URL (só o app do Mestre conhece).
  app.get('/api/gm/books/:id/cover', (req, res) => {
    if (req.get('x-gm-key') !== gmKey && req.query.k !== gmKey) return res.status(401).end();
    if (!/^[\w-]+$/.test(req.params.id)) return res.status(404).end();
    const fp = path.join(booksDir, req.params.id + '.jpg');
    if (!fs.existsSync(fp)) return res.status(404).end();
    res.sendFile(fp, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000' } });
  });
  app.put('/api/gm/books/:id/cover', gmGate, express.raw({ type: 'image/jpeg', limit: '3mb' }), (req, res) => {
    if (!/^[\w-]+$/.test(req.params.id) || !fs.existsSync(path.join(booksDir, req.params.id + '.pdf'))) return res.status(404).end();
    if (!Buffer.isBuffer(req.body) || req.body.length < 100 || req.body[0] !== 0xff || req.body[1] !== 0xd8) return res.status(400).json({ error: 'Imagem inválida' });
    fs.writeFileSync(path.join(booksDir, req.params.id + '.jpg'), req.body);
    res.json({ ok: true });
  });
  // o arquivo em si: aceita pedidos de intervalo (Range), então o leitor abre um livro de centenas de MB sem baixar tudo
  app.get('/api/gm/books/:id/file', gmGate, (req, res) => {
    if (!/^[\w-]+$/.test(req.params.id)) return res.status(404).end();
    const fp = path.join(booksDir, req.params.id + '.pdf');
    if (!fs.existsSync(fp)) return res.status(404).end();
    res.sendFile(fp, { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' } });
  });
  app.patch('/api/gm/books/:id', gmGate, express.json(), (req, res) => {
    const list = readBooks();
    const b = list.find((x) => x.id === req.params.id);
    if (!b) return res.status(404).json({ error: 'Livro não encontrado' });
    const v = req.body || {};
    const int = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));
    if (typeof v.name === 'string' && v.name.trim()) b.name = v.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120);
    if ('pages' in v) b.pages = int(v.pages, 0, 100000);
    if ('lastPage' in v) b.lastPage = int(v.lastPage, 1, 100000);
    if ('opened' in v) b.opened = Date.now();
    if (Array.isArray(v.bookmarks)) {
      b.bookmarks = v.bookmarks
        .filter((m) => m && typeof m === 'object')
        .slice(0, 200)
        .map((m) => ({ page: int(m.page, 1, 100000), title: String(m.title || '').replace(/[\u0000-\u001f]/g, '').slice(0, 80) }));
    }
    writeBooks(list);
    res.json(b);
  });
  app.delete('/api/gm/books/:id', gmGate, (req, res) => {
    const list = readBooks();
    const i = list.findIndex((x) => x.id === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'Livro não encontrado' });
    list.splice(i, 1);
    writeBooks(list);
    fs.rm(path.join(booksDir, req.params.id + '.pdf'), { force: true }, () => {});
    fs.rm(path.join(booksDir, req.params.id + '.jpg'), { force: true }, () => {});
    res.json({ ok: true });
  });
  app.use(express.json({ limit: '40mb' }));
  app.get('/', (_req, res) => res.redirect('/player/'));
  app.use(express.static(PUBLIC_DIR));
  app.use('/uploads', express.static(uploadsDir));

  // ---------- API pública (tela de entrada do jogador) ----------
  app.get('/api/public/room', (req, res) => {
    const camp = store.get('campaigns', store.data.activeCampaignId);
    const cid = String(req.query.cid || '');
    res.json({
      campaign: camp ? camp.name : null,
      needsPassword: !!live.room.password,
      // todas as fichas da campanha. O link pela internet muda a cada vez (e o navegador troca a identidade do jogador),
      // então a ficha de outro aparelho/link pode ser reassumida; só fica bloqueada se o dono estiver na mesa agora.
      characters: camp
        ? store.list('characters', { campaignId: camp.id })
            .map((c) => ({ id: c.id, name: c.name, player: c.player || '', cls: c.cls, race: c.race, level: c.level, color: c.color, portrait: c.portrait || null, ac: c.ac, hp: c.hp, maxHp: c.maxHp, mine: !!cid && c.owner === cid, busy: !!c.owner && c.owner !== cid && ownerOnline(c.owner) }))
        : []
    });
  });

  // Compêndio para a ficha de personagem (pacotes + magias próprias do mestre)
  app.get('/api/public/compendium', (_req, res) => {
    const P = SRD.packs;
    res.json({
      packs: P.packs, races: P.races, classes: P.classes, subclasses: P.subclasses, backgrounds: P.backgrounds, feats: P.feats, classInfo: SRD.tables.classInfo || {}, magicItems: P.magicItems,
      spells: [...store.list('spells'), ...SRD.spells]
    });
  });

  // Criaturas para as invocações e a Forma Selvagem dos jogadores: só as do compêndio (as criadas pelo Mestre ficam só com ele)
  const artOf = (id) => {
    const a = store.get('monsterArt', id);
    return a ? { img: a.url, clearBg: !!a.clearBg && a.clearBg !== 'False' } : {};
  };
  const bookCreatures = () => SRD.monsters.filter((m) => !m.alias && m.builtin);
  app.get('/api/public/creatures', (_req, res) => {
    res.json(bookCreatures().map((m) => Object.assign({ icon: m.icon, id: m.id, name: m.name, size: m.size, type: m.type, cr: m.cr, ac: m.ac, hp: m.hp, speed: m.speed }, artOf(m.id))));
  });
  app.get('/api/public/creature/:id', (req, res) => {
    const m = bookCreatures().find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ error: 'Criatura não encontrada' });
    res.json(Object.assign({}, m, artOf(m.id)));
  });

  // ---------- API do mestre ----------
  const gmOnly = (req, res, next) => (req.get('x-gm-key') === gmKey ? next() : res.status(401).json({ error: 'Não autorizado' }));
  app.use('/api/gm', gmOnly);

  // Atualização do app (só no app instalado; o Electron fornece o `updater`)
  app.get('/api/gm/update', async (req, res) => {
    if (!updater) return res.json({ supported: false, reason: 'Disponível só no app instalado.' });
    try {
      res.json(Object.assign({ supported: true }, await updater.check({ force: req.query.force === '1' })));
    } catch (e) {
      res.json({ supported: true, error: e.message });
    }
  });
  app.post('/api/gm/update/folder', express.json(), async (req, res) => {
    if (!updater) return res.status(400).json({ error: 'Indisponível' });
    try {
      res.json(Object.assign({ supported: true }, await updater.setFolder(String((req.body && req.body.folder) || ''))));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/gm/update/install', async (_req, res) => {
    if (!updater) return res.status(400).json({ error: 'Indisponível' });
    try {
      await updater.install();
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get('/api/gm/info', (_req, res) => {
    const p = server.address().port;
    res.json({ port: p, ips: lanIPs(), urls: lanIPs().map((ip) => `${insecure ? 'http' : 'https'}://${ip}:${p}/`), activeCampaignId: store.data.activeCampaignId, room: live.room, version: APP_VERSION, recovered: store.recovered });
  });
  // ---------- Backups automáticos (pasta backups/ ao lado dos dados) ----------
  app.get('/api/gm/backups', (_req, res) => res.json({ list: store.listBackups(), dir: store.backupDir }));
  app.post('/api/gm/backups', (_req, res) => {
    try {
      res.json({ ok: true, name: store.backup('manual') });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
  app.post('/api/gm/backups/restore', (req, res) => {
    try {
      store.restore(String(req.body.name || ''));
      store.recovered = null;
      res.json({ ok: true });
      // todo mundo recarrega com os dados restaurados
      setTimeout(() => io.emit('app:reload'), 200);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  // ---------- Backup na nuvem (Google Drive) ----------
  const drive = new GDrive({ dataDir, store, uploadsDir, booksDir, contentDir, secure: cloud && cloud.secure, openExternal: cloud && cloud.openExternal, clientFile: (cloud && cloud.clientFile) || path.join(__dirname, '..', 'google-oauth.json'), urls: (cloud && cloud.urls) || {} });
  const cloudSync = (reason) =>
    drive.sync(reason).catch((e) => console.error('[nuvem] envio falhou:', e.message));
  // depois de cada backup local (diário, de sessão ou manual), a cópia vai também para o Drive
  store.onBackup = (kind) => {
    if (kind === 'dia' || kind === 'sessao' || kind === 'manual') cloudSync(kind);
  };
  // ao abrir: se faz mais de 12 h desde o último envio, envia (com calma, depois de o app carregar)
  setTimeout(() => {
    const s = drive.status();
    if (s.connected && (!s.lastSync || Date.now() - s.lastSync > 12 * 3600 * 1000)) cloudSync('inicio');
  }, 60 * 1000).unref();
  app.get('/api/gm/cloud', (_req, res) => res.json(drive.status()));
  app.post('/api/gm/cloud/connect', async (_req, res) => {
    try {
      const r = await drive.connect();
      res.json(Object.assign({ ok: true }, r));
      cloudSync('manual');
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/gm/cloud/disconnect', async (_req, res) => {
    await drive.disconnect();
    res.json({ ok: true });
  });
  app.post('/api/gm/cloud/sync', async (_req, res) => {
    try {
      res.json(await drive.sync('manual'));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.get('/api/gm/cloud/snapshots', async (_req, res) => {
    try {
      res.json({ list: await drive.snapshots() });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/gm/cloud/restore', async (req, res) => {
    try {
      const name = await drive.fetchSnapshot(String(req.body.id || ''));
      SRD.reload(contentDir);
      store.restore(name);
      store.recovered = null;
      res.json({ ok: true });
      setTimeout(() => io.emit('app:reload'), 200);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/gm/backups/dismiss', (_req, res) => {
    store.recovered = null;
    res.json({ ok: true });
  });
  app.post('/api/gm/active', (req, res) => {
    const next = req.body.id || null;
    const prev = store.data.activeCampaignId || null;
    // cada campanha tem a sua mesa virtual (mapa, tokens, sons, cenas): trocar de campanha guarda uma e traz a outra
    if (prev && next && prev !== next) switchCampaignTable(prev, next);
    store.data.activeCampaignId = next;
    store.save();
    res.json({ ok: true });
  });
  app.post('/api/gm/room', (req, res) => {
    if ('password' in req.body) live.room.password = String(req.body.password || '');
    if ('turn' in req.body) {
      const t = req.body.turn || {};
      live.room.turn = { urls: String(t.urls || '').trim(), username: String(t.username || ''), credential: String(t.credential || '') };
      io.emit('ice', iceServersOf(live.room));
    }
    store.save();
    res.json(live.room);
  });
  app.get('/api/gm/tunnel', (_req, res) => res.json(Object.assign({ available: tunnel.available() }, tunnel.state)));
  app.post('/api/gm/tunnel', (req, res) => {
    const st = req.body.action === 'stop' ? tunnel.stop() : tunnel.start();
    res.json(Object.assign({ available: tunnel.available() }, st));
  });
  app.get('/api/gm/srd/:kind', (req, res) => res.json(['monsters', 'spells', 'tables'].includes(req.params.kind) ? SRD[req.params.kind] : []));
  // o que as campanhas usam e não está instalado (ex.: ficha com uma subclasse de um arquivo que ainda não foi importado).
  // Nada é apagado: os identificadores ficam guardados e voltam a funcionar quando o conteúdo é importado.
  function missingContent() {
    const P = SRD.packs;
    const has = Object.fromEntries(['races', 'classes', 'subclasses', 'backgrounds', 'feats'].map((k) => [k, new Set(P[k].map((x) => x.id))]));
    const subs = new Set(P.races.flatMap((r) => (r.subraces || []).map((s) => s.id)));
    const spells = new Set([...SRD.spells, ...store.list('spells')].map((x) => x.id));
    const mons = new Set([...SRD.monsters, ...store.list('monsters')].map((x) => x.id));
    const lost = (set, id) => !!id && !set.has(id);
    const chars = store.list('characters').filter((c) => {
      const s = c.sheet;
      if (!s || typeof s !== 'object') return false;
      const sp = s.spells || {};
      const multi = Array.isArray(s.multi) ? s.multi.filter(Boolean) : [];
      const feats = Object.values(s.asi || {}).map((a) => a && a.type === 'feat' && a.featId);
      const all = [sp.cantrips, sp.known, sp.prepared, Object.values(s.arcanum || {})].flatMap((l) => (Array.isArray(l) ? l : []));
      return lost(has.races, s.raceId) || lost(subs, s.subraceId) || [s, ...multi].some((x) => lost(has.classes, x.classId) || lost(has.subclasses, x.subclassId)) ||
        lost(has.backgrounds, s.backgroundId) || [s.raceFeatId, ...feats].some((f) => lost(has.feats, f)) || all.some((id) => lost(spells, id));
    }).map((c) => c.name || 'Sem nome');
    const enc = store.list('encounters').filter((e) => (Array.isArray(e.monsters) ? e.monsters : []).some((x) => x && lost(mons, x.monsterId))).map((e) => e.name || 'Sem nome');
    const tokens = [...(live.table.tokens || []), ...((live.combat && live.combat.combatants) || [])].filter((x) => x && lost(mons, x.monsterId)).length;
    return { characters: chars, encounters: enc, tokens };
  }
  const corePacks = loadPacks(); // só o núcleo, para mostrar o que vem no app
  const contentInfo = () => {
    const core = corePacks;
    return { core: Object.fromEntries(['races', 'classes', 'subclasses', 'backgrounds', 'feats', 'spells', 'monsters', 'magicItems'].map((k) => [k, core[k].length])), imported: listUser(contentDir), missing: missingContent() };
  };
  // recarrega o compêndio e todas as telas abertas (Mestre e jogadores)
  const contentChanged = () => {
    SRD.reload(contentDir);
    setTimeout(() => io.emit('app:reload'), 200);
  };
  app.get('/api/gm/content', (_req, res) => res.json(contentInfo()));
  app.post('/api/gm/content', (req, res) => {
    try {
      if (tooDeep(req.body)) throw new Error('Arquivo inválido');
      const r = cleanPack(req.body, String(req.query.name || ''));
      const dest = path.join(contentDir, r.data.meta.id + '.json');
      fs.writeFileSync(dest + '.tmp', JSON.stringify(r.data));
      fs.renameSync(dest + '.tmp', dest);
      contentChanged();
      res.json({ ok: true, name: r.data.meta.name, counts: r.counts, skipped: r.skipped });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/gm/content/:id', (req, res) => {
    const id = String(req.params.id);
    const f = path.join(contentDir, id + '.json');
    if (!/^[\w-]+$/.test(id) || !fs.existsSync(f)) return res.status(404).json({ error: 'Conteúdo não encontrado' });
    fs.unlinkSync(f);
    contentChanged();
    res.json({ ok: true });
  });
  // imagens e vídeos curtos em loop (mapas animados, tokens animados)
  const saveImage = (dataUrl) => {
    const m = /^data:((?:image\/(png|jpe?g|webp|gif))|(?:video\/(webm|mp4)));base64,(.+)$/.exec(dataUrl || '');
    if (!m) return null;
    const kind = m[2] || m[3];
    const ext = kind === 'jpeg' ? 'jpg' : kind;
    m[3] = m[4];
    const name = Store.id() + '.' + ext;
    fs.writeFileSync(path.join(uploadsDir, name), Buffer.from(m[3], 'base64'));
    return '/uploads/' + name;
  };
  // áudio para os sons posicionais do mapa (mp3, ogg, wav, m4a, webm)
  app.post('/api/gm/upload-audio', (req, res) => {
    const m = /^data:audio\/(mpeg|mp3|ogg|wav|x-wav|wave|mp4|x-m4a|aac|webm);base64,(.+)$/.exec(req.body.dataUrl || '');
    if (!m) return res.status(400).json({ error: 'Arquivo de áudio inválido (use MP3, OGG, WAV, M4A ou WEBM)' });
    const ext = { mpeg: 'mp3', mp3: 'mp3', ogg: 'ogg', wav: 'wav', 'x-wav': 'wav', wave: 'wav', mp4: 'm4a', 'x-m4a': 'm4a', aac: 'aac', webm: 'webm' }[m[1]];
    const name = Store.id() + '.' + ext;
    fs.writeFileSync(path.join(uploadsDir, name), Buffer.from(m[2], 'base64'));
    res.json({ url: '/uploads/' + name });
  });
  app.post('/api/gm/upload', (req, res) => {
    const url = saveImage(req.body.dataUrl);
    if (!url) return res.status(400).json({ error: 'Arquivo inválido (use PNG, JPG, WEBP, GIF, ou vídeo WEBM/MP4)' });
    res.json({ url });
  });
  app.get('/api/gm/data/:col', (req, res) => {
    if (!store.has(req.params.col)) return res.status(404).end();
    res.json(store.list(req.params.col, { campaignId: req.query.campaignId }));
  });
  app.post('/api/gm/data/:col', (req, res) => {
    if (!store.has(req.params.col)) return res.status(404).end();
    if (tooDeep(req.body)) return res.status(400).json({ error: 'Dados inválidos' });
    const item = store.upsert(req.params.col, req.body);
    if (req.params.col === 'characters') {
      syncCharacterTokens(item);
      syncCharacterCombat(item);
      if (item.owner) io.to('u:' + item.owner).emit('sheet:changed', { id: item.id, by: 'gm' });
      if (live.table.tokens.some((t) => t.characterId === item.id)) broadcastTable();
      portraitsChanged();
    }
    res.json(item);
  });
  // ---------- Backup da campanha: exportar (campanha + tudo dela + monstros/magias próprios + imagens usadas) ----------
  const BACKUP_COLS = ['sessions', 'npcs', 'locations', 'characters', 'encounters', 'handouts', 'notes'];
  app.get('/api/gm/backup/:id', (req, res) => {
    const camp = store.get('campaigns', req.params.id);
    if (!camp) return res.status(404).json({ error: 'Campanha não encontrada' });
    const data = { campaign: camp, monsters: store.list('monsters'), spells: store.list('spells'), monsterArt: store.list('monsterArt') };
    for (const c of BACKUP_COLS) data[c] = store.list(c, { campaignId: camp.id });
    // estado atual da mesa virtual (mapas, camadas, paredes, névoa, tokens, desenhos, áreas, sons do mapa).
    // A mesa é uma só no app: vai junto no backup da campanha que está aberta.
    if (camp.id === store.data.activeCampaignId) data.table = JSON.parse(JSON.stringify(live.table));
    // imagens enviadas que aparecem em qualquer parte do backup
    const files = {};
    const text = JSON.stringify(data);
    for (const m of text.matchAll(/\/uploads\/([A-Za-z0-9_.-]+)/g)) {
      const name = m[1];
      if (files[name]) continue;
      const fp = path.join(uploadsDir, name);
      if (fs.existsSync(fp)) files[name] = fs.readFileSync(fp).toString('base64');
    }
    const out = { format: 'dungeon-desk-backup', version: 1, created: new Date().toISOString(), data, files };
    const safe = String(camp.name || 'campanha').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'campanha';
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${safe}.ddesk"`);
    res.send(JSON.stringify(out));
  });
  // importa como CÓPIA: todos os ids ganham novos valores (nunca sobrescreve nada)
  function importBackup(b, { loadTable = false } = {}) {
    const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
    if (!isObj(b) || b.format !== 'dungeon-desk-backup' || !isObj(b.data) || !isObj(b.data.campaign)) throw new Error('Este arquivo não é um backup do Dungeon Desk');
    // listas do arquivo: só objetos (um item vazio parava a importação no meio, com a campanha já criada pela metade)
    const d = Object.assign({}, b.data);
    for (const c of [...BACKUP_COLS, 'monsters', 'spells', 'monsterArt']) d[c] = Array.isArray(d[c]) ? d[c].filter(isObj) : [];
    const docs = [d.campaign, ...BACKUP_COLS.flatMap((c) => d[c]), ...d.monsters, ...d.spells, ...d.monsterArt];
    // monstros e magias próprios que já existem aqui (mesmo id) não são duplicados
    const existing = new Set([...store.list('monsters'), ...store.list('spells'), ...store.list('monsterArt')].map((x) => x.id));
    const map = new Map();
    for (const doc of docs) {
      if (typeof doc.id !== 'string') delete doc.id; // id que não é texto: ganha um novo ao gravar
      else if (doc.id && !existing.has(doc.id)) map.set(doc.id, Store.id());
    }
    let text = JSON.stringify(d);
    for (const [a, z] of map) text = text.split(`"${a}"`).join(`"${z}"`);
    const nd = JSON.parse(text);
    // imagens: grava as que não existem (os nomes são aleatórios, então não colidem)
    let nfiles = 0;
    for (const [name, b64] of Object.entries(b.files || {})) {
      if (!/^[A-Za-z0-9_.-]+$/.test(name)) continue;
      const fp = path.join(uploadsDir, name);
      if (!fs.existsSync(fp)) {
        fs.writeFileSync(fp, Buffer.from(String(b64), 'base64'));
        nfiles++;
      }
    }
    const camp = nd.campaign;
    if (store.list('campaigns').some((c) => c.name === camp.name)) camp.name = `${camp.name} (cópia)`;
    store.upsert('campaigns', camp);
    let n = 0;
    for (const c of BACKUP_COLS) for (const doc of nd[c]) {
      delete doc.owner; // dono era um jogador da outra mesa
      store.upsert(c, Object.assign(doc, { campaignId: camp.id }));
      n++;
    }
    for (const c of ['monsters', 'spells', 'monsterArt']) for (const doc of nd[c]) if (!doc.id || !store.get(c, doc.id)) store.upsert(c, doc);
    // mesa virtual do backup: substitui a mesa atual só se o Mestre pediu (antes, guarda um backup automático)
    let table = false;
    if (loadTable && nd.table && typeof nd.table === 'object' && !Array.isArray(nd.table)) {
      store.backup('antes');
      // listas da mesa só com itens válidos (um item vazio no arquivo travava a mesa de todos)
      const t = cleanTable(nd.table);
      t.seats = {}; // as cadeiras eram de jogadores da outra mesa
      for (const tok of t.tokens || []) if (tok && tok.owner && !tok.characterId) delete tok.owner;
      for (const k of Object.keys(live.table)) delete live.table[k];
      Object.assign(live.table, defaultTable(), t);
      broadcastTable();
      io.emit('explored', live.table.explored || null);
      table = true;
    }
    return { id: camp.id, name: camp.name, items: n, files: nfiles, table };
  }
  app.delete('/api/gm/data/:col/:id', (req, res) => {
    if (!store.has(req.params.col)) return res.status(404).end();
    store.remove(req.params.col, req.params.id);
    res.json({ ok: true });
  });

  // ---------- HTTPS ----------
  // MDM_HTTP=1 → HTTP puro (apenas para desenvolvimento em localhost).
  const server = insecure ? require('http').createServer(app) : https.createServer({ key, cert }, app);
  await new Promise((resolve, reject) => {
    let p = port;
    const tryListen = () => {
      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && p < port + 20) {
          p++;
          tryListen();
        } else reject(err);
      });
      server.listen(p, '0.0.0.0', resolve);
    };
    tryListen();
  });

  // ---------- Tempo real ----------
  // batimento padrão (25 s + 20 s): um batimento mais curto derrubava aparelhos ocupados (celular lento, aba pesada)
  // sem a internet ter caído. Conexão morta é percebida pelo cliente quando a rede volta (evento online) e no app voltar.
  const io = new Server(server, { maxHttpBufferSize: 5e6 });
  const tunnel = new Tunnel({
    binPath: cloudflaredPath,
    localUrl: `${insecure ? 'http' : 'https'}://localhost:${server.address().port}`,
    onChange: (st) => io.to('gm').emit('tunnel', Object.assign({ available: true }, st))
  });
  const presence = new Map(); // clientId -> {id,name,gm,characterId,color,voice,muted,sockets}
  // Quando a conexão com o servidor cai sozinha (internet ou túnel oscilando), a pessoa continua na mesa
  // e na voz por alguns segundos: se voltar a tempo, o áudio direto com os colegas nem chega a cortar.
  // tolerância de queda: quem cai e volta dentro dela continua na mesa, na cadeira e na voz (os colegas nem
  // percebem). 45 s cobre trocar de wi-fi para 4G, elevador, túnel, roteador reiniciando.
  const PRESENCE_GRACE_MS = 45000;
  const goneTm = new Map(); // clientId -> timer da saída adiada
  // Foto do jogador em todas as miniaturas (voz, câmeras, cadeiras, fila de chamados): a arte do personagem;
  // sem ela, a imagem do token dele na mesa (vídeo não serve de miniatura)
  const portraitOf = (u) => {
    if (!u) return null;
    const ch = u.characterId ? store.get('characters', u.characterId) : null;
    if (ch && ch.portrait) return ch.portrait;
    const toks = (live && live.table && live.table.tokens) || [];
    const t = toks.find((k) => !k.summonOf && ((u.characterId && k.characterId === u.characterId) || k.owner === u.id));
    return t && t.img && !/\.(webm|mp4|mov|m4v)(\?|$)/i.test(t.img) ? t.img : null;
  };
  const presencePublic = ({ sockets, page, ...x }) => Object.assign(x, { portrait: portraitOf(x) });
  const ownerOnline = (id) => {
    const pr = presence.get(id);
    return !!(pr && pr.sockets && pr.sockets.size);
  };
  // jogador assume uma ficha: livre, já é dele, ou de um dono que não está na mesa (outro link/aparelho) -> passa a ser dele
  const claimCharacter = (ch, clientId) => {
    if (!ch) return null;
    if (ch.owner && ch.owner !== clientId) {
      if (ownerOnline(ch.owner)) return null;
      // quem criou a ficha continua registrado: quem só assumiu o personagem não pode apagá-la
      ch = store.upsert('characters', { id: ch.id, owner: clientId, createdBy: ch.createdBy || ch.owner });
    }
    return ch;
  };

  // ---- Mapas em camadas (andares): cada mapa pode ser escondido; tokens de um andar escondido somem para os jogadores ----
  const mkId = () => 'ly' + Math.random().toString(36).slice(2, 9);
  function ensureMaps(migrate = false) {
    const t = live.table;
    if (!Array.isArray(t.maps)) t.maps = [];
    if (migrate && !t.maps.length && t.mapUrl) t.maps = [{ id: mkId(), url: t.mapUrl, name: 'Mapa', visible: true }]; // mesa salva no formato antigo
    if (t.activeLayer && !t.maps.some((m) => m.id === t.activeLayer)) t.activeLayer = null;
    if (!t.activeLayer && t.maps.length) t.activeLayer = t.maps[t.maps.length - 1].id;
    const vis = t.maps.filter((m) => m.visible !== false);
    t.mapUrl = vis.length ? vis[0].url : ''; // compatibilidade com versões antigas
  }
  ensureMaps(true);
  // tokens presos a outro (attachTo = id do "pai": montaria, marcador): andam junto quando o pai anda.
  // Devolve os que mudaram de lugar (inclusive os presos aos presos).
  function moveKids(tok, dx, dy, seen = new Set()) {
    if ((!dx && !dy) || seen.has(tok.id)) return [];
    seen.add(tok.id);
    const out = [];
    for (const k of live.table.tokens) {
      if (k.attachTo !== tok.id || seen.has(k.id)) continue;
      k.x = Math.round((k.x + dx) * 1000) / 1000;
      k.y = Math.round((k.y + dy) * 1000) / 1000;
      out.push(k, ...moveKids(k, dx, dy, seen));
    }
    return out;
  }
  // prender um token a outro: o pai precisa existir e não pode criar um laço (A preso em B preso em A)
  function validAttach(id, to) {
    if (typeof to !== 'string' || !to || to === id) return null;
    let cur = live.table.tokens.find((t) => t.id === to);
    for (let i = 0; cur && i < 50; i++) {
      if (cur.id === id) return null;
      cur = cur.attachTo ? live.table.tokens.find((t) => t.id === cur.attachTo) : null;
    }
    return live.table.tokens.some((t) => t.id === to) ? to : null;
  }
  const layerHidden = (id) => !!id && live.table.maps.some((m) => m.id === id && m.visible === false);
  // ---- segunda fase: a criatura cai a 0 PV e volta com outra ficha (server/phase.js) ----
  const monsterOf = (x) => (x && x.monsterId ? store.get('monsters', x.monsterId) || (SRD.monsters || []).find((m) => m.id === x.monsterId) || null : null);
  // a segunda forma do token vale primeiro (null = desligada nele); sem ela, a da criatura no Bestiário
  const phaseOf = (x) => {
    if (!x || x.characterId || x.summonOf || x.isLight || x.isPlayer) return null;
    const mon = monsterOf(x);
    const p = Phase.cleanPhase(x.phase2 !== undefined ? x.phase2 : mon && mon.phase2);
    return p && p.on ? p : null;
  };
  // ficha que vale agora para um token (a da segunda fase, se ele já voltou)
  const sheetOf = (x) => (x && x.phaseOn && phaseOf(x) ? Phase.mergePhase(monsterOf(x), phaseOf(x)) : monsterOf(x));
  const resizeToken = (tok, size) => {
    const old = Number(tok.size) || 1;
    if (!(size > 0) || size === old) return;
    tok.x += (old - size) / 2;
    tok.y += (old - size) / 2;
    tok.size = size;
    if (live.table.snap) Object.assign(tok, snapTokenPos(tok.x, tok.y, size, live.table.gridOff));
  };
  // tok: token na mesa; c: a entrada dele no combate (um dos dois pode faltar). Devolve true se a fase mudou
  const startPhase = (tok, c, prevHp) => {
    const host = tok || c;
    const p = host && !host.phaseOn ? phaseOf(host) : null;
    if (!p) return false;
    const mon = monsterOf(host);
    const first = (...v) => v.find((x) => x !== null && x !== undefined && x !== '');
    const maxHp = Number(first(c && c.maxHp, tok && tok.maxHp, mon && mon.hp)) || null;
    const ac = first(c && c.ac, tok && tok.ac, mon && mon.ac) ?? null;
    host.phasePrev = { name: host.name, hp: Number(prevHp) > 0 ? Number(prevHp) : maxHp, maxHp, ac, conditions: (host.conditions || []).slice() };
    const now = { hp: p.hp || maxHp || 1, maxHp: p.hp || maxHp || 1, ac: p.ac ?? ac, phaseOn: true, name: Phase.phaseName(host.name, p) };
    if (p.clearConds) now.conditions = [];
    if (tok) {
      Object.assign(tok.phasePrev, { img: tok.img || null, clearBg: !!tok.clearBg, size: Number(tok.size) || 1 });
      const d = { id: tok.id, fx: p.fx, from: { name: tok.name, img: tok.img || null, clearBg: !!tok.clearBg, color: tok.color, rotation: tok.rotation || 0, size: Number(tok.size) || 1, x: tok.x, y: tok.y } };
      Object.assign(tok, now);
      if (p.img) Object.assign(tok, { img: p.img, clearBg: p.clearBg });
      if (p.size) resizeToken(tok, Phase.SIZE_SQ[p.size]);
      tok.phasePrev.shift = [tok.x - d.from.x, tok.y - d.from.y]; // o que andou ao mudar de tamanho (para voltar ao lugar)
      // a animação chega antes da mesa nova, e só para quem enxerga o token
      io.to('gm').emit('token:phase', d);
      if (!tok.hidden && (tok.owner || !layerHidden(tok.layer))) for (const s of io.sockets.sockets.values()) if (s.data.user && !s.data.user.gm && seesToken(tok, s.data.user)) s.emit('token:phase', d);
      // e a arte da forma nova sai do token para todos (menos se o Mestre o deixou escondido)
      if (tok.img) (tok.hidden || layerHidden(tok.layer) || (tok.onlyFor || []).length ? io.to('gm') : io).emit('phase:show', { id: tok.id, img: tok.img, name: tok.showName === false ? '' : tok.name, clearBg: !!tok.clearBg, color: tok.color || '#888' });
    } else io.to('gm').emit('token:phase', { cb: c.id });
    if (c) Object.assign(c, now, now.conditions ? { conditions: [] } : {});
    return true;
  };
  const backPhase = (tok, c) => {
    const host = tok || c;
    const v = host && host.phaseOn && host.phasePrev;
    if (!v) return false;
    const base = { name: v.name, hp: v.hp, maxHp: v.maxHp, ac: v.ac, conditions: (v.conditions || []).slice() };
    if (tok) {
      const [dx, dy] = v.shift || [0, 0];
      Object.assign(tok, base, { img: v.img, clearBg: v.clearBg, size: v.size, x: tok.x - dx, y: tok.y - dy, conditions: base.conditions.slice() });
    }
    if (c) Object.assign(c, base);
    for (const x of [tok, c]) if (x) {
      delete x.phaseOn;
      delete x.phasePrev;
    }
    return true;
  };
  // depois de cada mudança no combate: quem acabou de chegar a 0 PV e tem segunda fase volta
  const phaseCheck = (prevList) => {
    const before = new Map((prevList || []).map((c) => [c.id, c]));
    let rose = false;
    for (const c of live.combat.combatants) {
      const old = before.get(c.id);
      const tok = (c.tokenId && live.table.tokens.find((t) => t.id === c.tokenId)) || null;
      const on = !!(tok ? tok.phaseOn : old && old.phaseOn);
      if (on !== !!c.phaseOn) {
        // lista enviada antes de o Mestre receber a troca de fase (dois cliques seguidos): vale o que já está aqui
        if (old && !!old.phaseOn === on) for (const k of ['name', 'hp', 'maxHp', 'ac', 'conditions']) c[k] = old[k];
        if (on) c.phaseOn = true;
        else delete c.phaseOn;
        continue;
      }
      if (old && c.maxHp && Number(old.hp) > 0 && !(Number(c.hp) > 0)) rose = startPhase(tok, c, old.hp) || rose;
    }
    return rose;
  };
  // token "só para alguns": aparece apenas para os jogadores com esses personagens
  const seesToken = (t, user) => !Array.isArray(t.onlyFor) || !t.onlyFor.length || (!!user && !!user.characterId && t.onlyFor.includes(user.characterId));
  // Vida e CA para os jogadores: personagens (da ficha) e NPCs aparecem; monstros e tokens avulsos, só para o Mestre
  const tokenForPlayers = (tok) => {
    const { phase2, phasePrev, phaseOn, ...t } = tok; // a segunda fase é surpresa: nem a ficha nem o aviso saem daqui
    if (t.characterId) {
      const ch = store.get('characters', t.characterId);
      return ch ? Object.assign({}, t, { hp: ch.hp ?? ch.maxHp ?? null, maxHp: ch.maxHp ?? null, ac: ch.ac ?? null, statsPublic: true }) : t;
    }
    if (t.npcId) return Object.assign({}, t, { statsPublic: true });
    if (t.summonOf) return Object.assign({}, t, { statsPublic: true }); // invocação de jogador: aliada, vida e CA à vista
    const { hp, maxHp, ac, ...rest } = t;
    // "Barra de vida" ligada pelo Mestre: o jogador vê o mini painel sob o token (PV e CA reais: combate > token > bestiário)
    if (t.hpBar) {
      const cb = (live.combat.combatants || []).find((c) => c.tokenId === t.id && (c.maxHp || c.ac != null));
      const mon = monsterOf(t);
      const mHp = (cb && cb.maxHp) || maxHp || (mon && mon.hp) || null;
      const cur = cb && cb.maxHp ? cb.hp ?? cb.maxHp : hp ?? mHp;
      const mAc = cb && cb.ac != null ? cb.ac : ac ?? (mon ? mon.ac : null);
      if (mHp || mAc != null) return Object.assign(rest, { hp: mHp ? cur : null, maxHp: mHp, ac: mAc ?? null, hpPublic: true });
    }
    return rest;
  };
  const tableFor = (gm, user = null) =>
    gm
      ? live.table
      : Object.assign({}, live.table, {
          maps: live.table.maps.filter((m) => m.visible !== false),
          // paredes de uma camada escondida não valem (nem vão) para os jogadores
          walls: (live.table.walls || []).filter((w) => !w.layer || !layerHidden(w.layer)),
          tokens: live.table.tokens.filter((t) => !t.hidden && (t.characterId || t.owner || !layerHidden(t.layer)) && seesToken(t, user)).map(tokenForPlayers),
          // rótulos "só o Mestre vê" ficam de fora
          drawings: (live.table.drawings || []).filter((d) => !d.gmOnly),
          // pinos: marcadores do Caderno só se o Mestre revelou (sem o texto do bloco); sons, só o necessário para tocar
          pins: (live.table.pins || [])
            .filter((p) => (p.kind === 'sound' ? !layerHidden(p.layer) : p.visible))
            .map((p) => (p.kind === 'sound' ? { id: p.id, kind: 'sound', x: p.x, y: p.y, sound: p.sound } : p.kind === 'memo' ? { id: p.id, kind: 'memo', x: p.x, y: p.y, title: p.title, text: p.text || '', color: p.color, visible: true } : { id: p.id, kind: p.kind, x: p.x, y: p.y, title: p.title, color: p.color, visible: true })),
          // armadilhas: só as já descobertas, e só a área delas (nome, CD e dano ficam com o Mestre)
          traps: (live.table.traps || []).filter((t) => t.revealed && !layerHidden(t.layer)).map(Traps.publicTrap)
        });
  const combatFor = (gm) => {
    if (gm) return live.combat;
    const all = Array.isArray(live.combat.combatants) ? live.combat.combatants : [];
    const current = all[live.combat.turn];
    const visible = all.filter((c) => !c.hidden && !c.listHidden);
    return Object.assign({}, live.combat, {
      // índice do turno recalculado na lista filtrada (-1 se for a vez de alguém oculto)
      turn: current ? visible.indexOf(current) : -1,
      combatants: visible.map((c) => {
        if (c.isPlayer) return c;
        const base = { id: c.id, name: c.name, init: c.init, conditions: c.conditions, color: c.color, status: CONDITIONS_HP(c), tokenId: c.tokenId };
        const tok = c.tokenId && live.table.tokens.find((t) => t.id === c.tokenId);
        return tok && tok.npcId ? Object.assign(base, { hp: c.hp, maxHp: c.maxHp, ac: c.ac, npc: true }) : base;
      })
    });
  };
  const handoutFor = (h, me) => h.shownTo === 'all' || (Array.isArray(h.shownTo) && !!me.characterId && h.shownTo.includes(me.characterId));
  const handoutPublic = (h) => ({ id: h.id, title: h.title || 'Folheto', text: h.text || '', images: (h.images || []).map((im) => ({ url: im.url })) });
  const msgVisible = (msg, me) => !msg.visibleTo || me.gm || msg.visibleTo.includes(me.id);

  // ---- Cenas: o que entra na foto da mesa (cadeiras e áudio ficam de fora: valem para todas as cenas) ----
  const SCENE_KEYS = ['maps', 'activeLayer', 'mapUrl', 'gridSize', 'mapScale', 'mapAspect', 'gridOff', 'snap', 'showGrid', 'tokens', 'walls', 'drawings', 'templates', 'pins', 'traps', 'dyn', 'weather', 'explored', 'source'];
  const storeScene = (sc) => {
    const o = {};
    for (const k of SCENE_KEYS) if (k in live.table && live.table[k] !== undefined) o[k] = JSON.parse(JSON.stringify(live.table[k]));
    sc.table = o;
    const m = (o.maps || []).find((x) => x.visible !== false);
    sc.thumb = m && !/\.(webm|mp4)$/i.test(m.url) ? m.url : '';
    sc.at = Date.now();
  };
  // tokens da cena como aparecem na mesa: com várias camadas (mapas), só os da camada ativa e os dos jogadores
  const sceneTokens = (t) => {
    const maps = t.maps || [];
    const toks = t.tokens || [];
    if (maps.length < 2) return toks.length;
    const act = maps.some((m) => m.id === t.activeLayer) ? t.activeLayer : maps[0].id;
    return toks.filter((k) => k.owner || k.characterId || !k.layer || k.layer === act).length;
  };
  const sceneInfo = (s, t) => ({ id: s.id, name: s.name, thumb: s.thumb || '', tokens: sceneTokens(t || {}), layers: ((t && t.maps) || []).length });
  const scenesInfo = () => ({ list: (live.scenes || []).map((s) => sceneInfo(s, s.id === live.table.sceneId ? live.table : s.table)), current: live.table.sceneId || null });
  const emitScenes = () => io.to('gm').emit('scenes', scenesInfo());
  // põe uma mesa guardada (cena ou campanha) no lugar da atual e avisa todo mundo
  function applyTable(base, sceneId, changed) {
    for (const k of SCENE_KEYS) delete live.table[k];
    Object.assign(live.table, { maps: [], tokens: [], walls: [], drawings: [], templates: [], pins: [], traps: [], gridSize: 70, mapScale: 1 }, JSON.parse(JSON.stringify(base || {})));
    for (const k of ['maps', 'tokens', 'walls', 'drawings', 'templates', 'pins', 'traps']) if (!Array.isArray(live.table[k])) live.table[k] = [];
    live.table.sceneId = sceneId || null;
    live.table.fog = null;
    ensureMaps();
    // os jogadores conectados reencontram o próprio token na mesa nova (se ela tiver)
    for (const p of presence.values()) if (!p.gm && p.sockets.size) ensurePlayerToken(p);
    broadcastTable();
    emitScenes();
    io.emit('scene:changed', changed);
    store.save();
  }
  function switchCampaignTable(prev, next) {
    const bank = live.campTables || (live.campTables = {});
    const snap = {};
    for (const k of SCENE_KEYS) if (k in live.table && live.table[k] !== undefined) snap[k] = JSON.parse(JSON.stringify(live.table[k]));
    bank[prev] = { table: snap, sceneId: live.table.sceneId || null, scenes: live.scenes || [] };
    const got = bank[next];
    delete bank[next];
    live.scenes = got ? got.scenes || [] : [];
    const camp = store.get('campaigns', next);
    applyTable(got ? got.table : {}, got ? got.sceneId : null, { name: camp ? camp.name : '', campaign: true });
  }

  const anyOnlyFor = () => live.table.tokens.some((t) => Array.isArray(t.onlyFor) && t.onlyFor.length);
  const broadcastTable = () => {
    io.to('gm').emit('table', tableFor(true));
    if (anyOnlyFor()) {
      // cada jogador recebe a sua versão (tokens visíveis só para alguns)
      for (const s of io.sockets.sockets.values()) if (s.data.user && !s.data.user.gm) s.emit('table', tableFor(false, s.data.user));
    } else io.to('players').emit('table', tableFor(false));
    store.save();
    portraitsChanged();
  };
  const broadcastCombat = () => {
    io.to('gm').emit('combat', combatFor(true));
    io.to('players').emit('combat', combatFor(false));
    store.save();
    // PV do combate mudaram: tokens com barra de vida precisam chegar atualizados aos jogadores
    if ((live.table.tokens || []).some((t) => t.hpBar && (live.combat.combatants || []).some((c) => c.tokenId === t.id))) broadcastTable();
  };
  let portraitSig = '';
  const broadcastPresence = () => {
    const list = [...presence.values()].map(presencePublic);
    portraitSig = list.map((p) => p.id + ':' + (p.portrait || '')).join('|');
    io.emit('presence', list);
  };
  // a arte do personagem ou a imagem do token mudou: atualiza as miniaturas de todos
  const portraitsChanged = () => {
    const sig = [...presence.values()].map((p) => p.id + ':' + (portraitOf(p) || '')).join('|');
    if (sig !== portraitSig) broadcastPresence();
  };
  const pushMessage = (msg) => {
    msg.id = Store.id();
    msg.ts = Date.now();
    live.chat.push(msg);
    if (live.chat.length > 300) live.chat.splice(0, live.chat.length - 300);
    if (!msg.visibleTo) io.emit('chat', msg);
    else {
      const rooms = new Set(['gm', ...msg.visibleTo.map((id) => 'u:' + id)]);
      io.to([...rooms]).emit('chat', msg);
    }
    store.save();
  };

  // visão no escuro da raça (m), lida do traço "Visão no Escuro" da raça/sub-raça da ficha
  const normTxt = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function raceDarkvision(ch) {
    if (!ch) return 0;
    const races = SRD.packs.races || [];
    let race = ch.raceId ? races.find((r) => r.id === ch.raceId) : null;
    let sub = race && ch.subraceId ? (race.subraces || []).find((s) => s.id === ch.subraceId) : null;
    if (!race && ch.race) {
      const n = normTxt(ch.race);
      for (const r of races) for (const s of r.subraces || []) if (!sub && n.includes(normTxt(s.name))) { race = r; sub = s; }
      if (!race) race = races.slice().sort((a, b) => b.name.length - a.name.length).find((r) => { const rn = normTxt(r.name); return n === rn || n.startsWith(rn) || (rn.length > 3 && n.slice(0, rn.length - 1) === rn.slice(0, -1)); });
    }
    let dv = 0;
    for (const t of [...((race && race.traits) || []), ...((sub && sub.traits) || [])]) {
      if (!/escuro/i.test(t.name || '')) continue;
      const m = String(t.desc || '').match(/(\d+)\s*m\b/);
      if (m) dv = Math.max(dv, Number(m[1]));
    }
    return dv;
  }
  function applyRaceVision(t, ch) {
    if (!t || !ch || (t.vision && t.vision.dv !== undefined && t.vision.dv !== null)) return;
    const dv = raceDarkvision(ch);
    if (dv) t.vision = Object.assign({}, t.vision || {}, { dv });
  }
  for (const t of live.table.tokens || []) if (t.characterId) applyRaceVision(t, store.get('characters', t.characterId));

  function syncCharacterTokens(ch) {
    let changed = false;
    for (const t of live.table.tokens) {
      if (t.characterId === ch.id) {
        t.name = ch.name;
        if (ch.color) t.color = ch.color;
        if (ch.portrait) t.img = ch.portrait;
        else if (t.img && t.img === t.portraitOf) delete t.img;
        t.portraitOf = ch.portrait || null;
        t.clearBg = !!ch.tokenClearBg;
        applyRaceVision(t, ch);
        changed = true;
      }
    }
    if (changed) broadcastTable();
  }

  // PV/CA mudaram na ficha (o jogador tomou dano ou se curou pela ficha rápida, ou o Mestre editou a ficha):
  // o combatente ligado ao personagem acompanha, para a lista de iniciativa e o painel de combate não ficarem com o valor antigo
  function syncCharacterCombat(ch) {
    if (!ch || !live.combat || !Array.isArray(live.combat.combatants)) return;
    let changed = false;
    for (const c of live.combat.combatants) {
      if (!c || c.characterId !== ch.id) continue;
      for (const k of ['hp', 'maxHp', 'ac']) {
        const v = ch[k];
        if (v == null || v === '' || !Number.isFinite(Number(v))) continue;
        if (Number(c[k]) !== Number(v)) {
          c[k] = Number(v);
          changed = true;
        }
      }
    }
    if (changed) broadcastCombat();
  }

  // Não cria token ao entrar: só vincula o jogador ao token do seu personagem, se o Mestre já o colocou na mesa.
  function ensurePlayerToken(user) {
    let tok = user.characterId ? live.table.tokens.find((t) => t.characterId === user.characterId) : null;
    if (!tok) tok = live.table.tokens.find((t) => t.owner === user.id && !t.summonOf);
    if (!tok) return;
    tok.owner = user.id;
    if (user.characterName) tok.name = user.characterName;
    if (user.color) tok.color = user.color;
    const ch = user.characterId ? store.get('characters', user.characterId) : null;
    if (ch && ch.portrait) {
      tok.img = ch.portrait;
      tok.portraitOf = ch.portrait;
    }
    if (ch) tok.clearBg = !!ch.tokenClearBg;
    applyRaceVision(tok, ch);
    broadcastTable();
    if (user.characterId) {
      let linked = false;
      for (const c of live.combat.combatants) {
        if (c.characterId === user.characterId && c.tokenId !== tok.id) {
          c.tokenId = tok.id;
          linked = true;
        }
      }
      if (linked) broadcastCombat();
    }
  }

  const pwFails = new Map(); // endereço -> { n, until }
  io.use((socket, next) => {
    const a = socket.handshake.auth || {};
    if (a.role === 'gm') {
      if (a.key !== gmKey) return next(new Error('Chave do mestre inválida'));
      socket.data.user = { id: 'gm', name: 'Mestre', gm: true, color: '#d4a64a' };
      return next();
    }
    const name = String(a.name || '').trim().slice(0, 32);
    const clientId = String(a.clientId || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40);
    if (!name || !clientId || clientId === 'gm') return next(new Error('Informe seu nome'));
    if (live.room.password) {
      const ip = String(socket.handshake.address || '?');
      const f = pwFails.get(ip) || { n: 0, until: 0 };
      if (f.until > Date.now()) return next(new Error(`Muitas tentativas de senha. Espere ${Math.ceil((f.until - Date.now()) / 1000)}s e tente de novo.`));
      if (a.password !== live.room.password) {
        f.n++;
        if (f.n >= 5) Object.assign(f, { n: 0, until: Date.now() + 60000 }); // 5 erros: 1 minuto de espera
        pwFails.set(ip, f);
        return next(new Error('Senha da sala incorreta'));
      }
      pwFails.delete(ip);
    }
    let ch = a.characterId ? store.get('characters', a.characterId) : null;
    if (ch && ch.owner && ch.owner !== clientId && ownerOnline(ch.owner)) return next(new Error(`${ch.name} já está na mesa com outro jogador`));
    ch = claimCharacter(ch, clientId);
    const palette = ['#e06c75', '#61afef', '#98c379', '#c678dd', '#e5c07b', '#56b6c2', '#ff9f68', '#a3be8c'];
    const color = (ch && ch.color) || palette[parseInt(crypto.createHash('md5').update(clientId).digest('hex').slice(0, 6), 16) % palette.length];
    socket.data.user = { id: clientId, name, gm: false, characterId: ch ? ch.id : null, characterName: ch ? ch.name : null, color };
    next();
  });

  // jogadores chamando a atenção do Mestre (some quando o Mestre dá ok ou o jogador cancela)
  const attention = new Map();
  const focus = { req: null }; // pedido de atenção do Mestre em andamento
  const attentionList = () => [...attention.values()].sort((a, b) => a.at - b.at).map((c) => Object.assign({}, c, { portrait: portraitOf(presence.get(c.id)) }));
  // limite de frequência por conexão (jogador não inunda a mesa de pings/desenhos/mensagens)
  const RATE = { 'ping:map': [4, 1000], 'draw:add': [12, 1000], 'draw:upd': [12, 1000], ruler: [25, 1000], 'chat:send': [6, 3000], 'chat:roll': [8, 3000], 'tpl:add': [10, 1000], 'attention:call': [4, 5000], 'focus:call': [3, 10000], 'focus:ack': [4, 3000], 'door:toggle': [6, 1000], 'upload:image': [6, 10000] };
  const NULL_OK = new Set(['explored:set', 'fog:set', 'attention:clear', 'seat:take', 'focus:call', 'focus:end']);
  io.on('connection', (socket) => {
    const me = socket.data.user;
    // todo evento passa por aqui: dados malformados ou um erro num evento não derrubam o servidor do mestre
    const on = socket.on.bind(socket);
    const hits = {};
    socket.on = (ev, fn) =>
      on(ev, (...args) => {
        const lim = !me.gm && RATE[ev];
        if (lim) {
          const now = Date.now();
          const h = (hits[ev] = (hits[ev] || []).filter((x) => now - x < lim[1]));
          if (h.length >= lim[0]) return;
          h.push(now);
        }
        // sem argumento: vira objeto vazio (evita erro ao desmontar { x, y } de undefined).
        // Exceção: eventos em que null quer dizer "apagar/limpar tudo" (zerar explorado, tirar a névoa, limpar avisos)
        if (!args.length) args.push(NULL_OK.has(ev) ? null : {});
        else if ((args[0] === undefined || args[0] === null) && !NULL_OK.has(ev) && typeof args[args.length - 1] !== 'function') args[0] = {};
        // aninhado fundo demais: descarta antes de chegar aos dados (senão a mesa para de salvar)
        if (tooDeep(...args)) {
          const ack = args[args.length - 1];
          if (typeof ack === 'function') {
            try {
              ack({ error: 'Dados inválidos' });
            } catch {}
          }
          return;
        }
        try {
          const r = fn(...args);
          if (r && typeof r.catch === 'function') r.catch((e) => console.error(`[socket ${ev}]`, e));
        } catch (e) {
          console.error(`[socket ${ev}]`, e);
          const ack = args[args.length - 1];
          if (typeof ack === 'function') {
            try {
              ack({ error: 'Erro no servidor' });
            } catch {}
          }
        }
      });
    socket.join(me.gm ? 'gm' : 'players');
    socket.join('u:' + me.id);

    let p = presence.get(me.id);
    if (p && !p.sockets.size) {
      // voltou dentro da tolerância da queda
      clearTimeout(goneTm.get(me.id));
      goneTm.delete(me.id);
      // mas de uma página nova (recarregou ou abriu de novo): a voz da página antiga acabou
      if (p.voice && (socket.handshake.auth || {}).page !== p.page) {
        p.voice = false;
        p.muted = false;
        io.emit('voice:peer-left', me.id);
      }
    }
    if (!p) {
      p = Object.assign({}, me, { voice: false, muted: false, sockets: new Set() });
      presence.set(me.id, p);
    }
    p.sockets.add(socket.id);
    if (!me.gm) ensurePlayerToken(me);

    socket.emit('init', {
      me,
      table: tableFor(me.gm, me),
      combat: combatFor(me.gm),
      chat: live.chat.filter((m) => msgVisible(m, me)),
      iceServers: iceServersOf(live.room),
      presence: [...presence.values()].map(presencePublic),
      music: Object.assign({}, live.music, { serverNow: Date.now() }),
      activeSession: live.activeSession || null,
      scenes: me.gm ? scenesInfo() : undefined,
      // camadas: outros vídeos tocando junto com a música principal (ambiente, chuva...)
      musicLayers: Object.entries(live.musicLayers || {}).map(([ch, m]) => Object.assign({}, m, { ch, serverNow: Date.now() }))
    });
    broadcastPresence();

    // ---- Música da mesa: o Mestre controla, cada aparelho toca o YouTube no mesmo ponto ----
    socket.on('time', (ack) => typeof ack === 'function' && ack(Date.now()));
    socket.on('music:set', (cmd) => {
      if (!isGM() || !cmd || typeof cmd !== 'object') return;
      // canal: 'main' = música principal; outros = camadas tocando ao mesmo tempo (no máximo 4)
      const ch = cmd.ch && cmd.ch !== 'main' ? String(cmd.ch).slice(0, 40) : 'main';
      if (!live.musicLayers) live.musicLayers = {};
      if (ch !== 'main' && !live.musicLayers[ch]) {
        if (cmd.action !== 'play' || Object.keys(live.musicLayers).length >= 4) return;
        live.musicLayers[ch] = { kind: null, id: '', index: 0, title: '', padId: null, startedAt: 0, paused: false, pos: 0, volume: 50, loop: true, queue: [], qi: 0 };
      }
      const m = ch === 'main' ? live.music : live.musicLayers[ch];
      const now = Date.now();
      const pos = Number.isFinite(cmd.pos) ? Math.max(0, cmd.pos) : 0;
      const curPos = () => (m.paused ? m.pos : Math.max(0, (now - m.startedAt) / 1000));
      switch (cmd.action) {
        case 'play': {
          if (!['video', 'playlist'].includes(cmd.kind) || !/^[\w-]{5,64}$/.test(String(cmd.id || ''))) return;
          Object.assign(m, { kind: cmd.kind, id: String(cmd.id), index: Math.max(0, Number(cmd.index) || 0), title: String(cmd.title || '').slice(0, 200), padId: cmd.padId || null, paused: false, pos: 0, startedAt: now - pos * 1000 });
          // fila do botão (playlist criada no app): [{ kind, id, title }] e a posição atual
          const q = Array.isArray(cmd.queue) ? cmd.queue.filter((x) => x && ['video', 'playlist'].includes(x.kind) && /^[\w-]{5,64}$/.test(String(x.id || ''))).slice(0, 200).map((x) => ({ kind: x.kind, id: String(x.id), title: String(x.title || '').slice(0, 200) })) : [];
          m.queue = q;
          m.qi = Math.max(0, Math.min(q.length - 1, Number(cmd.qi) || 0));
          if (typeof cmd.loop === 'boolean') m.loop = cmd.loop;
          break;
        }
        case 'pause':
          if (!m.kind || m.paused) return;
          m.pos = Number.isFinite(cmd.pos) ? pos : curPos();
          m.paused = true;
          break;
        case 'resume':
          if (!m.kind) return;
          m.startedAt = now - (Number.isFinite(cmd.pos) ? pos : m.pos) * 1000;
          m.paused = false;
          break;
        case 'seek':
          if (!m.kind) return;
          if (m.paused) m.pos = pos;
          else m.startedAt = now - pos * 1000;
          break;
        case 'index':
          if (m.kind !== 'playlist') return;
          m.index = Math.max(0, Number(cmd.index) || 0);
          m.title = String(cmd.title || '').slice(0, 200);
          m.paused = false;
          m.pos = 0;
          m.startedAt = now;
          break;
        case 'title':
          m.title = String(cmd.title || '').slice(0, 200);
          break;
        case 'volume':
          m.volume = Math.max(0, Math.min(100, Number(cmd.volume) || 0));
          break;
        case 'loop':
          m.loop = !!cmd.loop;
          break;
        case 'stop':
          Object.assign(m, { kind: null, id: '', index: 0, title: '', padId: null, paused: false, pos: 0, startedAt: 0, queue: [], qi: 0 });
          break;
        default:
          return;
      }
      if (ch !== 'main' && !m.kind) delete live.musicLayers[ch];
      io.emit('music', Object.assign({}, m, { ch, serverNow: Date.now() }));
      store.save();
    });

    const isGM = () => me.gm;
    const canMove = (tok) => me.gm || tok.owner === me.id;
    // permissões dos jogadores (Ajustes da mesa › Jogadores); o que não foi desligado vale
    const perm = (k) => me.gm || !live.table.perms || live.table.perms[k] !== false;

    const emitPos = (tok, payload) => {
      if (tok.hidden) io.to('gm').emit('token:pos', payload);
      else if (Array.isArray(tok.onlyFor) && tok.onlyFor.length) {
        io.to('gm').emit('token:pos', payload);
        for (const s of io.sockets.sockets.values()) if (s.data.user && !s.data.user.gm && seesToken(tok, s.data.user)) s.emit('token:pos', payload);
      } else io.emit('token:pos', payload);
    };
    socket.on('token:move', ({ id, x, y, final }) => {
      const tok = live.table.tokens.find((t) => t.id === id);
      if (!tok || !canMove(tok) || tok.locked || !Number.isFinite(x) || !Number.isFinite(y)) return;
      const dx = x - tok.x;
      const dy = y - tok.y;
      tok.x = x;
      tok.y = y;
      trackPath(tok, x - dx, y - dy);
      emitPos(tok, { id, x, y, by: me.id });
      // tokens presos a este (montaria, marcador) vão junto
      for (const k of moveKids(tok, dx, dy)) emitPos(k, { id: k.id, x: k.x, y: k.y, by: me.id });
      if (final) {
        trapSteps(tok);
        store.save();
      }
    });
    // ---------- armadilhas: áreas no mapa que disparam quando um token pisa nelas ----------
    // O caminho do arrasto é guardado e conferido quando o token é solto. A rolagem vai só para o Mestre;
    // a mesa toda recebe a animação.
    const dragPaths = new Map(); // tokenId -> [{x,y}...]
    const trackPath = (tok, x0, y0) => {
      if (!(live.table.traps || []).length) return;
      let p = dragPaths.get(tok.id);
      if (!p) dragPaths.set(tok.id, (p = [{ x: x0, y: y0 }]));
      if (p.length > 1500) p.splice(1, 500);
      p.push({ x: tok.x, y: tok.y });
    };
    const trapSteps = (tok) => {
      const path = dragPaths.get(tok.id);
      dragPaths.delete(tok.id);
      if (!path || tok.hidden || tok.isLight) return;
      const list = (live.table.traps || []).filter((t) => t.armed && !layerHidden(t.layer) && Traps.sameFloor(t, tok) && (t.who !== 'players' || tok.owner || tok.characterId));
      if (!list.length) return;
      // com o ímã, vale o quadrado em que o token estava (raspar na borda do quadrado vizinho não conta)
      const snapped = live.table.snap ? path.map((p) => snapTokenPos(p.x, p.y, Number(tok.size) || 1, live.table.gridOff)) : path;
      const hit = Traps.firstHit(list, tok, snapped);
      if (hit) fireTrap(hit.trap, tok, hit.at);
    };
    const trapInfo = (tok) => {
      return {
        character: tok.characterId ? store.get('characters', tok.characterId) : null,
        monster: sheetOf(tok),
        combatant: ((live.combat && live.combat.combatants) || []).find((c) => c.tokenId === tok.id) || null,
        packs: SRD.packs
      };
    };
    function fireTrap(trap, tok, at) {
      if (tok && at && trap.stop && !tok.locked) {
        // o token para na armadilha, mesmo que tenha sido arrastado para além dela
        const p = Traps.stopPos(trap, tok, at);
        if (live.table.snap) Object.assign(p, snapTokenPos(p.x, p.y, Number(tok.size) || 1, live.table.gridOff));
        const dx = p.x - tok.x;
        const dy = p.y - tok.y;
        tok.x = p.x;
        tok.y = p.y;
        emitPos(tok, { id: tok.id, x: p.x, y: p.y });
        for (const k of moveKids(tok, dx, dy)) emitPos(k, { id: k.id, x: k.x, y: k.y });
      }
      const targets = Traps.targetsOf(trap, live.table.tokens, tok || null);
      const res = Traps.resolve(trap, targets, trapInfo);
      if (trap.once) trap.armed = false;
      trap.revealed = true; // disparou: a mesa passa a ver onde ela está
      // animação para todos (sem números)
      const pts = (tok || trap.area !== 'token' ? targets : []).filter((t) => !(Array.isArray(t.onlyFor) && t.onlyFor.length)).slice(0, 30).map((t) => Traps.center(t));
      io.emit('trap:fx', { id: trap.id, fx: trap.fx, glyph: Traps.hasGlyph(trap), dir: trap.dir, x: trap.x, y: trap.y, w: trap.w, h: trap.h, r: trap.area === 'radius' ? trap.radius : 0, hits: pts });
      // resultado só para o Mestre: ficha no canto da tela, dados 3D e registro no chat
      const label = `Armadilha: ${trap.name}`;
      const ABN = { for: 'Força', des: 'Destreza', con: 'Constituição', int: 'Inteligência', sab: 'Sabedoria', car: 'Carisma' };
      const secret = { from: 'trap', fromName: 'Armadilha', color: '#e0a030', visibleTo: [], whisper: true };
      const lines = res.rows.map((r) => {
        const t = trap.mode === 'save' ? `${r.roll.total} ${r.ok ? '(passou)' : '(falhou)'}` : trap.mode === 'attack' ? `${r.roll.total} contra CA ${r.ac} ${r.crit ? '(crítico)' : r.ok ? '(errou)' : '(acertou)'}` : 'atingido';
        return `${r.name}: ${t}${trap.dmg.length ? `, ${r.damage} de dano` : ''}${r.cond ? `, ${r.cond}` : ''}`;
      });
      const head = trap.mode === 'save' ? ` • resistência de ${ABN[trap.save]} CD ${trap.dc}` : trap.mode === 'attack' ? ` • ataque ${trap.atk >= 0 ? '+' : ''}${trap.atk}` : '';
      // os dados 3D entram depois da animação, para não cobrir o mapa do Mestre bem na hora do disparo
      const later = [];
      later.push(Object.assign({}, secret, { text: `${trap.name}${head}. ${lines.join('; ') || 'Ninguém na área.'}` }));
      if (res.rows.length === 1 && res.rows[0].roll) later.push(Object.assign({}, secret, { roll: res.rows[0].roll, breakdown: Dice.breakdown(res.rows[0].roll), label: trap.mode === 'save' ? `${res.rows[0].name}: resistência de ${ABN[trap.save]} (CD ${trap.dc})` : `${label}: ataque contra ${res.rows[0].name}` }));
      if (res.rows.length) for (const d of res.dmg) later.push(Object.assign({}, secret, { roll: d.roll, breakdown: Dice.breakdown(d.roll), label: `${label}: dano${d.type ? ' ' + d.type : ''}` }));
      setTimeout(() => later.forEach((m) => pushMessage(m)), 1700);
      io.to('gm').emit('trap:result', {
        id: Store.id(), trapId: trap.id, name: trap.name, fx: trap.fx, mode: trap.mode, save: trap.save, dc: trap.dc, atk: trap.atk, half: trap.half, once: trap.once,
        dmg: res.dmg.map((d) => ({ type: d.type, expr: d.expr, total: d.roll.total, text: Dice.breakdown(d.roll) })),
        rows: res.rows.map((r) => ({ tokenId: r.tokenId, name: r.name, total: r.roll ? r.roll.total : null, text: r.roll ? Dice.breakdown(r.roll) : '', ac: r.ac, known: r.known, ok: r.ok, crit: !!r.crit, damage: r.damage, notes: r.notes, cond: r.cond }))
      });
      broadcastTable();
    }
    socket.on('trap:upsert', (p) => {
      if (!isGM() || !p || typeof p !== 'object') return;
      const list = live.table.traps || (live.table.traps = []);
      const i = list.findIndex((t) => t.id === p.id);
      if (i < 0 && list.length >= 200) return;
      // armadilha nova: fica no andar ativo
      if (i < 0 && !('layer' in p) && live.table.maps.length > 1) p = Object.assign({}, p, { layer: live.table.activeLayer });
      const t = Traps.cleanTrap(p, i >= 0 ? list[i] : null, () => 'tr' + Store.id());
      if (!t) return;
      if (i >= 0) list[i] = t;
      else list.push(t);
      broadcastTable();
    });
    socket.on('trap:delete', (id) => {
      if (!isGM()) return;
      live.table.traps = (live.table.traps || []).filter((t) => t.id !== id);
      broadcastTable();
    });
    // disparar na mão (o Mestre decide a hora)
    socket.on('trap:fire', ({ id, tokenId } = {}) => {
      if (!isGM()) return;
      const t = (live.table.traps || []).find((x) => x.id === id);
      if (!t) return;
      const tok = tokenId ? live.table.tokens.find((k) => k.id === tokenId) : null;
      if (tok) return fireTrap(t, tok, null);
      // sem ninguém escolhido: "só quem pisar" vale para quem está em cima dela agora
      if (t.area !== 'token') return fireTrap(t, null, null);
      const on = Traps.targetsOf(Object.assign({}, t, { area: 'zone' }), live.table.tokens, null);
      fireTrap(t, on[0] || null, null);
    });
    // condições do token e do combate andam juntas (mesmo tokenId)
    const syncCondsToCombat = (tokId, conds) => {
      let changed = false;
      for (const c of (live.combat && live.combat.combatants) || []) {
        if (c.tokenId === tokId && JSON.stringify(c.conditions || []) !== JSON.stringify(conds)) {
          c.conditions = conds.slice();
          changed = true;
        }
      }
      if (changed) broadcastCombat();
    };
    const num = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
    const cleanLight = (l) => (l && (Number(l.dim) > 0 || Number(l.bright) > 0) ? Object.assign({ bright: num(l.bright, 0, 300), dim: num(Math.max(Number(l.dim) || 0, Number(l.bright) || 0), 0, 300) }, /^#[0-9a-f]{6}$/i.test(l.color || '') ? { color: l.color } : {}, l.flicker ? { flicker: true } : {}) : null);
    const cleanVision = (v, old) => {
      if (!v || typeof v !== 'object') return null;
      const o = { range: num(v.range, 0, 600), dv: num(v.dv, 0, 600), cone: num(v.cone, 0, 360) };
      if ('on' in v) o.on = !!v.on;
      // "compartilhar com todos" só o Mestre muda
      o.shared = me.gm ? !!v.shared : !!(old && old.shared);
      return o;
    };
    const cleanList = (v, max, len) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, len)).filter(Boolean).slice(0, max) : []);
    // o jogador pode marcar condições e anéis no PRÓPRIO token
    socket.on('token:self', (patch) => {
      const tok = patch && live.table.tokens.find((t) => t.id === patch.id);
      if (!tok || !(me.gm || tok.owner === me.id)) return;
      if ('conditions' in patch) {
        tok.conditions = cleanList(patch.conditions, 30, 40);
        syncCondsToCombat(tok.id, tok.conditions);
      }
      if ('rings' in patch) tok.rings = cleanList(patch.rings, 6, 9).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
      // esferas do token (o jogador gira e muda o tamanho do próprio token; o centro é mantido)
      const shape = perm('tokenEdit'); // girar e mudar o tamanho do próprio token (o Mestre pode desligar)
      if (shape && 'rotation' in patch && Number.isFinite(+patch.rotation)) tok.rotation = ((Math.round(+patch.rotation) % 360) + 360) % 360;
      if (shape && 'size' in patch && Number.isFinite(+patch.size)) tok.size = Math.max(0.25, Math.min(12, Math.round(+patch.size * 100) / 100));
      if ('x' in patch && 'y' in patch && Number.isFinite(+patch.x) && Number.isFinite(+patch.y) && !tok.locked) {
        const nx = Math.round(+patch.x * 1000) / 1000;
        const ny = Math.round(+patch.y * 1000) / 1000;
        moveKids(tok, nx - tok.x, ny - tok.y);
        tok.x = nx;
        tok.y = ny;
      }
      if ('light' in patch) tok.light = cleanLight(patch.light);
      if ('vision' in patch) tok.vision = cleanVision(patch.vision, tok.vision);
      broadcastTable();
    });
    // ---------- invocações do jogador (familiar, animais conjurados, montaria...) ----------
    // Cada uma vira um token do próprio jogador (ele move), marcado com summonOf (o personagem) e summonId (a criatura
    // na ficha). PV e CA ficam visíveis para a mesa, como um aliado.
    const SUMMON_SIZE = { Miúdo: 0.5, Pequeno: 1, Médio: 1, Grande: 2, Enorme: 3, Imenso: 4 };
    const myCharToken = () => live.table.tokens.find((t) => !t.summonOf && ((me.characterId && t.characterId === me.characterId) || t.owner === me.id));
    const summonTok = (sid) => live.table.tokens.find((t) => t.summonId === sid && t.owner === me.id);
    const who = () => me.characterName || me.name || 'Jogador';
    socket.on('summon:put', (v = {}) => {
      if (me.gm || !me.characterId || !v || typeof v.sid !== 'string') return;
      const sid = v.sid.slice(0, 40);
      const mine = live.table.tokens.filter((t) => t.owner === me.id && t.summonOf);
      let tok = summonTok(sid);
      const base = myCharToken();
      if (!tok && mine.length >= 24) return; // limite de tokens de invocação por jogador
      const hp = Math.max(0, Math.round(Number(v.hp) || 0));
      const maxHp = Math.max(0, Math.round(Number(v.maxHp) || 0));
      const fields = { name: String(v.name || 'Invocação').slice(0, 60), hp, maxHp, ac: Number.isFinite(+v.ac) ? Math.round(+v.ac) : null, statsPublic: true };
      if (!tok) {
        const size = SUMMON_SIZE[v.size] || (Number(v.size) > 0 ? Math.min(6, Number(v.size)) : 1);
        const n = mine.length;
        const bx = base ? base.x : 1;
        const by = base ? base.y : 1;
        tok = Object.assign({ id: Store.id(), x: bx + (base ? base.size || 1 : 0) + (n % 3) * 0.5, y: by + Math.floor(n / 3) * 0.5, size, color: /^#[0-9a-f]{6}$/i.test(v.color || '') ? v.color : (base && base.color) || '#6a8d3a', owner: me.id, summonOf: me.characterId, summonId: sid, layer: base ? base.layer || null : live.table.maps.length > 1 ? live.table.activeLayer : null }, fields);
        if (typeof v.img === 'string' && /^\/uploads\/[\w.-]+$/.test(v.img)) {
          tok.img = v.img;
          tok.clearBg = !!v.clearBg;
        }
        live.table.tokens.push(tok);
        pushMessage({ from: me.id, fromName: who(), color: me.color, text: `${who()} ${v.verb === 'wild' ? 'se transformou em' : 'trouxe para a mesa:'} ${fields.name}`, visibleTo: null });
        summonToCombat(tok, base);
      } else Object.assign(tok, fields);
      broadcastTable();
      store.save();
    });
    // quem invocou está no combate: a invocação entra logo depois dele (mesma iniciativa, age em seguida)
    const summonToCombat = (tok, base) => {
      const cb = live.combat && Array.isArray(live.combat.combatants) ? live.combat.combatants : null;
      if (!cb || cb.some((c) => c.tokenId === tok.id)) return;
      let i = cb.findIndex((c) => (me.characterId && c.characterId === me.characterId) || (base && c.tokenId === base.id));
      if (i < 0) return;
      const owner = cb[i];
      while (i + 1 < cb.length && cb[i + 1].summonOf === me.characterId) i++; // depois das outras invocações dele
      cb.splice(i + 1, 0, { id: Store.id(), name: tok.name, init: owner.init ?? null, initMod: owner.initMod || 0, hp: tok.hp, maxHp: tok.maxHp, ac: tok.ac, isPlayer: false, ally: true, tokenId: tok.id, color: tok.color, conditions: [], summonOf: me.characterId });
      if (live.combat.active && i + 1 <= (live.combat.turn || 0)) live.combat.turn = (live.combat.turn || 0) + 1; // o turno atual continua o mesmo
      broadcastCombat();
    };
    socket.on('summon:hp', ({ sid, hp, maxHp } = {}) => {
      const tok = typeof sid === 'string' && summonTok(sid);
      if (!tok) return;
      if (Number.isFinite(+hp)) tok.hp = Math.max(0, Math.round(+hp));
      if (Number.isFinite(+maxHp)) tok.maxHp = Math.max(0, Math.round(+maxHp));
      // a vida no combate acompanha
      const c = live.combat && (live.combat.combatants || []).find((x) => x.tokenId === tok.id);
      if (c && (c.hp !== tok.hp || c.maxHp !== tok.maxHp)) {
        c.hp = tok.hp;
        c.maxHp = tok.maxHp;
        broadcastCombat();
      }
      broadcastTable();
    });
    socket.on('summon:remove', ({ sid } = {}) => {
      const tok = typeof sid === 'string' && summonTok(sid);
      if (!tok) return;
      live.table.tokens = live.table.tokens.filter((t) => t !== tok);
      // sai também do combate, se estava nele
      if (live.combat && Array.isArray(live.combat.combatants) && live.combat.combatants.some((c) => c.tokenId === tok.id)) {
        live.combat.combatants = live.combat.combatants.filter((c) => c.tokenId !== tok.id);
        live.combat.turn = Math.min(live.combat.turn || 0, Math.max(0, live.combat.combatants.length - 1));
        broadcastCombat();
      }
      broadcastTable();
      store.save();
    });
    // Forma Selvagem: o token do personagem mostra a forma (nome, tamanho e arte da besta) e volta ao normal depois
    socket.on('token:wild', ({ name, size, img, clearBg } = {}) => {
      const tok = myCharToken();
      if (!tok || me.gm) return;
      if (name) {
        if (!tok.wildOrig) tok.wildOrig = { name: tok.name, size: tok.size || 1, img: tok.img || null, clearBg: !!tok.clearBg };
        tok.name = `${tok.wildOrig.name} (${String(name).slice(0, 40)})`;
        tok.size = SUMMON_SIZE[size] || tok.wildOrig.size;
        if (typeof img === 'string' && /^\/uploads\/[\w.-]+$/.test(img)) {
          tok.img = img;
          tok.clearBg = !!clearBg;
        }
        pushMessage({ from: me.id, fromName: who(), color: me.color, text: `${who()} usou Forma Selvagem: ${String(name).slice(0, 40)}`, visibleTo: null });
      } else if (tok.wildOrig) {
        Object.assign(tok, { name: tok.wildOrig.name, size: tok.wildOrig.size, clearBg: tok.wildOrig.clearBg });
        if (tok.wildOrig.img) tok.img = tok.wildOrig.img;
        else delete tok.img;
        delete tok.wildOrig;
        pushMessage({ from: me.id, fromName: who(), color: me.color, text: `${who()} voltou à forma normal`, visibleTo: null });
      }
      broadcastTable();
      store.save();
    });
    // efeito de magia: aplica/tira condições num token a partir de uma magia da ficha (Mestre em qualquer token;
    // jogador em tokens que ele enxerga na mesa). Fica registrado no chat para todos saberem quem aplicou o quê.
    socket.on('token:conds', ({ id, add, remove, source } = {}) => {
      const tok = live.table.tokens.find((t) => t.id === id);
      if (!tok) return;
      const seen = me.gm || (!tok.hidden && (tok.characterId || tok.owner || !layerHidden(tok.layer)) && seesToken(tok, me));
      if (!seen) return;
      const addL = cleanList(Array.isArray(add) ? add : [], 12, 40);
      const remL = cleanList(Array.isArray(remove) ? remove : [], 12, 40);
      const cur = Array.isArray(tok.conditions) ? tok.conditions : [];
      const next = cur.filter((c) => !remL.includes(c));
      const added = addL.filter((c) => !next.includes(c));
      next.push(...added);
      const removed = cur.filter((c) => remL.includes(c));
      if (!added.length && !removed.length) return;
      tok.conditions = cleanList(next, 30, 40);
      syncCondsToCombat(tok.id, tok.conditions);
      broadcastTable();
      const src = String(source || '').slice(0, 60);
      const who = tok.showName === false && tok.hidden !== true ? 'um token' : tok.name || 'token';
      const parts = [added.length ? `aplicou ${added.join(', ')} em ${who}` : '', removed.length ? `tirou ${removed.join(', ')} de ${who}` : ''].filter(Boolean).join(' e ');
      pushMessage({ from: me.id, fromName: me.gm ? 'Mestre' : me.characterName || me.name, color: me.color, text: `${src ? src + ': ' : ''}${parts}`, visibleTo: tok.hidden ? [] : null, whisper: !!tok.hidden });
    });
    // projeção da arte de um token para todos (só o Mestre)
    socket.on('token:show', ({ id } = {}) => {
      if (!isGM()) return;
      const t = live.table.tokens.find((x) => x.id === id);
      if (!t) return;
      io.emit('token:show', { id: t.id, img: t.img || null, name: t.showName === false ? '' : t.name, color: t.color || '#888' });
    });
    socket.on('token:show:close', () => {
      if (isGM()) io.emit('token:show:close');
    });
    // mover vários tokens e sons do mapa para outra camada (andar) de uma vez; to vazio = sem camada (aparece em todas)
    socket.on('layer:move', ({ tokens, pins, to } = {}) => {
      if (!isGM()) return;
      const dest = typeof to === 'string' && to ? to.slice(0, 20) : null;
      if (dest && !live.table.maps.some((m) => m.id === dest)) return;
      const tk = new Set(Array.isArray(tokens) ? tokens.slice(0, 2000).map(String) : []);
      const pn = new Set(Array.isArray(pins) ? pins.slice(0, 2000).map(String) : []);
      let n = 0;
      for (const t of live.table.tokens) if (tk.has(String(t.id))) (t.layer = dest), n++;
      for (const p of live.table.pins || []) if (p.kind === 'sound' && pn.has(String(p.id))) (p.layer = dest), n++;
      if (!n) return;
      broadcastTable();
      store.save();
    });
    // trazer para frente / enviar para trás (ordem de desenho)
    socket.on('token:order', ({ id, dir } = {}) => {
      if (!isGM()) return;
      const i = live.table.tokens.findIndex((t) => t.id === id);
      if (i < 0) return;
      const [tok] = live.table.tokens.splice(i, 1);
      if (dir === 'back') live.table.tokens.unshift(tok);
      else live.table.tokens.push(tok);
      broadcastTable();
    });
    socket.on('token:upsert', (tok) => {
      if (!isGM() || !tok) return;
      if ('conditions' in tok) {
        if (!Array.isArray(tok.conditions)) tok.conditions = [];
        syncCondsToCombat(tok.id, tok.conditions);
      }
      if ('attachTo' in tok) tok.attachTo = validAttach(tok.id, tok.attachTo);
      if ('phase2' in tok) tok.phase2 = Phase.cleanPhase(tok.phase2);
      const i = live.table.tokens.findIndex((t) => t.id === tok.id);
      const was = i >= 0 ? live.table.tokens[i].hp ?? live.table.tokens[i].maxHp ?? (monsterOf(live.table.tokens[i]) || {}).hp : null;
      // o Mestre mudou o lugar do token (Trazer o grupo, colar...): os presos a ele vão junto
      if (i >= 0 && Number.isFinite(+tok.x) && Number.isFinite(+tok.y)) moveKids(live.table.tokens[i], +tok.x - live.table.tokens[i].x, +tok.y - live.table.tokens[i].y);
      if (i >= 0) live.table.tokens[i] = Object.assign(live.table.tokens[i], tok);
      else live.table.tokens.push(Object.assign({ id: Store.id(), x: 1, y: 1, size: 1, color: '#888', layer: live.table.maps.length > 1 ? live.table.activeLayer : null }, tok));
      // token de personagem colocado pelo Mestre: entrega ao jogador conectado com esse personagem
      const t = live.table.tokens.find((x) => x.id === tok.id) || live.table.tokens[live.table.tokens.length - 1];
      if (t && t.characterId && !t.owner) {
        const pl = [...presence.values()].find((x) => !x.gm && x.characterId === t.characterId);
        if (pl) t.owner = pl.id;
        const ch = store.get('characters', t.characterId);
        if (ch && ch.portrait && !t.img) {
          t.img = ch.portrait;
          t.portraitOf = ch.portrait;
        }
        if (ch && t.clearBg === undefined) t.clearBg = !!ch.tokenClearBg;
        applyRaceVision(t, ch);
      }
      // caiu a 0 PV fora do combate (dentro dele, quem manda é a vida do combate)
      if (i >= 0 && 'hp' in tok && tok.hp !== null && !(Number(tok.hp) > 0) && Number(was) > 0) {
        const c = ((live.combat && live.combat.combatants) || []).find((x) => x.tokenId === tok.id) || null;
        if (!(c && c.maxHp) && startPhase(live.table.tokens[i], c, was) && c) broadcastCombat();
      }
      broadcastTable();
    });
    // o Mestre adianta a segunda fase ou desfaz a troca
    const phaseHost = ({ id, cb } = {}) => {
      const list = (live.combat && live.combat.combatants) || [];
      const tok = id ? live.table.tokens.find((t) => t.id === id) || null : null;
      return [tok, list.find((c) => (tok ? c.tokenId === tok.id : cb && c.id === cb)) || null];
    };
    socket.on('phase:start', (d) => {
      if (!isGM()) return;
      const [tok, c] = phaseHost(d || {});
      const hp = c && c.maxHp ? c.hp : tok ? tok.hp : null;
      if (!startPhase(tok, c, hp)) return;
      if (c) broadcastCombat();
      broadcastTable();
    });
    socket.on('phase:back', (d) => {
      if (!isGM()) return;
      const [tok, c] = phaseHost(d || {});
      if (!backPhase(tok, c)) return;
      io.emit('phase:show', null);
      if (c) broadcastCombat();
      broadcastTable();
    });
    // áudio anexado ao token: o Mestre anexa/ajusta/remove; o Mestre e o dono do token dão play e param
    const cleanTokSound = (v, prev = {}) => {
      if (!v || typeof v !== 'object') return null;
      const s = Object.assign({}, prev || {}, v);
      const url = String(s.url || '');
      if (!/^\/uploads\/[\w.-]+$/.test(url)) return null;
      return { url, name: String(s.name || '').slice(0, 60), radius: Math.max(1, Math.min(80, Number(s.radius) || 8)), volume: Math.max(0, Math.min(1, s.volume == null ? 0.6 : Number(s.volume) || 0)), loop: !!s.loop, on: !!s.on, playAt: Number(s.playAt) || 0 };
    };
    socket.on('token:sound', ({ id, set, play, stop } = {}) => {
      const tok = live.table.tokens.find((t) => t.id === id);
      if (!tok || !(me.gm || tok.owner === me.id)) return;
      if (set !== undefined) {
        if (!me.gm) return;
        tok.sound = set ? cleanTokSound(set, tok.sound) : null;
        if (!tok.sound) delete tok.sound;
      }
      if (tok.sound && play) Object.assign(tok.sound, tok.sound.loop ? { on: true } : { on: true, playAt: Date.now() });
      if (tok.sound && stop) Object.assign(tok.sound, tok.sound.loop ? { on: false } : { playAt: 0 });
      broadcastTable();
      store.save();
    });
    socket.on('token:delete', (id) => {
      if (!isGM()) return;
      live.table.tokens = live.table.tokens.filter((t) => t.id !== id);
      broadcastTable();
    });
    // ---- Névoa de guerra pintada (removida): clientes antigos que ainda mandem a máscara só a apagam ----
    socket.on('fog:set', () => {
      if (!isGM() || !live.table.fog) return;
      live.table.fog = null;
      io.emit('fog', null);
      store.save();
    });
    // ---- Áreas de efeito e desenhos na mesa (todos podem pôr; cada um tira os seus; o Mestre tira tudo) ----
    const SHAPES = ['circle', 'cone', 'line', 'cube'];
    const DKINDS = ['pen', 'line', 'rect', 'ellipse', 'text', 'smoke', 'label'];
    const color = (c) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : '#e53935');
    socket.on('tpl:add', (t) => {
      if (!perm('tpl')) return;
      if (!t || !SHAPES.includes(t.shape) || !Number.isFinite(+t.x) || !Number.isFinite(+t.y)) return;
      const list = live.table.templates || (live.table.templates = []);
      list.push({ id: String(t.id || Store.id()).slice(0, 20), shape: t.shape, x: +t.x, y: +t.y, dir: Number(t.dir) || 0, size: Math.max(0.5, Math.min(120, Number(t.size) || 6)), color: color(t.color), owner: me.gm ? null : me.id });
      if (list.length > 60) list.shift();
      broadcastTable();
    });
    socket.on('tpl:del', (id) => {
      const list = live.table.templates || [];
      const t = list.find((x) => x.id === id);
      if (!t || !(me.gm || t.owner === me.id)) return;
      live.table.templates = list.filter((x) => x !== t);
      broadcastTable();
    });
    // ---- Pinos no mapa (só o Mestre cria/edita): marcadores do Caderno e sons posicionais ----
    const cleanPin = (p, prev = {}) => {
      const num = (v, d) => (Number.isFinite(+v) ? Math.round(+v * 100) / 100 : d);
      const k0 = p.kind || prev.kind;
      const kind = k0 === 'sound' || k0 === 'memo' ? k0 : 'note'; // atualização parcial mantém o tipo
      const out = { id: String(p.id || prev.id || Store.id()).slice(0, 24), kind, x: num(p.x, prev.x || 0), y: num(p.y, prev.y || 0), title: String(p.title ?? prev.title ?? '').slice(0, 80), color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : prev.color || null, visible: p.visible != null ? !!p.visible : !!prev.visible };
      if (kind === 'note') out.noteId = String(p.noteId ?? prev.noteId ?? '').slice(0, 24);
      else if (kind === 'memo') out.text = String(p.text ?? prev.text ?? '').slice(0, 2000); // nota no mapa: texto que o Mestre revela quando quiser
      else {
        const s = Object.assign({}, prev.sound || {}, p.sound || {});
        const url = String(s.url || '');
        out.sound = { url: /^\/uploads\/[\w.-]+$/.test(url) ? url : '', name: String(s.name || '').slice(0, 60), radius: Math.max(1, Math.min(80, num(s.radius, 8))), volume: Math.max(0, Math.min(1, num(s.volume, 0.5))), on: s.on !== false, loop: s.loop !== false, playAt: Number(s.playAt) || 0 };
        // "uma vez": tocar agora (todos começam do início) ou parar
        if (p.sound && p.sound.play) Object.assign(out.sound, { on: true, playAt: Date.now() });
        if (p.sound && p.sound.stop) Object.assign(out.sound, { playAt: 0 });
        out.visible = false;
        // camada (andar) do som: num andar escondido ele não toca; som novo vai para a camada ativa
        const lay = 'layer' in p ? p.layer : 'layer' in prev ? prev.layer : (live.table.maps || []).length > 1 ? live.table.activeLayer : null;
        out.layer = typeof lay === 'string' && lay ? lay.slice(0, 20) : null;
      }
      return out;
    };
    socket.on('pin:upsert', (p = {}) => {
      if (!isGM() || !p || typeof p !== 'object') return;
      const list = live.table.pins || (live.table.pins = []);
      const i = list.findIndex((x) => x.id === p.id);
      // na mesa virtual há pinos de som e notas (marcadores do Caderno ficam para o planejamento)
      if (!['sound', 'memo'].includes(p.kind || (list[i] && list[i].kind))) return;
      if (i >= 0) list[i] = cleanPin(p, list[i]);
      else if (list.length < 300) list.push(cleanPin(p));
      broadcastTable();
      store.save();
    });
    socket.on('pin:delete', (id) => {
      if (!isGM()) return;
      live.table.pins = (live.table.pins || []).filter((x) => x.id !== id);
      broadcastTable();
      store.save();
    });
    // Desfazer/refazer do Mestre: volta tokens, desenhos e moldes para uma foto anterior
    socket.on('table:restore', (s = {}) => {
      if (!isGM()) return;
      if (Array.isArray(s.tokens)) {
        const now = new Map(live.table.tokens.map((t) => [t.id, t]));
        live.table.tokens = s.tokens.filter((t) => t && typeof t === 'object' && t.id).slice(0, 3000);
        // a vida do combate não volta com o Ctrl+Z; então a fase de quem está nele também não
        for (const c of (live.combat && live.combat.combatants) || []) {
          const t = c.tokenId && live.table.tokens.find((x) => x.id === c.tokenId);
          const cur = t && now.get(t.id);
          if (cur && !!cur.phaseOn !== !!t.phaseOn) for (const k of ['phaseOn', 'phasePrev', 'name', 'img', 'clearBg', 'size', 'hp', 'maxHp', 'ac']) {
            if (cur[k] === undefined) delete t[k];
            else t[k] = cur[k];
          }
        }
      }
      // desenhos com pontos inválidos (texto, NaN, infinito) ficam de fora, como no draw:add
      if (Array.isArray(s.drawings)) live.table.drawings = s.drawings.filter((d) => d && d.id && Array.isArray(d.pts) && d.pts.length >= 2 && d.pts.length <= 4000 && d.pts.every((v) => typeof v === 'number' && Number.isFinite(v))).slice(-400);
      if (Array.isArray(s.templates)) live.table.templates = s.templates.filter((d) => d && d.id).slice(-60);
      if (Array.isArray(s.traps)) live.table.traps = s.traps.map((t) => Traps.cleanTrap(t, null, Store.id)).filter(Boolean).slice(0, 200);
      broadcastTable();
      store.save();
    });
    socket.on('tpl:clear', () => {
      live.table.templates = me.gm ? [] : (live.table.templates || []).filter((x) => x.owner !== me.id);
      broadcastTable();
    });
    socket.on('draw:add', (d) => {
      if (!perm('draw')) return;
      if (!d || !DKINDS.includes(d.kind) || !Array.isArray(d.pts)) return;
      const pts = d.pts.slice(0, 4000).map(Number);
      if (pts.length < 2 || pts.some((v) => !Number.isFinite(v))) return;
      const list = live.table.drawings || (live.table.drawings = []);
      list.push({ id: String(d.id || Store.id()).slice(0, 20), kind: d.kind, pts, color: color(d.color), w: Math.max(1, Math.min(20, Number(d.w) || 3)), text: d.kind === 'text' || d.kind === 'label' ? String(d.text || '').slice(0, 120) : undefined, sz: d.kind === 'label' ? Math.max(1, Math.min(3, Math.round(Number(d.sz) || 2))) : undefined, gmOnly: me.gm && d.gmOnly ? true : undefined, r: d.kind === 'smoke' ? Math.max(0.25, Math.min(40, Number(d.r) || 2)) : undefined, circle: d.kind === 'smoke' && d.circle ? true : undefined, owner: me.gm ? null : me.id });
      if (list.length > 400) list.shift();
      broadcastTable();
    });
    // rótulo no mapa: mudar o texto, o lugar ou quem vê (dono ou Mestre)
    socket.on('draw:upd', (u = {}) => {
      const d = (live.table.drawings || []).find((x) => x.id === u.id);
      if (!d || d.kind !== 'label' || !(me.gm || d.owner === me.id)) return;
      if (typeof u.text === 'string' && u.text.trim()) d.text = u.text.trim().slice(0, 120);
      if (Array.isArray(u.pts) && u.pts.length === 2 && u.pts.every((v) => Number.isFinite(+v))) d.pts = u.pts.map((v) => Math.round(+v * 1000) / 1000);
      if ('sz' in u) d.sz = Math.max(1, Math.min(3, Math.round(Number(u.sz) || 2)));
      if ('color' in u) d.color = color(u.color);
      if ('gmOnly' in u && me.gm) d.gmOnly = u.gmOnly ? true : undefined;
      broadcastTable();
    });
    socket.on('draw:del', (id) => {
      const list = live.table.drawings || [];
      const d = list.find((x) => x.id === id);
      if (!d || !(me.gm || d.owner === me.id)) return;
      live.table.drawings = list.filter((x) => x !== d);
      broadcastTable();
    });
    socket.on('draw:clear', () => {
      live.table.drawings = me.gm ? [] : (live.table.drawings || []).filter((x) => x.owner !== me.id);
      broadcastTable();
    });

    // ---- Névoa dinâmica: paredes (em quadrados), portas e área explorada ----
    const WT = ['wall', 'door', 'window'];
    socket.on('walls:set', (list) => {
      if (!isGM() || !Array.isArray(list)) return;
      live.table.walls = list
        .filter((w) => w && [w.x1, w.y1, w.x2, w.y2].every(Number.isFinite))
        .slice(0, 5000)
        .map((w) => {
          const o = { id: String(w.id || Store.id()).slice(0, 20), x1: +w.x1, y1: +w.y1, x2: +w.x2, y2: +w.y2, t: WT.includes(w.t) ? w.t : 'wall' };
          if (typeof w.layer === 'string' && w.layer) o.layer = w.layer.slice(0, 20); // camada do mapa a que a parede pertence
          if (o.t === 'door') {
            o.open = !!w.open;
            if (w.locked) o.locked = true;
          }
          if (w.one) o.one = w.one > 0 ? 1 : -1;
          return o;
        });
      broadcastTable();
    });
    socket.on('door:toggle', (id) => {
      const d = (live.table.walls || []).find((w) => w.id === id && w.t === 'door');
      if (!d) return;
      const dyn = live.table.dyn || {};
      if (!me.gm && (!dyn.on || dyn.playersDoors === false || d.locked)) return;
      d.open = !d.open;
      broadcastTable();
    });
    socket.on('explored:set', (data) => {
      if (!isGM()) return;
      if (data && !(typeof data.mask === 'string' && data.mask.startsWith('data:image/png') && data.mask.length < 4e6)) return;
      live.table.explored = data ? { cell: Number(data.cell) || 6, w: Math.round(data.w), h: Math.round(data.h), mask: data.mask } : null;
      socket.broadcast.emit('explored', live.table.explored);
      store.save();
    });
    socket.on('table:set', (patch) => {
      if (!isGM() || !patch) return;
      if ('weather' in patch) {
        // clima e as opções personalizadas (intensidade, vento, velocidade, tom da cena, cor, raios)
        const w = patch.weather;
        const WX = ['rain', 'storm', 'hail', 'snow', 'blizzard', 'ash', 'fog', 'sand', 'leaves', 'fireflies', 'embers'];
        if (!w || !WX.includes(w.type)) live.table.weather = null;
        else {
          const o = { type: w.type };
          const num = (k, lo, hi) => {
            if (w[k] !== undefined && w[k] !== null && w[k] !== '' && Number.isFinite(+w[k])) o[k] = Math.round(Math.max(lo, Math.min(hi, +w[k])) * 100) / 100;
          };
          num('intensity', 0.2, 2.5);
          num('wind', -2, 2);
          num('speed', 0.25, 2.5);
          num('tint', 0, 2);
          if (/^#[0-9a-f]{6}$/i.test(w.color || '')) o.color = w.color.toLowerCase();
          if (typeof w.lightning === 'boolean') o.lightning = w.lightning;
          live.table.weather = o;
        }
      }
      if (patch.dyn && typeof patch.dyn === 'object') {
        const d = Object.assign({}, live.table.dyn || {});
        for (const k of ['on', 'explored', 'dark', 'playersDoors', 'gmPass']) if (k in patch.dyn) d[k] = !!patch.dyn[k];
        live.table.dyn = d;
      }
      if (Array.isArray(patch.walls)) live.table.walls = patch.walls.slice(0, 5000);
      const mapsBefore = (live.table.maps || []).map((m) => m.url).join('|');
      const idsBefore = (live.table.maps || []).map((m) => m.id);
      // Mudar o tamanho dos tokens ou a escala do mapa sem trocar de mapa: paredes e posições dos tokens são
      // reescaladas para tudo continuar no mesmo lugar do mapa (paredes e tokens ficam em "quadrados").
      if (!('mapUrl' in patch) && !Array.isArray(patch.maps)) {
        let f = 1;
        const gs0 = Number(live.table.gridSize) || 70;
        const sc0 = Number(live.table.mapScale) || 1;
        if ('gridSize' in patch && Number(patch.gridSize) > 0) f *= gs0 / Number(patch.gridSize);
        if ('mapScale' in patch && Number(patch.mapScale) > 0) f *= Number(patch.mapScale) / sc0;
        // proporção da grade (Medir quadrado com grade não quadrada): a altura muda à parte
        let fy = f;
        if ('mapAspect' in patch && Number(patch.mapAspect) > 0.2 && Number(patch.mapAspect) < 5) fy *= Number(patch.mapAspect) / (Number(live.table.mapAspect) || 1);
        if (Math.abs(f - 1) > 1e-6 || Math.abs(fy - 1) > 1e-6) {
          for (const w of live.table.walls || []) {
            w.x1 *= f;
            w.y1 *= fy;
            w.x2 *= f;
            w.y2 *= fy;
          }
          if (live.table.gridOff) live.table.gridOff = { x: live.table.gridOff.x * f, y: live.table.gridOff.y * fy };
          for (const t of live.table.templates || []) {
            t.x *= f;
            t.y *= fy;
          }
          // desenho sem pontos (arquivo antigo ou editado à mão) não pode interromper a troca de escala no meio
          // (as paredes já teriam sido reescaladas e os tokens não)
          for (const d of live.table.drawings || []) {
            if (!d || !Array.isArray(d.pts)) continue;
            d.pts = d.pts.map((v, i) => v * (i % 2 ? fy : f));
            if (Number.isFinite(d.r)) d.r *= f; // raio da escuridão acompanha a escala
          }
          // pinos (sons e marcações) ficam no mesmo ponto do mapa
          for (const pn of live.table.pins || []) {
            if (!Number.isFinite(pn.x) || !Number.isFinite(pn.y)) continue;
            pn.x *= f;
            pn.y *= fy;
            if (pn.sound && Number(pn.sound.radius) > 0) pn.sound.radius = Math.round(Number(pn.sound.radius) * f * 100) / 100;
          }
          // armadilhas cobrem o mesmo pedaço do mapa
          for (const tr of live.table.traps || []) {
            tr.x *= f;
            tr.y *= fy;
            tr.w *= f;
            tr.h *= fy;
          }
          for (const tk of live.table.tokens) {
            // mantém o centro do token no mesmo ponto do mapa (o tamanho dele não muda)
            const h = (Number(tk.size) || 1) / 2;
            tk.x = (tk.x + h) * f - h;
            tk.y = (tk.y + h) * fy - h;
          }
          live.table.explored = null;
        }
      }
      for (const k of ['gridSize', 'showGrid', 'spatial', 'audioMode', 'hearingRange', 'mapScale']) if (k in patch) live.table[k] = patch[k];
      if (patch.perms && typeof patch.perms === 'object') {
        // permissões dos jogadores: desenhar, áreas de efeito, pingar, régua compartilhada, girar/redimensionar o próprio token
        const pm = Object.assign({}, live.table.perms || {});
        for (const k of ['draw', 'tpl', 'ping', 'rulers', 'tokenEdit']) if (k in patch.perms) pm[k] = !!patch.perms[k];
        live.table.perms = pm;
      }
      if ('measure' in patch) live.table.measure = ['cheb', 'alt', 'euclid'].includes(patch.measure) ? patch.measure : 'cheb'; // regra da diagonal da régua
      if ('snap' in patch) live.table.snap = !!patch.snap; // ímã: tokens se encaixam na grade ao soltar
      if ('voiceMuffle' in patch) live.table.voiceMuffle = Math.max(0, Math.min(1, Number(patch.voiceMuffle) || 0));
      if ('floorAudio' in patch) live.table.floorAudio = patch.floorAudio === 'mute' ? 'mute' : 'muffle';
      // mapUrl (cenas de encontro, locais, versões antigas) troca tudo por um mapa só
      if ('mapUrl' in patch) live.table.maps = patch.mapUrl ? [{ id: mkId(), url: String(patch.mapUrl), name: String(patch.mapName || 'Mapa').slice(0, 60), visible: true }] : [];
      if (Array.isArray(patch.maps))
        live.table.maps = patch.maps
          .filter((m) => m && typeof m.url === 'string' && m.url)
          .slice(0, 30)
          .map((m) => ({ id: typeof m.id === 'string' && m.id ? m.id.slice(0, 20) : mkId(), url: m.url, name: String(m.name || 'Mapa').slice(0, 60), visible: m.visible !== false }));
      if ('activeLayer' in patch) live.table.activeLayer = patch.activeLayer;
      // a mesa tinha um mapa só e ganhou camadas: as paredes dele passam a pertencer a ele
      if (Array.isArray(patch.maps) && !('mapUrl' in patch) && mapsBefore && !mapsBefore.includes('|') && live.table.maps.length > 1) {
        const old = live.table.maps.find((m) => m.url === mapsBefore);
        if (old) for (const w of [...(live.table.walls || []), ...(live.table.traps || [])]) if (!w.layer) w.layer = old.id;
      }
      // camada removida: as paredes dela vão junto (senão passariam a valer em todos os mapas)
      if (Array.isArray(patch.maps) && !('mapUrl' in patch) && !Array.isArray(patch.walls)) {
        const now = new Set(live.table.maps.map((m) => m.id));
        const gone = new Set(idsBefore.filter((id) => !now.has(id)));
        if (gone.size) {
          live.table.walls = (live.table.walls || []).filter((w) => !w.layer || !gone.has(w.layer));
          live.table.pins = (live.table.pins || []).filter((p) => !p.layer || !gone.has(p.layer));
          live.table.traps = (live.table.traps || []).filter((p) => !p.layer || !gone.has(p.layer));
        }
      }
      // início da malha do mapa (em quadrados), medido no editor de paredes; mapa novo sem ela zera
      if ('mapAspect' in patch) live.table.mapAspect = Number(patch.mapAspect) > 0.2 && Number(patch.mapAspect) < 5 ? Number(patch.mapAspect) : 1;
      else if ('mapUrl' in patch || Array.isArray(patch.maps)) live.table.mapAspect = 1;
      if ('gridOff' in patch) live.table.gridOff = patch.gridOff && Number.isFinite(+patch.gridOff.x) && Number.isFinite(+patch.gridOff.y) ? { x: +patch.gridOff.x, y: +patch.gridOff.y } : null;
      else if ('mapUrl' in patch || Array.isArray(patch.maps)) live.table.gridOff = null;
      // Medir quadrado (régua) ou novo tamanho de quadrado no mapa atual: depois de reescalar, os tokens se encaixam
      // na grade nova (com o ímã ligado)
      const regrid = ('gridOff' in patch && patch.snap) || (('gridSize' in patch || 'mapScale' in patch) && live.table.snap);
      if (regrid && !('mapUrl' in patch) && !Array.isArray(patch.maps)) {
        for (const tk of live.table.tokens) Object.assign(tk, snapTokenPos(tk.x, tk.y, Number(tk.size) || 1, live.table.gridOff));
      }
      if ('mapUrl' in patch) {
        live.table.templates = [];
        live.table.drawings = [];
        // sons e notas pertencem ao mapa: trocar o mapa (encontro, local) não deixa os do mapa anterior para trás
        live.table.pins = [];
        live.table.traps = [];
      }
      // origem do mapa (cena de encontro ou mapa de um local): as paredes desenhadas na mesa voltam para ela
      if ('source' in patch) {
        const s = patch.source;
        live.table.source = s && ['encounter', 'location'].includes(s.kind) && typeof s.id === 'string'
          ? { kind: s.kind, id: s.id.slice(0, 40), imageId: typeof s.imageId === 'string' ? s.imageId.slice(0, 40) : null, gridSize: Number(s.gridSize) || 70, mapScale: Number(s.mapScale) || 1, mapAspect: Number(s.mapAspect) || 1 }
          : null;
      } else if ('mapUrl' in patch || Array.isArray(patch.maps)) live.table.source = null;
      ensureMaps();
      // mapa novo: o que foi explorado no anterior não vale mais
      if ((live.table.maps || []).map((m) => m.url).join('|') !== mapsBefore && !('explored' in patch)) live.table.explored = null;
      broadcastTable();
    });

    // ---- Cadeiras nas bordas da mesa (origem da voz no áudio espacial) ----
    const SEAT_COUNT = 12;
    socket.on('seat:take', (index) => {
      const seats = live.table.seats || (live.table.seats = {});
      for (const k of Object.keys(seats)) if (seats[k].id === me.id) delete seats[k];
      if (Number.isInteger(index) && index >= 0 && index < SEAT_COUNT) {
        if (seats[index] && seats[index].id !== me.id) return broadcastTable();
        seats[index] = { id: me.id, name: me.characterName || me.name, color: me.color };
      }
      broadcastTable();
    });
    socket.on('seat:clear', (index) => {
      if (!isGM() || !live.table.seats) return;
      delete live.table.seats[index];
      broadcastTable();
    });
    socket.on('ping:map', ({ x, y }) => {
      if (!perm('ping')) return;
      if (Number.isFinite(x) && Number.isFinite(y)) io.emit('ping:map', { x, y, color: me.color, name: me.name });
    });

    // ---- Régua compartilhada: a régua de um jogador aparece para todos (não é salva) ----
    socket.on('ruler', (r) => {
      if (me.gm || !perm('rulers')) return;
      const pts = r && Array.isArray(r.pts) ? r.pts.slice(0, 24).filter((p) => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1])).map((p) => [Math.round(+p[0] * 100) / 100, Math.round(+p[1] * 100) / 100]) : [];
      socket.broadcast.emit('ruler', { id: me.id, name: me.characterName || me.name, color: me.color, pts: pts.length >= 2 ? pts : null });
    });

    // ---- Cenas: a mesa inteira (mapas, tokens, paredes, desenhos, névoa, clima) guardada para trocar com um clique ----
    socket.on('scene:save', ({ id, name } = {}) => {
      if (!isGM()) return;
      const list = live.scenes || (live.scenes = []);
      let sc = id ? list.find((s) => s.id === id) : null;
      if (!sc) {
        if (list.length >= 60) return;
        sc = { id: 'sc' + Math.random().toString(36).slice(2, 9) };
        list.push(sc);
      }
      if (typeof name === 'string' && name.trim()) sc.name = name.trim().slice(0, 60);
      if (!sc.name) sc.name = `Cena ${list.length}`;
      storeScene(sc);
      live.table.sceneId = sc.id;
      emitScenes();
      store.save();
    });
    socket.on('scene:load', ({ id, blank } = {}) => {
      if (!isGM()) return;
      const list = live.scenes || (live.scenes = []);
      const next = blank ? null : list.find((s) => s.id === id);
      if (!blank && !next) return;
      if (next && next.id === live.table.sceneId) return;
      // a mesa atual é guardada antes de trocar (nada se perde): na cena dela, ou numa cena nova se ainda não tinha
      const cur = live.table.sceneId && list.find((s) => s.id === live.table.sceneId);
      if (cur) storeScene(cur);
      else if ((live.table.maps || []).length || (live.table.tokens || []).length) {
        const sc = { id: 'sc' + Math.random().toString(36).slice(2, 9), name: `Mesa de ${new Date().toLocaleDateString('pt-BR')}` };
        storeScene(sc);
        list.push(sc);
      }
      applyTable(next ? next.table : {}, next ? next.id : null, { name: next ? next.name : '' });
    });
    socket.on('scene:rename', ({ id, name } = {}) => {
      const sc = isGM() && (live.scenes || []).find((s) => s.id === id);
      if (!sc || typeof name !== 'string' || !name.trim()) return;
      sc.name = name.trim().slice(0, 60);
      emitScenes();
      store.save();
    });
    socket.on('scene:delete', ({ id } = {}) => {
      if (!isGM()) return;
      live.scenes = (live.scenes || []).filter((s) => s.id !== id);
      if (live.table.sceneId === id) live.table.sceneId = null;
      emitScenes();
      store.save();
    });
    socket.on('scene:move', ({ id, dir } = {}) => {
      const list = live.scenes || [];
      const i = list.findIndex((s) => s.id === id);
      const j = i + (dir < 0 ? -1 : 1);
      if (!isGM() || i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      emitScenes();
      store.save();
    });

    // ---- Sessão de jogo: iniciar / encerrar (ao encerrar, todos os jogadores saem da mesa e da voz) ----
    socket.on('session:start', ({ id, title } = {}) => {
      if (!isGM()) return;
      live.activeSession = { id: String(id || '').slice(0, 40), title: String(title || 'Sessão').slice(0, 120), startedAt: Date.now() };
      io.emit('session', live.activeSession);
      store.save();
    });
    socket.on('session:end', (_, ack) => {
      if (!isGM()) return;
      const s = live.activeSession;
      live.activeSession = null;
      // cadeiras livres
      live.table.seats = {};
      // música e camadas param
      Object.assign(live.music, { kind: null, id: '', index: 0, title: '', padId: null, paused: false, pos: 0, startedAt: 0, queue: [], qi: 0 });
      io.emit('music', Object.assign({}, live.music, { ch: 'main', serverNow: Date.now() }));
      for (const ch of Object.keys(live.musicLayers || {})) io.emit('music', { kind: null, ch, serverNow: Date.now() });
      live.musicLayers = {};
      // chat limpo para a próxima sessão
      live.chat = [];
      io.emit('chat:cleared');
      // todos saem da voz (inclusive o Mestre) e os jogadores são desconectados
      io.emit('session:ended', { title: s ? s.title : '' });
      io.emit('session', null);
      for (const pl of [...presence.values()]) {
        if (pl.voice) {
          pl.voice = false;
          io.emit('voice:peer-left', pl.id);
        }
      }
      setTimeout(() => {
        for (const [, sk] of io.of('/').sockets) if (sk.data.user && !sk.data.user.gm) sk.disconnect(true);
        broadcastTable();
        broadcastPresence();
      }, 300);
      store.save();
      // backup ao fim de cada sessão (rodízio: os 10 mais recentes)
      try {
        store.backup('sessao', s && s.title ? s.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : '');
      } catch (e) {
        console.error('[backup] falhou ao encerrar a sessão:', e);
      }
      if (typeof ack === 'function') ack({ ok: true, session: s });
    });

    socket.on('combat:set', (combat) => {
      if (!isGM() || !combat || typeof combat !== 'object') return;
      const before = (live.combat && live.combat.combatants) || [];
      live.combat = cleanCombat(combat);
      let tchanged = phaseCheck(before);
      broadcastCombat();
      // condições mudadas no combate aparecem no token ligado
      for (const c of live.combat.combatants) {
        const tok = c.tokenId && live.table.tokens.find((t) => t.id === c.tokenId);
        if (tok && Array.isArray(c.conditions) && JSON.stringify(tok.conditions || []) !== JSON.stringify(c.conditions)) {
          tok.conditions = c.conditions.slice();
          tchanged = true;
        }
        if (tok && tok.summonOf && Number.isFinite(+c.hp) && +c.hp !== tok.hp) {
          tok.hp = Math.max(0, +c.hp);
          tchanged = true;
        }
      }
      if (tchanged) broadcastTable();
    });

    socket.on('chat:send', ({ text, toGM }) => {
      text = String(text || '').trim().slice(0, 2000);
      if (!text) return;
      const visibleTo = toGM && !me.gm ? [me.id] : null;
      pushMessage({ from: me.id, fromName: me.characterName || me.name, color: me.color, text, visibleTo, whisper: !!visibleTo });
    });
    const cleanSkin = (v) => (/^[a-z-]{2,24}$/.test(String(v || '')) ? String(v) : undefined); // skin dos dados 3D
    const cleanColor = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : undefined);
    socket.on('chat:roll', ({ expr, label, hidden, diceColor, diceColor2, diceSkin }, ack) => {
      try {
        const r = Dice.roll(expr);
        // Só o Mestre pode fazer rolagens ocultas
        hidden = !!hidden && isGM();
        const visibleTo = hidden ? [me.id] : null;
        pushMessage({ from: me.id, fromName: me.characterName || me.name, color: me.color, roll: r, breakdown: Dice.breakdown(r), label: label ? String(label).slice(0, 80) : '', visibleTo, whisper: !!hidden, diceColor: cleanColor(diceColor), diceColor2: cleanColor(diceColor2), diceSkin: cleanSkin(diceSkin) });
        if (typeof ack === 'function') ack({ ok: true, result: r });
      } catch (e) {
        if (typeof ack === 'function') ack({ ok: false, error: e.message });
      }
    });
    // ---- Chamar o Mestre: fila de chamados. O jogador entra no fim da fila (chamar de novo não perde o lugar),
    // o Mestre atende o primeiro (ou tira qualquer um) e cada jogador sabe a sua posição. ----
    const sendQueue = (seen = []) => {
      const list = attentionList();
      io.to('gm').emit('attention', list);
      list.forEach((c, i) => io.to('u:' + c.id).emit('attention:mine', { on: true, pos: i + 1, total: list.length }));
      for (const id of seen) io.to('u:' + id).emit('attention:mine', { on: false, seen: true });
    };
    if (me.gm) socket.emit('attention', attentionList());
    else {
      const list = attentionList();
      const i = list.findIndex((c) => c.id === me.id);
      socket.emit('attention:mine', i >= 0 ? { on: true, pos: i + 1, total: list.length } : { on: false });
    }
    socket.on('attention:call', (on) => {
      if (isGM()) return;
      if (on === false) {
        if (!attention.delete(me.id)) return;
        io.to('u:' + me.id).emit('attention:mine', { on: false });
        return sendQueue();
      }
      if (attention.has(me.id)) return sendQueue(); // já está na fila: mantém o lugar
      attention.set(me.id, { id: me.id, name: me.characterName || me.name || 'Jogador', color: me.color, at: Date.now() });
      sendQueue();
      io.to('gm').emit('attention:ping', attention.get(me.id));
    });
    // o Mestre atende/tira um chamado (id) ou limpa a fila toda (sem id)
    socket.on('attention:clear', (id) => {
      if (!isGM()) return;
      const ids = id ? [String(id)].filter((x) => attention.has(x)) : [...attention.keys()];
      ids.forEach((x) => attention.delete(x));
      sendQueue(ids);
    });
    // ---- Pedir atenção: o Mestre chama o foco de todos (mesa divagando). Os jogadores veem um aviso em tela
    // cheia e respondem "Estou aqui"; o Mestre acompanha quem já voltou. Quem entra no meio também recebe. ----
    const focusPlayers = () => [...presence.values()].filter((p) => !p.gm && p.sockets && p.sockets.size).map((p) => ({ id: p.id, name: p.characterName || p.name || 'Jogador', color: p.color }));
    const focusState = () => (focus.req ? { id: focus.req.id, at: focus.req.at, players: focusPlayers().map((p) => Object.assign(p, { ok: focus.req.acks.has(p.id) })) } : null);
    const focusForPlayer = () => ({ id: focus.req.id, at: focus.req.at });
    if (me.gm) socket.emit('focus:state', focusState());
    else if (focus.req && !focus.req.acks.has(me.id)) {
      socket.emit('focus:call', focusForPlayer());
      io.to('gm').emit('focus:state', focusState());
    }
    socket.on('focus:call', () => {
      if (!isGM()) return;
      focus.req = { id: Store.id(), at: Date.now(), acks: new Set() };
      io.to('players').emit('focus:call', focusForPlayer());
      io.to('gm').emit('focus:state', focusState());
    });
    socket.on('focus:ack', (id) => {
      if (isGM() || !focus.req || id !== focus.req.id || focus.req.acks.has(me.id)) return;
      focus.req.acks.add(me.id);
      io.to('u:' + me.id).emit('focus:end', { id }); // fecha nas outras abas do mesmo jogador
      io.to('gm').emit('focus:state', focusState());
    });
    socket.on('focus:end', () => {
      if (!isGM() || !focus.req) return;
      const id = focus.req.id;
      focus.req = null;
      io.to('players').emit('focus:end', { id });
      io.to('gm').emit('focus:state', null);
    });
    // ---- Pedir teste: o Mestre pede (ex.: Furtividade CD 15) e os resultados chegam numa lista só ----
    const checks = live.checks || (live.checks = []);
    const checkForPlayer = (c) => ({ id: c.id, kind: c.kind, key: c.key, label: c.label, dc: c.showDc ? c.dc : null, secret: c.secret });
    socket.on('check:request', (c = {}) => {
      if (!isGM()) return;
      const req = {
        id: Store.id(),
        kind: ['skill', 'save', 'ability'].includes(c.kind) ? c.kind : 'skill',
        key: String(c.key || '').slice(0, 40),
        label: String(c.label || 'Teste').slice(0, 60),
        dc: Number.isFinite(+c.dc) && +c.dc > 0 ? Math.round(+c.dc) : null,
        showDc: !!c.showDc,
        secret: !!c.secret,
        to: Array.isArray(c.to) && c.to.length ? c.to.map(String).slice(0, 30) : null,
        results: {},
        at: Date.now()
      };
      checks.unshift(req);
      checks.length = Math.min(checks.length, 5);
      for (const s of io.sockets.sockets.values()) {
        const u = s.data.user;
        if (!u || u.gm) continue;
        if (!req.to || req.to.includes(u.characterId)) s.emit('check:request', checkForPlayer(req));
      }
      io.to('gm').emit('check:update', req);
    });
    socket.on('check:roll', ({ id, mod, mode, diceColor, diceColor2, diceSkin } = {}, ack) => {
      const req = checks.find((x) => x.id === id);
      if (!req || me.gm) return;
      if (req.to && !req.to.includes(me.characterId)) return;
      const m = Math.max(-20, Math.min(30, Math.round(Number(mod) || 0)));
      const d = mode === 'adv' ? '2d20kh1' : mode === 'dis' ? '2d20kl1' : '1d20';
      const r = Dice.roll(`${d}${m >= 0 ? '+' : ''}${m}`);
      const name = me.characterName || me.name;
      req.results[me.characterId || me.id] = { name, total: r.total, crit: r.crit || null, mode: mode || null };
      pushMessage({ from: me.id, fromName: name, color: me.color, roll: r, breakdown: Dice.breakdown(r), label: `Teste: ${req.label}`, visibleTo: req.secret ? [me.id] : null, whisper: req.secret, diceColor: cleanColor(diceColor), diceColor2: cleanColor(diceColor2), diceSkin: cleanSkin(diceSkin) });
      io.to('gm').emit('check:update', req);
      if (typeof ack === 'function') ack({ ok: true, total: r.total });
    });
    socket.on('chat:clear', () => {
      if (!isGM()) return;
      live.chat = [];
      io.emit('chat:cleared');
      store.save();
    });

    // ---- Visão geral da campanha (só campos públicos) ----
    // ---- Folhetos: o Mestre mostra a todos ou a alguns personagens ----
    socket.on('handout:show', ({ id, to } = {}) => {
      if (!isGM()) return;
      const h = store.get('handouts', id);
      if (!h) return;
      const list = Array.isArray(to) ? to.map(String).slice(0, 50) : null;
      // quem já tinha recebido continua com ele
      const prev = Array.isArray(h.shownTo) ? h.shownTo : [];
      const shownTo = !list ? 'all' : h.shownTo === 'all' ? 'all' : [...new Set([...prev, ...list])];
      const saved = store.upsert('handouts', { id: h.id, shownTo, shownAt: Date.now() });
      const payload = handoutPublic(saved);
      for (const s of io.sockets.sockets.values()) {
        const u = s.data.user;
        if (!u || u.gm) continue;
        if (!list || list.includes(u.characterId)) s.emit('handout', payload);
      }
    });
    // Mestre mostra uma imagem na hora (ex.: o rosto de um NPC), sem virar folheto
    socket.on('image:show', ({ title, url, text } = {}, ack) => {
      if (!isGM()) return;
      const u = String(url || '');
      if (!/^(\/uploads\/|https?:\/\/|data:image\/)/i.test(u)) return typeof ack === 'function' && ack({ error: 'Imagem inválida' });
      const payload = { title: String(title || '').slice(0, 80), url: u.slice(0, 2000000), text: String(text || '').slice(0, 4000) };
      let count = 0;
      for (const s of io.sockets.sockets.values()) {
        const usr = s.data.user;
        if (!usr || usr.gm) continue;
        s.emit('image:show', payload);
        count++;
      }
      if (typeof ack === 'function') ack({ ok: true, count: new Set([...io.sockets.sockets.values()].filter((s) => s.data.user && !s.data.user.gm).map((s) => s.data.user.id)).size });
    });
    socket.on('handout:hide', ({ id } = {}) => {
      if (!isGM()) return;
      if (store.get('handouts', id)) store.upsert('handouts', { id, shownTo: null });
    });
    socket.on('overview:get', (ack) => {
      if (typeof ack !== 'function') return;
      const camp = store.get('campaigns', store.data.activeCampaignId);
      if (!camp) return ack({ campaign: null });
      const cid = camp.id;
      const online = new Set([...presence.values()].map((p) => p.characterId).filter(Boolean));
      ack({
        campaign: { name: camp.name, setting: camp.setting || '', description: camp.description || '', level: camp.level || null },
        sessions: store.list('sessions', { campaignId: cid }).filter((s) => !s.hidden)
          .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.number || 0) - (a.number || 0))
          .map((s) => ({ title: s.title, number: s.number, date: s.date, summary: s.summary || '' })),
        players: store.list('characters', { campaignId: cid }).map((c) => ({ id: c.id, name: c.name, cls: c.cls, level: c.level, race: c.race, color: c.color, portrait: c.portrait || null, player: c.player, online: online.has(c.id), mine: c.owner === me.id })),
        npcs: store.list('npcs', { campaignId: cid }).filter((n) => !n.hidden).map((n) => ({ name: n.name, role: n.role, location: n.location, attitude: n.attitude, appearance: n.appearance })),
        locations: store.list('locations', { campaignId: cid }).filter((l) => !l.hidden && l.category !== 'battlemap').map((l) => ({ id: l.id, name: l.name, kind: l.kind, region: l.region, description: l.description, images: (l.images || []).map((im) => ({ url: im.url, name: im.name || '' })) })),
        handouts: store.list('handouts', { campaignId: cid }).filter((h) => handoutFor(h, me)).sort((a, b) => (b.shownAt || 0) - (a.shownAt || 0)).map(handoutPublic)
      });
    });

    // ---- Fichas de personagem do jogador (salvas na campanha ativa) ----
    const canEditSheet = (c) => me.gm || !c.owner || c.owner === me.id;
    socket.on('sheet:list', (ack) => {
      if (typeof ack !== 'function') return;
      const cid = store.data.activeCampaignId;
      ack(store.list('characters', { campaignId: cid }).filter((c) => me.gm || c.owner === me.id || (!c.owner && c.id === me.characterId)));
    });
    socket.on('sheet:get', (id, ack) => {
      const c = store.get('characters', id);
      if (typeof ack === 'function') ack(c && canEditSheet(c) ? c : null);
    });
    socket.on('sheet:save', (doc, ack) => {
      if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return;
      // id da ficha: só texto simples (um número, um objeto ou "__proto__" criavam fichas que ninguém conseguia abrir)
      if (doc.id && !okId(doc.id)) return typeof ack === 'function' && ack({ error: 'Ficha inválida' });
      const cid = store.data.activeCampaignId;
      if (!cid) return typeof ack === 'function' && ack({ error: 'O Mestre ainda não abriu uma campanha.' });
      const prev = doc.id ? store.get('characters', doc.id) : null;
      if (prev && !canEditSheet(prev)) return typeof ack === 'function' && ack({ error: 'Esta ficha pertence a outro jogador.' });
      const item = store.upsert('characters', Object.assign({}, doc, {
        campaignId: prev ? prev.campaignId : cid,
        owner: prev && prev.owner ? prev.owner : me.gm ? doc.owner || null : me.id,
        // quem criou a ficha (o jogador não escolhe): só ele (ou o Mestre) pode apagá-la
        createdBy: prev ? prev.createdBy || null : me.gm ? null : me.id,
        player: doc.player || (prev && prev.player) || (me.gm ? '' : me.name)
      }));
      syncCharacterTokens(item);
      syncCharacterCombat(item);
      io.to('gm').emit('sheet:changed', { id: item.id, by: me.id });
      if (item.owner && item.owner !== me.id) io.to('u:' + item.owner).emit('sheet:changed', { id: item.id, by: me.id });
      portraitsChanged();
      if (typeof ack === 'function') ack({ ok: true, item });
    });
    socket.on('upload:image', (dataUrl, ack) => {
      if (typeof ack !== 'function') return;
      if (typeof dataUrl !== 'string' || dataUrl.length > 3e6) return ack({ error: 'Imagem grande demais' });
      const url = saveImage(dataUrl);
      ack(url ? { url } : { error: 'Imagem inválida (use PNG, JPG, WEBP ou GIF)' });
    });
    socket.on('sheet:delete', (id, ack) => {
      const c = store.get('characters', id);
      if (!c || (!me.gm && c.owner !== me.id)) return typeof ack === 'function' && ack({ error: 'Sem permissão' });
      // o personagem de um colega que você só assumiu (ele estava fora da mesa) não pode ser apagado por você
      if (!me.gm && c.createdBy && c.createdBy !== me.id) return typeof ack === 'function' && ack({ error: 'Só quem criou esta ficha (ou o Mestre) pode apagá-la.' });
      store.remove('characters', id);
      io.to('gm').emit('sheet:changed', { id, deleted: true });
      if (typeof ack === 'function') ack({ ok: true });
    });
    // Jogador passa a usar um personagem na mesa (sem reconectar)
    socket.on('me:character', (id, ack) => {
      if (me.gm) return;
      let c = id ? store.get('characters', id) : null;
      if (id && !c) return typeof ack === 'function' && ack({ error: 'Personagem indisponível' });
      if (c && c.owner && c.owner !== me.id && ownerOnline(c.owner)) return typeof ack === 'function' && ack({ error: `${c.name} já está na mesa com outro jogador` });
      c = claimCharacter(c, me.id);
      me.characterId = c ? c.id : null;
      me.characterName = c ? c.name : null;
      if (c && c.color) me.color = c.color;
      Object.assign(p, { characterId: me.characterId, characterName: me.characterName, color: me.color });
      for (const t of live.table.tokens) if (t.owner === me.id) delete t.owner;
      ensurePlayerToken(me);
      broadcastPresence();
      socket.emit('me', me);
      if (typeof ack === 'function') ack({ ok: true, me });
    });

    // ---- Voz (sinalização WebRTC em malha) ----
    socket.on('voice:join', (ack) => {
      const others = [...presence.values()].filter((x) => x.voice && x.id !== me.id).map((x) => x.id);
      p.voice = true;
      p.page = (socket.handshake.auth || {}).page; // página que está na voz (para reconhecer quando ela é recarregada)
      broadcastPresence();
      if (typeof ack === 'function') ack({ peers: others });
    });
    socket.on('voice:leave', () => {
      p.voice = false;
      p.cam = false;
      socket.broadcast.emit('voice:peer-left', me.id);
      broadcastPresence();
    });
    socket.on('voice:state', ({ muted, cam } = {}) => {
      p.muted = !!muted;
      p.cam = !!cam;
      broadcastPresence();
    });
    socket.on('rtc:signal', ({ to, data }) => {
      if (typeof to !== 'string') return;
      io.to('u:' + to).emit('rtc:signal', { from: me.id, data });
    });

    socket.on('disconnect', (reason) => {
      if (!me.gm) socket.broadcast.emit('ruler', { id: me.id, pts: null }); // régua de quem saiu some
      p.sockets.delete(socket.id);
      if (p.sockets.size) return;
      const gone = () => {
        goneTm.delete(me.id);
        if (p.sockets.size || presence.get(me.id) !== p) return; // voltou (ou já foi substituído)
        if (p.voice) io.emit('voice:peer-left', me.id);
        presence.delete(me.id);
        broadcastPresence();
        if (focus.req && !me.gm) io.to('gm').emit('focus:state', focusState());
      };
      // queda da conexão (não foi a pessoa nem o servidor que desconectou): espera um pouco antes de dar como saída
      if (/transport|ping timeout/.test(String(reason))) {
        clearTimeout(goneTm.get(me.id));
        goneTm.set(me.id, setTimeout(gone, PRESENCE_GRACE_MS));
      } else gone();
    });
  });

  const actualPort = server.address().port;
  return {
    port: actualPort,
    gmKey,
    certPem: cert,
    close() {
      try {
        store.saveNow();
      } catch {}
      tunnel.stop();
      io.close();
      server.close();
    }
  };
}

module.exports = { startServer, lanIPs };
