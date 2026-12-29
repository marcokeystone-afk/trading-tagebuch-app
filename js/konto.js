// Echte Daten aus dem Konto. Bietet der Oberfläche dasselbe wie sample.js, aber ohne etwas zu erfinden: Was fehlt, bleibt null.
(function (root) {
  'use strict';
  const TB = root.TB, STEP = 5 * TB.MIN, H1 = 60 * TB.MIN, MARKETS = ['DE40', 'GOLD', 'BTCUSD'], LAGE_DAYS = 25;
  const unpack = l => l.map(([ts, o, h, l2, c, v]) => ({ ts, o, h, l: l2, c, v })), pack = b => [b.ts, b.o, b.h, b.l, b.c, b.v];

  /** Fasst ältere Kerzen zu Stunden zusammen. Für Trend und Zonen genügt das, für den Kurschart nicht. */
  function thin(list, fineFrom) {
    const out = []; let a = null;
    for (const b of list) {
      if (b.ts >= fineFrom) { if (a) { out.push(a); a = null; } out.push(b); continue; }
      const ts = Math.floor(b.ts / H1) * H1;
      if (a && a.ts === ts) { a.h = Math.max(a.h, b.h); a.l = Math.min(a.l, b.l); a.c = b.c; a.v += b.v; } else { if (a) out.push(a); a = { ...b, ts }; }
    }
    if (a) out.push(a);
    return out;
  }

  /** Ordnet jedem bestätigten Check höchstens einen Trade zu: gleicher Markt, gleiche Richtung, höchstens eine halbe Stunde auseinander. */
  function match(checks, trades) {
    const free = new Set(trades), hit = {};
    for (const c of [...checks].sort((a, b) => a.ts - b.ts)) {
      const t = [...free].filter(t => t.idx === c.idx && t.dir === c.dir && Math.abs(t.entryTs - c.ts) <= 30 * TB.MIN).sort((a, b) => Math.abs(a.entryTs - c.ts) - Math.abs(b.entryTs - c.ts))[0];
      if (t) { free.delete(t); hit[c.id] = t; }
    }
    return hit;
  }

  function create() {
    const me = { trades: [], view: null, flows: [], rest: [], notes: [], spread: {}, account: {}, synced: 0, fine: 0, control: null, history: {}, test: null, insight: null, reports: {}, wissen: null, facts: {}, exits: {}, earlier: null, calendar: null, MARKETS, STEP };
    let bars = {}, wide = {}, extra = [], charts = [];
    /** Übernimmt einen Stand. Ohne Kurse bleiben die bisherigen stehen. */
    me.take = s => {
      me.rawFlows = s.flows || []; me.nexus = Array.isArray(s.nexus) ? s.nexus : [];
      Object.assign(me, { trades: s.trades, notes: s.notes || [], spread: s.spread || {}, account: s.account || {}, synced: s.synced, control: s.control || null, rest: ((s.control && s.control.rest) || []).map(([ts, cost, amount]) => ({ ts, cost: !!cost, amount })), history: s.history || {}, test: s.test || null, insight: s.insight || null, reports: s.reports || {}, wissen: s.wissen || null, facts: s.facts || {}, exits: s.exits || {}, earlier: s.earlier || null, calendar: s.calendar || null, unterwegs: !!s.unterwegs, flows: (s.flows || []).map(f => ({ ts: f.ts, day: TB.dayOf(f.ts), amount: f.amount })) });
      if (s.bars) { bars = Object.fromEntries(Object.entries(s.bars).map(([k, l]) => [k, unpack(l)])); me.fine = s.fine || 0; }
      if (s.wide) wide = Object.fromEntries(Object.entries(s.wide).map(([k, w]) => [k, { h4: unpack(w.h4), d: unpack(w.d) }]));
      if (s.charts) charts = s.charts.map(c => ({ ...c, bars: unpack(c.bars) }));
      me.show(s.trades);
    };
    /** Die Trades, wie sie gezeigt werden: mehrere Positionen können einer sein. Der Anfangsstand rechnet nur mit abgeschlossenen. */
    me.show = trades => {
      me.view = trades;
      const net = TB.sum(trades.map(t => t.net || 0)) + TB.sum(me.flows.map(f => f.amount)) + TB.sum(me.rest.map(x => x.amount));
      me.start = me.account.cash == null ? null : me.account.cash - net;
    };
    me.addBars = k => { extra = [...extra.filter(x => x.epic !== k.epic).slice(-6), { ...k, bars: unpack(k.bars) }]; };
    /** Kerzen eines Zeitraums oder null, wenn sie hier nicht vorliegen. fine verlangt durchgehend 5-Minuten-Kerzen. */
    me.candles = (idx, from, to, fine) => {
      const l = bars[idx];
      if (l && l.length && (fine ? from >= me.fine && l[0].ts <= from : l[0].ts <= from + 4 * TB.DAY)) return l.filter(b => b.ts >= from && b.ts < to);
      const x = [...extra, ...charts].find(e => e.epic === idx && e.from <= from && e.to >= to);
      return x ? x.bars.filter(b => b.ts >= from && b.ts < to) : null;
    };
    /** Reichen die Kerzen über den Einstieg hinaus? Erst dann ist die letzte Kerze davor sicher fertig. */
    me.past = (idx, ts) => { const l = bars[idx]; return !!l && l.length > 0 && l[0].ts <= me.lageFrom(ts) + 4 * TB.DAY && l[l.length - 1].ts > ts - STEP; };
    /** Ältere 4-Stunden- und Tageskerzen. Auf dem iPhone fehlen sie, dort kommt die fertige Marktlage vom PC. */
    me.wide = idx => wide[idx] || {};
    /** Was die Marktlage zum Zeitpunkt ts braucht. */
    me.lageFrom = ts => ts - LAGE_DAYS * TB.DAY;
    /** Zeitraum im Kurschart eines Trades. */
    me.window = (t, now) => { const asia = TB.asiaRange(TB.dayOf(t.entryTs)); return { asia, from: Math.min(asia.start, t.entryTs - 3 * H1), to: Math.min(now, (t.exitTs || now) + 90 * TB.MIN) }; };
    /** Zonen und Vortag eines Trades, wenn der PC sie mitgeschickt hat. */
    me.savedLage = (idx, ts) => (charts.find(c => c.epic === idx && c.ts === ts) || {}).lage || null;
    /** Kurscharts abgeschlossener Trades, für die das iPhone selbst keine feinen Kurse mehr hat. */
    const chartsFor = (now, fine, lageOf) => (me.view || me.trades).filter(t => t.exitTs != null).flatMap(t => {
      const { from, to } = me.window(t, now), l = from < fine && me.candles(t.idx, from, to, true);
      return l && l.length ? [{ epic: t.idx, ts: t.entryTs, from, to, bars: l.map(pack), lage: lageOf ? lageOf(t) : null }] : [];
    });
    me.pack = (now, lageOf) => {
      const fine = TB.zoned(TB.addDays(TB.dayOf(now), -4), 0, 0, TB.DUBAI);
      return { v: 1, account: me.account, synced: me.synced, notes: me.notes, trades: me.trades, spread: me.spread, flows: me.rawFlows, nexus: me.nexus.slice(-1000), control: me.control && { from: me.control.from, rest: me.control.rest }, fine, charts: chartsFor(now, fine, lageOf),
        bars: Object.fromEntries(Object.entries(bars).map(([k, l]) => [k, thin(l.filter(b => b.ts >= (MARKETS.includes(k) ? me.lageFrom(now) - 2 * TB.DAY : fine)), fine).map(pack)])) };
    };
    return me;
  }
  /** Was an einem Stand nicht stimmt, in Worten, oder null. Fehlende Angaben wie Stop oder Ergebnis sind kein Fehler. */
  function flaw(s) {
    if (!s || !Array.isArray(s.trades)) return 'die Liste der Trades';
    if (!Number.isFinite(s.synced)) return 'der Zeitpunkt des Stands';
    const bad = s.trades.filter(t => !(typeof t.id === 'string' && /^[\w-]{1,60}$/.test(t.id) && typeof t.idx === 'string' && Number.isFinite(t.entryTs) && Number.isFinite(t.entry))).length;
    return bad ? `${bad} von ${s.trades.length} Trades` : null;
  }
  const valid = s => !flaw(s);

  TB.konto = { MARKETS, STEP, create, match, thin, valid, flaw };
  if (typeof module !== 'undefined') module.exports = TB.konto;
})(typeof window !== 'undefined' ? window : globalThis);
