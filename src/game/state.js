import { WORLD } from '../data/world.js';
import { MAP } from '../data/mapdata.js';
import {
  START_DATE, MONTHS, MONTHS_SHORT, RELIGIONS, CULTURES, TERRAIN, TRAITS,
  RANDOM_TRAITS, NAME_POOLS, COUNCIL_SEATS, LAWS, BUILDINGS
} from './data.js';

// ---------- RNG ----------
export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}

export function rand(game) {
  game.rngState = (game.rngState + 0x6D2B79F5) | 0;
  let t = game.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randInt = (game, min, max) => min + Math.floor(rand(game) * (max - min + 1));
export const pick = (game, arr) => arr[Math.floor(rand(game) * arr.length)];
export const chance = (game, p) => rand(game) < p;
export function shuffle(game, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(game) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function rollout(game, min, max) {
  // bell-ish distribution
  return Math.round(min + (rand(game) + rand(game) + rand(game)) / 3 * (max - min));
}

// ---------- Dates ----------
export function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
export function daysInMonth(y, m) { return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m]; }
export function dateToAbs(d) {
  let total = 0;
  for (let y = 900; y < d.y; y++) total += isLeap(y) ? 366 : 365;
  for (let m = 0; m < d.m; m++) total += daysInMonth(d.y, m);
  return total + d.d - 1;
}
export function absToDate(abs) {
  let y = 900;
  while (true) {
    const len = isLeap(y) ? 366 : 365;
    if (abs >= len) { abs -= len; y++; } else break;
  }
  let m = 0;
  while (abs >= daysInMonth(y, m)) { abs -= daysInMonth(y, m); m++; }
  return { y, m, d: abs + 1 };
}
export function dateStr(game, style = 'long') {
  const d = game.date;
  if (style === 'short') return `${d.d} ${MONTHS_SHORT[d.m]} ${d.y}`;
  if (style === 'iso') return `${d.y}-${String(d.m + 1).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  return `${d.d} ${MONTHS[d.m]} ${d.y}`;
}
export function seasonOf(game) {
  const m = game.date.m;
  return m <= 1 || m === 11 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn';
}
export const absDay = game => dateToAbs(game.date);
export const yearOf = game => game.date.y;
export const monthOf = game => game.date.m;

// ---------- Lookups ----------
export const charById = (game, id) => game.chars[id];
export const realmById = (game, id) => game.realms[id];
export const countyById = (game, id) => game.counties[id];
export const titleById = (game, id) => game.titles[id];
export const player = game => game.chars[game.playerId];
export const playerRealm = game => game.realms[game.playerRealmId];
export const terrainInfo = c => TERRAIN[c.terrain] || TERRAIN.plains;
export const religionInfo = id => RELIGIONS[id] || RELIGIONS.catholic;
export const cultureInfo = id => CULTURES[id] || CULTURES.english;
export const traitInfo = id => TRAITS[id];

export function topLiege(game, charId) {
  let c = game.chars[charId];
  let guard = 0;
  while (c && c.liegeId && game.chars[c.liegeId] && guard++ < 20) c = game.chars[c.liegeId];
  return c || null;
}

export function charRealm(game, charId) {
  const c = game.chars[charId];
  if (!c) return null;
  if (c.realmId) return game.realms[c.realmId];
  const top = topLiege(game, charId);
  return top ? game.realms[top.realmId] : null;
}

export function countyRealm(game, countyId) {
  const c = game.counties[countyId];
  return c ? game.realms[c.realmId] : null;
}

export function charTitles(game, ch) {
  return (ch.titles || []).map(t => game.titles[t.id]).filter(Boolean);
}

export function landTitleLabel(game, ch) {
  if (!ch) return '';
  const titles = charTitles(game, ch).filter(t => t.type !== 'empire' || ch.isRuler);
  if (!titles.length) {
    if (ch.councilSeat) return `Councilor of ${game.realms[ch.realmId]?.short || ''}`;
    if (ch.courtRealmId) return 'Courtier';
    return 'Landless';
  }
  const order = { empire: 0, kingdom: 1, duchy: 2, county: 3 };
  titles.sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9));
  const t = titles[0];
  const g = ch.gender === 'f';
  const prefix = t.type === 'county' ? (g ? 'Countess' : 'Count') : t.type === 'duchy' ? (g ? 'Duchess' : 'Duke') : t.type === 'kingdom' ? (g ? 'Queen' : 'King') : (g ? 'Empress' : 'Emperor');
  return `${prefix} of ${t.name}`;
}

export function fullName(game, ch) {
  if (!ch) return 'Nobody';
  return ch.name;
}

export function charLabel(game, id) {
  const ch = game.chars[id];
  if (!ch) return 'Unknown';
  return `${ch.name}${ch.dynasty ? ' ' + ch.dynasty : ''}`;
}

export function ageOf(game, ch) {
  if (!ch || !ch.birthYear) return 0;
  const end = ch.deathYear || game.date.y;
  let age = end - ch.birthYear;
  if (ch.deathYear) age = Math.max(0, age - 0); // simplification
  return Math.max(0, age);
}

export function isAlive(game, id) { return !!game.chars[id]?.alive; }
export function isAdult(game, ch) { return ageOf(game, ch) >= 16; }

export function effectiveStat(game, ch, key) {
  let v = ch.stats?.[key] || 0;
  for (const t of ch.traits || []) {
    const mod = TRAITS[t]?.mods?.[key];
    if (mod) v += mod;
  }
  return Math.max(0, Math.min(30, v));
}
export function traitHealth(ch) {
  let h = 0;
  for (const t of ch.traits || []) h += TRAITS[t]?.mods?.health || 0;
  return h;
}
export function traitOpinion(ch) {
  let o = 0;
  for (const t of ch.traits || []) o += TRAITS[t]?.opinion || 0;
  return o;
}
export function traitFertility(ch) {
  let f = 0;
  for (const t of ch.traits || []) f += TRAITS[t]?.mods?.fertility || 0;
  return f;
}

export function traitNames(ch) {
  return (ch.traits || []).map(t => TRAITS[t]?.name).filter(Boolean);
}

// ---------- Holdings / titles ----------
export function rulerTitleString(game, realm) {
  const r = game.realms[realm.id];
  return r.rulerTitle || (r.short || r.name);
}

export function primaryTitle(game, ch) {
  if (!ch) return null;
  const ids = ch.titles || [];
  if (!ids.length) return null;
  const order = { empire: 0, kingdom: 1, duchy: 2, county: 3 };
  return ids.map(t => game.titles[t.id]).filter(Boolean).sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9))[0];
}

export function countyHolder(game, county) {
  return game.chars[county.holderId];
}

export function demesneCounties(game, realmId) {
  const realm = game.realms[realmId];
  if (!realm) return [];
  return realm.countyIds.map(id => game.counties[id]).filter(c => c.holderId === realm.rulerId);
}

export function realmVassals(game, realmId) {
  const realm = game.realms[realmId];
  if (!realm) return [];
  return Object.values(game.chars).filter(c => c.alive && c.realmId === realmId && c.liegeId && c.titles?.length && c.id !== realm.rulerId);
}

export function directVassals(game, realmId) {
  const realm = game.realms[realmId];
  if (!realm) return [];
  return Object.values(game.chars).filter(c => c.alive && c.liegeId === realm.rulerId && c.id !== realm.rulerId && c.titles?.length);
}

export function allVassalsOf(game, lordId) {
  return Object.values(game.chars).filter(c => c.alive && c.liegeId === lordId);
}

export function councilor(game, realm, seat) {
  const id = realm.council?.[seat];
  return id ? game.chars[id] : null;
}

export function titleDisplay(game, t) {
  if (!t) return '';
  switch (t.type) {
    case 'county': return `County of ${t.name}`;
    case 'duchy': return `Duchy of ${t.name}`;
    case 'kingdom': return `Kingdom of ${t.name}`;
    case 'empire': return `Empire of ${t.name}`;
    default: return t.name;
  }
}

export function countyDuchy(game, c) { return game.titles[c.duchyId]; }
export function countyKingdom(game, c) { return game.titles[c.kingdomId]; }

// ---------- Economy ----------
export function countyTax(game, c) {
  const t = terrainInfo(c);
  const terrainMult = t.name === 'Desert' ? 0.6 : t.name === 'Mountains' ? 0.65 : t.name === 'Marsh' ? 0.8 : t.name === 'Farmland' ? 1.15 : 1;
  const b = c.buildings || { castle: 1, church: 1, city: 0 };
  const base = 1.1 + c.dev * 0.55 + (b.city || 0) * 1.15 + (b.church || 0) * 0.35 + (b.castle || 0) * 0.12;
  return base * terrainMult * (0.35 + c.control / 145) * (1 + (c.prosperity || 0) / 100);
}
export function countyLevy(game, c) {
  const b = c.buildings || { castle: 1, church: 1, city: 0 };
  return Math.round((26 + c.dev * 13 + (b.castle || 0) * 34) * (0.35 + c.control / 145));
}
export function countyFort(game, c) {
  const b = c.buildings || { castle: 1, church: 1, city: 0 };
  return 1 + (b.castle || 0) + (c.terrain === 'mountains' ? 2 : c.terrain === 'hills' ? 1 : 0);
}

export function vassalTaxRate(realm) {
  return LAWS.taxLaw.rates[realm.laws.taxLaw] * (1 - realm.laws.crownAuthority * -0.0) + realm.laws.crownAuthority * 0.025;
}
export function vassalLevyRate(realm) {
  return Math.min(1, LAWS.levyLaw.rates[realm.laws.levyLaw] + realm.laws.crownAuthority * 0.04);
}

export function opinionOf(game, ch, targetId) {
  if (!ch) return 0;
  if (ch.opinionCache && ch.opinionCacheTarget === targetId) return ch.opinionCache;
  return ch.opinion || 0;
}

export function computeOpinion(game, ch, lord) {
  if (!lord) return 0;
  let o = 15 + traitOpinion(ch);
  if (ch.dynasty === lord.dynasty) o += 10;
  o += Math.min(25, (lord.prestige || 0) / 500);
  o -= Math.max(0, (lord.tyranny || 0)) * 1.2;
  const realm = game.realms[lord.realmId] || game.realms[ch.realmId];
  if (realm && lord.id === realm.rulerId) {
    o += Math.round((realm.legitimacy - 50) / 4);
    o -= realm.laws.crownAuthority * 4;
    o -= realm.laws.taxLaw * 5;
    o -= realm.laws.levyLaw * 3;
    o += realm.laws.councilPower * 3;
    o += realm.laws.succession === 2 ? -3 : realm.laws.succession === 1 ? 2 : 0;
  }
  for (const m of ch.opinionMods || []) o += m.value;
  o += (ch.recentGift || 0);
  if (ch.traits?.includes('ambitious') && ch.power > 4) o -= 8;
  if (ch.traits?.includes('content')) o += 5;
  return Math.max(-100, Math.min(100, Math.round(o)));
}

export function updateOpinions(game) {
  for (const ch of Object.values(game.chars)) {
    if (!ch.alive || !ch.liegeId) continue;
    const lord = game.chars[ch.liegeId];
    if (!lord) continue;
    ch.opinion = computeOpinion(game, ch, lord);
    ch.opinionCache = ch.opinion;
    ch.opinionCacheTarget = lord.id;
    ch.recentGift = Math.max(0, (ch.recentGift || 0) - 1);
  }
}

export function realmIncome(game, realm) {
  let demesne = 0, vassal = 0;
  const ruler = game.chars[realm.rulerId];
  for (const id of realm.countyIds) {
    const c = game.counties[id];
    if (c.occupiedBy) continue;
    const tax = countyTax(game, c);
    if (c.holderId === realm.rulerId) demesne += tax;
    else {
      const holder = game.chars[c.holderId];
      const op = holder ? opinionOf(game, holder, realm.rulerId) : 0;
      vassal += tax * vassalTaxRate(realm) * Math.max(0.2, 0.6 + op / 200);
    }
  }
  const buildingsFactor = 1 + (realm.laws.crownAuthority || 0) * 0.02;
  return { demesne, vassal, total: (demesne + vassal) * buildingsFactor };
}

export function realmExpense(game, realm) {
  let army = 0;
  for (const a of game.armies) if (a.realmId === realm.id) army += a.troops * 0.018;
  const court = (realm.court?.length || 0) * 0.12;
  const council = 5 * 0.35;
  const titles = (game.chars[realm.rulerId]?.titles?.length || 1) * 0.2;
  const debt = realm.debt ? realm.debt * 0.02 : 0;
  return { army, court, council, titles, debt, total: army + court + council + titles + debt };
}

export function realmMaxLevy(game, realm) {
  let total = 0;
  for (const id of realm.countyIds) {
    const c = game.counties[id];
    if (c.occupiedBy) continue;
    const levy = countyLevy(game, c);
    if (c.holderId === realm.rulerId) total += levy;
    else {
      const holder = game.chars[c.holderId];
      const op = holder ? opinionOf(game, holder, realm.rulerId) : 0;
      total += levy * vassalLevyRate(realm) * Math.max(0.15, 0.5 + op / 200);
    }
  }
  total *= 1 + (realm.levyBonus || 0);
  return Math.round(total);
}

export function realmAverageControl(game, realm) {
  if (!realm.countyIds.length) return 0;
  let s = 0;
  for (const id of realm.countyIds) s += game.counties[id].control;
  return s / realm.countyIds.length;
}

export function realmStandingArmy(game, realmId) {
  return game.armies.filter(a => a.realmId === realmId).reduce((s, a) => s + a.troops, 0);
}

export function titleHolderName(game, t) {
  const c = t.holderId ? game.chars[t.holderId] : null;
  return c ? `${c.name} ${c.dynasty || ''}` : 'Vacant';
}

// ---------- Creation helpers ----------
function cloneChar(game) { return null; }

function baseStats(game, bonus = 0) {
  return {
    dip: Math.min(18, rollout(game, 3, 13) + bonus),
    mar: Math.min(18, rollout(game, 3, 13) + bonus),
    stew: Math.min(18, rollout(game, 3, 13) + bonus),
    int: Math.min(18, rollout(game, 3, 13) + bonus),
    lea: Math.min(18, rollout(game, 3, 13) + bonus),
    pro: Math.min(18, rollout(game, 3, 13) + bonus)
  };
}

function randomTraits(game, count = 2, allowNegative = true) {
  const out = [];
  const pool = RANDOM_TRAITS.filter(t => allowNegative || !['lazy','arbitrary','gluttonous','sickly','hunchback','cruel','deceitful'].includes(t));
  while (out.length < count && pool.length) {
    const t = pick(game, pool);
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

export function createCharacter(game, opts = {}) {
  const id = 'c' + (game.nextCharId++);
  const gender = opts.gender || (chance(game, 0.5) ? 'm' : 'f');
  const culture = opts.culture || pick(game, Object.keys(CULTURES));
  const pool = NAME_POOLS[culture] || NAME_POOLS.english;
  const name = opts.name || pick(game, gender === 'f' ? pool.f : pool.m);
  const dynasty = opts.dynasty || pick(game, pool.houses);
  const age = opts.age ?? randInt(game, 18, 55);
  const birthYear = opts.birthYear ?? (START_DATE.y - age);
  const traits = opts.traits ? opts.traits.slice() : randomTraits(game, randInt(game, 1, 3));
  const stats = opts.stats ? { ...opts.stats } : baseStats(game, opts.statBonus || 0);
  const health = opts.health ?? Math.max(20, Math.min(100, (age < 30 ? 80 : age < 50 ? 70 : 55) + randInt(game, -10, 20) + traits.reduce((s, t) => s + (TRAITS[t]?.mods?.health || 0), 0)));
  const ch = {
    id, name, dynasty, gender, birthYear, deathYear: null, alive: true,
    stats, traits, health, fertility: opts.fertility ?? Math.max(10, 70 + randInt(game, -15, 20)),
    religion: opts.religion || 'catholic', culture,
    fatherId: opts.fatherId || null, motherId: opts.motherId || null,
    spouseId: null, childIds: [], siblingIds: [], loverIds: [],
    liegeId: opts.liegeId || null, realmId: opts.realmId || null, courtRealmId: opts.courtRealmId || null,
    titles: [], claims: [], opinion: 15, opinionMods: [], recentGift: 0,
    isPlayer: false, isRuler: false, councilSeat: null,
    prestige: opts.prestige ?? randInt(game, 0, 80),
    piety: opts.piety ?? randInt(game, 0, 50),
    secrets: [], imprisoned: false, dead: false,
    fatherName: opts.fatherName || null
  };
  game.chars[id] = ch;
  return ch;
}

function addChildToParents(game, child, fatherId, motherId) {
  if (fatherId && game.chars[fatherId]) { game.chars[fatherId].childIds.push(child.id); child.fatherId = fatherId; }
  if (motherId && game.chars[motherId]) { game.chars[motherId].childIds.push(child.id); child.motherId = motherId; }
}

export function marry(game, a, b) {
  a.spouseId = b.id; b.spouseId = a.id;
  a.liegeId = a.liegeId || null;
  if (b.courtRealmId && !b.titles?.length) b.courtRealmId = a.courtRealmId || a.realmId;
  if (a.courtRealmId && !a.titles?.length) a.courtRealmId = b.courtRealmId || b.realmId;
}

function createRulerFromData(game, realm, data) {
  if (!data) {
    const culture = realm.culture;
    const namePool = NAME_POOLS[culture] || NAME_POOLS.english;
    data = { name: pick(game, namePool.m), dynasty: pick(game, namePool.houses), age: randInt(game, 25, 55), gender: 'm', stats: baseStats(game, 2), traits: randomTraits(game, 2) };
  }
  const ruler = createCharacter(game, {
    name: data.name, dynasty: data.dynasty, age: data.age, gender: data.gender || 'm',
    culture: realm.culture, religion: realm.religion, stats: data.stats, traits: data.traits,
    realmId: realm.id, courtRealmId: realm.id, health: data.health, fertility: data.fertility,
    prestige: data.prestige ?? randInt(game, 60, 180)
  });
  ruler.isRuler = true;
  ruler.liegeId = null;
  realm.rulerId = ruler.id;
  realm.court.push(ruler.id);
  game.chars[ruler.id].realmId = realm.id;

  // spouse
  if (data.spouse) {
    const s = createCharacter(game, {
      name: data.spouse.name, dynasty: data.spouse.dynasty || data.dynasty, age: data.spouse.age ?? Math.max(16, ruler.birthYear + randInt(game, 0, 8) * -1 + 0),
      gender: data.spouse.gender || (data.gender === 'f' ? 'm' : 'f'), culture: realm.culture, religion: realm.religion,
      traits: data.spouse.traits, realmId: realm.id, courtRealmId: realm.id
    });
    marry(game, ruler, s);
    s.courtRealmId = realm.id;
    realm.court.push(s.id);
  } else if (!data.noSpouse && chance(game, 0.55)) {
    const s = createCharacter(game, {
      name: pick(game, (NAME_POOLS[realm.culture] || NAME_POOLS.english)[ruler.gender === 'f' ? 'm' : 'f']),
      dynasty: pick(game, (NAME_POOLS[realm.culture] || NAME_POOLS.english).houses),
      age: Math.max(16, ageOf(game, ruler) - randInt(game, -4, 8)), gender: ruler.gender === 'f' ? 'm' : 'f',
      culture: realm.culture, religion: realm.religion, realmId: realm.id, courtRealmId: realm.id
    });
    marry(game, ruler, s);
    realm.court.push(s.id);
  }

  // children from data
  if (data.children) {
    for (const cd of data.children) {
      const age = cd.age ?? randInt(game, 1, 14);
      const child = createCharacter(game, {
        name: cd.name, dynasty: ruler.dynasty, age, gender: cd.gender || (chance(game, 0.5) ? 'm' : 'f'),
        culture: realm.culture, religion: realm.religion, realmId: realm.id, courtRealmId: realm.id,
        traits: cd.traits || randomTraits(game, randInt(game, 0, 1)), statBonus: 0
      });
      const motherId = ruler.gender === 'f' ? ruler.id : (ruler.spouseId || null);
      const fatherId = ruler.gender === 'm' ? ruler.id : (ruler.spouseId || null);
      addChildToParents(game, child, fatherId, motherId);
      realm.court.push(child.id);
    }
  }

  // siblings
  const siblingCount = randInt(game, 0, 2);
  for (let i = 0; i < siblingCount; i++) {
    const age = Math.max(1, ageOf(game, ruler) + randInt(game, -6, 8));
    const sib = createCharacter(game, {
      name: pick(game, (NAME_POOLS[realm.culture] || NAME_POOLS.english)[chance(game, 0.5) ? 'm' : 'f']),
      dynasty: ruler.dynasty, age, gender: chance(game, 0.5) ? 'm' : 'f',
      culture: realm.culture, religion: realm.religion, realmId: realm.id, courtRealmId: realm.id
    });
    sib.siblingIds.push(ruler.id);
    ruler.siblingIds.push(sib.id);
    realm.court.push(sib.id);
  }

  // parents (mostly dead for flavour)
  if (chance(game, 0.8)) {
    const father = createCharacter(game, {
      name: pick(game, (NAME_POOLS[realm.culture] || NAME_POOLS.english).m), dynasty: ruler.dynasty,
      age: ageOf(game, ruler) + randInt(game, 18, 32), gender: 'm', culture: realm.culture, religion: realm.religion,
      realmId: realm.id, courtRealmId: realm.id
    });
    father.alive = false; father.deathYear = game.date.y - randInt(game, 1, 15);
    ruler.fatherId = father.id; father.childIds.push(ruler.id);
  }
  return ruler;
}

function createCourt(game, realm) {
  const n = randInt(game, 8, 12);
  for (let i = 0; i < n; i++) {
    const gender = chance(game, 0.5) ? 'm' : 'f';
    const age = randInt(game, 17, 58);
    const ch = createCharacter(game, {
      gender, age, culture: realm.culture, religion: realm.religion,
      realmId: realm.id, courtRealmId: realm.id, statBonus: chance(game, 0.2) ? 3 : 0,
      traits: randomTraits(game, randInt(game, 1, 3))
    });
    realm.court.push(ch.id);
    // some courtiers are kin of the ruler
    if (chance(game, 0.25)) {
      ch.dynasty = game.chars[realm.rulerId].dynasty;
      ch.siblingIds.push(realm.rulerId);
      game.chars[realm.rulerId].siblingIds.push(ch.id);
    }
    // claims
    if (chance(game, 0.22)) {
      const neighbors = realm.countyIds.length ? realm.countyIds : Object.keys(game.counties).map(Number);
      const cid = pick(game, neighbors);
      ch.claims.push({ type: 'county', id: cid, pressed: false });
      game.counties[cid].claims.push(ch.id);
    }
  }
}

function createCountyHolders(game, realm) {
  const ruler = game.chars[realm.rulerId];
  const realmCounties = realm.countyIds.slice().sort((a, b) => {
    const ca = game.counties[a], cb = game.counties[b];
    return (cb.dev + (b === realm.capitalId ? 9 : 0)) - (ca.dev + (a === realm.capitalId ? 9 : 0));
  });
  const demesneSize = realm.rank === 'empire' ? 3 : realm.rank === 'kingdom' ? 3 : realm.rank === 'duchy' ? 2 : 1;
  const demesne = [realm.capitalId, ...realmCounties.filter(id => id !== realm.capitalId).slice(0, Math.max(0, demesneSize - 1))];
  const seen = new Set();
  for (const cid of demesne) {
    if (seen.has(cid)) continue;
    seen.add(cid);
    const c = game.counties[cid];
    c.holderId = ruler.id;
    c.control = Math.min(100, c.control + 12);
    ruler.titles.push({ type: 'county', id: cid });
  }
  for (const cid of realm.countyIds) {
    const c = game.counties[cid];
    if (c.holderId === ruler.id) continue;
    const pool = NAME_POOLS[c.culture] || NAME_POOLS[realm.culture] || NAME_POOLS.english;
    const sameDynasty = chance(game, realm.countyIds.length < 5 ? 0.15 : 0.05);
    const ch = createCharacter(game, {
      name: pick(game, chance(game, 0.5) ? pool.m : pool.f),
      dynasty: sameDynasty ? ruler.dynasty : pick(game, pool.houses),
      gender: chance(game, 0.85) ? 'm' : 'f',
      age: randInt(game, 20, 60), culture: c.culture, religion: c.religion,
      realmId: realm.id, courtRealmId: realm.id, statBonus: chance(game, 0.15) ? 2 : 0,
      traits: randomTraits(game, randInt(game, 1, 3))
    });
    ch.titles.push({ type: 'county', id: cid });
    ch.liegeId = null;
    c.holderId = ch.id;
    c.control = Math.max(25, Math.min(100, c.control + randInt(game, -12, 8)));
    c.countHolderName = ch.name;
    realm.court.push(ch.id);
  }
}

function assignTitles(game) {
  // duchies
  for (const d of Object.values(game.duchies)) {
    const t = game.titles[d.id];
    if (!t) continue;
    const cids = d.counties.slice();
    const byRealm = {};
    for (const cid of cids) {
      const c = game.counties[cid];
      byRealm[c.realmId] = (byRealm[c.realmId] || 0) + 1;
    }
    const dominant = Object.entries(byRealm).sort((a, b) => b[1] - a[1])[0];
    if (!dominant) continue;
    const realm = game.realms[dominant[0]];
    if (!realm) continue;
    if (t.holderId) continue;
    const ruler = game.chars[realm.rulerId];
    const rulerHeld = cids.filter(id => game.counties[id].holderId === ruler.id).length;
    let duke = ruler;
    if (rulerHeld < Math.ceil(cids.length / 2)) {
      const counts = cids.filter(id => game.counties[id].realmId === realm.id && game.counties[id].holderId !== ruler.id)
        .map(id => game.chars[game.counties[id].holderId]).filter(Boolean);
      const tally = new Map();
      for (const ch of counts) tally.set(ch.realmId, (tally.get(ch.realmId) || 0) + 1);
      counts.sort((a, b) => (b.titles?.length || 0) - (a.titles?.length || 0));
      if (counts.length) duke = counts[0];
    }
    t.holderId = duke.id;
    t.realmId = realm.id;
    if (!duke.titles.some(x => x.type === 'duchy' && x.id === t.id)) duke.titles.push({ type: 'duchy', id: t.id });
    // set lieges of counts in dominant realm
    if (duke.id !== ruler.id) {
      for (const cid of cids) {
        const c = game.counties[cid];
        if (c.realmId !== realm.id) continue;
        const h = game.chars[c.holderId];
        if (h && h.id !== duke.id && h.id !== ruler.id) h.liegeId = duke.id;
      }
    } else {
      for (const cid of cids) {
        const c = game.counties[cid];
        if (c.realmId !== realm.id) continue;
        const h = game.chars[c.holderId];
        if (h && h.id !== ruler.id) h.liegeId = ruler.id;
      }
    }
  }

  // kingdoms
  for (const k of Object.values(game.kingdoms)) {
    const t = game.titles[k.id];
    if (!t || t.holderId) continue;
    const byRealm = {};
    for (const cid of k.counties) {
      const c = game.counties[cid];
      byRealm[c.realmId] = (byRealm[c.realmId] || 0) + 1;
    }
    const dominant = Object.entries(byRealm).sort((a, b) => b[1] - a[1])[0];
    if (!dominant) continue;
    const realm = game.realms[dominant[0]];
    if (!realm || (realm.rank !== 'kingdom' && realm.rank !== 'empire')) continue;
    const ruler = game.chars[realm.rulerId];
    t.holderId = ruler.id; t.realmId = realm.id;
    if (!ruler.titles.some(x => x.type === 'kingdom' && x.id === t.id)) ruler.titles.push({ type: 'kingdom', id: t.id });
  }

  // empires for empire-rank realms
  for (const e of Object.values(game.empires)) {
    const t = game.titles[e.id];
    if (!t || t.holderId) continue;
    const byRealm = {};
    for (const kid of e.kingdoms) {
      const k = game.kingdoms[kid];
      if (!k) continue;
      for (const cid of k.counties) {
        const c = game.counties[cid];
        byRealm[c.realmId] = (byRealm[c.realmId] || 0) + 1;
      }
    }
    const dominant = Object.entries(byRealm).sort((a, b) => b[1] - a[1])[0];
    if (!dominant) continue;
    const realm = game.realms[dominant[0]];
    if (!realm || realm.rank !== 'empire') continue;
    const ruler = game.chars[realm.rulerId];
    t.holderId = ruler.id; t.realmId = realm.id;
    if (!ruler.titles.some(x => x.type === 'empire' && x.id === t.id)) ruler.titles.push({ type: 'empire', id: t.id });
  }

  // ensure counts without liege are direct vassals of their realm ruler
  for (const c of game.counties) {
    const h = game.chars[c.holderId];
    if (!h) continue;
    const realm = game.realms[c.realmId];
    if (!realm) continue;
    if (!h.liegeId && h.id !== realm.rulerId) h.liegeId = realm.rulerId;
  }
}

export function chooseHeir(game, realm) {
  const ruler = game.chars[realm.rulerId];
  if (!ruler) return null;
  const children = (ruler.childIds || []).map(id => game.chars[id]).filter(c => c && c.alive);
  const law = realm.laws.succession;
  if (law === 2 && children.length) return children.sort((a, b) => b.birthYear - a.birthYear)[0].id;
  if (law === 1) {
    const dyn = Object.values(game.chars).filter(c => c.alive && c.dynasty === ruler.dynasty && c.realmId === realm.id && c.id !== ruler.id);
    if (dyn.length) return dyn.sort((a, b) => a.birthYear - b.birthYear)[0].id;
  }
  if (children.length) {
    const sons = children.filter(c => c.gender === 'm');
    return (sons.length ? sons : children).sort((a, b) => b.birthYear - a.birthYear)[0].id;
  }
  const siblings = (ruler.siblingIds || []).map(id => game.chars[id]).filter(c => c && c.alive);
  if (siblings.length) return siblings.sort((a, b) => b.birthYear - a.birthYear)[0].id;
  const dyn = Object.values(game.chars).filter(c => c.alive && c.dynasty === ruler.dynasty && c.realmId === realm.id && c.id !== ruler.id && isAdult(game, c));
  return dyn.length ? dyn[0].id : null;
}

function refreshCourt(game, realm) {
  realm.court = realm.court.filter(id => game.chars[id]?.alive);
}

export function makeCourtier(game, realm, opts = {}) {
  const genders = opts.gender ? [opts.gender] : ['m', 'f'];
  const ch = createCharacter(game, {
    gender: pick(game, genders),
    age: opts.age ?? randInt(game, 16, 45),
    culture: opts.culture || realm.culture,
    religion: realm.religion,
    realmId: realm.id, courtRealmId: realm.id,
    statBonus: opts.statBonus ?? (chance(game, 0.2) ? 3 : 0),
    traits: opts.traits || randomTraits(game, randInt(game, 1, 3))
  });
  realm.court.push(ch.id);
  return ch;
}

export function assignCouncil(game, realm) {
  const ruler = game.chars[realm.rulerId];
  const candidates = realm.court.map(id => game.chars[id]).filter(c => c && c.alive && c.id !== ruler.id && !c.councilSeat && !c.titles?.some(t => t.type !== 'county'));
  for (const seat of COUNCIL_SEATS) {
    let best = null, bestScore = -1;
    for (const c of candidates) {
      if (Object.values(realm.council).includes(c.id)) continue;
      const score = effectiveStat(game, c, seat.stat) + (c.traits?.includes('diplomat') ? 1 : 0) + randInt(game, 0, 2);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (!best) {
      best = realm.court.map(id => game.chars[id]).find(c => c && c.alive && c.id !== ruler.id && !Object.values(realm.council).includes(c.id));
    }
    if (best) {
      realm.council[seat.id] = best.id;
      best.councilSeat = seat.id;
    }
  }
}

function addHistoricalClaims(game) {
  const claimAll = (realmId, kingdomName) => {
    const realm = game.realms[realmId];
    if (!realm) return;
    for (const c of game.counties) {
      if (c.kingdomId === 'k_' + kingdomName.toLowerCase().replace(/ /g, '_')) {
        if (!c.claims.includes(realm.rulerId)) c.claims.push(realm.rulerId);
        const r = game.chars[realm.rulerId];
        if (r && !r.claims.some(x => x.type === 'county' && x.id === c.id)) r.claims.push({ type: 'county', id: c.id, pressed: false });
      }
    }
  };
  claimAll('normandy', 'England');
  claimAll('norway', 'England');
  // france has de jure claims on its neighbours through the kingdom title, no stored claim needed
  // a few family claims
  const alfonso = game.chars[game.realms.leon?.rulerId];
  if (alfonso) {
    for (const name of ['Santiago','Lugo','Oporto','Braga']) {
      const c = game.counties.find(x => x.name === name);
      if (c && !c.claims.includes(alfonso.id)) { c.claims.push(alfonso.id); alfonso.claims.push({ type: 'county', id: c.id, pressed: false }); }
    }
  }
}

function createObjectives(game) {
  game.objectives = [
    { id: 'heir', title: 'Secure the Succession', desc: 'Have a living child, or name an heir.', done: false, reward: '50 Prestige', check: () => { const r = playerRealm(game); return !!(r && r.heirId); } },
    { id: 'coin', title: 'Fill the Coffers', desc: 'Hold at least 150 gold.', done: false, reward: '30 Prestige', check: () => playerRealm(game)?.gold >= 150 },
    { id: 'title', title: 'Rise in Rank', desc: 'Create or hold a duchy title, or win a war.', done: false, reward: '75 Prestige', check: () => { const p = player(game); return !!(p && (p.titles?.some(t => t.type === 'duchy' || t.type === 'kingdom' || t.type === 'empire') || game.stats?.warsWon)); } }
  ];
}

export function createGame(startRealmId = 'england', seed = null) {
  const startRealm = WORLD.REALMS.find(r => r.id === startRealmId);
  if (!startRealm) throw new Error('Unknown start realm ' + startRealmId);
  const game = {
    version: 1,
    seed: seed ?? ((Date.now() ^ hashString(startRealmId)) >>> 0),
    rngState: (seed ?? ((Date.now() ^ hashString(startRealmId)) >>> 0)) >>> 0,
    date: { ...START_DATE },
    paused: false, speed: 1,
    chars: {}, realms: {}, counties: [], titles: {}, duchies: {}, kingdoms: {}, empires: {},
    armies: [], wars: [], notifications: [], log: [],
    playerId: null, playerRealmId: startRealmId,
    nextCharId: 1, nextArmyId: 1, nextWarId: 1, nextNotifId: 1, nextEventId: 1,
    selectedCountyId: startRealm.capitalId, selectedCharId: null, selectedArmyId: null,
    mapMode: 'political', hoverCountyId: null,
    pendingEvent: null, eventHistory: {}, lastEventAbs: 0,
    dynasty: { name: '', renown: 0, prestige: 0, legacies: { war: 0, law: 0, guile: 0, learning: 0, glory: 0 } },
    stats: { warsWon: 0, battlesWon: 0, countiesConquered: 0, titlesCreated: 0, childrenBorn: 0 },
    objectives: [],
    tutorialSeen: false,
    mapDirty: true,
    uiDirty: true,
    logId: 0,
    startRealmId,
    gameOver: false,
    lastAutosave: 0,
    flags: {}
  };
  game.seed = game.rngState;
  game.dateAbs = dateToAbs(game.date);

  // counties
  game.counties = WORLD.COUNTIES.map(src => {
    const c = { ...src };
    c.holderId = null;
    c.realmId = src.realmId ?? src.realm;
    c.control = Math.min(95, Math.max(35, 60 + randInt(game, -15, 22) + (src.dev || 4) * 2));
    c.buildings = {
      castle: Math.max(1, Math.min(3, 1 + (src.dev > 6 ? 1 : 0) + (chance(game, 0.25) ? 1 : 0))),
      church: Math.max(0, Math.min(3, (src.dev > 4 ? 1 : 0) + (chance(game, 0.3) ? 1 : 0))),
      city: Math.max(0, Math.min(3, (src.dev > 6 ? 1 : 0) + (chance(game, 0.2) ? 1 : 0)))
    };
    c.buildQueue = null;
    c.occupiedBy = null;
    c.siege = 0;
    c.claims = [];
    c.revolt = 0;
    c.prosperity = randInt(game, 0, 8);
    c.name = src.name;
    return c;
  });
  game.counties.forEach((c, i) => c.id = i);

  // titles
  for (const t of Object.values(WORLD.TITLES)) {
    game.titles[t.id] = { ...t, holderId: null, realmId: null, counties: (t.counties || []).slice(), duchies: (t.duchies || []).slice(), kingdoms: (t.kingdoms || []).slice() };
  }
  game.duchies = WORLD.DUCHIES;
  game.kingdoms = WORLD.KINGDOMS;
  game.empires = WORLD.EMPIRES;

  // realms
  for (const src of WORLD.REALMS) {
    const realmCountyIds = src.countyIds.slice();
    const rank = src.rank;
    const realm = {
      id: src.id, name: src.name, short: src.short, rank, rulerTitle: src.rulerTitle,
      color: src.color, capitalId: src.capitalId, religion: src.religion, culture: src.culture,
      government: src.government, difficulty: src.difficulty, blurb: src.blurb, ai: src.ai,
      countyIds: realmCountyIds, rulerId: null, primaryTitleId: src.primaryTitleId,
      court: [], council: { chancellor: null, marshal: null, steward: null, spymaster: null, chaplain: null },
      councilTasks: {}, laws: { crownAuthority: rank === 'empire' ? 2 : 1, taxLaw: 1, levyLaw: 1, succession: rank === 'county' ? 0 : 0, councilPower: rank === 'empire' ? 2 : 1 },
      gold: rank === 'empire' ? 220 : rank === 'kingdom' ? 140 : rank === 'duchy' ? 100 : 55,
      prestige: randInt(game, 80, 250), piety: randInt(game, 40, 160), renown: 0,
      legitimacy: randInt(game, 78, 100), tyranny: 0,
      levyBonus: 0, armyBonus: 0, raisedLevy: 0,
      heirId: null, allies: [], truces: {}, warIds: [],
      aiTrait: pick(game, ['bold','cautious','scheming','pious','greedy','honourable','patient']),
      lastAiWar: 0, lastAiAction: 0,
      debt: 0, monthlyIncome: 0, monthlyExpense: 0,
      isPlayer: false
    };
    game.realms[realm.id] = realm;
    const ruler = createRulerFromData(game, realm, src.rulerData);
    realm.rulerTitle = src.rulerTitle;
    const pt = game.titles[realm.primaryTitleId];
    if (pt) {
      pt.holderId = ruler.id;
      pt.realmId = realm.id;
      if (!ruler.titles.some(t => t.id === pt.id)) ruler.titles.push({ type: pt.type, id: pt.id });
    }
    realm.gold += randInt(game, 0, 40);
  }

  // holders, courts
  for (const realm of Object.values(game.realms)) {
    createCourt(game, realm);
    createCountyHolders(game, realm);
  }
  assignTitles(game);

  // court finalisation, council, heirs
  for (const realm of Object.values(game.realms)) {
    refreshCourt(game, realm);
    assignCouncil(game, realm);
    realm.heirId = chooseHeir(game, realm);
    realm.monthlyIncome = realmIncome(game, realm).total;
    realm.monthlyExpense = realmExpense(game, realm).total;
    realm.court = [...new Set(realm.court)].filter(id => game.chars[id]?.alive);
    realm.countyIds = game.counties.filter(c => c.realmId === realm.id).map(c => c.id);
  }

  addHistoricalClaims(game);
  updateOpinions(game);

  const pr = game.realms[startRealmId];
  game.playerId = pr.rulerId;
  game.playerRealmId = startRealmId;
  const p = game.chars[game.playerId];
  p.isPlayer = true;
  pr.isPlayer = true;
  game.selectedCharId = p.id;
  game.selectedCountyId = pr.capitalId;
  game.dynasty.name = p.dynasty;
  game.dynasty.renown = randInt(game, 5, 20);
  game.dynasty.prestige = p.prestige || 0;
  createObjectives(game);

  addNotification(game, { type: 'realm', title: 'The reign begins', text: `${p.name} ${p.dynasty} takes up the burdens of ${pr.short}.`, icon: 'crown', countyId: pr.capitalId });
  addLog(game, `${dateStr(game)} — ${p.name} ${p.dynasty} begins their reign over ${pr.name}.`);
  if (p.gender === 'm' && !p.spouseId) addLog(game, 'You are unmarried. A suitable match would secure your line.');

  return game;
}

// ---------- Notifications / log ----------
export function addNotification(game, n) {
  const item = {
    id: 'n' + (game.nextNotifId++), date: dateStr(game, 'short'),
    type: n.type || 'info', title: n.title || 'News', text: n.text || '',
    icon: n.icon || 'scroll', countyId: n.countyId ?? null, charId: n.charId ?? null,
    realmId: n.realmId ?? null, warId: n.warId ?? null, read: false, abs: absDay(game)
  };
  game.notifications.unshift(item);
  if (game.notifications.length > 40) game.notifications.length = 40;
  game.uiDirty = true;
  return item;
}

export function addLog(game, text, icon = 'scroll') {
  game.log.unshift({ id: 'l' + (game.logId++), date: dateStr(game, 'short'), text, icon, abs: absDay(game) });
  if (game.log.length > 200) game.log.length = 200;
}

export function addOpinionMod(game, ch, value, label, months = 60) {
  if (!ch) return;
  ch.opinionMods = ch.opinionMods || [];
  ch.opinionMods.push({ value, label, expires: absDay(game) + months * 30 });
  ch.opinion = Math.max(-100, Math.min(100, (ch.opinion || 0) + value));
  game.uiDirty = true;
}

export function purgeOpinionMods(game) {
  const day = absDay(game);
  for (const ch of Object.values(game.chars)) {
    if (!ch.opinionMods?.length) continue;
    ch.opinionMods = ch.opinionMods.filter(m => m.expires > day);
  }
}

export function changeGold(game, realmId, amount) {
  const r = game.realms[realmId];
  if (!r) return;
  r.gold = Math.round((r.gold + amount) * 10) / 10;
  if (r.gold < 0) { r.debt = Math.abs(Math.min(0, r.gold)); } else r.debt = 0;
  game.uiDirty = true;
}

export function changePrestige(game, realmId, amount) {
  const r = game.realms[realmId];
  if (!r) return;
  r.prestige = Math.max(0, Math.round(r.prestige + amount));
  game.uiDirty = true;
}

export function changePiety(game, realmId, amount) {
  const r = game.realms[realmId];
  if (!r) return;
  r.piety = Math.max(0, Math.round(r.piety + amount));
  game.uiDirty = true;
}

export function addClaim(game, charId, countyId) {
  const c = game.counties[countyId];
  const ch = game.chars[charId];
  if (!c || !ch) return;
  if (!c.claims.includes(charId)) c.claims.push(charId);
  if (!ch.claims.some(x => x.type === 'county' && x.id === countyId)) ch.claims.push({ type: 'county', id: countyId, pressed: false });
  game.uiDirty = true;
}

export function grantCounty(game, countyId, charId, makeVassal = true) {
  const c = game.counties[countyId];
  if (!c) return false;
  const old = game.chars[c.holderId];
  const ch = game.chars[charId];
  if (!ch) return false;
  if (old && old.id === charId) return false;
  if (old) {
    old.titles = (old.titles || []).filter(t => !(t.type === 'county' && t.id === countyId));
    old.liegeId = null;
    old.courtRealmId = c.realmId;
  }
  c.holderId = ch.id;
  if (!ch.titles.some(t => t.type === 'county' && t.id === countyId)) ch.titles.push({ type: 'county', id: countyId });
  ch.realmId = c.realmId;
  ch.courtRealmId = c.realmId;
  if (makeVassal) {
    const realm = game.realms[c.realmId];
    const duchy = game.titles[c.duchyId];
    if (duchy && duchy.holderId && duchy.holderId !== realm.rulerId && duchy.realmId === c.realmId) ch.liegeId = duchy.holderId;
    else ch.liegeId = realm.rulerId;
  }
  game.mapDirty = true;
  game.uiDirty = true;
  return true;
}

export function updateCountyOwnership(game) {
  for (const c of game.counties) {
    const h = game.chars[c.holderId];
    if (!h) continue;
    const top = topLiege(game, h.id);
    c.realmId = top?.realmId || c.realmId;
  }
  for (const realm of Object.values(game.realms)) realm.countyIds = [];
  for (const c of game.counties) {
    const r = game.realms[c.realmId];
    if (r) r.countyIds.push(c.id);
  }
  game.mapDirty = true;
  game.uiDirty = true;
}

export function transferCounty(game, countyId, newRealmId, newHolderId = null) {
  const c = game.counties[countyId];
  const realm = game.realms[newRealmId];
  if (!c || !realm) return false;
  c.realmId = newRealmId;
  c.holderId = newHolderId || realm.rulerId;
  c.occupiedBy = null;
  c.siege = 0;
  c.control = Math.max(10, Math.round(c.control * 0.55));
  c.claims = [];
  const ch = game.chars[c.holderId];
  if (ch) {
    if (!ch.titles.some(t => t.type === 'county' && t.id === countyId)) ch.titles.push({ type: 'county', id: countyId });
    ch.realmId = newRealmId;
    ch.liegeId = newRealmId === game.playerRealmId ? game.realms[newRealmId].rulerId : ch.liegeId;
  }
  updateCountyOwnership(game);
  game.mapDirty = true;
  return true;
}

export function realmOfCharId(game, id) {
  const c = game.chars[id];
  if (!c) return null;
  return game.realms[c.realmId] || null;
}

export function isAtWar(game, a, b) {
  return game.wars.some(w => w.active && ((w.attacker === a && w.defender === b) || (w.attacker === b && w.defender === a) || (w.attacker === a && w.defender === b)));
}

export function warBetween(game, a, b) {
  return game.wars.find(w => w.active && ((w.attacker === a && w.defender === b) || (w.attacker === b && w.defender === a)));
}

export function currentWarsOf(game, realmId) {
  return game.wars.filter(w => w.active && (w.attacker === realmId || w.defender === realmId || w.attackerAllies?.includes(realmId) || w.defenderAllies?.includes(realmId)));
}

export function warScoreFor(game, w, realmId) {
  return w.attacker === realmId ? w.score : -w.score;
}

export function isInWarWith(game, realmId, otherId) {
  return currentWarsOf(game, realmId).some(w => {
    const enemies = w.attacker === realmId ? [w.defender, ...(w.defenderAllies || [])] : [w.attacker, ...(w.attackerAllies || [])];
    return enemies.includes(otherId);
  });
}

export function getHeir(game, realm) {
  return realm.heirId ? game.chars[realm.heirId] : null;
}

export function setHeir(game, realm, charId) {
  realm.heirId = charId;
  const ch = game.chars[charId];
  if (ch) addOpinionMod(game, ch, 5, 'Named heir');
  game.uiDirty = true;
}

export function titleCounties(game, t) {
  if (!t) return [];
  if (t.counties?.length) return t.counties;
  if (t.type === 'kingdom') return (t.duchies || []).flatMap(did => game.duchies[did]?.counties || []);
  if (t.type === 'empire') return (t.kingdoms || []).flatMap(kid => game.kingdoms[kid]?.counties || []);
  return [];
}

export function countiesHeldByRealmInTitle(game, realmId, title) {
  return titleCounties(game, title).filter(cid => game.counties[cid]?.realmId === realmId);
}

export function titleCreationRequirement(game, title) {
  const counties = titleCounties(game, title);
  const held = countiesHeldByRealmInTitle(game, game.playerRealmId, title);
  const need = Math.ceil(counties.length / 2);
  let gold = title.type === 'duchy' ? 100 : title.type === 'kingdom' ? 300 : 800;
  let prestige = title.type === 'duchy' ? 100 : title.type === 'kingdom' ? 300 : 800;
  if (title.type === 'kingdom') gold = 250, prestige = 300;
  return { held: held.length, total: counties.length, need, gold, prestige, ok: held.length >= need && !title.holderId };
}

export function describeModifiers(ch) {
  const out = [];
  for (const t of ch.traits || []) {
    const mods = TRAITS[t]?.mods || {};
    const parts = [];
    for (const [k, v] of Object.entries(mods)) if (v) parts.push(`${v > 0 ? '+' : ''}${v} ${k}`);
    if (parts.length) out.push({ trait: t, name: TRAITS[t].name, parts });
  }
  return out;
}

// format helpers
export function fmt(n, digits = 0) {
  if (n === undefined || n === null || Number.isNaN(n)) return '0';
  return Number(n).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}
export function fmtSigned(n, digits = 0) { return (n > 0 ? '+' : '') + fmt(n, digits); }
export function pct(n) { return Math.round(n * 100) + '%'; }
export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export function opinionLabel(v) {
  if (v >= 75) return 'Devoted';
  if (v >= 40) return 'Loyal';
  if (v >= 15) return 'Friendly';
  if (v > -15) return 'Neutral';
  if (v > -40) return 'Displeased';
  if (v > -75) return 'Hostile';
  return 'Treacherous';
}
export function opinionColor(v) {
  if (v >= 40) return '#6a9a4a';
  if (v >= 15) return '#8a9a5a';
  if (v > -15) return '#a89a6a';
  if (v > -40) return '#b57a4a';
  return '#a84a4a';
}
export function rankName(rank) {
  return { county: 'County', duchy: 'Duchy', kingdom: 'Kingdom', empire: 'Empire' }[rank] || 'Realm';
}
export function governmentName(g) {
  return { feudal: 'Feudal', imperial: 'Imperial', papal: 'Papal', republic: 'Republic', tribal: 'Tribal', iqta: 'Iqta' }[g] || g;
}
export function monthName(m) { return MONTHS[m]; }
export function mapData() { return MAP; }
