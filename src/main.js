// Crown & Conquest — browser shell.
// The simulation lives in game/state.js and game/sim.js; this module renders it.
import { WORLD } from './data/world.js';
import { MAP } from './data/mapdata.js';
import {
  createGame, dateStr, seasonOf, fmt, fmtSigned, pct, clamp,
  player, playerRealm, charById, realmById, countyById, titleById,
  terrainInfo, religionInfo, cultureInfo, traitInfo, traitNames,
  effectiveStat, ageOf, charRealm, countyRealm, countyTax, countyLevy,
  countyFort, realmVassals, demesneCounties, councilor, titleDisplay,
  titleCounties, titleCreationRequirement, rankName, governmentName,
  opinionLabel, opinionColor, opinionOf, realmMaxLevy, realmStandingArmy,
  realmAverageControl, realmIncome, realmExpense, addClaim, changeGold, changePrestige
} from './game/state.js';
import {
  ensureSimState, advanceDays, advanceOneMonth, daysUntilNextMonth,
  raiseArmy, availableLevy, disbandArmy, orderArmyMove, armyStrength,
  declareWar, warForPlayer, playerWarOptions, proposePeace, acceptAiPeace,
  startCouncilTask, cancelCouncilTask, councilTaskInfo, councilCandidates,
  setCouncilor, setLaw, buildBuilding, grantCountyTo, grantCandidates,
  marriageCandidates, arrangeMarriage, titleCandidates, createTitle, buyLegacy,
  nameHeir, resolvePendingEvent, realmRelation, relationLabel, realmSummary,
  unreadCount, markNotificationsRead, notify, chronicle, SPEEDS
} from './game/sim.js';
import {
  COUNCIL_SEATS, COUNCIL_TASKS, LAWS, BUILDINGS, CASUS_BELLI, DIFFICULTY
} from './game/data.js';
import { MapView } from './ui/map.js';
import { portraitSVG, coatSVG, shade, mix } from './ui/art.js';
import { icon } from './ui/icons.js';

// ---------------------------------------------------------------------------
// Constants and tiny state
// ---------------------------------------------------------------------------
const SAVE_KEY = 'crown_conquest_save_v1';
const TABS = [
  { id: 'realm', name: 'Realm', icon: 'crown' },
  { id: 'character', name: 'Character', icon: 'people' },
  { id: 'council', name: 'Council', icon: 'scales' },
  { id: 'dynasty', name: 'Dynasty', icon: 'laurel' },
  { id: 'titles', name: 'Titles', icon: 'claim' },
  { id: 'diplomacy', name: 'Diplomacy', icon: 'handshake' },
  { id: 'war', name: 'War', icon: 'sword' },
  { id: 'laws', name: 'Realm Law', icon: 'scroll' },
  { id: 'county', name: 'County', icon: 'map' },
  { id: 'chronicle', name: 'Chronicle', icon: 'book' }
];
const MAP_MODES = [
  { id: 'political', name: 'Political', icon: 'crown' },
  { id: 'terrain', name: 'Terrain', icon: 'mountain' },
  { id: 'religion', name: 'Faith', icon: 'cross' },
  { id: 'culture', name: 'Culture', icon: 'people' },
  { id: 'development', name: 'Development', icon: 'hammer' }
];
const LEGACIES = {
  war: { name: 'War', icon: 'sword', desc: '+1 Martial for the ruler each level.' },
  law: { name: 'Law', icon: 'scales', desc: 'Your house is known for just rule.' },
  guile: { name: 'Guile', icon: 'dagger', desc: '+1 Intrigue for the ruler each level.' },
  learning: { name: 'Learning', icon: 'book', desc: '+1 Learning for the ruler each level.' },
  glory: { name: 'Glory', icon: 'laurel', desc: 'Your name echoes through the ages.' }
};
const FEATURED = ['england', 'france', 'hre', 'byzantium', 'normandy', 'norway', 'denmark', 'sicily', 'leon', 'seljuk', 'kiev', 'papal'];
const COUNTY_COUNTS = (() => {
  const m = {};
  for (const c of WORLD.COUNTIES) m[c.realm] = (m[c.realm] || 0) + 1;
  return m;
})();
const REALM_COLORS = (() => {
  const m = {};
  for (const r of WORLD.REALMS) m[r.id] = r.color;
  return m;
})();

let game = null;
let mapView = null;
let idsRaster = null;
let rafId = 0;
let lastFrame = 0, lastMapDraw = 0, lastChrome = 0, lastPanel = 0, lastAutosave = 0;
let tickAccum = 0;

function defaultUI() {
  return {
    titleRealmId: 'england',
    tab: 'realm',
    selectedCharId: null,
    panelOpen: false,
    modal: null,
    chronicleTab: 'notifications',
    eventResult: null,
    eventModalId: null,
    gameOverShown: false,
    pick: null,
    seenNotif: new Set(),
    lastSaveAt: 0,
    contextCounty: null
  };
}
let ui = defaultUI();

// DOM references (the script is loaded at the end of <body>)
const $ = sel => document.querySelector(sel);
const el = {
  titleScreen: $('#title-screen'), gameScreen: $('#game-screen'),
  titleMap: $('#title-map'), realmCards: $('#realm-cards'),
  selectedDetail: $('#selected-realm-detail'), startBtn: $('#start-game'),
  continueBtn: $('#continue-game'),
  topbar: $('#topbar'), sideRail: $('#side-rail'), mapShell: $('#map-shell'),
  mapViewport: $('#map-viewport'), mapCanvas: $('#map-canvas'),
  mapModes: $('#map-modes'), mapLegend: $('#map-legend'), bottomBar: $('#bottom-bar'),
  armyHint: $('#army-hint'), countyTooltip: $('#county-tooltip'),
  sidePanel: $('#side-panel'), panelHead: $('#panel-head'), panelBody: $('#panel-body'),
  modalLayer: $('#modal-layer'), modal: $('#modal'), backdrop: $('#modal-backdrop'),
  toastLayer: $('#toast-layer'), tooltip: $('#tooltip'), loreIcon: $('#lore-icon')
};

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const ico = (name, cls = '') => icon(name, cls);
const num = (n, d = 0) => fmt(n, d);
const signed = (n, d = 0) => fmtSigned(n, d);
const pctInt = n => Math.round(n) + '%';
const pctClamp = n => clamp(Math.round(n), 0, 100);

function avatar(ch, size = 44, realm = null) {
  if (!ch) return `<span class="avatar avatar-empty" style="--avatar-size:${size}px">${ico('people')}</span>`;
  const r = realm || (ch.realmId ? game?.realms?.[ch.realmId] : null);
  return `<span class="avatar" style="--avatar-size:${size}px">${portraitSVG(ch, { realmColor: r?.color, age: game ? ageOf(game, ch) : 30 })}</span>`;
}
function coat(realm, size = 32) {
  if (!realm) return `<span class="coat coat-empty" style="--coat-size:${size}px"></span>`;
  return `<span class="coat" style="--coat-size:${size}px">${coatSVG(realm)}</span>`;
}
function swatch(color, size = 12) {
  return `<span class="swatch" style="--sw:${size}px;--sw-color:${color}"></span>`;
}
function meter(value, max = 100, cls = '', label = '') {
  const w = pctClamp(max ? value / max * 100 : 0);
  return `<div class="meter ${cls}"><span style="width:${w}%"></span>${label ? `<em>${esc(label)}</em>` : ''}</div>`;
}
function meterRow(label, value, max = 100, cls = '') {
  return `<div class="meter-row"><span>${esc(label)}</span><div class="meter ${cls}"><span style="width:${pctClamp(max ? value / max * 100 : 0)}%"></span></div><b>${Math.round(value)}${max === 100 ? '%' : '/' + Math.round(max)}</b></div>`;
}
function charLink(ch, opts = {}) {
  if (!ch) return '<span class="muted">—</span>';
  const realm = charRealm(game, ch.id);
  return `<button type="button" class="char-link ${opts.class || ''}" data-action="select-char" data-char="${esc(ch.id)}">
    ${avatar(ch, opts.size || 24, realm)}<span>${esc(ch.name)}${ch.dynasty ? ` <i>${esc(ch.dynasty)}</i>` : ''}</span>
  </button>`;
}
function countyLink(c, opts = {}) {
  if (!c) return '<span class="muted">—</span>';
  const realm = game?.realms?.[c.realmId];
  return `<button type="button" class="county-link" data-action="select-county" data-county="${c.id}">
    ${realm ? coat(realm, opts.size || 20) : ''}<span>${esc(c.name)}</span></button>`;
}
function titleName(gameRef, t) {
  if (!t) return '—';
  if (t.type === 'county') return gameRef.counties[t.id]?.name || 'County';
  return gameRef.titles[t.id]?.name || t.name || '—';
}
function titleOfChar(ch) {
  if (!ch) return 'Nobody';
  const list = (ch.titles || []).map(t => {
    if (t.type === 'county') {
      const c = game?.counties?.[t.id];
      return c ? { type: 'county', name: c.name } : null;
    }
    const ttl = game?.titles?.[t.id];
    return ttl ? { type: ttl.type, name: ttl.name } : null;
  }).filter(Boolean);
  const order = { empire: 0, kingdom: 1, duchy: 2, county: 3 };
  list.sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9));
  const t = list[0];
  if (t) {
    const prefix = t.type === 'county' ? (ch.gender === 'f' ? 'Countess' : 'Count')
      : t.type === 'duchy' ? (ch.gender === 'f' ? 'Duchess' : 'Duke')
        : t.type === 'kingdom' ? (ch.gender === 'f' ? 'Queen' : 'King')
          : (ch.gender === 'f' ? 'Empress' : 'Emperor');
    return `${prefix} of ${t.name}`;
  }
  if (ch.councilSeat) return `Councilor of ${game?.realms?.[ch.realmId]?.short || ''}`.trim();
  if (ch.isRuler) return 'Ruler';
  if (ch.realmId && ch.id !== game?.realms?.[ch.realmId]?.rulerId) return 'Courtier';
  return 'Landless';
}
function realmOfChar(ch) {
  if (!ch) return null;
  return charRealm(game, ch.id) || (ch.realmId ? game?.realms?.[ch.realmId] : null);
}
function charStatus(ch) {
  if (!ch) return 'Unknown';
  if (!ch.alive) return `Died ${ch.deathYear || ''}`.trim();
  return `${ageOf(game, ch)} years`;
}
function relTone(v) {
  if (v >= 45) return 'good'; if (v >= 10) return 'fair';
  if (v > -25) return 'meh'; if (v > -60) return 'bad'; return 'awful';
}
function statusTag(text, cls = '') { return `<span class="tag ${cls}">${esc(text)}</span>`; }
function empty(text, iconName = 'scroll') {
  return `<div class="empty-state">${ico(iconName, 'empty-icon')}<p>${esc(text)}</p></div>`;
}
function diag(value, cls = '') {
  return `<span class="diag ${cls}">${'◆'.repeat(Math.max(0, Math.min(5, value)))}${'◇'.repeat(Math.max(0, 5 - value))}</span>`;
}

// ---------------------------------------------------------------------------
// Title screen
// ---------------------------------------------------------------------------
function buildTitleMap() {
  const canvas = el.titleMap;
  if (!canvas) return;
  const W = MAP.w, H = MAP.h, S = 2;
  canvas.width = W * S; canvas.height = H * S;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const off = document.createElement('canvas');
  off.width = W; off.height = H;
  const octx = off.getContext('2d');
  const img = octx.createImageData(W, H);
  const ids = new Uint16Array(W * H);
  let p = 0;
  for (let i = 0; i < MAP.rle.length; i += 2) {
    const v = MAP.rle[i], n = MAP.rle[i + 1];
    ids.fill(v, p, p + n); p += n;
  }
  const noise = (x, y) => {
    let h = (x * 374761393 + y * 668265263) ^ (x * y * 69069);
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0);
  };
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const realmHex = {};
  for (const r of WORLD.REALMS) realmHex[r.id] = hex(r.color);
  const data = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, v = ids[i], o = i * 4;
      let rgb;
      if (v === MAP.sea) {
        const t = y / H;
        const n = noise(x, y) % 17;
        rgb = [14 + Math.round(t * 10) + n % 4, 32 + Math.round(t * 12) + n % 5, 44 + Math.round(t * 13) + n % 6];
      } else if (v === MAP.waste) {
        const n = noise(x, y) % 9;
        rgb = [64 + n, 56 + n, 43 + n];
      } else if (v >= 60000) {
        const n = noise(x, y) % 13;
        rgb = [16 + n % 4, 36 + n % 5, 48 + n % 6];
      } else {
        const c = MAP.counties[v];
        const base = realmHex[c?.realmId] || [122, 106, 78];
        const parch = [176, 158, 118];
        const terrain = c?.terrain;
        let tint = 0.46;
        if (terrain === 'mountains') tint = 0.6;
        if (terrain === 'forest' || terrain === 'taiga') tint = 0.5;
        if (terrain === 'desert' || terrain === 'steppe') tint = 0.3;
        rgb = base.map((q, k) => Math.round(q * tint + parch[k] * (1 - tint)));
        if (terrain === 'mountains') rgb = rgb.map(q => q * 0.82 + 22);
        else if (terrain === 'forest' || terrain === 'taiga') rgb = rgb.map(q => q * 0.74);
        else if (terrain === 'hills') rgb = rgb.map(q => q * 0.9 + 8);
        const n = (noise(x, y) % 9) - 4;
        rgb = rgb.map(q => q + n);
      }
      data[o] = clamp(rgb[0], 0, 255); data[o + 1] = clamp(rgb[1], 0, 255); data[o + 2] = clamp(rgb[2], 0, 255); data[o + 3] = 255;
    }
  }
  // borders and coastline
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, v = ids[i], o = i * 4;
      if (v >= 60000) continue;
      const right = x + 1 < W ? ids[i + 1] : v;
      const down = y + 1 < H ? ids[i + W] : v;
      const coast = right >= 60000 || down >= 60000;
      if (coast) {
        data[o] = Math.round(data[o] * 0.34); data[o + 1] = Math.round(data[o + 1] * 0.42); data[o + 2] = Math.round(data[o + 2] * 0.46);
        continue;
      }
      if (right !== v || down !== v) {
        const a = MAP.counties[v], b = MAP.counties[right !== v ? right : down];
        if (a && b && a.realmId !== b.realmId) {
          data[o] = 226; data[o + 1] = 193; data[o + 2] = 124;
        } else {
          data[o] = Math.round(data[o] * 0.64); data[o + 1] = Math.round(data[o + 1] * 0.58); data[o + 2] = Math.round(data[o + 2] * 0.52);
        }
      }
    }
  }
  octx.putImageData(img, 0, 0);
  ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
}

function renderRealmPicker() {
  const realms = [...WORLD.REALMS].sort((a, b) => {
    const fa = FEATURED.indexOf(a.id), fb = FEATURED.indexOf(b.id);
    if (fa >= 0 || fb >= 0) return (fa < 0 ? 99 : fa) - (fb < 0 ? 99 : fb);
    const order = { empire: 0, kingdom: 1, duchy: 2, county: 3 };
    return (order[a.rank] - order[b.rank]) || a.short.localeCompare(b.short);
  });
  if (!ui.titleRealmId || !realms.some(r => r.id === ui.titleRealmId)) ui.titleRealmId = 'england';
  el.realmCards.innerHTML = realms.map(r => {
    const sel = r.id === ui.titleRealmId;
    const rd = r.rulerData || {};
    return `<button type="button" class="realm-card ${sel ? 'selected' : ''}" role="option" aria-selected="${sel}" data-action="select-realm" data-realm="${esc(r.id)}" style="--realm-color:${r.color}">
      ${coatSVG(r)}
      <span class="rc-copy"><strong>${esc(r.short)}</strong><small>${esc(rd.name || 'Unknown ruler')}</small></span>
      <span class="rc-meta"><em>${esc(rankName(r.rank))}</em>${diag(r.difficulty || 1)}</span>
    </button>`;
  }).join('');

  const r = WORLD.REALMS.find(x => x.id === ui.titleRealmId) || WORLD.REALMS[0];
  const rd = r.rulerData || {};
  const counts = COUNTY_COUNTS[r.id] || 0;
  el.selectedDetail.innerHTML = `
    <div class="sd-top">
      ${coatSVG(r)}
      <div><span class="kicker">${esc(rankName(r.rank))} · ${esc(governmentName(r.government))}</span>
      <h3>${esc(r.name)}</h3>
      <p class="sd-ruler">${esc(rd.name || 'Unknown')}${rd.dynasty ? ' ' + esc(rd.dynasty) : ''}${rd.age ? `, aged ${rd.age}` : ''}</p></div>
    </div>
    <p class="sd-blurb">${esc(r.blurb || '')}</p>
    <div class="sd-stats">
      <span><b>${counts}</b><i>counties</i></span>
      <span><b>${diag(r.difficulty || 1)}</b><i>difficulty</i></span>
      <span><b>${esc(religionInfo(r.religion).short)}</b><i>faith</i></span>
      <span><b>${esc(cultureInfo(r.culture).name)}</b><i>culture</i></span>
    </div>`;
  el.startBtn.disabled = !r;
}

