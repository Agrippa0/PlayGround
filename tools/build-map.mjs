import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const readJSON = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const countiesSrc = readJSON('data/counties.json').counties;
const realmsSrc = readJSON('data/realms.json').realms;
const land = readJSON('assets/geo/land50.geojson');
const lakes = readJSON('assets/geo/lakes50.geojson');
const rivers = readJSON('assets/geo/rivers50.geojson');

const lon0 = -30, lon1 = 62, lat0 = 26.5, lat1 = 71;
const W = 680;
const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
const aspect = ((lon1 - lon0) * Math.PI / 180) / (merc(lat1) - merc(lat0));
const H = Math.round(W / aspect);
const project = (lon, lat) => [
  (lon - lon0) / (lon1 - lon0) * (W - 1),
  (merc(lat1) - merc(lat)) / (merc(lat1) - merc(lat0)) * (H - 1)
];

console.log(`map ${W}x${H} aspect ${aspect.toFixed(3)}`);

const SEA = 65535, WASTE = 65534, LAKE = 65531, UNASSIGNED = 65533;
const idx = new Uint16Array(W * H).fill(SEA);

function eachRing(geom, cb) {
  if (!geom) return;
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  for (const poly of polys) for (const ring of poly) cb(ring);
}

function bboxOfRing(ring) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [lon, lat] of ring) {
    const [x, y] = project(lon, lat);
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

// Scanline polygon fill (even-odd, all rings of one feature together).
function fillGeometry(geom, value, mask) {
  const rings = [];
  eachRing(geom, ring => rings.push(ring));
  for (const ring of rings) {
    if (ring.length < 4) continue;
    const bb = bboxOfRing(ring);
    if (bb[2] < -2 || bb[0] > W + 2 || bb[3] < -2 || bb[1] > H + 2) continue;
    const pts = ring.map(([lon, lat]) => project(lon, lat));
    const yStart = Math.max(0, Math.floor(bb[1])), yEnd = Math.min(H - 1, Math.ceil(bb[3]));
    const xs = [];
    for (let y = yStart; y <= yEnd; y++) {
      const sy = y + 0.5;
      xs.length = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) {
          xs.push(a[0] + (sy - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        let xa = Math.max(0, Math.ceil(xs[k] - 0.5));
        let xb = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
        for (let x = xa; x <= xb; x++) mask[y * W + x] = value;
      }
    }
  }
}

// Land
let n = 0;
for (const f of land.features) {
  if (!f.geometry) continue;
  fillGeometry(f.geometry, UNASSIGNED, idx);
  n++;
}
console.log('land features', n, 'land px', idx.reduce((a, v) => a + (v === UNASSIGNED ? 1 : 0), 0));

// Lakes carved out
let lakeFeats = 0;
for (const f of lakes.features) {
  if (!f.geometry || (f.properties.featurecla || '').toLowerCase().includes('centerline')) continue;
  if ((f.properties.scalerank ?? 0) > 5) continue;
  fillGeometry(f.geometry, LAKE, idx);
  lakeFeats++;
}
console.log('lakes', lakeFeats, 'lake px', idx.reduce((a, v) => a + (v === LAKE ? 1 : 0), 0));

// Seeds
const seeds = countiesSrc.map((c, i) => {
  const [x, y] = project(c.lon, c.lat);
  let h = 2166136261;
  for (const ch of c.name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h ^= h >>> 13;
  const jitter = ((h >>> 0) % 1000) / 1000;
  return { i, x, y, offset: jitter * 22 - 11 };
});

const maxDist = 62;
const d2max = maxDist * maxDist;
const owners = new Uint16Array(W * H).fill(SEA);
// copy sea/lake markers
for (let i = 0; i < idx.length; i++) if (idx[i] >= 60000) owners[i] = idx[i];

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (owners[p] !== UNASSIGNED) continue;
    let best = -1, bestD = Infinity;
    for (const s of seeds) {
      const dx = x - s.x, dy = y - s.y;
      const d = dx * dx + dy * dy + s.offset;
      if (d < bestD) { bestD = d; best = s.i; }
    }
    if (best >= 0 && bestD <= d2max) owners[p] = best;
    else owners[p] = WASTE;
  }
}

// clean single-pixel county specks: assign to most common neighbour
for (let pass = 0; pass < 1; pass++) {
  const copy = owners.slice();
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x;
    const v = copy[p];
    if (v >= 60000) continue;
    const c = new Map();
    for (const q of [p - 1, p + 1, p - W, p + W]) {
      const w = copy[q];
      if (w < 60000) c.set(w, (c.get(w) || 0) + 1);
    }
    if (c.size > 1) {
      let max = 0, pick = v;
      for (const [k, cnt] of c) if (cnt > max) { max = cnt; pick = k; }
      if (max >= 3) owners[p] = pick;
    }
  }
}

