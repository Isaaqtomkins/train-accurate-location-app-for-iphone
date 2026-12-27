// Downloads the UK and Ireland rail network once and writes it as small files in app/tracks/.
// Usage: node tools/build-tracks.js <cache folder>   (re-run now and then to pick up track changes)
const fs = require('fs'), P = require('path'), { execFileSync } = require('child_process');
const cache = process.argv[2], out = P.join(__dirname, '../app/tracks'), C = require('../app/core.js');
if (!cache) throw new Error('Give a cache folder');
fs.mkdirSync(cache, { recursive: true });
const wait = s => new Promise(r => setTimeout(r, s * 1000));
(async () => {
  const ways = new Map();
  for (let lat = 49.8; lat < 58.9; lat += 1) for (let lon = -10.7; lon < 1.8; lon += 2.5) {
    const f = P.join(cache, `${lat.toFixed(1)}_${lon.toFixed(1)}.json`);
    const q = `[out:json][timeout:120];way[railway~"^(rail|light_rail|narrow_gauge)$"][service!~"yard|siding|spur"](${lat.toFixed(2)},${lon.toFixed(2)},${(lat + 1).toFixed(2)},${(lon + 2.5).toFixed(2)});out geom;`;
    for (let i = 0; !fs.existsSync(f); i++) {
      if (i > 25) throw new Error('Server stayed busy');
      try {
        const t = execFileSync('curl', ['-sf', '-m', '150', '--data-urlencode', 'data=' + q, 'https://overpass.private.coffee/api/interpreter'], { maxBuffer: 5e8 }).toString(), j = JSON.parse(t);
        if (j.remark) throw new Error(j.remark);
        fs.writeFileSync(f, JSON.stringify(j.elements)); await wait(1);
      } catch { await wait(10); }
    }
    const e = JSON.parse(fs.readFileSync(f)); for (const w of e) ways.set(w.id, w);
    console.log(P.basename(f), e.length, 'total', ways.size);
  }
  const ids = new Map(), cells = new Map(), id = n => { if (!ids.has(n)) ids.set(n, ids.size + 1); return ids.get(n); };
  for (const w of ways.values()) {
    let a = 0, b = 0, n = 0; const nodes = [], pts = [], hit = new Set();
    w.nodes.forEach((k, i) => { const g = w.geometry[i], m = id(k), y = Math.round(g.lat * 1e6), x = Math.round(g.lon * 1e6); nodes.push(m - n); pts.push(y - a, x - b); n = m; a = y; b = x; hit.add(C.cellOf(g.lat, g.lon)); });
    const row = [w.id, w.tags.name || '', w.tags.service ? 1 : 0, nodes, pts];
    for (const c of hit) { if (!cells.has(c)) cells.set(c, []); cells.get(c).push(row); }
  }
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
  for (const [c, rows] of cells) fs.writeFileSync(P.join(out, c + '.json'), JSON.stringify(rows));
  fs.writeFileSync(P.join(out, 'index.json'), JSON.stringify([...cells.keys()].sort()));
  console.log(ways.size, 'ways in', cells.size, 'files');
})().catch(e => { console.error(e.message); process.exit(1); });