function refreshContinue() {
  if (!el.continueBtn) return;
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) { el.continueBtn.hidden = true; return; }
  try {
    const saved = JSON.parse(raw);
    const g = saved?.game;
    const r = g?.realms?.[g.playerRealmId];
    el.continueBtn.hidden = false;
    el.continueBtn.textContent = r ? `Continue ${r.short} · ${g.date?.y || ''}` : 'Continue Reign';
  } catch {
    el.continueBtn.hidden = true;
  }
}

function showTitle() {
  el.gameScreen.hidden = true;
  el.titleScreen.hidden = false;
  document.body.dataset.screen = 'title';
  el.modalLayer.hidden = true;
  ui.modal = null;
  if (mapView) mapView.setGame(null);
  refreshContinue();
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------
// Game lifecycle & saves
// ---------------------------------------------------------------------------
function resetGameUI(g) {
  return {
    ...defaultUI(),
    titleRealmId: ui.titleRealmId,
    tab: 'realm',
    panelOpen: true,
    selectedCharId: g.playerId,
    lastSaveAt: Date.now()
  };
}
function initSeen(g) {
  ui.seenNotif = new Set((g.notifications || []).map(n => n.id));
}

function startGame(realmId) {
  try {
    const g = createGame(realmId);
    ensureSimState(g);
    g.paused = true;
    g.speed = g.speed || 1;
    game = g;
    ui = resetGameUI(g);
    initSeen(g);
    if (!g.selectedCountyId && g.realms[g.playerRealmId]) g.selectedCountyId = g.realms[g.playerRealmId].capitalId;
    el.titleScreen.hidden = true;
    el.gameScreen.hidden = false;
    document.body.dataset.screen = 'game';
    mountMap();
    renderAll(true);
    const p = player(g), r = playerRealm(g);
    toast(`The reign of ${p.name} ${p.dynasty} over ${r.short} begins.`, 'gold', 'crown');
    setTimeout(() => {
      if (mapView) { mapView.resize(); mapView.fit(); }
      toast('The realm is paused. Press Space to let time run.', 'info', 'hourglass');
    }, 350);
  } catch (err) {
    console.error(err);
    toast('The chroniclers failed to open this realm. ' + err.message, 'danger', 'skull');
  }
}

function loadGame() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) { toast('No saved reign was found.', 'danger', 'skull'); return; }
  try {
    const saved = JSON.parse(raw);
    const g = saved.game;
    if (!g || !g.realms || !g.playerRealmId || !g.chars || !g.chars[g.playerId]) throw new Error('The save is incomplete.');
    ensureSimState(g);
    g.paused = true;
    g.speed = g.speed || 1;
    g._simReady = true;
    game = g;
    ui = resetGameUI(g);
    initSeen(g);
    if (!g.selectedCountyId && g.realms[g.playerRealmId]) g.selectedCountyId = g.realms[g.playerRealmId].capitalId;
    el.titleScreen.hidden = true;
    el.gameScreen.hidden = false;
    document.body.dataset.screen = 'game';
    mountMap();
    renderAll(true);
    setTimeout(() => { if (mapView) { mapView.resize(); mapView.fit(); } }, 80);
    toast(`The reign of ${player(g).name} ${player(g).dynasty} continues.`, 'gold', 'crown');
  } catch (err) {
    console.error(err);
    toast('That save could not be read. ' + err.message, 'danger', 'skull');
  }
}

function saveGame(silent = false) {
  if (!game) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, savedAt: Date.now(), game }));
    ui.lastSaveAt = Date.now();
    if (!silent) toast('Your reign has been committed to the chronicle.', 'good', 'save');
  } catch (err) {
    toast('The save could not be written. ' + err.message, 'danger', 'skull');
  }
}

function backToTitle() {
  closeModal(true);
  game = null;
  ui = defaultUI();
  el.gameScene = null;
  hideContextMenu();
  showTitle();
}

function mountMap() {
  if (!mapView) {
    mapView = new MapView(el.mapCanvas, game, {
      onCountyClick: (id) => onCountyClick(id),
      onCountyRightClick: (id, e) => showContextMenu(id, e),
      onArmyClick: (id) => selectArmy(id),
      onHover: (id, e) => onHoverCounty(id, e),
      onBackgroundClick: () => hideContextMenu()
    });
  } else {
    mapView.setGame(game);
  }
  mapView.mode = game?.mapMode || 'political';
  mapView.setMode(mapView.mode);
  mapView.setSelection(game?.selectedCountyId ?? null);
  mapView.setSelectedArmy(game?.selectedArmyId ?? null);
  mapView.dirty = true;
}

// ---------------------------------------------------------------------------
// Chrome rendering
// ---------------------------------------------------------------------------
function renderAll(force = false) {
  if (!game) return;
  renderTopbar();
  renderRail();
  renderMapModes();
  renderLegend();
  renderBottomBar();
  renderPanel(true);
  if (force) { syncOverlays(); }
}

function renderTopbar() {
  if (!game) return;
  const p = player(game), r = playerRealm(game);
  if (!p || !r) return;
  const s = realmSummary(game);
  const net = s.net;
  const avail = Math.max(0, s.levy - s.standing);
  const unread = unreadCount(game);
  const paused = !!game.paused || !!game.pendingEvent;
  const date = dateStr(game);
  const season = seasonOf(game);
  const speed = SPEEDS.find(x => x.id === game.speed) || SPEEDS[0];
  el.topbar.innerHTML = `
    <button type="button" class="tb-brand" data-action="tab" data-tab="realm" title="Realm overview">
      ${coat(r, 42)}
      <span class="tb-brand-copy"><em>${esc(rankName(r.rank))}</em><strong>${esc(r.short)}</strong></span>
    </button>
    <button type="button" class="tb-ruler" data-action="tab" data-tab="character" title="Your character">
      ${avatar(p, 38, r)}
      <span class="tb-ruler-copy"><strong>${esc(p.name)} ${esc(p.dynasty)}</strong><em>${esc(titleOfChar(p))}</em></span>
    </button>
    <div class="tb-stats">
      <div class="stat-chip" title="Treasury and monthly balance">
        ${ico('coin', 'stat-ico coin')}<span><em>Treasury</em><strong>${num(r.gold, 1)}</strong><i class="${net >= 0 ? 'pos' : 'neg'}">${signed(net, 1)}/mo</i></span>
      </div>
      <div class="stat-chip" title="Levies: available / maximum">
        ${ico('banner', 'stat-ico')}<span><em>Levies</em><strong>${num(avail)}</strong><i class="muted">of ${num(s.levy)}</i></span>
      </div>
      <div class="stat-chip" title="Prestige">
        ${ico('star', 'stat-ico gold')}<span><em>Prestige</em><strong>${num(r.prestige)}</strong><i class="muted">renown ${num(game.dynasty.renown, 0)}</i></span>
      </div>
      <div class="stat-chip" title="Piety">
        ${ico('cross', 'stat-ico')}<span><em>Piety</em><strong>${num(r.piety)}</strong><i class="muted">${esc(religionInfo(r.religion).short)}</i></span>
      </div>
      <div class="stat-chip stat-control" title="Average control across the realm">
        ${ico('shield', 'stat-ico')}<span><em>Control</em><strong>${pctInt(s.control)}</strong><i class="muted">${r.countyIds.length} counties</i></span>
      </div>
    </div>
    <div class="tb-right">
      <div class="tb-date" title="${esc(season)}">
        <span class="date-main">${esc(date)}</span>
        <span class="date-sub">Anno Domini · ${esc(season)}</span>
      </div>
      <div class="tb-clock">
        <button type="button" class="clock-btn ${paused ? 'is-paused' : 'is-running'}" data-action="toggle-pause" title="${paused ? 'Resume time (Space)' : 'Pause time (Space)'}">
          ${ico(paused ? 'play' : 'pause')}
        </button>
        <div class="speed-pips" role="group" aria-label="Game speed">
          ${SPEEDS.map(sp => `<button type="button" class="speed-pip ${game.speed === sp.id ? 'on' : ''}" data-action="speed" data-speed="${sp.id}" title="${sp.label} speed">${'▮'.repeat(sp.pips)}</button>`).join('')}
        </div>
        <button type="button" class="clock-btn tiny" data-action="step-month" title="Advance one month">${ico('arrowRight')}</button>
      </div>
      <div class="tb-actions">
        <button type="button" class="icon-btn bell" data-action="open-chronicle" title="Notifications">
          ${ico('bell')}${unread ? `<span class="badge">${unread > 9 ? '9+' : unread}</span>` : ''}
        </button>
        <button type="button" class="icon-btn" data-action="tab" data-tab="chronicle" title="Chronicle">${ico('book')}</button>
        <button type="button" class="icon-btn" data-action="save-game" title="Save reign (S)">${ico('save')}</button>
        <button type="button" class="icon-btn" data-action="open-help" title="How to play">${ico('help')}</button>
      </div>
    </div>`;
}

function renderRail() {
  const top = TABS.slice(0, -1).map(t => `
    <button type="button" class="rail-btn ${ui.tab === t.id ? 'active' : ''}" data-action="tab" data-tab="${t.id}" title="${esc(t.name)}">
      ${ico(t.icon)}<span>${esc(t.name)}</span>
    </button>`).join('');
  el.sideRail.innerHTML = `
    <div class="rail-mark" aria-hidden="true">${ico('crown')}<b>C&amp;C</b></div>
    <div class="rail-nav">${top}</div>
    <div class="rail-foot">
      <button type="button" class="rail-btn ${ui.tab === 'chronicle' ? 'active' : ''}" data-action="tab" data-tab="chronicle" title="Chronicle">${ico('book')}<span>Chronicle</span></button>
      <button type="button" class="rail-btn" data-action="open-help" title="How to play">${ico('help')}<span>Help</span></button>
    </div>`;
}

function renderMapModes() {
  el.mapModes.innerHTML = MAP_MODES.map(m => `
    <button type="button" class="map-mode ${mapView?.mode === m.id ? 'on' : ''}" data-action="map-mode" data-mode="${m.id}" title="${esc(m.name)} view">
      ${ico(m.icon)}<span>${esc(m.name)}</span>
    </button>`).join('');
}

function renderLegend() {
  if (!game) return;
  const mode = mapView?.mode || 'political';
  let rows = [];
  if (mode === 'political' || mode === 'development') {
    if (mode === 'development') {
      rows = [`<div class="legend-dev"><span>1</span><i></i><span>12</span></div><div class="legend-note">County development</div>`];
    } else {
      const counts = {};
      for (const c of game.counties) counts[c.realmId] = (counts[c.realmId] || 0) + 1;
      const list = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 7);
      if (!list.some(([id]) => id === game.playerRealmId)) {
        const n = counts[game.playerRealmId] || 0;
        if (n) list.push([game.playerRealmId, n]);
      }
      rows = list.map(([id, n]) => {
        const r = game.realms[id];
        if (!r) return '';
        return `<div class="legend-row ${id === game.playerRealmId ? 'you' : ''}">${swatch(r.color, 11)}<span>${esc(r.short)}</span><i>${n}</i></div>`;
      });
    }
  } else if (mode === 'terrain') {
    rows = ['plains', 'farmland', 'forest', 'hills', 'mountains', 'marsh', 'desert', 'steppe'].map(k => {
      const t = terrainInfo({ terrain: k });
      return `<div class="legend-row">${swatch(t.color, 11)}<span>${esc(t.name)}</span></div>`;
    });
  } else if (mode === 'religion') {
    rows = ['catholic', 'orthodox', 'sunni', 'shia', 'pagan'].map(k => {
      const rr = religionInfo(k);
      return `<div class="legend-row">${swatch(rr.color, 11)}<span>${esc(rr.name)}</span></div>`;
    });
  } else if (mode === 'culture') {
    const counts = {};
    for (const c of game.counties) counts[c.culture] = (counts[c.culture] || 0) + 1;
    rows = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, n]) => {
      const cu = cultureInfo(k);
      return `<div class="legend-row">${swatch(cu.color, 11)}<span>${esc(cu.name)}</span><i>${n}</i></div>`;
    });
  }
  el.mapLegend.innerHTML = `<div class="legend-head">${esc(MAP_MODES.find(m => m.id === mode)?.name || 'Map')}</div>${rows.join('')}
    <div class="legend-sep"></div>
    <div class="legend-row legend-note">${swatch('#f2e7bc', 11)}<span>Realm border</span></div>
    <div class="legend-row legend-note"><span class="legend-hatch"></span><span>Occupied</span></div>`;
}

function renderBottomBar() {
  if (!game) return;
  const c = game.selectedCountyId != null ? game.counties[game.selectedCountyId] : null;
  const selArmy = game.selectedArmyId ? game.armies.find(a => a.id === game.selectedArmyId) : null;
  let left = '';
  if (c) {
    const r = game.realms[c.realmId];
    const holder = game.chars[c.holderId];
    const occ = c.occupiedBy ? game.realms[c.occupiedBy] : null;
    left = `<button type="button" class="bb-county" data-action="tab" data-tab="county">
      ${coat(r, 30)}
      <span class="bb-copy"><strong>${esc(c.name)}</strong><em>${esc(r?.short || 'Unknown')} · ${esc(holder ? `${holder.name} ${holder.dynasty}` : 'Unheld')}</em></span>
      <span class="bb-facts">
        <span title="Development"><b>${c.dev}</b><i>dev</i></span>
        <span title="Control"><b>${Math.round(c.control)}%</b><i>control</i></span>
        <span title="Levy"><b>${num(countyLevy(game, c))}</b><i>levy</i></span>
      </span>
      ${occ ? `<span class="tag danger">Occupied by ${esc(occ.short)}</span>` : ''}
    </button>`;
  } else {
    left = `<div class="bb-hint">${ico('map')} Select a county on the map to inspect it.</div>`;
  }
  const wars = warForPlayer(game);
  let right = '';
  if (selArmy) {
    const loc = game.counties[selArmy.countyId];
    right = `<div class="bb-army">${ico('banner')}<span><strong>${esc(selArmy.name)}</strong><em>${num(selArmy.troops)} men · ${esc(loc?.name || '')}</em></span>
      <button type="button" class="mini-btn" data-action="march-army">March…</button></div>`;
  } else if (wars.length) {
    const w = wars[0];
    const opts = playerWarOptions(game, w);
    right = `<button type="button" class="bb-war" data-action="tab" data-tab="war">
      ${ico('sword')}<span><strong>${esc(w.attacker === game.playerRealmId ? game.realms[w.defender]?.short : game.realms[w.attacker]?.short) || 'War'}</strong>
      <em>${esc(CASUS_BELLI[w.cb]?.name || 'War')} · ${opts.score >= 0 ? '+' : ''}${Math.round(opts.score)}</em></span>
      <span class="mini-score"><i style="width:${clamp((opts.score + 100) / 2, 0, 100)}%"></i></span>
    </button>`;
  } else {
    right = `<div class="bb-hint">${ico('hourglass')} ${game.paused ? 'Time is paused' : 'Time is passing'} · ${esc((SPEEDS.find(s => s.id === game.speed) || SPEEDS[0]).label)}</div>`;
  }
  el.bottomBar.innerHTML = `${left}${right}`;
}

// ---------------------------------------------------------------------------
// Side panel
// ---------------------------------------------------------------------------
function panelShell(iconName, kicker, title, sub, body, extra = '') {
  el.panelHead.innerHTML = `
    <div class="panel-emblem">${extra || ico(iconName, 'panel-ico')}</div>
    <div class="panel-titles"><span class="kicker">${esc(kicker)}</span><h2>${esc(title)}</h2><p>${esc(sub)}</p></div>
    <button type="button" class="panel-close" data-action="close-panel" title="Close panel">${ico('close')}</button>`;
  el.panelBody.innerHTML = body;
  el.sidePanel.classList.toggle('open', !!ui.panelOpen);
}

function renderPanel(force = false) {
  if (!game) return;
  const scroll = el.panelBody.scrollTop;
  switch (ui.tab) {
    case 'character': panelCharacter(); break;
    case 'council': panelCouncil(); break;
    case 'dynasty': panelDynasty(); break;
    case 'titles': panelTitles(); break;
    case 'diplomacy': panelDiplomacy(); break;
    case 'war': panelWar(); break;
    case 'laws': panelLaws(); break;
    case 'county': panelCounty(); break;
    case 'chronicle': panelChronicle(); break;
    default: panelRealm(); break;
  }
  el.sidePanel.classList.toggle('open', !!ui.panelOpen);
  if (!force) el.panelBody.scrollTop = scroll;
}

