// Rechenkern des Trading-Tagebuchs. Reine Funktionen ohne Oberfläche, damit PC, iPhone und Tests dieselben Zahlen liefern.
(function (root) {
  'use strict';
  const NAMES = { GOLD: 'Gold', BTCUSD: 'Bitcoin' }, market = idx => NAMES[idx] || idx; // Anzeigename zum Kürzel von Capital.com
  const DUBAI = 'Asia/Dubai', AMS = 'Europe/Amsterdam', MIN = 60000, DAY = 86400000;

  const DEFAULT_RULES = {
    maxTrades: 5,        // höchste Zahl an Trades pro Tag
    maxLoss: 2000,       // Tagesverlust in USD, ab dem Schluss ist
    maxStops: 2,         // Zahl der Stop-Losses, nach der Schluss ist
    maxRisk: 2000,       // höchstes Risiko pro Trade in USD
    staleMin: 15,        // älterer Stand vom PC: Limit gilt als nicht geprüft
  };

  // ── Zeit ──
  const fmts = {};
  function parts(ts, tz) {
    const f = fmts[tz] || (fmts[tz] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
    const o = {};
    for (const p of f.formatToParts(ts)) o[p.type] = p.value;
    return { day: `${o.year}-${o.month}-${o.day}`, h: +o.hour, m: +o.minute };
  }
  const dayOf = ts => parts(ts, DUBAI).day;
  /** Ortszeit in einer Zeitzone als Zeitpunkt, Sommer- und Winterzeit inklusive. */
  function zoned(day, h, m, tz) {
    const want = Date.parse(`${day}T00:00:00Z`) + (h * 60 + m) * MIN;
    let ts = want;
    for (let i = 0; i < 3; i++) {
      const p = parts(ts, tz);
      const diff = want - (Date.parse(`${p.day}T00:00:00Z`) + (p.h * 60 + p.m) * MIN);
      if (!diff) break;
      ts += diff;
    }
    return ts;
  }
  /** Asia-Range eines Tages: 02:00 bis 06:00 Uhr Amsterdam. */
  const asiaRange = day => ({ start: zoned(day, 2, 0, AMS), end: zoned(day, 6, 0, AMS) });
  // Abschnitte des Tages in Amsterdamer Zeit, für die Hochs und Tiefs in der Marktlage
  const TIMES = { asia: [2, 6], london: [8, 11], us: [13, 16] };
  const session = ts => { const h = parts(ts, AMS).h; return Object.keys(TIMES).find(k => h >= TIMES[k][0] && h < TIMES[k][1]) || null; };
  // Handelszeit je Markt nach den echten Öffnungszeiten der Börsen, jeweils Ortszeit, von Marco am 22.12.2026.
  // DE40: Xetra. Gold: von der Eröffnung in London bis zum Schluss in New York. Was hier fehlt, etwa Bitcoin, hat keine Zeitgrenze.
  const HOURS = { DE40: [[9, 0, 'Europe/Berlin'], [17, 30, 'Europe/Berlin']], GOLD: [[8, 0, 'Europe/London'], [16, 0, 'America/New_York']] };
  /** Handelszeit eines Markts an dem Tag von ts als Zeitpunkte, null am Wochenende. undefined: ohne Zeitgrenze. */
  function hours(ts, idx) {
    if (!HOURS[idx]) return undefined;
    const [open, close] = HOURS[idx], { day } = parts(ts, open[2]);
    return weekday(day) > 4 ? null : { start: zoned(day, ...open), end: zoned(day, ...close) };
  }
  const tradable = (ts, idx) => { const h = hours(ts, idx); return h === undefined || !!h && ts >= h.start && ts < h.end; };
  const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
  const weekday = day => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Montag
  const monday = day => addDays(day, -weekday(day));

  // ── Einstiegsarten, von Marco am 22.12.2026 bestätigt. Bewusst wenige: Sonst lässt sich im Nachhinein jeder Trade begründen. ──
  const ENTRIES = { break: 'Range-Ausbruch', zone: 'Zone', sweep: 'Fehlausbruch', retest: 'Rücktest', pattern: 'Chartmuster', none: 'Keine davon' };
  /** Was der Check je Einstiegsart fragt. */
  const ASK = { break: ['breakout', 'stop'], zone: ['trend', 'zone', 'confirm', 'stop'], sweep: ['sweep', 'confirm', 'stop'], retest: ['retest', 'confirm', 'stop'], pattern: ['neck', 'stop'], none: [] };
  const early = form => /Early$/.test(form || ''); // Schulter-Kopf-Schulter schon an der rechten Schulter, von Marco am 22.12.2026 erlaubt
  const asks = (setup, form) => (setup === 'pattern' && early(form) ? ['shoulder', 'confirm', 'stop'] : ASK[setup] || []);
  const TIMED = ['zone', 'sweep', 'retest']; // nur zu den Handelszeiten von London und New York

  // ── Einzelner Trade ──
  const isOpen = t => t.exitTs == null;
  /** Ergebnis im Verhältnis zum geplanten Risiko. Ohne Stop gibt es kein R. */
  const rOf = t => (t.risk > 0 && t.net != null ? t.net / t.risk : null);

  /** Die einzelnen Positionen eines Trades, siehe gruppe.js. */
  const legs = t => t.legs || [t];

  // ── Regelbrüche ──
  const BREAKS = {
    early: 'Vor Ende der Range',
    tooMany: 'Zu viele Trades am Tag',
    afterStop: 'Weiter trotz Stop-Grenze',
    afterLoss: 'Weiter nach dem Verlustlimit',
    risk: 'Zu viel Risiko',
    away: 'Unterwegs gehandelt',
    offTime: 'Außerhalb der Handelszeit',
    noEntry: 'Keine deiner Einstiegsarten',
    manual: 'Von dir als Regelbruch markiert',
  };
  /** Liefert je Trade-ID die Liste der Brüche. marks: { id: { place, plan, setup } } */
  function findBreaks(trades, rules, marks) {
    const out = {}, byDay = {};
    for (const t of trades) (byDay[dayOf(t.entryTs)] ||= []).push(t);
    for (const day in byDay) {
      const list = byDay[day].sort((a, b) => a.entryTs - b.entryTs), rangeEnd = asiaRange(day).end;
      list.forEach((t, i) => {
        const b = [], m = (marks && marks[t.id]) || {};
        const closed = list.filter(x => x !== t && x.exitTs != null && x.exitTs <= t.entryTs);
        if (m.setup === 'break' && t.entryTs < rangeEnd) b.push('early'); // Nur als Ausbruch zugeordnete Trades warten auf die Range
        if (i >= rules.maxTrades) b.push('tooMany');
        if (closed.filter(x => x.exitReason === 'stop').length >= rules.maxStops) b.push('afterStop');
        if (-list.filter(x => x !== t).flatMap(legs).reduce((s, x) => s + (x.exitTs != null && x.exitTs <= t.entryTs ? x.net || 0 : 0), 0) >= rules.maxLoss) b.push('afterLoss');
        if (t.risk != null && t.risk > rules.maxRisk + 0.5) b.push('risk');
        if (m.place === 'away') b.push('away');
        if (TIMED.includes(m.setup) && !tradable(t.entryTs, t.idx)) b.push('offTime');
        if (m.setup === 'none') b.push('noEntry');
        if (m.plan === 'broken') b.push('manual');
        out[t.id] = b;
      });
    }
    return out;
  }

  // ── Kennzahlen ──
  const sum = a => a.reduce((s, x) => s + x, 0);
  const mean = a => (a.length ? sum(a) / a.length : null);
  // Zweiseitige 95-%-Werte der t-Verteilung; für kleine Mengen deutlich breiter als 1,96.
  function t95(df) {
    const T = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
    return df < 1 ? null : df <= 30 ? T[df - 1] : 1.96 + 2.5 / df;
  }

  /** Größter Rückgang vom höchsten Stand, gerechnet auf abgeschlossene Trades. */
  function drawdown(trades, startBalance, flows) {
    let bal = startBalance, peak = startBalance, max = 0, pct = 0;
    const cash = [...(flows || [])].sort((a, b) => (a.day < b.day ? -1 : 1));
    for (const t of trades) {
      for (const d = cash.length ? dayOf(t.exitTs) : ''; cash.length && cash[0].day <= d;) { const f = cash.shift(); bal += f.amount; peak += f.amount; } // Einzahlungen sind kein Gewinn, Auszahlungen kein Rückgang
      bal += t.net;
      if (bal > peak) peak = bal;
      if (peak - bal > max) max = peak - bal;
      if (peak > 0 && (peak - bal) / peak > pct) pct = (peak - bal) / peak;
    }
    return { abs: max, pct };
  }

  /** Rendite aus aneinandergehängten Tagesrenditen: Ein- und Auszahlungen verfälschen sie nicht. */
  function roi(trades, startBalance, flows) {
    const days = {};
    for (const t of trades) { const d = dayOf(t.exitTs); (days[d] ||= { net: 0, flow: 0 }).net += t.net; }
    for (const f of flows || []) (days[f.day] ||= { net: 0, flow: 0 }).flow += f.amount;
    let bal = startBalance, k = 1;
    for (const d of Object.keys(days).sort()) {
      bal += days[d].flow;               // Buchung zählt ab Tagesbeginn
      if (days[d].net && !(bal > 0)) return null; // Kontostand unbekannt oder null: keine Rendite statt einer falschen
      if (bal > 0) k *= 1 + days[d].net / bal;
      bal += days[d].net;
    }
    return k - 1;
  }

  /** Alle Kennzahlen für abgeschlossene Trades. Was nicht berechenbar ist, bleibt null und wird als fehlend gezeigt. */
  function stats(all, startBalance, flows, rest) {
    const trades = all.filter(t => !isOpen(t) && t.net != null).sort((a, b) => a.exitTs - b.exitTs);
    const wins = trades.filter(t => t.net > 0), losses = trades.filter(t => t.net < 0);
    const rs = trades.map(rOf).filter(r => r != null);
    const gw = sum(wins.map(t => t.net)), gl = -sum(losses.map(t => t.net));
    const avgWin = mean(wins.map(t => t.net)), avgLoss = losses.length ? gl / losses.length : null;
    let streak = 0, worst = 0;
    for (const t of trades) { streak = t.net < 0 ? streak + 1 : 0; worst = Math.max(worst, streak); }
    // Buchungen ohne Trade gehören zum Ergebnis des Kontos, aber nicht zu Trefferquote, R und Durchschnitten
    const loose = rest || [], money = loose.length ? [...trades, ...loose.map(x => ({ exitTs: x.ts, net: x.amount }))].sort((a, b) => a.exitTs - b.exitTs) : trades;
    const dd = drawdown(money, startBalance ?? 0, flows);
    const avgR = mean(rs);
    let ci = null;
    if (rs.length > 1) {
      const sd = Math.sqrt(sum(rs.map(r => (r - avgR) ** 2)) / (rs.length - 1)), e = t95(rs.length - 1) * sd / Math.sqrt(rs.length);
      ci = [avgR - e, avgR + e];
    }
    const ex = trades.filter(t => t.risk > 0 && t.mfe != null && t.mae != null);
    const exWins = ex.filter(t => t.net > 0 && t.mfe > 0);
    const dur = a => mean(a.map(t => (t.exitTs - t.entryTs) / MIN));
    const known = k => { const l = trades.filter(t => t[k] != null); return l.length ? sum(l.map(t => t[k])) : null; }, financing = known('financing'), spread = known('spreadCost');
    return {
      n: trades.length, wins: wins.length, losses: losses.length,
      net: sum(money.map(t => t.net)), loose: sum(loose.map(x => x.amount)), looseTrades: loose.filter(x => !x.cost).length, roi: trades.length && startBalance != null ? roi(money, startBalance, flows) : null,
      winRate: trades.length ? wins.length / trades.length : null,
      avgWin, avgLoss, payoff: avgWin != null && avgLoss ? avgWin / avgLoss : null,
      breakEven: avgWin != null && avgLoss != null ? avgLoss / (avgWin + avgLoss) : null,
      profitFactor: gl > 0 ? gw / gl : null,
      perTrade: mean(trades.map(t => t.net)),
      rCount: rs.length, sumR: rs.length ? sum(rs) : null, avgR, rs, ci,
      ddAbs: dd.abs, ddPct: startBalance > 0 || (flows || []).length ? dd.pct : null, lossStreak: worst,
      avgRisk: mean(trades.filter(t => t.risk > 0).map(t => t.risk)),
      maxRisk: trades.reduce((m, t) => Math.max(m, t.risk || 0), 0) || null,
      mfeR: mean(ex.map(t => t.mfe / t.risk)), maeR: mean(ex.map(t => t.mae / t.risk)),
      capture: exWins.length ? sum(exWins.map(t => t.net)) / sum(exWins.map(t => t.mfe)) : null,
      durWin: dur(wins), durLoss: dur(losses), financing, spread,
    };
  }
  /** Aussagekraft: „wenig“ unter 30 Trades mit R, „offen“ wenn die Spanne die Null enthält, sonst „klar“. */
  function confidence(s) {
    if (!s.ci || s.rCount < 30) return 'few';
    return s.ci[0] > 0 || s.ci[1] < 0 ? 'clear' : 'open';
  }

  function groupBy(trades, key) {
    const g = {};
    for (const t of trades) { if (isOpen(t)) continue; const k = key(t); if (k != null) (g[k] ||= []).push(t); }
    return g;
  }

  // ── Zeiträume ──
  /** Beginn eines Zeitraums als Zeitpunkt. Dieselben Zeiträume wie in der Auswertung von Capital.com: Sie zählen vom jetzigen Moment zurück. */
  function periodFrom(period, now) {
    const days = { d1: 1, d7: 7, d30: 30, d90: 90 }[period];
    return days ? now - days * DAY : period === 'ytd' ? zoned(dayOf(now).slice(0, 5) + '01-01', 0, 0, DUBAI) : -Infinity;
  }

  // ── Tagesstand und Check vor dem Trade ──
  /** counted: am iPhone als „eröffnet“ bestätigte Trades, die der PC noch nicht kennt: [{ risk }] */
  function dayState(trades, day, rules, counted) {
    const list = trades.filter(t => dayOf(t.entryTs) === day), closed = list.filter(t => !isOpen(t)), open = list.filter(isOpen), extra = counted || [];
    const net = sum(list.flatMap(legs).map(t => (isOpen(t) ? 0 : t.net || 0))), stops = closed.filter(t => t.exitReason === 'stop').length;
    const openRisk = sum(open.flatMap(legs).filter(isOpen).map(t => t.risk || 0)) + sum(extra.map(c => c.risk || 0));
    const count = list.length + extra.length;
    let stopReason = null;
    if (stops >= rules.maxStops) stopReason = 'stop';
    else if (-net >= rules.maxLoss) stopReason = 'loss';
    else if (count >= rules.maxTrades) stopReason = 'count';
    const unknown = open.filter(t => legs(t).some(l => (isOpen(l) ? l.risk : l.net) == null)).length + closed.filter(t => t.net == null).length; // Risiko oder Ergebnis fehlt: Das Limit lässt sich nicht sicher prüfen
    return { count, net, stops, openRisk, unknown, left: stopReason ? 0 : rules.maxTrades - count, stopReason,
      budget: Math.max(0, rules.maxLoss + Math.min(0, net) - openRisk) };
  }

  /** Empfehlung nach den eigenen Regeln. input.setup: Schlüssel aus ENTRIES oder null. Antworten mit null sind noch offen. */
  function check(input, ctx) {
    const { now, day, rules, state, syncedTs } = ctx, no = [], open = [], kind = input.setup;
    if (kind === 'none') no.push('noEntry'); else if (!ASK[kind]) open.push('setup');
    if (kind === 'break' && now < asiaRange(day).end) no.push('range');
    if (TIMED.includes(kind) && !tradable(now, input.idx)) no.push('session');
    if (state.stopReason) no.push('limit-' + state.stopReason);
    for (const k of asks(kind, input.form)) if (input[k] === false) no.push(k); else if (input[k] == null) open.push(k);
    if (!(input.risk > 0)) open.push('risk');
    else if (input.risk > rules.maxRisk) no.push('risk');
    else if (!state.stopReason && input.risk > state.budget) no.push('budget');
    if (input.place === 'away') no.push('away'); else if (input.place == null) open.push('place');
    const stale = now - syncedTs > rules.staleMin * MIN;
    const verdict = no.length ? 'no' : open.length ? 'open' : stale || state.unknown ? 'unchecked' : 'ok';
    return { verdict, no, open, stale };
  }

  // ── Export ──
  /** CSV für Excel in deutscher Schreibweise. Texte, die Excel als Formel lesen würde, bekommen ein Hochkomma. */
  function csv(trades, breaks, marks, notes) {
    const num = (v, d = 2) => (v == null ? '' : v.toFixed(d).replace('.', ',')), two = n => String(n).padStart(2, '0'), kurs = v => num(v, v == null || Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? 1 : 2);
    const time = ts => { if (ts == null) return ''; const p = parts(ts, DUBAI); return `${p.day} ${two(p.h)}:${two(p.m)}`; };
    const text = v => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
    const head = ['Markt', 'Richtung', 'Einstieg (Dubai)', 'Ausstieg (Dubai)', 'Kontrakte', 'Positionen', 'Einstiegskurs', 'Stop', 'Ausstiegskurs', 'Ergebnis USD', 'Risiko USD', 'Ergebnis in R', 'Ort', 'Einstiegsart', 'Regelbrüche', 'Schlagwörter', 'Notiz'];
    const rows = [...trades].sort((a, b) => a.entryTs - b.entryTs).map(t => {
      const m = (marks || {})[t.id] || {}, n = (notes || {})[t.id] || {};
      return [text(market(t.idx)), t.dir === 'long' ? 'Long' : 'Short', time(t.entryTs), time(t.exitTs), t.size == null ? '' : String(+t.size.toFixed(4)).replace('.', ','), legs(t).length, kurs(t.entry), kurs(t.stop), kurs(t.exit), num(t.net), num(t.risk), num(rOf(t)),
        { desk: 'Am Desk', away: 'Unterwegs' }[m.place] || '', ENTRIES[m.setup] || '', text((breaks[t.id] || []).map(b => BREAKS[b]).join(', ')), text((n.tags || []).join(', ')), text(n.text)].join(';');
    });
    return [head.join(';'), ...rows].join('\r\n') + '\r\n';
  }

  const VERSION = '0.9.2'; // Gleich in Directory.Build.props und sw.js, ein Test prüft das
  root.TB = root.TB || {};
  Object.assign(root.TB, { VERSION, market, DUBAI, AMS, MIN, DAY, DEFAULT_RULES, BREAKS, ENTRIES, ASK, early, asks, TIMED, TIMES, HOURS, hours, session, tradable, parts, dayOf, zoned, asiaRange, addDays, weekday, monday, isOpen, rOf, findBreaks, stats, drawdown, roi, confidence, groupBy, periodFrom, dayState, check, csv, sum, mean });
  if (typeof module !== 'undefined') module.exports = root.TB;
})(typeof window !== 'undefined' ? window : globalThis);
