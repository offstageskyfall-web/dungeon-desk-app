// Chat de voz em malha (WebRTC) com áudio espacial baseado na posição dos tokens no mapa.
// Quem não tem token (ex.: o Mestre/narrador) é ouvido por todos em volume cheio.
import { micConstraints, getAudioSettings } from './audio-settings.js';
import { getMix, onMixer } from './mixer.js';

export class Voice {
  constructor(socket, { myId, getSpatial, getIceServers, getVoicePeers, onTrouble, onSpeaking, onChange, onMic }) {
    this.onTrouble = onTrouble || null; // (id) => o áudio com essa pessoa falhou várias vezes seguidas
    this.onMic = onMic || null; // (texto, tipo) => aviso sobre o microfone/som: trocou sozinho, sumiu, precisa de um toque
    this.socket = socket;
    this.getIceServers = getIceServers;
    this.getVoicePeers = getVoicePeers || null; // () => ids de quem está na voz (presença do servidor)
    this.myId = myId;
    this.getSpatial = getSpatial; // () => ({enabled, range, posOf(id) -> {x,y}|null})
    this.onSpeaking = onSpeaking || (() => {});
    this.onChange = onChange || (() => {});
    this.peers = new Map(); // id -> {pc, stream, audioEl, gain, pan, analyser, pending:[]}
    this.active = false;
    this.muted = false;
    this.deafened = false;
    this.volumes = new Map();
    this.speaking = new Set();
    // Câmera: o vídeo vai pela mesma conexão da voz (um canal de vídeo já existe em toda conexão, então ligar
    // e desligar a câmera não refaz nada: só troca a imagem enviada).
    this.cam = null; // MediaStream da câmera (null = desligada)
    this.noVideoTo = new Set(); // colegas que pediram para não receber o meu vídeo (internet fraca ou fecharam a minha janela)
    this.hideFrom = new Set(); // colegas cuja câmera eu fechei (eles param de me mandar a imagem)
    // Modo leve (celulares e tablets): toca as vozes direto pelo sistema. No Android, o áudio que passa
    // pelo WebAudio fica fora do cancelamento de eco do aparelho e o HRTF pesa no processador (picotes, eco).
    this.lite = liteVoice();
    // receber o vídeo dos outros: celular e tablet começam sem (poupa internet e bateria)
    try {
      const v = localStorage.getItem('mdm.videoRecv');
      this.recvVideo = v === '1' || v === '0' ? v === '1' : !this.lite;
    } catch {
      this.recvVideo = !this.lite;
    }
    this.blocked = new Set(); // <audio> que o navegador não deixou tocar: tenta de novo no próximo toque na tela
    const unblock = () => {
      for (const el of this.blocked)
        el.play()
          .then(() => {
            this.blocked.delete(el);
            if (!this.blocked.size) this.warnedBlocked = false;
          })
          .catch(() => {});
      this.keepAudio();
    };
    document.addEventListener('pointerdown', unblock, true);
    document.addEventListener('keydown', unblock, true);
    // fone Bluetooth ou microfone USB conectado/desligado: confere o microfone quando o sistema terminar a troca
    const md = navigator.mediaDevices;
    if (md && md.addEventListener)
      md.addEventListener('devicechange', () => {
        clearTimeout(this.devTm);
        this.devTm = setTimeout(() => this.checkMic(), 800);
      });

    socket.on('rtc:signal', ({ from, data }) => this.onSignal(from, data));
    socket.on('voice:peer-left', (id) => this.closePeer(id));
    // a conexão com o servidor caiu e voltou (internet ou túnel oscilou): o servidor esqueceu que você estava
    // na voz e os colegas fecharam o seu áudio. Entra de novo sozinho, sem precisar clicar.
    socket.on('connect', () => {
      if (this.active) this.rejoin();
    });
    // fechou ou saiu da página: avisa já (sem esperar a tolerância de queda do servidor)
    window.addEventListener('pagehide', () => {
      if (this.active) this.socket.emit('voice:leave');
    });
  }