function statTile(iconName, label, value, sub = '', cls = '') {
  return `<div class="stat-tile ${cls}">${ico(iconName, 'tile-ico')}<span class="tile-copy"><em>${esc(label)}</em><strong>${value}</strong>${sub ? `<i>${sub}</i>` : ''}</span></div>`;
}

function buildCost(type, level) { return (BUILDINGS[type]?.baseCost || 60) * (level + 1); }

function buildingButtons(c, realm) {
  if (!c) return '';
  const mine = c.holderId === realm.rulerId;
  return `<div class="build-row">${Object.entries(BUILDINGS).map(([key, b]) => {
    const level = c.buildings?.[key] || 0;
    const cost = buildCost(key, level);
    const maxed = level >= 3;
    return `<button type="button" class="build-btn" data-action="build" data-county="${c.id}" data-type="${key}" ${(!mine || maxed || c.occupiedBy) ? 'disabled' : ''} title="${esc(b.desc)}">
      ${ico(b.icon)}<span><b>${esc(b.name)}</b><i>${maxed ? 'Max' : 'Lv ' + level + ' → ' + (level + 1)}</i></span><em>${maxed ? '—' : cost + 'g'}</em>
    </button>`;
  }).join('')}</div>`;
}

function panelRealm() {
  const r = playerRealm(game), p = player(game);
  if (!r || !p) return;
  const s = realmSummary(game);
  const income = realmIncome(game, r), expense = realmExpense(game, r);
  const dem = demesneCounties(game, r.id);
  const vassals = realmVassals(game, r.id).sort((a, b) => (a.opinion || 0) - (b.opinion || 0));
  const objectiveRows = game.objectives.map(o => `
    <div class="objective ${o.done ? 'done' : ''}">
      <span class="obj-mark">${ico(o.done ? 'check' : 'target')}</span>
      <span class="obj-copy"><strong>${esc(o.title)}</strong><em>${esc(o.desc)}</em></span>
      <span class="obj-reward">${o.done ? 'Fulfilled' : '+' + o.reward + ' prestige'}</span>
    </div>`).join('');
  const body = `
    <section class="panel-section realm-hero">
      ${coat(r, 72)}
      <div class="hero-copy">
        <span class="kicker">${esc(rankName(r.rank))} · ${esc(governmentName(r.government))}</span>
        <h3>${esc(r.name)}</h3>
        <p>${esc(p.name)} ${esc(p.dynasty)}, ${esc(titleOfChar(p))} · capital ${esc(game.counties[r.capitalId]?.name || '—')}</p>
        <div class="hero-tags">
          ${statusTag(religionInfo(r.religion).short, 'faith')}
          ${statusTag(cultureInfo(r.culture).name, 'culture')}
          ${r.legitimacy < 60 ? statusTag('Shaky legitimacy', 'danger') : statusTag('Legitimacy ' + Math.round(r.legitimacy), 'good')}
          ${r.tyranny > 4 ? statusTag('Tyranny ' + Math.round(r.tyranny), 'danger') : ''}
        </div>
      </div>
    </section>

    <section class="panel-section">
      <div class="stat-tile-grid">
        ${statTile('coin', 'Treasury', num(r.gold, 1) + 'g', signed(s.net, 1) + ' / month', s.net >= 0 ? 'good' : 'danger')}
        ${statTile('banner', 'Max levy', num(s.levy), num(s.standing) + ' standing')}
        ${statTile('shield', 'Control', pctInt(s.control), r.countyIds.length + ' counties')}
        ${statTile('palace', 'Legitimacy', pctInt(r.legitimacy), 'of the crown')}
      </div>
      <div class="ledger">
        <div class="ledger-row"><span>${ico('coin')} Demesne taxes</span><b>${num(income.demesne, 1)}g</b></div>
        <div class="ledger-row"><span>${ico('handshake')} Vassal taxes</span><b>${num(income.vassal, 1)}g</b></div>
        <div class="ledger-row expense"><span>${ico('sword')} Armies & court</span><b>−${num(expense.total, 1)}g</b></div>
        <div class="ledger-row total"><span>Monthly balance</span><b class="${s.net >= 0 ? 'pos' : 'neg'}">${signed(s.net, 1)}g</b></div>
      </div>
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Realm Health</h3><span class="section-note">${esc(LAWS.crownAuthority.values[r.laws.crownAuthority] || '')} authority</span></div>
      ${meterRow('Control', s.control, 100, 'green')}
      ${meterRow('Legitimacy', r.legitimacy, 100, 'gold')}
      ${meterRow('Crown authority', r.laws.crownAuthority + 1, LAWS.crownAuthority.values.length, 'crimson')}
      ${meterRow('Council power', r.laws.councilPower + 1, LAWS.councilPower.values.length, 'blue')}
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Ambitions</h3><span class="section-note">${game.objectives.filter(o => o.done).length}/${game.objectives.length}</span></div>
      <div class="objectives">${objectiveRows || empty('No ambitions remain.')}</div>
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Demesne</h3><span class="section-note">${dem.length} counties held directly</span></div>
      <div class="county-list">${dem.length ? dem.map(c => `
        <div class="county-row">
          <button type="button" class="county-row-main" data-action="select-county" data-county="${c.id}">
            ${coat(game.realms[c.realmId], 26)}
            <span><strong>${esc(c.name)}</strong><em>Dev ${c.dev} · Control ${Math.round(c.control)}% · Levy ${num(countyLevy(game, c))}</em></span>
            <span class="row-buildings">${ico('castle')}<i>${c.buildings?.castle || 0}</i>${ico('church')}<i>${c.buildings?.church || 0}</i>${ico('city')}<i>${c.buildings?.city || 0}</i></span>
          </button>
          ${buildingButtons(c, r)}
        </div>`).join('') : empty('You hold no counties directly.')}
      </div>
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Vassals</h3><span class="section-note">${vassals.length} sworn lords</span></div>
      <div class="char-list">${vassals.length ? vassals.slice(0, 8).map(v => `
        <div class="char-row">
          ${charLink(v, { size: 30 })}
          <span class="char-row-title">${esc(titleOfChar(v))}</span>
          <span class="opinion ${relTone(v.opinion)}" title="Opinion of you">${v.opinion >= 0 ? '+' : ''}${Math.round(v.opinion || 0)}</span>
        </div>`).join('') : empty('No vassals answer to you.')}
      </div>
      ${vassals.length > 8 ? `<button type="button" class="text-btn" data-action="tab" data-tab="diplomacy">Show all ${vassals.length} lords →</button>` : ''}
    </section>`;
  panelShell('crown', rankName(r.rank), `Realm of ${r.short}`, `${p.name} ${p.dynasty} · ${dateStr(game)}`, body, coat(r, 44));
}

function panelCharacter() {
  const p = player(game);
  const ch = game.chars[ui.selectedCharId] || p;
  if (!ch) return;
  const realm = realmOfChar(ch);
  const spouse = ch.spouseId ? game.chars[ch.spouseId] : null;
  const father = ch.fatherId ? game.chars[ch.fatherId] : null;
  const mother = ch.motherId ? game.chars[ch.motherId] : null;
  const children = (ch.childIds || []).map(id => game.chars[id]).filter(Boolean).slice(0, 12);
  const siblings = (ch.siblingIds || []).map(id => game.chars[id]).filter(Boolean).slice(0, 12);
  const isPlayerChar = ch.id === game.playerId;
  const isPlayerRealm = realm?.id === game.playerRealmId;
  const canGrant = isPlayerRealm && !isPlayerChar && ch.alive && ch.id !== realm.rulerId && demesneCounties(game, realm.id).length > 0;
  const canHeir = isPlayerRealm && ch.alive && ch.id !== game.playerId && ageOf(game, ch) >= 16 && ch.dynasty === p.dynasty;
  const canMarry = isPlayerChar && !ch.spouseId && ch.alive;
  const canScheme = ch.alive && ch.id !== game.playerId && isPlayerRealm && game.realms[game.playerRealmId]?.council?.spymaster;
  const op = ch.liegeId ? opinionOf(game, ch, ch.liegeId) : (isPlayerRealm ? null : game.realms[game.playerRealmId]?.opinion);
  const statList = [['dip', 'Diplomacy', 'scroll'], ['mar', 'Martial', 'sword'], ['stew', 'Stewardship', 'coin'], ['int', 'Intrigue', 'eye'], ['lea', 'Learning', 'book'], ['pro', 'Prowess', 'shield']];
  const traits = (ch.traits || []).map(t => {
    const info = traitInfo(t);
    if (!info) return '';
    return `<span class="trait-chip" style="--trait-color:${info.color}" title="${esc(info.desc || '')}">${ico(info.icon || 'star')}${esc(info.name)}</span>`;
  }).join('');
  const claims = (ch.claims || []).map(c => game.counties[c.id]).filter(Boolean);
  const body = `
    <section class="panel-section char-hero">
      <div class="char-hero-top">
        ${avatar(ch, 88, realm)}
        <div class="char-hero-copy">
          <span class="kicker">${ch.alive ? (ch.gender === 'f' ? 'Lady' : 'Lord') : 'Deceased'} · ${esc(charStatus(ch))}</span>
          <h3>${esc(ch.name)} ${esc(ch.dynasty || '')}</h3>
          <p>${esc(titleOfChar(ch))}${realm ? ` · ${esc(realm.short)}` : ''}</p>
          <div class="hero-tags">
            ${statusTag(religionInfo(ch.religion).short, 'faith')}
            ${statusTag(cultureInfo(ch.culture).name, 'culture')}
            ${isPlayerChar ? statusTag('You', 'gold') : ''}
            ${ch.isRuler ? statusTag('Ruler', 'gold') : ''}
            ${!ch.alive ? statusTag('Died ' + (ch.deathYear || ''), 'danger') : ''}
            ${op != null ? `<span class="opinion ${relTone(op)}">${op >= 0 ? '+' : ''}${Math.round(op)} ${esc(opinionLabel(op))}</span>` : ''}
          </div>
        </div>
      </div>
      <div class="vitals">
        <div class="vital"><span>Health</span>${meter(ch.health || 0, 100, (ch.health || 0) < 35 ? 'crimson' : 'green', Math.round(ch.health || 0) + '%')}</div>
        <div class="vital"><span>Fertility</span>${meter(ch.fertility || 0, 100, 'gold', Math.round(ch.fertility || 0) + '%')}</div>
        <div class="vital"><span>Prestige</span><strong>${num(ch.prestige || 0)}</strong></div>
        <div class="vital"><span>Piety</span><strong>${num(ch.piety || 0)}</strong></div>
      </div>
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Attributes</h3><span class="section-note">effective values</span></div>
      <div class="attr-grid">${statList.map(([key, label, ic]) => `
        <div class="attr" title="${esc(label)}"><span>${ico(ic)}${esc(label)}</span><b>${effectiveStat(game, ch, key)}</b></div>`).join('')}</div>
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Traits</h3></div>
      <div class="trait-wrap">${traits || '<span class="muted">No notable traits.</span>'}</div>
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Family</h3></div>
      <div class="family-grid">
        <div class="family-cell"><span>Spouse</span>${charLink(spouse, { size: 28 })}</div>
        <div class="family-cell"><span>Father</span>${charLink(father, { size: 28 })}</div>
        <div class="family-cell"><span>Mother</span>${charLink(mother, { size: 28 })}</div>
      </div>
      ${children.length ? `<div class="family-list"><span class="family-label">Children</span>${children.map(c => charLink(c, { size: 24 })).join('')}</div>` : ''}
      ${siblings.length ? `<div class="family-list"><span class="family-label">Siblings</span>${siblings.map(c => charLink(c, { size: 24 })).join('')}</div>` : ''}
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Holdings & Claims</h3></div>
      <div class="title-chip-wrap">${(ch.titles || []).map(t => `<span class="title-chip">${ico(t.type === 'county' ? 'castle' : 'crown')}${esc(titleName(game, t))}<em>${esc(t.type)}</em></span>`).join('') || '<span class="muted">No titles held.</span>'}</div>
      ${claims.length ? `<div class="claim-list">${claims.map(c => `<button type="button" class="claim-chip" data-action="select-county" data-county="${c.id}">${ico('claim')}${esc(c.name)}<em>${esc(game.realms[c.realmId]?.short || '')}</em></button>`).join('')}</div>` : ''}
    </section>

    <section class="panel-section action-section">
      <div class="section-head"><h3>Actions</h3></div>
      <div class="action-grid">
        ${isPlayerChar && !ch.spouseId ? `<button type="button" class="btn btn-ghost" data-action="open-marriage">${ico('rings')}Arrange a marriage</button>` : ''}
        ${canHeir ? `<button type="button" class="btn btn-ghost" data-action="name-heir" data-char="${ch.id}">${ico('crown')}Name as heir</button>` : ''}
        ${canGrant ? `<button type="button" class="btn btn-ghost" data-action="open-grant" data-char="${ch.id}">${ico('castle')}Grant a county</button>` : ''}
        ${canScheme ? `<button type="button" class="btn btn-ghost danger" data-action="scheme" data-char="${ch.id}">${ico('dagger')}Weave a scheme</button>` : ''}
        ${realm && realm.id !== game.playerRealmId ? `<button type="button" class="btn btn-ghost" data-action="select-realm-view" data-realm="${realm.id}">${ico('map')}View ${esc(realm.short)}</button>` : ''}
      </div>
      ${!isPlayerChar ? `<button type="button" class="text-btn" data-action="select-char" data-char="${game.playerId}">${ico('arrowLeft')} Return to your character</button>` : ''}
    </section>`;
  panelShell('people', isPlayerChar ? 'Your character' : 'Character', `${ch.name} ${ch.dynasty || ''}`.trim(), `${titleOfChar(ch)} · ${charStatus(ch)}`, body, avatar(ch, 46, realm));
}

function panelCouncil() {
  const r = playerRealm(game);
  if (!r) return;
  const cards = COUNCIL_SEATS.map(seat => {
    const cc = councilor(game, r, seat.id);
    const task = councilTaskInfo(game, r, seat.id);
    const stat = cc ? effectiveStat(game, cc, seat.stat) : 0;
    return `<div class="seat-card" style="--seat-color:${seat.color}">
      <div class="seat-top">
        ${avatar(cc, 48, r)}
        <div class="seat-copy">
          <span class="kicker">${esc(seat.name)}</span>
          <strong>${cc ? esc(cc.name) + ' ' + esc(cc.dynasty || '') : 'Seat vacant'}</strong>
          <em>${cc ? `${seat.stat.toUpperCase()} ${stat} · ${esc(opinionLabel(cc.opinion || 0))} (${cc.opinion >= 0 ? '+' : ''}${Math.round(cc.opinion || 0)})` : esc(seat.desc)}</em>
        </div>
        <button type="button" class="mini-btn" data-action="council-assign" data-seat="${seat.id}">${cc ? 'Change' : 'Appoint'}</button>
      </div>
      ${task ? `<div class="task-live">
        <div class="task-live-head">${ico(task.def.icon)}<span><strong>${esc(task.def.name)}</strong><em>${task.daysLeft} days remaining</em></span>
        <button type="button" class="icon-btn tiny" data-action="cancel-task" data-seat="${seat.id}" title="Cancel task">${ico('close')}</button></div>
        ${meter(task.progress * 100, 100, 'blue')}
      </div>` : cc ? `<div class="seat-actions"><button type="button" class="btn btn-ghost small" data-action="council-task" data-seat="${seat.id}">${ico('scroll')}Give a task</button></div>` : ''}
    </div>`;
  }).join('');
  const body = `
    <section class="panel-section council-summary">
      <div class="stat-tile-grid three">
        ${statTile('scales', 'Tasks completed', num(r.tasksCompleted || 0), 'this reign')}
        ${statTile('coin', 'Council upkeep', num(5 * 0.35, 2) + 'g', 'per month')}
        ${statTile('laurel', 'Council power', esc(LAWS.councilPower.values[r.laws.councilPower] || ''), 'law in force')}
      </div>
      <p class="flavour">Your councillors speak with your voice, command your armies, count your coin, watch your shadows, and tend your soul. A skilled council is the spine of any reign.</p>
    </section>
    <section class="panel-section"><div class="council-list">${cards}</div></section>
    <section class="panel-section">
      <div class="section-head"><h3>Court notables</h3><span class="section-note">${r.court.length} souls at court</span></div>
      <div class="char-list">${r.court.slice(0, 10).map(id => game.chars[id]).filter(c => c && c.alive && c.id !== r.rulerId).map(c => `
        <div class="char-row">${charLink(c, { size: 26 })}<span class="char-row-title">${esc(c.councilSeat ? (COUNCIL_SEATS.find(s => s.id === c.councilSeat)?.name || 'Councilor') : titleOfChar(c))}</span></div>`).join('') || empty('The court is empty.')}</div>
    </section>`;
  panelShell('scales', 'The small council', 'Council of the Realm', `${r.short} · ${COUNCIL_SEATS.filter(s => r.council[s.id]).length}/5 seats filled`, body);
}

