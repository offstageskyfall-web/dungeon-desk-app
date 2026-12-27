// Configurações do Mestre (botão no canto inferior esquerdo): áudio, atalhos de teclado e notas de atualização.
import { $, $$, esc, toast, icon, confirmDialog } from '/shared/util.js';
import { ICON_CREDIT } from '/shared/creature-icons.js';
import { getAudioSettings, saveAudioSettings, micConstraints } from '/shared/audio-settings.js';
import { CHANGELOG, cmpVersion } from '/shared/changelog.js';
import { getFxMode, setFxMode, FX_OPTIONS } from '/shared/fx-pref.js';
import { getLevel, setLevel, isMuted, setMuted } from '/shared/mixer.js';
import { ctx } from './gm.js';
import { contentTab } from './gm-content.js';
import { getPads, savePads } from './gm-music.js';
import { ACTIONS, getActionKeys, setActionKey, captureKey, whoUses } from './gm-hotkeys.js';

let testStream = null;
let testTimer = null;
function stopTest() {
  clearInterval(testTimer);
  testTimer = null;
  if (testStream) testStream.getTracks().forEach((t) => t.stop());
  testStream = null;
}

export function openSettings(tab = 'audio') {
  document.querySelector('dialog.settings-modal')?.remove();
  const dlg = document.createElement('dialog');
  dlg.className = 'modal settings-modal';
  const TABS = [['audio', 'mic', 'Áudio'], ['keys', 'keyboard', 'Atalhos'], ['backups', 'save', 'Backups'], ['content', 'library', 'Conteúdo'], ['news', 'sparkles', 'Novidades']];
  dlg.innerHTML = `<form method="dialog"><div class="set-head"><h3>${icon('settings')} Configurações</h3><span class="spacer"></span><button class="btn small ghost" value="close">${icon('x', 'sm')}</button></div>
    <div class="set-tabs">${TABS.map(([id, ic, l]) => `<button type="button" data-tab="${id}">${icon(ic, 'sm')} ${l}</button>`).join('')}</div>
    <div class="set-body"></div></form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => {
    stopTest();
    dlg.remove();
  });
  const body = dlg.querySelector('.set-body');
  const show = (t) => {
    stopTest();
    $$('[data-tab]', dlg).forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    ({ audio: audioTab, keys: keysTab, backups: backupsTab, content: contentTab, news: newsTab })[t](body);
  };
  $$('[data-tab]', dlg).forEach((b) => (b.onclick = () => show(b.dataset.tab)));
  dlg.showModal();
  show(tab);
}

// ---------- Áudio ----------
async function audioTab(body) {
  const s = getAudioSettings();
  body.innerHTML = `<h4 class="sec">Microfone</h4>
    <div class="set-row"><select id="micSel"><option value="">Padrão do sistema</option></select><button type="button" class="btn small" id="micNames" hidden>Mostrar nomes dos microfones</button></div>
    <div class="set-row"><button type="button" class="btn small" id="micTest">${icon('mic', 'sm')} Testar microfone</button><div class="mic-meter"><i></i></div></div>
    <h4 class="sec">Filtros da voz</h4>
    <label class="set-chk"><input type="checkbox" data-k="noiseSuppression" ${s.noiseSuppression ? 'checked' : ''}> <span><b>Supressão de ruídos</b><small>Reduz ventilador, teclado e barulhos de fundo.</small></span></label>
    <label class="set-chk"><input type="checkbox" data-k="echoCancellation" ${s.echoCancellation ? 'checked' : ''}> <span><b>Cancelamento de eco</b><small>Evita que os outros se ouçam de volta pelo seu alto-falante.</small></span></label>
    <label class="set-chk"><input type="checkbox" data-k="autoGainControl" ${s.autoGainControl ? 'checked' : ''}> <span><b>Ganho automático</b><small>Ajusta o volume da sua voz sozinho.</small></span></label>
    <h4 class="sec">Sons do app</h4>
    <label class="set-chk"><input type="checkbox" data-k="diceSound" ${s.diceSound ? 'checked' : ''}> <span><b>Som da rolagem de dados</b><small>Desmarque para silenciar o som quando os dados 3D rolam na mesa (só neste computador).</small></span></label>
    <label class="set-chk"><input type="checkbox" id="trapSnd" ${isMuted('traps') ? '' : 'checked'}> <span><b>Som das armadilhas e monstros</b><small>Toca junto com a animação das armadilhas e da segunda forma dos monstros (só neste computador).</small></span></label>
    <div class="set-row"><label for="trapVol">Volume das armadilhas e monstros</label><input type="range" id="trapVol" min="0" max="100" value="${Math.round(getLevel('traps') * 100)}"></div>
    <h4 class="sec">Desempenho</h4>
    <div class="set-row"><label for="fxSel"><b>Efeitos do mapa</b></label><select id="fxSel" style="width:auto">${FX_OPTIONS.map(([v, l]) => `<option value="${v}" ${getFxMode() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <p class="muted small">Leves: metade das partículas de clima e animações mais econômicas (só neste computador). No automático, ficam leves quando o computador não está dando conta.</p>
    <p class="muted small" id="micNote">Se você estiver na voz da mesa, as mudanças de microfone e filtros valem na hora.</p>`;

  body.querySelector('#trapSnd').onchange = (e) => setMuted('traps', !e.target.checked);
  body.querySelector('#trapVol').oninput = (e) => {
    setLevel('traps', Number(e.target.value) / 100);
    body.querySelector('#trapSnd').checked = !isMuted('traps');
  };
  body.querySelector('#fxSel').onchange = (e) => setFxMode(e.target.value);
  const sel = body.querySelector('#micSel');
  async function fillDevices() {
    let devs = [];
    try {
      devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
    } catch {}
    const cur = getAudioSettings().deviceId;
    sel.innerHTML = `<option value="">Padrão do sistema</option>` + devs.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === cur ? 'selected' : ''}>${esc(d.label || `Microfone ${i + 1}`)}</option>`).join('');
    body.querySelector('#micNames').hidden = !devs.some((d) => !d.label);
  }
  await fillDevices();
  body.querySelector('#micNames').onclick = async () => {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true });
      st.getTracks().forEach((t) => t.stop());
    } catch {
      return toast('O acesso ao microfone foi negado', 'error');
    }
    fillDevices();
  };

  const apply = async () => {
    const v = ctx.session && ctx.session.voice;
    if (v && v.active) {
      try {
        await v.applySettings();
        toast('Microfone atualizado na voz da mesa');
      } catch (e) {
        toast('Não consegui usar esse microfone: ' + e.message, 'error');
      }
    }
    if (testStream) startTest();
  };
  sel.onchange = () => {
    saveAudioSettings({ deviceId: sel.value });
    apply();
  };
  $$('[data-k]', body).forEach((c) => (c.onchange = () => {
    saveAudioSettings({ [c.dataset.k]: c.checked });
    if (c.dataset.k !== 'diceSound') apply();
  }));

  // medidor de volume para testar o microfone escolhido
  const meter = body.querySelector('.mic-meter i');
  async function startTest() {
    stopTest();
    try {
      testStream = await navigator.mediaDevices.getUserMedia(micConstraints());
    } catch (e) {
      return toast('Não consegui abrir o microfone: ' + e.message, 'error');
    }
    const ac = new AudioContext();
    const an = ac.createAnalyser();
    an.fftSize = 512;
    ac.createMediaStreamSource(testStream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    testTimer = setInterval(() => {
      if (!meter.isConnected) return stopTest();
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const x of buf) peak = Math.max(peak, Math.abs(x - 128));
      meter.style.width = Math.min(100, (peak / 128) * 160) + '%';
    }, 80);
    body.querySelector('#micTest').innerHTML = `${icon('square', 'sm')} Parar teste`;
    fillDevices();
  }
  body.querySelector('#micTest').onclick = () => {
    if (testStream) {
      stopTest();
      meter.style.width = '0';
      body.querySelector('#micTest').innerHTML = `${icon('mic', 'sm')} Testar microfone`;
    } else startTest();
  };
}

// ---------- Atalhos ----------
function keysTab(body) {
  const pads = getPads();
  const acts = getActionKeys();
  const row = (id, label, key, kind) => `<div class="hk-row"><span class="hk-label">${label}</span>${key ? `<kbd>${esc(key)}</kbd>` : '<span class="muted small">sem atalho</span>'}
    <button type="button" class="btn small" data-set="${esc(id)}" data-kind="${kind}">${key ? 'Trocar' : 'Definir'}</button>${key ? `<button type="button" class="btn small ghost" data-clear="${esc(id)}" data-kind="${kind}" title="Remover atalho">${icon('x', 'sm')}</button>` : ''}</div>`;
  body.innerHTML = `<p class="muted small" style="margin-top:0">Aperte a tecla escolhida em qualquer tela do app para tocar o som na hora. Os atalhos não disparam enquanto você digita num campo de texto. A tecla M continua ligando e desligando o microfone.</p>
    <h4 class="sec">Mesa virtual</h4>${ACTIONS.filter((a) => a.id === 'center' || a.table).map((a) => row(a.id, esc(a.label), acts[a.id], 'action')).join('')}
    <h4 class="sec">Música</h4>${ACTIONS.filter((a) => a.id !== 'center' && !a.table).map((a) => row(a.id, esc(a.label), acts[a.id], 'action')).join('')}
    <h4 class="sec">Botões de som</h4>${pads.length ? pads.map((p) => row(p.id, `<span class="snd-dot" style="background:${esc(p.color)}"></span>${esc(p.name)}${p.layer ? ' <small class="muted">som de fundo</small>' : ''}`, p.key, 'pad')).join('') : '<p class="muted">Nenhum botão de som ainda. Crie no menu Sons ou na barra de som.</p>'}`;
  $$('[data-set]', body).forEach((b) => (b.onclick = async () => {
    const id = b.dataset.set;
    const isPad = b.dataset.kind === 'pad';
    const name = isPad ? (getPads().find((p) => p.id === id) || {}).name : ACTIONS.find((a) => a.id === id).label;
    const c = await captureKey(`Atalho: ${name}`);
    if (c === null) return keysTab(body);
    const other = whoUses(c, id);
    if (other) {
      toast(`"${c}" já é o atalho de ${other}`, 'error');
      return keysTab(body);
    }
    if (isPad) await savePads(getPads().map((p) => (p.id === id ? Object.assign(p, { key: c }) : p)));
    else setActionKey(id, c);
    keysTab(body);
  }));
  $$('[data-clear]', body).forEach((b) => (b.onclick = async () => {
    const id = b.dataset.clear;
    if (b.dataset.kind === 'pad') await savePads(getPads().map((p) => (p.id === id ? Object.assign(p, { key: '' }) : p)));
    else setActionKey(id, '');
    keysTab(body);
  }));
}

// ---------- Novidades ----------
function newsHTML(entries) {
  return entries.map((e) => `<div class="news-ver"><h4>Versão ${esc(e.version)} <small class="muted">${e.date ? new Date(e.date + 'T12:00').toLocaleDateString('pt-BR') : ''}</small></h4><ul>${e.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('');
}
// ---------- Backups ----------
const BK_KIND = { dia: ['calendar-days', 'Diário'], sessao: ['scroll-text', 'Fim de sessão'], manual: ['save', 'Manual'], antes: ['history', 'Antes de restaurar'], nuvem: ['cloud-download', 'Baixado da nuvem'], outro: ['save', 'Backup'] };
const fmtWhen = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const CLOUD_REASON = { dia: 'Diário', sessao: 'Fim de sessão', manual: 'Manual', inicio: 'Ao abrir o app' };
// Nuvem (Google Drive): conectar, enviar agora, ver e restaurar as cópias guardadas lá
async function cloudSection(box) {
  let st;
  try {
    st = await ctx.api.cloud();
  } catch (e) {
    box.innerHTML = `<p class="warn-note">${esc(e.message)}</p>`;
    return;
  }
  const head = `<h4 class="sec">${icon('cloud', 'sm')} Nuvem (Google Drive)</h4>`;
  if (!st.supported || !st.configured) {
    box.innerHTML = `${head}<p class="muted small">${!st.supported ? 'Disponível só no app instalado no computador do Mestre.' : 'O backup no Google Drive ainda não foi configurado nesta versão do app.'}</p>`;
    return;
  }
  let timer = null;
  const again = () => {
    clearTimeout(timer);
    timer = setTimeout(() => box.isConnected && cloudSection(box), 1500);
  };
  if (!st.connected) {
    box.innerHTML = `${head}<p class="muted small">Conecte sua conta Google e o app passa a enviar uma cópia de tudo para o seu Drive: os dados a cada backup (diário, fim de sessão e manual) e as imagens, mapas e livros uma vez cada. O app só enxerga os arquivos que ele mesmo cria no seu Drive.</p>
      <div class="set-row"><button type="button" class="btn small primary" id="cdConnect" ${st.waitingLogin ? 'disabled' : ''}>${icon('log-in', 'sm')} ${st.waitingLogin ? 'Esperando o login no navegador…' : 'Conectar Google Drive'}</button></div>
      ${st.lastError ? `<p class="warn-note">${esc(st.lastError.message)}</p>` : ''}`;
    box.querySelector('#cdConnect').onclick = async (ev) => {
      ev.target.disabled = true;
      ev.target.innerHTML = `${icon('log-in', 'sm')} Esperando o login no navegador…`;
      toast('Faça o login na página do Google que abriu no navegador');
      try {
        const r = await ctx.api.cloudConnect();
        toast(`Google Drive conectado${r.email ? ` (${r.email})` : ''}; enviando a primeira cópia…`);
      } catch (e) {
        toast(e.message, 'error');
      }
      cloudSection(box);
    };
    if (st.waitingLogin) again();
    return;
  }
  const prog = st.progress && st.progress.total ? ` (${st.progress.done} de ${st.progress.total} arquivos)` : '';
  const busyTxt = st.busy === 'enviando' ? `Enviando para o Drive…${prog}` : st.busy === 'restaurando' ? `Baixando do Drive…${prog}` : '';
  box.innerHTML = `${head}<p class="muted small">Conectado como <b>${esc(st.email || 'conta Google')}</b>. ${st.lastSync ? `Último envio: <b>${esc(fmtWhen(st.lastSync))}</b>.` : 'Nenhum envio ainda.'} ${busyTxt ? `<b>${esc(busyTxt)}</b>` : ''}</p>
    ${st.lastError ? `<p class="warn-note">Último envio falhou: ${esc(st.lastError.message)}</p>` : ''}
    <div class="set-row"><button type="button" class="btn small primary" id="cdSync" ${st.busy ? 'disabled' : ''}>${icon('cloud-upload', 'sm')} Enviar agora</button>
      <button type="button" class="btn small" id="cdList" ${st.busy ? 'disabled' : ''}>${icon('cloud-download', 'sm')} Cópias na nuvem</button>
      <span class="spacer"></span><button type="button" class="btn small ghost" id="cdOff">${icon('unplug', 'sm')} Desconectar</button></div>
    <div class="bk-list cd-list" hidden></div>`;
  if (st.busy) again();
  box.querySelector('#cdSync').onclick = async (ev) => {
    ev.target.disabled = true;
    again();
    try {
      const r = await ctx.api.cloudSync();
      toast(r.skipped ? 'Já tem um envio em andamento' : `Cópia enviada ao Google Drive${r.sent ? ` (+${r.sent} arquivos)` : ''}`);
    } catch (e) {
      toast(e.message, 'error');
    }
    cloudSection(box);
  };
  box.querySelector('#cdOff').onclick = async () => {
    if (!(await confirmDialog('Desconectar o Google Drive? As cópias que já estão no seu Drive continuam lá; o app só para de enviar.'))) return;
    await ctx.api.cloudDisconnect().catch(() => {});
    cloudSection(box);
  };
  box.querySelector('#cdList').onclick = async () => {
    const list = box.querySelector('.cd-list');
    list.hidden = false;
    list.innerHTML = '<p class="muted small">Carregando as cópias do Drive…</p>';
    let r;
    try {
      r = await ctx.api.cloudSnapshots();
    } catch (e) {
      list.innerHTML = `<p class="warn-note">${esc(e.message)}</p>`;
      return;
    }
    list.innerHTML = (r.list || []).length
      ? r.list.map((f) => {
          const why = (/-(dia|sessao|manual|inicio)\.json\.gz$/.exec(f.name) || [])[1];
          return `<div class="bk-row"><span class="bk-ic">${icon('cloud', 'sm')}</span><span class="bk-t"><b>${esc(CLOUD_REASON[why] || 'Cópia')}</b><small>${esc(fmtWhen(f.time))} • ${Math.max(1, Math.round((f.dataSize || f.size) / 1024))} KB</small></span>
            <button type="button" class="btn small" data-crestore="${esc(f.id)}">${icon('rotate-ccw', 'sm')} Restaurar</button></div>`;
        }).join('')
      : '<p class="muted small">Nenhuma cópia no Drive ainda.</p>';
    $$('[data-crestore]', list).forEach((b) => (b.onclick = async () => {
      if (!(await confirmDialog('Voltar todas as campanhas para esta cópia da nuvem? As imagens e livros que faltarem são baixados. O estado atual é guardado antes (como "Antes de restaurar"), então dá para desfazer. Todos os jogadores conectados recarregam a página.'))) return;
      toast('Baixando a cópia do Google Drive…');
      again();
      try {
        await ctx.api.cloudRestore(b.dataset.crestore);
        toast('Cópia da nuvem restaurada; recarregando…');
      } catch (e) {
        toast(e.message, 'error');
      }
    }));
  };
}

async function backupsTab(body) {
  body.innerHTML = `<div class="cloud-box"></div><h4 class="sec">${icon('save', 'sm')} Neste computador</h4><p class="muted small">O app guarda cópias de tudo sozinho: <b>uma por dia</b> (últimos 7 dias) e <b>uma ao encerrar cada sessão</b> (últimas 10). As imagens e mapas enviados ficam na pasta de dados e não são apagados.</p>
    <div class="set-row"><button type="button" class="btn small primary" id="bkNow">${icon('save', 'sm')} Fazer backup agora</button></div>
    <div class="bk-list local-list"><p class="muted small">Carregando…</p></div>`;
  cloudSection(body.querySelector('.cloud-box'));
  const draw = async () => {
    let r;
    try {
      r = await ctx.api.backups();
    } catch (e) {
      body.querySelector('.local-list').innerHTML = `<p class="warn-note">${esc(e.message)}</p>`;
      return;
    }
    const list = r.list || [];
    body.querySelector('.local-list').innerHTML = list.length
      ? list.map((b) => {
          const [ic, lab] = BK_KIND[b.kind] || BK_KIND.outro;
          const when = new Date(b.time).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
          const extra = (/^data-[a-z]+-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}-(.+)\.json$/.exec(b.name) || [])[1]; // título da sessão, se houver
          return `<div class="bk-row"><span class="bk-ic">${icon(ic, 'sm')}</span><span class="bk-t"><b>${esc(lab)}${extra ? ` • ${esc(extra)}` : ''}</b><small>${esc(when)} • ${Math.max(1, Math.round(b.size / 1024))} KB</small></span>
            <button type="button" class="btn small" data-restore="${esc(b.name)}">${icon('rotate-ccw', 'sm')} Restaurar</button></div>`;
        }).join('')
      : '<p class="muted small">Nenhum backup ainda. O primeiro é feito sozinho hoje, ou clique em "Fazer backup agora".</p>';
    $$('[data-restore]', body).forEach((b) => (b.onclick = async () => {
      if (!(await confirmDialog('Voltar todas as campanhas para este backup? O estado atual é guardado antes (como "Antes de restaurar"), então dá para desfazer. Todos os jogadores conectados recarregam a página.'))) return;
      try {
        await ctx.api.restoreBackup(b.dataset.restore);
        toast('Backup restaurado; recarregando…');
      } catch (e) {
        toast(e.message, 'error');
      }
    }));
  };
  body.querySelector('#bkNow').onclick = async () => {
    try {
      await ctx.api.backupNow();
      toast('Backup feito');
      draw();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  draw();
}

function newsTab(body) {
  body.innerHTML = `<p class="muted small" style="margin-top:0">Versão instalada: <b>${esc(ctx.appVersion || '—')}</b> <button type="button" class="btn small" data-tour style="margin-left:8px">${icon('info', 'sm')} Rever o tutorial</button></p>${newsHTML(CHANGELOG)}<h4 class="sec">Créditos</h4><p class="muted small">${esc(ICON_CREDIT)} <a href="https://game-icons.net" target="_blank" rel="noopener">game-icons.net</a> • <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a></p>`;
  body.querySelector('[data-tour]').onclick = async () => {
    const { startGmTour } = await import('/shared/tour.js');
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    setTimeout(() => startGmTour(), 250);
  };
}

// Mostra as novidades uma vez, quando o app abre numa versão nova
export function showWhatsNew(version) {
  if (!version) return;
  let last = null;
  try {
    last = localStorage.getItem('mdm.lastSeenVersion');
  } catch {}
  if (last && cmpVersion(version, last) <= 0) return;
  const entries = CHANGELOG.filter((e) => cmpVersion(e.version, version) <= 0 && (!last || cmpVersion(e.version, last) > 0));
  try {
    localStorage.setItem('mdm.lastSeenVersion', version);
  } catch {}
  if (!entries.length) return;
  const shown = last ? entries : entries.slice(0, 1); // primeira vez: só as novidades da versão atual
  const dlg = document.createElement('dialog');
  dlg.className = 'modal news-modal';
  dlg.innerHTML = `<form method="dialog"><h3>${icon('sparkles')} Novidades do Dungeon Desk ${esc(version)}</h3>${newsHTML(shown)}
    <div class="modal-actions"><span class="muted small">Você revê estas notas em Configurações › Novidades.</span><span class="spacer"></span><button class="btn primary" value="ok">Entendi</button></div></form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}
