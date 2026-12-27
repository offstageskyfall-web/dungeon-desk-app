// Persistência em JSON (um arquivo só, gravado com debounce, de forma assíncrona e atômica: .tmp + rename).
// Proteções: se o data.json estiver corrompido, ele é guardado à parte e o app recupera do .tmp ou do backup mais recente
// (nunca grava "vazio" por cima). Backups automáticos com rodízio na pasta backups/ (diários e ao encerrar a sessão).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const COLLECTIONS = ['campaigns', 'sessions', 'npcs', 'locations', 'characters', 'monsters', 'spells', 'encounters', 'monsterArt', 'handouts', 'notes'];
const CHILD_COLLECTIONS = ['sessions', 'npcs', 'locations', 'characters', 'encounters', 'handouts', 'notes'];
const KEEP = { dia: 7, sessao: 10, manual: 10, antes: 5, nuvem: 5 }; // quantos backups de cada tipo ficam guardados

function defaultLive() {
  return {
    // audioMode: 'seats' (cadeiras nas bordas) | 'tokens' (distância entre tokens) | 'off'
    table: { mapUrl: '', maps: [], activeLayer: null, fog: null, gridSize: 70, showGrid: false, spatial: true, audioMode: 'seats', hearingRange: 12, tokens: [], seats: {} },
    combat: { active: false, round: 1, turn: 0, combatants: [] },
    chat: [],
    room: { password: '' },
    // Música da mesa (YouTube sincronizado): kind 'video' | 'playlist' | null
    music: { kind: null, id: '', index: 0, title: '', padId: null, startedAt: 0, paused: false, pos: 0, volume: 70, loop: true }
  };
}

// listas da mesa: só objetos. Um item vazio ou um texto no lugar (arquivo editado à mão ou de outra versão) travava
// a mesa de todos (nada mais chegava aos jogadores nem era salvo); um desenho sem a lista de pontos travava a troca
// de grade e a borracha.
const TABLE_LISTS = ['maps', 'tokens', 'walls', 'drawings', 'templates', 'pins', 'traps'];
function cleanTable(t) {
  for (const k of TABLE_LISTS) {
    if (!(k in t)) continue;
    t[k] = Array.isArray(t[k]) ? t[k].filter((x) => x && typeof x === 'object' && !Array.isArray(x) && (k !== 'drawings' || Array.isArray(x.pts))) : [];
  }
  return t;
}

// combate: rodada, turno e a lista de combatentes (só objetos, condições como lista de textos). Um combate malformado
// (enviado errado ou de um arquivo editado à mão) impedia qualquer jogador de entrar na mesa.
function cleanCombat(c) {
  c = c && typeof c === 'object' && !Array.isArray(c) ? c : {};
  const list = Array.isArray(c.combatants) ? c.combatants.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : [];
  for (const x of list) {
    x.conditions = Array.isArray(x.conditions) ? x.conditions.filter((k) => typeof k === 'string') : [];
    const n = x.init == null || x.init === '' ? null : Number(x.init);
    x.init = Number.isFinite(n) ? n : null;
  }
  return {
    active: !!c.active,
    round: Number.isInteger(c.round) && c.round >= 1 ? c.round : 1,
    turn: Number.isInteger(c.turn) && c.turn >= 0 ? c.turn : 0,
    combatants: list
  };
}

// completa um objeto de dados lido do disco com o que versões antigas não tinham
function normalize(data) {
  const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
  data = isObj(data) ? data : {};
  // cada coleção: uma lista só de objetos (um item vazio derrubava as listas de fichas, NPCs etc.)
  for (const c of COLLECTIONS) data[c] = Array.isArray(data[c]) ? data[c].filter(isObj) : [];
  const def = defaultLive();
  const saved = isObj(data.live) ? data.live : {};
  const savedTable = isObj(saved.table) ? saved.table : {};
  data.live = Object.assign({}, def, saved, {
    table: cleanTable(Object.assign({}, def.table, savedTable)),
    combat: cleanCombat(saved.combat),
    chat: Array.isArray(saved.chat) ? saved.chat.filter(isObj) : [],
    room: Object.assign({}, def.room, saved.room || {}),
    music: Object.assign({}, def.music, saved.music || {})
  });
  if (!data.activeCampaignId) data.activeCampaignId = data.campaigns[0] ? data.campaigns[0].id : null;
  return data;
}
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
// data/hora local (o "dia" do backup segue o relógio do computador, não o UTC)
const localIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString();
};
const stamp = () => localIso().replace(/[:T]/g, '-').slice(0, 19);

class Store {
  constructor(file) {
    this.file = file;
    this.backupDir = path.join(path.dirname(file), 'backups');
    this.timer = null;
    this.writing = false;
    this.dirtyWhileWriting = false;
    this.recovered = null; // { from, corruptFile } quando o arquivo principal estava estragado
    let data = null;
    if (fs.existsSync(file)) {
      try {
        data = readJson(file);
      } catch (e) {
        // arquivo estragado: guarda uma cópia e tenta recuperar (nunca começa vazio por cima dele)
        const corruptFile = file.replace(/\.json$/, '') + `.corrompido-${stamp()}.json`;
        try {
          fs.copyFileSync(file, corruptFile);
        } catch {}
        let from = null;
        try {
          data = readJson(file + '.tmp');
          from = 'gravação mais recente (.tmp)';
        } catch {
          for (const b of this.listBackups()) {
            try {
              data = readJson(path.join(this.backupDir, b.name));
              from = b.name;
              break;
            } catch {}
          }
        }
        if (!data) throw new Error(`Os dados do Dungeon Desk (${file}) estão corrompidos e não há backup legível. Uma cópia foi guardada em ${corruptFile}.`);
        this.recovered = { from, corruptFile: path.basename(corruptFile) };
      }
    }
    this.data = normalize(data || {});
    if (this.recovered) this.saveNow();
    this.backupDaily();
  }

