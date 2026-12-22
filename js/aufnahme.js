// Aufnahme über das Mikrofon, umgerechnet auf das, was die Spracherkennung auf dem PC braucht: ein Kanal, 16.000 Töne je Sekunde, 16 Bit.
(function (root) {
  'use strict';
  const TB = root.TB, RATE = 16000, MAX = 60;
  /** Beginnt eine Aufnahme. Ergebnis: { stop() } liefert den Ton als Base64, { drop() } verwirft ihn. full wird nach einer Minute gerufen. */
  async function start(full) {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }), rec = new MediaRecorder(mic), parts = [];
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    const over = new Promise(r => { rec.onstop = r; }), timer = setTimeout(full, MAX * 1000), end = async () => { clearTimeout(timer); if (rec.state !== 'inactive') rec.stop(); await over; mic.getTracks().forEach(t => t.stop()); };
    rec.start();
    return { drop: end, stop: async () => { await end(); return pcm(await new Blob(parts, { type: rec.mimeType }).arrayBuffer()); } };
  }
  async function pcm(data) {
    const off = n => new OfflineAudioContext(1, n, RATE), raw = await off(1).decodeAudioData(data), ctx = off(Math.max(1, Math.min(Math.ceil(raw.duration * RATE), MAX * RATE))), src = ctx.createBufferSource();
    src.buffer = raw; src.connect(ctx.destination); src.start();
    const l = (await ctx.startRendering()).getChannelData(0), out = new Uint8Array(l.length * 2), v = new DataView(out.buffer);
    l.forEach((x, i) => v.setInt16(i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
    let s = ''; for (let i = 0; i < out.length; i += 32768) s += String.fromCharCode(...out.subarray(i, i + 32768));
    return btoa(s);
  }
  TB.aufnahme = { start };
})(window);
