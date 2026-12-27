// Backup na nuvem pelo Google Drive.
// - Login do Google no navegador do sistema (OAuth para apps instalados, com PKCE e retorno em 127.0.0.1).
// - Permissão "drive.file": o app só enxerga os arquivos que ele mesmo criou, nunca o resto do Drive.
// - O acesso fica guardado criptografado pelo Windows (safeStorage do Electron), fora do data.json e dos backups.
// - Envio incremental: os dados (data.json compactado) vão a cada backup; imagens e livros só uma vez cada.
const fs = require('fs');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const KEEP_SNAPSHOTS = 30; // cópias dos dados guardadas no Drive (as mais antigas vão para a lixeira do Drive)
const ROOT_NAME = 'Dungeon Desk - Backup';

function b64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}
const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.pdf': 'application/pdf', '.json': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.webm': 'video/webm', '.mp4': 'video/mp4' };
const mimeOf = (f) => MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';

class GDrive {
  // secure: { available(), encrypt(str) → str, decrypt(str) → str } • openExternal(url) • clientFile: JSON com client_id/client_secret
  // urls: só para testes (aponta para um Google de mentira)
  constructor({ dataDir, store, uploadsDir, booksDir, contentDir, secure, openExternal, clientFile, urls = {} }) {
    this.dataDir = dataDir;
    this.store = store;
    this.dirs = Object.assign({ imagens: uploadsDir, livros: booksDir }, contentDir ? { conteudo: contentDir } : {});
    this.secure = secure || null;
    this.openExternal = openExternal || null;
    this.clientFile = clientFile;
    this.u = Object.assign(
      {
        auth: 'https://accounts.google.com/o/oauth2/v2/auth',
        token: 'https://oauth2.googleapis.com/token',
        revoke: 'https://oauth2.googleapis.com/revoke',
        api: 'https://www.googleapis.com/drive/v3',
        upload: 'https://www.googleapis.com/upload/drive/v3',
      },
      urls,
    );
    this.authFile = path.join(dataDir, 'nuvem-acesso.json'); // acesso criptografado (nunca entra em backup)
    this.stateFile = path.join(dataDir, 'nuvem-estado.json'); // o que já foi enviado
    this.access = null; // { token, exp }
    this.busy = null; // 'enviando' | 'restaurando' | 'conectando'
    this.progress = null; // { done, total, what }
    this.pendingLogin = null;
    this.state = this.readState();
  }

