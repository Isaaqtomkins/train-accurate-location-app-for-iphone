/* RailSnap core: railway graph, and map matching. No DOM, runs in browser and Node. */
(function (root) {
'use strict';
const R = 6378137, RAD = Math.PI / 180;
const X = lon => R * lon * RAD;
const Y = lat => R * Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2));
const LON = x => x / R / RAD;
const LAT = y => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / RAD;
const K = y => 1 / Math.cosh(y / R); // true metres per Mercator metre
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) * K((a.y + b.y) / 2);
const point = (lat, lon) => ({ x: X(lon), y: Y(lat), lat, lon });
const CELL = 400;

class RailGraph {
  constructor() { this.nodes = new Map(); this.edges = []; this.ways = new Set(); this.grid = new Map(); }

  add(elements) {
    for (const w of elements) {
      if (w.type !== 'way' || !w.geometry || !w.nodes || this.ways.has(w.id)) continue;
      this.ways.add(w.id);
      const way = { id: w.id, tags: w.tags || {} };
      let prev = null;
      w.nodes.forEach((id, i) => {
        const g = w.geometry[i];
        if (!g) { prev = null; return; }
        let n = this.nodes.get(id);
        if (!n) this.nodes.set(id, n = Object.assign(point(g.lat, g.lon), { id, adj: [] }));
        if (prev && prev !== n) this._edge(prev, n, way);
        prev = n;
      });
    }
  }

  _edge(a, b, way) {
    const len = dist(a, b);
    if (len < 0.01) return;
    const h = Math.hypot(b.x - a.x, b.y - a.y);
    const e = { i: this.edges.length, a, b, way, len, ux: (b.x - a.x) / h, uy: (b.y - a.y) / h };
    this.edges.push(e); a.adj.push(e); b.adj.push(e);
    for (let cx = Math.floor(Math.min(a.x, b.x) / CELL); cx <= Math.floor(Math.max(a.x, b.x) / CELL); cx++)
      for (let cy = Math.floor(Math.min(a.y, b.y) / CELL); cy <= Math.floor(Math.max(a.y, b.y) / CELL); cy++) {
        const k = cx + ',' + cy;
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(e);
      }
  }

  /* Nearest point on each railway way within `radius` metres. */
  near(p, radius, max = 14) {
    const r = radius / K(p.y), best = new Map(), seen = new Set();
    for (let cx = Math.floor((p.x - r) / CELL); cx <= Math.floor((p.x + r) / CELL); cx++)
      for (let cy = Math.floor((p.y - r) / CELL); cy <= Math.floor((p.y + r) / CELL); cy++)
        for (const e of this.grid.get(cx + ',' + cy) || []) {
          if (seen.has(e)) continue; seen.add(e);
          const h = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
          const t = Math.max(0, Math.min(1, ((p.x - e.a.x) * e.ux + (p.y - e.a.y) * e.uy) / h));
          const d = dist(p, { x: e.a.x + e.ux * h * t, y: e.a.y + e.uy * h * t });
          const o = best.get(e.way.id);
          if (d <= radius && (!o || d < o.d)) best.set(e.way.id, { e, s: t * e.len, d });
        }
    return [...best.values()].sort((a, b) => a.d - b.d).slice(0, max);
  }

  /* A state is {e, s, dir}: s metres from e.a, travelling a->b (dir 1) or b->a (dir -1). */
  pos(st) {
    const t = st.s / st.e.len, { a, b } = st.e;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    return { x, y, lat: LAT(y), lon: LON(x), bearing: (Math.atan2(st.e.ux * st.dir, st.e.uy * st.dir) / RAD + 360) % 360 };
  }

  /* Edges a train could physically continue onto: no sharp turns at points. */
  next(e, dir) {
    const n = dir > 0 ? e.b : e.a, out = [];
    for (const f of n.adj) {
      if (f === e) continue;
      const d = f.a === n ? 1 : -1;
      const cos = (e.ux * f.ux + e.uy * f.uy) * dir * d;
      if (cos > 0.7) out.push({ e: f, dir: d, cos });
    }
    return out;
  }

