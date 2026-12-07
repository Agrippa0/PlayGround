// Canvas renderer for the county map.
import { MAP } from '../data/mapdata.js';
import { CULTURES, RELIGIONS, TERRAIN } from '../game/data.js';
import { shade, mix, hashString } from './art.js';

const SEA = MAP.sea;
const WASTE = MAP.waste;
const W = MAP.w, H = MAP.h;
const SCALE = 2;
const CW = W * SCALE, CH = H * SCALE;

const SEA_LABELS = [
  ['OCEANUS  ATLANTICUS', 76, 210, -0.5],
  ['MARE  NOSTRUM', 360, 508, 0],
  ['MARE  BALTICUM', 410, 90, 0],
  ['MARE  CANTABRICUM', 150, 300, 0]
];

function countyIndexRaster() {
  const ids = new Uint16Array(W * H);
  let p = 0;
  for (let i = 0; i < MAP.rle.length; i += 2) {
    const v = MAP.rle[i], n = MAP.rle[i + 1];
    ids.fill(v, p, p + n);
    p += n;
  }
  return ids;
}

const IDS = countyIndexRaster();
const BOUNDS = (() => {
  const b = Array.from({ length: MAP.counties.length }, () => ({ x0: W, y0: H, x1: -1, y1: -1 }));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = IDS[y * W + x];
      if (v >= 60000) continue;
      const q = b[v];
      if (x < q.x0) q.x0 = x; if (x > q.x1) q.x1 = x;
      if (y < q.y0) q.y0 = y; if (y > q.y1) q.y1 = y;
    }
  }
  return b;
})();

function noise(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ (x * y * 69069);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0);
}

