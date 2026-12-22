// Vorlesen: gesprochene Kurzfassung der Auswertungen, mit einer Stimme, die auf dem Gerät liegt. Zahlen der Belege bleiben weg.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js');
  /** Schreibt um, was eine Stimme falsch lesen würde: „−1.514 $“ wird „minus 1514 Dollar“. */
  const plain = s => String(s).replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/[−-](?=\d)/g, 'minus ').replace(/\s*\$/g, ' Dollar').replace(/\s*%/g, ' Prozent').replace(/[„“”"]/g, '').replace(/\s+/g, ' ').trim();
  const dot = s => (/[.!?…]$/.test(s.trim()) ? s.trim() : s.trim() + '.');
  const one = f => [f.title, f.text, `Zum Ausprobieren: ${f.tip}`];
  /** In einzelne Sätze geteilt, weil lange Texte auf manchen Geräten mittendrin abbrechen. */
  const cut = l => l.flatMap(s => plain(dot(s)).match(/[^.!?…]+(?:[.!?…]+(?!\s|$)[^.!?…]+)*[.!?…]+/g) || []).map(s => s.trim());

  const finding = f => cut(one(f));
  const insight = r => cut([r.findings.length ? `Dein Assistent hat ${r.findings.length === 1 ? 'eine Auffälligkeit' : `${r.findings.length} Auffälligkeiten`} gefunden` : 'Dein Assistent hat nichts Auffälliges gefunden', ...r.findings.flatMap((f, i) => [...(r.findings.length > 1 ? [`Punkt ${i + 1}`] : []), ...one(f)])]);
  const brief = r => (r.findings.length < 2 ? insight(r) : cut([`Dein Assistent hat ${r.findings.length} Auffälligkeiten gefunden. Die wichtigste`, ...one(r.findings[0]), 'Außerdem', ...r.findings.slice(1).map(f => f.title)]));
  /** rule: die neue Regel in Worten, kept: ein Satz dazu, ob die vorige gehalten hat, oder null. */
  const week = (r, rule, kept) => cut(['Dein Wochenbericht', r.title, r.text, ...(kept ? [`Zur vorigen Regel: ${kept}`] : []), `Deine neue Regel: ${rule}`, r.why]);

  /** Deutsche Stimme auf dem Gerät, sonst null. Stimmen aus dem Netz sind ausgeschlossen, sie würden den Text an einen fremden Dienst schicken. */
  function voice(all) { const l = all.filter(v => /^de/i.test(v.lang) && v.localService); return l.find(v => /^de[-_]DE/i.test(v.lang) && v.default) || l.find(v => /^de[-_]DE/i.test(v.lang)) || l[0] || null; }

  TB.vorlesen = { plain, finding, insight, brief, week, voice };
  if (typeof module !== 'undefined') module.exports = TB.vorlesen;
})(typeof window !== 'undefined' ? window : globalThis);
