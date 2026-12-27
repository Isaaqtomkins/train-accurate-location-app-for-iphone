'use strict';
/* Feedback tab: record a voice note, keep it on the phone until it has been sent. */
{
const $ = id => document.getElementById(id), MAX = 180;
const db = new Promise((ok, no) => { const q = indexedDB.open('feedback', 1); q.onupgradeneeded = () => q.result.createObjectStore('out', { autoIncrement: true }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
const box = async (mode, f) => { const d = await db; return new Promise((ok, no) => { const q = f(d.transaction('out', mode).objectStore('out')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
let rec = null, stream = null, chunks = [], began = 0, tick = null, sending = false, starting = false;
const say = t => { $('fbmsg').textContent = t; };
const look = on => { $('mic').classList.toggle('on', on); $('mic').setAttribute('aria-label', on ? 'Stop and send' : 'Record feedback'); $('miclabel').textContent = on ? 'Press to send' : 'Press to talk'; $('time').textContent = on ? '0:00' : ''; };

async function start() {
  if (starting) return; starting = true; say('');
  try {
    if (!window.MediaRecorder || !navigator.mediaDevices) throw new Error('unsupported');
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = ['audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
    rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 48000 }); chunks = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = finish; rec.start(1000); began = Date.now(); look(true);
    tick = setInterval(() => { const s = Math.floor((Date.now() - began) / 1000); $('time').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); if (s >= MAX) stop(); }, 250);
  } catch (e) {
    stream?.getTracks().forEach(t => t.stop());
    say(e.name === 'NotAllowedError' ? 'Microphone is off. Type instead.' : 'Microphone is not working. Type instead.');
    $('typed').open = true;
  }
  starting = false;
}
function stop() { if (rec && rec.state !== 'inactive') rec.stop(); }
async function finish() {
  clearInterval(tick); stream.getTracks().forEach(t => t.stop()); look(false);
  const type = (rec.mimeType || 'audio/mp4').split(';')[0], audio = new Blob(chunks, { type }), secs = Math.round((Date.now() - began) / 1000); rec = null;
  if (secs < 1 || !audio.size) return say('Too short, try again');
  await queue({ audio, type, secs, message: '' });
}
async function queue(item) {
  const s = window.railsnap?.state || {};
  item.when = new Date().toString(); item.about = [s.line && 'Line: ' + s.line, s.raw && 'GPS accuracy: ' + Math.round(s.raw.acc) + ' m', 'Version ' + window.APP_VERSION, navigator.userAgent].filter(Boolean).join(' | ');
  try { if (item.audio) { item.bytes = await item.audio.arrayBuffer(); delete item.audio; } await box('readwrite', o => o.add(item)); }
  catch { return say('Not saved, try again'); }
  say('Sending'); await flush(true);
}
async function flush(loud) {
  if (sending) return; sending = true;
  let left = 0;
  try {
    for (const key of await box('readonly', o => o.getAllKeys())) {
      const it = await box('readonly', o => o.get(key)), f = new FormData();
      f.append('form-name', 'feedback'); f.append('message', it.message || `Voice note, ${it.secs} seconds`); f.append('when', it.when); f.append('about', it.about);
      if (it.bytes) f.append('recording', new File([it.bytes], 'feedback-' + it.when.slice(4, 21).replace(/\W+/g, '-') + (it.type === 'audio/webm' ? '.webm' : '.m4a'), { type: it.type }));
      let ok = false; try { ok = (await fetch('/', { method: 'POST', body: f })).ok; } catch {}
      if (!ok) { left++; break; }
      await box('readwrite', o => o.delete(key)); loud = true;
    }
    if (left) say('Saved. Will send when you have signal.');
    else if (loud) say('Sent to Isaaq');
  } catch {} finally { sending = false; }
}
$('mic').onclick = () => rec ? stop() : start();
$('send').onclick = async () => { const m = $('words').value.trim(); if (!m) return $('words').focus(); $('words').value = ''; await queue({ message: m, secs: 0 }); };
addEventListener('online', () => flush()); setInterval(() => flush(), 60000); flush();

const tab = n => { for (const t of ['map', 'feedback']) $('tab-' + t).setAttribute('aria-selected', t === n); $('feedback').hidden = n !== 'feedback'; if (n === 'map') stop(); };
$('tab-map').onclick = () => tab('map'); $('tab-feedback').onclick = () => tab('feedback');
}
