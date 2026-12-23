// Vorlesen: gesprochene Kurzfassung der Auswertungen, mit einer Stimme, die auf dem Gerät liegt. Zahlen der Belege bleiben weg.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js');
  /** Schreibt um, was eine Stimme falsch lesen würde: „−1.514 $“ wird „minus 1514 Dollar“. */
  const plain = s => String(s).replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/[−-](?=\d)/g, 'minus ').replace(/\s*\$/g, ' Dollar').replace(/\s*%/g, ' Prozent').replace(/[„“”"]/g, '').replace(/\s+/g, ' ').trim();
  const dot = s => (/[.!?…]$/.test(s.trim()) ? s.trim() : s.trim() + '.');
  const one = f => [f.text, `Mein Vorschlag: ${f.tip}`];
  /** In Abschnitte aus ganzen Sätzen geteilt: groß genug, dass es fließend klingt, klein genug, weil lange Texte auf manchen Geräten mittendrin abbrechen. */
  const PART = 240;
  const cut = l => l.flatMap(s => plain(dot(s)).match(/[^.!?…]+(?:[.!?…]+(?!\s|$)[^.!?…]+)*[.!?…]+/g) || []).map(s => s.trim()).reduce((o, s) => { const last = o.length - 1; if (last >= 0 && o[last].length + s.length < PART) o[last] += ' ' + s; else o.push(s); return o; }, []);
  // Überschriften klingen vorgelesen abgehackt. Sie bleiben weg, außer als Aufzählung der übrigen Punkte
  const COUNT = ['', '', 'zwei', 'drei', 'vier', 'fünf'], ORDER = ['Erstens', 'Zweitens', 'Drittens', 'Viertens', 'Fünftens'], many = n => `Mir sind ${COUNT[n] || n} Dinge aufgefallen.`, bare = s => s.trim().replace(/[.!?…]+$/, '');

  const finding = f => cut(one(f));
  const insight = r => { const l = r.findings, n = l.length; return cut(!n ? ['Mir ist diesmal nichts Besonderes aufgefallen'] : n === 1 ? ['Mir ist etwas aufgefallen', ...one(l[0])] : [many(n), ...l.flatMap((f, i) => [`${ORDER[i] || 'Außerdem'}: ${f.text}`, `Mein Vorschlag: ${f.tip}`])]); };
  const brief = r => { const l = r.findings, rest = l.slice(1).map(f => bare(f.title)); return l.length < 2 ? insight(r) : cut([many(l.length), `Am wichtigsten ist das hier: ${l[0].text}`, `Mein Vorschlag: ${l[0].tip}`, rest.length === 1 ? `Der andere Punkt heißt: ${rest[0]}` : `Die anderen Punkte heißen: ${rest.slice(0, -1).join(', ')} und ${rest[rest.length - 1]}`]); };
  /** rule: die neue Regel in Worten, kept: ein Satz dazu, ob die vorige gehalten hat, oder null. */
  const week = (r, rule, kept) => cut(['Hier ist dein Wochenbericht', r.text, ...(kept ? [`Zur vorigen Regel: ${kept}`] : []), `Deine neue Regel für diese Woche lautet: ${rule}`, r.why]);

  const answer = a => cut([a]);
  /** Nachbereitung eines Trades. */
  const review = r => cut([r.title, r.good, r.seen, r.next && `Fürs nächste Mal: ${r.next}`].filter(Boolean));

  /** Deutsche Stimme auf dem Gerät, sonst null. Stimmen aus dem Netz sind ausgeschlossen, sie würden den Text an einen fremden Dienst schicken. */
  function voice(all) { const l = all.filter(v => /^de/i.test(v.lang) && v.localService); return l.find(v => /^de[-_]DE/i.test(v.lang) && v.default) || l.find(v => /^de[-_]DE/i.test(v.lang)) || l[0] || null; }

  TB.vorlesen = { plain, finding, insight, brief, week, answer, review, voice };
  if (typeof module !== 'undefined') module.exports = TB.vorlesen;
})(typeof window !== 'undefined' ? window : globalThis);