  // Entra de novo na voz (mesmo microfone) depois que a conexão com o servidor voltou. O áudio vai direto
  // entre as pessoas, então as conexões que continuaram funcionando ficam como estão (sem corte); só as que
  // faltam ou caíram são refeitas (em cada dupla, quem tem o id menor chama).
  rejoin() {
    this.socket.emit('voice:join', ({ peers } = {}) => {
      if (!this.active) return;
      const want = new Set(peers || []);
      for (const id of [...this.peers.keys()]) if (!want.has(id)) this.closePeer(id);
      for (const id of want) {
        const peer = this.peers.get(id);
        if (peer && !peer.placeholder && peer.pc.connectionState === 'connected') continue;
        if (this.myId < id) this.connect(id, true);
        else this.askReconnect(id);
      }
    });
    this.socket.emit('voice:state', { muted: this.muted, cam: !!this.cam });
  }

  // Vigia: a cada poucos segundos confere se falta conexão com alguém que está na voz (ou se alguma travou)
  // e reconecta. Em cada par, só quem tem o id menor refaz a conexão; o outro lado pede para ele refazer.
  // Assim os dois nunca recomeçam ao mesmo tempo (o que deixava a conexão presa em "conectando").
  watchdog() {
    this.keepAudio();
    if (!this.active || !this.getVoicePeers) return;
    const want = new Set(this.getVoicePeers().filter((id) => id !== this.myId));
    for (const id of want) {
      const peer = this.peers.get(id);
      if (peer) peer.gone = 0;
      if (!peer) {
        if (this.myId < id) this.connect(id, true);
        else this.askReconnect(id);
        continue;
      }
      // fechada ou com falha: refaz já; presa em "conectando" há tempo demais: tenta de novo
      const st = peer.pc.connectionState;
      if (peer.retryTm) continue;
      if (!peer.placeholder && (st === 'closed' || st === 'failed')) this.recover(id);
      else if (st !== 'connected' && Date.now() - peer.since > 15000) this.recover(id);
    }
    // conexões com quem saiu da voz (confere duas vezes: a lista de presença pode chegar atrasada)
    for (const [id, peer] of [...this.peers]) if (!want.has(id) && (peer.gone = (peer.gone || 0) + 1) >= 2) this.closePeer(id);
  }

  // o lado de id maior não refaz a conexão: fecha a que travou e pede ao colega para refazer
  askReconnect(id) {
    const old = this.peers.get(id);
    const tries = old ? (old.tries || 0) + 1 : 1;
    if (old) this.closePeer(id);
    // marcador "conectando…" até o colega chamar de novo
    this.peers.set(id, { pc: { close() {}, connectionState: 'new' }, pending: [], since: Date.now(), tries, placeholder: true });
    if (tries === 4 && this.onTrouble) this.onTrouble(id);
    this.socket.emit('rtc:signal', { to: id, data: { reconnect: true } });
    this.onChange();
  }

  // Refaz a conexão com um colega depois de uma falha, esperando um pouco mais a cada tentativa seguida
  recover(id) {
    if (!this.active) return;
    if (this.getVoicePeers && !this.getVoicePeers().includes(id)) return this.closePeer(id);
    if (this.myId > id) return this.askReconnect(id);
    const old = this.peers.get(id);
    const tries = old ? (old.tries || 0) + 1 : 1;
    if (old && old.retryTm) return;
    const wait = Math.min(15000, 600 * 2 ** Math.min(tries - 1, 5)) + Math.random() * 400;
    if (tries === 4 && this.onTrouble) this.onTrouble(id);
    const ref = old || { pc: { close() {}, connectionState: 'new' }, pending: [], since: Date.now(), placeholder: true };
    ref.retryTm = setTimeout(() => {
      ref.retryTm = null;
      if (!this.active || this.peers.get(id) !== ref) return; // outra conexão já assumiu
      const peer = this.connect(id, true);
      peer.tries = tries;
    }, wait);
    if (!old) this.peers.set(id, ref);
    this.onChange();
  }

