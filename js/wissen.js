// Bereich „Video-Ideen“: Transkripte von Videos lesen, Ideen der KI mit dem Wortlaut belegen und an den eigenen Trades nachzählen. Die KI schlägt nur vor, belegen und zählen tut das Programm.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), V = root.TB.verhalten || require('./verhalten.js');
  const MAX = 300000, MIN = 200, PIECE = 200, NEAR = 5, MARKETS = ['DE40', 'GOLD', 'BTCUSD']; // Eigene Annahmen: längstes und kürzestes Transkript in Zeichen, Länge eines Abschnitts (höchstens 20 Sekunden), Umkreis für Zahlen in Abschnitten

  // ── Transkript ──
  const clock = s => s.split(':').reduce((a, x) => a * 60 + +x, 0);
  const at = t => { const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(Math.floor(t % 60)).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
  const UNIT = { stunde: 3600, hour: 3600, minute: 60, sekunde: 1, second: 1 }, PART = '(\\d+)\\s*(stunde|hour|minute|sekunde|second)(?:n|s)?', SAID = new RegExp(`^${PART}(?:,?\\s*(?:und |and )?${PART}){0,2}`, 'i');
  /** YouTube schreibt die Zeit für Vorlesegeräte noch einmal in Worten dazu. Sie fällt nur weg, wenn sie zur Uhrzeit davor passt. */
  function unsaid(s, t) {
    const m = SAID.exec(s); if (!m) return s;
    return [...m[0].matchAll(new RegExp(PART, 'gi'))].reduce((a, [, n, u]) => a + n * UNIT[u.toLowerCase()], 0) === t ? s.slice(m[0].length) : s;
  }
  /** Macht aus eingefügtem Text Abschnitte [{ t, text }]. t ist die Stelle in Sekunden oder null, wenn der Text keine Zeiten nennt. Kennt YouTube, Untertiteldateien und reinen Text. */
  function parse(raw) {
    const out = []; let t = null, cue = false;
    for (let s of String(raw).replace(/\r/g, '\n').split('\n')) {
      s = s.replace(/[\u200b-\u200f\ufeff]/g, '').replace(/\u00a0/g, ' ').trim(); if (!s || /^WEBVTT/.test(s)) continue;
      const c = /^(\d{1,2}(?::\d{2}){1,2})[.,]\d{3}\s*-->/.exec(s); if (c) { t = clock(c[1]); cue = true; if (out.length && /^\d+$/.test(out[out.length - 1].text)) out.pop(); continue; }
      const m = /^\[?(\d{1,2}(?::[0-5]\d){1,2})\]?(?![\d:])\s*/.exec(s);
      if (m && !cue) { t = clock(m[1]); s = s.slice(m[0].length); }
      if (t != null) s = unsaid(s, t).trim();
      s = s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' '); if (!s) continue;
      const last = out[out.length - 1];
      if (last && !(t - last.t > 20) && last.text.length + s.length < PIECE && !/^\d+$/.test(s)) last.text += ' ' + s; else out.push({ t, text: s });
    }
    return out;
  }
  const length = l => l.reduce((a, x) => a + x.text.length, 0), written = l => l.map(x => (x.t == null ? '' : `[${at(x.t)}] `) + x.text).join('\n');
  /** Was an einem Transkript nicht stimmt, in Worten, oder ''. */
  const flaw = l => { const n = length(l); return !n ? 'Das Feld für das Transkript ist leer.' : n < MIN ? 'Das ist zu kurz für ein Transkript. Kopiere den ganzen Text.' : n > MAX ? 'Der Text ist zu lang. Teile ihn in zwei Videos auf.' : ''; };
  /** Kennung eines YouTube-Videos aus einem Link, sonst null. Der Link in der App wird daraus neu gebaut. */
  const video = s => { const m = /^(?:https?:\/\/)?(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|live\/|shorts\/)|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(String(s).trim()); return m ? m[1] : null; };
  const link = (yt, t) => `https://www.youtube.com/watch?v=${yt}${t ? `&t=${Math.floor(t)}s` : ''}`;

  // ── Beleg: Das Zitat muss wörtlich im Transkript stehen, die Zeitstelle ermittelt das Programm ──
  const words = s => String(s).toLowerCase().replace(/['’`]/g, '').match(/[\p{L}\p{N}]+/gu) || [];
  function index(l) { const all = [], from = []; l.forEach((x, i) => { for (const w of words(x.text)) { all.push(w); from.push(i); } }); return { all, from }; }
  function find(ix, quote) {
    const q = words(quote); if (q.length < 5) return null;
    for (let i = 0; i + q.length <= ix.all.length; i++) if (ix.all[i] === q[0] && q.every((w, k) => ix.all[i + k] === w)) return [ix.from[i], ix.from[i + q.length - 1]];
    return null;
  }
  /** Alle Lesarten der Zahlen in einem Transkript: „2.5“ und „2,5“ sind dieselbe, „1,000“ auch tausend. */
  const spoken = s => new Set((s.match(/\d+(?:[.,]\d+)*/g) || []).flatMap(x => [...(/^\d{1,3}(?:[.,]\d{3})+$/.test(x) ? [x.replace(/[.,]/g, '')] : []), x.replace(/[.,](?=.*[.,])/g, '').replace(',', '.')]).map(x => (x.includes('.') ? x.replace(/\.?0+$/, '') : x)));

  // ── Prüfungen an den eigenen Trades: Jede teilt sie in „passt“ (true) und „passt nicht“ (false), null ist unbekannt ──
  const spot = (f, t) => { const k = TB.spotOf(f); return k === 'x' ? null : k !== 'mid' && (k === 'low') === (t.dir === 'long'); };
  const kind = k => (t, c) => { const s = (c.marks[t.id] || {}).setup; return !s ? null : s === k; };
  const OPEN = 30; // Minuten nach der Eröffnung der US-Börsen um 9:30 Uhr New York
  const CHECKS = {
    trend: { yes: 'mit dem Trend', no: 'gegen den Trend oder Trend uneinig', test: (t, c, f) => (f ? TB.trendOf(f, t.dir) === 'with' : null) },
    rand: { yes: 'Long unten oder Short oben in der 4-Stunden-Spanne', no: 'an anderer Stelle der Spanne', test: (t, c, f) => spot(f, t) },
    zone: { yes: 'an einer Zone eingestiegen', no: 'nicht an einer Zone', test: (t, c, f) => { const k = TB.seenOf(f); return k === 'x' ? null : k !== 'none'; } },
    frisch: { yes: 'Zone vorher höchstens einmal getestet', no: 'Zone schon zweimal oder öfter getestet', test: (t, c, f) => { const k = TB.seenOf(f); return k === 'x' || k === 'none' ? null : k !== 'c'; } },
    ausbruch: { yes: 'Range-Ausbruch', no: 'andere Einstiegsart', test: kind('break') },
    ruecktest: { yes: 'Rücktest', no: 'andere Einstiegsart', test: kind('retest') },
    fehlausbruch: { yes: 'Fehlausbruch', no: 'andere Einstiegsart', test: kind('sweep') },
    nachstop: { yes: 'nach einem Stop-Loss am selben Tag', no: 'alle anderen', test: (t, c) => c.list.some(x => x !== t && x.exitReason === 'stop' && x.exitTs != null && x.exitTs <= t.entryTs && TB.dayOf(x.exitTs) === TB.dayOf(t.entryTs)) },
    usstart: { yes: `Einstieg in den ersten ${OPEN} Minuten nach US-Börsenstart`, no: 'andere Zeiten', test: t => { const d = TB.parts(t.entryTs, 'America/New_York').day, s = TB.zoned(d, 9, 30, 'America/New_York'); return TB.weekday(d) < 5 && t.entryTs >= s && t.entryTs < s + OPEN * TB.MIN; } },
    stopweit: { yes: 'Stop weiter weg gesetzt oder entfernt', no: 'andere mit Stop', test: t => { const w = TB.stopWay(t); return w === 'none' ? null : w === 'wide'; } },
    teilgewinn: { exit: 'part' }, einstand: { exit: 'be' },
  };
  const R = v => `${v < 0 && Math.round(-v * 100) ? '−' : ''}${Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} R`, group = l => `${l.length} ${l.length === 1 ? 'Trade' : 'Trades'}${l.length ? `, im Schnitt ${R(TB.mean(l.map(t => t.net)))}` : ''}`;
  const SAY = { dafuer: 'Deine Trades sprechen deutlich dafür', eher: 'Hinweis dafür, noch nicht sicher', dagegen: 'Deine Trades sprechen deutlich dagegen', kaum: 'Hinweis dagegen, noch nicht sicher', offen: 'Noch kein Unterschied erkennbar', wenig: 'Noch zu wenige Trades', ohne: 'Lässt sich noch nicht nachzählen' };
  const verdict = (d, level, better) => (level === 'offen' ? 'offen' : (d > 0) === better ? (level === 'klar' ? 'dafuer' : 'eher') : level === 'klar' ? 'dagegen' : 'kaum');
  /** Zählt eine Idee an den Trades seit dem 22.12.2026 nach: { state, text }. x: { marks, factsOf, exits }, exits sind die Vergleiche der Ausstiege je Trade. Verglichen wird in R, damit große Positionen nicht mehr zählen. */
  function count(idea, trades, x) {
    const k = CHECKS[idea.check], where = idea.market === 'alle' ? '' : ` Nur ${TB.market(idea.market)}.`; if (!k) return { state: 'ohne', text: 'Das Tagebuch hält dafür noch nichts Passendes fest.' };
    const list = trades.filter(t => t.entryTs >= TB.FRESH && !TB.isOpen(t) && t.net != null), mine = list.filter(t => idea.market === 'alle' || t.idx === idea.market);
    if (k.exit) {
      const A = TB.ausstieg, s = A ? A.summary(mine.map(t => x.exits[t.id])) : { n: 0, rows: [] }, r = s.rows.find(y => y.k === k.exit), name = A ? A.NAMES[k.exit] : '';
      if (!r) return { state: 'wenig', text: `Noch kein Trade nachgerechnet.${where}` };
      const text = `Nachgerechnet an ${s.n} ${s.n === 1 ? 'Trade' : 'Trades'}: „${name}“ im Schnitt ${R(r.mean)}, wie gehandelt ${R(s.rows[0].mean)}.${where}`;
      return r.level === 'wenig' ? { state: 'wenig', text: `${text} Ein Urteil gibt es ab ${A.MIN_N} Trades.` } : { state: verdict(r.d, r.level, idea.better), text };
    }
    const c = { marks: x.marks || {}, list }, yes = [], no = [];
    for (const t of mine) { const r = TB.rOf(t), hit = r == null ? null : k.test(t, c, x.factsOf(t)); if (hit != null) (hit ? yes : no).push({ net: r }); }
    const text = `${k.yes[0].toUpperCase()}${k.yes.slice(1)}: ${group(yes)}. ${k.no[0].toUpperCase()}${k.no.slice(1)}: ${group(no)}.${where}`;
    if (yes.length < V.MIN_N || no.length < V.MIN_N) return { state: 'wenig', text: `${text} Verglichen wird ab je ${V.MIN_N} Trades.` };
    const d = V.compare(yes, no); return { state: verdict(d.d, d.level, idea.better), text: `${text} Mögliche Spanne des Unterschieds ${R(d.lo)} bis ${R(d.hi)}.` };
  }

  // ── Ideen ──
  /** Was an die KI geht. ideas sind die bekannten Ideen, damit sie Wiederholungen erkennt. */
  const ask = (title, l, ideas) => ({ titel: title, bekannt: ideas.map(i => ({ id: i.id, titel: i.title, regel: i.rule })), transkript: written(l) });
  const text = s => typeof s === 'string' && !!s.trim();
  /** Prüft die Antwort der KI zu einem Video. Eine Idee zählt nur, wenn ihr Zitat wörtlich vorkommt und jede Zahl in der Nähe des Zitats gesagt wird.
      Gibt { ideas, added, again, dropped } zurück; ideas ist die ganze neue Liste. */
  function merge(ideas, answer, id, l, now) {
    const got = answer && Array.isArray(answer.ideas) ? answer.ideas : [], ix = index(l), out = ideas.map(i => ({ ...i, src: i.src.filter(s => s.m !== id) })); let added = 0, again = 0, dropped = 0;
    got.forEach((x, n) => {
      const hit = x && find(ix, x.quote), old = x && out.find(i => i.id === x.same);
      const have = hit && spoken(l.slice(Math.max(0, hit[0] - NEAR), hit[1] + NEAR + 1).map(y => y.text).join(' ')), numbers = x ? V.numbers([x.title, x.claim, x.rule].join(' ')).map(v => v.replace(',', '.')) : [];
      if (!hit || ![x.title, x.claim, x.rule].every(text) || !(x.check === 'keine' || CHECKS[x.check]) || !(x.market === 'alle' || MARKETS.includes(x.market)) || !numbers.every(v => have.has(v))) { dropped++; return; }
      const src = { m: id, t: l[hit[0]].t, q: x.quote.trim() };
      if (old) { if (!old.src.some(s => s.m === id)) { old.src.push(src); again++; } return; }
      out.push({ id: `${id}-${now.toString(36)}-${n}`, title: x.title.trim(), claim: x.claim.trim(), rule: x.rule.trim(), market: x.market, check: x.check, better: x.better !== false, at: now, src: [src] }); added++;
    });
    return { ideas: out.filter(i => i.src.length), added, again, dropped };
  }
  /** Nimmt ein Video heraus. Ideen, die nur daraus stammen, verschwinden mit. */
  const without = (ideas, id) => ideas.map(i => ({ ...i, src: i.src.filter(s => s.m !== id) })).filter(i => i.src.length);

  /** Ideen als Fakten für Fragen an den Assistenten. */
  const facts = (know, state, counted) => know.ideas.filter(i => state(i) !== 'drop').slice(-30).map((i, n) => ({ id: `idee_${n + 1}`, label: `Idee aus „${(know.items.find(m => m.id === i.src[0].m) || {}).title || 'Video'}“`, level: 'quelle', text: `${i.title}. ${i.claim} Als Regel: ${i.rule} Nachgezählt: ${SAY[counted(i).state]}. ${counted(i).text}` }));

  TB.wissen = { parse, written, length, flaw, video, link, at, CHECKS, SAY, count, ask, merge, without, facts, MAX };
  if (typeof module !== 'undefined') module.exports = TB.wissen;
})(typeof window !== 'undefined' ? window : globalThis);