// stats
const area = new Int32Array(seeds.length);
const sumX = new Float64Array(seeds.length), sumY = new Float64Array(seeds.length);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const v = owners[y * W + x];
  if (v < 60000) { area[v]++; sumX[v] += x; sumY[v] += y; }
}
const unassigned = area.reduce((a, v) => a + (v === 0 ? 1 : 0), 0);

// adjacency
const adj = Array.from({ length: seeds.length }, () => new Set());
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const v = owners[y * W + x];
  if (v >= 60000) continue;
  if (x + 1 < W) { const w = owners[y * W + x + 1]; if (w < 60000 && w !== v) { adj[v].add(w); adj[w].add(v); } }
  if (y + 1 < H) { const w = owners[(y + 1) * W + x]; if (w < 60000 && w !== v) { adj[v].add(w); adj[w].add(v); } }
}

// coastal flags
const coastal = new Uint8Array(seeds.length);
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
  const v = owners[y * W + x];
  if (v >= 60000) continue;
  if (owners[y * W + x - 1] >= 60000 || owners[y * W + x + 1] >= 60000 || owners[(y - 1) * W + x] >= 60000 || owners[(y + 1) * W + x] >= 60000) coastal[v] = 1;
}

// sea links: coast pixel pairs within short distance whose connecting line is water
const seaAdj = Array.from({ length: seeds.length }, () => new Set());
const coastPts = [];
for (let y = 2; y < H - 2; y += 1) for (let x = 2; x < W - 2; x += 1) {
  const p = y * W + x, v = owners[p];
  if (v >= 60000) continue;
  if (owners[p - 1] >= 60000 || owners[p + 1] >= 60000 || owners[p - W] >= 60000 || owners[p + W] >= 60000) coastPts.push(x, y, v);
}
const R = 9;
const coastGrid = new Map();
for (let i = 0; i < coastPts.length; i += 3) {
  const x = coastPts[i], y = coastPts[i + 1];
  const key = `${x >> 2},${y >> 2}`;
  if (!coastGrid.has(key)) coastGrid.set(key, []);
  coastGrid.get(key).push(i);
}
function lineWater(x0, y0, x1, y1) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t);
    if (x <= 0 || y <= 0 || x >= W - 1 || y >= H - 1) return false;
    const v = owners[y * W + x];
    if (v < 60000) return false;
  }
  return true;
}
for (let i = 0; i < coastPts.length; i += 3) {
  const x0 = coastPts[i], y0 = coastPts[i + 1], v0 = coastPts[i + 2];
  const cx = x0 >> 2, cy = y0 >> 2;
  for (let gy = cy - 3; gy <= cy + 3; gy++) for (let gx = cx - 3; gx <= cx + 3; gx++) {
    const arr = coastGrid.get(`${gx},${gy}`); if (!arr) continue;
    for (const j of arr) {
      if (j <= i) continue;
      const x1 = coastPts[j], y1 = coastPts[j + 1], v1 = coastPts[j + 2];
      if (v0 === v1 || adj[v0].has(v1) || seaAdj[v0].has(v1)) continue;
      const d = Math.hypot(x1 - x0, y1 - y0);
      if (d > R) continue;
      if (!lineWater(x0, y0, x1, y1)) continue;
      seaAdj[v0].add(v1); seaAdj[v1].add(v0);
    }
  }
}

// components
const seen = new Uint8Array(seeds.length);
let comps = 0, largest = 0;
const compSizes = [];
for (let i = 0; i < seeds.length; i++) {
  if (seen[i] || area[i] === 0) continue;
  comps++;
  let size = 0; const stack = [i]; seen[i] = 1;
  while (stack.length) {
    const v = stack.pop(); size += area[v];
    for (const w of adj[v]) if (!seen[w]) { seen[w] = 1; stack.push(w); }
    for (const w of seaAdj[v]) if (!seen[w]) { seen[w] = 1; stack.push(w); }
  }
  largest = Math.max(largest, size); compSizes.push(size);
}

// rivers
const riverPaths = [];
const riverOut = [];
for (const f of rivers.features) {
  if (!f.geometry) continue;
  const sr = f.properties.scalerank ?? 6;
  if (sr > 5) continue;
  const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [];
  for (const line of lines) {
    let cur = [];
    for (let i = 0; i < line.length; i++) {
      const lon = line[i][0], lat = line[i][1];
      if (lon < lon0 - 1 || lon > lon1 + 1 || lat < lat0 - 1 || lat > lat1 + 1) {
        if (cur.length > 2) riverOut.push(cur);
        cur = []; continue;
      }
      const [x, y] = project(lon, lat);
      if (i > 0 && i < line.length - 1) {
        const [px, py] = project(line[i - 1][0], line[i - 1][1]);
        const [nx, ny] = project(line[i + 1][0], line[i + 1][1]);
        if (Math.abs(px - nx) < 0.55 && Math.abs(py - ny) < 0.55) continue;
      }
      const rx = Math.round(x * 10) / 10, ry = Math.round(y * 10) / 10;
      if (!cur.length || cur[cur.length - 1][0] !== rx || cur[cur.length - 1][1] !== ry) cur.push([rx, ry]);
    }
    if (cur.length > 2) riverOut.push(cur);
  }
}