  /* Most likely continuation: straightest, favouring the same named line over crossovers. */
  choose(e, dir) {
    let best = null, bs = -1e9;
    const opts = this.next(e, dir), A = e.way.tags;
    for (const o of opts) {
      const B = o.e.way.tags;
      let s = -Math.acos(Math.min(1, o.cos)) / RAD;
      if (B.service) s -= 12;
      if (A.name && B.name === A.name) s += 6;
      if (o.e.way === e.way) s += 3;
      if (s > bs) { bs = s; best = o; }
    }
    if (best) best.fork = opts.some(o => o !== best && !o.e.way.tags.service && !best.e.way.tags.service &&
      o.e.way.tags.name && best.e.way.tags.name && o.e.way.tags.name !== best.e.way.tags.name);
    return best;
  }

  advance(st, metres) {
    if (metres < 0) {
      const r = this.advance({ e: st.e, s: st.s, dir: -st.dir }, -metres);
      return { e: r.e, s: r.s, dir: -r.dir, end: r.end };
    }
    let { e, s, dir } = st, left = metres;
    for (let i = 0; i < 20000; i++) {
      const room = dir > 0 ? e.len - s : s;
      if (left <= room) return { e, s: s + dir * left, dir };
      const o = this.choose(e, dir);
      if (!o) return { e, s: dir > 0 ? e.len : 0, dir, end: true };
      left -= room; e = o.e; dir = o.dir; s = dir > 0 ? 0 : e.len;
    }
    return { e, s, dir };
  }

  /* Forward distance from st to every edge entrance within limit. */
  reach(st, limit) {
    const cost = new Map(), q = [[st.dir > 0 ? st.e.len - st.s : st.s, st.e, st.dir]];
    while (q.length) {
      let m = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[m][0]) m = i;
      const [d, e, dir] = q[m]; q[m] = q[q.length - 1]; q.pop();
      if (d > limit) continue;
      for (const o of this.next(e, dir)) {
        const k = o.e.i * 2 + (o.dir > 0 ? 1 : 0);
        if (cost.has(k) && cost.get(k) <= d) continue;
        cost.set(k, d); q.push([d + o.e.len, o.e, o.dir]);
      }
    }
    return c => {
      if (c.e === st.e && c.dir === st.dir && (c.s - st.s) * c.dir >= 0) return (c.s - st.s) * c.dir;
      const d = cost.get(c.e.i * 2 + (c.dir > 0 ? 1 : 0));
      return d === undefined ? Infinity : d + (c.dir > 0 ? c.s : c.e.len - c.s);
    };
  }

  /* Polyline of the likely route for `metres` ahead. */
  path(st, metres) {
    const p0 = this.pos(st), out = [{ x: p0.x, y: p0.y, lat: p0.lat, lon: p0.lon, d: 0 }];
    let { e, dir } = st, d = 0, room = dir > 0 ? e.len - st.s : st.s, fork = null;
    const seen = new Set();
    while (d < metres) {
      const n = dir > 0 ? e.b : e.a;
      d += room; out[out.length - 1].e = e;
      out.push({ x: n.x, y: n.y, lat: n.lat, lon: n.lon, d, id: n.id });
      const o = this.choose(e, dir);
      if (!o || seen.has(o.e)) break;
      if (o.fork && fork === null) fork = d;
      seen.add(o.e); e = o.e; dir = o.dir; room = e.len;
    }
    out.fork = fork;
    return out;
  }
}

/* Online hidden-Markov map matcher plus an along-track speed filter. */
class Tracker {
  constructor(graph) { this.g = graph; this.reset(); }
  reset() { this.hyps = []; this.state = null; this.v = 0; this.t = 0; this.fix = null; this.miss = 0; }