function hexRgb(hex) {
  const h = (hex || '#888888').replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbCss(r, g, b, a = 1) { return a === 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`; }

function devColor(dev) {
  const t = Math.max(0, Math.min(1, (dev - 1) / 11));
  const stops = [[82, 43, 38], [137, 72, 44], [184, 120, 54], [214, 170, 76], [238, 214, 130]];
  const i = Math.min(stops.length - 2, Math.floor(t * (stops.length - 1)));
  const f = t * (stops.length - 1) - i;
  return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
}

export class MapView {
  constructor(canvas, game, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    canvas.width = CW; canvas.height = CH;
    this.ctx.imageSmoothingEnabled = false;
    this.game = game;
    this.callbacks = callbacks;
    this.mode = 'political';
    this.zoom = 0.7;
    this.x = 0; this.y = 0;
    this.dirty = true;
    this.selectedCounty = null;
    this.hoverCounty = null;
    this.selectedArmy = null;
    this.dragging = false;
    this.dragMoved = false;
    this.lastPointer = null;
    this.pointerStart = null;
    this.base = document.createElement('canvas');
    this.base.width = W; this.base.height = H;
    this.baseCtx = this.base.getContext('2d');
    this.baseImage = this.baseCtx.createImageData(W, H);
    this.renderQueued = false;
    this.lastInteraction = Date.now();
    this.bind();
    this.fit();
  }

  setGame(game) { this.game = game; this.dirty = true; this.selection = null; }

  bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => {
      if (e.button === 2) return;
      this.dragging = true; this.dragMoved = false;
      this.pointerStart = { x: e.clientX, y: e.clientY, camX: this.x, camY: this.y };
      c.setPointerCapture?.(e.pointerId);
    });
    c.addEventListener('pointermove', e => {
      if (this.dragging && this.pointerStart) {
        const dx = e.clientX - this.pointerStart.x, dy = e.clientY - this.pointerStart.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) this.dragMoved = true;
        if (this.dragMoved) {
          this.x = this.pointerStart.camX + dx;
          this.y = this.pointerStart.camY + dy;
          this.clampCamera();
          this.applyCamera();
          this.lastInteraction = Date.now();
          c.classList.add('grabbing');
        }
      } else {
        this.updateHover(e);
      }
    });
    c.addEventListener('pointerup', e => {
      const wasDragging = this.dragMoved;
      this.dragging = false; this.dragMoved = false;
      this.pointerStart = null;
      c.classList.remove('grabbing');
      if (wasDragging) return;
      const hit = this.hitTest(e);
      if (hit.army) this.callbacks.onArmyClick?.(hit.army.id, e);
      else if (hit.county != null) this.callbacks.onCountyClick?.(hit.county, e);
      else this.callbacks.onBackgroundClick?.(e);
    });
    c.addEventListener('pointerleave', () => {
      this.hoverCounty = null;
      this.callbacks.onHover?.(null);
      this.render();
    });
    c.addEventListener('contextmenu', e => {
      e.preventDefault();
      const hit = this.hitTest(e);
      if (hit.county != null) this.callbacks.onCountyRightClick?.(hit.county, e);
    });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.88 : 1.14;
      this.zoomAt(factor, e.clientX, e.clientY);
    }, { passive: false });
  }

  resize() {
    const host = this.canvas.parentElement;
    if (!host) return;
    this.fit();
  }

  fit() {
    const host = this.canvas.parentElement;
    if (!host) return;
    const vw = host.clientWidth, vh = host.clientHeight;
    if (!vw || !vh) return;
    this.zoom = Math.min(vw / CW, vh / CH) * 0.96;
    this.zoom = Math.max(0.22, Math.min(2.4, this.zoom));
    this.x = (vw - CW * this.zoom) / 2;
    this.y = (vh - CH * this.zoom) / 2;
    this.applyCamera();
  }

  clampCamera() {
    const host = this.canvas.parentElement;
    if (!host) return;
    const vw = host.clientWidth, vh = host.clientHeight;
    const mw = CW * this.zoom, mh = CH * this.zoom;
    const pad = 80;
    if (mw <= vw) this.x = (vw - mw) / 2;
    else this.x = Math.max(vw - mw - pad, Math.min(pad, this.x));
    if (mh <= vh) this.y = (vh - mh) / 2;
    else this.y = Math.max(vh - mh - pad, Math.min(pad, this.y));
  }

  applyCamera() {
    this.canvas.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.zoom})`;
    this.canvas.style.transformOrigin = '0 0';
  }

  zoomAt(factor, clientX, clientY) {
    const host = this.canvas.parentElement;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const px = clientX - rect.left, py = clientY - rect.top;
    const old = this.zoom;
    const next = Math.max(0.24, Math.min(2.8, old * factor));
    this.x = px - (px - this.x) * (next / old);
    this.y = py - (py - this.y) * (next / old);
    this.zoom = next;
    this.clampCamera();
    this.applyCamera();
    this.lastInteraction = Date.now();
  }

  zoomBy(factor) {
    const host = this.canvas.parentElement;
    const rect = host.getBoundingClientRect();
    this.zoomAt(factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  setMode(mode) { this.mode = mode; this.dirty = true; this.render(); }
  setSelection(countyId) { this.selectedCounty = countyId; }
  setSelectedArmy(armyId) { this.selectedArmy = armyId; }
  invalidate() { this.dirty = true; }

  hitTest(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * W;
    const y = (e.clientY - rect.top) / rect.height * H;
    // army markers first (screen-distance)
    let hitArmy = null, best = 26;
    for (const a of this.game?.armies || []) {
      const c = MAP.counties[a.countyId];
      if (!c) continue;
      const idx = (this.game.armies.filter(q => q.countyId === a.countyId).findIndex(q => q.id === a.id));
      const tx = rect.left + c.cx / W * rect.width + idx * 8;
      const ty = rect.top + c.cy / H * rect.height - 8;
      const d = Math.hypot(e.clientX - tx, e.clientY - ty);
      if (d < best) { best = d; hitArmy = a; }
    }
    if (hitArmy) {
      const cid = hitArmy.countyId;
      return { county: cid, army: hitArmy };
    }
    if (x < 0 || y < 0 || x >= W || y >= H) return { county: null };
    const v = IDS[Math.floor(y) * W + Math.floor(x)];
    return { county: v < 60000 ? v : null };
  }

  updateHover(e) {
    const hit = this.hitTest(e);
    if (hit.county !== this.hoverCounty) {
      this.hoverCounty = hit.county;
      this.callbacks.onHover?.(hit.county, e);
    }
  }

  rebuild() {
    const game = this.game;
    const data = this.baseImage.data;
    const countyRealm = new Array(MAP.counties.length);
    for (let i = 0; i < MAP.counties.length; i++) {
      countyRealm[i] = game?.counties?.[i]?.realmId || MAP.counties[i].realmId;
    }
    const realmColors = {};
    for (const [id, r] of Object.entries(game?.realms || {})) realmColors[id] = r.color;
    const mode = this.mode;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        const v = IDS[p];
        let rgb;
        if (v === SEA) {
          const n = noise(x, y);
          rgb = n % 23 === 0 ? [34, 63, 82] : n % 13 === 0 ? [23, 48, 65] : [18, 40, 56];
        } else if (v === WASTE) {
          const n = noise(x, y) % 9;
          rgb = [72 + n, 64 + n, 49 + n];
        } else if (v >= 60000) {
          const n = noise(x, y);
          rgb = n % 17 === 0 ? [30, 57, 74] : [18, 40, 54];
        } else {
          const county = game?.counties?.[v] || MAP.counties[v];
          const realmId = countyRealm[v];
          const realm = game?.realms?.[realmId];
          const terrain = TERRAIN[county.terrain] || TERRAIN.plains;
          if (mode === 'terrain') {
            rgb = hexRgb(terrain.color);
          } else if (mode === 'religion') {
            rgb = hexRgb(RELIGIONS[county.religion]?.color || '#8a7a5a');
          } else if (mode === 'culture') {
            rgb = hexRgb(CULTURES[county.culture]?.color || '#8a7a5a');
          } else if (mode === 'development') {
            rgb = devColor(county.dev);
          } else if (mode === 'realm') {
            rgb = hexRgb(realmColors[realmId] || '#8a7a5a');
          } else {
            rgb = hexRgb(realmColors[realmId] || '#8a7a5a');
          }
          // terrain relief + parchment-like noise
          if (county.terrain === 'mountains') rgb = rgb.map(q => Math.min(245, q * 1.18 + 6));
          else if (county.terrain === 'hills') rgb = rgb.map(q => Math.min(240, q * 1.07 + 2));
          else if (county.terrain === 'forest' || county.terrain === 'taiga') rgb = rgb.map(q => q * 0.82);
          else if (county.terrain === 'marsh') rgb = rgb.map((q, i) => mixRgb(q, [64, 92, 82][i], 0.18));
          const n = (noise(x, y) % 11) - 5;
          rgb = rgb.map(q => Math.max(0, Math.min(255, Math.round(q + n))));
          // occupied hatching
          const occupying = game?.counties?.[v]?.occupiedBy;
          if (occupying) {
            const oc = hexRgb(realmColors[occupying] || '#b03a3a');
            if ((x + y) % 7 === 0) rgb = rgb.map((q, i) => Math.round(q * 0.8 + oc[i] * 0.2));
          }
        }
        const off = p * 4;
        data[off] = rgb[0]; data[off + 1] = rgb[1]; data[off + 2] = rgb[2]; data[off + 3] = 255;
      }
    }
    // borders: county lines + realm lines + coast
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        const v = IDS[p];
        const off = p * 4;
        const landV = v < 60000;
        const right = x + 1 < W ? IDS[p + 1] : v;
        const down = y + 1 < H ? IDS[p + W] : v;
        const landR = right < 60000, landD = down < 60000;
        if (landV && (!landR || !landD)) {
          // coastline: dark edge with warm inner rim
          data[off] = Math.max(0, data[off] * 0.55); data[off + 1] = Math.max(0, data[off + 1] * 0.55); data[off + 2] = Math.max(0, data[off + 2] * 0.6);
        } else if (!landV && v === SEA) {
          // sea speckle near coast is added separately below
        }
        if (!landV) continue;
        const diffR = landR && right !== v;
        const diffD = landD && down !== v;
        if (diffR || diffD) {
          const other = diffR ? right : down;
          const realmA = countyRealm[v], realmB = countyRealm[other];
          if (realmA !== realmB) {
            data[off] = 250; data[off + 1] = 236; data[off + 2] = 184;
          } else {
            data[off] = Math.round(data[off] * 0.62); data[off + 1] = Math.round(data[off + 1] * 0.62); data[off + 2] = Math.round(data[off + 2] * 0.62);
          }
        }
      }
    }
    this.baseCtx.putImageData(this.baseImage, 0, 0);
    this.dirty = false;
  }

  render() {
    if (!this.game) return;
    if (this.dirty) this.rebuild();
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.base, 0, 0, CW, CH);
    const game = this.game;

    // Hover tint
    if (this.hoverCounty != null && this.hoverCounty !== this.selectedCounty) {
      this.paintCounty(this.hoverCounty, 'rgba(255,255,235,0.07)', 'rgba(255,248,214,0.5)', 1);
    }
    // Selection
    if (this.selectedCounty != null) {
      this.paintCounty(this.selectedCounty, 'rgba(255,214,110,0.13)', 'rgba(255,220,128,0.98)', 3);
    }

    // Capital markers
    for (const realm of Object.values(game.realms || {})) {
      const c = MAP.counties[realm.capitalId];
      if (!c) continue;
      const x = c.cx * SCALE, y = c.cy * SCALE;
      ctx.fillStyle = 'rgba(20,16,12,0.85)';
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.fillStyle = realm.id === game.playerRealmId ? '#ffe08a' : '#d8c9a0';
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }

    // Army path of selected army
    const selArmy = game.armies.find(a => a.id === this.selectedArmy);
    if (selArmy) {
      const start = MAP.counties[selArmy.countyId];
      if (start) {
        ctx.strokeStyle = 'rgba(255,220,120,0.9)';
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        let prev = start;
        for (const cid of selArmy.path || []) {
          const c = MAP.counties[cid];
          if (!c) continue;
          ctx.moveTo(prev.cx * SCALE, prev.cy * SCALE);
          ctx.lineTo(c.cx * SCALE, c.cy * SCALE);
          prev = c;
        }
        if (selArmy.targetCountyId != null && MAP.counties[selArmy.targetCountyId]) {
          const c = MAP.counties[selArmy.targetCountyId];
          ctx.moveTo(prev.cx * SCALE, prev.cy * SCALE);
          ctx.lineTo(c.cx * SCALE, c.cy * SCALE);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Armies
    const byCounty = new Map();
    for (const a of game.armies || []) {
      if (!byCounty.has(a.countyId)) byCounty.set(a.countyId, []);
      byCounty.get(a.countyId).push(a);
    }
    for (const [cid, armies] of byCounty) {
      const c = MAP.counties[cid];
      if (!c) continue;
      armies.sort((a, b) => (a.realmId === game.playerRealmId ? -1 : 0) - (b.realmId === game.playerRealmId ? -1 : 0));
      armies.forEach((a, i) => this.drawArmyMarker(a, c, i, armies.length));
    }

    // Siege markers
    for (const a of game.armies || []) {
      if (!a.siege) continue;
      const c = MAP.counties[a.countyId];
      if (!c) continue;
      const x = c.cx * SCALE, y = c.cy * SCALE + 18;
      ctx.fillStyle = 'rgba(15,12,9,0.8)';
      ctx.fillRect(x - 12, y - 3, 24, 6);
      ctx.fillStyle = '#d8a64a';
      ctx.fillRect(x - 11, y - 2, Math.min(22, Math.round(22 * a.siege / 100)), 4);
    }

    // Realm labels
    this.drawRealmLabels();
    // County labels at closer zoom
    if (this.zoom > 0.95) this.drawCountyLabels();
    // Sea names
    this.drawSeaNames();

    // Selected army halo (re-render every frame to animate)
    if (selArmy) {
      const c = MAP.counties[selArmy.countyId];
      if (c) {
        const x = c.cx * SCALE, y = c.cy * SCALE;
        const pulse = 12 + Math.sin(Date.now() / 260) * 2;
        ctx.strokeStyle = 'rgba(255,226,140,0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Battle flashes
    for (const c of MAP.counties) {
      const battle = game.armies?.filter(a => a.countyId === c.id).map(a => a.realmId);
      if (!battle || new Set(battle).size < 2) continue;
      const x = c.cx * SCALE, y = c.cy * SCALE;
      const t = Date.now() / 180;
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = 'rgba(255,170,80,0.85)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const ang = t + i * Math.PI / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 8, Math.sin(ang) * 8);
        ctx.lineTo(Math.cos(ang) * 15, Math.sin(ang) * 15);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawArmyMarker(a, c, index, total) {
    const ctx = this.ctx;
    const isPlayer = a.realmId === this.game.playerRealmId;
    const realm = this.game.realms[a.realmId];
    const color = realm?.color || '#b03a3a';
    const x = c.cx * SCALE + (index - (total - 1) / 2) * 18;
    const y = c.cy * SCALE - 14;
    const selected = a.id === this.selectedArmy;
    // pole
    ctx.fillStyle = 'rgba(18,15,11,0.9)';
    ctx.fillRect(x - 1, y - 12, 2, 26);
    // flag
    ctx.fillStyle = '#18130e';
    ctx.fillRect(x - 1, y - 16, 20, 13);
    ctx.fillStyle = color;
    ctx.fillRect(x, y - 15, 18, 11);
    ctx.fillStyle = shade(color, 28);
    ctx.fillRect(x, y - 15, 18, 2);
    ctx.fillStyle = 'rgba(20,16,12,0.8)';
    ctx.fillRect(x + 7, y - 11, 4, 4);
    if (isPlayer) {
      ctx.strokeStyle = selected ? '#ffe28a' : 'rgba(255,226,138,0.65)';
      ctx.lineWidth = selected ? 3 : 1;
      ctx.strokeRect(x - 1.5, y - 16.5, 21, 14);
    }
    // troop label
    const label = `${Math.round(a.troops / 100) / 10}k`;
    ctx.font = 'bold 9px Silkscreen, monospace';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(15,12,9,0.88)';
    ctx.fillRect(x + 1, y + 1, tw + 6, 10);
    ctx.fillStyle = isPlayer ? '#ffe9ae' : '#f0e3c4';
    ctx.fillText(label, x + 4, y + 9);
  }

  paintCounty(id, fill, stroke, strokeW) {
    const b = BOUNDS[id];
    if (!b || b.x1 < 0) return;
    const ctx = this.ctx;
    ctx.fillStyle = fill;
    for (let y = b.y0; y <= b.y1; y++) {
      let run = -1;
      for (let x = b.x0; x <= b.x1 + 1; x++) {
        const inside = x <= b.x1 && IDS[y * W + x] === id;
        if (inside && run < 0) run = x;
        if (!inside && run >= 0) {
          ctx.fillRect(run * SCALE, y * SCALE, (x - run) * SCALE, SCALE);
          run = -1;
        }
      }
    }
    if (!stroke) return;
    ctx.fillStyle = stroke;
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        if (IDS[y * W + x] !== id) continue;
        const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1 ||
          IDS[y * W + x - 1] !== id || IDS[y * W + x + 1] !== id ||
          IDS[(y - 1) * W + x] !== id || IDS[(y + 1) * W + x] !== id;
        if (edge) ctx.fillRect(x * SCALE - (strokeW - 2) / 2, y * SCALE - (strokeW - 2) / 2, strokeW, strokeW);
      }
    }
  }

  drawRealmLabels() {
    const game = this.game;
    const ctx = this.ctx;
    const groups = new Map();
    for (const c of MAP.counties) {
      const realmId = game.counties[c.id]?.realmId || c.realmId;
      if (!groups.has(realmId)) groups.set(realmId, []);
      groups.get(realmId).push(c);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [realmId, list] of groups) {
      const realm = game.realms[realmId];
      if (!realm) continue;
      const count = list.length;
      if (count < 2 && this.zoom < 1.3) continue;
      if (count < 4 && this.zoom < 0.85) continue;
      let cx = 0, cy = 0, weight = 0;
      for (const c of list) { const w = Math.max(12, c.area); cx += c.cx * w; cy += c.cy * w; weight += w; }
      cx = cx / weight * SCALE; cy = cy / weight * SCALE;
      const isPlayer = realmId === game.playerRealmId;
      const font = Math.max(11, Math.min(24, Math.round((6 + Math.sqrt(count) * 3.2) * SCALE * 0.55)));
      ctx.font = `${isPlayer ? 'bold ' : ''}${font}px Silkscreen, monospace`;
      const label = (realm.short || realm.name).toUpperCase();
      ctx.fillStyle = 'rgba(18,14,10,0.62)';
      ctx.fillText(label, cx + 1.5, cy + 1.5);
      ctx.fillStyle = isPlayer ? '#ffe7a8' : 'rgba(244,232,198,0.9)';
      ctx.fillText(label, cx, cy);
      // Player underline
      if (isPlayer) {
        const w = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(255,218,120,0.55)';
        ctx.fillRect(cx - w / 2, cy + font * 0.62, w, Math.max(1, SCALE * 0.7));
      }
    }
  }

  drawCountyLabels() {
    const game = this.game;
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.max(8, Math.round(8 + this.zoom * 4))}px Pixelify Sans, sans-serif`;
    for (const c of MAP.counties) {
      const county = game.counties[c.id];
      if (!county) continue;
      if (county.dev < 5 && c.id !== this.selectedCounty && c.id !== this.hoverCounty) continue;
      if (c.id !== this.selectedCounty && c.id !== this.hoverCounty && this.zoom < 1.4) continue;
      const x = c.cx * SCALE, y = c.cy * SCALE;
      ctx.fillStyle = 'rgba(18,14,10,0.72)';
      ctx.fillText(c.name, x + 1, y + 1);
      ctx.fillStyle = c.id === this.selectedCounty ? '#ffe08a' : 'rgba(244,235,212,0.86)';
      ctx.fillText(c.name, x, y);
    }
  }

  drawSeaNames() {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 12px Pixelify Sans, serif';
    ctx.fillStyle = 'rgba(175,205,218,0.24)';
    for (const [text, x, y, rot] of SEA_LABELS) {
      ctx.save();
      ctx.translate(x * SCALE, y * SCALE);
      ctx.rotate(rot);
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
}

function mixRgb(v, target, t) {
  return Math.round(v * (1 - t) + target * t);
}