function panelDynasty() {
  const p = player(game), r = playerRealm(game), d = game.dynasty;
  if (!p || !r) return;
  const heir = r.heirId ? game.chars[r.heirId] : null;
  const spouse = p.spouseId ? game.chars[p.spouseId] : null;
  const children = (p.childIds || []).map(id => game.chars[id]).filter(Boolean);
  const siblings = (p.siblingIds || []).map(id => game.chars[id]).filter(Boolean);
  const dynMembers = Object.values(game.chars).filter(c => c.alive && c.dynasty === p.dynasty && c.realmId === r.id && c.id !== p.id).slice(0, 14);
  const legacyCards = Object.entries(LEGACIES).map(([key, def]) => {
    const lvl = d.legacies?.[key] || 0;
    const cost = 100 + lvl * 100;
    return `<div class="legacy-card ${lvl ? 'embraced' : ''}">
      <span class="legacy-ico">${ico(def.icon)}</span>
      <div class="legacy-copy"><strong>${esc(def.name)}</strong><em>${esc(def.desc)}</em>
        <div class="legacy-pips">${[0, 1, 2, 3, 4].map(i => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>
      </div>
      <button type="button" class="mini-btn" data-action="buy-legacy" data-key="${key}" ${(lvl >= 5 || d.renown < cost) ? 'disabled' : ''}>${lvl >= 5 ? 'Complete' : cost + ' renown'}</button>
    </div>`;
  }).join('');
  const body = `
    <section class="panel-section dynasty-hero">
      <div class="dynasty-arms">${coat(r, 70)}</div>
      <div>
        <span class="kicker">House</span>
        <h3>${esc(d.name || p.dynasty)}</h3>
        <p>Renown ${num(d.renown, 1)} · Prestige ${num(d.prestige)} · ${dynMembers.length + 1} living kin</p>
      </div>
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Succession</h3><span class="section-note">${esc(LAWS.succession.values[r.laws.succession] || '')}</span></div>
      <div class="heir-card">
        ${avatar(heir, 52, r)}
        <div><span class="kicker">Heir apparent</span><strong>${heir ? esc(heir.name) + ' ' + esc(heir.dynasty) : 'No heir'}</strong><em>${heir ? esc(charStatus(heir)) + ' · ' + esc(titleOfChar(heir)) : 'The succession is in doubt.'}</em></div>
        ${heir ? `<button type="button" class="mini-btn" data-action="select-char" data-char="${heir.id}">View</button>` : `<button type="button" class="mini-btn" data-action="tab" data-tab="character">Choose</button>`}
      </div>
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>Dynasty legacies</h3><span class="section-note">${num(d.renown, 0)} renown</span></div>
      <div class="legacy-list">${legacyCards}</div>
    </section>

    <section class="panel-section">
      <div class="section-head"><h3>The bloodline</h3></div>
      <div class="family-cell wide"><span>Spouse</span>${charLink(spouse, { size: 32 })}</div>
      ${children.length ? `<div class="family-list"><span class="family-label">Children</span>${children.map(c => charLink(c, { size: 26 })).join('')}</div>` : ''}
      ${siblings.length ? `<div class="family-list"><span class="family-label">Siblings</span>${siblings.map(c => charLink(c, { size: 26 })).join('')}</div>` : ''}
      ${dynMembers.length ? `<div class="family-list"><span class="family-label">Other kin</span>${dynMembers.map(c => charLink(c, { size: 24 })).join('')}</div>` : ''}
    </section>
    ${!p.spouseId ? `<section class="panel-section"><button type="button" class="btn btn-primary wide" data-action="open-marriage">${ico('rings')}Secure the line with a marriage</button></section>` : ''}`;
  panelShell('laurel', 'Dynasty', d.name || p.dynasty, `${num(d.renown, 1)} renown · ${esc(LAWS.succession.values[r.laws.succession] || '')}`, body, ico('laurel', 'panel-ico'));
}

function panelTitles() {
  const p = player(game), r = playerRealm(game);
  if (!p || !r) return;
  const held = (p.titles || []).map(t => ({ t, name: titleName(game, t) }));
  const order = { empire: 0, kingdom: 1, duchy: 2, county: 3 };
  held.sort((a, b) => (order[a.t.type] ?? 9) - (order[b.t.type] ?? 9));
  const candidates = titleCandidates(game).filter(x => !x.title.holderId).slice(0, 14);
  const claims = (p.claims || []).map(c => game.counties[c.id]).filter(Boolean);
  const body = `
    <section class="panel-section">
      <div class="stat-tile-grid three">
        ${statTile('crown', 'Titles held', num(held.length), `${held.filter(x => x.t.type !== 'county').length} great titles`)}
        ${statTile('claim', 'Claims pressed', num(claims.length), 'county claims')}
        ${statTile('coin', 'Titles created', num(game.stats.titlesCreated || 0), 'in this reign')}
      </div>
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>Your titles</h3><span class="section-note">${esc(r.short)}</span></div>
      <div class="title-list">${held.length ? held.map(({ t, name }) => {
        const counties = t.type === 'county' ? 1 : (titleCounties(game, game.titles[t.id]) || []).length;
        return `<div class="title-row tier-${t.type}">
          <span class="title-tier">${ico(t.type === 'county' ? 'castle' : t.type === 'duchy' ? 'shield' : t.type === 'kingdom' ? 'crown' : 'laurel')}</span>
          <span class="title-row-copy"><strong>${esc(name)}</strong><em>${esc(t.type)} · ${counties} de jure ${counties === 1 ? 'county' : 'counties'}</em></span>
          <span class="tag gold">Held</span>
        </div>`;
      }).join('') : empty('You hold no titles.')}</div>
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>Proclaim a title</h3><span class="section-note">half the de jure land required</span></div>
      <div class="title-create-list">${candidates.length ? candidates.map(({ title, held: heldCount, total, need, heldNow, gold, prestige }) => {
        const ok = heldNow >= need && r.gold >= gold && r.prestige >= prestige;
        const reason = heldNow < need ? `Hold ${need - heldNow} more counties` : r.gold < gold ? `Need ${gold - Math.round(r.gold)} more gold` : r.prestige < prestige ? `Need ${prestige - Math.round(r.prestige)} more prestige` : 'Ready to proclaim';
        return `<div class="title-create ${ok ? 'ready' : ''}">
          <div class="tc-head"><strong>${esc(title.name)}</strong><span class="tag">${esc(title.type)}</span></div>
          <div class="tc-progress">${meter(heldNow, total, 'gold')}<span>${heldNow}/${total} counties · need ${need}</span></div>
          <div class="tc-foot"><em>${ok ? 'Ready' : esc(reason)}</em><span>${gold}g · ${prestige} prestige</span>
          <button type="button" class="mini-btn" data-action="create-title" data-title="${title.id}" ${ok ? '' : 'disabled'}>Proclaim</button></div>
        </div>`;
      }).join('') : empty('No titles can be created at present.')}</div>
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>Claims</h3><span class="section-note">${claims.length} county claims</span></div>
      ${claims.length ? `<div class="claim-list">${claims.slice(0, 16).map(c => {
        const cr = game.realms[c.realmId];
        const foreign = c.realmId !== r.id;
        return `<div class="claim-row">${ico('claim')}<button type="button" class="claim-link" data-action="select-county" data-county="${c.id}"><strong>${esc(c.name)}</strong><em>${esc(cr?.short || '')}</em></button>
          ${foreign ? `<button type="button" class="mini-btn" data-action="declare-war" data-county="${c.id}" data-realm="${c.realmId}">Press claim</button>` : '<span class="tag good">In realm</span>'}</div>`;
      }).join('')}</div>` : empty('You have no claims. Use your chancellor to fabricate one.')}
    </section>`;
  panelShell('claim', 'Titles & claims', 'Titles of the Realm', `${held.length} titles held · ${claims.length} claims`, body);
}

function panelDiplomacy() {
  const r = playerRealm(game);
  if (!r) return;
  const neighbours = neighborRealmIds(r.id);
  const all = Object.values(game.realms).filter(x => x.id !== r.id);
  const sorted = all.sort((a, b) => {
    const na = neighbours.includes(a.id) ? 0 : 1, nb = neighbours.includes(b.id) ? 0 : 1;
    if (na !== nb) return na - nb;
    return (realmRelation(game, b.id)) - (realmRelation(game, a.id));
  });
  const row = (other, near) => {
    const rel = realmRelation(game, other.id);
    const ruler = game.chars[other.rulerId];
    const atWar = game.wars.some(w => w.active && ((w.attacker === r.id && w.defender === other.id) || (w.defender === r.id && w.attacker === other.id)));
    const ally = (r.allies || []).includes(other.id);
    const truce = (r.truces?.[other.id] || 0) > game.dateAbs;
    const power = realmMaxLevy(game, other);
    return `<div class="realm-row ${near ? 'neighbour' : ''}">
      <button type="button" class="realm-row-main" data-action="select-realm-view" data-realm="${other.id}">
        ${coat(other, 36)}
        <span class="realm-row-copy"><strong>${esc(other.short)}</strong><em>${esc(ruler?.name || 'Unknown')} · ${esc(rankName(other.rank))} · ${num(power)} levy</em></span>
        <span class="relation ${relTone(rel)}" title="Relation">${rel >= 0 ? '+' : ''}${rel}<i>${esc(relationLabel(rel))}</i></span>
      </button>
      <div class="realm-row-tags">
        ${ally ? statusTag('Allied', 'good') : ''}${atWar ? statusTag('At war', 'danger') : ''}${truce ? statusTag('Truce', 'fair') : ''}${!ally && !atWar && !truce ? statusTag(near ? 'Neighbour' : 'Distant', 'meh') : ''}
      </div>
      <div class="realm-row-actions">
        <button type="button" class="mini-btn" data-action="declare-war" data-realm="${other.id}">${ico('sword')}War</button>
        <button type="button" class="mini-btn" data-action="improve-relations" data-realm="${other.id}">${ico('handshake')}Envoys</button>
        <button type="button" class="mini-btn" data-action="open-marriage">${ico('rings')}Match</button>
      </div>
    </div>`;
  };
  const neighboursList = sorted.filter(x => neighbours.includes(x.id));
  const distant = sorted.filter(x => !neighbours.includes(x.id));
  const body = `
    <section class="panel-section">
      <div class="stat-tile-grid three">
        ${statTile('handshake', 'Allies', num((r.allies || []).length), 'sworn friends')}
        ${statTile('sword', 'Wars', num(warForPlayer(game).length), 'active conflicts')}
        ${statTile('crown', 'Prestige', num(r.prestige), 'diplomatic coin')}
      </div>
      <p class="flavour">Envoys, marriages, and threats are the tools of a ruler. An ally will answer your call to war; a rival will remember an insult for generations.</p>
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>Neighbouring realms</h3><span class="section-note">${neighboursList.length} borders</span></div>
      <div class="realm-list">${neighboursList.map(x => row(x, true)).join('') || empty('No neighbouring realms.')}</div>
    </section>
    <section class="panel-section">
      <details class="distant-realms">
        <summary>All known realms <span>${distant.length}</span></summary>
        <div class="realm-list">${distant.map(x => row(x, false)).join('')}</div>
      </details>
    </section>`;
  panelShell('handshake', 'Diplomacy', 'Courts & Kingdoms', `${neighboursList.length} neighbours · ${(r.allies || []).length} allies`, body);
}

function panelWar() {
  const r = playerRealm(game), p = player(game);
  if (!r) return;
  const s = realmSummary(game);
  const wars = warForPlayer(game);
  const armies = game.armies.filter(a => a.realmId === r.id);
  const available = availableLevy(game, r.id);
  const warCards = wars.map(w => {
    const opts = playerWarOptions(game, w);
    const enemyId = opts.playerAttacking ? w.defender : w.attacker;
    const enemy = game.realms[enemyId];
    const target = game.counties[w.targetCountyId];
    const cb = CASUS_BELLI[w.cb];
    const score = Math.round(opts.score);
    const offer = w.aiOffer;
    return `<div class="war-card ${offer ? 'offer' : ''}">
      <div class="war-head">
        <div class="war-sides"><span class="war-side">${coat(r, 28)}<b>You</b></span><span class="war-vs">${ico('sword')}</span><span class="war-side">${enemy ? coat(enemy, 28) : ''}<b>${esc(enemy?.short || 'Enemy')}</b></span></div>
        <span class="tag ${score >= 0 ? 'good' : 'bad'}">${score >= 0 ? '+' : ''}${score} war score</span>
      </div>
      <p class="war-cause">${esc(cb?.name || 'War')} for <b>${esc(target?.name || 'a county')}</b> · ${w.battles || 0} battles · ${w.occupations || 0} counties taken</p>
      <div class="war-bar"><span class="centre"></span><i style="left:${clamp(50 + score / 2, 0, 100)}%"></i></div>
      ${offer ? `<div class="peace-offer">${ico('peace')}<span>The enemy offers <b>${offer === 'demand' ? 'to submit to your demands' : offer === 'cede' ? 'a county in exchange for peace' : 'a white peace'}</b>.</span>
        <button type="button" class="mini-btn" data-action="peace-accept" data-war="${w.id}">Accept</button>
        <button type="button" class="mini-btn" data-action="peace-refuse" data-war="${w.id}">Refuse</button></div>` : ''}
      <div class="war-actions">
        <button type="button" class="mini-btn" data-action="peace-demand" data-war="${w.id}" ${opts.canDemand ? '' : 'disabled'} title="${opts.canDemand ? 'Demand the disputed county' : 'Requires 40 war score'}">${ico('crown')}Demand terms</button>
        <button type="button" class="mini-btn" data-action="peace-white" data-war="${w.id}">${ico('peace')}White peace</button>
        <button type="button" class="mini-btn danger" data-action="peace-cede" data-war="${w.id}" ${opts.canCede ? '' : 'disabled'} title="${opts.canCede ? 'Cede the disputed county' : 'Only when losing badly'}">${ico('skull')}Cede</button>
      </div>
    </div>`;
  }).join('');
  const armyRows = armies.map(a => {
    const loc = game.counties[a.countyId];
    const marching = a.path?.length;
    const enemyAt = game.armies.some(b => b.countyId === a.countyId && b.realmId !== a.realmId && game.wars.some(w => w.active && ((w.attacker === a.realmId && (w.defender === b.realmId || w.defenderAllies?.includes(b.realmId))) || (w.defender === a.realmId && (w.attacker === b.realmId || w.attackerAllies?.includes(b.realmId))))));
    return `<div class="army-row ${game.selectedArmyId === a.id ? 'selected' : ''}">
      <button type="button" class="army-main" data-action="select-army" data-army="${a.id}">
        <span class="army-flag" style="--army-color:${r.color}"></span>
        <span class="army-copy"><strong>${esc(a.name)}</strong><em>${esc(loc?.name || 'Unknown')} · ${num(a.troops)} men · morale ${Math.round(a.morale || 0)}%</em>
          ${a.siege ? `<span class="army-siege">${meter(a.siege, 100, 'gold')}<i>Siege ${Math.round(a.siege)}%</i></span>` : ''}
        </span>
        <span class="army-power">${num(armyStrength(a))}<i>strength</i></span>
      </button>
      <div class="army-actions">
        ${enemyAt ? statusTag('In battle', 'danger') : marching ? statusTag('Marching', 'fair') : statusTag('Holding', 'meh')}
        <button type="button" class="mini-btn" data-action="march-army" data-army="${a.id}">${ico('sword')}March</button>
        <button type="button" class="mini-btn" data-action="disband-army" data-army="${a.id}">${ico('people')}Disband</button>
      </div>
    </div>`;
  }).join('');
  const body = `
    <section class="panel-section">
      <div class="stat-tile-grid">
        ${statTile('banner', 'Available levy', num(available), 'of ' + num(s.levy) + ' max')}
        ${statTile('sword', 'Standing host', num(s.standing), armies.length + ' armies')}
        ${statTile('skull', 'Battles won', num(game.stats.battlesWon || 0), 'this reign')}
        ${statTile('crown', 'Wars won', num(game.stats.warsWon || 0), 'this reign')}
      </div>
      <button type="button" class="btn btn-primary wide" data-action="open-raise" ${available < 50 ? 'disabled' : ''}>${ico('banner')}Raise levies${available < 50 ? ' · no men available' : ''}</button>
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>Active wars</h3><span class="section-note">${wars.length}</span></div>
      ${warCards || empty('The realm is at peace. For now.', 'peace')}
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>Your armies</h3><span class="section-note">${armies.length} hosts</span></div>
      <div class="army-list">${armyRows || empty('No levies are raised. Muster an army to make war.', 'banner')}</div>
    </section>
    <section class="panel-section war-tips">
      <div class="section-head"><h3>Command</h3></div>
      <p>Select an army, then choose <b>March</b> and click a destination county. Armies at a hostile county will besiege it. A siege raises your war score; a strong war score lets you demand the disputed county.</p>
    </section>`;
  panelShell('sword', 'War council', 'War & Armies', `${wars.length} wars · ${num(s.standing)} men afield`, body);
}

