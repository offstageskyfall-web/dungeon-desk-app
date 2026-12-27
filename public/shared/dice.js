// Rolador de dados compartilhado (navegador + Node).
// Suporta: 1d20+5, 2d20kh1, 4d6dl1, 3d8-2, d%, d20adv / d20dis (vantagem/desvantagem).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Dice = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function rnd(sides) {
    const c = (typeof globalThis !== 'undefined' && globalThis.crypto) || null;
    if (c && c.getRandomValues) {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / sides) * sides;
      let x;
      do {
        c.getRandomValues(buf);
        x = buf[0];
      } while (x >= limit);
      return (x % sides) + 1;
    }
    return 1 + Math.floor(Math.random() * sides);
  }

  function normalize(expr) {
    return String(expr || '')
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/(\d*)d20(adv|vant|v)\b/g, '2d20kh1')
      .replace(/(\d*)d20(dis|desv|dv)\b/g, '2d20kl1');
  }

  function roll(expr) {
    const src = normalize(expr);
    if (!src) throw new Error('Expressão vazia');
    // uma expressão gigante (milhares de termos) travava o servidor e mandava uma mensagem enorme para todos
    // (o seletor de dados, no máximo, monta umas 360 letras)
    if (src.length > 1000) throw new Error('Expressão longa demais');
    let dice = 0;
    const re = /([+-]?)(?:(\d*)d(\d+|%)(?:(kh|kl|dh|dl|k)(\d+))?|(\d+))/y;
    let pos = 0;
    let total = 0;
    const parts = [];
    while (pos < src.length) {
      re.lastIndex = pos;
      const m = re.exec(src);
      if (!m || m[0] === '' || (pos > 0 && !m[1])) throw new Error('Expressão inválida: "' + src.slice(pos) + '"');
      pos = re.lastIndex;
      const sign = m[1] === '-' ? -1 : 1;
      if (m[6] !== undefined) {
        const v = parseInt(m[6], 10);
        total += sign * v;
        parts.push({ type: 'num', sign, value: v });
        continue;
      }
      const count = m[2] ? parseInt(m[2], 10) : 1;
      const sides = m[3] === '%' ? 100 : parseInt(m[3], 10);
      if (count < 1 || count > 200) throw new Error('Quantidade de dados deve ser entre 1 e 200');
      if (sides < 2 || sides > 1000) throw new Error('Faces do dado devem ser entre 2 e 1000');
      dice += count;
      if (dice > 1000) throw new Error('Dados demais numa rolagem só (no máximo 1000)');
      const rolls = [];
      for (let i = 0; i < count; i++) rolls.push({ v: rnd(sides), kept: true });
      if (m[4]) {
        const mode = m[4] === 'k' ? 'kh' : m[4];
        const n = Math.min(parseInt(m[5], 10), count);
        const order = rolls.map((r, i) => i).sort((a, b) => rolls[a].v - rolls[b].v); // crescente
        let dropIdx = [];
        if (mode === 'kh') dropIdx = order.slice(0, count - n);
        if (mode === 'kl') dropIdx = order.slice(n);
        if (mode === 'dh') dropIdx = order.slice(count - n);
        if (mode === 'dl') dropIdx = order.slice(0, n);
        dropIdx.forEach((i) => (rolls[i].kept = false));
      }
      const sum = rolls.reduce((s, r) => s + (r.kept ? r.v : 0), 0);
      total += sign * sum;
      parts.push({ type: 'dice', sign, count, sides, rolls, sum, label: m[0].replace(/^[+-]/, '') });
    }
    const d20 = parts.filter((p) => p.type === 'dice' && p.sides === 20);
    let crit = null;
    if (d20.length === 1) {
      const kept = d20[0].rolls.filter((r) => r.kept);
      if (kept.length === 1) crit = kept[0].v === 20 ? 'crit' : kept[0].v === 1 ? 'fumble' : null;
    }
    return { expr: String(expr).trim().replace(/\s+/g, ' ').slice(0, 1000), total, parts, crit };
  }

  function breakdown(result) {
    return result.parts
      .map((p, i) => {
        const sign = p.sign < 0 ? '− ' : i > 0 ? '+ ' : '';
        if (p.type === 'num') return sign + p.value;
        return sign + p.label + ' [' + p.rolls.map((r) => (r.kept ? r.v : '~' + r.v + '~')).join(', ') + ']';
      })
      .join(' ');
  }

  return { roll, breakdown, normalize };
});