  // Abre o microfone e os filtros escolhidos nas configurações; se o microfone salvo sumiu (fone desligado), usa o padrão
  async openMic() {
    try {
      return await navigator.mediaDevices.getUserMedia(micConstraints());
    } catch (e) {
      if (e && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError') && getAudioSettings().deviceId) return navigator.mediaDevices.getUserMedia(micConstraints(Object.assign({}, getAudioSettings(), { deviceId: '' })));
      throw e;
    }
  }

  async join() {
    if (this.active) return;
    this.stream = await this.openMic();
    this.ctx = new AudioContext();
    // o sistema pode suspender o áudio da página (ligação no celular, troca de fone ou da saída de som): retoma sozinho
    this.ctx.addEventListener('statechange', () => this.keepAudio());
    await this.ctx.resume();
    this.master = this.ctx.createGain();
    // limitador: segura os picos quando várias pessoas falam juntas ou alguém está com volume acima de 100%
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 4;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.25;
    this.master.connect(this.limiter).connect(this.ctx.destination);
    // volume das vozes no mixer deste aparelho
    this.master.gain.value = this.deafened ? 0 : getMix('voice');
    if (!this.unMix) this.unMix = onMixer((id) => {
      if ((!id || id === 'voice') && this.master) this.master.gain.setTargetAtTime(this.deafened ? 0 : getMix('voice'), this.ctx.currentTime, 0.03);
    });
    this.listenMic();
    this.active = true;
    this.watchMic();
    this.setMuted(this.muted);
    this.socket.emit('voice:join', ({ peers } = {}) => (peers || []).forEach((id) => this.connect(id, true)));
    this.timer = setInterval(() => this.tick(), 120);
    this.watchTm = setInterval(() => this.watchdog(), 5000);
    playCue('join');
    this.onChange();
  }

  // Troca o microfone/filtros sem sair da voz (vale na hora para todos os colegas)
  async applySettings() {
    if (!this.active) return;
    await this.useStream(await this.openMic());
  }

  // medidor do próprio microfone (indicador de quem está falando)
  listenMic() {
    if (!this.ctx || this.ctx.state === 'closed') return;
    if (this.localSrc) this.localSrc.disconnect();
    this.localSrc = this.ctx.createMediaStreamSource(this.stream);
    this.localAnalyser = this.ctx.createAnalyser();
    this.localAnalyser.fftSize = 512;
    this.localSrc.connect(this.localAnalyser);
  }

  // Passa a usar outro microfone em todas as conexões, sem renegociar (os colegas não percebem corte)
  async useStream(fresh) {
    const track = fresh.getAudioTracks()[0];
    // quem está no mudo continua no mudo: o microfone novo já sai desligado
    if (track) track.enabled = !this.muted;
    const old = this.stream;
    this.stream = fresh;
    for (const peer of this.peers.values()) {
      // conexão ainda "conectando…" (marcador): usa o microfone novo quando for criada
      if (!peer.pc || typeof peer.pc.getSenders !== 'function') continue;
      const sender = peer.pc.getSenders().find((s) => s.track && s.track.kind === 'audio');
      if (sender) await sender.replaceTrack(track).catch(() => {});
    }
    if (old && old !== fresh) old.getTracks().forEach((t) => t.stop());
    this.listenMic();
    this.watchMic();
    this.setMuted(this.muted);
  }

  // O fone Bluetooth desligou (bateria, alcance) ou o microfone USB foi solto: o navegador encerra o microfone e você
  // ficaria mudo para todos sem perceber. Passa sozinho para outro microfone e avisa.
  watchMic() {
    const track = this.stream && this.stream.getAudioTracks()[0];
    if (!track || this.watched === track) return;
    this.watched = track;
    track.addEventListener('ended', () => {
      if (this.active && this.stream && this.stream.getAudioTracks()[0] === track) this.swapMic('lost');
    });
  }

  async swapMic(why) {
    if (this.swapping) return (this.swapAgain = true);
    this.swapping = true;
    try {
      const fresh = await this.openMic();
      if (!this.active) return fresh.getTracks().forEach((t) => t.stop());
      await this.useStream(fresh);
      this.micMissing = false;
      const name = (fresh.getAudioTracks()[0] || {}).label || 'microfone padrão do aparelho';
      if (this.onMic) this.onMic(why === 'lost' ? `O microfone desconectou. A voz passou para: ${name}.` : `A voz passou para: ${name}.`, why);
    } catch {
      // nenhum microfone agora: avisa uma vez e tenta de novo quando algum aparelho for conectado
      if (!this.micMissing && this.onMic) this.onMic('O microfone desconectou e não achei outro. Você continua ouvindo a mesa; conecte um fone ou microfone para voltar a falar.', 'missing');
      this.micMissing = true;
    } finally {
      this.swapping = false;
      if (this.swapAgain) {
        this.swapAgain = false;
        this.checkMic();
      }
    }
  }

  // A lista de aparelhos mudou (fone conectado ou desligado). Celular e tablet trocam o microfone sozinhos; no
  // computador, a voz volta para o microfone escolhido quando ele reaparece, ou acompanha o padrão do sistema.
  async checkMic() {
    if (!this.active || !this.stream) return;
    const track = this.stream.getAudioTracks()[0];
    if (!track || track.readyState === 'ended') return this.swapMic('lost');
    if (this.lite || !track.getSettings) return;
    let ins = [];
    try {
      ins = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    } catch {
      return;
    }
    if (!this.active || !this.stream || this.stream.getAudioTracks()[0] !== track) return;
    const cur = track.getSettings();
    const want = getAudioSettings().deviceId;
    if (want && ins.some((d) => d.deviceId === want)) {
      if (cur.deviceId !== want) this.swapMic('back');
      return;
    }
    const def = ins.find((d) => d.deviceId === 'default');
    if (def && def.groupId && cur.groupId && def.groupId !== cur.groupId) this.swapMic('default');
  }

  // Retoma o som que o sistema pausou (ligação no celular, fone desconectado, troca da saída de som). Se o navegador
  // exigir um toque na tela, a voz volta no próximo toque (e avisa uma vez).
  keepAudio() {
    if (!this.active) return;
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {});
    for (const peer of this.peers.values()) {
      const el = peer.audioEl;
      if (!el || !el.paused || !el.srcObject || this.blocked.has(el)) continue;
      el.play().catch(() => {
        if (!this.active || !el.srcObject) return;
        this.blocked.add(el);
        if (!this.warnedBlocked && this.onMic) this.onMic('Toque na tela para voltar a ouvir a mesa.', 'blocked');
        this.warnedBlocked = true;
      });
    }
  }

