/* Eigene Bilder zu einem Trade, etwa Screenshots aus TradingView. Am iPhone liegen sie in der Datenbank des Browsers, am PC im Ordner des Tagebuchs.
   Zwischen den Geräten wandern sie nur verschlüsselt. */
(function () {
  'use strict';
  const LONG = 2000, MAX = 1.2e6; // längste Seite in Pixeln, Zeichen als Base64

  /** Verkleinert ein Bild und macht daraus ein JPEG als Base64. Angaben wie Aufnahmeort fallen dabei weg. */
  async function prepare(file) {
    const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(file); });
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch { throw new Error('Dieses Bildformat kann das Tagebuch nicht lesen. Nimm ein Bildschirmfoto als PNG oder JPG.'); }
    for (let f = Math.min(1, LONG / Math.max(img.naturalWidth, img.naturalHeight)), q = 0.88; ; f *= 0.8, q = 0.8) {
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL('image/jpeg', q).split(',')[1];
      if (!out) throw new Error('Das Bild ist zu groß.');
      if (out.length <= MAX) return out;
    }
  }

  // ── Ablage am iPhone ──
  let db;
  const open = () => db ||= new Promise((ok, no) => { const r = indexedDB.open('tagebuch333.bilder', 1); r.onupgradeneeded = () => r.result.createObjectStore('bild'); r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; });
  const run = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('bild', mode), r = f(t.objectStore('bild')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error || new Error('Das Bild ließ sich nicht speichern. Ist der Speicher des iPhones voll?')); }); };
  const box = { get: id => run('readonly', s => s.get(id)), put: (id, v) => run('readwrite', s => s.put(v, id)), del: id => run('readwrite', s => s.delete(id)) };

  /** Zeigt ein Bild groß. Ein Tipp darauf wechselt zwischen ganzem Bild und voller Größe. */
  function view(src, remove) {
    const el = document.createElement('div'), back = document.activeElement; let sure = false;
    el.className = 'scan bild'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Bild zum Trade');
    el.innerHTML = '<div class="pan"><img alt="Bild zum Trade"></div><div class="chips"><button type="button" class="btn second">Löschen</button><button type="button" class="btn">Schließen</button></div>';
    const [del, shut] = el.querySelectorAll('button'), img = el.querySelector('img');
    img.src = src; img.onclick = () => el.classList.toggle('full');
    const key = e => { if (e.key === 'Escape') close(); }, close = () => { removeEventListener('keydown', key); el.remove(); if (back && back.isConnected) back.focus(); };
    del.onclick = () => { if (!sure) { sure = true; del.textContent = 'Wirklich löschen?'; return; } close(); remove(); };
    shut.onclick = close; addEventListener('keydown', key); document.body.append(el); shut.focus();
  }
  const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join('');
  window.TB.bilder = { prepare, box, view, newId };
})();