function panelLaws() {
  const r = playerRealm(game), p = player(game);
  if (!r) return;
  const lawCards = Object.entries(LAWS).map(([key, law]) => {
    const current = r.laws[key] || 0;
    const isLaw = true;
    return `<div class="law-card">
      <div class="law-head"><span class="kicker">${esc(law.name)}</span><span class="tag gold">${esc(law.values[current])}</span></div>
      <p>${esc(law.desc)}</p>
      <div class="law-options">${law.values.map((v, i) => {
        const cost = key === 'councilPower' && i === 1 ? 0 : (law.costs?.[i] || 0);
        const disabled = i === current || r.prestige < cost;
        const cls = i === current ? 'on' : i < current ? 'lower' : 'higher';
        return `<button type="button" class="law-opt ${cls}" data-action="law-set" data-law="${key}" data-value="${i}" ${disabled ? 'disabled' : ''} title="${cost ? cost + ' prestige' : 'No cost'}">
          <span>${esc(v)}</span>${i !== current ? `<em>${cost ? cost + 'p' : 'free'}</em>` : `<em>current</em>`}</button>`;
      }).join('')}</div>
    </div>`;
  }).join('');
  const dem = demesneCounties(game, r.id);
  const body = `
    <section class="panel-section">
      <div class="stat-tile-grid three">
        ${statTile('crown', 'Authority', esc(LAWS.crownAuthority.values[r.laws.crownAuthority] || ''), 'crown power')}
        ${statTile('coin', 'Taxation', esc(LAWS.taxLaw.values[r.laws.taxLaw] || ''), 'vassal dues')}
        ${statTile('banner', 'Obligation', esc(LAWS.levyLaw.values[r.laws.levyLaw] || ''), 'vassal levies')}
      </div>
      <p class="flavour">Reform costs prestige and the goodwill of your lords. Central authority fills your coffers and musters larger hosts, but proud vassals resent a heavy crown.</p>
    </section>
    <section class="panel-section"><div class="law-list">${lawCards}</div></section>
    <section class="panel-section">
      <div class="section-head"><h3>Construction</h3><span class="section-note">${dem.length} demesne counties</span></div>
      <div class="build-list">${dem.length ? dem.map(c => `
        <div class="build-county">
          <div class="build-county-head">${countyLink(c, { size: 24 })}<span>${num(countyTax(game, c), 1)}g tax · ${num(countyLevy(game, c))} levy</span></div>
          ${buildingButtons(c, r)}
        </div>`).join('') : empty('You hold no demesne to improve.')}</div>
    </section>`;
  panelShell('scroll', 'Realm law', 'Laws & Construction', `${esc(LAWS.crownAuthority.values[r.laws.crownAuthority] || '')} crown · ${num(r.prestige)} prestige`, body);
}

function panelCounty() {
  const r = playerRealm(game);
  const c = game.selectedCountyId != null ? game.counties[game.selectedCountyId] : game.counties[r?.capitalId];
  if (!c) return;
  const owner = game.realms[c.realmId];
  const holder = game.chars[c.holderId];
  const occ = c.occupiedBy ? game.realms[c.occupiedBy] : null;
  const duchy = game.titles[c.duchyId];
  const kingdom = game.titles[c.kingdomId];
  const empire = game.titles[c.empireId];
  const mine = c.realmId === game.playerRealmId;
  const demesne = c.holderId === game.playerRealmId ? true : false;
  const war = game.wars.find(w => w.active && ((w.attacker === game.playerRealmId && w.targetCountyId === c.id) || (w.defender === game.playerRealmId && w.targetCountyId === c.id)));
  const armies = game.armies.filter(a => a.countyId === c.id);
  const selArmy = game.selectedArmyId ? game.armies.find(a => a.id === game.selectedArmyId) : null;
  const playerClaim = player(game)?.claims?.some(cl => cl.type === 'county' && cl.id === c.id);
  const body = `
    <section class="panel-section county-hero">
      ${coat(owner, 64)}
      <div class="hero-copy">
        <span class="kicker">${esc(kingdom?.name || 'County')} · ${esc(duchy?.name || '')}</span>
        <h3>${esc(c.name)}</h3>
        <p>${owner ? esc(owner.name) : 'Unknown realm'} · held by ${esc(holder ? holder.name + ' ' + (holder.dynasty || '') : 'nobody')}</p>
        <div class="hero-tags">
          ${statusTag(terrainInfo(c).name, 'terrain')}
          ${statusTag(religionInfo(c.religion).short, 'faith')}
          ${statusTag(cultureInfo(c.culture).name, 'culture')}
          ${c.coastal ? statusTag('Coastal', 'fair') : ''}
          ${occ ? statusTag('Occupied by ' + occ.short, 'danger') : ''}
          ${mine ? statusTag('Your realm', 'gold') : ''}
        </div>
      </div>
    </section>
    <section class="panel-section">
      <div class="stat-tile-grid">
        ${statTile('hammer', 'Development', c.dev, 'of 12')}
        ${statTile('shield', 'Control', Math.round(c.control) + '%', 'crown authority')}
        ${statTile('banner', 'Levy', num(countyLevy(game, c)), 'men')}
        ${statTile('coin', 'Tax', num(countyTax(game, c), 1) + 'g', 'per month')}
      </div>
      ${meterRow('Control', c.control, 100, 'green')}
      ${meterRow('Prosperity', c.prosperity || 0, 50, 'gold')}
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>Holding</h3><span class="section-note">${esc(duchy?.name || '—')} · ${esc(kingdom?.name || '—')}</span></div>
      <div class="holding-row">
        ${avatar(holder, 42, owner)}
        <div class="holding-copy"><span class="kicker">Lord of ${esc(c.name)}</span><strong>${holder ? esc(holder.name) + ' ' + esc(holder.dynasty || '') : 'Unheld'}</strong><em>${holder ? esc(titleOfChar(holder)) + ' · ' + esc(charStatus(holder)) : 'The county has no lord.'}</em></div>
        ${holder ? `<button type="button" class="mini-btn" data-action="select-char" data-char="${holder.id}">View</button>` : ''}
      </div>
      <div class="building-line">${Object.entries(BUILDINGS).map(([key, b]) => `<span title="${esc(b.desc)}">${ico(b.icon)}${esc(b.name)} <b>${c.buildings?.[key] || 0}</b></span>`).join('')}</div>
      ${buildingButtons(c, owner)}
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>De jure</h3></div>
      <div class="hierarchy">
        <span>${ico('laurel')} ${esc(empire?.name || '—')}</span>
        <span>${ico('crown')} ${esc(kingdom?.name || '—')}</span>
        <span>${ico('shield')} ${esc(duchy?.name || '—')}</span>
        <span class="here">${ico('castle')} ${esc(c.name)}</span>
      </div>
    </section>
    ${armies.length ? `<section class="panel-section"><div class="section-head"><h3>Armies here</h3></div><div class="army-mini-list">${armies.map(a => `<button type="button" class="army-mini" data-action="select-army" data-army="${a.id}"><span class="army-flag" style="--army-color:${game.realms[a.realmId]?.color || '#888'}"></span><span>${esc(a.name)}</span><b>${num(a.troops)}</b></button>`).join('')}</div></section>` : ''}
    <section class="panel-section action-section">
      <div class="section-head"><h3>Actions</h3></div>
      <div class="action-grid">
        ${selArmy ? `<button type="button" class="btn btn-ghost" data-action="march-army-here" data-county="${c.id}">${ico('sword')}March ${esc(selArmy.name)} here</button>` : ''}
        ${mine && !occ && availableLevy(game, game.playerRealmId) >= 50 ? `<button type="button" class="btn btn-ghost" data-action="open-raise" data-county="${c.id}">${ico('banner')}Muster levies</button>` : ''}
        ${demesne && demesneCounties(game, game.playerRealmId).length > 1 ? `<button type="button" class="btn btn-ghost" data-action="open-grant" data-county="${c.id}">${ico('castle')}Grant this county</button>` : ''}
        ${!mine ? `<button type="button" class="btn btn-primary" data-action="declare-war" data-county="${c.id}" data-realm="${c.realmId}">${ico('sword')}Declare war</button>` : ''}
        ${!mine && !playerClaim ? `<button type="button" class="btn btn-ghost" data-action="fabricate-claim" data-county="${c.id}">${ico('claim')}Fabricate claim</button>` : ''}
        ${!mine ? `<button type="button" class="btn btn-ghost" data-action="improve-relations" data-realm="${c.realmId}">${ico('handshake')}Send envoys</button>` : ''}
        ${war ? `<button type="button" class="btn btn-ghost" data-action="tab" data-tab="war">${ico('peace')}Open war council</button>` : ''}
      </div>
      ${c.claims?.length ? `<div class="claim-list compact">${c.claims.map(id => game.chars[id]).filter(Boolean).slice(0, 6).map(ch => `<button type="button" class="claim-chip" data-action="select-char" data-char="${ch.id}">${ico('claim')}${esc(ch.name)}<em>${esc(ch.dynasty || '')}</em></button>`).join('')}</div>` : ''}
    </section>`;
  panelShell('map', 'County', `${c.name}`, `${owner?.short || 'Unknown'} · ${terrainInfo(c).name} · ${holder ? holder.name : 'unheld'}`, body, coat(owner, 44));
}

function panelChronicle() {
  const notifications = (game.notifications || []).slice(0, 18);
  const log = (game.log || []).slice(0, 30);
  const body = `
    <section class="panel-section chronicle-toolbar">
      <button type="button" class="btn btn-ghost small" data-action="open-chronicle">${ico('book')}Open full chronicle</button>
      <button type="button" class="btn btn-ghost small" data-action="mark-read">${ico('check')}Mark all read</button>
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>Recent news</h3><span class="section-note">${unreadCount(game)} unread</span></div>
      <div class="news-list">${notifications.length ? notifications.map(n => `
        <div class="news-item ${n.read ? '' : 'unread'}">
          <span class="news-icon">${ico(n.icon || 'scroll')}</span>
          <span class="news-copy"><strong>${esc(n.title)}</strong><em>${esc(n.text)}</em><i>${esc(n.date)}</i></span>
        </div>`).join('') : empty('No news has reached the court.')}</div>
    </section>
    <section class="panel-section">
      <div class="section-head"><h3>Chronicle</h3><span class="section-note">${game.log.length} entries</span></div>
      <div class="log-list">${log.length ? log.map(l => `<div class="log-item">${ico(l.icon || 'scroll')}<span><i>${esc(l.date)}</i>${esc(l.text)}</span></div>`).join('') : empty('The chronicle is blank.')}</div>
    </section>`;
  panelShell('book', 'Chronicle', 'The Chronicle', `${dateStr(game)} · ${unreadCount(game)} unread`, body);
}

// ---------------------------------------------------------------------------
// Shared UI helpers, map interaction, context menu
// ---------------------------------------------------------------------------
const TONE_TOAST = { success: 'good', war: 'war', danger: 'danger', dynasty: 'gold', realm: 'info', council: 'info', diplomacy: 'good', event: 'gold' };

function toast(text, type = 'info', iconName = 'scroll') {
  if (!el.toastLayer) return;
  const item = document.createElement('div');
  item.className = `toast toast-${type}`;
  item.innerHTML = `<span class="toast-ico">${ico(iconName)}</span><span class="toast-text">${esc(text)}</span>`;
  el.toastLayer.appendChild(item);
  requestAnimationFrame(() => item.classList.add('in'));
  setTimeout(() => {
    item.classList.remove('in');
    setTimeout(() => item.remove(), 380);
  }, 4200);
  while (el.toastLayer.children.length > 5) el.toastLayer.firstElementChild.remove();
}

function pollNotifications() {
  if (!game) return;
  const list = game.notifications || [];
  const fresh = [];
  for (const n of list) {
    if (ui.seenNotif.has(n.id)) continue;
    ui.seenNotif.add(n.id);
    fresh.push(n);
  }
  fresh.slice(0, 3).sort((a, b) => (a.abs || 0) - (b.abs || 0)).forEach(n => {
    toast(`${n.title} — ${n.text}`, TONE_TOAST[n.type] || 'info', n.icon || 'scroll');
  });
}

function neighborRealmIds(realmId) {
  const realm = game?.realms?.[realmId];
  if (!realm) return [];
  const set = new Set();
  for (const cid of realm.countyIds) {
    const around = [...(MAP.adj[cid] || []), ...(MAP.seaAdj[cid] || [])];
    for (const nb of around) {
      const rid = game.counties[nb]?.realmId;
      if (rid && rid !== realmId) set.add(rid);
    }
  }
  return [...set];
}

function onCountyClick(id) {
  hideContextMenu();
  if (ui.pick?.kind === 'march') {
    const armyId = ui.pick.armyId;
    const res = orderArmyMove(game, armyId, id);
    ui.pick = null;
    hideArmyHint();
    if (res.ok) toast(res.msg || 'The army marches.', 'war', 'sword');
    else toast(res.msg || 'No route to that county.', 'danger', 'skull');
    game.selectedCountyId = id;
    if (mapView) mapView.setSelection(id);
    renderAll();
    return;
  }
  selectCounty(id, true);
}

function selectCounty(id, openTab = true) {
  if (!game || id == null) return;
  game.selectedCountyId = id;
  if (mapView) mapView.setSelection(id);
  if (openTab) setTab('county');
  else renderAll();
}

function selectChar(id) {
  if (!game || !id) return;
  ui.selectedCharId = id;
  setTab('character');
}

function selectArmy(id) {
  if (!game) return;
  game.selectedArmyId = id;
  if (mapView) mapView.setSelectedArmy(id);
  setTab('war');
}

function onHoverCounty(id, e) {
  const tip = el.countyTooltip;
  if (!game || !tip) return;
  if (id == null) { tip.hidden = true; return; }
  const c = game.counties[id];
  if (!c) { tip.hidden = true; return; }
  const r = game.realms[c.realmId];
  const holder = game.chars[c.holderId];
  tip.innerHTML = `
    <div class="tip-head">${r ? coat(r, 18) : ''}<strong>${esc(c.name)}</strong><span>${esc(r?.short || '')}</span></div>
    <div class="tip-row"><span>Lord</span><b>${esc(holder ? holder.name + ' ' + (holder.dynasty || '') : 'Unheld')}</b></div>
    <div class="tip-grid">
      <span>Dev <b>${c.dev}</b></span><span>Control <b>${Math.round(c.control)}%</b></span>
      <span>Levy <b>${num(countyLevy(game, c))}</b></span><span>Tax <b>${num(countyTax(game, c), 1)}g</b></span>
    </div>
    ${c.occupiedBy ? `<div class="tip-warn">Occupied by ${esc(game.realms[c.occupiedBy]?.short || 'an enemy')}</div>` : ''}
    <div class="tip-hint">Click to inspect · right-click for orders</div>`;
  const host = el.mapViewport?.getBoundingClientRect();
  if (!host) return;
  const x = clamp(e.clientX - host.left + 18, 8, host.width - 238);
  const y = clamp(e.clientY - host.top + 16, 8, host.height - 170);
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
  tip.hidden = false;
}

function hideArmyHint() {
  if (el.armyHint) { el.armyHint.hidden = true; el.armyHint.innerHTML = ''; }
}

function startPickArmy(armyId) {
  const army = game?.armies.find(a => a.id === armyId);
  if (!army) return;
  game.selectedArmyId = armyId;
  if (mapView) mapView.setSelectedArmy(armyId);
  ui.pick = { kind: 'march', armyId };
  hideContextMenu();
  el.armyHint.hidden = false;
  el.armyHint.innerHTML = `${ico('sword')}<span>Choose a destination for <b>${esc(army.name)}</b> · ${num(army.troops)} men</span><button type="button" class="mini-btn" data-action="cancel-pick">Cancel</button>`;
  toast('Choose a county on the map to march your army.', 'war', 'sword');
  setTab('war');
}

function cancelPick() {
  ui.pick = null;
  hideArmyHint();
  renderAll();
}

