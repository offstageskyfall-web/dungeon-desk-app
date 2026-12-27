// Mixer de sons de fundo (chuva, taverna, fogueira...): fica no painel de apoio, longe do player de música.
// Cada som toca junto com a música principal, com volume próprio. Clicar no quadro liga/desliga.
import { esc, icon, toast, formDialog } from '/shared/util.js';
import { parseYouTube } from '/shared/music.js';
import { ctx } from './gm.js';
import { COLORS, getPads, savePads, playPad, newPadId, onPadsChanged, activeLayers, stopLayers, setLayerVolume, onLayersChanged } from './gm-music.js';

export function ambienceBlock(body) {
  body.classList.add('rb-ambience');
  let key = '';
  const draw = () => {
    if (!body.isConnected) return cleanup();
    const pads = getPads().filter((p) => p.layer);
    const act = activeLayers();
    const on = new Map(act.map((l) => [l.ch, l]));
    const k = pads.map((p) => p.id + p.name + p.color).join() + '|' + act.map((l) => l.ch).join();
    if (k === key) return syncVolumes(on);
    key = k;
    // uma linha por som: botão tocar/parar, nome, volume (só quando tocando)
    body.innerHTML = `<div class="amb-head"><span class="amb-count">${act.length ? `${act.length} tocando` : 'Nenhum tocando'}</span><span class="spacer"></span>
        ${act.length ? `<button class="amb-hb" data-a="stopAll" title="Parar todos os sons de fundo">${icon('square', 'sm')} Parar todos</button>` : ''}
        <button class="amb-hb" data-a="new" title="Novo som de fundo (link do YouTube)">${icon('plus', 'sm')} Novo</button></div>
      <div class="amb-list">${pads.map((p) => {
        const l = on.get(p.id);
        return `<div class="amb-row ${l ? 'on' : ''}" style="--pc:${esc(p.color)}">
          <button class="amb-tg" data-play="${esc(p.id)}" title="${l ? 'Parar' : 'Tocar junto com a música'}">${icon(l ? 'pause' : 'play', 'sm')}</button>
          <span class="amb-name" title="${esc(p.name)}">${esc(p.name)}</span>${p.key ? `<kbd>${esc(p.key)}</kbd>` : ''}
          ${l ? `<input type="range" min="0" max="100" value="${Number(l.music.volume ?? 50)}" data-vol="${esc(p.id)}" title="Volume deste som">` : ''}
        </div>`;
      }).join('') || '<p class="muted amb-empty">Nenhum som de fundo ainda. Clique em <b>Novo</b> para criar (chuva, vento, taverna, fogueira...).</p>'}</div>
      <p class="amb-tip"><a href="#" data-a="organize">Organizar no menu Sons</a></p>`;
    body.querySelectorAll('[data-play]').forEach((b) => (b.onclick = () => {
      const p = getPads().find((x) => x.id === b.dataset.play);
      if (p) playPad(p);
    }));
    body.querySelectorAll('[data-vol]').forEach((inp) => {
      let tm = null;
      inp.oninput = () => {
        clearTimeout(tm);
        tm = setTimeout(() => setLayerVolume(inp.dataset.vol, Number(inp.value)), 120);
      };
    });
    const all = body.querySelector('[data-a=stopAll]');
    if (all) all.onclick = stopLayers;
    body.querySelector('[data-a=new]').onclick = newAmbience;
    body.querySelector('[data-a=organize]').onclick = (e) => {
      e.preventDefault();
      ctx.go('sounds');
    };
  };
  // atualiza só os volumes (sem redesenhar enquanto alguém arrasta)
  const syncVolumes = (on) => {
    body.querySelectorAll('[data-vol]').forEach((inp) => {
      const l = on.get(inp.dataset.vol);
      if (l && document.activeElement !== inp) inp.value = Number(l.music.volume ?? 50);
    });
  };
  const offPads = onPadsChanged(draw);
  const offLayers = onLayersChanged(draw);
  const cleanup = () => {
    offPads();
    offLayers();
  };
  draw();
}

async function newAmbience() {
  const v = await formDialog({
    title: 'Novo som de fundo',
    fields: [
      { key: 'name', label: 'Nome (ex.: Chuva, Taverna, Fogueira)', wide: true },
      { key: 'url', label: 'Link do YouTube (vídeo ou playlist)', wide: true },
      { key: 'color', label: 'Cor', type: 'color', options: COLORS, default: '#56b6c2' }
    ],
    values: { color: '#56b6c2' }
  });
  if (!v) return;
  if (!parseYouTube(v.url)) return toast('Não reconheci esse link do YouTube', 'error');
  await savePads([...getPads(), { id: newPadId(), name: (v.name || '').trim() || 'Ambiente', color: v.color, loop: true, layer: true, tracks: [{ url: v.url.trim(), title: '' }] }]);
  toast('Som de fundo criado');
}