  static id() {
    return crypto.randomBytes(6).toString('hex');
  }

  has(col) {
    return COLLECTIONS.includes(col);
  }

  list(col, filter = {}) {
    return this.data[col].filter((it) => Object.entries(filter).every(([k, v]) => v === undefined || it[k] === v));
  }

  get(col, id) {
    return this.data[col].find((it) => it.id === id) || null;
  }

  upsert(col, item) {
    const arr = this.data[col];
    if (!item.id) item.id = Store.id();
    const now = Date.now();
    const idx = arr.findIndex((it) => it.id === item.id);
    if (idx >= 0) arr[idx] = Object.assign({}, arr[idx], item, { updated: now });
    else arr.push(Object.assign({ created: now }, item, { updated: now }));
    if (col === 'campaigns' && !this.data.activeCampaignId) this.data.activeCampaignId = item.id;
    this.save();
    return this.get(col, item.id);
  }

  remove(col, id) {
    this.data[col] = this.data[col].filter((it) => it.id !== id);
    if (col === 'campaigns') {
      for (const c of CHILD_COLLECTIONS) this.data[c] = this.data[c].filter((it) => it.campaignId !== id);
      if (this.data.activeCampaignId === id) this.data.activeCampaignId = this.data.campaigns[0] ? this.data.campaigns[0].id : null;
    }
    this.save();
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }

  // gravação assíncrona em fila: nunca duas ao mesmo tempo; se mudou durante a gravação, grava de novo no fim
  flush() {
    clearTimeout(this.timer);
    if (this.writing) {
      this.dirtyWhileWriting = true;
      return;
    }
    this.writing = true;
    const tmp = this.file + '.tmp';
    let json;
    try {
      json = JSON.stringify(this.data, null, 1);
    } catch (e) {
      this.writing = false;
      console.error('[store] não consegui serializar os dados:', e);
      return;
    }
    fs.promises
      .writeFile(tmp, json)
      .then(() => fs.promises.rename(tmp, this.file))
      .catch((e) => console.error('[store] falha ao gravar:', e))
      .finally(() => {
        this.writing = false;
        if (this.dirtyWhileWriting) {
          this.dirtyWhileWriting = false;
          this.flush();
        } else this.backupDaily();
      });
  }

  // gravação imediata (ao fechar o app)
  saveNow() {
    clearTimeout(this.timer);
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
    fs.renameSync(tmp, this.file);
  }

  // ---------- backups ----------
  listBackups() {
    let names = [];
    try {
      names = fs.readdirSync(this.backupDir).filter((n) => /^data-.+\.json$/.test(n));
    } catch {}
    return names
      .map((name) => {
        let st = null;
        try {
          st = fs.statSync(path.join(this.backupDir, name));
        } catch {}
        const kind = (/^data-(dia|sessao|manual|antes|nuvem)-/.exec(name) || [])[1] || 'outro';
        return { name, kind, size: st ? st.size : 0, time: st ? st.mtimeMs : 0 };
      })
      .sort((a, b) => b.time - a.time);
  }

  backup(kind = 'manual', label = '') {
    fs.mkdirSync(this.backupDir, { recursive: true });
    const name = `data-${kind}-${stamp()}${label ? '-' + String(label).replace(/[^a-z0-9-]/gi, '').slice(0, 30) : ''}.json`;
    fs.writeFileSync(path.join(this.backupDir, name), JSON.stringify(this.data));
    if (this.onBackup) setTimeout(() => this.onBackup(kind), 0); // ex.: envia também para a nuvem
    // rodízio: só os mais recentes de cada tipo
    const keep = KEEP[kind] || 10;
    this.listBackups()
      .filter((b) => b.kind === kind)
      .slice(keep)
      .forEach((b) => {
        try {
          fs.unlinkSync(path.join(this.backupDir, b.name));
        } catch {}
      });
    return name;
  }

  // um backup por dia (feito na primeira gravação do dia e ao abrir o app)
  backupDaily() {
    const today = localIso().slice(0, 10);
    if (this.lastDaily === today) return;
    if (this.listBackups().some((b) => b.kind === 'dia' && b.name.startsWith(`data-dia-${today}`))) {
      this.lastDaily = today;
      return;
    }
    if (!this.data.campaigns.length) return; // nada para guardar ainda
    try {
      this.backup('dia');
      this.lastDaily = today;
    } catch (e) {
      console.error('[store] backup diário falhou:', e);
    }
  }

  // troca todos os dados pelos de um backup (guardando antes o estado atual). Mantém o mesmo objeto "live".
  restore(name) {
    if (!/^data-[\w.-]+\.json$/.test(name)) throw new Error('Backup inválido');
    const file = path.join(this.backupDir, name);
    let data;
    try {
      data = normalize(readJson(file));
    } catch {
      throw new Error('Esse backup não pôde ser lido');
    }
    this.backup('antes');
    const live = this.data.live;
    for (const k of Object.keys(live)) delete live[k];
    Object.assign(live, data.live);
    for (const k of Object.keys(this.data)) if (k !== 'live') delete this.data[k];
    for (const [k, v] of Object.entries(data)) if (k !== 'live') this.data[k] = v;
    this.saveNow();
  }
}

module.exports = { Store, COLLECTIONS, cleanTable, cleanCombat, defaultTable: () => defaultLive().table };