// RLE
const rle = [];
let runV = owners[0], runN = 0;
for (let i = 0; i < owners.length; i++) {
  if (owners[i] === runV && runN < 65535) runN++;
  else { rle.push(runV, runN); runV = owners[i]; runN = 1; }
}
rle.push(runV, runN);

const realmById = Object.fromEntries(realmsSrc.map(r => [r.id, r]));
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const countyOut = countiesSrc.map((c, i) => ({
  id: i,
  name: c.name,
  realmId: c.realm,
  duchy: c.duchy,
  kingdom: c.kingdom,
  lon: c.lon, lat: c.lat,
  x: Math.round(seeds[i].x * 10) / 10,
  y: Math.round(seeds[i].y * 10) / 10,
  cx: area[i] ? Math.round(sumX[i] / area[i] * 10) / 10 : Math.round(seeds[i].x),
  cy: area[i] ? Math.round(sumY[i] / area[i] * 10) / 10 : Math.round(seeds[i].y),
  area: area[i],
  coastal: !!coastal[i],
  terrain: c.terrain,
  dev: c.dev,
  culture: c.culture,
  religion: c.religion
}));

const out = {
  w: W, h: H,
  lon0, lon1, lat0, lat1,
  mer0: merc(lat0), mer1: merc(lat1),
  sea: SEA, waste: WASTE,
  counties: countyOut,
  rle,
  adj: adj.map(s => [...s].sort((a, b) => a - b)),
  seaAdj: seaAdj.map(s => [...s].sort((a, b) => a - b)),
  rivers: riverOut.map(p => p.flatMap(([x, y]) => [x, y])),
  stats: {
    land: ownerLandCount(owners),
    unassigned: unassigned,
    components: comps,
    largest
  }
};

function ownerLandCount(arr) { let c = 0; for (const v of arr) if (v < 60000) c++; return c; }

const js = `// Generated by tools/build-map.mjs from Natural Earth 1:50m data (public domain).\n// Do not edit by hand.\nexport const MAP = ${JSON.stringify(out)};\n`;
fs.writeFileSync(path.join(root, 'src/data/mapdata.js'), js);
console.log('wrote mapdata.js', (js.length / 1024).toFixed(1), 'KB');
console.log('counties', seeds.length, 'land px', out.stats.land, 'components', comps, 'largest', largest);
console.log('sea links', [...seaAdj].reduce((a, s) => a + s.size, 0) / 2);
console.log('counties without area:', countyOut.filter(c => !c.area).map(c => c.name));
console.log('isolated-ish:', countyOut.filter(c => c.area > 0 && adj[c.id].length === 0 && seaAdj[c.id].length === 0).map(c => c.name).slice(0, 40));

// debug PNG
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
const rgba = Buffer.alloc((W * 3 + 1) * H);
const palette = {};
for (let i = 0; i < countyOut.length; i++) {
  const r = realmById[countyOut[i].realmId];
  palette[i] = r ? hex(r.color) : [120, 120, 120];
}
for (let y = 0; y < H; y++) {
  rgba[y * (W * 3 + 1)] = 0;
  for (let x = 0; x < W; x++) {
    const v = owners[y * W + x];
    let rgb;
    if (v === SEA) rgb = [24, 45, 62];
    else if (v === LAKE) rgb = [32, 72, 92];
    else if (v === WASTE) rgb = [82, 72, 54];
    else {
      rgb = palette[v] || [100, 100, 100];
      const t = countyOut[v]?.terrain;
      if (t === 'mountains') rgb = rgb.map(q => Math.min(255, q * 1.25));
      if (t === 'forest' || t === 'taiga') rgb = rgb.map(q => q * 0.85);
      const hash = ((x * 374761393 + y * 668265263) ^ (x * y * 69069)) >>> 0;
      const d = (hash % 11) - 5;
      rgb = rgb.map(q => Math.max(0, Math.min(255, q + d)));
    }
    const off = y * (W * 3 + 1) + 1 + x * 3;
    rgba[off] = rgb[0]; rgba[off + 1] = rgb[1]; rgba[off + 2] = rgb[2];
  }
}
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rgba)), chunk('IEND', Buffer.alloc(0))]);
fs.writeFileSync(path.join(root, 'tools/debug-map.png'), png);
console.log('wrote tools/debug-map.png');