function showContextMenu(countyId, e) {
  hideContextMenu();
  if (!game) return;
  const c = game.counties[countyId];
  if (!c) return;
  const r = game.realms[c.realmId];
  const holder = game.chars[c.holderId];
  const mine = c.realmId === game.playerRealmId;
  const selArmy = game.selectedArmyId ? game.armies.find(a => a.id === game.selectedArmyId) : null;
  const hasClaim = player(game)?.claims?.some(cl => cl.type === 'county' && cl.id === c.id);
  const actions = [];
  actions.push(`<button type="button" class="ctx-item" data-action="select-county" data-county="${c.id}">${ico('map')}<span>Inspect ${esc(c.name)}</span><em>county</em></button>`);
  if (selArmy) actions.push(`<button type="button" class="ctx-item" data-action="march-army-here" data-county="${c.id}" data-army="${selArmy.id}">${ico('sword')}<span>March ${esc(selArmy.name)} here</span><em>${num(selArmy.troops)} men</em></button>`);
  if (mine && !c.occupiedBy && availableLevy(game, game.playerRealmId) >= 50) actions.push(`<button type="button" class="ctx-item" data-action="open-raise" data-county="${c.id}">${ico('banner')}<span>Muster levies</span><em>${num(availableLevy(game, game.playerRealmId))} available</em></button>`);
  if (!mine) {
    actions.push(`<button type="button" class="ctx-item" data-action="declare-war" data-realm="${c.realmId}" data-county="${c.id}">${ico('sword')}<span>Declare war for ${esc(c.name)}</span><em>${esc(r?.short || '')}</em></button>`);
    if (!hasClaim) actions.push(`<button type="button" class="ctx-item" data-action="fabricate-claim" data-county="${c.id}">${ico('claim')}<span>Fabricate a claim</span><em>chancellor</em></button>`);
    actions.push(`<button type="button" class="ctx-item" data-action="improve-relations" data-realm="${c.realmId}">${ico('handshake')}<span>Send envoys</span><em>${esc(r?.short || '')}</em></button>`);
  }
  if (holder) actions.push(`<button type="button" class="ctx-item" data-action="select-char" data-char="${holder.id}">${ico('people')}<span>View ${esc(holder.name)}</span><em>${esc(holder.dynasty || '')}</em></button>`);
  if (r) actions.push(`<button type="button" class="ctx-item" data-action="select-realm-view" data-realm="${r.id}">${ico('crown')}<span>View ${esc(r.short)}</span><em>${esc(rankName(r.rank))}</em></button>`);

  const menu = document.createElement('div');
  menu.id = 'context-menu';
  menu.className = 'context-menu';
  menu.innerHTML = `<div class="ctx-head">${coat(r, 22)}<span><strong>${esc(c.name)}</strong><em>${esc(r?.short || '')} · ${esc(terrainInfo(c).name)}</em></span></div>${actions.join('')}`;
  el.mapViewport.appendChild(menu);
  const host = el.mapViewport.getBoundingClientRect();
  const mw = 258, mh = Math.min(host.height - 16, 44 + actions.length * 38);
  const x = clamp(e.clientX - host.left, 8, host.width - mw - 8);
  const y = clamp(e.clientY - host.top, 8, host.height - mh - 8);
  menu.style.left = x + 'px'; menu.style.top = y + 'px';
  ui.contextCounty = countyId;
}

function hideContextMenu() {
  const menu = document.getElementById('context-menu');
  if (menu) menu.remove();
  ui.contextCounty = null;
}

function setTab(id) {
  if (!game) return;
  ui.tab = id || 'realm';
  if (id === 'county' && game.selectedCountyId == null) game.selectedCountyId = playerRealm(game)?.capitalId;
  if (id === 'chronicle') { /* keep unread badge until explicitly opened */ }
  ui.panelOpen = true;
  hideContextMenu();
  el.sidePanel.classList.toggle('open', true);
  renderRail();
  renderPanel(true);
  if (window.innerWidth <= 980) el.panelBody.scrollTop = 0;
}

function setMapMode(mode) {
  if (!game || !MAP_MODES.some(m => m.id === mode)) return;
  game.mapMode = mode;
  if (mapView) mapView.setMode(mode);
  renderMapModes();
  renderLegend();
}

// ---------------------------------------------------------------------------
// Modal shell and content
// ---------------------------------------------------------------------------
function showModalLayer() {
  el.modalLayer.hidden = false;
  document.body.classList.add('modal-open');
}
function hideModalLayer() {
  el.modalLayer.hidden = true;
  document.body.classList.remove('modal-open');
}

function modalFrame(opts) {
  return `<div class="modal-frame ${opts.cls || ''}">
    <header class="modal-head">
      <span class="modal-emblem">${opts.iconHtml || ico(opts.icon || 'scroll')}</span>
      <div class="modal-head-copy"><span class="kicker">${esc(opts.kicker || '')}</span><h2>${esc(opts.title || '')}</h2>${opts.sub ? `<p>${esc(opts.sub)}</p>` : ''}</div>
      ${opts.closable === false ? '' : `<button type="button" class="icon-btn modal-close" data-action="close-modal" title="Close">${ico('close')}</button>`}
    </header>
    <div class="modal-body">${opts.body || ''}</div>
    ${opts.foot ? `<footer class="modal-foot">${opts.foot}</footer>` : ''}
  </div>`;
}

function openModal(kind, data = {}) {
  ui.modal = { kind, data };
  hideContextMenu();
  renderModal();
}
function closeModal(force = false) {
  if (!force && (game?.pendingEvent || game?.gameOver)) return;
  ui.modal = null;
  hideModalLayer();
}

function renderModal() {
  if (!game && !ui.modal) { hideModalLayer(); return; }
  if (game?.pendingEvent && !ui.eventResult) { renderEventModal(); return; }
  if (ui.eventResult) { renderEventResult(); return; }
  if (game?.gameOver) { renderGameOver(); return; }
  if (!ui.modal) { hideModalLayer(); return; }
  const { kind, data } = ui.modal;
  let html = '';
  switch (kind) {
    case 'help': html = modalHelp(); break;
    case 'chronicle': html = modalChronicle(); break;
    case 'marriage': html = modalMarriage(); break;
    case 'declare-war': html = modalDeclareWar(data); break;
    case 'council-assign': html = modalCouncilAssign(data); break;
    case 'council-task': html = modalCouncilTask(data); break;
    case 'grant-county': html = modalGrant(data); break;
    case 'raise-levy': html = modalRaise(data); break;
    case 'realm-info': html = modalRealmInfo(data); break;
    default: html = modalFrame({ title: 'The court is silent', body: empty('Nothing to see here.') });
  }
  el.modal.innerHTML = html;
  showModalLayer();
}

function modalHelp() {
  const body = `
    <div class="help-grid">
      <section><h3>${ico('crown')} Your realm</h3><p>You are a ruler in 1066. Govern your council, keep your vassals loyal, marry, build, and press your claims. Time only moves when you let it.</p>
        <ul><li><b>Realm</b> — treasury, levies, health, ambitions, demesne.</li><li><b>Council</b> — five seats; give each councillor a task.</li><li><b>Titles</b> — create duchies and kingdoms from the land you hold.</li></ul></section>
      <section><h3>${ico('map')} The map</h3><p>Click a county to inspect it. Right-click for quick orders. Use the map-mode buttons to see terrain, faith, culture, or development.</p>
        <ul><li>Select an army, press <b>March</b>, then click a county.</li><li>Armies at hostile counties besiege them automatically.</li><li>Political borders are bright; occupation is hatched.</li></ul></section>
      <section><h3>${ico('sword')} War</h3><p>Declare war from a county or the diplomacy panel. Win battles and sieges to raise your war score, then demand the disputed county.</p>
        <ul><li>Raise levies in your own counties.</li><li>Do not leave your capital undefended.</li><li>A white peace ends a war without loss of land.</li></ul></section>
      <section><h3>${ico('hourglass')} Time & keys</h3><p>Press <b>Space</b> to pause or resume. Speeds <b>1–3</b>. <b>+</b>/<b>−</b> zoom, <b>F</b> fit map, <b>M</b> cycle map modes, <b>S</b> save, <b>C</b> chronicle, <b>?</b> help.</p>
        <p>Your reign autosaves to this browser. The <b>Continue Reign</b> button on the title screen restores it.</p></section>
    </div>
    <div class="help-note">${ico('star')} A dynasty is built in a single lifetime — and undone in a single night.</div>`;
  return modalFrame({
    kicker: 'Anno Domini MLXVI', title: 'How to Rule', sub: 'Crown & Conquest', icon: 'help',
    body, closable: true,
    foot: `<button type="button" class="btn btn-primary" data-action="close-modal">To the throne</button>`
  });
}

function modalChronicle() {
  const notifs = game?.notifications || [];
  const logs = game?.log || [];
  const unread = game ? unreadCount(game) : 0;
  const body = `
    <div class="modal-tabs">
      <button type="button" class="modal-tab ${ui.chronicleTab === 'notifications' ? 'on' : ''}" data-action="chron-tab" data-tab="notifications">${ico('bell')}Notifications <span>${unread}</span></button>
      <button type="button" class="modal-tab ${ui.chronicleTab === 'log' ? 'on' : ''}" data-action="chron-tab" data-tab="log">${ico('book')}Chronicle</button>
    </div>
    ${ui.chronicleTab === 'notifications'
      ? `<div class="full-news-list">${notifs.length ? notifs.map(n => `
          <div class="full-news ${n.read ? '' : 'unread'}">
            <span class="news-icon">${ico(n.icon || 'scroll')}</span>
            <div><div class="news-head"><strong>${esc(n.title)}</strong><span>${esc(n.date)}</span></div><p>${esc(n.text)}</p></div>
          </div>`).join('') : empty('No news has reached the court.')}</div>`
      : `<div class="full-log-list">${logs.length ? logs.map(l => `<div class="log-item">${ico(l.icon || 'scroll')}<span><i>${esc(l.date)}</i>${esc(l.text)}</span></div>`).join('') : empty('The chronicle is blank.')}</div>`}`;
  return modalFrame({
    kicker: 'The written record', title: 'Chronicle', sub: game ? dateStr(game) : '', icon: 'book', body,
    foot: `<button type="button" class="btn btn-ghost" data-action="mark-read">${ico('check')}Mark all read</button><button type="button" class="btn btn-primary" data-action="close-modal">Close</button>`
  });
}

function modalMarriage() {
  if (!game) return '';
  const r = playerRealm(game), p = player(game);
  const candidates = r && p && !p.spouseId ? marriageCandidates(game) : [];
  const body = candidates.length ? `
    <p class="modal-lede">A wedding costs <b>15 prestige</b>. A foreign match may seal an alliance. Choose wisely — the realm will remember.</p>
    <div class="match-grid">${candidates.map(cd => {
      const c = game.chars[cd.charId];
      if (!c) return '';
      const rel = realmOfChar(c);
      return `<div class="match-card">
        ${avatar(c, 58, rel)}
        <div class="match-copy"><strong>${esc(c.name)} ${esc(c.dynasty || '')}</strong><em>${esc(charStatus(c))} · ${esc(rel?.short || 'foreign court')} · ${cd.local ? 'your court' : 'foreign match'}</em>
          <div class="match-stats"><span>DIP <b>${effectiveStat(game, c, 'dip')}</b></span><span>MAR <b>${effectiveStat(game, c, 'mar')}</b></span><span>STEW <b>${effectiveStat(game, c, 'stew')}</b></span></div>
          <div class="match-traits">${(c.traits || []).slice(0, 3).map(t => traitInfo(t)?.name || t).join(' · ')}</div>
        </div>
        <button type="button" class="btn btn-primary small" data-action="pick-spouse" data-char="${c.id}">${ico('rings')}Wed</button>
      </div>`;
    }).join('')}</div>`
    : `<div class="modal-centered">${ico('rings', 'big-ico')}<h3>${p?.spouseId ? 'You are already wed' : 'No suitable matches'}</h3><p>${p?.spouseId ? 'The Church does not permit another marriage while your spouse lives.' : 'Refresh the court or improve relations with your neighbours. New matches may appear as time passes.'}</p></div>`;
  return modalFrame({
    kicker: 'Dynasty', title: 'A Marriage Match', sub: p ? `${p.name} ${p.dynasty} · ${p.spouseId ? 'married' : 'unwed'}` : '', icon: 'rings', body,
    foot: `<button type="button" class="btn btn-ghost" data-action="close-modal">Not now</button>`
  });
}

function cbAvailability(cbId, county, defender) {
  const r = playerRealm(game), p = player(game);
  const cb = CASUS_BELLI[cbId];
  let ok = true, reason = '';
  if (!r || !p || !cb) return { ok: false, reason: 'Unavailable' };
  if (r.id === defender?.id) return { ok: false, reason: 'Your own realm' };
  if ((r.prestige || 0) < (cb.prestige || 0)) { ok = false; reason = `Needs ${cb.prestige} prestige`; }
  else if ((r.piety || 0) < (cb.piety || 0)) { ok = false; reason = `Needs ${cb.piety} piety`; }
  else if (cbId === 'holy_war' && religionInfo(r.religion).group === religionInfo(defender?.religion).group) { ok = false; reason = 'Only against another faith'; }
  else if (cbId === 'fabricated' || cbId === 'press_claim') {
    const hasClaim = county && (p.claims?.some(c => c.type === 'county' && c.id === county.id) || county.claims?.includes(p.id));
    if (!hasClaim) { ok = false; reason = 'No claim on this county'; }
  } else if (cbId === 'de_jure') {
    const k = county ? game.titles[county.kingdomId] : null;
    const has = p.titles?.some(t => t.type === 'kingdom' && t.id === k?.id) || p.titles?.some(t => t.type === 'empire' && game.titles[t.id]?.kingdoms?.includes(k?.id));
    if (!has) { ok = false; reason = 'You do not hold its de jure kingdom'; }
  } else if (cbId === 'crusade') {
    ok = false; reason = 'Only a crusade proclaimed by the Church';
  }
  if (r?.truces?.[defender?.id] > game.dateAbs) { ok = false; reason = 'A truce still binds you'; }
  return { ok, reason };
}

function modalDeclareWar(data) {
  if (!game) return '';
  const defender = game.realms[data.defenderId];
  if (!defender) return modalFrame({ title: 'No such realm', body: empty('That realm has vanished.') });
  const r = playerRealm(game), p = player(game);
  const countyIds = game.counties.filter(c => c.realmId === defender.id).map(c => c.id);
  let county = data.countyId != null ? game.counties[data.countyId] : game.counties[countyIds[0]];
  if (!county || county.realmId !== defender.id) county = game.counties[countyIds[0]];
  if (!county) return modalFrame({ title: 'No land to contest', body: empty('That realm holds no counties.') });
  const atWar = game.wars.find(w => w.active && ((w.attacker === r.id && w.defender === defender.id) || (w.defender === r.id && w.attacker === defender.id)));
  const truce = (r.truces?.[defender.id] || 0) > game.dateAbs;
  const options = Object.entries(CASUS_BELLI).map(([id, cb]) => {
    const av = cbAvailability(id, county, defender);
    return `<label class="cb-card ${av.ok ? '' : 'disabled'}">
      <input type="radio" name="cb" value="${id}" ${av.ok ? '' : 'disabled'} ${id === 'conquest' && av.ok ? 'checked' : ''}>
      <span class="cb-body"><span class="cb-name">${ico(cb.icon)}${esc(cb.name)}</span><em>${esc(cb.desc)}</em>
      <span class="cb-cost">${cb.prestige ? cb.prestige + ' prestige' : ''}${cb.prestige && cb.piety ? ' · ' : ''}${cb.piety ? cb.piety + ' piety' : ''}${!cb.prestige && !cb.piety ? 'no cost' : ''}</span>
      ${av.ok ? '' : `<span class="cb-reason">${esc(av.reason)}</span>`}</span>
    </label>`;
  }).join('');
  const body = `
    <div class="war-declare-head">
      <div class="war-declare-side">${coat(r, 48)}<span><span class="kicker">Attacker</span><strong>${esc(r.short)}</strong><em>${num(r.prestige)} prestige · ${num(r.piety)} piety</em></span></div>
      <span class="war-vs">${ico('sword')}</span>
      <div class="war-declare-side">${coat(defender, 48)}<span><span class="kicker">Defender</span><strong>${esc(defender.short)}</strong><em>${num(realmMaxLevy(game, defender))} levy · ${esc(rankName(defender.rank))}</em></span></div>
    </div>
    ${atWar ? `<div class="warn-box">${ico('sword')}You are already at war with ${esc(defender.short)}. A new declaration cannot be made.</div>` : ''}
    ${truce ? `<div class="warn-box">${ico('hourglass')}A truce with ${esc(defender.short)} has not yet expired.</div>` : ''}
    <div class="field-row">
      <label for="modal-war-county">County to contest</label>
      <select id="modal-war-county" data-change="war-county">${countyIds.map(cid => `<option value="${cid}" ${cid === county.id ? 'selected' : ''}>${esc(game.counties[cid].name)} — dev ${game.counties[cid].dev}</option>`).join('')}</select>
    </div>
    <h3 class="modal-subhead">Cause for war</h3>
    <div class="cb-grid">${options}</div>`;
  return modalFrame({
    kicker: 'The dogs of war', title: `Declare war on ${defender.short}`, sub: 'Choose your cause carefully. Some wars are remembered.', icon: 'sword', body, cls: 'wide-modal',
    foot: `<button type="button" class="btn btn-ghost" data-action="close-modal">Withdraw</button><button type="button" class="btn btn-danger" data-action="start-war" ${atWar || truce ? 'disabled' : ''}>${ico('sword')}Declare war</button>`
  });
}

