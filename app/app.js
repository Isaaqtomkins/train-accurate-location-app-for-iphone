'use strict';
{
const C = window.RailCore, $ = id => document.getElementById(id);
const AHEAD = 15000;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

let graph, tracker, running = false, watch = null, lock = null;
let cells, busy = 0, loadError = '', retryAt = 0, retryWait = 2000;
let path = null, raw = null, lastFix = 0, shown = null, slide = null;
let mode = store.get('mode', 'north'), follow = true; // 'north' = flat, north up; 'heading' = tilted, turns with the train

/* ---------- Map ---------- */
let map = null, mapReady = false;
const el = c => Object.assign(document.createElement('div'), { className: c });
let me;
try {
  map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', center: [-1.5, 52.6], zoom: 5.5, maxPitch: 65, attributionControl: false });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
  setTimeout(() => { const a = document.querySelector('.maplibregl-ctrl-attrib'); a?.classList.remove('maplibregl-compact-show'); a?.removeAttribute('open'); }, 5000);
  me = new maplibregl.Marker({ element: el('me'), rotationAlignment: 'map' });
  const byHand = e => { if (e.originalEvent && !(e.originalEvent.touches?.length > 1 && e.type === 'dragstart')) setFollow(false); };
  for (const ev of ['dragstart', 'rotatestart', 'pitchstart']) map.on(ev, byHand);
  map.on('rotate', () => { $('needle').style.transform = `rotate(${-map.getBearing()}deg)`; });
} catch (e) { $('map').textContent = 'The map could not start on this device.'; }

/* ---------- Track data (shipped with the app, UK and Ireland) ---------- */
let known = null;
async function file(name) {
  const r = await fetch('tracks/' + name + '.json');
  if (!r.ok) throw new Error('not loaded');
  return r.json();
}
async function loadCell(id, g) {
  known ||= new Set(await file('index'));
  if (known.has(id)) g.add(C.unpack(await file(id)));
}

/* Decide what is missing around and ahead of the train; one request at a time. */
async function refill() {
  if (!running || busy || Date.now() < retryAt || !(shown || raw)) return;
  const here = shown || raw, want = [C.cellOf(here.lat, here.lon)];
  if (path && path.length > 1) {
    for (const p of path) want.push(C.cellOf(p.lat, p.lon));
    const a = path[path.length - 2], b = path[path.length - 1], h = Math.hypot(b.x - a.x, b.y - a.y) || 1, k = 2000 / h;
    if (b.d < AHEAD) want.push(C.cellOf(b.lat + (b.lat - a.lat) * k, b.lon + (b.lon - a.lon) * k));
  }
  for (const [a, b] of [[.02, 0], [-.02, 0], [0, .03], [0, -.03]]) want.push(C.cellOf(here.lat + a, here.lon + b));
  const cell = want.find(c => !cells.has(c));
  if (!cell) return;
  busy = 1; const g = graph; status();
  try {
    await loadCell(cell, g); if (g !== graph) return; cells.add(cell);
    if (!tracker.state && raw) onFix({ ...raw, t: Date.now() }); // the last fix may have come before its track did
    loadError = ''; retryWait = 2000;
  } catch { loadError = navigator.onLine ? 'Finding your railway' : 'No signal, retrying'; retryAt = Date.now() + retryWait; retryWait = Math.min(20000, retryWait * 1.6); }
  finally { busy = 0; status(); }
}

/* ---------- Tracking ---------- */
function begin() {
  graph = new C.RailGraph(); tracker = new C.Tracker(graph); cells = new Set();
  path = raw = shown = slide = null; lastFix = 0; loadError = ''; retryAt = 0; busy = 0; running = true;
  $('hud').hidden = false; $('blocked').hidden = true;
  setFollow(true); status();
}
function blocked() {
  running = false; navigator.geolocation.clearWatch(watch); me?.remove();
  $('hud').hidden = true; $('blocked').hidden = false;
}
async function keepAwake() { try { if (running && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch {} }
document.addEventListener('visibilitychange', keepAwake);

function onFix(f) {
  raw = f; lastFix = now();
  const before = shown;
  tracker.update(f);
  const p = tracker.predict(now());
  if (p && before) { const q = graph.pos(p); const o = { x: before.x - q.x, y: before.y - q.y }; slide = Math.hypot(o.x, o.y) < 1500 ? { ...o, t: performance.now() } : null; }
  if (!p) shown = null;
}
const now = () => Date.now();

function go() {
  begin(); keepAwake();
  watch = navigator.geolocation.watchPosition(p => {
    const c = p.coords, t = Math.abs(Date.now() - p.timestamp) < 15000 ? p.timestamp : Date.now();
    onFix({ lat: c.latitude, lon: c.longitude, acc: c.accuracy, speed: c.speed != null && c.speed >= 0 ? c.speed : null, heading: c.heading != null && c.heading >= 0 ? c.heading : null, t });
  }, e => {
    if (e.code === 1) blocked();
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
}
$('retry').onclick = () => location.reload();
addEventListener('pointerdown', () => { if (!lock || lock.released) keepAwake(); });

/* ---------- Camera and dot ---------- */
let lastFrame = 0, blend = null, home = null, bearing = 0, pitch = 0, fingers = 0;
for (const e of ['touchstart', 'touchend', 'touchcancel']) $('map').addEventListener(e, x => { fingers = x.touches.length; }, { passive: true });
const turn = (from, to) => ((to - from + 540) % 360) - 180;
function frame(ts) {
  requestAnimationFrame(frame);
  if (!running || ts - lastFrame < 30) return; // about 30 a second: smooth without draining the battery
  lastFrame = ts;
  const s = tracker.predict(now());
  if (s) {
    const q = graph.pos(s);
    if (slide) { // ease corrections in, so the dot glides and never jumps
      const k = Math.exp(-(performance.now() - slide.t) / 500), m = 6378137 * Math.PI / 180;
      if (k < .02) slide = null;
      else { q.x += slide.x * k; q.y += slide.y * k; q.lon = q.x / m; q.lat = (2 * Math.atan(Math.exp(q.y / 6378137)) - Math.PI / 2) * 180 / Math.PI; }
    }
    shown = q;
  }
  const at = shown || raw; if (!at || !map) return;
  const face = at.bearing ?? raw?.heading;
  me.setLngLat([at.lon, at.lat]).setRotation(face ?? 0).addTo(map);
  me.getElement().classList.toggle('est', !s || now() - lastFix > 6000);
  me.getElement().classList.toggle('still', face == null);
  if (!follow) return;
  if (fingers || map.isZooming()) { if (blend && map.isZooming()) blend.zTo = map.getZoom(); return; }
  const up = mode === 'heading', H = map.getContainer().clientHeight, z = map.getZoom();
  bearing += turn(bearing, up && face != null ? face : 0) * .1;
  pitch += ((up ? 50 : 0) - pitch) * .1;
  if (!blend) blend = { t: ts, c: map.getCenter(), z, zTo: home >= 10 ? home : z < 10 ? 14.5 : z, top: map.getPadding().top };
  home = null;
  const k0 = Math.min(1, (ts - blend.t) / 700), k = k0 * k0 * (3 - 2 * k0), far = blend.z < 10, top = up ? H * .4 : 0;
  const mix = (a, b) => a + (b - a) * (far ? 1 : k);
  map.jumpTo({ center: [mix(blend.c.lng, at.lon), mix(blend.c.lat, at.lat)], bearing, pitch, zoom: k0 < 1 ? mix(blend.z, blend.zTo) : z, padding: { top: mix(blend.top, top), bottom: 0, left: 0, right: 0 } });
}
requestAnimationFrame(frame);

function status() { // only speak up when something needs explaining
  if (!running) return;
  const age = (now() - lastFix) / 1000;
  const t = !raw ? 'Finding you' : !tracker.state ? (loadError || (busy || !cells.size ? 'Finding your railway' : 'No railway close by'))
    : age > 6 ? 'Weak signal' : '';
  $('status').textContent = t; $('status').hidden = !t;
}
setInterval(() => {
  if (!running) return;
  const s = tracker.predict(now()); path = s ? graph.path(s, AHEAD) : null; // tells refill which track to fetch next
  status(); refill();
}, 1000);

/* ---------- Controls ---------- */
function setFollow(on) {
  if (on && !follow || on && !blend) { blend = null; if (map) { bearing = map.getBearing(); pitch = map.getPitch(); } }
  if (!on && follow && map) home = map.getZoom(); // the zoom to come back to
  follow = on; const b = $('locate'); b.dataset.mode = on ? mode : 'off';
  b.setAttribute('aria-label', !on ? 'Return to my position' : mode === 'north' ? 'Turn the map with the train' : 'Keep north up');
}
$('locate').onclick = () => {
  if (follow) { mode = mode === 'north' ? 'heading' : 'north'; store.set('mode', mode); blend = null; }
  setFollow(true);
};
const zoomBy = n => {
  if (!map) return;
  const z = Math.max(4, Math.min(19, (follow && blend ? blend.zTo : map.getZoom()) + n));
  if (follow) blend = { t: performance.now(), c: map.getCenter(), z: map.getZoom(), zTo: z, top: map.getPadding().top }; else map.easeTo({ zoom: z });
};
$('in').onclick = () => zoomBy(1); $('out').onclick = () => zoomBy(-1);
$('compass').onclick = () => { if (follow) { mode = 'north'; store.set('mode', mode); setFollow(true); } else map?.easeTo({ bearing: 0, pitch: 0 }); };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
// Quietly save every track file on the phone, so later journeys need no signal for them.
(async () => {
  try {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
    await new Promise(r => setTimeout(r, 8000));
    const c = await caches.open('railsnap-tracks-2026-12'), have = new Set((await c.keys()).map(k => k.url.split('/').pop()));
    for (const id of await file('index')) if (!have.has(id + '.json')) await fetch('tracks/' + id + '.json').then(r => r.arrayBuffer());
  } catch {} // carries on at the next launch
})();
go();
window.railsnap = { get state() { return { shown, raw, line: tracker?.state?.e.way.tags.name, v: tracker?.v, follow, mode, zoom: map?.getZoom(), bearing: map?.getBearing(), pitch: map?.getPitch(), centre: map?.getCenter(), cells: cells && [...cells], loadError }; } };
}
