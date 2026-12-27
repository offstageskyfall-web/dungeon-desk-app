// Conteúdo do compêndio (Configurações › Conteúdo): o núcleo SRD, os arquivos importados pelo Mestre e os créditos.
import { $$, esc, toast, icon, confirmDialog } from '/shared/util.js';
import { ICON_CREDIT } from '/shared/creature-icons.js';
import { ctx } from './gm.js';

const LABELS = [['races', 'raça', 'raças'], ['classes', 'classe', 'classes'], ['subclasses', 'subclasse', 'subclasses'], ['backgrounds', 'antecedente', 'antecedentes'], ['feats', 'talento', 'talentos'], ['spells', 'magia', 'magias'], ['monsters', 'criatura', 'criaturas'], ['magicItems', 'item mágico', 'itens mágicos']];
const countsText = (c) => LABELS.filter(([k]) => c[k]).map(([k, um, varios]) => `${c[k]} ${c[k] === 1 ? um : varios}`).join(', ') || 'Só tabelas';
const DONE = 'mdm.contentDone';

function missingText(m) {
  const n = [];
  if (m.characters.length) n.push(`${m.characters.length} ficha${m.characters.length === 1 ? '' : 's'} (${m.characters.slice(0, 4).join(', ')}${m.characters.length > 4 ? '…' : ''})`);
  if (m.encounters.length) n.push(`${m.encounters.length} encontro${m.encounters.length === 1 ? '' : 's'}`);
  if (m.tokens) n.push(`${m.tokens} token${m.tokens === 1 ? '' : 's'} ou combatente${m.tokens === 1 ? '' : 's'} na mesa`);
  return n.join(', ');
}

// o texto da atribuição é o exigido pela licença: não alterar
export const CREDITS = `<p>This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.</p>
  <p>This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.</p>
  <p>O material do SRD foi traduzido, resumido e adaptado. O Dungeon Desk é compatível com a quinta edição.</p>`;

function pickFile() {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.ddconteudo,.json';
    inp.onchange = () => resolve(inp.files[0] || null);
    inp.click();
  });
}

export async function importContentFile(file) {
  let data;
  try {
    data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Não consegui ler o arquivo: ele não é um conteúdo do Dungeon Desk ou está incompleto.');
  }
  const r = await ctx.api.importContent(data, file.name);
  // a tela recarrega em seguida: o aviso aparece depois
  sessionStorage.setItem(DONE, `${r.name} importado: ${countsText(r.counts)}${r.skipped ? ` (${r.skipped} com problema ficaram de fora)` : ''}`);
  return r;
}

export async function contentTab(body) {
  body.innerHTML = '<p class="muted small">Carregando…</p>';
  let info;
  try {
    info = await ctx.api.content();
  } catch (e) {
    body.innerHTML = `<p class="warn-note">${esc(e.message)}</p>`;
    return;
  }
  const miss = missingText(info.missing);
  body.innerHTML = `<p class="muted small" style="margin-top:0">O app já vem com as regras abertas da quinta edição (SRD), prontas para jogar. Você pode somar um arquivo com raças, subclasses, magias, criaturas e itens seus.</p>
    ${miss ? `<p class="warn-note">${icon('circle-alert', 'sm')} ${esc(miss)} usa${/^1 [^,]*$/.test(miss) ? '' : 'm'} conteúdo que não está instalado. Nada foi apagado: importe o arquivo com esse conteúdo e tudo volta ao normal.</p>` : ''}
    <div class="set-row"><button type="button" class="btn small primary" id="ctImport">${icon('download', 'sm')} Importar conteúdo</button></div>
    <div class="bk-list">
      <div class="bk-row"><span class="bk-ic">${icon('book-open', 'sm')}</span><span class="bk-t"><b>Regras abertas (SRD)</b><small>${esc(countsText(info.core))}</small></span><span class="tag">Do app</span></div>
      ${info.imported.map((p) => `<div class="bk-row"><span class="bk-ic">${icon('library', 'sm')}</span><span class="bk-t"><b>${esc(p.name)}</b><small>${esc(countsText(p.counts))}</small></span><button type="button" class="btn small" data-rm="${esc(p.id)}" data-name="${esc(p.name)}">${icon('trash-2', 'sm')} Remover</button></div>`).join('')}
    </div>
    <p class="muted small">O arquivo fica só neste computador (e no seu Google Drive, se o backup na nuvem estiver ligado) e continua valendo depois das atualizações do app. Importe só material que você tem o direito de usar e não o distribua. Os jogadores conectados recarregam a página.</p>
    <h4 class="sec">Créditos e licenças</h4><div class="muted small credits">${CREDITS}<p>${esc(ICON_CREDIT)}</p><p>O Dungeon Desk é software livre (GNU GPL versão 3), sem garantia. Código-fonte: https://github.com/offstageskyfall-web/dungeon-desk-app</p></div>`;
  const imp = body.querySelector('#ctImport');
  imp.onclick = async () => {
    const f = await pickFile();
    if (!f) return;
    imp.disabled = true;
    imp.textContent = 'Importando…';
    try {
      await importContentFile(f);
    } catch (e) {
      toast(e.message, 'error');
      contentTab(body);
    }
  };
  $$('[data-rm]', body).forEach((b) => (b.onclick = async () => {
    if (!(await confirmDialog(`Remover "${b.dataset.name}"? As fichas e encontros que usam esse conteúdo ficam guardados e voltam a funcionar se você importar o arquivo de novo. Todos os jogadores conectados recarregam a página.`))) return;
    try {
      await ctx.api.removeContent(b.dataset.rm);
      sessionStorage.setItem(DONE, `${b.dataset.name} removido`);
    } catch (e) {
      toast(e.message, 'error');
    }
  }));
}

// ao abrir: confirma a importação que acabou de acontecer, ou avisa (uma vez por situação) que falta conteúdo
export async function warnMissingContent(openSettings) {
  const done = sessionStorage.getItem(DONE);
  if (done) {
    sessionStorage.removeItem(DONE);
    toast(done);
  }
  let m;
  try {
    m = (await ctx.api.content()).missing;
  } catch {
    return;
  }
  const text = missingText(m);
  const KEY = 'mdm.contentWarned';
  if (!text) return localStorage.removeItem(KEY);
  if (localStorage.getItem(KEY) === text) return;
  // espera as outras janelas (novidades, tutorial) fecharem
  let tries = 0;
  const show = () => {
    if (document.querySelector('dialog[open], .tour') && tries++ < 300) return setTimeout(show, 1000);
    localStorage.setItem(KEY, text);
    const dlg = document.createElement('dialog');
    dlg.className = 'modal';
    dlg.innerHTML = `<form method="dialog"><h3>${icon('library')} Falta um conteúdo</h3>
      <p>O app agora vem só com as regras abertas da quinta edição (SRD). Usam algo além disso: <b>${esc(text)}</b>.</p>
      <p>Nada foi apagado. Importe um arquivo com esse conteúdo e tudo volta a funcionar como antes.</p>
      <div class="modal-actions"><button class="btn ghost" value="later">Depois</button><span class="spacer"></span><button type="button" class="btn primary" data-go>${icon('download', 'sm')} Importar conteúdo</button></div></form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.querySelector('[data-go]').onclick = () => {
      dlg.close();
      openSettings('content');
    };
    dlg.showModal();
  };
  show();
}
