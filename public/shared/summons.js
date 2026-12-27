// Invocações do jogador: Forma Selvagem do druida e criaturas controladas (familiar, animais conjurados, montaria,
// mortos-vivos animados...). As fichas das criaturas vêm do compêndio do app (/api/public/creatures); cada criatura
// fica guardada na ficha do personagem (sheet.summons, sheet.wildShape) com a própria vida.
import { esc, icon, toast } from './util.js';
import { rollText, rollList } from './rollify.js';

// ---------- dados ----------
let listCache = null;
const fullCache = new Map();
export async function creatureList() {
  if (!listCache) listCache = fetch('/api/public/creatures').then((r) => r.json()).catch(() => ((listCache = null), []));
  return listCache;
}
export async function creatureFull(id) {
  if (!fullCache.has(id)) fullCache.set(id, fetch('/api/public/creature/' + encodeURIComponent(id)).then((r) => (r.ok ? r.json() : null)));
  return fullCache.get(id);
}
export const crNum = (cr) => {
  const s = String(cr ?? '').trim();
  if (/^\d+\/\d+$/.test(s)) {
    const [a, b] = s.split('/').map(Number);
    return a / b;
  }
  return Number(s) || 0;
};
const crText = (n) => (n === 0.125 ? '1/8' : n === 0.25 ? '1/4' : n === 0.5 ? '1/2' : String(n));
const typeIs = (m, re) => re.test(String(m.type || ''));
const BEAST = /^(besta|fera)\b/i;
const FEY = /^(fada|feérico)\b/i;
const ELEM = /^elemental\b/i;
const CELEST = /^celestial\b/i;
const DEMON = /dem[oô]nio/i;
const flies = (m) => /\bvoo\b/i.test(m.speed || '');
const swims = (m) => /nata[cç][aã]o/i.test(m.speed || '');
const sid = () => 's' + Math.random().toString(36).slice(2, 10);

// ---------- Forma Selvagem (regras do SRD): ND máximo e movimento por nível de druida ----------
export function wildShapeRules(c) {
  if (!c || !c.cls || c.cls.id !== 'druida' || (c.level || 1) < 2) return null;
  const l = c.level || 1;
  const moon = !!(c.sub && /lua/i.test(c.sub.id || c.sub.name || ''));
  const cr = moon ? (l >= 6 ? Math.floor(l / 3) : 1) : l >= 8 ? 1 : l >= 4 ? 0.5 : 0.25;
  const noSwim = l < 4;
  const noFly = l < 8;
  const hours = Math.floor(l / 2);
  const txt = `ND até ${crText(cr)}${noFly ? (noSwim ? ', sem voo nem natação' : ', sem voo') : ''} • dura até ${hours} hora${hours > 1 ? 's' : ''}${moon ? ' • Círculo da Lua' : ''}`;
  return { cr, noSwim, noFly, hours, moon, txt, filter: (m) => typeIs(m, BEAST) && crNum(m.cr) <= cr && !(noFly && flies(m)) && !(noSwim && swims(m)) };
}

