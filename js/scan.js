/* Liest den Kopplungs-Code vom PC mit der Kamera, direkt in der App. Bilder bleiben auf dem Gerät.
   Nötig, weil die Kamera-App den Link immer in Safari öffnet und das Symbol auf dem Home-Bildschirm einen eigenen Speicher hat. */
(function () {
  'use strict';
  const MAX = 900;
  let lib;
  const load = () => lib ||= new Promise((ok, no) => {
    if (window.jsQR) return ok(window.jsQR);
    const s = document.createElement('script');
    s.src = 'js/jsqr.js'; s.onload = () => ok(window.jsQR); s.onerror = () => { lib = null; s.remove(); no(new Error('Der Code-Leser konnte nicht geladen werden. Bist du online?')); };
    document.head.append(s);
  });
  const canvas = document.createElement('canvas');
  function read(qr, img, w, h) {
    const f = Math.min(1, MAX / Math.max(w, h)); canvas.width = Math.round(w * f); canvas.height = Math.round(h * f);
    const g = canvas.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const hit = qr(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
    return hit && hit.data;
  }

  /** Öffnet die Kamera. use(text) nimmt den Code an und gibt eine Fehlermeldung zurück oder nichts, wenn er passt. */
  function open(use) {
    const box = document.createElement('div'), back = document.activeElement;
    let stream, timer, over = false;
    box.className = 'scan'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Code scannen');
    box.innerHTML = '<video playsinline muted autoplay></video><p role="status">Halte das iPhone vor den Code auf dem PC.</p><div class="chips"><label class="btn second">Foto wählen<input type="file" accept="image/*"></label><button type="button" class="btn">Abbrechen</button></div>';
    const video = box.querySelector('video'), say = t => { box.querySelector('p').textContent = t; };
    const close = () => { over = true; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); removeEventListener('keydown', key); box.remove(); if (back && back.isConnected) back.focus(); };
    const key = e => { if (e.key === 'Escape') close(); };
    const found = text => { const bad = use(text); if (bad) say(bad); else close(); return !bad; };
    addEventListener('keydown', key);
    box.querySelector('button').onclick = close;
    box.querySelector('input').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const qr = await load(), img = await createImageBitmap(f), t = read(qr, img, img.width, img.height); if (over) return; if (t) found(t); else say('Auf dem Foto ist kein Code zu erkennen. Geh etwas näher heran.'); }
      catch (x) { say(x.message); }
      e.target.value = '';
    };
    document.body.append(box); box.querySelector('button').focus();
    (async () => {
      try {
        const [qr, s] = await Promise.all([load(), navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 } } }).then(s => { stream = s; if (over) s.getTracks().forEach(t => t.stop()); return s; })]);
        if (over) return;
        video.srcObject = s; await video.play();
        const look = () => { if (over) return; const t = video.videoWidth && read(qr, video, video.videoWidth, video.videoHeight); if (!t || !found(t)) timer = setTimeout(look, 180); };
        look();
      } catch (x) {
        if (!over) say(x.name === 'NotAllowedError' ? 'Die Kamera ist nicht erlaubt. Tippe auf „Foto wählen“ und fotografiere den Code.' : stream ? x.message : 'Die Kamera lässt sich nicht öffnen. Tippe auf „Foto wählen“ und fotografiere den Code.');
      }
    })();
  }
  window.TB.scan = open;
})();