  leave() {
    if (!this.active) return;
    this.active = false;
    clearInterval(this.timer);
    clearInterval(this.watchTm);
    clearTimeout(this.devTm);
    for (const id of [...this.peers.keys()]) this.closePeer(id);
    playCue('leave');
    this.stream.getTracks().forEach((t) => t.stop());
    this.stopCam();
    this.ctx.close();
    this.localSrc = null;
    this.watched = null;
    this.micMissing = false;
    this.warnedBlocked = false;
    this.socket.emit('voice:leave');
    this.speaking.clear();
    this.onSpeaking(new Set());
    this.onChange();
  }

  setMuted(m) {
    this.muted = m;
    if (this.stream) this.stream.getAudioTracks().forEach((t) => (t.enabled = !m));
    this.socket.emit('voice:state', { muted: m, cam: !!this.cam });
    this.onChange();
  }

  setDeafened(d) {
    this.deafened = d;
    if (this.master) this.master.gain.value = d ? 0 : getMix('voice');
    this.onChange();
  }

  setPeerVolume(id, v) {
    this.volumes.set(id, v);
  }

  // sid: identifica esta tentativa de conexão; respostas e candidatos de tentativas antigas são descartados
  connect(id, initiator, sid) {
    const prevTries = this.peers.has(id) ? this.peers.get(id).tries || 0 : 0;
    if (this.peers.has(id)) this.closePeer(id);
    const ice = (this.getIceServers && this.getIceServers()) || [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
    const pc = new RTCPeerConnection({ iceServers: ice, bundlePolicy: 'max-bundle' });
    const peer = { pc, pending: [], since: Date.now(), tries: prevTries, sid: sid || Math.random().toString(36).slice(2, 10) };
    this.peers.set(id, peer);
    this.stream.getTracks().forEach((t) => {
      const sender = pc.addTrack(t, this.stream);
      // voz com prioridade na rede e taxa suficiente para não picotar (Opus já corrige perdas pequenas)
      try {
        const p = sender.getParameters();
        p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}];
        p.encodings[0].maxBitrate = 40000;
        p.encodings[0].priority = 'high';
        p.encodings[0].networkPriority = 'high';
        sender.setParameters(p).catch(() => {});
      } catch {}
    });
    // canal de vídeo (sem imagem até alguém ligar a câmera); quem responde reaproveita o que vier na oferta
    if (initiator) peer.vsender = pc.addTransceiver('video', { direction: 'sendrecv', streams: [this.stream] }).sender;
    pc.onicecandidate = (e) => {
      if (e.candidate) this.socket.emit('rtc:signal', { to: id, data: { candidate: e.candidate, sid: peer.sid } });
    };
    pc.ontrack = (e) => {
      if (e.track.kind === 'video') {
        peer.videoTrack = e.track;
        return this.onChange();
      }
      this.attach(id, e.streams[0] || new MediaStream([e.track]));
    };
    pc.onconnectionstatechange = () => {
      if (this.peers.get(id) !== peer) return; // conexão antiga, já substituída
      const st = pc.connectionState;
      clearTimeout(peer.dropTm);
      if (st === 'connected') {
        peer.tries = 0;
        // quem não quer receber vídeo avisa cada colega que conectar
        if (!this.wantsVideo(id)) this.socket.emit('rtc:signal', { to: id, data: { video: false } });
      }
      // "desconectado" costuma voltar sozinho em segundos; se não voltar, refaz a conexão
      else if (st === 'disconnected') peer.dropTm = setTimeout(() => this.peers.get(id) === peer && pc.connectionState !== 'connected' && this.recover(id), 5000);
      else if (st === 'failed') this.recover(id);
      this.onChange();
    };
    if (initiator) {
      peer.makingOffer = true;
      pc.createOffer()
        .then((o) => pc.setLocalDescription(o))
        .then(() => this.peers.get(id) === peer && this.socket.emit('rtc:signal', { to: id, data: { sdp: pc.localDescription, sid: peer.sid } }))
        .catch((err) => console.error('offer', err))
        .finally(() => (peer.makingOffer = false));
    }
    return peer;
  }

  async onSignal(from, data) {
    if (!this.active) return;
    let peer = this.peers.get(from);
    try {
      if (data.reconnect) {
        // o colega (id maior) perdeu a conexão comigo e pediu para eu refazer
        if (this.myId > from) return;
        const fresh = peer && !peer.placeholder && Date.now() - peer.since < 4000 && peer.pc.connectionState !== 'failed';
        if (!fresh) this.connect(from, true);
        return;
      }
      if (data.video !== undefined) {
        // o colega ligou ou desligou o recebimento de vídeo
        if (data.video) this.noVideoTo.delete(from);
        else this.noVideoTo.add(from);
        return this.applyVideo(from);
      }
      if (data.sdp) {
        if (data.sdp.type === 'offer') {
          // os dois chamaram ao mesmo tempo: quem tem o id menor mantém a própria chamada e ignora a do outro
          const colliding = peer && !peer.placeholder && (peer.makingOffer || peer.pc.signalingState === 'have-local-offer');
          if (colliding && this.myId < from) return;
          peer = this.connect(from, false, data.sid);
        } else if (!peer || peer.placeholder || peer.pc.signalingState !== 'have-local-offer' || (data.sid && data.sid !== peer.sid)) return; // resposta de uma chamada antiga
        await peer.pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer' && !peer.vsender) {
          const tr = peer.pc.getTransceivers().find((t) => t.receiver.track && t.receiver.track.kind === 'video');
          if (tr) {
            tr.direction = 'sendrecv';
            peer.vsender = tr.sender;
            try {
              if (tr.sender.setStreams) tr.sender.setStreams(this.stream);
            } catch {}
          }
        }
        this.applyVideo(from);
        for (const c of peer.pending) await peer.pc.addIceCandidate(c).catch(() => {});
        peer.pending = [];
        if (data.sdp.type === 'offer') {
          await peer.pc.setLocalDescription(await peer.pc.createAnswer());
          if (this.peers.get(from) === peer) this.socket.emit('rtc:signal', { to: from, data: { sdp: peer.pc.localDescription, sid: peer.sid } });
        }
      } else if (data.candidate && peer && !peer.placeholder) {
        if (data.sid && data.sid !== peer.sid) return; // candidato de uma tentativa antiga
        if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.candidate);
        else peer.pending.push(data.candidate);
      }
    } catch (err) {
      console.error('rtc', err);
    }
  }

  attach(id, stream) {
    const peer = this.peers.get(id);
    if (!peer || peer.stream === stream) return;
    peer.stream = stream;
    // Chrome só entrega áudio WebRTC ao WebAudio se o stream também estiver num <audio> (mudo).
    peer.audioEl = new Audio();
    peer.audioEl.muted = !this.lite;
    peer.audioEl.playsInline = true;
    peer.audioEl.srcObject = stream;
    peer.audioEl.play().catch(() => this.blocked.add(peer.audioEl));
    // o sistema pausou o som (fone desconectou, ligação, botão do fone): volta a tocar
    peer.audioEl.addEventListener('pause', () => setTimeout(() => this.keepAudio(), 400));
    const src = this.ctx.createMediaStreamSource(stream);
    peer.analyser = this.ctx.createAnalyser();
    peer.analyser.fftSize = 512;
    if (this.lite) {
      // modo leve: a voz toca direto pelo <audio> (volume calculado no tick), sem HRTF nem filtros
      peer.lite = true;
      peer.audioEl.volume = 0;
      src.connect(peer.analyser);
      return this.onChange();
    }
    peer.gain = this.ctx.createGain();
    // abafamento com a distância (tira os agudos, como alguém falando do outro lado da sala)
    peer.filter = this.ctx.createBiquadFilter();
    peer.filter.type = 'lowpass';
    peer.filter.frequency.value = 20000;
    peer.filter.Q.value = 0.5;
    // a voz sai da posição do token (direção 3D); o volume pela distância é calculado no tick
    peer.pan = this.ctx.createPanner();
    peer.pan.panningModel = 'HRTF';
    peer.pan.distanceModel = 'linear';
    peer.pan.refDistance = 1;
    peer.pan.maxDistance = 10000;
    peer.pan.rolloffFactor = 0;
    setPos(peer.pan, 0, 0, -1, this.ctx.currentTime);
    src.connect(peer.analyser);
    src.connect(peer.gain);
    peer.gain.connect(peer.filter);
    peer.filter.connect(peer.pan);
    peer.pan.connect(this.master);
    this.onChange();
  }

  closePeer(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    clearTimeout(peer.retryTm);
    clearTimeout(peer.dropTm);
    try {
      peer.pc.close();
    } catch {}
    if (peer.audioEl) {
      this.blocked.delete(peer.audioEl);
      peer.audioEl.pause();
      peer.audioEl.srcObject = null;
    }
    if (peer.gain) peer.gain.disconnect();
    if (peer.filter) peer.filter.disconnect();
    if (peer.pan) peer.pan.disconnect();
    this.noVideoTo.delete(id);
    this.peers.delete(id);
    this.speaking.delete(id);
    this.onChange();
  }

  // ---------- câmera ----------
  // Imagem pequena e leve (320×240, até 15 quadros): com todos mandando para todos, a internet aguenta e a voz não sofre.
  async setCamera(on, deviceId) {
    if (!on) {
      this.stopCam();
      this.socket.emit('voice:state', { muted: this.muted, cam: false });
      return this.onChange();
    }
    if (!this.active) return;
    const v = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 15 } };
    const want = deviceId !== undefined ? deviceId : localStorage.getItem('mdm.camDevice') || '';
    if (want) v.deviceId = { exact: want };
    let fresh;
    try {
      fresh = await navigator.mediaDevices.getUserMedia({ audio: false, video: v });
    } catch (e) {
      if (!want || !e || (e.name !== 'OverconstrainedError' && e.name !== 'NotFoundError')) throw e;
      delete v.deviceId; // a câmera escolhida sumiu: usa a padrão
      fresh = await navigator.mediaDevices.getUserMedia({ audio: false, video: v });
    }
    if (!this.active) return fresh.getTracks().forEach((t) => t.stop());
    if (deviceId !== undefined) {
      try {
        localStorage.setItem('mdm.camDevice', deviceId);
      } catch {}
    }
    const track = fresh.getVideoTracks()[0];
    try {
      track.contentHint = 'motion';
    } catch {}
    // câmera desconectada ou bloqueada pelo sistema: desliga e avisa
    track.addEventListener('ended', () => {
      if (this.cam !== fresh) return;
      this.setCamera(false);
      if (this.onMic) this.onMic('A câmera foi desconectada.', 'cam');
    });
    const old = this.cam;
    this.cam = fresh;
    for (const id of this.peers.keys()) this.applyVideo(id);
    if (old) old.getTracks().forEach((t) => t.stop());
    this.socket.emit('voice:state', { muted: this.muted, cam: true });
    this.onChange();
  }

  stopCam() {
    if (!this.cam) return;
    const old = this.cam;
    this.cam = null;
    for (const id of this.peers.keys()) this.applyVideo(id);
    old.getTracks().forEach((t) => t.stop());
  }

  // Manda (ou para de mandar) a imagem da câmera para um colega, sem renegociar a conexão
  applyVideo(id) {
    const peer = this.peers.get(id);
    if (!peer || !peer.vsender) return;
    const track = this.cam && !this.noVideoTo.has(id) ? this.cam.getVideoTracks()[0] || null : null;
    if (peer.vsender.track === track) return;
    peer.vsender.replaceTrack(track).catch(() => {});
    if (!track || peer.vTuned) return;
    peer.vTuned = true;
    try {
      // vídeo abaixo da voz na fila da rede; a qualidade baixa sozinha se a internet apertar
      const p = peer.vsender.getParameters();
      p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}];
      p.encodings[0].maxBitrate = 250000;
      p.encodings[0].maxFramerate = 15;
      p.encodings[0].priority = 'low';
      p.encodings[0].networkPriority = 'low';
      p.degradationPreference = 'balanced';
      peer.vsender.setParameters(p).catch(() => {});
    } catch {}
  }

  // Receber ou não o vídeo dos outros (internet fraca, celular): avisa cada colega para parar de mandar
  setVideoReceive(on) {
    this.recvVideo = !!on;
    try {
      localStorage.setItem('mdm.videoRecv', on ? '1' : '0');
    } catch {}
    for (const id of this.peers.keys()) this.socket.emit('rtc:signal', { to: id, data: { video: this.wantsVideo(id) } });
    this.onChange();
  }

  wantsVideo(id) {
    return this.recvVideo && !this.hideFrom.has(id);
  }

  // Fecha (ou reabre) a câmera de uma pessoa só: ela para de mandar a imagem para você
  setVideoFrom(id, on) {
    if (on) this.hideFrom.delete(id);
    else this.hideFrom.add(id);
    if (this.peers.has(id)) this.socket.emit('rtc:signal', { to: id, data: { video: this.wantsVideo(id) } });
    this.onChange();
  }

  // Calcula volume/pan espacial e detecta quem está falando.
  tick() {
    const sp = this.getSpatial ? this.getSpatial() : { mode: 'off' };
    const seatMode = sp.mode === 'seats';
    const me = sp.mode === 'tokens' ? sp.posOf(this.myId) : seatMode ? sp.seatOf(this.myId) : null;
    const t = this.ctx.currentTime;
    const speaking = new Set();
    let farChanged = false;
    for (const [id, peer] of this.peers) {
      if (!peer.gain && !peer.lite) continue;
      let g = 1;
      let dir = [0, 0, -1]; // de onde a voz vem (x: direita, z: trás); padrão = à frente
      let freq = 20000;
      const other = me ? (seatMode ? sp.seatOf(id) : sp.posOf(id)) : null;
      if (seatMode && me && other) {
        // Ouvinte sentado de frente para o centro da mesa; a voz vem do lado de onde a pessoa está.
        const dx = other.x - me.x;
        const dy = other.y - me.y;
        const dist = Math.hypot(dx, dy) || 1;
        const fl = Math.hypot(me.x, me.y) || 1;
        const fx = -me.x / fl;
        const fy = -me.y / fl;
        const rx = -fy; // vetor "direita" do ouvinte (coordenadas de tela, y para baixo)
        const ry = fx;
        const p = Math.max(-1, Math.min(1, (dx * rx + dy * ry) / dist)) * 0.9;
        dir = [p, 0, -Math.sqrt(Math.max(0, 1 - p * p))];
        g = 1 - 0.4 * Math.min(1, dist / 2.8); // todos se ouvem; quem está longe, um pouco mais baixo
      } else if (!seatMode && me && other) {
        // Áudio por token: a voz sai do token da pessoa e você ouve a partir do seu token.
        // 1 quadrado = 1,5 m. Faixas: perto (volume cheio) -> conversa (vai baixando e abafando) -> longe (some).
        const dx = other.x - me.x;
        const dy = other.y - me.y;
        const distM = Math.hypot(dx, dy) * 1.5;
        const rangeM = Math.max(3, (sp.range || 12) * 1.5);
        const nearM = Math.min(3, rangeM * 0.3);
        const k = distM <= nearM ? 0 : Math.min(1, (distM - nearM) / (rangeM - nearM));
        const s = 1 - k;
        g = s * s * (3 - 2 * s); // queda suave (sem degrau no fim)
        const muffle = sp.muffle == null ? 0.7 : sp.muffle;
        freq = 20000 * Math.pow(650 / 20000, k * muffle);
        // direção: mapa visto de cima, ouvinte "olhando para o norte" (topo da tela)
        const len = Math.hypot(dx, dy);
        if (len > 0.15) dir = [dx / len, 0, dy / len];
        // andares diferentes (camadas do mapa): bem abafado ou mudo
        if (sp.layerOf) {
          const la = sp.layerOf(this.myId);
          const lb = sp.layerOf(id);
          if (la && lb && la !== lb) {
            if (sp.floorMode === 'mute') g = 0;
            else {
              g *= 0.3;
              freq = Math.min(freq, 420);
            }
          }
        }
      }
      const userVol = this.volumes.has(id) ? this.volumes.get(id) : 1;
      if (peer.lite) {
        // o <audio> não passa de 100%; abafamento e direção ficam de fora no modo leve
        const v = Math.max(0, Math.min(1, g * userVol * (this.deafened ? 0 : getMix('voice'))));
        if (Math.abs(peer.audioEl.volume - v) > 0.01) peer.audioEl.volume = v;
        // no iPhone/iPad o volume do <audio> é sempre 100% (só o mudo funciona): silêncio vira mudo
        const mute = v < 0.01;
        if (peer.audioEl.muted !== mute) peer.audioEl.muted = mute;
      } else {
        peer.gain.gain.setTargetAtTime(g * userVol, t, 0.15);
        if (peer.filter) peer.filter.frequency.setTargetAtTime(freq, t, 0.2);
        setPos(peer.pan, dir[0], dir[1], dir[2], t);
      }
      const wasFar = peer.audible !== undefined && peer.audible < 0.05;
      peer.audible = g;
      if (wasFar !== g < 0.05) farChanged = true;
      if (level(peer.analyser) > 0.035) speaking.add(id);
    }
    if (!this.muted && level(this.localAnalyser) > 0.035) speaking.add(this.myId);
    const changed = speaking.size !== this.speaking.size || [...speaking].some((x) => !this.speaking.has(x));
    this.speaking = speaking;
    if (changed) this.onSpeaking(new Set(speaking));
    // alguém ficou longe demais (ou voltou a ser ouvido): atualiza a lista da voz
    if (farChanged && !changed) this.onSpeaking(new Set(speaking));
  }
}