function modalCouncilAssign(data) {
  const r = playerRealm(game);
  const seat = COUNCIL_SEATS.find(s => s.id === data.seat);
  if (!r || !seat) return '';
  const current = r.council[seat.id];
  const list = councilCandidates(game, r.id);
  const body = `
    <div class="seat-head-banner" style="--seat-color:${seat.color}">${ico(seat.icon)}<div><h3>${esc(seat.name)}</h3><p>${esc(seat.desc)}</p></div><span class="tag gold">${esc(seat.stat.toUpperCase())} matters</span></div>
    <div class="candidate-list">${list.length ? list.map(c => {
      const isCurrent = c.id === current;
      return `<div class="candidate ${isCurrent ? 'current' : ''}">
        ${avatar(c, 44, r)}
        <div class="candidate-copy"><strong>${esc(c.name)} ${esc(c.dynasty || '')}</strong><em>${esc(charStatus(c))} · ${esc(titleOfChar(c))}</em>
          <div class="candidate-stats"><span>DIP <b>${effectiveStat(game, c, 'dip')}</b></span><span>MAR <b>${effectiveStat(game, c, 'mar')}</b></span><span>STEW <b>${effectiveStat(game, c, 'stew')}</b></span><span>INT <b>${effectiveStat(game, c, 'int')}</b></span><span>LEA <b>${effectiveStat(game, c, 'lea')}</b></span></div>
        </div>
        <button type="button" class="mini-btn ${isCurrent ? 'current' : ''}" data-action="assign-councillor" data-seat="${seat.id}" data-char="${c.id}" ${isCurrent ? 'disabled' : ''}>${isCurrent ? 'Seated' : 'Appoint'}</button>
      </div>`;
    }).join('') : empty('No suitable courtiers.')}</div>`;
  return modalFrame({
    kicker: 'The small council', title: `Appoint a ${seat.name}`, sub: `${r.short} · ${seat.stat.toUpperCase()} is the seat's chief skill`, icon: seat.icon, body, cls: 'medium-modal',
    foot: `<button type="button" class="btn btn-ghost" data-action="close-modal">Close</button>`
  });
}

function targetOptions(needs, task) {
  const r = playerRealm(game);
  if (!needs) return '';
  if (needs === 'demesneCounty') {
    const list = demesneCounties(game, r.id);
    return `<select id="task-target-${task}">${list.map(c => `<option value="${c.id}">${esc(c.name)} · dev ${c.dev}</option>`).join('')}</select>`;
  }
  if (needs === 'county') {
    const neighbours = new Set(neighborRealmIds(r.id));
    const foreign = game.counties.filter(c => c.realmId !== r.id);
    foreign.sort((a, b) => {
      const na = neighbours.has(a.realmId) ? 0 : 1, nb = neighbours.has(b.realmId) ? 0 : 1;
      return (na - nb) || (b.dev - a.dev);
    });
    return `<select id="task-target-${task}">${foreign.map(c => `<option value="${c.id}">${esc(c.name)} — ${esc(game.realms[c.realmId]?.short || '')}</option>`).join('')}</select>`;
  }
  if (needs === 'realm') {
    const ids = neighborRealmIds(r.id);
    const list = ids.length ? ids.map(id => game.realms[id]).filter(Boolean) : Object.values(game.realms).filter(x => x.id !== r.id);
    return `<select id="task-target-${task}">${list.map(x => `<option value="${x.id}">${esc(x.short)} · ${esc(relationLabel(realmRelation(game, x.id)))}</option>`).join('')}</select>`;
  }
  if (needs === 'character') {
    const ids = [...new Set([...(r.court || []), ...realmVassals(game, r.id).map(c => c.id)])];
    const list = ids.map(id => game.chars[id]).filter(c => c && c.alive && c.id !== r.rulerId);
    return `<select id="task-target-${task}">${list.map(c => `<option value="${c.id}">${esc(c.name)} ${esc(c.dynasty || '')} · ${esc(titleOfChar(c))}</option>`).join('')}</select>`;
  }
  return '';
}

function modalCouncilTask(data) {
  const r = playerRealm(game);
  const seat = COUNCIL_SEATS.find(s => s.id === data.seat);
  if (!r || !seat) return '';
  const cc = councilor(game, r, seat.id);
  if (!cc) return modalFrame({ title: 'Seat vacant', body: empty('Appoint a councillor before giving tasks.', 'people') });
  const busy = !!r.councilTasks?.[seat.id];
  const tasks = Object.entries(COUNCIL_TASKS).filter(([, t]) => t.seat === seat.id);
  const cards = tasks.map(([id, t]) => {
    const canAfford = r.gold >= (t.cost || 0);
    const disabled = busy || !canAfford;
    return `<div class="task-card ${disabled ? 'disabled' : ''}">
      <div class="task-card-head">${ico(t.icon)}<span><strong>${esc(t.name)}</strong><em>${t.days} days · ${t.cost || 0} gold</em></span></div>
      <p>${esc(t.desc)}</p>
      ${t.needsTarget ? `<div class="task-target"><label>Target</label>${targetOptions(t.needsTarget, id)}</div>` : ''}
      <div class="task-card-foot">
        <span>${canAfford ? '' : 'Not enough gold'}</span>
        <button type="button" class="mini-btn" data-action="start-council-task" data-seat="${seat.id}" data-task="${id}" ${disabled ? 'disabled' : ''}>Begin</button>
      </div>
    </div>`;
  }).join('');
  const body = `<div class="seat-head-banner" style="--seat-color:${seat.color}">${avatar(cc, 48, r)}<div><h3>${esc(cc.name)} ${esc(cc.dynasty || '')}</h3><p>${esc(seat.name)} · ${seat.stat.toUpperCase()} ${effectiveStat(game, cc, seat.stat)}</p></div>${busy ? statusTag('Already busy', 'danger') : statusTag('Available', 'good')}</div>
    <div class="task-grid">${cards}</div>`;
  return modalFrame({
    kicker: seat.name, title: 'Give a council task', sub: `${r.short} · ${num(r.gold, 1)} gold available`, icon: seat.icon, body, cls: 'wide-modal',
    foot: `<button type="button" class="btn btn-ghost" data-action="close-modal">Close</button>`
  });
}

function modalGrant(data) {
  const r = playerRealm(game);
  if (!r) return '';
  const counties = demesneCounties(game, r.id);
  const candidates = grantCandidates(game);
  const fixedChar = data.charId ? game.chars[data.charId] : null;
  const fixedCounty = data.countyId != null ? game.counties[data.countyId] : null;
  const body = counties.length ? `
    <p class="modal-lede">Granting a county creates a sworn vassal. They will remember the gift — and their descendants will hold the land after them.</p>
    ${fixedChar ? `<div class="grant-char">${avatar(fixedChar, 52, r)}<div><strong>${esc(fixedChar.name)} ${esc(fixedChar.dynasty || '')}</strong><em>${esc(charStatus(fixedChar))} · ${esc(titleOfChar(fixedChar))}</em></div></div>` : `
      <div class="field-row"><label for="grant-char">New lord</label><select id="grant-char">${candidates.map(c => `<option value="${c.id}">${esc(c.name)} ${esc(c.dynasty || '')} · DIP ${effectiveStat(game, c, 'dip')}</option>`).join('')}</select></div>`}
    <div class="field-row"><label for="grant-county">County</label><select id="grant-county">${counties.map(c => `<option value="${c.id}" ${fixedCounty && fixedCounty.id === c.id ? 'selected' : ''}>${esc(c.name)} · dev ${c.dev} · ${num(countyTax(game, c), 1)}g</option>`).join('')}</select></div>
    <div class="warn-box subtle">${ico('scroll')}The county leaves your demesne and becomes a vassal holding. You will receive a share of its taxes and levies.</div>`
    : `<div class="modal-centered">${ico('castle', 'big-ico')}<h3>No demesne to grant</h3><p>You hold no counties directly, or they are all you have left.</p></div>`;
  return modalFrame({
    kicker: 'Landed titles', title: 'Grant a county', sub: `${r.short} · ${counties.length} demesne ${counties.length === 1 ? 'county' : 'counties'}`, icon: 'castle', body, cls: 'medium-modal',
    foot: `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="confirm-grant" ${counties.length && (fixedChar || candidates.length) ? '' : 'disabled'}>${ico('castle')}Grant county</button>`
  });
}

function modalRaise(data) {
  const r = playerRealm(game);
  if (!r) return '';
  const available = availableLevy(game, r.id);
  const counties = game.counties.filter(c => c.realmId === r.id && !c.occupiedBy);
  const preferred = data.countyId != null ? data.countyId : r.capitalId;
  const body = available < 50 ? `<div class="modal-centered">${ico('banner', 'big-ico')}<h3>No levies available</h3><p>Your vassals are exhausted, already under arms, or unwilling. Wait for the levies to recover or end a war.</p></div>` : `
    <p class="modal-lede">Your realm can still muster <b>${num(available)}</b> men. Levies cost money each month while they are raised.</p>
    <div class="field-row"><label for="raise-county">Muster at</label><select id="raise-county">${counties.map(c => `<option value="${c.id}" ${c.id === preferred ? 'selected' : ''}>${esc(c.name)} · ${num(countyLevy(game, c))} local levy</option>`).join('')}</select></div>
    <div class="field-row"><label for="raise-troops">Men to raise</label>
      <div class="range-row"><input type="range" id="raise-troops" min="50" max="${available}" step="10" value="${available}"><output id="raise-troops-out">${num(available)}</output></div>
    </div>
    <div class="warn-box subtle">${ico('coin')}An army of this size costs roughly <b>${num(available * 0.018, 1)}g</b> per month in upkeep.</div>`;
  return modalFrame({
    kicker: 'Muster', title: 'Raise the levies', sub: `${r.short} · ${num(available)} men available`, icon: 'banner', body, cls: 'medium-modal',
    foot: `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="confirm-raise" ${available < 50 ? 'disabled' : ''}>${ico('banner')}Muster</button>`
  });
}

function modalRealmInfo(data) {
  const other = game.realms[data.realmId];
  if (!other) return '';
  const ruler = game.chars[other.rulerId];
  const rel = realmRelation(game, other.id);
  const ally = (playerRealm(game).allies || []).includes(other.id);
  const atWar = warForPlayer(game).some(w => w.attacker === other.id || w.defender === other.id);
  const truce = (playerRealm(game).truces?.[other.id] || 0) > game.dateAbs;
  const counties = game.counties.filter(c => c.realmId === other.id).sort((a, b) => b.dev - a.dev);
  const body = `
    <div class="realm-info-head">
      ${coat(other, 82)}
      <div><span class="kicker">${esc(rankName(other.rank))} · ${esc(governmentName(other.government))}</span><h3>${esc(other.name)}</h3>
        <p>${esc(ruler?.name || 'Unknown')} ${esc(ruler?.dynasty || '')} · ${ruler ? esc(charStatus(ruler)) : ''}</p>
        <div class="hero-tags">${statusTag(religionInfo(other.religion).short, 'faith')}${statusTag(cultureInfo(other.culture).name, 'culture')}${ally ? statusTag('Allied', 'good') : ''}${atWar ? statusTag('At war', 'danger') : ''}${truce ? statusTag('Truce', 'fair') : ''}</div>
      </div>
      <span class="relation big ${relTone(rel)}">${rel >= 0 ? '+' : ''}${rel}<i>${esc(relationLabel(rel))}</i></span>
    </div>
    <div class="stat-tile-grid four">
      ${statTile('banner', 'Max levy', num(realmMaxLevy(game, other)), 'men')}
      ${statTile('map', 'Counties', num(counties.length), 'de facto')}
      ${statTile('coin', 'Treasury', num(other.gold, 1) + 'g', 'estimated')}
      ${statTile('crown', 'Prestige', num(other.prestige), 'realm')}
    </div>
    ${ruler ? `<div class="holding-row"><span class="kicker">Ruler</span>${charLink(ruler, { size: 34 })}<span class="muted">${esc(charStatus(ruler))}</span></div>` : ''}
    <h3 class="modal-subhead">Principal counties</h3>
    <div class="mini-county-grid">${counties.slice(0, 8).map(c => countyLink(c, { size: 20 })).join('')}</div>
    <div class="modal-actions-row">
      <button type="button" class="btn btn-danger" data-action="declare-war" data-realm="${other.id}">${ico('sword')}Declare war</button>
      <button type="button" class="btn btn-ghost" data-action="improve-relations" data-realm="${other.id}">${ico('handshake')}Send envoys</button>
      <button type="button" class="btn btn-ghost" data-action="tab" data-tab="diplomacy">${ico('handshake')}Diplomacy</button>
    </div>`;
  return modalFrame({
    kicker: 'Foreign court', title: other.short, sub: `${counties.length} counties · ${esc(relationLabel(rel))}`, icon: 'crown', body, cls: 'wide-modal',
    foot: `<button type="button" class="btn btn-ghost" data-action="close-modal">Close</button>`
  });
}

function renderEventModal() {
  const ev = game.pendingEvent;
  const body = `
    <div class="event-scene">
      <div class="event-icon">${ico(ev.icon || 'scroll')}</div>
      <p class="event-text">${esc(ev.text)}</p>
      <div class="event-options">${ev.options.map((o, i) => `
        <button type="button" class="event-option" data-action="event-option" data-index="${i}" ${o.enabled ? '' : 'disabled'}>
          <span class="event-number">${i + 1}</span>
          <span class="event-option-copy"><strong>${esc(o.label)}</strong><em>${esc(o.hint)}</em></span>
          ${ico('arrowRight')}
        </button>`).join('')}</div>
      <p class="event-footnote">${ico('hourglass')}Time is paused while the realm awaits your decision.</p>
    </div>`;
  el.modal.innerHTML = modalFrame({
    kicker: `Anno Domini ${game.date.y}`, title: ev.title, sub: dateStr(game), icon: ev.icon || 'scroll',
    iconHtml: `<span class="event-head-ico">${ico(ev.icon || 'scroll')}</span>`,
    body, closable: false
  });
  showModalLayer();
}

function renderEventResult() {
  const res = ui.eventResult || {};
  const body = `
    <div class="event-result">
      <div class="event-result-ico">${ico(res.icon || 'scroll')}</div>
      <p>${esc(res.text || 'The matter is settled.')}</p>
    </div>`;
  el.modal.innerHTML = modalFrame({
    kicker: 'The matter is settled', title: 'The Realm Moves On', sub: dateStr(game), icon: res.icon || 'scroll',
    body, closable: false,
    foot: `<button type="button" class="btn btn-primary" data-action="event-continue">Continue</button>`
  });
  showModalLayer();
}

function renderGameOver() {
  const p = game.chars[game.playerId] || player(game);
  const r = playerRealm(game);
  const body = `
    <div class="gameover-scene">
      <div class="gameover-ico">${ico('skull')}</div>
      <h3>The Chronicle Closes</h3>
      <p>${esc(p?.name || 'Your ruler')} ${esc(p?.dynasty || '')} is dead, and no heir remains to take up the crown. The house of ${esc(game.dynasty.name || 'your line')} passes into memory.</p>
      <div class="gameover-stats">
        <span><b>${num(game.stats.warsWon || 0)}</b><i>wars won</i></span>
        <span><b>${num(game.stats.countiesConquered || 0)}</b><i>counties conquered</i></span>
        <span><b>${num(game.stats.titlesCreated || 0)}</b><i>titles created</i></span>
        <span><b>${num(game.dynasty.renown, 0)}</b><i>dynasty renown</i></span>
      </div>
      <p class="muted">${esc(r?.name || 'The realm')} endures under another house. Your story is written.</p>
    </div>`;
  el.modal.innerHTML = modalFrame({
    kicker: 'Finis', title: 'The Dynasty Ends', sub: dateStr(game), icon: 'skull', body, closable: false,
    foot: `<button type="button" class="btn btn-primary" data-action="back-title">Return to the title screen</button>`
  });
  showModalLayer();
}

function syncOverlays() {
  if (!game) { return; }
  if (game.pendingEvent && ui.eventModalId !== game.pendingEvent.id) {
    ui.eventModalId = game.pendingEvent.id;
    ui.eventResult = null;
    renderModal();
  }
  if (!game.pendingEvent && !ui.eventResult && ui.eventModalId) {
    ui.eventModalId = null;
    if (!ui.modal) renderModal();
  }
  if (game.gameOver && !ui.gameOverShown) {
    ui.gameOverShown = true;
    renderModal();
  }
}

// ---------------------------------------------------------------------------
// Actions, boot, game loop
// ---------------------------------------------------------------------------
const NUMERIC = /^-?\d+$/;
function idValue(v) {
  if (v == null || v === '') return null;
  return NUMERIC.test(v) ? Number(v) : v;
}

function refresh(force = true) {
  if (!game) return;
  renderAll(force);
  syncOverlays();
}

