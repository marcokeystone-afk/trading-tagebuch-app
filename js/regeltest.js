// Regeltest: prüft jede Einstiegsart an alten Kursen. Der zweite Zeitraum bleibt außen vor, bis der erste entschieden ist.
// Dieselbe Datei läuft in der Oberfläche und als eigener Rechenfaden, damit das Programm dabei bedienbar bleibt.
(function (root) {
  'use strict';
  const worker = typeof importScripts === 'function'; // nur im Rechenfaden vorhanden
  if (worker) importScripts('core.js', 'lage.js');
  const TB = root.TB;
  /** Fest gewählt, bevor ein Ergebnis bekannt war. Nicht verschieben, sonst prüft der zweite Zeitraum nichts mehr. */
  const SPLIT = Date.UTC(2025, 11, 22), MIN = 30, KINDS = ['break', 'break-mid', 'zone', 'sweep', 'retest', 'pattern', 'early'];

  /** Kehrwert der Normalverteilung, gerechnet durch Halbieren. */
  function quantile(p) {
    const below = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x > 0 ? 1 - d : d; };
    let lo = -8, hi = 8; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (below(m) < p) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  function part(trades, tests = 1) {
    const r = trades.map(t => t.r), n = r.length; if (!n) return { n };
    const avg = TB.mean(r), sd = n > 1 ? Math.sqrt(TB.sum(r.map(x => (x - avg) ** 2)) / (n - 1)) : 0, z = quantile(1 - 0.025 / tests), t = z + (z ** 3 + z) / (4 * n), e = t * sd / Math.sqrt(n);
    return { n, avg, win: r.filter(x => x > 0).length / n, lo: avg - e, hi: avg + e };
  }
  /** Entscheidet in zwei Schritten. runs: { Markt: { Art: Trades } }
      Schritt 1 wählt am ersten Zeitraum aus: genug Trades und im Schnitt Gewinn. Beim Range-Ausbruch kommt nur der bessere der beiden Stops weiter.
      Schritt 2 prüft nur diese Auswahl am zweiten Zeitraum. Je mehr dort geprüft wird, desto strenger, weil sonst der Zufall Treffer liefert. */
  function judge(runs) {
    const rows = Object.entries(runs).flatMap(([idx, kinds]) => KINDS.filter(k => kinds[k]).map(kind => {
      const first = part(kinds[kind].filter(t => t.entryTs < SPLIT)); return { idx, kind, first, state: first.n < MIN ? 'few' : first.avg > 0 ? 'next' : 'lost' };
    }));
    for (const idx in runs) { const two = rows.filter(r => r.idx === idx && r.kind.startsWith('break') && r.state === 'next').sort((a, b) => b.first.avg - a.first.avg); if (two[1]) two[1].state = 'other'; }
    const next = rows.filter(r => r.state === 'next');
    for (const r of next) {
      r.second = part(runs[r.idx][r.kind].filter(t => t.entryTs >= SPLIT), next.length);
      r.state = r.second.n < MIN ? 'short' : r.second.avg <= 0 ? 'failed' : r.second.lo > 0 ? 'held' : 'open';
    }
    return { rows, tests: next.length };
  }
  /** Rechnet einen Markt Abschnitt für Abschnitt. Nennt auch, welche Tage wirklich Kurse haben. */
  function market(idx) {
    const run = TB.lage.runner(KINDS, 0, idx), info = { from: null, to: null, days: 0, gaps: 0 }; let last = null, day = null;
    return {
      push(bars) {
        for (const [ts, o, h, l, c, v, s] of bars) {
          if (last != null && ts <= last) continue;
          if (last != null && ts - last > 4 * TB.DAY) info.gaps++;
          const d = Math.floor(ts / TB.DAY); if (d !== day) { info.days++; day = d; }
          info.from ??= ts; info.to = last = ts; run.push({ ts, o, h, l, c, v, s });
        }
      },
      trades: run.trades, info,
    };
  }
  TB.regeltest = { SPLIT, MIN, KINDS, quantile, part, judge, market };

  if (worker) {
    const all = {};
    root.onmessage = e => {
      const m = e.data;
      if (m.bars) { (all[m.idx] ||= market(m.idx)).push(m.bars); root.postMessage({ need: true }); return; }
      const r = judge(Object.fromEntries(Object.entries(all).map(([k, x]) => [k, x.trades])));
      root.postMessage({ result: { v: 1, at: Date.now(), app: TB.VERSION, ...r, markets: Object.fromEntries(Object.entries(all).map(([k, x]) => [k, x.info])) } });
    };
  }
  if (typeof module !== 'undefined') module.exports = TB.regeltest;
})(typeof window !== 'undefined' ? window : globalThis);