  /* fix: {lat, lon, acc (m), speed (m/s|null), heading (deg|null), t (ms)} */
  update(fix) {
    const p = Object.assign(point(fix.lat, fix.lon), fix), acc = Math.max(5, fix.acc || 30), prev = this.fix;
    if (acc > 1000) return this.state;
    const cands = this.g.near(p, this.state ? 400 : 120 + Math.min(acc, 150));
    if (!cands.length) {
      if (++this.miss >= 5 || !this.state) { const m = this.miss; this.reset(); this.miss = m; this.fix = p; }
      return this.state;
    }
    this.miss = 0;
    const dt = prev ? Math.max(0.2, (p.t - prev.t) / 1000) : 1;
    const dg = prev ? dist(prev, p) : 0;
    // Standing at a station: GPS jitter must not walk the dot along the track.
    if (this.state && dg < 15 && (fix.speed ?? dg / dt) < 1) { this.v = 0; this.t = p.t; return this.state; }

    const sigma = Math.max(25, acc), states = [];
    for (const c of cands) for (const dir of [1, -1]) {
      let cost = Math.log(1 + (c.d / sigma) ** 2) + (c.e.way.tags.service ? 1 : 0);
      if (fix.heading != null && !isNaN(fix.heading) && fix.speed > 3) {
        const br = Math.atan2(c.e.ux * dir, c.e.uy * dir);
        cost += 1.2 * (1 - Math.cos(br - fix.heading * RAD));
      }
      states.push({ e: c.e, s: c.s, dir, cost, trans: this.hyps.length ? Infinity : 0 });
    }
    // Expected travel blends straight-line movement with filtered speed, so road-snapped jumps count for less.
    const want = this.hyps.length > 0 && this.v > 5 ? (dg + this.v * dt) / 2 : dg;
    for (const h of this.hyps) {
      const lim = want * 1.4 + 400;
      const fwd = this.g.reach(h, lim), back = this.g.reach({ e: h.e, s: h.s, dir: -h.dir }, lim);
      for (const c of states) {
        const f = fwd(c), b = back({ e: c.e, s: c.s, dir: -c.dir }), r = back(c);
        const T = Math.min(14,
          Math.abs(f - want) / (40 + want * 0.1),
          b < 200 ? 0.5 + (b + want) / 40 : 99,
          6 + Math.abs(r - want) / 40);
        if (h.cost + T < c.trans) c.trans = h.cost + T;
      }
    }
    for (const c of states) c.cost += c.trans;
    states.sort((a, b) => a.cost - b.cost);
    const lo = states[0].cost;
    this.hyps = states.slice(0, 10).map(c => ({ e: c.e, s: c.s, dir: c.dir, cost: c.cost - lo }));

    const m = this.hyps[0], first = !this.state;
    // Speed: GPS Doppler when offered, otherwise from movement along the track.
    let k = 1;
    if (first) this.v = fix.speed > 0 ? fix.speed : 0;
    else {
      const pred = this.g.pos(this.predict(p.t)), mp = this.g.pos(m);
      const off = ((pred.x - mp.x) * m.e.ux + (pred.y - mp.y) * m.e.uy) * m.dir * K(mp.y);
      if (fix.speed != null && fix.speed >= 0) this.v += 0.5 * (fix.speed - this.v);
      else this.v = Math.max(0, Math.min(140, this.v + (dt > 20 ? 1 : 0.12) * (-off / dt)));
      k = Math.abs(off) > 600 ? 1 : Math.min(1, 0.25 * Math.max(1, dt / 2));
      this.state = this.g.advance(m, off * (1 - k));
    }
    if (first) this.state = { e: m.e, s: m.s, dir: m.dir };
    this.t = p.t; this.fix = p;
    return this.state;
  }

  /* Position at time t, dead-reckoned along the rails (tunnels, gaps between fixes). */
  predict(t, maxSeconds = 180) {
    if (!this.state) return null;
    const dt = Math.max(0, Math.min(maxSeconds, (t - this.t) / 1000));
    return this.g.advance(this.state, this.v * dt);
  }
}

/* Offset of point p from the path: distance along, distance off, and side of travel. */
function offset(path, p) {
  let best = { off: Infinity };
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b.x - a.x, dy = b.y - a.y, h2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / h2));
    const off = dist(p, { x: a.x + dx * t, y: a.y + dy * t });
    if (off < best.off) best = { off, d: a.d + (b.d - a.d) * t, side: dx * (p.y - a.y) - dy * (p.x - a.x) > 0 ? 'left' : 'right' };
  }
  return best;
}

const CLAT = 0.25, CLON = 0.375;
const cellOf = (lat, lon) => Math.floor(lat / CLAT + 1e-9) + '_' + Math.floor(lon / CLON + 1e-9);
/* Unpack a file written by tools/build-tracks.js. */
function unpack(rows) {
  return rows.map(([id, name, service, dn, dp]) => {
    let n = 0, a = 0, b = 0; const nodes = [], geometry = [];
    dn.forEach((d, i) => { nodes.push(n += d); a += dp[2 * i]; b += dp[2 * i + 1]; geometry.push({ lat: a / 1e6, lon: b / 1e6 }); });
    return { type: 'way', id, nodes, geometry, tags: { ...(name && { name }), ...(service && { service: 'yes' }) } };
  });
}

const api = { RailGraph, Tracker, offset, dist, point, cellOf, unpack };
if (typeof module !== 'undefined') module.exports = api; else root.RailCore = api;
})(this);
