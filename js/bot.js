// Die Regel des Gold-Bots und seine Statistik, ohne Netz und ohne KI. Gehandelt wird nur vom Dienst und nur im Demokonto (dienst/bot.mjs).
// Regel, von Marco am 27.12.2026 fürs Demokonto freigegeben: Gold. Asia-Range 02 bis 06 Uhr Amsterdam. Ab 09 Uhr die erste 5-Minuten-Kerze, die außerhalb schließt,
// nur wenn sie zur Richtung des letzten Tagesschlusses gegen den Schnitt der letzten 50 Tage passt. Stop 0,25 der mittleren Tagesspanne aus 14 Tagen, Ziel doppelt so weit, sonst Schluss um 22 Uhr. Ein Trade je Tag.
// Befund: 2024 bis 2026 im Schnitt +0,24 R (379 Trades), 2010 bis 2023 −0,03 R (1190 Trades), also nicht belegt. Wer hier etwas ändert, testet eine andere Regel und zählt neu.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), M = TB.MIN, H = 60 * M;
  const EPIC = 'GOLD', OPEN = 9 * 60, LAST = 21 * 60, CLOSE = 22 * 60, STOP = 0.25, GOAL = 2, MAXSPREAD = 0.1, LATE = 10 * M; // Minuten seit Mitternacht in Amsterdam. LATE: So alt darf das Signal beim Einstieg höchstens sein
  const RISKS = [250, 500, 1000, 2000], RISK = 500, NEED = 100; // Dollar je Trade, nie über Marcos Grenze von 2000. NEED: Trades bis zum Urteil
  const mean = l => TB.sum(l) / l.length;

  const shift = {};
  /** Zeitpunkt in Amsterdam. Der Abstand zu UTC gilt je Tag ab mittags: Umgestellt wird sonntags früh, da ruht Gold. */
  function local(ts) {
    const d = Math.floor(ts / TB.DAY), o = (shift[d] ??= TB.parts(d * TB.DAY + 12 * H, TB.AMS).h - 12), x = ts + o * H;
    return { day: new Date(x).toISOString().slice(0, 10), m: Math.floor(x % TB.DAY / M) };
  }
  /** Tagesspanne und Trendrichtung aus Stundenkerzen, nur aus Tagen vor day. null, wenn der Verlauf nicht reicht. */
  function base(hours, day) {
    const by = new Map();
    for (const b of hours) { const k = local(b.ts).day; if (k >= day) continue; const d = by.get(k); if (d) { d.h = Math.max(d.h, b.h); d.l = Math.min(d.l, b.l); d.c = b.c; d.n++; } else by.set(k, { day: k, h: b.h, l: b.l, c: b.c, n: 1 }); }
    const l = [...by.values()].filter(d => d.n >= 9); // Der Sonntagabend ist kein eigener Tag
    if (l.length < 50 || Date.parse(day) - Date.parse(l[l.length - 1].day) > 6 * TB.DAY) return null;
    const p = l.slice(-14), range = mean(p.map((d, i) => (i ? Math.max(d.h, p[i - 1].c) - Math.min(d.l, p[i - 1].c) : d.h - d.l)));
    return { day, range, up: l[l.length - 1].c > mean(l.slice(-50).map(d => d.c)) };
  }
  /** Was die fertigen 5-Minuten-Kerzen des Tages sagen: { state: 'wait' | 'thin' | 'against' | 'signal' | 'none', dir, ts, high, low }. ts ist der Schluss der Kerze. */
  function signal(bars, b, now) {
    let high = -Infinity, low = Infinity, n = 0, hit = null; const today = bars.filter(x => x.ts + 5 * M <= now).map(x => ({ ...x, ...local(x.ts) })).filter(x => x.day === b.day);
    for (const x of today) if (x.m >= 120 && x.m < 360) { high = Math.max(high, x.h); low = Math.min(low, x.l); n++; }
    const t = local(now), over = t.day > b.day || t.m >= LAST + 10; // Zehn Minuten Luft, bis die letzte Kerze da ist
    if (n < 40) return { state: over ? 'none' : t.m >= OPEN ? 'thin' : 'wait' };
    for (const x of today) if (x.m >= OPEN && x.m < LAST && (x.c > high || x.c < low)) { hit = x; break; }
    if (!hit) return { state: over ? 'none' : 'wait', high, low };
    const dir = hit.c > high ? 'long' : 'short'; return { state: (dir === 'long') === b.up ? 'signal' : 'against', dir, ts: hit.ts + 5 * M, high, low };
  }
  /** Der Auftrag: Größe aus dem Risiko abgerundet, Stop und Ziel fest dabei. q: { bid, offer, min, step, digits }. Oder { no } mit dem Grund. */
  function order(dir, range, q, risk) {
    const s = dir === 'long' ? 1 : -1, d = STOP * range, entry = s > 0 ? q.offer : q.bid, round = v => +v.toFixed(q.digits); if (!(d > 0) || !(risk > 0) || risk > Math.max(...RISKS)) return { no: 'unklar' };
    if (q.offer - q.bid > MAXSPREAD * d) return { no: 'spread' };
    const size = +(Math.floor(risk / d / q.step + 1e-9) * q.step).toFixed(6); if (size < q.min || size <= 0) return { no: 'klein' };
    return { epic: EPIC, direction: s > 0 ? 'BUY' : 'SELL', size, stopLevel: round(entry - s * d), profitLevel: round(entry + s * GOAL * d) };
  }
  /** Schluss um 22 Uhr Amsterdam am Tag des Einstiegs, auch wenn der Dienst erst später wieder läuft. */
  const due = (day, now) => { const t = local(now); return t.day > day || t.m >= CLOSE; };
  /** Ergebnis über alle abgeschlossenen Trades. R ist das Vielfache des Risikos. verdict erst ab NEED Trades. */
  function stats(list) {
    const l = list.filter(t => t.r != null), n = l.length, missing = list.length - n; if (!n) return { n, missing, net: 0, sum: 0, avg: null, band: null, wins: null, verdict: null };
    const avg = mean(l.map(t => t.r)), band = n > 1 ? 1.96 * Math.sqrt(TB.sum(l.map(t => (t.r - avg) ** 2)) / (n - 1) / n) : null;
    return { n, missing, net: TB.sum(l.map(t => t.net || 0)), sum: avg * n, avg, band, wins: l.filter(t => t.r > 0).length / n, verdict: n < NEED ? null : avg - band > 0 ? 'plus' : avg + band < 0 ? 'minus' : 'offen' };
  }
  TB.bot = { EPIC, RISKS, RISK, NEED, OPEN, LAST, CLOSE, STOP, GOAL, MAXSPREAD, LATE, local, base, signal, order, due, stats };
  if (typeof module !== 'undefined') module.exports = TB.bot;
})(typeof window !== 'undefined' ? window : globalThis);
