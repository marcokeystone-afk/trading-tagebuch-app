// Offene Trades per Knopf managen: Stop näher ziehen, Ziel setzen, Positionen schließen. Hier entsteht nur der Plan aus einzelnen Schritten.
// Ausgeführt wird er am PC von Lenker.cs und unterwegs vom Dienst (dienst/lenken.mjs), jeweils nach Marcos Bestätigung. Eröffnen oder Vergrößern gibt es nicht.
// Dieselben Regeln wie check stehen in Lenker.cs, Änderungen dort auch hier nachziehen.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js');
  const num = v => (v === null || v === undefined || v === '' || typeof v === 'boolean' || !Number.isFinite(+v) ? null : +v), side = p => (p.dir === 'long' ? 1 : -1);
  const px = v => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 2 }), size = v => v.toLocaleString('de-DE', { maximumFractionDigits: 3 }), lot = v => `${size(v)} ${v === 1 ? 'Kontrakt' : 'Kontrakte'}`;
  const usd = v => (v == null ? '' : `, gerade ${v < 0 ? '−' : '+'}${Math.abs(Math.round(v)).toLocaleString('de-DE')} $`);

  /** Offene Positionen, wie Capital.com sie nennt. price ist der Kurs, zu dem sie jetzt schließen würden. */
  const positions = list => (Array.isArray(list) ? list : []).filter(x => x && x.position && x.market && x.position.dealId && x.market.epic && ['BUY', 'SELL'].includes(x.position.direction)).map(({ position: p, market: m }) => {
    const dir = p.direction === 'BUY' ? 'long' : 'short', t = p.createdDateUTC ? Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(p.createdDateUTC) ? p.createdDateUTC : p.createdDateUTC + 'Z') : NaN;
    return { id: String(p.dealId), idx: m.epic, dir, ts: Number.isFinite(t) ? t : 0, entry: num(p.level), size: num(p.size), stop: num(p.stopLevel), goal: num(p.profitLevel), upl: num(p.upl), price: num(dir === 'long' ? m.bid : m.offer), trailing: p.trailingStop === true, guaranteed: p.guaranteedStop === true };
  });
  /** Ist dieser Schritt erlaubt? Liefert den Grund, wenn nicht. s: { do: 'close' | 'change', id, stop, goal }, p: die Position von eben. */
  function check(s, p) {
    if (!p) return 'Diese Position ist nicht mehr offen.';
    if (s.do === 'close') return null;
    if (s.do !== 'change') return 'Diesen Schritt gibt es nicht.';
    const d = side(p), ok = v => v == null || (typeof v === 'number' && Number.isFinite(v) && v > 0); if ((s.stop == null && s.goal == null) || !ok(s.stop) || !ok(s.goal)) return 'Der Kurs fehlt oder stimmt nicht.';
    if (p.trailing) return 'Hier läuft ein mitlaufender Stop. Ändere ihn direkt bei Capital.com.';
    if (p.price === null) return 'Capital.com nennt gerade keinen Kurs.';
    if (s.stop != null && p.stop !== null && d * (s.stop - p.stop) < 0) return `Der Stop darf nur näher rücken. Er steht schon bei ${px(p.stop)}.`;
    if (s.stop != null && d * (p.price - s.stop) <= 0) return `Der Stop muss ${d > 0 ? 'unter' : 'über'} dem jetzigen Kurs liegen, der steht bei ${px(p.price)}.`;
    if (s.goal != null && d * (s.goal - p.price) <= 0) return `Das Ziel muss ${d > 0 ? 'über' : 'unter'} dem jetzigen Kurs liegen, der steht bei ${px(p.price)}.`;
    return null;
  }
  /** Was dabei an Capital.com geht. Stop und Ziel immer zusammen, damit keins von beiden aus Versehen verschwindet. */
  function body(s, p) { const stop = s.stop ?? p.stop, goal = s.goal ?? p.goal; return { ...(stop === null ? {} : { stopLevel: stop }), ...(goal === null ? {} : { profitLevel: goal }), ...(p.guaranteed && stop !== null ? { guaranteedStop: true } : {}) }; }
  /** Zeigt der neue Stand, dass der Schritt gewirkt hat? Capital.com rundet Kurse. */
  function worked(s, p) { if (s.do === 'close') return !p; const same = (a, b) => a == null || (b !== null && Math.abs(a - b) <= a * 2e-5); return !!p && same(s.stop, p.stop) && same(s.goal, p.goal); }

  /** Positionen, die zusammen am nächsten an der halben Größe liegen. Mindestens eine bleibt offen, bei Gleichstand gehen die ältesten zuerst. */
  function half(list) {
    const l = [...list].sort((a, b) => a.ts - b.ts).slice(0, 12), all = TB.sum(list.map(p => p.size)); let best = null;
    for (let m = 1; m < 2 ** l.length; m++) { const x = l.filter((_, i) => m >> i & 1); if (x.length === list.length) continue; const d = Math.abs(TB.sum(x.map(p => p.size)) - all / 2); if (!best || d < best.d - 1e-9) best = { d, x }; }
    return best ? best.x : [];
  }
  const digits = v => (String(v).split('.')[1] || '').length;
  const PAD = 30, PART = 0.2; // Puffer beim Break-Even in Dollar je Trade, für Kosten und Kurssprünge (Marco, 27.12.2026: „20-30 höher Dollar“). Bei kleinem Gewinn höchstens ein Fünftel davon, sonst läge der Stop zu nah am Kurs
  /** Kurs, bei dem auch cost dieser Position in Kontowährung gedeckt ist, zum Gewinn hin gerundet. null ohne Kosten oder wenn er sich gerade nicht rechnen lässt. */
  function lift(p, cost) {
    if (!(cost > 0) || p.upl === null || p.price === null || !(p.size > 0)) return null; const d = side(p), way = d * (p.price - p.entry); if (!(way > p.entry * 0.0003)) return null;
    const f = p.upl / (way * p.size); if (!(f > 0.05 && f < 20)) return null; const n = Math.min(8, Math.max(1, digits(p.entry), digits(p.price))), k = 10 ** n, x = (p.entry + d * cost / (f * p.size)) * k, v = +((d > 0 ? Math.ceil(x - 1e-6) : Math.floor(x + 1e-6)) / k).toFixed(n);
    return d * (p.price - v) > 0 ? v : null;
  }
  /** Plan zu einem Knopf: { steps, lines, error }. l: offene Positionen des Trades von eben. next: Kurs des zweiten Ziels oder null. value: eingetippter Kurs. id: einzelne Position. costs: Nachtkosten je Position, für Break-Even. */
  function plan(kind, l, { next = null, value = null, id = null, costs = {} } = {}) {
    const no = error => ({ steps: [], lines: [], error }), of = l.length; if (!of) return no('Dieser Trade ist bei Capital.com nicht mehr offen.');
    if (l.some(p => p.size === null || p.entry === null)) return no('Capital.com nennt zu einer Position keine Größe oder keinen Einstieg.');
    const steps = [], lines = [], shut = x => { for (const p of x) { steps.push({ do: 'close', id: p.id }); lines.push(`${lot(p.size)} ab ${px(p.entry)} schließen${usd(p.upl)}`); } };
    const change = (p, stop, goal, what) => { // Lässt weg, was nicht geht oder schon so ist, und sagt es
      const s = { do: 'change', id: p.id, ...(stop == null ? {} : { stop }), ...(goal == null ? {} : { goal }) }, tag = of > 1 ? `${lot(p.size)} ab ${px(p.entry)}: ` : '';
      if (s.stop != null && p.stop !== null && side(p) * (p.stop - s.stop) >= 0) { if (goal == null || p.stop !== s.stop) lines.push(`${tag}Stop bleibt bei ${px(p.stop)}, er liegt schon ${p.stop === s.stop ? 'dort' : 'näher'}`); delete s.stop; }
      if (s.stop == null && s.goal == null) return null;
      const bad = check(s, p); if (bad) { lines.push(`${tag}${bad}`); return bad; }
      steps.push(s); lines.push(`${tag}${[s.stop != null && `Stop auf ${px(s.stop)}${what || ''}`, s.goal != null && `Ziel auf ${px(s.goal)}`].filter(Boolean).join(', ')}`); return null;
    };
    let stay = l; const pad = p => { const x = stay.filter(y => y.size > 0), won = TB.sum(x.map(y => Math.max(0, y.upl || 0))); return Math.min(PAD, won * PART) * p.size / TB.sum(x.map(y => y.size)); };
    const even = (p, goal) => { const night = Math.max(0, costs[p.id] || 0), up = lift(p, night + pad(p)) ?? lift(p, night), to = up ?? p.entry, what = up === null ? ', Einstieg' : night > 0 ? ', Einstieg mit Puffer und Nachtkosten' : ', Einstieg mit Puffer'; return change(p, to, goal != null && p.price !== null && side(p) * (goal - p.price) > 0 ? goal : null, what); };
    if (kind === 'close') { const p = l.find(x => x.id === id); if (!p) return no('Diese Position ist nicht mehr offen.'); shut([p]); }
    else if (kind === 'all') shut(l);
    else if (kind === 'be') l.forEach(p => even(p, null));
    else if (kind === 'half') { const x = half(l); if (!x.length) return no('Bei nur einer Position geht halbes Schließen hier nicht.'); shut(x); stay = l.filter(p => !x.includes(p)); stay.forEach(p => even(p, p.goal === null ? next : null)); } // Ein schon gesetztes Ziel bleibt
    else if (kind === 'stop' || kind === 'goal') { if (value === null) return no('Das ist kein Kurs.'); l.forEach(p => (kind === 'stop' ? change(p, value, null) : change(p, null, value))); }
    else return no('Diesen Schritt gibt es nicht.');
    return steps.length ? { steps, lines, error: '' } : { steps, lines: [], error: [...new Set(lines)].join(' ') };
  }
  /** Prüft, was von außen kommt, bevor der Dienst es ausführt. null, wenn es nicht stimmt. */
  function read(q) {
    if (!q || typeof q !== 'object' || !Array.isArray(q.steps) || q.steps.length > 20) return null; const price = v => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v > 0);
    if (!q.steps.every(s => s && ['close', 'change'].includes(s.do) && typeof s.id === 'string' && /^[\w-]{1,80}$/.test(s.id) && price(s.stop) && price(s.goal))) return null;
    return { demo: q.demo === true, steps: q.steps.map(s => ({ do: s.do, id: s.id, ...(s.do === 'change' && s.stop !== undefined ? { stop: s.stop } : {}), ...(s.do === 'change' && s.goal !== undefined ? { goal: s.goal } : {}) })) };
  }
  /** Positionen des Demokontos als Trades, je Markt und Richtung einer. Der Stop zählt als geplant, solange er im Verlust liegt. */
  function trades(l) {
    const by = new Map(); for (const p of l) if (p.entry !== null && p.size > 0) { const k = `${p.idx}/${p.dir}`; by.set(k, [...(by.get(k) || []), p]); }
    return [...by].map(([k, x]) => { const n = TB.sum(x.map(p => p.size)), mid = f => TB.sum(x.map(p => f(p) * p.size)) / n, entry = mid(p => p.entry), stop = x.every(p => p.stop !== null) ? mid(p => p.stop) : null, s = side(x[0]); return { id: 'demo:' + k, demo: true, idx: x[0].idx, dir: x[0].dir, entry, stop: stop !== null && s * (entry - stop) > 0 ? stop : null, size: n, ids: x.map(p => p.id), open: x }; });
  }
  TB.lenken = { PAD, positions, check, body, worked, half, lift, plan, read, trades, lot };
  if (typeof module !== 'undefined') module.exports = TB.lenken;
})(typeof window !== 'undefined' ? window : globalThis);