// Celular/tablet (Android, iPhone, iPad) usa o modo leve. localStorage 'mdm.voiceLite' = '1'/'0' força ligar/desligar.
export function liteVoice() {
  try {
    const f = localStorage.getItem('mdm.voiceLite');
    if (f === '1' || f === '0') return f === '1';
  } catch {}
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

// posição 3D de um PannerNode (navegadores novos usam positionX/Y/Z; antigos, setPosition)
function setPos(pan, x, y, z, t) {
  if (!pan) return;
  if (pan.positionX) {
    pan.positionX.setTargetAtTime(x, t, 0.12);
    pan.positionY.setTargetAtTime(y, t, 0.12);
    pan.positionZ.setTargetAtTime(z, t, 0.12);
  } else if (pan.setPosition) pan.setPosition(x, y, z);
}

const buf = new Float32Array(512);
function level(analyser) {
  if (!analyser) return 0;
  analyser.getFloatTimeDomainData(buf);
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

// Sons de entrada e saída da voz: duas notas subindo (entrou) ou descendo (saiu), curtas e suaves.
// Tocam para você quando você entra/sai e quando um colega entra/sai da voz enquanto você está nela.
let cueCtx = null;
export function playCue(kind) {
  try {
    cueCtx = cueCtx || new AudioContext();
    // "suspended" ou "interrupted" (iPhone depois de uma ligação): retoma
    if (cueCtx.state !== 'running') cueCtx.resume().catch(() => {});
    const vol = 0.16 * Math.min(1.5, getMix('voice') || 0);
    if (vol <= 0.001) return;
    const t = cueCtx.currentTime + 0.02;
    const notes = kind === 'leave' ? [[784, 0], [523, 0.11]] : [[523, 0], [784, 0.11]];
    for (const [f, d] of notes) {
      const o = cueCtx.createOscillator();
      const o2 = cueCtx.createOscillator();
      const g = cueCtx.createGain();
      o.type = 'sine';
      o2.type = 'sine';
      o.frequency.value = f;
      o2.frequency.value = f * 2; // harmônico leve, som de "plim"
      const g2 = cueCtx.createGain();
      g2.gain.value = 0.18;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(vol, t + d + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.32);
      o.connect(g);
      o2.connect(g2).connect(g);
      g.connect(cueCtx.destination);
      o.start(t + d);
      o2.start(t + d);
      o.stop(t + d + 0.35);
      o2.stop(t + d + 0.35);
    }
  } catch {}
}