  // ---------- configuração e estado ----------
  client() {
    try {
      const c = JSON.parse(fs.readFileSync(this.clientFile, 'utf8'));
      const o = c.installed || c.web || c;
      if (o.client_id && o.client_secret) return { id: o.client_id, secret: o.client_secret };
    } catch {}
    return null;
  }
  readState() {
    try {
      const s = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      return Object.assign({ files: {}, folders: {} }, s);
    } catch {
      return { files: {}, folders: {} };
    }
  }
  saveState() {
    const tmp = this.stateFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.state));
    fs.renameSync(tmp, this.stateFile);
  }
  readAuth() {
    try {
      const a = JSON.parse(fs.readFileSync(this.authFile, 'utf8'));
      return { email: a.email, refresh: this.secure.decrypt(a.refresh) };
    } catch {
      return null;
    }
  }
  status() {
    const auth = this.secure && this.secure.available() ? this.readAuth() : null;
    return {
      supported: !!(this.secure && this.secure.available() && this.openExternal),
      configured: !!this.client(),
      connected: !!auth,
      email: auth ? auth.email : null,
      lastSync: this.state.lastSync || null,
      lastError: this.state.lastError || null,
      busy: this.busy,
      progress: this.progress,
      waitingLogin: !!this.pendingLogin,
    };
  }

  // ---------- login ----------
  async connect() {
    const c = this.client();
    if (!c) throw new Error('O backup no Google Drive ainda não foi configurado neste app.');
    if (!this.secure || !this.secure.available()) throw new Error('Este computador não permite guardar o acesso com segurança.');
    if (this.pendingLogin) {
      this.openExternal(this.pendingLogin.url); // reabre a página de login
      return this.pendingLogin.done;
    }
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const st = b64url(crypto.randomBytes(18));
    const srv = http.createServer();
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const redirect = `http://127.0.0.1:${srv.address().port}/`;
    const url = `${this.u.auth}?${new URLSearchParams({ client_id: c.id, redirect_uri: redirect, response_type: 'code', scope: `${SCOPE} openid email`, code_challenge: challenge, code_challenge_method: 'S256', state: st, access_type: 'offline', prompt: 'consent' })}`;
    const page = (ok, msg) => `<!doctype html><meta charset="utf-8"><title>Dungeon Desk</title><body style="font-family:system-ui;background:#141416;color:#eee;display:grid;place-items:center;height:90vh"><div style="text-align:center"><h2>${ok ? '✔ Google Drive conectado' : '✖ Não foi possível conectar'}</h2><p>${msg}</p></div></body>`;
    const done = new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('O login no Google não foi concluído a tempo.')), 5 * 60 * 1000);
      const finish = (err, val) => {
        clearTimeout(timer);
        srv.close();
        this.pendingLogin = null;
        if (this.busy === 'conectando') this.busy = null;
        if (err) reject(err);
        else resolve(val);
      };
      srv.on('request', async (req, res) => {
        const q = new URL(req.url, redirect).searchParams;
        if (!q.get('code') && !q.get('error')) {
          res.writeHead(404).end();
          return;
        }
        if (q.get('state') !== st) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(false, 'Resposta inválida. Tente de novo pelo app.'));
          return;
        }
        if (q.get('error')) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(false, 'O acesso foi recusado. Pode fechar esta aba.'));
          finish(new Error('O acesso ao Google Drive foi recusado.'));
          return;
        }
        try {
          const tok = await this.post(this.u.token, { code: q.get('code'), client_id: c.id, client_secret: c.secret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier });
          if (!tok.refresh_token) throw new Error('O Google não devolveu o acesso permanente.');
          // o Google deixa desmarcar a caixa do Drive na tela de permissão: sem ela não há o que fazer
          if (tok.scope && !String(tok.scope).split(' ').includes(SCOPE)) {
            this.post(this.u.revoke, { token: tok.refresh_token }).catch(() => {});
            const msg = 'Faltou marcar a permissão do Google Drive na tela do Google. Clique em Conectar de novo e marque a caixa do Drive.';
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(false, msg));
            finish(new Error(msg));
            return;
          }
          let email = null;
          try {
            const p = JSON.parse(Buffer.from(String(tok.id_token).split('.')[1], 'base64').toString());
            email = p.email || null;
          } catch {}
          fs.writeFileSync(this.authFile, JSON.stringify({ email, refresh: this.secure.encrypt(tok.refresh_token) }));
          this.access = { token: tok.access_token, exp: Date.now() + (tok.expires_in - 60) * 1000 };
          // conta nova: esquece o que foi enviado para a conta anterior
          if (this.state.email !== email) this.state = { files: {}, folders: {}, email };
          this.state.lastError = null;
          this.saveState();
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(true, 'Pode fechar esta aba e voltar ao Dungeon Desk.'));
          finish(null, { email });
        } catch (e) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(false, 'Algo deu errado. Tente de novo pelo app.'));
          finish(e);
        }
      });
    });
    this.busy = 'conectando';
    this.pendingLogin = { url, done };
    done.catch(() => {});
    this.openExternal(url);
    return done;
  }

  async disconnect() {
    const a = this.secure && this.secure.available() ? this.readAuth() : null;
    if (a) {
      try {
        await fetch(`${this.u.revoke}?token=${encodeURIComponent(a.refresh)}`, { method: 'POST' });
      } catch {}
    }
    try {
      fs.unlinkSync(this.authFile);
    } catch {}
    this.access = null;
  }

  // ---------- chamadas ao Google ----------
  async post(url, form) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new Error(j.error_description || j.error || `Erro ${r.status} no login do Google`);
      e.code = j.error;
      throw e;
    }
    return j;
  }
  async token() {
    if (this.access && this.access.exp > Date.now()) return this.access.token;
    const a = this.readAuth();
    const c = this.client();
    if (!a || !c) throw new Error('O Google Drive não está conectado.');
    try {
      const t = await this.post(this.u.token, { client_id: c.id, client_secret: c.secret, refresh_token: a.refresh, grant_type: 'refresh_token' });
      this.access = { token: t.access_token, exp: Date.now() + (t.expires_in - 60) * 1000 };
      return this.access.token;
    } catch (e) {
      if (e.code === 'invalid_grant') {
        // acesso revogado ou expirado: precisa conectar de novo
        try {
          fs.unlinkSync(this.authFile);
        } catch {}
        throw new Error('O acesso ao Google Drive expirou ou foi removido. Conecte de novo.');
      }
      throw e;
    }
  }
  async api(method, url, { json, body, headers = {}, raw = false } = {}) {
    for (let attempt = 0; ; attempt++) {
      const h = Object.assign({ Authorization: `Bearer ${await this.token()}` }, headers);
      if (json) h['Content-Type'] = 'application/json';
      const r = await fetch(url, { method, headers: h, body: json ? JSON.stringify(json) : body });
      if (r.status === 401 && attempt === 0) {
        this.access = null;
        continue;
      }
      if ((r.status === 429 || r.status >= 500) && attempt < 4) {
        await new Promise((ok) => setTimeout(ok, 800 * 2 ** attempt));
        continue;
      }
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        const e = new Error((j.error && j.error.message) || `Erro ${r.status} no Google Drive`);
        e.status = r.status;
        throw e;
      }
      if (raw) return Buffer.from(await r.arrayBuffer());
      if (r.status === 204) return {};
      return r.json();
    }
  }
  q(query, fields = 'files(id,name,size,modifiedTime,appProperties)') {
    return this.api('GET', `${this.u.api}/files?${new URLSearchParams({ q: query, fields: `nextPageToken,${fields}`, pageSize: '1000', spaces: 'drive' })}`);
  }
  async listAll(query) {
    let out = [];
    let pageToken = '';
    do {
      const p = new URLSearchParams({ q: query, fields: 'nextPageToken,files(id,name,size,modifiedTime,appProperties)', pageSize: '1000', spaces: 'drive' });
      if (pageToken) p.set('pageToken', pageToken);
      const r = await this.api('GET', `${this.u.api}/files?${p}`);
      out = out.concat(r.files || []);
      pageToken = r.nextPageToken || '';
    } while (pageToken);
    return out;
  }
  // pasta (criada pelo app); confere se ainda existe antes de usar a guardada
  async folder(key, name, parent) {
    const known = this.state.folders[key];
    if (known) {
      try {
        const f = await this.api('GET', `${this.u.api}/files/${known}?fields=id,trashed`);
        if (!f.trashed) return known;
      } catch (e) {
        if (e.status !== 404) throw e;
      }
    }
    const esc = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const found = await this.q(`name = '${esc(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parent ? ` and '${parent}' in parents` : ''}`);
    let id = found.files && found.files[0] && found.files[0].id;
    if (!id) {
      const f = await this.api('POST', `${this.u.api}/files?fields=id`, { json: { name, mimeType: 'application/vnd.google-apps.folder', parents: parent ? [parent] : undefined } });
      id = f.id;
      if (key !== 'root') {
        // pasta nova: nada dela foi enviado ainda
        for (const k of Object.keys(this.state.files)) if (k.startsWith(key + '/')) delete this.state.files[k];
      }
    }
    if (key === 'root' && id !== this.state.folders.root) {
      // pasta principal nova (apagada no Drive?): reenviar tudo
      this.state.files = {};
      this.state.folders = {};
    }
    this.state.folders[key] = id;
    this.saveState();
    return id;
  }
  // envio de um arquivo (simples até 5 MB; acima disso, envio retomável)
  async uploadFile(parent, name, buf, mime, appProperties) {
    const meta = { name, parents: [parent], appProperties };
    if (buf.length <= 5 * 1024 * 1024) {
      const bd = 'dd' + crypto.randomBytes(12).toString('hex');
      const body = Buffer.concat([Buffer.from(`--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: ${mime}\r\n\r\n`), buf, Buffer.from(`\r\n--${bd}--`)]);
      return this.api('POST', `${this.u.upload}/files?uploadType=multipart&fields=id`, { body, headers: { 'Content-Type': `multipart/related; boundary=${bd}` } });
    }
    const start = await fetch(`${this.u.upload}/files?uploadType=resumable&fields=id`, { method: 'POST', headers: { Authorization: `Bearer ${await this.token()}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(buf.length) }, body: JSON.stringify(meta) });
    if (!start.ok) throw new Error(`Erro ${start.status} ao começar o envio de ${name}`);
    const loc = start.headers.get('location');
    const r = await fetch(loc, { method: 'PUT', headers: { 'Content-Type': mime }, body: buf });
    if (!r.ok) throw new Error(`Erro ${r.status} ao enviar ${name}`);
    return r.json();
  }
  async updateFile(id, buf, mime) {
    return this.api('PATCH', `${this.u.upload}/files/${id}?uploadType=media&fields=id`, { body: buf, headers: { 'Content-Type': mime } });
  }

  // ---------- envio ----------
  // reason: 'dia' | 'sessao' | 'manual' | 'inicio'
  async sync(reason = 'manual') {
    if (this.busy) return { skipped: this.busy };
    if (!this.status().connected) return { skipped: 'desconectado' };
    this.busy = 'enviando';
    this.progress = { done: 0, total: 0, what: 'dados' };
    try {
      const root = await this.folder('root', ROOT_NAME, null);
      const fDados = await this.folder('dados', 'dados', root);
      // 1) dados (o mais importante primeiro)
      const json = Buffer.from(JSON.stringify(this.store.data));
      const gz = zlib.gzipSync(json, { level: 9 });
      const name = `dados-${stamp()}-${reason}.json.gz`;
      await this.uploadFile(fDados, name, gz, 'application/gzip', { dd: 'dados', size: String(json.length) });
      // rodízio: só as mais recentes (as antigas vão para a lixeira do Drive, ainda recuperáveis por 30 dias)
      const snaps = (await this.listAll(`'${fDados}' in parents and trashed = false`)).filter((f) => /^dados-.+\.json\.gz$/.test(f.name)).sort((a, b) => (a.name < b.name ? 1 : -1));
      for (const f of snaps.slice(KEEP_SNAPSHOTS)) await this.api('PATCH', `${this.u.api}/files/${f.id}`, { json: { trashed: true } }).catch(() => {});
      // 2) imagens e livros: só o que ainda não foi enviado (ou mudou)
      const todo = [];
      for (const [key, dir] of Object.entries(this.dirs)) {
        let names = [];
        try {
          names = fs.readdirSync(dir).filter((n) => !n.endsWith('.part') && !n.endsWith('.tmp'));
        } catch {}
        for (const n of names) {
          let st;
          try {
            st = fs.statSync(path.join(dir, n));
          } catch {
            continue;
          }
          if (!st.isFile()) continue;
          const k = `${key}/${n}`;
          const known = this.state.files[k];
          if (known && known.size === st.size && known.mtime === Math.round(st.mtimeMs)) continue;
          todo.push({ key, dir, n, k, st, known });
        }
      }
      this.progress = { done: 0, total: todo.length, what: 'arquivos' };
      const folders = {};
      let sent = 0;
      const remote = {}; // arquivos que já estão no Drive (ex.: app reinstalado): não envia de novo
      for (const t of todo) {
        folders[t.key] = folders[t.key] || (await this.folder(t.key, t.key, root));
        if (!t.known) {
          if (!remote[t.key]) {
            remote[t.key] = new Map();
            for (const f of await this.listAll(`'${folders[t.key]}' in parents and trashed = false`)) remote[t.key].set(f.name, f);
          }
          const f = remote[t.key].get(t.n);
          if (f && Number(f.size) === t.st.size) {
            this.state.files[t.k] = { id: f.id, size: t.st.size, mtime: Math.round(t.st.mtimeMs) };
            this.progress.done++;
            continue;
          }
          if (f) t.known = { id: f.id };
        }
        const buf = fs.readFileSync(path.join(t.dir, t.n));
        let id = t.known && t.known.id;
        if (id) {
          try {
            await this.updateFile(id, buf, mimeOf(t.n));
          } catch (e) {
            if (e.status !== 404) throw e;
            id = null;
          }
        }
        if (!id) id = (await this.uploadFile(folders[t.key], t.n, buf, mimeOf(t.n), { dd: t.key })).id;
        this.state.files[t.k] = { id, size: t.st.size, mtime: Math.round(t.st.mtimeMs) };
        sent++;
        this.progress.done++;
        if (this.progress.done % 10 === 0) this.saveState();
      }
      this.state.lastSync = Date.now();
      this.state.lastError = null;
      this.saveState();
      return { ok: true, sent, name };
    } catch (e) {
      this.state.lastError = { time: Date.now(), message: e.message };
      this.saveState();
      throw e;
    } finally {
      this.busy = null;
      this.progress = null;
    }
  }

  // ---------- restauração ----------
  async snapshots() {
    const root = await this.folder('root', ROOT_NAME, null);
    const fDados = await this.folder('dados', 'dados', root);
    return (await this.listAll(`'${fDados}' in parents and trashed = false`))
      .filter((f) => /^dados-.+\.json\.gz$/.test(f.name))
      .sort((a, b) => (a.name < b.name ? 1 : -1))
      .map((f) => ({ id: f.id, name: f.name, size: Number(f.size) || 0, dataSize: Number((f.appProperties || {}).size) || 0, time: f.modifiedTime }));
  }
  // baixa a cópia escolhida e as imagens/livros que faltam; devolve o nome do backup local para o store.restore()
  async fetchSnapshot(id) {
    if (this.busy) throw new Error('Espere o envio para a nuvem terminar.');
    this.busy = 'restaurando';
    this.progress = { done: 0, total: 0, what: 'dados' };
    try {
      const gz = await this.api('GET', `${this.u.api}/files/${encodeURIComponent(id)}?alt=media`, { raw: true });
      const data = JSON.parse(zlib.gunzipSync(gz).toString('utf8'));
      if (!data || typeof data !== 'object' || !data.live) throw new Error('Essa cópia da nuvem não pôde ser lida.');
      const root = await this.folder('root', ROOT_NAME, null);
      const missing = [];
      for (const [key, dir] of Object.entries(this.dirs)) {
        fs.mkdirSync(dir, { recursive: true });
        const fid = await this.folder(key, key, root);
        for (const f of await this.listAll(`'${fid}' in parents and trashed = false`)) {
          const safe = path.basename(f.name);
          if (safe !== f.name || !fs.existsSync(path.join(dir, safe)) || fs.statSync(path.join(dir, safe)).size !== Number(f.size)) missing.push({ dir, key, f, safe });
        }
      }
      this.progress = { done: 0, total: missing.length, what: 'arquivos' };
      for (const m of missing) {
        const buf = await this.api('GET', `${this.u.api}/files/${m.f.id}?alt=media`, { raw: true });
        const dest = path.join(m.dir, m.safe);
        fs.writeFileSync(dest + '.tmp', buf);
        fs.renameSync(dest + '.tmp', dest);
        const st = fs.statSync(dest);
        this.state.files[`${m.key}/${m.safe}`] = { id: m.f.id, size: st.size, mtime: Math.round(st.mtimeMs) };
        this.progress.done++;
      }
      this.saveState();
      fs.mkdirSync(this.store.backupDir, { recursive: true });
      const name = `data-nuvem-${stamp()}.json`;
      fs.writeFileSync(path.join(this.store.backupDir, name), JSON.stringify(data));
      return name;
    } finally {
      this.busy = null;
      this.progress = null;
    }
  }
}

module.exports = { GDrive };