// ---------- magias que trazem criaturas: quais fichas cada uma oferece ----------
const by = (names) => (m) => names.includes(m.name);
export const SUMMON_SOURCES = [
  { id: 'familiar', spell: /^convocar familiar$/i, label: 'Convocar Familiar', filter: by(['Morcego', 'Gato', 'Caranguejo', 'Sapo', 'Falcão', 'Lagarto', 'Polvo', 'Coruja', 'Rato', 'Corvo', 'Cavalo Marinho', 'Aranha', 'Arminho']), note: 'Um familiar por vez, em forma de animal (celestial, feérico ou corruptor). Ele não ataca, mas pode usar a ação Ajudar.' },
  { id: 'familiar-pacto', spell: /^pacto da corrente$/i, label: 'Pacto da Corrente (familiar especial)', filter: by(['Diabrete', 'Pseudodragão', 'Quasit', 'Sprite']), note: 'Formas especiais do familiar do bruxo do Pacto da Corrente.' },
  { id: 'montaria', spell: /^convocar montaria$/i, label: 'Convocar Montaria', filter: by(['Cavalo de Guerra', 'Pônei', 'Camelo', 'Alce', 'Mastim']), note: 'Montaria inteligente e leal, que fica até ir a 0 PV ou ser dispensada.' },
  { id: 'montaria-maior', spell: /^encontrar montaria maior$/i, label: 'Encontrar Montaria Maior', filter: by(['Grifo', 'Pégaso', 'Peryton', 'Lobo Atroz', 'Rinoceronte', 'Tigre Dentes-De-Sabre']) },
  { id: 'animais', spell: /^conjurar animais$/i, label: 'Conjurar Animais', qty: true, filter: (m) => typeIs(m, BEAST) && crNum(m.cr) <= 2, note: 'Um animal de ND 2, dois de ND 1, quatro de ND 1/2 ou oito de ND 1/4 (mais com espaço maior).' },
  { id: 'floresta', spell: /^conjurar seres da floresta$/i, label: 'Conjurar Seres da Floresta', qty: true, filter: (m) => typeIs(m, FEY) && crNum(m.cr) <= 2, note: 'Um feérico de ND 2, dois de ND 1, quatro de ND 1/2 ou oito de ND 1/4.' },
  { id: 'elem-menor', spell: /^conjurar elementais menores$/i, label: 'Conjurar Elementais Menores', qty: true, filter: (m) => typeIs(m, ELEM) && crNum(m.cr) <= 2, note: 'Um elemental de ND 2, dois de ND 1, quatro de ND 1/2 ou oito de ND 1/4.' },
  { id: 'elemental', spell: /^conjurar elemental$/i, label: 'Conjurar Elemental', filter: (m) => typeIs(m, ELEM) && crNum(m.cr) <= 5, note: 'Elemental de ND 5 ou menor (mais alto com espaço de nível maior).' },
  { id: 'fada', spell: /^conjurar fada$/i, label: 'Conjurar Fada', filter: (m) => (typeIs(m, FEY) || typeIs(m, BEAST)) && crNum(m.cr) <= 6, note: 'Feérico (ou besta feérica) de ND 6 ou menor.' },
  { id: 'celestial', spell: /^conjurar celestial$/i, label: 'Conjurar Celestial', filter: (m) => typeIs(m, CELEST) && crNum(m.cr) <= 4, note: 'Celestial de ND 4 ou menor (ND 5 com espaço de 9º nível).' },
  { id: 'mortos', spell: /^animar mortos$/i, label: 'Animar Mortos', qty: true, filter: by(['Esqueleto', 'Zumbi']), note: 'Um esqueleto ou zumbi (mais com espaço de nível maior). Comande como ação bônus.' },
  { id: 'criar-mortos', spell: /^criar mortos-vivos$/i, label: 'Criar Mortos-Vivos', qty: true, filter: by(['Carniçal', 'Lívido', 'Múmia']) },
  { id: 'demonios', spell: /^invocar demônios menores$/i, label: 'Invocar Demônios Menores', qty: true, filter: (m) => typeIs(m, DEMON) && crNum(m.cr) <= 1 },
  { id: 'demonio-maior', spell: /^invocar demônio maior$/i, label: 'Invocar Demônio Maior', filter: (m) => typeIs(m, DEMON) && crNum(m.cr) <= 5 }
];
// magias com ficha própria do espírito (variam com o nível do espaço): a criatura é anotada à mão
const CUSTOM_SPELLS = /^invocar (fera|feérico|morto-vivo|prole sombria|aberração|construto|elemental|celestial|corruptor|espírito dracônico)$/i;

