// Acesso pela internet via Cloudflare Quick Tunnel (cloudflared, gratuito e sem conta).
// Gera um endereço https://<aleatório>.trycloudflare.com com certificado válido apontando para o servidor local.
// A Cloudflare às vezes recusa criar o link (429 = muitos pedidos, ou falha de rede): tenta de novo sozinho algumas vezes.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const RETRY_DELAYS = [5, 10, 20, 30, 45, 60]; // segundos entre as tentativas automáticas (mais um pouco de sorteio)

// transforma a saída do cloudflared numa mensagem que o mestre entende
function explain(log, code) {
  const lines = log.split('\n').map((l) => l.trim()).filter(Boolean);
  const all = lines.join('\n');
  if (/status 429|Too Many Requests|1015/i.test(all)) return { retry: true, msg: 'A Cloudflare está limitando a criação de links gratuitos agora (erro 429: muitos pedidos). Espere alguns minutos e tente de novo. Enquanto isso, quem está na mesma rede pode entrar pelo link da rede local.' };
  if (/status 5\d\d|Tunnelstore request failed|context deadline exceeded|timeout/i.test(all)) return { retry: true, msg: 'A Cloudflare não respondeu ao criar o link. Tente de novo em alguns minutos.' };
  if (/no such host|lookup .* on|dial tcp|connection refused|connectex|network is unreachable|connection reset/i.test(all)) return { retry: true, msg: 'Não consegui falar com a Cloudflare. Verifique a internet (ou se um antivírus/firewall está bloqueando o Dungeon Desk) e tente de novo.' };
  // senão, a última linha que não seja só informativa
  const last = lines.filter((l) => !/\bINF\b/.test(l)).pop() || lines.filter((l) => /ERR|error|failed/i.test(l)).pop();
  return { retry: false, msg: last ? last.replace(/^\S+Z\s+(ERR|WRN)\s+/, '').slice(0, 300) : `cloudflared encerrou (código ${code})` };
}

class Tunnel {
  constructor({ binPath, localUrl, onChange }) {
    this.binPath = binPath;
    this.localUrl = localUrl;
    this.onChange = onChange || (() => {});
    this.proc = null;
    this.retryTimer = null;
    this.attempt = 0;
    this.state = { status: 'off', url: null, error: null, note: null };
  }

  available() {
    return !!this.binPath && fs.existsSync(this.binPath);
  }

  set(patch) {
    this.state = Object.assign({}, this.state, patch);
    this.onChange(this.state);
  }

  start() {
    if (this.proc || this.retryTimer) return this.state;
    this.attempt = 0;
    return this.launch();
  }

  launch() {
    this.retryTimer = null;
    if (!this.available()) {
      this.set({ status: 'error', error: 'cloudflared não encontrado', note: null });
      return this.state;
    }
    this.set({ status: 'starting', url: null, error: null, note: this.attempt ? `Tentativa ${this.attempt + 1} de ${RETRY_DELAYS.length + 1}…` : null });
    const args = ['tunnel', '--no-autoupdate', '--url', this.localUrl];
    if (this.localUrl.startsWith('https:')) args.push('--no-tls-verify'); // certificado local é autoassinado
    const proc = spawn(this.binPath, args, { windowsHide: true, cwd: path.dirname(this.binPath) });
    this.proc = proc;
    let log = '';
    const onData = (buf) => {
      const s = buf.toString();
      log = (log + s).slice(-6000);
      const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(s);
      if (m && this.state.status !== 'on') this.set({ status: 'on', url: m[0], error: null, note: null });
      if (/Registered tunnel connection/i.test(s) && this.state.url) this.set({ status: 'on' });
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    const timer = setTimeout(() => {
      if (this.state.status === 'starting') {
        this.set({ status: 'error', error: 'Tempo esgotado ao criar o túnel. Verifique sua internet/firewall.', note: null });
        this.stop(true);
      }
    }, 45000);
    proc.on('exit', (code) => {
      clearTimeout(timer);
      const wasOn = this.state.status === 'on' || this.state.status === 'starting';
      const hadUrl = !!this.state.url;
      this.proc = null;
      if (this.stopping) {
        this.stopping = false;
        this.set({ status: 'off', url: null, note: null });
        return;
      }
      if (!wasOn) return;
      const { retry, msg } = explain(log, code);
      // falhou ao criar (ainda sem link): espera um pouco e tenta de novo, algumas vezes
      if (retry && !hadUrl && this.attempt < RETRY_DELAYS.length) {
        const wait = RETRY_DELAYS[this.attempt] + Math.round(Math.random() * 4);
        this.attempt++;
        this.set({ status: 'starting', url: null, error: null, note: `A Cloudflare recusou o pedido; tentando de novo em ${wait}s (tentativa ${this.attempt + 1} de ${RETRY_DELAYS.length + 1})…` });
        this.retryTimer = setTimeout(() => this.launch(), wait * 1000);
        return;
      }
      this.set({ status: 'error', url: null, error: msg, note: null });
    });
    proc.on('error', (err) => this.set({ status: 'error', error: err.message, note: null }));
    return this.state;
  }

  stop(keepError) {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
      if (!this.proc) {
        this.set(keepError ? { note: null } : { status: 'off', url: null, error: null, note: null });
        return this.state;
      }
    }
    if (!this.proc) {
      if (!keepError) this.set({ status: 'off', url: null, error: null, note: null });
      return this.state;
    }
    this.stopping = !keepError;
    try {
      this.proc.kill();
    } catch {}
    return this.state;
  }
}

module.exports = { Tunnel, explain };