function report(res, success, fallback = 'That order could not be carried out.') {
  const ok = !!res?.ok;
  if (ok) {
    const text = res.msg || success;
    if (text) toast(text, 'good', 'check');
  } else {
    toast(res?.msg || fallback, 'danger', 'skull');
  }
  return ok;
}

function closePanel() {
  ui.panelOpen = false;
  el.sidePanel.classList.remove('open');
  renderRail();
  window.setTimeout(() => mapView?.resize(), 40);
}

function selectedRadio(name) {
  return document.querySelector(`input[name="${name}"]:checked`);
}

function setSpeed(id) {
  if (!game) return;
  const sp = SPEEDS.find(s => s.id === Number(id));
  if (!sp) return;
  game.speed = sp.id;
  renderTopbar();
  toast(`Time flows at ${sp.label.toLowerCase()} pace.`, 'info', 'hourglass');
}

function toggleTime() {
  if (!game || game.pendingEvent || game.gameOver) return;
  game.paused = !game.paused;
  renderTopbar();
  toast(game.paused ? 'Time is paused.' : 'Time resumes its course.', 'info', game.paused ? 'pause' : 'play');
}

function fabricateClaim(countyId) {
  const p = player(game), r = playerRealm(game), c = game.counties[countyId];
  if (!p || !r || !c) return;
  if (c.realmId === r.id) { toast('That county is already within your realm.', 'danger', 'claim'); return; }
  if ((p.claims || []).some(cl => cl.type === 'county' && cl.id === c.id)) { toast('You already hold a claim on that county.', 'info', 'claim'); return; }
  const cost = 40;
  if ((r.gold || 0) < cost) { toast(`A forged claim costs ${cost} gold.`, 'danger', 'coin'); return; }
  changeGold(game, r.id, -cost);
  addClaim(game, p.id, c.id);
  notify(game, 'A Claim Forged', `Your scribes have produced a claim on ${c.name}.`, 'claim', { type: 'diplomacy', countyId: c.id });
  chronicle(game, `${dateStr(game)} — A claim on ${c.name} is forged.`, 'claim');
  toast(`A claim on ${c.name} is now yours. (−${cost}g)`, 'good', 'claim');
  refresh();
}

function sendEnvoys(realmId) {
  const r = playerRealm(game), other = game.realms[realmId];
  if (!r || !other || other.id === r.id) return;
  const cost = 15;
  if ((r.gold || 0) < cost) { toast(`Envoys require ${cost} gold in gifts.`, 'danger', 'coin'); return; }
  changeGold(game, r.id, -cost);
  other.opinion = clamp((other.opinion || 0) + 12, -100, 100);
  notify(game, 'Envoys Received', `Your envoys are welcomed at the court of ${other.short}. Relations improve.`, 'handshake', { type: 'diplomacy', realmId: other.id });
  toast(`Relations with ${other.short} improve. (−${cost}g)`, 'good', 'handshake');
  refresh();
}

function openWarModal(realmId, countyId) {
  let defenderId = realmId;
  if (!defenderId && countyId != null) defenderId = game.counties[countyId]?.realmId;
  if (!defenderId || !game.realms[defenderId]) { toast('No realm can be found there.', 'danger', 'sword'); return; }
  openModal('declare-war', { defenderId, countyId: countyId != null ? Number(countyId) : null });
}

function confirmStartWar() {
  if (!game) return;
  const data = ui.modal?.data || {};
  const cb = selectedRadio('cb');
  const countyId = Number(document.getElementById('modal-war-county')?.value);
  if (!cb) { toast('Choose a cause for war.', 'danger', 'sword'); return; }
  const res = declareWar(game, game.playerRealmId, data.defenderId, cb.value, countyId);
  if (!report(res, 'War is declared. The levies will be mustered.', 'The declaration was refused.')) return;
  closeModal(true);
  setTab('war');
  refresh();
}

function confirmGrantCounty() {
  const charId = document.getElementById('grant-char')?.value || ui.modal?.data?.charId;
  const countyId = Number(document.getElementById('grant-county')?.value ?? ui.modal?.data?.countyId);
  if (!charId || countyId == null) { toast('Choose a lord and a county.', 'danger', 'castle'); return; }
  const res = grantCountyTo(game, countyId, charId);
  if (!report(res, `The county is granted to a new sworn lord.`)) return;
  closeModal(true);
  setTab('realm');
  refresh();
}

function confirmRaiseArmy() {
  const countyId = Number(document.getElementById('raise-county')?.value ?? playerRealm(game)?.capitalId);
  const troops = Number(document.getElementById('raise-troops')?.value || 0) || null;
  const res = raiseArmy(game, game.playerRealmId, countyId, troops);
  if (!report(res, 'The levies muster under your banner.')) return;
  if (res.army) {
    game.selectedArmyId = res.army.id;
    mapView?.setSelectedArmy(res.army.id);
  }
  closeModal(true);
  setTab('war');
  refresh();
}

function handleAction(action, data, btn, event) {
  if (!action) return;
  switch (action) {
    // --- title screen -------------------------------------------------------
    case 'select-realm':
      ui.titleRealmId = data.realm;
      renderRealmPicker();
      return;
    case 'start-game':
      startGame(ui.titleRealmId || 'england');
      return;
    case 'continue-game':
      loadGame();
      return;
    case 'open-help':
      openModal('help');
      return;
    case 'back-title':
      if (game) saveGame(true);
      backToTitle();
      return;

    // --- shell --------------------------------------------------------------
    case 'tab':
      setTab(data.tab);
      return;
    case 'close-panel':
      closePanel();
      return;
    case 'map-mode':
      setMapMode(data.mode);
      return;
    case 'zoom-in':
      mapView?.zoomBy(1.22);
      return;
    case 'zoom-out':
      mapView?.zoomBy(0.82);
      return;
    case 'zoom-fit':
      mapView?.fit();
      return;
    case 'toggle-pause':
      toggleTime();
      return;
    case 'speed':
      setSpeed(data.speed);
      return;
    case 'step-month':
      if (!game || game.pendingEvent || game.gameOver) return;
      advanceOneMonth(game);
      pollNotifications();
      refresh();
      return;
    case 'save-game':
      saveGame();
      return;
    case 'open-chronicle':
      ui.chronicleTab = ui.chronicleTab || 'notifications';
      openModal('chronicle');
      return;
    case 'chron-tab':
      ui.chronicleTab = data.tab || 'notifications';
      renderModal();
      return;
    case 'mark-read':
      if (!game) return;
      markNotificationsRead(game);
      ui.seenNotif = new Set((game.notifications || []).map(n => n.id));
      if (ui.modal?.kind === 'chronicle') renderModal();
      toast('All news is marked as read.', 'info', 'check');
      refresh();
      return;

    // --- selection ----------------------------------------------------------
    case 'select-char':
      selectChar(data.char);
      return;
    case 'select-county':
      selectCounty(idValue(data.county), true);
      return;
    case 'select-army':
      selectArmy(data.army);
      return;
    case 'select-realm-view':
      if (game?.realms[data.realm]) openModal('realm-info', { realmId: data.realm });
      return;

    // --- character & dynasty -------------------------------------------------
    case 'open-marriage':
      openModal('marriage');
      return;
    case 'pick-spouse': {
      const res = arrangeMarriage(game, data.char);
      if (!report(res, 'The wedding is celebrated across the realm.')) return;
      closeModal(true);
      setTab('character');
      refresh();
      return;
    }
    case 'name-heir': {
      const res = nameHeir(game, data.char);
      report(res, 'Your heir is proclaimed before the court.');
      refresh();
      return;
    }
    case 'scheme': {
      const r = playerRealm(game);
      const res = startCouncilTask(game, r.id, 'spymaster', 'scheme', data.char);
      report(res, 'Your spymaster begins to weave a scheme.');
      refresh();
      return;
    }
    case 'open-grant':
      openModal('grant-county', {
        charId: data.char || null,
        countyId: data.county != null ? idValue(data.county) : null
      });
      return;
    case 'confirm-grant':
      confirmGrantCounty();
      return;
    case 'buy-legacy': {
      const res = buyLegacy(game, data.key);
      report(res, 'Your dynasty embraces a new legacy.');
      refresh();
      return;
    }

    // --- council ------------------------------------------------------------
    case 'council-assign':
      openModal('council-assign', { seat: data.seat });
      return;
    case 'assign-councillor': {
      const res = setCouncilor(game, game.playerRealmId, data.seat, data.char);
      if (!report(res, 'The councillor takes their seat.')) return;
      closeModal(true);
      setTab('council');
      refresh();
      return;
    }
    case 'council-task':
      openModal('council-task', { seat: data.seat });
      return;
    case 'start-council-task': {
      const targetEl = document.getElementById('task-target-' + data.task);
      let targetId = targetEl ? targetEl.value : null;
      if (targetId != null && NUMERIC.test(targetId)) targetId = Number(targetId);
      const res = startCouncilTask(game, game.playerRealmId, data.seat, data.task, targetId);
      if (!report(res, 'The council sets to work.')) return;
      closeModal(true);
      setTab('council');
      refresh();
      return;
    }
    case 'cancel-task':
      cancelCouncilTask(game, game.playerRealmId, data.seat);
      toast('The council task is abandoned.', 'info', 'scroll');
      refresh();
      return;

    // --- titles & claims ----------------------------------------------------
    case 'create-title': {
      const res = createTitle(game, data.title);
      report(res, 'The title is proclaimed by right of arms and law.');
      refresh();
      return;
    }
    case 'fabricate-claim':
      fabricateClaim(idValue(data.county));
      return;

    // --- diplomacy & war ----------------------------------------------------
    case 'improve-relations':
      sendEnvoys(data.realm);
      return;
    case 'declare-war':
      openWarModal(data.realm, data.county != null ? idValue(data.county) : null);
      return;
    case 'start-war':
      confirmStartWar();
      return;
    case 'open-raise':
      openModal('raise-levy', { countyId: data.county != null ? idValue(data.county) : null });
      return;
    case 'confirm-raise':
      confirmRaiseArmy();
      return;
    case 'march-army': {
      const id = data.army || game?.selectedArmyId;
      if (id) startPickArmy(id);
      else toast('Select an army first.', 'info', 'banner');
      return;
    }
    case 'march-army-here': {
      const armyId = data.army || game?.selectedArmyId;
      const countyId = idValue(data.county);
      if (!armyId) { toast('Select an army first.', 'info', 'banner'); return; }
      const res = orderArmyMove(game, armyId, countyId);
      if (report(res, 'Orders are given.')) {
        game.selectedArmyId = armyId;
        mapView?.setSelectedArmy(armyId);
        setTab('war');
      }
      refresh();
      return;
    }
    case 'disband-army': {
      const id = data.army;
      const res = disbandArmy(game, id);
      if (report(res, 'The army is disbanded.')) {
        if (game.selectedArmyId === id) { game.selectedArmyId = null; mapView?.setSelectedArmy(null); }
      }
      refresh();
      return;
    }
    case 'peace-demand': {
      const res = proposePeace(game, data.war, 'demand');
      report(res, 'The war ends in your favour.');
      refresh();
      return;
    }
    case 'peace-white': {
      const res = proposePeace(game, data.war, 'white');
      report(res, 'A white peace is signed.');
      refresh();
      return;
    }
    case 'peace-cede': {
      const res = proposePeace(game, data.war, 'cede');
      report(res, 'The disputed county is ceded.');
      refresh();
      return;
    }
    case 'peace-accept':
      acceptAiPeace(game, data.war, true);
      toast('The enemy\u2019s terms are accepted.', 'good', 'peace');
      refresh();
      return;
    case 'peace-refuse':
      acceptAiPeace(game, data.war, false);
      toast('The enemy\u2019s offer is refused.', 'war', 'sword');
      refresh();
      return;

    // --- laws & construction ------------------------------------------------
    case 'law-set': {
      const res = setLaw(game, game.playerRealmId, data.law, Number(data.value));
      report(res, 'The law is reformed.');
      refresh();
      return;
    }
    case 'build': {
      const res = buildBuilding(game, game.playerRealmId, idValue(data.county), data.type);
      report(res, 'Construction begins and is swiftly completed.');
      refresh();
      return;
    }

    // --- modals & events ----------------------------------------------------
    case 'close-modal':
      closeModal();
      return;
    case 'event-option': {
      if (!game?.pendingEvent) return;
      const iconName = game.pendingEvent.icon || 'scroll';
      const result = resolvePendingEvent(game, Number(data.index));
      ui.eventResult = {
        text: typeof result === 'string' ? result : (result?.text || 'The matter is settled.'),
        icon: iconName
      };
      ui.eventModalId = null;
      renderModal();
      refresh();
      return;
    }
    case 'event-continue':
      ui.eventResult = null;
      ui.eventModalId = null;
      hideModalLayer();
      refresh();
      return;
    default:
      return;
  }
}

function onDocumentClick(event) {
  const btn = event.target.closest?.('[data-action]');
  if (!btn || btn.disabled) return;
  event.preventDefault();
  handleAction(btn.dataset.action, btn.dataset, btn, event);
}

function onDocumentChange(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.matches('[data-change="war-county"]') && ui.modal?.kind === 'declare-war') {
    openModal('declare-war', {
      defenderId: ui.modal.data.defenderId,
      countyId: Number(target.value)
    });
  }
}

function onDocumentInput(event) {
  const target = event.target;
  if (target?.id === 'raise-troops') {
    const out = document.getElementById('raise-troops-out');
    if (out) out.textContent = fmt(Number(target.value));
  }
}

function onDocumentKey(event) {
  const tag = (event.target?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;

  if (!game) {
    if ((event.key === 'Enter' || event.key === ' ') && document.body.dataset.screen === 'title') {
      event.preventDefault();
      startGame(ui.titleRealmId || 'england');
    }
    return;
  }

  if (event.key === ' ') {
    event.preventDefault();
    toggleTime();
    return;
  }
  if (event.key === 'Escape') {
    if (ui.pick) cancelPick();
    else if (game.pendingEvent || ui.eventResult) { /* a decision is required */ }
    else if (ui.modal) closeModal();
    else if (ui.panelOpen) closePanel();
    return;
  }
  if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
    event.preventDefault();
    openModal('help');
    return;
  }
  if (event.key >= '1' && event.key <= '3') {
    setSpeed(Number(event.key));
    return;
  }
  const key = event.key.toLowerCase();
  if (key === 's') { saveGame(); return; }
  if (key === 'c') { openModal('chronicle'); return; }
  if (key === 'f') { mapView?.fit(); return; }
  if (key === 'm') {
    const i = MAP_MODES.findIndex(m => m.id === (mapView?.mode || 'political'));
    setMapMode(MAP_MODES[(i + 1) % MAP_MODES.length].id);
    return;
  }
  if (event.key === '+' || event.key === '=') { mapView?.zoomBy(1.22); return; }
  if (event.key === '-') { mapView?.zoomBy(0.82); return; }
}

let lastFrameTs = 0;
let lastMapFrame = 0;
let lastChromeFrame = 0;
let lastAutosaveAt = 0;
let timeAccumulator = 0;

function gameFrame(ts) {
  requestAnimationFrame(gameFrame);
  if (!game) {
    lastFrameTs = ts;
    timeAccumulator = 0;
    return;
  }
  const dt = Math.min(220, Math.max(0, ts - (lastFrameTs || ts)));
  lastFrameTs = ts;

  const running = !game.paused && !game.pendingEvent && !game.gameOver;
  if (running) {
    const sp = SPEEDS.find(s => s.id === game.speed) || SPEEDS[0];
    const tickMs = sp.id === 1 ? 850 : sp.id === 2 ? 640 : 470;
    timeAccumulator += dt;
    let guard = 0;
    while (timeAccumulator >= tickMs && guard++ < 3) {
      timeAccumulator -= tickMs;
      advanceDays(game, sp.days);
      pollNotifications();
      if (game.pendingEvent || game.gameOver) break;
    }
  } else {
    timeAccumulator = 0;
  }

  if (mapView && ts - lastMapFrame > 32) {
    mapView.render();
    lastMapFrame = ts;
  }

  if (game.uiDirty || ts - lastChromeFrame > 750) {
    lastChromeFrame = ts;
    renderAll();
    syncOverlays();
    game.uiDirty = false;
  }

  if (running && Date.now() - lastAutosaveAt > 45000) {
    lastAutosaveAt = Date.now();
    saveGame(true);
  }
}

function boot() {
  buildTitleMap();
  renderRealmPicker();
  refreshContinue();
  if (el.loreIcon) el.loreIcon.innerHTML = ico('crown');
  const startGlyph = document.getElementById('start-glyph');
  if (startGlyph) startGlyph.innerHTML = ico('crown');
  showTitle();
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('change', onDocumentChange);
  document.addEventListener('input', onDocumentInput);
  document.addEventListener('keydown', onDocumentKey);
  window.addEventListener('resize', () => {
    if (mapView) mapView.resize();
  });
  lastAutosaveAt = Date.now();
  requestAnimationFrame(gameFrame);
}

boot();