// fontes disponíveis para o personagem: as magias que ele tem + sempre "qualquer criatura" e "personalizada"
export function summonSourcesFor(c, s, comp) {
  const names = new Set();
  const sp = (s && s.spells) || {};
  for (const id of [...(sp.cantrips || []), ...(sp.known || []), ...(sp.prepared || [])]) {
    const x = (comp.spells || []).find((y) => y.id === id);
    if (x) names.add(x.name);
  }
  for (const n of (c && c.spellcasting && c.spellcasting.bonusSpells) || []) names.add(n);
  if ((c.features || []).some((f) => /pacto da corrente/i.test(f.name))) names.add('Pacto da Corrente');
  const mine = SUMMON_SOURCES.filter((x) => [...names].some((n) => x.spell.test(n)));
  const custom = [...names].filter((n) => CUSTOM_SPELLS.test(n));
  return { mine, custom };
}
export const hasSummonStuff = (c, s, comp) => {
  const f = summonSourcesFor(c, s, comp);
  return !!(wildShapeRules(c) || f.mine.length || f.custom.length || ((s && s.summons) || []).length || (s && s.wildShape));
};

// cópia da criatura guardada na ficha (vida própria; a ficha completa vai junto para funcionar sem internet)
export function summonFrom(m, extra = {}) {
  return Object.assign({ sid: sid(), monsterId: m.id || null, name: m.name, size: m.size || 'Médio', type: m.type || '', cr: m.cr ?? '', ac: m.ac ?? null, hp: m.hp ?? 0, maxHp: m.hp ?? 0, speed: m.speed || '', img: m.img || null, clearBg: !!m.clearBg, block: m.id ? blockOf(m) : null }, extra);
}
const blockOf = (m) => {
  const keep = ['name', 'size', 'type', 'alignment', 'ac', 'acNote', 'hp', 'hpDice', 'speed', 'abilities', 'saves', 'skills', 'resistances', 'immunities', 'condImmunities', 'vulnerabilities', 'senses', 'languages', 'cr', 'traits', 'actions', 'bonusActions', 'reactions'];
  const o = {};
  for (const k of keep) if (m[k] != null && m[k] !== '') o[k] = m[k];
  return o;
};

