// Bereich „Videos“: Transkripte lesen, die Urteile der KI mit dem Wortlaut belegen, Übernommenes im Check anzeigen und an den eigenen Trades nachzählen. Die KI urteilt, belegen, prüfen und zählen tut das Programm.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), V = root.TB.verhalten || require('./verhalten.js');
  const MAX = 300000, MIN = 200, PIECE = 200, NEAR = 8, LIKE = .8, MARKETS = ['DE40', 'GOLD', 'BTCUSD']; // Eigene Annahmen: längstes und kürzestes Transkript in Zeichen, Länge eines Abschnitts (höchstens 20 Sekunden), Umkreis für Zahlen in Abschnitten, Anteil der Wörter, die ein Zitat mindestens treffen muss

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

  // ── Beleg: Das Zitat muss im Transkript stehen. Stelle und Wortlaut nimmt das Programm von dort, nie von der KI ──
  const words = s => String(s).toLowerCase().replace(/['’`]/g, '').match(/[\p{L}\p{N}]+/gu) || [];
  function index(l) { const all = [], from = [], raw = [], own = []; l.forEach((x, i) => { for (const r of x.text.split(' ')) { for (const w of words(r)) { all.push(w); from.push(i); own.push(raw.length); } raw.push(r); } }); return { all, from, raw, own }; }
  /** Längste gemeinsame Wortfolge von q und dem Text ab i: { n, first, last }. */
  function common(all, i, end, q) {
    const w = all.slice(i, end), g = Array.from({ length: q.length + 1 }, () => new Uint16Array(w.length + 1));
    for (let a = q.length - 1; a >= 0; a--) for (let b = w.length - 1; b >= 0; b--) g[a][b] = q[a] === w[b] ? g[a + 1][b + 1] + 1 : Math.max(g[a + 1][b], g[a][b + 1]);
    let a = 0, b = 0, first = -1, last = -1; while (a < q.length && b < w.length) if (q[a] === w[b] && g[a][b] === g[a + 1][b + 1] + 1) { if (first < 0) first = b; last = b; a++; b++; } else if (g[a + 1][b] >= g[a][b + 1]) a++; else b++;
    return { n: g[0][0], first: i + first, last: i + last };
  }
  /** Sucht ein Zitat. Die KI verbessert manchmal Hörfehler, deshalb genügt es, wenn fast alle Wörter in dieser Reihenfolge dicht beieinander stehen. Gibt { from, to, text } mit den Abschnitten und dem echten Wortlaut oder null. */
  function find(ix, quote) {
    const q = words(quote), { all } = ix, size = q.length + 4; if (q.length < 5) return null;
    const need = new Map(), have = new Map(), tops = []; for (const w of q) need.set(w, (need.get(w) || 0) + 1); let n = 0;
    for (let i = 0; i < all.length; i++) {
      const w = all[i], h = (have.get(w) || 0) + 1; have.set(w, h); if (h <= (need.get(w) || 0)) n++;
      if (i >= size) { const o = all[i - size], x = have.get(o); have.set(o, x - 1); if (x <= (need.get(o) || 0)) n--; }
      if (n >= q.length * LIKE) tops.push([n, Math.max(0, i - size + 1), i + 1]);
    }
    let best = null; for (const [, i, end] of tops.sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 40)) { const c = common(all, i, end, q); if (!best || c.n > best.n) best = c; }
    return best && best.n >= 5 && best.n >= q.length * LIKE ? { from: ix.from[best.first], to: ix.from[best.last], text: ix.raw.slice(ix.own[best.first], ix.own[best.last] + 1).join(' ') } : null;
  }
  const COUNT = {}; ['zero null', 'one eins ein eine einem einen', 'two zwei twice zweimal', 'three drei dreimal', 'four vier', 'five fünf', 'six sechs', 'seven sieben', 'eight acht', 'nine neun', 'ten zehn', 'eleven elf', 'twelve zwölf', 'thirteen dreizehn', 'fourteen vierzehn', 'fifteen fünfzehn', 'sixteen sechzehn', 'seventeen siebzehn', 'eighteen achtzehn', 'nineteen neunzehn'].forEach((l, n) => { for (const w of l.split(' ')) COUNT[w] = n; });
  ['twenty zwanzig', 'thirty dreißig', 'forty vierzig', 'fifty fünfzig', 'sixty sechzig', 'seventy siebzig', 'eighty achtzig', 'ninety neunzig', 'hundred hundert'].forEach((l, n) => { for (const w of l.split(' ')) COUNT[w] = n * 10 + 20; });
  /** Als Wort gesprochene Zahlen bis hundert, auch „twenty five“. */
  const told = s => words(s).flatMap((w, i, l) => { const a = COUNT[w], b = COUNT[l[i + 1]]; return a == null ? [] : a >= 20 && a < 100 && b > 0 && b < 10 ? [String(a), String(a + b)] : [String(a)]; });
  /** Alle Lesarten der Zahlen in einem Transkript: „2.5“ und „2,5“ sind dieselbe, „1,000“ auch tausend. */
  const spoken = s => new Set((s.match(/\d+(?:[.,]\d+)*/g) || []).flatMap(x => [...(/^\d{1,3}(?:[.,]\d{3})+$/.test(x) ? [x.replace(/[.,]/g, '')] : []), x.replace(/[.,](?=.*[.,])/g, '').replace(',', '.')]).map(x => (x.includes('.') ? x.replace(/\.?0+$/, '') : x)));

  // ── Prüfungen an den eigenen Trades: Jede teilt sie in „passt“ (true) und „passt nicht“ (false), null ist unbekannt ──
  const spot = (f, t) => { const k = TB.spotOf(f); return k === 'x' ? null : k !== 'mid' && (k === 'low') === (t.dir === 'long'); };
  const kind = k => (t, c) => { const s = (c.marks[t.id] || {}).setup; return !s ? null : s === k; };
  const OPEN = 30; // Minuten nach der Eröffnung der US-Börsen um 9:30 Uhr New York
  const usOpen = ts => { const d = TB.parts(ts, 'America/New_York').day, s = TB.zoned(d, 9, 30, 'America/New_York'); return TB.weekday(d) < 5 && ts >= s && ts < s + OPEN * TB.MIN; };
  const CHECKS = {
    trend: { yes: 'mit dem Trend', no: 'gegen den Trend oder Trend uneinig', test: (t, c, f) => (f ? TB.trendOf(f, t.dir) === 'with' : null) },
    rand: { yes: 'Long unten oder Short oben in der 4-Stunden-Spanne', no: 'an anderer Stelle der Spanne', test: (t, c, f) => spot(f, t) },
    zone: { yes: 'an einer Zone eingestiegen', no: 'nicht an einer Zone', test: (t, c, f) => { const k = TB.seenOf(f); return k === 'x' ? null : k !== 'none'; } },
    frisch: { yes: 'Zone vorher höchstens einmal getestet', no: 'Zone schon zweimal oder öfter getestet', test: (t, c, f) => { const k = TB.seenOf(f); return k === 'x' || k === 'none' ? null : k !== 'c'; } },
    ausbruch: { yes: 'Range-Ausbruch', no: 'andere Einstiegsart', test: kind('break') },
    ruecktest: { yes: 'Rücktest', no: 'andere Einstiegsart', test: kind('retest') },
    fehlausbruch: { yes: 'Fehlausbruch', no: 'andere Einstiegsart', test: kind('sweep') },
    nachstop: { yes: 'nach einem Stop-Loss am selben Tag', no: 'alle anderen', test: (t, c) => c.list.some(x => x !== t && x.exitReason === 'stop' && x.exitTs != null && x.exitTs <= t.entryTs && TB.dayOf(x.exitTs) === TB.dayOf(t.entryTs)) },
    usstart: { yes: `Einstieg in den ersten ${OPEN} Minuten nach US-Börsenstart`, no: 'andere Zeiten', test: t => usOpen(t.entryTs) },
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

  // ── Was sich übernehmen lässt: Hinweise im Check. Sie sperren nichts ──
  /** say: Was der Knopf verspricht. warn bekommt { dir, now, stops, trend, zone, spot } und gibt den Hinweis, '' wenn alles passt, null wenn die Kurse dafür fehlen. ask fragt ihn dann selbst. */
  const HINTS = {
    zone: { say: 'Der Check warnt dich, wenn deine Zone schon zweimal getestet wurde.', ask: 'Wurde die Zone schon zweimal getestet?', warn: x => (x.zone === undefined ? null : x.zone && x.zone.seen > 1 ? `Diese Zone wurde schon ${x.zone.seen}-mal getestet` : '') },
    mitte: { say: 'Der Check warnt dich, wenn der Kurs im mittleren Drittel der 4-Stunden-Spanne steht.', ask: 'Steht der Kurs in der Mitte der 4-Stunden-Spanne?', warn: x => (x.spot == null ? null : TB.spotOf(x) === 'mid' ? 'Der Kurs steht in der Mitte der 4-Stunden-Spanne' : '') },
    rand: { say: 'Der Check warnt dich, wenn du oben in der 4-Stunden-Spanne kaufst oder unten verkaufst.', ask: 'Kaufst du oben oder verkaufst du unten in der 4-Stunden-Spanne?', warn: x => (x.spot == null ? null : TB.spotOf(x) === (x.dir === 'long' ? 'high' : 'low') ? `Du ${x.dir === 'long' ? 'kaufst oben' : 'verkaufst unten'} in der 4-Stunden-Spanne` : '') },
    trend: { say: 'Der Check warnt dich, wenn 1 Stunde und 4 Stunden nicht in deine Richtung zeigen.', ask: 'Zeigen 1 Stunde und 4 Stunden in deine Richtung?', warn: x => (!x.trend ? null : TB.trendOf(x.trend, x.dir) === 'with' ? '' : '1 Stunde und 4 Stunden zeigen nicht beide in deine Richtung') },
    nachstop: { say: 'Der Check erinnert dich daran, wenn du heute schon einen Stop-Loss hattest.', ask: '', warn: x => (x.stops > 0 ? 'Du hattest heute schon einen Stop-Loss' : '') },
    usstart: { say: `Der Check warnt dich in den ersten ${OPEN} Minuten nach der US-Eröffnung.`, ask: '', warn: x => (usOpen(x.now) ? `Die US-Börsen haben vor weniger als ${OPEN} Minuten eröffnet` : '') },
  };
  /** Unter welchem Namen eine Übernahme gespeichert ist. Gleiche Hinweise aus zwei Videos sind einer, eigene Sätze gehören zu ihrem Punkt. */
  const key = p => (p.do === 'satz' ? p.id : HINTS[p.do] ? `hint-${p.do}-${p.market}` : null);
  const offer = p => (p.do === 'satz' ? `Der Check erinnert dich daran: „${p.note}“` : (HINTS[p.do] || { say: '' }).say + (HINTS[p.do] && p.market !== 'alle' ? ` Nur bei ${TB.market(p.market)}.` : ''));
  const pointsOf = know => know.items.flatMap(m => (m.points || []).map(p => ({ p, m })));
  /** Alles Übernommene: [{ key, do, market, note, from }], from ist der Titel des ersten Videos, das es noch gibt. */
  function active(know, state) {
    const all = pointsOf(know), out = all.filter(({ p }) => p.do === 'satz' && state[p.id] === 'on').map(({ p, m }) => ({ key: p.id, do: 'satz', market: p.market, note: p.note, from: m.title }));
    for (const k in state) { const x = /^hint-(\w+)-(\w+)$/.exec(k); if (x && state[k] === 'on' && HINTS[x[1]]) out.push({ key: k, do: x[1], market: x[2], note: '', from: (all.find(({ p }) => key(p) === k) || { m: { title: '' } }).m.title }); }
    return out;
  }
  /** Hinweise für den Check im Markt idx: [{ text, from, open }]. open heißt, das Gerät kann es gerade nicht selbst prüfen. */
  const hints = (list, idx, x) => list.filter(a => a.market === 'alle' || a.market === idx).map(a => { const h = HINTS[a.do], w = h ? h.warn(x) : a.note; return { text: w ?? h.ask, from: a.from, open: w === null }; }).filter(h => h.text);

  // ── Auswertung eines Videos ──
  const GROUPS = { lohnt: 'Lohnt sich für dich', offen: 'Zähle ich für dich mit', schon: 'Hast du schon', nicht: 'Nichts für dich' };
  /** Was das Programm über seinen Handel weiß, als Sätze für die KI. x: { rules, trades, marks, factsOf, exits, test, active } */
  function about(x) {
    const usd = v => `${Math.round(v).toLocaleString('de-DE')} $`, r = x.rules, out = [`Seine Grenzen, von ihm selbst gewählt: höchstens ${r.maxTrades} Trades am Tag, Schluss nach ${r.maxStops} Stop-Losses oder ${usd(r.maxLoss)} Verlust am Tag, höchstens ${usd(r.maxRisk)} Risiko je Trade.`];
    const T = { held: 'im zweiten Zeitraum bestätigt', open: 'in beiden Zeiträumen im Plus, aber nicht sicher', failed: 'im zweiten Zeitraum durchgefallen', short: 'zu wenige Fälle im zweiten Zeitraum', lost: 'schon im ersten Zeitraum im Minus', few: 'zu wenige Fälle', other: 'der andere Stop war besser' }, NAME = { ...TB.ENTRIES, 'break-mid': 'Range-Ausbruch mit Stop in der Mitte', early: 'früher Einstieg an der rechten Schulter' };
    for (const y of x.test ? x.test.rows : []) if (NAME[y.kind] && T[y.state]) out.push(`Regeltest an alten Kursen, ${TB.market(y.idx)}, ${NAME[y.kind]}: ${T[y.state]}${y.first.avg == null ? '' : `, im Schnitt ${R(y.first.avg)}${y.second && y.second.avg != null ? `, danach ${R(y.second.avg)}` : ''}`}.`);
    for (const k in CHECKS) { const c = count({ check: k, market: 'alle', better: true }, x.trades, x); out.push(`An seinen Trades gezählt (${k}): ${c.text}${c.state === 'wenig' ? ' Noch zu wenige für ein Urteil.' : ''}`); }
    for (const a of x.active) out.push(`Schon aus Videos übernommen: ${offer({ ...a, id: a.key })}`);
    return out;
  }
  const ask = (title, l, facts) => ({ titel: title, ueber_ihn: facts, transkript: written(l) });
  const text = s => typeof s === 'string' && !!s.trim(), FRAME = /\b(?:1|4|5|15|30)[- ](?:Stunden?|Minuten?)(?![a-zäöü])/g, figures = s => V.numbers(s.replace(FRAME, '')).map(v => v.replace(',', '.'));
  /** Prüft das Urteil der KI. Ein Punkt zählt nur mit einem Zitat, das im Transkript steht. Nennt er eine Zahl, die weder dort noch in facts vorkommt, wird das vermerkt.
      keep sind schon übernommene eigene Sätze dieses Videos, sie bleiben stehen. Gibt { title, sum, points, dropped }. */
  function judge(answer, id, l, facts, keep, now) {
    const got = answer && Array.isArray(answer.points) ? answer.points : [], ix = index(l), full = l.map(x => x.text).join(' '), known = new Set([...spoken(facts.join(' ').replace(/(\d)\.(\d{3})/g, '$1$2')), '15', '5']), points = [...keep]; let dropped = 0;
    got.forEach((x, n) => {
      const hit = x && find(ix, x.quote || '');
      if (!hit || ![x.title, x.claim, x.reason].every(text) || !GROUPS[x.group] || !(x.check === 'keine' || CHECKS[x.check]) || !(x.market === 'alle' || MARKETS.includes(x.market)) || !(x.action === 'keine' || x.action === 'satz' || HINTS[x.action]) || (x.action === 'satz' && !text(x.note))) { dropped++; return; }
      const near = l.slice(Math.max(0, hit.from - NEAR), hit.to + NEAR + 1).map(y => y.text).join(' '), have = new Set([...spoken(near), ...told(near)]), ok = (s, more) => figures(s).every(v => have.has(v) || (more && more.has(v)));
      if (x.action === 'satz' && !ok(x.note)) { dropped++; return; }
      const group = (x.group === 'lohnt' && x.action === 'keine') || (x.group === 'offen' && x.check === 'keine') ? 'nicht' : x.group;
      if (keep.some(k => k.note && k.note === (x.note || '').trim())) return;
      points.push({ id: `${id}-${now.toString(36)}-${n}`, title: x.title.trim(), group, claim: x.claim.trim(), reason: x.reason.trim(), q: hit.text, t: l[hit.from].t, market: x.market, check: x.check, better: x.better !== false, do: group === 'lohnt' || group === 'offen' ? x.action : 'keine', note: x.action === 'satz' ? x.note.trim() : '', loose: !ok(`${x.title} ${x.claim}`) || !ok(x.reason, known) });
    });
    const all = new Set([...known, ...spoken(full), ...told(full)]), sum = answer && text(answer.summary) && figures(answer.summary).every(v => all.has(v)) ? answer.summary.trim() : '';
    return { title: answer && text(answer.title) ? answer.title.trim().slice(0, 80) : '', sum, points, dropped };
  }

  /** Punkte als Fakten für Fragen an den Assistenten. */
  const facts = (know, state, counted) => pointsOf(know).slice(-30).map(({ p, m }, n) => ({ id: `idee_${n + 1}`, label: `Aus dem Video „${m.title}“`, level: 'quelle', text: `${p.title}. ${p.claim} Urteil: ${GROUPS[p.group]}. ${p.reason}${key(p) && state[key(p)] === 'on' ? ` Übernommen: ${offer(p)}` : ''}${p.check === 'keine' ? '' : ` Nachgezählt: ${SAY[counted(p).state]}. ${counted(p).text}`}` }));

  TB.wissen = { parse, written, length, flaw, video, link, at, CHECKS, HINTS, GROUPS, SAY, count, about, ask, judge, key, offer, active, hints, pointsOf, facts, MAX };
  if (typeof module !== 'undefined') module.exports = TB.wissen;
})(typeof window !== 'undefined' ? window : globalThis);
