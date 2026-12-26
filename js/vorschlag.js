// Vorschlag für Stop und Ziele aus der üblichen Tagesspanne des Markts, getrennt nach Daytrade und Swing. Rechnet nur, ohne KI.
// Ausgezählt am 26.12.2026 an zwei Jahren Stundenkursen von DAX, Gold und Bitcoin (Yahoo): Einstieg zu jeder Stunde, Long und Short, Daytrade bis 8 Stunden (DAX bis Xetra-Schluss), Swing bis 5 Tage.
// Befund: Entscheidend ist der Abstand. Ein Stop hinter Order Block, Range, Vortag oder letztem Hoch und Tief hielt kaum besser als ein gleich weiter ohne Level.
// Das Level legt deshalb nur die genaue Stelle fest, und nur innerhalb der erlaubten Weite.
// Hochs und Tiefs werden oft kurz überschossen, bevor der Kurs dreht: im Mittel um 0,4 (DAX) bis 0,8 (Gold) Stundenspannen, zwei Monate 5-Minuten-Kurse. Beliebige Linien daneben genauso weit.
// Der Stop hält deshalb zu jedem Level davor eine halbe Stundenspanne Abstand. Lag er vorher direkt dahinter, sinkt der Anteil richtiger Daytrades, die vor Ziel 1 rausfliegen, von 8 bis 10 auf 6 bis 8 %, die Größe um 12 bis 15 %.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), DAYS = 14, LEAST = 8;
  // Weiten in Tagesspannen. stop: üblich, nächste und weiteste erlaubte Stelle; goals: je Ziel dasselbe
  const SET = {
    day: { stop: [0.25, 0.2, 0.45], goals: [[0.25, 0.2, 0.3], [0.5, 0.4, 0.6]] },
    swing: { stop: [0.75, 0.6, 1.3], goals: [[0.75, 0.6, 0.9], [1.5, 1.2, 1.8]] },
  };
  const HOLD = { day: 'Daytrade', swing: 'Swing' }, PAD = 0.1, SWEEP = 0.5; // Abstand des Ziels vor und des Stops hinter dem Level, in Stundenspannen

  /** Durchschnittliche Tagesspanne der letzten vollen Tage vor ts, Lücken über Nacht eingerechnet. DE40 zählt nur die Zeit der Börse, wie in der Auszählung. null bei zu wenigen Tagen. */
  function daily(bars, idx, ts) {
    const days = new Map(), today = TB.parts(ts, TB.AMS).day;
    for (const b of bars) {
      if (b.ts >= ts || (idx === 'DE40' && !TB.tradable(b.ts, idx))) continue;
      const k = TB.parts(b.ts, TB.AMS).day, d = days.get(k); if (k === today) continue;
      if (!d) days.set(k, { hi: b.h, lo: b.l, c: b.c, from: b.ts, to: b.ts }); else { d.hi = Math.max(d.hi, b.h); d.lo = Math.min(d.lo, b.l); d.c = b.c; d.to = b.ts; }
    }
    const out = []; let prev = null;
    for (const d of days.values()) { if (d.to - d.from < 3 * 60 * TB.MIN) continue; if (prev !== null) out.push(Math.max(d.hi, prev) - Math.min(d.lo, prev)); prev = d.c; }
    return out.length < LEAST ? null : TB.mean(out.slice(-DAYS));
  }
  /** Stellen, hinter denen ein Stop liegen kann (side -1) oder vor denen ein Ziel liegt (side 1): [Kurs, Name]. */
  function levels(m, dir, side) {
    const up = (dir === 'long') === (side > 0), k = up ? 'hi' : 'lo', l = [], put = (r, n) => { if (r) l.push([r[k], n]); };
    // Für den Stop zählt der hintere Rand eines Order Blocks, für das Ziel der vordere
    for (const z of m.h1.zones) if (z.stars >= 2 && (z.dir === 'short') === up) l.push([(side < 0) === up ? z.hi : z.lo, 'Order Block']);
    for (const p of (up ? m.h1.highs : m.h1.lows).slice(-6)) l.push([p.v, up ? 'letztes Hoch' : 'letztes Tief']);
    put(m.asia && m.asia.done ? m.asia : null, up ? 'Asia-Hoch' : 'Asia-Tief'); put(m.prev, up ? 'Vortageshoch' : 'Vortagestief');
    if (side < 0) put(m.today, up ? 'Tageshoch' : 'Tagestief');
    return l;
  }
  /** Nächstes Level in der erlaubten Weite, sonst die übliche Weite. list: [Abstand, Name], alles in Tagesspannen. */
  function pick([usual, near, far], list) {
    const hit = list.filter(([d]) => d >= near && d <= far).sort((a, b) => a[0] - b[0])[0]; return hit ? { d: hit[0], at: hit[1] } : { d: usual, at: null };
  }
  /** Stelle für den Stop: hinter dem nächsten Level, sonst die übliche Weite, und nie knapp hinter einem weiteren Level (gap). list: [Abstand des Levels, Name]. Reicht die erlaubte Weite dafür nicht, bleibt die erste Stelle. */
  function behind([usual, near, far], list, gap) {
    const l = list.filter(([d]) => d > 0).sort((a, b) => a[0] - b[0]), c = l.find(([d]) => d + gap >= near && d + gap <= far), first = c ? { d: c[0] + gap, at: c[1] } : { d: usual, at: null };
    let s = first; for (const [d, n] of l) if (s.d >= d && s.d < d + gap) s = { d: d + gap, at: n };
    return s.d <= far ? s : first;
  }
  function widths(hold, m, dir, bid, atr) {
    const s = dir === 'long' ? 1 : -1, h = m.h1.atr || 0, pad = h * PAD, S = SET[hold], back = levels(m, dir, -1).map(([v, n]) => [(s * (bid - v)) / atr, n]), front = levels(m, dir, 1).map(([v, n]) => [(s * (v - bid) - pad) / atr, n]);
    return { stop: behind(S.stop, back, (h * SWEEP) / atr), goals: S.goals.map(g => pick(g, front)) };
  }
  /** Hoch und Tief des laufenden Tages bis ts, null ohne Kurse. */
  function dayBox(bars, ts) {
    const day = TB.parts(ts, TB.AMS).day; let r = null;
    for (let i = bars.length - 1; i >= 0; i--) { const b = bars[i]; if (b.ts >= ts) continue; if (TB.parts(b.ts, TB.AMS).day !== day) break; r = r ? { hi: Math.max(r.hi, b.h), lo: Math.min(r.lo, b.l) } : { hi: b.h, lo: b.l }; }
    return r;
  }
  /** Vorschlag zum Einstieg oder null ohne genug Kurse. Kerzen sind Geldkurse: Long steigt zum Briefkurs ein, Short kauft zum Briefkurs zurück. */
  function suggest({ idx, dir, entry, ts, bars, m, spread, hold }) {
    const atr = m && m.h1 && m.h1.atr && SET[hold] ? daily(bars, idx, ts) : null; if (!atr) return null;
    const s = dir === 'long' ? 1 : -1, sp = spread || 0, bid = s > 0 ? entry - sp : entry, w = widths(hold, { ...m, today: dayBox(bars, ts) }, dir, bid, atr), add = s > 0 ? 0 : sp, unit = 10 ** Math.max(0, 5 - Math.ceil(Math.log10(entry))), round = v => Math.round(v * unit) / unit;
    return { hold, atr, stop: { level: round(bid - s * w.stop.d * atr + add), at: w.stop.at }, goals: w.goals.map(g => ({ level: round(bid + s * g.d * atr + add), at: g.at })) };
  }
  // Was am Trade gespeichert wird: Der Vorschlag bleibt so stehen, wie er war, auch wenn später Kurse fehlen
  const write = v => [v.hold, v.stop.level, v.goals[0].level, v.goals[1].level, Math.round(v.atr * 100) / 100, v.stop.at || '', v.goals[0].at || '', v.goals[1].at || ''].join('|');
  function read(x) {
    const p = String(x || '').split('|'), n = p.slice(1, 5).map(Number); if (!SET[p[0]] || p.length !== 8 || p.slice(1, 5).includes('') || !n.every(v => Number.isFinite(v) && v > 0)) return null;
    return { hold: p[0], stop: { level: n[0], at: p[5] || null }, goals: [{ level: n[1], at: p[6] || null }, { level: n[2], at: p[7] || null }], atr: n[3] };
  }
  // Überführungen am Trade, etwa vom Daytrade zum Swing: [{ from, to, ts, rat }], älteste zuerst. ts 0: Uhrzeit nicht festgehalten. rat: der Vorschlag davor
  const TURN = /^(day|swing)>(day|swing)@(\d{1,14})@([^@~]*)$/;
  const turns = x => String(x || '').split('~').map(s => TURN.exec(s)).filter(m => m && m[1] !== m[2]).map(m => ({ from: m[1], to: m[2], ts: +m[3], rat: m[4] }));
  const writeTurns = l => l.map(x => `${x.from}>${x.to}@${x.ts}@${x.rat || ''}`).join('~') || null;
  /** Wie der Trade gedacht war und wurde: 'day', 'swing', 'day>swing', 'swing>day' oder 'x'. Hin und zurück zählt wie nie überführt. */
  function kindOf(mark) { const m = mark || {}, l = turns(m.turn); return !HOLD[m.hold] ? 'x' : l.length && l[0].from !== m.hold ? `${l[0].from}>${m.hold}` : m.hold; }
  const KINDS = { day: 'Daytrade', swing: 'Swing', 'day>swing': 'Daytrade, zum Swing überführt', 'swing>day': 'Swing, zum Daytrade überführt' };
  /** Dollar je Punkt und Kontrakt, aus dem Trade selbst oder dem jüngsten desselben Markts mit bekanntem Risiko oder Ergebnis. */
  function factor(t, trades) {
    const of = x => { if (x.stop != null && x.risk > 0 && x.size > 0 && x.entry !== x.stop) return x.risk / (Math.abs(x.entry - x.stop) * x.size); const g = x.exit == null || x.net == null ? 0 : Math.abs(x.exit - x.entry); if (!(g > x.entry * 0.0003) || !(x.size > 0)) return null; const f = (x.net + (x.financing || 0)) / ((x.dir === 'long' ? 1 : -1) * (x.exit - x.entry) * x.size); return f > 0.05 && f < 20 ? f : null; };
    const legs = x => x.legs || [x], own = legs(t).map(of).find(v => v); if (own) return own;
    for (const x of trades.filter(x => x.idx === t.idx).sort((a, b) => b.entryTs - a.entryTs)) { const v = legs(x).map(of).find(v => v); if (v) return v; }
    return null;
  }
  // Wie oft von 100 Einstiegen Ziel 1 und Ziel 2 vor dem Stop erreicht wurden, ausgezählt mit genau diesen Weiten. Beim DAX bleibt einem späten Daytrade weniger Zeit: vor 12, vor 14 und ab 14 Uhr Frankfurt.
  const HIT = { day: { DE40: [[48, 23], [43, 16], [31, 8]], GOLD: [[40, 16]], BTCUSD: [[34, 13]] }, swing: { DE40: [[46, 21]], GOLD: [[45, 19]], BTCUSD: [[48, 25]] } };
  function chance(idx, hold, ts) { const l = (HIT[hold] || {})[idx]; if (!l) return null; const h = TB.parts(ts, TB.AMS).h; return l.length === 1 ? l[0] : l[h < 12 ? 0 : h < 14 ? 1 : 2]; }
  /** Bis wann der Vorschlag gemeint ist: Daytrade 8 Stunden, beim DE40 höchstens bis Xetra-Schluss, Swing 5 Tage. */
  function until(idx, hold, ts) { if (hold === 'swing') return ts + 5 * TB.DAY; const h = TB.tradable(ts, idx) ? TB.hours(ts, idx) : null; return Math.min(ts + 480 * TB.MIN, h ? h.end : Infinity); }
  /** Was aus dem Vorschlag geworden wäre: Zeitpunkte von Stop und Zielen, später erreichte Ziele eingeschlossen. bars: fertige Kerzen ab dem Einstieg. Liegen Stop und Ziel in einer Kerze, zählt der Stop zuerst. */
  function outcome(v, { idx, dir, entryTs }, bars, spread, now) {
    const s = dir === 'long' ? 1 : -1, add = s > 0 ? 0 : spread || 0, end = until(idx, v.hold, entryTs), l = bars.filter(b => b.ts >= entryTs && b.ts < end && b.ts + 5 * TB.MIN <= now); if (!l.length) return null;
    const first = f => { const b = l.find(f); return b ? b.ts : null; }, stop = first(b => (s > 0 ? b.l <= v.stop.level : b.h + add >= v.stop.level));
    return { stop, goals: v.goals.map(g => { const ts = first(b => (s > 0 ? b.h >= g.level : b.l + add <= g.level)); return { ts, late: ts !== null && stop !== null && ts >= stop }; }), done: now >= end };
  }
  TB.vorschlag = { SET, HOLD, KINDS, turns, writeTurns, kindOf, HIT, chance, until, outcome, daily, levels, pick, behind, widths, suggest, write, read, factor };
  if (typeof module !== 'undefined') module.exports = TB.vorschlag;
})(typeof window !== 'undefined' ? window : globalThis);