// ---------- ficha compacta da criatura (rolagens clicáveis) ----------
const ABS = ['FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
const mod = (v) => Math.floor((Number(v) - 10) / 2);
const sig = (n) => (n >= 0 ? '+' : '') + n;
export function creatureBlockHTML(x, { compact = false } = {}) {
  const b = x.block || {};
  const label = x.name;
  const list = (title, arr) => (Array.isArray(arr) && arr.length ? `<div class="cb-sec"><h5>${title}</h5>${arr.map((t) => `<p><b>${esc(t.name)}.</b> ${rollText(esc(t.desc || ''), `${label}: ${t.name}`)}</p>`).join('')}</div>` : '');
  const line = (k, v, roll) => (v ? `<div class="cb-l"><b>${k}</b> ${roll ? rollList(v, label) : esc(v)}</div>` : '');
  const ab = Array.isArray(b.abilities) && b.abilities.length === 6
    ? `<div class="cb-abs">${b.abilities.map((v, i) => `<button type="button" class="rl rl-chk" data-roll="1d20${sig(mod(v))}" data-label="${esc(label)} — teste de ${ABS[i]}"><small>${ABS[i]}</small><b>${v}</b><span>${sig(mod(v))}</span></button>`).join('')}</div>`
    : '';
  return `<div class="cb ${compact ? 'compact' : ''}">
    <div class="cb-sub">${esc([x.size, x.type, b.alignment].filter(Boolean).join(', '))}${x.cr !== '' && x.cr != null ? ` • ND ${esc(x.cr)}` : ''}</div>
    <div class="cb-l"><b>CA</b> ${esc(x.ac ?? '—')}${b.acNote ? ` (${esc(b.acNote)})` : ''} • <b>Desloc.</b> ${esc(x.speed || '—')}</div>
    ${ab}
    ${line('Resistências', b.saves, true)}${line('Perícias', b.skills, true)}${line('Resiste a', b.resistances)}${line('Imune a', [b.immunities, b.condImmunities].filter(Boolean).join('; '))}${line('Sentidos', b.senses)}${line('Idiomas', b.languages)}
    ${list('Características', b.traits)}${list('Ações', b.actions)}${list('Ações bônus', b.bonusActions)}${list('Reações', b.reactions)}
    ${x.notes ? `<div class="cb-sec"><h5>Anotações</h5><p>${rollText(esc(x.notes), label)}</p></div>` : ''}
  </div>`;
}

// ---------- escolher a criatura ----------
// opts: { title, note, filter, qty, rulesTxt } → Promise<{ m (ficha completa), qty } | null>
export function pickCreature({ title, note = '', filter = () => true, qty = false, rulesTxt = '' }) {
  return new Promise(async (resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal summon-dlg';
    dlg.innerHTML = `<div class="sd-head"><h3>${icon('paw-print')} ${esc(title)}</h3><button type="button" class="sd-x" data-x title="Fechar">${icon('x')}</button></div>
      ${rulesTxt ? `<p class="sd-rules">${esc(rulesTxt)}</p>` : ''}${note ? `<p class="muted small sd-note">${esc(note)}</p>` : ''}
      <div class="sd-bar"><input type="search" placeholder="Buscar pelo nome ou tipo..." data-q><select data-sort><option value="cr">Por ND</option><option value="name">Por nome</option></select></div>
      <div class="sd-wrap"><ul class="sd-list"><li class="muted">Carregando criaturas...</li></ul><div class="sd-prev"><p class="muted">Escolha uma criatura na lista para ver a ficha.</p></div></div>
      <div class="sd-foot">${qty ? `<label class="sd-qty">Quantidade <input type="number" min="1" max="12" value="1" data-qty></label>` : ''}<span class="spacer"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="button" class="btn primary" data-ok disabled>${icon('check', 'sm')} Escolher</button></div>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    let chosen = null;
    const done = (v) => {
      dlg.close();
      dlg.remove();
      resolve(v);
    };
    dlg.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => done(null)));
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      done(null);
    });
    const all = (await creatureList()).filter(filter);
    const ul = dlg.querySelector('.sd-list');
    const prev = dlg.querySelector('.sd-prev');
    const draw = () => {
      const q = dlg.querySelector('[data-q]').value.trim().toLowerCase();
      const byName = dlg.querySelector('[data-sort]').value === 'name';
      const l = all.filter((m) => !q || `${m.name} ${m.type}`.toLowerCase().includes(q)).sort((a, b) => (byName ? 0 : crNum(a.cr) - crNum(b.cr)) || a.name.localeCompare(b.name));
      ul.innerHTML = l.length
        ? l.map((m) => `<li data-id="${esc(m.id)}" class="${chosen && chosen.id === m.id ? 'on' : ''}"><span class="sd-av" style="${m.img ? `background-image:url('${esc(m.img)}')` : ''}">${m.img ? '' : esc(m.name.charAt(0))}</span><span class="sd-nm"><b>${esc(m.name)}</b><small>${esc(m.type)} • ${esc(m.size)}${m.speed ? ' • ' + esc(m.speed) : ''}</small></span><span class="sd-cr">ND ${esc(m.cr)}</span></li>`).join('')
        : '<li class="muted">Nenhuma criatura encontrada.</li>';
      ul.querySelectorAll('[data-id]').forEach((li) => (li.onclick = async () => {
        const m = await creatureFull(li.dataset.id);
        if (!m) return toast('Não foi possível abrir a ficha', 'error');
        chosen = m;
        ul.querySelectorAll('.on').forEach((x) => x.classList.remove('on'));
        li.classList.add('on');
        const x = summonFrom(m);
        prev.innerHTML = `<div class="sd-ph"><b>${esc(m.name)}</b><span>${icon('heart', 'sm')} ${esc(m.hp)} PV${m.hpDice ? ` <small>(${esc(m.hpDice)})</small>` : ''}</span></div>${creatureBlockHTML(x)}`;
        dlg.querySelector('[data-ok]').disabled = false;
      }));
    };
    dlg.querySelector('[data-q]').oninput = draw;
    dlg.querySelector('[data-sort]').onchange = draw;
    dlg.querySelector('[data-ok]').onclick = () => chosen && done({ m: chosen, qty: Math.max(1, Math.min(12, Number((dlg.querySelector('[data-qty]') || {}).value) || 1)) });
    draw();
    dlg.querySelector('[data-q]').focus();
  });
}

// criatura anotada à mão (magias "Invocar ..." com ficha que muda pelo nível do espaço, ou o que o Mestre liberar)
export function customCreature(spell = '') {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal small summon-dlg custom';
    dlg.innerHTML = `<div class="sd-head"><h3>${icon('pencil')} Criatura personalizada</h3><button type="button" class="sd-x" data-x>${icon('x')}</button></div>
      <p class="muted small sd-note">Para criaturas com ficha própria${spell ? ` (como a de ${esc(spell)})` : ''}: anote os números da ficha. Dados como 1d8+3 e “+5 para acertar” viram rolagens.</p>
      <div class="sd-form">
        <label class="wide">Nome <input data-k="name" value="${esc(spell ? 'Espírito de ' + spell.replace(/^invocar\s+/i, '') : '')}"></label>
        <label>CA <input type="number" data-k="ac" value="13"></label><label>PV <input type="number" data-k="hp" value="20"></label>
        <label>Tamanho <select data-k="size">${['Miúdo', 'Pequeno', 'Médio', 'Grande', 'Enorme'].map((x) => `<option ${x === 'Médio' ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label>Deslocamento <input data-k="speed" value="9 m"></label>
        <label class="wide">Ataques e habilidades <textarea data-k="notes" rows="5" placeholder="Mordida: +6 para acertar, 1d8+4 perfurante&#10;Faro aguçado: vantagem em Percepção pelo olfato"></textarea></label>
      </div>
      <div class="sd-foot"><span class="spacer"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="button" class="btn primary" data-ok>${icon('check', 'sm')} Criar</button></div>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    const done = (v) => {
      dlg.close();
      dlg.remove();
      resolve(v);
    };
    dlg.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => done(null)));
    dlg.querySelector('[data-ok]').onclick = () => {
      const g = (k) => dlg.querySelector(`[data-k=${k}]`).value.trim();
      if (!g('name')) return dlg.querySelector('[data-k=name]').focus();
      const hp = Math.max(1, Number(g('hp')) || 1);
      done({ sid: sid(), monsterId: null, name: g('name'), size: g('size'), type: spell || 'Personalizada', cr: '', ac: Number(g('ac')) || 10, hp, maxHp: hp, speed: g('speed'), img: null, notes: g('notes'), block: null, source: spell || 'Personalizada' });
    };
    dlg.querySelector('[data-k=name]').focus();
  });
}

// Forma Selvagem: escolhe a besta (com os limites do nível) e devolve o estado da forma, ou null
export async function chooseWildShape(c) {
  const r = wildShapeRules(c);
  if (!r) {
    toast('A Forma Selvagem é do druida a partir do 2º nível', 'error');
    return null;
  }
  const res = await pickCreature({ title: 'Forma Selvagem: em que animal se transformar?', rulesTxt: r.txt, filter: r.filter, note: 'Você assume a ficha física da besta (Força, Destreza, Constituição, PV e ataques) e mantém Inteligência, Sabedoria e Carisma. Ao chegar a 0 PV, volta à forma normal e o dano que sobrar passa para você.' });
  if (!res) return null;
  return Object.assign(summonFrom(res.m), { since: Date.now(), hours: r.hours });
}
