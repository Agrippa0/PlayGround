// Simulation and player actions for the realm.
import { MAP } from '../data/mapdata.js';
import {
  BUILDINGS, CASUS_BELLI, COUNCIL_SEATS, COUNCIL_TASKS, CULTURES, LAWS,
  NAME_POOLS, RELIGIONS, TERRAIN, TRAITS
} from './data.js';
import {
  absDay, absToDate, addClaim, addLog, addNotification, addOpinionMod, ageOf,
  assignCouncil, changeGold, changePiety, changePrestige, chance, chooseHeir,
  clamp, computeOpinion, councilor, countyFort, countyLevy, countyTax,
  createCharacter, currentWarsOf, dateStr, dateToAbs, demesneCounties,
  effectiveStat, getHeir, grantCounty, isAdult, isAlive, isInWarWith, makeCourtier,
  marry, player, playerRealm, pick, primaryTitle, purgeOpinionMods, rand, randInt,
  realmAverageControl, realmExpense, realmIncome, realmMaxLevy, realmStandingArmy,
  realmVassals, religionInfo, setHeir, terrainInfo, titleCounties,
  titleCreationRequirement, titleDisplay, topLiege, updateCountyOwnership,
  updateOpinions, warBetween
} from './state.js';
import { createEventInstance, pickEvent, resolveEvent } from './events.js';

const LAND_ADJ = MAP.adj.map(a => new Set(a));
const SEA_ADJ = MAP.seaAdj.map(a => new Set(a));

export const SPEEDS = [
  { id: 1, days: 4, label: 'Slow', pips: 1 },
  { id: 2, days: 10, label: 'Normal', pips: 2 },
  { id: 3, days: 22, label: 'Fast', pips: 3 }
];

// ---------- Basic helpers ----------
export function notify(game, title, text, icon = 'scroll', extra = {}) {
  return addNotification(game, { title, text, icon, ...extra });
}

export function chronicle(game, text, icon = 'scroll') {
  addLog(game, text, icon);
}

function playerId(game) { return game.playerId; }
function isPlayerRealm(game, realmId) { return realmId === game.playerRealmId; }
function realmOf(game, id) { return game.realms[id]; }

function liveChar(game, id) { const c = game.chars[id]; return c && c.alive ? c : null; }

function vassalsOf(game, realmId) { return realmVassals(game, realmId); }

export function goldOf(game, realmId) { return game.realms[realmId]?.gold || 0; }

export function fmtDate(game) { return dateStr(game); }

// ---------- State hygiene ----------
export function ensureSimState(game) {
  game.dateAbs = game.dateAbs ?? dateToAbs(game.date);
  game.armies = game.armies || [];
  game.wars = game.wars || [];
  game.notifications = game.notifications || [];
  game.log = game.log || [];
  game.eventHistory = game.eventHistory || {};
  game.stats = game.stats || { warsWon: 0, battlesWon: 0, countiesConquered: 0, titlesCreated: 0, childrenBorn: 0 };
  game.dynasty = game.dynasty || { name: '', renown: 0, prestige: 0, legacies: { war: 0, law: 0, guile: 0, learning: 0, glory: 0 } };
  game.dynasty.legacies = { war: 0, law: 0, guile: 0, learning: 0, glory: 0, ...(game.dynasty.legacies || {}) };
  game.objectives = game.objectives || [];
  game.monthCount = game.monthCount || 0;
  game.nextArmyId = game.nextArmyId || 1;
  game.nextWarId = game.nextWarId || 1;
  game.nextEventId = game.nextEventId || 1;
  for (const realm of Object.values(game.realms)) {
    if (!realm) continue;
    realm.council = realm.council || {};
    realm.councilTasks = realm.councilTasks || {};
    realm.allies = realm.allies || [];
    realm.truces = realm.truces || {};
    realm.opinion = realm.opinion ?? randInt(game, -8, 18);
    realm.opinionMods = realm.opinionMods || [];
    realm.levyBonus = realm.levyBonus || 0;
    realm.armyBonus = realm.armyBonus || 0;
    realm.tyranny = realm.tyranny || 0;
    realm.legitimacy = realm.legitimacy ?? randInt(game, 72, 100);
    if (!realm.court) realm.court = [];
    if (!realm.countyIds) realm.countyIds = [];
  }
  for (const c of game.counties || []) {
    c.buildings = c.buildings || { castle: 1, church: 0, city: 0 };
    c.claims = c.claims || [];
    c.control = c.control ?? 60;
    c.prosperity = c.prosperity ?? 0;
  }
  for (const ch of Object.values(game.chars || {})) {
    ch.titles = ch.titles || [];
    ch.claims = ch.claims || [];
    ch.opinionMods = ch.opinionMods || [];
    ch.childIds = ch.childIds || [];
  }
  ensureObjectives(game);
  ensureMarriageOffers(game);
}

const OBJECTIVE_DEFS = {
  heir: {
    title: 'Secure the Succession', desc: 'Have a living child, or name an heir.', reward: 50,
    check: g => { const r = playerRealm(g); return !!(r && r.heirId && g.chars[r.heirId]?.alive); }
  },
  coin: {
    title: 'Fill the Coffers', desc: 'Hold at least 150 gold.', reward: 30,
    check: g => (playerRealm(g)?.gold || 0) >= 150
  },
  title: {
    title: 'Rise in Rank', desc: 'Create or hold a duchy title, or win a war.', reward: 75,
    check: g => { const p = player(g); return !!(p && (p.titles?.some(t => ['duchy', 'kingdom', 'empire'].includes(t.type)) || g.stats?.warsWon)); }
  },
  council: {
    title: 'A Functioning Council', desc: 'Seat all five councillors and complete a council task.', reward: 40,
    check: g => { const r = playerRealm(g); return !!(r && COUNCIL_SEATS.every(s => r.council[s.id]) && (r.tasksCompleted || 0) > 0); }
  },
  war: {
    title: 'Trial by Arms', desc: 'Win a battle or a war.', reward: 60,
    check: g => (g.stats?.battlesWon || 0) + (g.stats?.warsWon || 0) > 0
  }
};

export function ensureObjectives(game) {
  const existing = new Map((game.objectives || []).map(o => [o.id, o]));
  game.objectives = Object.values(OBJECTIVE_DEFS).map((def, i) => {
    const old = existing.get(Object.keys(OBJECTIVE_DEFS)[i]);
    return {
      id: Object.keys(OBJECTIVE_DEFS)[i],
      title: def.title, desc: def.desc, reward: def.reward,
      done: !!old?.done, rewarded: !!old?.rewarded,
      check: def.check
    };
  });
}

function checkObjectives(game) {
  for (const o of game.objectives) {
    if (o.done || !o.check) continue;
    let ok = false;
    try { ok = !!o.check(game); } catch { ok = false; }
    if (!ok) continue;
    o.done = true;
    if (!o.rewarded) {
      o.rewarded = true;
      changePrestige(game, game.playerRealmId, o.reward);
      notify(game, 'Ambition Fulfilled', `${o.title}: +${o.reward} prestige.`, 'star', { type: 'success' });
    }
  }
}

function ensureMarriageOffers(game) {
  game.marriageOffers = game.marriageOffers || {};
}

// ---------- Calendar ----------
export function advanceDays(game, days, opts = {}) {
  if (!game || game.gameOver) return;
  ensureSimStateLite(game);
  let advanced = 0;
  for (let i = 0; i < days; i++) {
    if (game.pendingEvent) { game.paused = true; break; }
    const abs = (game.dateAbs ?? dateToAbs(game.date)) + 1;
    const prevMonth = game.date.m;
    game.date = absToDate(abs);
    game.dateAbs = abs;
    dailyTick(game);
    if (game.date.m !== prevMonth) monthlyTick(game, opts);
    advanced++;
    if (game.pendingEvent) { game.paused = true; break; }
    if (game.gameOver) break;
  }
  game.uiDirty = true;
  if (advanced) game.lastAdvance = Date.now();
}

let simStateReady = false;
function ensureSimStateLite(game) {
  if (simStateReady && game._simReady) return;
  ensureSimState(game);
  game._simReady = true;
  simStateReady = true;
}

export function daysUntilNextMonth(game) {
  const abs = game.dateAbs ?? dateToAbs(game.date);
  let next = abs + 1;
  while (absToDate(next).d !== 1) next++;
  return next - abs;
}

export function advanceOneMonth(game) {
  advanceDays(game, daysUntilNextMonth(game));
}

// ---------- Daily ticks ----------
function dailyTick(game) {
  stepArmies(game);
  resolveBattles(game);
  resolveSieges(game);
  tickWars(game);
  if (game.date.d === 1) { /* monthly handled by advanceDays */ }
}

function stepArmies(game) {
  for (const a of [...game.armies]) {
    if (!a.path || !a.path.length) continue;
    const next = a.path[0];
    const cost = moveCost(game, a.countyId, next);
    a.progress = (a.progress || 0) + 1;
    if (a.progress < cost) continue;
    a.countyId = next;
    a.path.shift();
    a.progress = 0;
    a.siege = 0;
    if (isPlayerRealm(game, a.realmId)) {
      const c = game.counties[a.countyId];
      notify(game, 'Army Arrives', `${a.name} reaches ${c.name}.`, 'sword', { countyId: c.id, type: 'war' });
    }
    if (!a.path.length) a.targetCountyId = null;
  }
}

export function moveCost(game, from, to) {
  const land = LAND_ADJ[from]?.has(to);
  if (!land && SEA_ADJ[from]?.has(to)) return 3;
  const t = terrainInfo(game.counties[to]);
  return Math.max(1, Math.round((t.move || 4) / 3));
}

function resolveBattles(game) {
  const byCounty = new Map();
  for (const a of game.armies) {
    if (!a.troops || a.troops < 20) continue;
    if (!byCounty.has(a.countyId)) byCounty.set(a.countyId, []);
    byCounty.get(a.countyId).push(a);
  }
  for (const [countyId, armies] of byCounty) {
    if (armies.length < 2) continue;
    const groups = new Map();
    for (const a of armies) {
      if (!groups.has(a.realmId)) groups.set(a.realmId, []);
      groups.get(a.realmId).push(a);
    }
    const ids = [...groups.keys()];
    let pair = null;
    for (let i = 0; i < ids.length && !pair; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        if (isInWarWith(game, ids[i], ids[j])) { pair = [ids[i], ids[j]]; break; }
      }
    }
    if (!pair) continue;
    battleAt(game, countyId, pair[0], pair[1]);
  }
}

function sidePower(game, realmId, armies) {
  const realm = game.realms[realmId];
  const ruler = realm ? game.chars[realm.rulerId] : null;
  const morale = armies.reduce((s, a) => s + (a.morale || 75) * a.troops, 0) / Math.max(1, armies.reduce((s, a) => s + a.troops, 0));
  const martial = ruler ? effectiveStat(game, ruler, 'mar') : 8;
  return armies.reduce((s, a) => s + a.troops, 0) * (0.55 + morale / 190) * (1 + martial / 45) * (1 + (realm?.armyBonus || 0));
}

function battleAt(game, countyId, realmA, realmB) {
  const c = game.counties[countyId];
  const armiesA = game.armies.filter(a => a.countyId === countyId && a.realmId === realmA && a.troops > 0);
  const armiesB = game.armies.filter(a => a.countyId === countyId && a.realmId === realmB && a.troops > 0);
  if (!armiesA.length || !armiesB.length) return;

  // terrain favours whoever owns the county
  const defBonus = t => t === c.realmId ? 1.18 : t === c.occupiedBy ? 1.1 : 1;
  let powerA = sidePower(game, realmA, armiesA) * defBonus(realmA) * (0.9 + rand(game) * 0.2);
  let powerB = sidePower(game, realmB, armiesB) * defBonus(realmB) * (0.9 + rand(game) * 0.2);
  const total = powerA + powerB;
  if (!total) return;
  const aShare = powerA / total;

  const damageA = Math.min(0.09, 0.022 + (1 - aShare) * 0.075);
  const damageB = Math.min(0.09, 0.022 + aShare * 0.075);
  for (const a of armiesA) {
    a.troops = Math.max(0, Math.round(a.troops * (1 - damageA)));
    a.morale = Math.max(0, (a.morale ?? 80) - (damageA > damageB ? 6 : 3) - rand(game) * 2);
  }
  for (const a of armiesB) {
    a.troops = Math.max(0, Math.round(a.troops * (1 - damageB)));
    a.morale = Math.max(0, (a.morale ?? 80) - (damageB > damageA ? 6 : 3) - rand(game) * 2);
  }

  game.lastBattle = {
    countyId, a: realmA, b: realmB,
    aTroops: armiesA.reduce((s, a) => s + a.troops, 0),
    bTroops: armiesB.reduce((s, a) => s + a.troops, 0),
    abs: game.dateAbs
  };

  const routA = armiesA.every(a => a.troops < 40 || (a.morale ?? 0) <= 0);
  const routB = armiesB.every(a => a.troops < 40 || (a.morale ?? 0) <= 0);
  if (!routA && !routB) return;

  const winner = routA && !routB ? realmB : routB && !routA ? realmA : (powerA >= powerB ? realmA : realmB);
  const loser = winner === realmA ? realmB : realmA;
  const winnerArmies = winner === realmA ? armiesA : armiesB;
  const loserArmies = loser === realmA ? armiesA : armiesB;

  // The shattered host is scattered.
  for (const a of loserArmies) {
    const idx = game.armies.indexOf(a);
    if (idx >= 0) game.armies.splice(idx, 1);
  }
  for (const a of winnerArmies) {
    a.morale = Math.min(100, (a.morale || 40) + 12);
    a.siege = 0;
  }

  const war = warBetween(game, winner, loser);
  if (war) {
    const bonus = 5 + Math.min(12, Math.round((loserArmies.reduce((s, a) => s + a.troops, 0) + 200) / 180));
    if (war.attacker === winner || war.attackerAllies?.includes(winner)) war.score = clamp(war.score + bonus, -100, 100);
    else war.score = clamp(war.score - bonus, -100, 100);
    war.battles = (war.battles || 0) + 1;
    war.lastActionAbs = game.dateAbs;
  }

  const involved = isPlayerRealm(game, winner) || isPlayerRealm(game, loser);
  if (involved) {
    const w = game.realms[winner], l = game.realms[loser];
    const result = winner === realmA ? `${w?.short || realmA} defeats ${l?.short || loser}` : `${w?.short || winner} defeats ${l?.short || loser}`;
    notify(game, 'A Battle is Won', `${result} at ${c.name}. The field is yours.`, 'sword', { type: 'war', countyId });
    chronicle(game, `${dateStr(game)} — ${result} at ${c.name}.`, 'sword');
    if (isPlayerRealm(game, winner)) {
      game.stats.battlesWon = (game.stats.battlesWon || 0) + 1;
      changePrestige(game, game.playerRealmId, 15);
    }
  }
}

function resolveSieges(game) {
  for (const a of [...game.armies]) {
    if (!a.troops) continue;
    if (a.path && a.path.length) continue;
    const c = game.counties[a.countyId];
    if (!c) continue;
    const owner = c.realmId;
    const occupier = c.occupiedBy;
    let target = null;
    if (occupier && occupier !== a.realmId && isInWarWith(game, a.realmId, occupier)) target = occupier;
    else if (!occupier && owner !== a.realmId && isInWarWith(game, a.realmId, owner)) target = owner;
    if (!target) { a.siege = 0; continue; }
    // hostile field army blocks the siege
    if (game.armies.some(b => b !== a && b.countyId === a.countyId && isInWarWith(game, a.realmId, b.realmId))) {
      a.siege = 0;
      continue;
    }
    const realm = game.realms[a.realmId];
    const leader = a.leaderId ? game.chars[a.leaderId] : null;
    const martial = leader ? effectiveStat(game, leader, 'mar') : 8;
    const fort = countyFort(game, c);
    const speed = (4.2 + martial / 7) / Math.max(1, fort * 0.9);
    a.siege = (a.siege || 0) + speed;

    if (a.siege >= 100) {
      a.siege = 0;
      if (occupier) {
        c.occupiedBy = null;
        if (isPlayerRealm(game, a.realmId)) notify(game, 'County Relieved', `${c.name} has been freed from occupation.`, 'shield', { countyId: c.id, type: 'war' });
      } else {
        c.occupiedBy = a.realmId;
        c.control = Math.max(8, Math.round(c.control * 0.55));
        const war = warBetween(game, owner, a.realmId);
        if (war) {
          let delta = 8 + Math.min(10, Math.round((c.dev || 3) / 2));
          if (war.targetCountyId === c.id) delta += 8;
          if (game.realms[owner]?.capitalId === c.id) delta += 10;
          const attackerSide = war.attacker === a.realmId || war.attackerAllies?.includes(a.realmId);
          war.score = clamp(war.score + (attackerSide ? delta : -delta), -100, 100);
          war.occupations = (war.occupations || 0) + 1;
          war.lastActionAbs = game.dateAbs;
        }
        if (isPlayerRealm(game, a.realmId)) {
          notify(game, 'County Taken', `${c.name} has fallen to your arms.`, 'castle', { countyId: c.id, type: 'war' });
          chronicle(game, `${dateStr(game)} — ${c.name} taken by ${realm?.short || 'your forces'}.`, 'castle');
        } else if (owner === game.playerRealmId) {
          notify(game, 'County Lost', `${c.name} has been occupied by ${game.realms[a.realmId]?.short || 'an enemy'}.`, 'skull', { countyId: c.id, type: 'war' });
        }
        game.mapDirty = true;
      }
    }
  }
}

function tickWars(game) {
  for (const w of game.wars) {
    if (!w.active) continue;
    const target = w.targetCountyId != null ? game.counties[w.targetCountyId] : null;
    if (target) {
      const targetOccupier = target.occupiedBy;
      if (targetOccupier && (w.attacker === targetOccupier || w.attackerAllies?.includes(targetOccupier))) {
        w.score = clamp(w.score + 0.035, -100, 100);
      } else if (target.realmId === w.attacker || w.attackerAllies?.includes(target.realmId)) {
        w.score = clamp(w.score - 0.02, -100, 100);
      }
    }
    const defenderRealm = game.realms[w.defender];
    const capital = defenderRealm ? game.counties[defenderRealm.capitalId] : null;
    if (capital?.occupiedBy && (w.attacker === capital.occupiedBy || w.attackerAllies?.includes(capital.occupiedBy))) {
      w.score = clamp(w.score + 0.03, -100, 100);
    }
    const days = game.dateAbs - w.startAbs;
    if (days > 240) w.exhausted = Math.min(100, (w.exhausted || 0) + 0.06);
  }
}

// ---------- Monthly ticks ----------
function monthlyTick(game, opts = {}) {
  game.monthCount = (game.monthCount || 0) + 1;
  game.autosaveDue = true;
  purgeOpinionMods(game);
  updateOpinions(game);

  for (const realm of Object.values(game.realms)) {
    if (!realm || !game.chars[realm.rulerId]?.alive) continue;
    monthlyRealm(game, realm);
  }

  monthlyPregnancies(game);
  monthlyDeaths(game);
  monthlyWars(game);
  monthlyEvents(game);
  checkObjectives(game);

  // dynasty renown grows with the dynasty's standing
  const r = playerRealm(game);
  if (r) {
    const titles = player(game)?.titles?.length || 1;
    game.dynasty.renown = (game.dynasty.renown || 0) + Math.max(0.2, titles * 0.18 + r.prestige / 2400);
    changePrestige(game, r.id, 1 + (r.laws?.crownAuthority || 0) * 0.2);
    if (player(game)?.traits?.includes('proud')) changePrestige(game, r.id, 1);
    changePiety(game, r.id, 0.5 + (player(game)?.traits?.includes('pious') ? 1 : 0));
  }
  game.uiDirty = true;
}

function monthlyRealm(game, realm) {
  const ruler = game.chars[realm.rulerId];
  if (!ruler) return;
  const income = realmIncome(game, realm);
  const expense = realmExpense(game, realm);
  realm.monthlyIncome = income.total;
  realm.monthlyExpense = expense.total;
  realm.gold = Math.round((realm.gold + income.total - expense.total) * 10) / 10;
  if (realm.gold < 0) {
    realm.debt = Math.abs(realm.gold);
    if (realm.id === game.playerRealmId && !realm._debtWarned) {
      notify(game, 'The Treasury is Empty', 'Your expenses exceed your income. Disband some troops or raise taxes.', 'coin', { type: 'danger' });
      realm._debtWarned = true;
    }
  } else { realm.debt = 0; realm._debtWarned = false; }

  // control and prosperity drift
  for (const id of realm.countyIds) {
    const c = game.counties[id];
    if (c.occupiedBy) { c.control = Math.max(5, c.control - 0.3); continue; }
    const target = 62 + (realm.laws?.councilPower === 2 ? 6 : 0) + (ruler.traits?.includes('just') ? 6 : 0) - realm.tyranny * 0.4;
    c.control += (target - c.control) * 0.035;
    c.control = clamp(c.control, 5, 100);
    if (c.control > 70) c.prosperity = Math.min(50, (c.prosperity || 0) + 0.08);
  }

  // expiry of temporary bonuses
  if (realm.levyBonusUntil && game.dateAbs > realm.levyBonusUntil) { realm.levyBonus = 0; realm.levyBonusUntil = 0; }
  if (realm.armyBonusUntil && game.dateAbs > realm.armyBonusUntil) { realm.armyBonus = 0; realm.armyBonusUntil = 0; }

  // opinion of the realm toward the player (used in diplomacy)
  if (realm.id !== game.playerRealmId) {
    const p = player(game);
    if (p) {
      let target = 0;
      if (ruler.dynasty === p.dynasty) target += 15;
      if (realm.religion === playerRealm(game)?.religion) target += 5; else target -= 8;
      if (realm.atWar) target -= 20;
      target += (realm.opinion || 0) * 0.04;
      realm.opinion = clamp((realm.opinion || 0) * 0.97 + target * 0.03, -100, 100);
    }
    realm.opinionMods = (realm.opinionMods || []).filter(m => !m.expires || m.expires > game.dateAbs);
  }

  // AI behaviour
  if (realm.id !== game.playerRealmId) aiMonthly(game, realm);

  // Council task completion
  completeCouncilTasks(game, realm);
}

function monthlyPregnancies(game) {
  for (const realm of Object.values(game.realms)) {
    if (!realm || !game.chars[realm.rulerId]?.alive) continue;
    if (realm.pregnancy) {
      if (game.dateAbs >= realm.pregnancy.dueAbs) {
        birth(game, realm, realm.pregnancy);
        realm.pregnancy = null;
      }
      continue;
    }
    const ruler = game.chars[realm.rulerId];
    const spouse = ruler.spouseId ? game.chars[ruler.spouseId] : null;
    if (!spouse || !spouse.alive) continue;
    const mother = ruler.gender === 'f' ? ruler : spouse;
    const father = ruler.gender === 'm' ? ruler : spouse;
    if (!mother || !father || mother.gender !== 'f') continue;
    const age = ageOf(game, mother);
    if (age < 16 || age > 45) continue;
    let chanceP = age < 28 ? 0.055 : age < 36 ? 0.035 : age < 42 ? 0.015 : 0.005;
    chanceP *= clamp((mother.fertility || 60) / 65, 0.25, 1.8);
    chanceP *= 1 - (realm.tyranny || 0) * 0.005;
    if (chance(game, chanceP)) {
      realm.pregnancy = { motherId: mother.id, fatherId: father.id, dueAbs: game.dateAbs + 280, conceivedAbs: game.dateAbs };
      if (realm.id === game.playerRealmId) notify(game, 'An Heir is Expected', `${mother.name} is with child. The realm prays for a safe delivery.`, 'baby', { type: 'dynasty' });
    }
  }
}

function birth(game, realm, pregnancy) {
  const mother = game.chars[pregnancy.motherId];
  const father = game.chars[pregnancy.fatherId];
  if (!mother || !father) return;
  const culture = father.culture || realm.culture;
  const pool = NAME_POOLS[culture] || NAME_POOLS.english;
  const gender = chance(game, 0.5) ? 'm' : 'f';
  const child = createCharacter(game, {
    name: pick(game, gender === 'm' ? pool.m : pool.f),
    dynasty: father.dynasty, gender, age: 0, birthYear: game.date.y,
    culture, religion: father.religion || realm.religion,
    realmId: realm.id, courtRealmId: realm.id,
    traits: [], stats: { dip: 0, mar: 0, stew: 0, int: 0, lea: 0, pro: 0 },
    health: randInt(game, 55, 90), fertility: 50
  });
  child.childIds = [];
  mother.childIds.push(child.id);
  father.childIds.push(child.id);
  child.fatherId = father.id;
  child.motherId = mother.id;
  realm.court.push(child.id);
  realm.legitimacy = clamp(realm.legitimacy + 2, 0, 100);
  game.stats.childrenBorn = (game.stats.childrenBorn || 0) + 1;
  game.dynasty.renown = (game.dynasty.renown || 0) + 8;
  if (!realm.heirId || !game.chars[realm.heirId]?.alive) realm.heirId = child.id;
  if (realm.id === game.playerRealmId) {
    notify(game, gender === 'm' ? 'A Son is Born' : 'A Daughter is Born', `${child.name} ${child.dynasty} is born to ${mother.name} and ${father.name}. The succession is strengthened.`, 'baby', { type: 'dynasty', charId: child.id });
    chronicle(game, `${dateStr(game)} — ${child.name} ${child.dynasty} born to the royal house.`, 'baby');
  }
}

function monthlyDeaths(game) {
  const abs = game.dateAbs;
  const isJan = game.date.m === 0 && game.date.d === 1;
  for (const realm of Object.values(game.realms)) {
    const ruler = game.chars[realm.rulerId];
    if (!ruler || !ruler.alive) continue;
    const age = ageOf(game, ruler);
    let p = 0.0006 + Math.pow(Math.max(0, age - 42), 2) * 0.000028;
    if (ruler.health < 40) p += 0.0035;
    if (ruler.health < 20) p += 0.012;
    if (ruler.health < 10) p += 0.1;
    if (ruler.health <= 0) p = 1;
    if (chance(game, p)) {
      killCharacter(game, ruler, 'natural causes');
    }
  }
  if (isJan) {
    for (const ch of Object.values(game.chars)) {
      if (!ch.alive || ch.isRuler) continue;
      const age = ageOf(game, ch);
      if (age < 40) continue;
      let p = 0.004 + Math.pow(Math.max(0, age - 42), 2) * 0.0002 + (ch.health < 30 ? 0.02 : 0);
      if (chance(game, p)) killCharacter(game, ch, 'old age');
    }
  }
}

function killCharacter(game, ch, reason = 'natural causes') {
  if (!ch || !ch.alive) return;
  ch.alive = false;
  ch.dead = true;
  ch.deathYear = game.date.y;
  ch.health = 0;
  if (ch.realmId) {
    const realm = game.realms[ch.realmId];
    if (realm) realm.court = (realm.court || []).filter(id => id !== ch.id);
  }
  if (game.chars[ch.spouseId] && game.chars[ch.spouseId].alive) {
    // widow remains, but the bond is broken for succession purposes
  }
  const realm = Object.values(game.realms).find(r => r.rulerId === ch.id);
  if (realm) {
    succession(game, realm, ch, reason);
  } else if (ch.titles?.length) {
    minorSuccession(game, ch, reason);
  }
  game.uiDirty = true;
}

function pickDistantHeir(game, realm, dead) {
  let heir = realm.heirId && game.chars[realm.heirId]?.alive ? game.chars[realm.heirId] : null;
  if (!heir) {
    try { heir = chooseHeir(game, realm); } catch { heir = null; }
  }
  if (heir && heir.alive) return heir;
  const dyn = Object.values(game.chars).filter(c => c.alive && c.dynasty === dead.dynasty && c.id !== dead.id && c.realmId === realm.id);
  if (dyn.length) return dyn.sort((a, b) => ageOf(game, b) - ageOf(game, a))[0];
  const court = (realm.court || []).map(id => game.chars[id]).filter(c => c && c.alive && c.id !== dead.id && isAdult(game, c));
  if (court.length) {
    const chosen = court.sort((a, b) => (effectiveStat(game, b, 'dip') + effectiveStat(game, b, 'mar')) - (effectiveStat(game, a, 'dip') + effectiveStat(game, a, 'mar')))[0];
    return chosen;
  }
  return null;
}

function transferTitle(game, t, heir, realm) {
  if (t.type === 'county') {
    const c = game.counties[t.id];
    if (!c) return;
    const owner = game.chars[c.holderId];
    if (owner && owner.id !== heir.id) owner.titles = (owner.titles || []).filter(x => !(x.type === 'county' && x.id === t.id));
    c.holderId = heir.id;
    if (!heir.titles.some(x => x.type === 'county' && x.id === t.id)) heir.titles.push({ type: 'county', id: t.id });
    return;
  }
  const title = game.titles[t.id];
  if (!title) return;
  const owner = game.chars[title.holderId];
  if (owner && owner.id !== heir.id) {
    owner.titles = (owner.titles || []).filter(x => x.id !== title.id);
  }
  title.holderId = heir.id;
  title.realmId = realm?.id || title.realmId;
  if (!heir.titles.some(x => x.id === title.id)) heir.titles.push({ type: title.type, id: title.id });
}

function succession(game, realm, dead, reason) {
  const heir = pickDistantHeir(game, realm, dead);
  const isPlayer = realm.id === game.playerRealmId;
  const oldName = `${dead.name} ${dead.dynasty}`;

  if (!heir) {
    if (isPlayer) {
      game.gameOver = true;
      game.paused = true;
      notify(game, 'The Dynasty Ends', `${oldName} dies without an heir. Your line is extinguished, and the chronicles close on this house.`, 'skull', { type: 'danger' });
    } else {
      // A realm without a ruler is inherited by a strong courtier.
      const court = (realm.court || []).map(id => game.chars[id]).filter(c => c && c.alive && c.id !== dead.id && isAdult(game, c));
      const newRuler = court[0] || makeCourtier(game, realm, { statBonus: 2, age: 30 });
      newRuler.realmId = realm.id; newRuler.courtRealmId = realm.id;
      realm.rulerId = newRuler.id; newRuler.isRuler = true;
      realm.court.push(newRuler.id);
      assignCouncil(game, realm);
    }
    return;
  }

  // Inherit the ruler's titles and demesne.
  for (const t of (dead.titles || []).slice()) transferTitle(game, t, heir, realm);
  dead.titles = [];

  const wasMinor = ageOf(game, heir) < 16;
  heir.alive = true;
  heir.isRuler = true;
  heir.liegeId = null;
  heir.realmId = realm.id;
  heir.courtRealmId = realm.id;
  realm.rulerId = heir.id;
  realm.heirId = null;
  realm.court = [...new Set([...(realm.court || []), heir.id])];
  realm.legitimacy = clamp((realm.legitimacy || 80) + (heir.dynasty === dead.dynasty ? 0 : -25) - (wasMinor ? 10 : 0), 0, 100);
  realm.regentId = wasMinor ? (realm.council?.chancellor || realm.council?.steward || null) : null;

  // The heir may already have held a title; the primary title follows the realm.
  const pt = game.titles[realm.primaryTitleId];
  if (pt) { pt.holderId = heir.id; pt.realmId = realm.id; }
  if (!heir.titles.some(t => t.id === realm.primaryTitleId) && pt) heir.titles.push({ type: pt.type, id: pt.id });

  // New ruler earns the loyalty or suspicion of the lords.
  const vassals = vassalsOf(game, realm.id);
  for (const v of vassals) {
    addOpinionMod(game, v, wasMinor ? -12 : -6, wasMinor ? 'A child ruler' : 'A new reign', 36);
    if (heir.dynasty !== dead.dynasty) addOpinionMod(game, v, -10, 'A foreign dynasty', 60);
  }

  // Update the player's identity.
  if (isPlayer) {
    const oldPlayer = game.chars[game.playerId];
    if (oldPlayer) oldPlayer.isPlayer = false;
    if (game.gameOver) return;
    game.playerId = heir.id;
    heir.isPlayer = true;
    game.selectedCharId = heir.id;
    realm.isPlayer = true;
    game.dynasty.name = heir.dynasty;
    game.dynasty.prestige = Math.max(game.dynasty.prestige || 0, heir.prestige || 0);
    notify(game, wasMinor ? 'A Child Takes the Throne' : 'The King is Dead, Long Live the King',
      `${oldName} is dead. ${heir.name} ${heir.dynasty} inherits ${realm.name}${wasMinor ? ' under a regency' : ''}.`, wasMinor ? 'baby' : 'crown',
      { type: 'succession', charId: heir.id, realmId: realm.id });
    chronicle(game, `${dateStr(game)} — ${oldName} dies (${reason}). ${heir.name} ${heir.dynasty} succeeds to ${realm.name}.`, 'crown');
    game.uiDirty = true;
    game.mapDirty = true;
  } else if (game.realms[game.playerRealmId]?.allies?.includes(realm.id)) {
    notify(game, 'A Friendly Throne Changes Hands', `${heir.name} ${heir.dynasty} now rules ${realm.short}.`, 'crown', { type: 'realm' });
  }

  // Ensure a fresh heir.
  try { realm.heirId = chooseHeir(game, realm); } catch { realm.heirId = null; }
  if (!realm.heirId) realm.heirId = (heir.childIds || []).map(id => game.chars[id]).find(c => c?.alive)?.id || null;
  updateCountyOwnership(game);
}

function minorSuccession(game, dead, reason) {
  const realm = game.realms[dead.realmId];
  if (!realm) return;
  // A vassal's lands pass to a child if one lives, else revert to the liege.
  const children = (dead.childIds || []).map(id => game.chars[id]).filter(c => c && c.alive && isAdult(game, c));
  const heir = children[0] || null;
  if (heir) {
    for (const t of (dead.titles || []).slice()) {
      if (t.type === 'county') {
        const c = game.counties[t.id];
        if (c && c.holderId === dead.id) {
          c.holderId = heir.id;
          heir.titles.push({ type: 'county', id: t.id });
          heir.realmId = realm.id;
          heir.liegeId = dead.liegeId || realm.rulerId;
          heir.courtRealmId = realm.id;
          realm.court.push(heir.id);
        }
      } else {
        const title = game.titles[t.id];
        if (title) { title.holderId = heir.id; heir.titles.push({ type: t.type, id: t.id }); }
      }
    }
  } else {
    for (const t of (dead.titles || []).slice()) {
      if (t.type === 'county') {
        const c = game.counties[t.id];
        if (c && c.holderId === dead.id) {
          c.holderId = realm.rulerId;
          const ruler = game.chars[realm.rulerId];
          if (ruler && !ruler.titles.some(x => x.type === 'county' && x.id === t.id)) ruler.titles.push({ type: 'county', id: t.id });
        }
      } else {
        const title = game.titles[t.id];
        if (title) title.holderId = realm.rulerId;
      }
    }
  }
  dead.titles = [];
  updateCountyOwnership(game);
}

// ---------- Wars ----------
function monthlyWars(game) {
  for (const w of [...game.wars]) {
    if (!w.active) continue;
    const days = game.dateAbs - w.startAbs;
    const playerInvolved = w.attacker === game.playerRealmId || w.defender === game.playerRealmId || w.attackerAllies?.includes(game.playerRealmId) || w.defenderAllies?.includes(game.playerRealmId);

    // AI seeks peace when the war is clearly lost or has dragged on too long.
    if (!playerInvolved) {
      if (Math.abs(w.score) >= 55 || days > 900 || (w.exhausted || 0) > 45) {
        settleWar(game, w, w.score >= 0 ? 'attacker' : 'defender', true);
      }
      continue;
    }

    // The player's enemy may offer terms.
    if (w.aiOffer) continue;
    if (w.offerCooldown && game.dateAbs < w.offerCooldown) continue;
    const playerAttacking = w.attacker === game.playerRealmId || w.attackerAllies?.includes(game.playerRealmId);
    const playerScore = playerAttacking ? w.score : -w.score;
    let aiAccept = false;
    let mode = 'white';
    if (Math.abs(w.score) >= 70 || days > 720) {
      aiAccept = true;
      mode = playerScore > 0 ? 'demand' : 'cede';
    } else if (playerScore > 30 && chance(game, 0.35)) {
      aiAccept = true;
      mode = 'white';
    } else if (playerScore < -30 && chance(game, 0.18)) {
      aiAccept = true;
      mode = 'cede';
    }
    if (aiAccept) {
      w.offerCooldown = game.dateAbs + 60;
      const enemy = playerAttacking ? w.defender : w.attacker;
      notify(game, 'Peace is Offered', `${game.realms[enemy]?.short || enemy} sues for peace. Open the War council to answer.`, 'peace', { type: 'war', warId: w.id });
      w.aiOffer = mode;
    }
  }
}

export function warScore(game, war) {
  return clamp(war.score || 0, -100, 100);
}

export function warForPlayer(game) {
  return game.wars.filter(w => w.active && (w.attacker === game.playerRealmId || w.defender === game.playerRealmId || w.attackerAllies?.includes(game.playerRealmId) || w.defenderAllies?.includes(game.playerRealmId)));
}

function warSide(war, realmId) {
  if (war.attacker === realmId || war.attackerAllies?.includes(realmId)) return 'attacker';
  if (war.defender === realmId || war.defenderAllies?.includes(realmId)) return 'defender';
  return null;
}

export function declareWar(game, attackerId, defenderId, cbId, targetCountyId) {
  const attacker = game.realms[attackerId];
  const defender = game.realms[defenderId];
  const cb = CASUS_BELLI[cbId];
  if (!attacker || !defender || attacker.id === defender.id) return { ok: false, msg: 'Invalid war.' };
  if (warBetween(game, attackerId, defenderId) || isInWarWith(game, attackerId, defenderId)) return { ok: false, msg: 'You are already at war with that realm.' };
  if (attacker.truces?.[defenderId] && attacker.truces[defenderId] > game.dateAbs) return { ok: false, msg: 'A truce binds you. It must expire first.' };
  if (!cb) return { ok: false, msg: 'Unknown cause for war.' };
  if ((attacker.prestige || 0) < (cb.prestige || 0)) return { ok: false, msg: `You need ${cb.prestige} prestige to declare this war.` };
  if ((attacker.piety || 0) < (cb.piety || 0)) return { ok: false, msg: `You need ${cb.piety} piety to declare this war.` };
  const t = game.counties[targetCountyId];
  if (!t || t.realmId !== defenderId) return { ok: false, msg: 'Choose a county belonging to the target realm.' };

  if (cbId === 'holy_war' && religionInfo(attacker.religion).group === religionInfo(defender.religion).group) {
    return { ok: false, msg: 'A holy war may only be declared against a ruler of another faith.' };
  }
  if (cbId === 'fabricated' || cbId === 'press_claim') {
    const p = attackerId === game.playerRealmId ? player(game) : game.chars[attacker.rulerId];
    const hasClaim = p?.claims?.some(c => c.type === 'county' && c.id === targetCountyId) || t.claims?.includes(p?.id);
    if (!hasClaim) return { ok: false, msg: 'You hold no claim on that county. Fabricate one first.' };
  }
  if (cbId === 'de_jure') {
    const p = attackerId === game.playerRealmId ? player(game) : game.chars[attacker.rulerId];
    const k = game.titles[t.kingdomId];
    const hasKingdom = p?.titles?.some(x => x.type === 'kingdom' && x.id === t.kingdomId) || p?.titles?.some(x => x.type === 'empire' && game.titles[x.id]?.kingdoms?.includes(t.kingdomId));
    if (k && k.holderId === p?.id) return { ok: false, msg: 'That county is already within your de jure realm.' };
    if (!hasKingdom) return { ok: false, msg: 'You must hold the kingdom title to press a de jure claim.' };
  }

  changePrestige(game, attackerId, -(cb.prestige || 0));
  changePiety(game, attackerId, -(cb.piety || 0));
  const war = {
    id: 'w' + (game.nextWarId++),
    attacker: attackerId, defender: defenderId,
    attackerAllies: [], defenderAllies: [],
    cb: cbId, targetCountyId,
    score: 0, startAbs: game.dateAbs, active: true,
    battles: 0, occupations: 0, exhausted: 0,
    attackerName: attacker.name, defenderName: defender.name
  };
  // Allies may answer the call.
  for (const allyId of attacker.allies || []) {
    const ally = game.realms[allyId];
    if (!ally || ally.id === defenderId || isInWarWith(game, allyId, defenderId)) continue;
    if ((ally.opinion || 0) > -20 && chance(game, 0.7)) {
      war.attackerAllies.push(allyId);
      if (!ally.warIds) ally.warIds = [];
      ally.warIds.push(war.id);
    }
  }
  for (const allyId of defender.allies || []) {
    const ally = game.realms[allyId];
    if (!ally || ally.id === attackerId || isInWarWith(game, allyId, attackerId)) continue;
    if ((ally.opinion || 0) > -20 && chance(game, 0.7)) {
      war.defenderAllies.push(allyId);
      if (!ally.warIds) ally.warIds = [];
      ally.warIds.push(war.id);
    }
  }
  game.wars.push(war);
  if (!attacker.warIds) attacker.warIds = [];
  if (!defender.warIds) defender.warIds = [];
  attacker.warIds.push(war.id); defender.warIds.push(war.id);
  attacker.atWar = true; defender.atWar = true;

  if (defenderId === game.playerRealmId || attackerId === game.playerRealmId) {
    notify(game, 'War is Declared', `${attacker.name} declares ${cb.name.toLowerCase()} upon ${defender.name} for ${t.name}.`, 'sword', { type: 'war', warId: war.id, countyId: t.id });
    chronicle(game, `${dateStr(game)} — War: ${attacker.name} vs ${defender.name} over ${t.name}.`, 'sword');
    if (defenderId === game.playerRealmId) game.paused = true;
  } else {
    chronicle(game, `${dateStr(game)} — ${attacker.short || attacker.name} declares war on ${defender.short || defender.name} over ${t.name}.`, 'sword');
  }
  game.uiDirty = true;
  game.mapDirty = true;
  return { ok: true, war };
}

export function warCBOptions(game, defenderId) {
  const attacker = playerRealm(game);
  const defender = game.realms[defenderId];
  if (!attacker || !defender) return [];
  const p = player(game);
  return Object.entries(CASUS_BELLI).map(([id, cb]) => {
    let ok = true, reason = cb.desc;
    if ((attacker.prestige || 0) < (cb.prestige || 0)) { ok = false; reason = `Requires ${cb.prestige} prestige.`; }
    else if ((attacker.piety || 0) < (cb.piety || 0)) { ok = false; reason = `Requires ${cb.piety} piety.`; }
    else if (id === 'holy_war' && religionInfo(attacker.religion).group === religionInfo(defender.religion).group) { ok = false; reason = 'Only against a ruler of another faith.'; }
    else if (id === 'fabricated' || id === 'press_claim') {
      ok = false; reason = 'No claim on that county.';
    } else if (id === 'de_jure') { ok = false; reason = 'You hold no de jure kingdom title over that county.'; }
    return { id, ...cb, ok, reason };
  });
}

export function settleWar(game, war, winnerSide, silent = false) {
  if (!war || !war.active) return;
  war.active = false;
  const attacker = game.realms[war.attacker];
  const defender = game.realms[war.defender];
  const playerAttacking = war.attacker === game.playerRealmId || war.attackerAllies?.includes(game.playerRealmId);
  const playerDefending = war.defender === game.playerRealmId || war.defenderAllies?.includes(game.playerRealmId);

  if (winnerSide === 'attacker' && attacker) {
    const c = game.counties[war.targetCountyId];
    if (c && c.realmId === war.defender) {
      transferConqueredCounty(game, c, attacker, true);
      game.stats.countiesConquered = (game.stats.countiesConquered || 0) + 1;
    }
    changePrestige(game, attacker.id, 60);
  } else if (winnerSide === 'defender' && defender) {
    if (attacker) {
      const tribute = Math.min(attacker.gold, 50) + 20;
      changeGold(game, attacker.id, -tribute);
      changeGold(game, defender.id, tribute);
      changePrestige(game, defender.id, 50);
    }
  }

  clearWarOccupations(game, war);
  war.endAbs = game.dateAbs;
  war.winner = winnerSide;
  const truceLen = 365 * 5;
  if (attacker) { attacker.truces = attacker.truces || {}; attacker.truces[war.defender] = game.dateAbs + truceLen; attacker.atWar = currentWarsOf(game, attacker.id).length > 0; }
  if (defender) { defender.truces = defender.truces || {}; defender.truces[war.attacker] = game.dateAbs + truceLen; defender.atWar = currentWarsOf(game, defender.id).length > 0; }

  if (playerAttacking) {
    const won = winnerSide === 'attacker';
    if (won && !silent) { game.stats.warsWon = (game.stats.warsWon || 0) + 1; notify(game, 'Victory', `The war is won. ${game.counties[war.targetCountyId]?.name || 'The prize'} is yours.`, 'crown', { type: 'success' }); }
    else if (!silent) notify(game, 'Peace', 'The war ends in a negotiated peace.', 'peace', { type: 'war' });
  } else if (playerDefending) {
    const lost = winnerSide === 'attacker';
    if (!lost && !silent) { game.stats.warsWon = (game.stats.warsWon || 0) + 1; notify(game, 'The Realm Endures', 'Your enemies are beaten back. Peace returns.', 'shield', { type: 'success' }); }
    else if (!silent) notify(game, 'Defeat', `The war is lost. ${game.counties[war.targetCountyId]?.name || 'The county'} passes to ${attacker?.short || 'the enemy'}.`, 'skull', { type: 'danger' });
  }
  chronicle(game, `${dateStr(game)} — Peace between ${attacker?.short || war.attacker} and ${defender?.short || war.defender}.`, 'peace');
  game.uiDirty = true;
  game.mapDirty = true;
}

function transferConqueredCounty(game, c, newRealm, makeDemesne = true) {
  const oldRealm = game.realms[c.realmId];
  const newRuler = game.chars[newRealm.rulerId];
  const oldHolder = game.chars[c.holderId];
  if (oldHolder) oldHolder.titles = (oldHolder.titles || []).filter(t => !(t.type === 'county' && t.id === c.id));
  c.realmId = newRealm.id;
  c.occupiedBy = null;
  c.siege = 0;
  c.control = Math.max(10, Math.round(c.control * 0.5));
  c.claims = [];
  if (makeDemesne && newRuler) {
    c.holderId = newRuler.id;
    if (!newRuler.titles.some(t => t.type === 'county' && t.id === c.id)) newRuler.titles.push({ type: 'county', id: c.id });
  } else if (oldHolder) {
    c.holderId = oldHolder.id;
    oldHolder.realmId = newRealm.id;
    oldHolder.liegeId = newRealm.id === game.playerRealmId ? newRealm.rulerId : (newRealm.rulerId);
    if (!oldHolder.titles.some(t => t.type === 'county' && t.id === c.id)) oldHolder.titles.push({ type: 'county', id: c.id });
  }
  if (oldRealm) oldRealm.countyIds = oldRealm.countyIds.filter(id => id !== c.id);
  if (!newRealm.countyIds.includes(c.id)) newRealm.countyIds.push(c.id);
  updateCountyOwnership(game);
}

function clearWarOccupations(game, war) {
  const sides = [war.attacker, war.defender, ...(war.attackerAllies || []), ...(war.defenderAllies || [])];
  for (const c of game.counties) {
    if (c.occupiedBy && sides.includes(c.occupiedBy)) {
      const ownerSide = sides.includes(c.realmId);
      if (ownerSide) c.occupiedBy = null;
    }
    c.siege = 0;
  }
  for (const a of game.armies) a.siege = 0;
}

export function playerWarOptions(game, war) {
  const attacker = game.realms[war.attacker];
  const defender = game.realms[war.defender];
  const playerAttacking = war.attacker === game.playerRealmId || war.attackerAllies?.includes(game.playerRealmId);
  const score = playerAttacking ? war.score : -war.score;
  return {
    playerAttacking, score,
    target: game.counties[war.targetCountyId],
    canDemand: score >= 40,
    canCede: score <= -25,
    offer: war.aiOffer || null,
    aiOffer: war.aiOffer || null
  };
}

export function proposePeace(game, warId, terms) {
  const war = game.wars.find(w => w.id === warId && w.active);
  if (!war) return { ok: false, msg: 'That war has already ended.' };
  const playerAttacking = war.attacker === game.playerRealmId || war.attackerAllies?.includes(game.playerRealmId);
  const score = playerAttacking ? war.score : -war.score;
  const enemyId = playerAttacking ? war.defender : war.attacker;
  const enemy = game.realms[enemyId];
  if (!enemy) return { ok: false, msg: 'The enemy realm no longer exists.' };

  if (terms === 'demand') {
    if (score < 40) return { ok: false, msg: 'You must hold a stronger position to demand terms.' };
    const accept = score >= 55 || chance(game, 0.55);
    if (!accept) {
      war.offerCooldown = game.dateAbs + 40;
      notify(game, 'Terms Refused', `${enemy.short || enemy.name} refuses your demands. The war continues.`, 'sword', { type: 'war' });
      return { ok: false, msg: 'The enemy refuses your demands.' };
    }
    settleWar(game, war, playerAttacking ? 'attacker' : 'defender');
    return { ok: true, msg: 'The war ends in your favour.' };
  }

  if (terms === 'cede') {
    if (score > 20) return { ok: false, msg: 'You are not losing badly enough to cede terms.' };
    settleWar(game, war, playerAttacking ? 'defender' : 'attacker');
    return { ok: true, msg: 'You cede the disputed county and end the war.' };
  }

  // white peace
  const accept = Math.abs(score) < 35 || score > 40 || clueAccept(game, score);
  if (!accept) {
    war.offerCooldown = game.dateAbs + 20;
    notify(game, 'Peace Refused', `${enemy.short || enemy.name} will not lay down arms yet.`, 'sword', { type: 'war' });
    return { ok: false, msg: 'The enemy refuses a white peace.' };
  }
  settleWar(game, war, null);
  return { ok: true, msg: 'A white peace is signed.' };
}

function clueAccept(game, score) {
  return chance(game, 0.28);
}

export function acceptAiPeace(game, warId, accept = true) {
  const war = game.wars.find(w => w.id === warId && w.active);
  if (!war) return;
  if (!accept) {
    war.aiOffer = null;
    war.offerCooldown = game.dateAbs + 30;
    notify(game, 'Peace Refused', 'You reject the enemy\'s offer. The war continues.', 'sword', { type: 'war' });
    return;
  }
  const mode = war.aiOffer || 'white';
  const playerAttacking = war.attacker === game.playerRealmId || war.attackerAllies?.includes(game.playerRealmId);
  if (mode === 'demand') settleWar(game, war, playerAttacking ? 'attacker' : 'defender');
  else if (mode === 'cede') settleWar(game, war, playerAttacking ? 'defender' : 'attacker');
  else settleWar(game, war, null);
  war.aiOffer = null;
}

// ---------- Armies ----------
export function availableLevy(game, realmId) {
  const realm = game.realms[realmId];
  if (!realm) return 0;
  return Math.max(0, realmMaxLevy(game, realm) - realmStandingArmy(game, realmId));
}

export function raiseArmy(game, realmId, countyId, troopsWanted = null) {
  const realm = game.realms[realmId];
  const c = game.counties[countyId];
  if (!realm || !c) return { ok: false, msg: 'No such muster.' };
  if (c.occupiedBy) return { ok: false, msg: 'That county is occupied.' };
  if (c.realmId !== realmId) return { ok: false, msg: 'You cannot muster troops in a foreign county.' };
  const available = availableLevy(game, realmId);
  if (available < 50) return { ok: false, msg: 'Your levies are already raised, or exhausted.' };
  const troops = Math.max(50, Math.min(available, troopsWanted || available));
  const army = {
    id: 'a' + (game.nextArmyId++), realmId, countyId,
    troops, morale: 92, maxMorale: 100,
    leaderId: realm.rulerId, name: `${realm.short || realm.name} Levy`,
    siege: 0, path: [], progress: 0, targetCountyId: null,
    createdAbs: game.dateAbs
  };
  game.armies.push(army);
  if (isPlayerRealm(game, realmId)) {
    notify(game, 'Levies Raised', `${troops} men muster at ${c.name} under your banner.`, 'banner', { type: 'war', countyId });
    chronicle(game, `${dateStr(game)} — ${troops} levies raised at ${c.name}.`, 'banner');
  }
  game.uiDirty = true;
  return { ok: true, army };
}

export function disbandArmy(game, armyId) {
  const idx = game.armies.findIndex(a => a.id === armyId);
  if (idx < 0) return { ok: false, msg: 'No such army.' };
  const army = game.armies[idx];
  game.armies.splice(idx, 1);
  if (isPlayerRealm(game, army.realmId)) notify(game, 'Army Disbanded', `${army.name} returns to their fields.`, 'people', { type: 'war' });
  game.uiDirty = true;
  return { ok: true };
}

export function orderArmyMove(game, armyId, targetCountyId) {
  const army = game.armies.find(a => a.id === armyId);
  const target = game.counties[targetCountyId];
  if (!army || !target) return { ok: false, msg: 'No such army or destination.' };
  if (army.countyId === targetCountyId) {
    army.path = []; army.progress = 0; army.targetCountyId = null;
    return { ok: true, msg: 'The army holds its ground.' };
  }
  const path = findPath(game, army.countyId, targetCountyId);
  if (!path) return { ok: false, msg: 'No route to that county.' };
  army.path = path;
  army.progress = 0;
  army.targetCountyId = targetCountyId;
  if (isPlayerRealm(game, army.realmId)) notify(game, 'Orders Given', `${army.name} marches for ${target.name}.`, 'sword', { type: 'war', countyId: target.id });
  game.uiDirty = true;
  return { ok: true, msg: `Marching to ${target.name}.` };
}

export function findPath(game, from, to) {
  if (from === to) return [];
  const prev = new Map();
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    for (const nb of neighborsOf(cur)) {
      if (seen.has(nb)) continue;
      seen.add(nb);
      prev.set(nb, cur);
      if (nb === to) {
        const path = [];
        let p = to;
        while (p !== from) { path.unshift(p); p = prev.get(p); }
        return path;
      }
      queue.push(nb);
    }
  }
  return null;
}

function neighborsOf(id) {
  const out = new Set(LAND_ADJ[id] || []);
  for (const n of SEA_ADJ[id] || []) out.add(n);
  return out;
}

export function armyAt(game, countyId, realmId = null) {
  return game.armies.filter(a => a.countyId === countyId && (!realmId || a.realmId === realmId));
}

export function armyStrength(a) {
  return Math.round(a.troops * (0.55 + (a.morale || 60) / 190));
}

export function mergeArmies(game, armyId, intoId) {
  const a = game.armies.find(x => x.id === armyId);
  const b = game.armies.find(x => x.id === intoId);
  if (!a || !b || a.realmId !== b.realmId || a.countyId !== b.countyId) return { ok: false, msg: 'Armies must be in the same county.' };
  b.troops += a.troops;
  b.morale = Math.round(((b.morale || 70) * 2 + (a.morale || 70)) / 3);
  game.armies.splice(game.armies.indexOf(a), 1);
  game.uiDirty = true;
  return { ok: true };
}

// ---------- Council ----------
export function councilTaskInfo(game, realm, seat) {
  const task = realm.councilTasks?.[seat];
  if (!task) return null;
  const def = COUNCIL_TASKS[task.taskId];
  if (!def) return null;
  const total = Math.max(1, task.endsAbs - task.startAbs);
  const left = Math.max(0, task.endsAbs - game.dateAbs);
  return { ...task, def, progress: clamp(1 - left / total, 0, 1), daysLeft: left };
}

export function startCouncilTask(game, realmId, seat, taskId, targetId = null) {
  const realm = game.realms[realmId];
  const def = COUNCIL_TASKS[taskId];
  if (!realm || !def) return { ok: false, msg: 'Unknown task.' };
  if (!realm.council?.[seat]) return { ok: false, msg: 'No councillor holds that seat.' };
  if (realm.councilTasks?.[seat]) return { ok: false, msg: 'That councillor is already busy.' };
  const taskDef = COUNCIL_TASKS[taskId];
  if (taskDef.seat !== seat) return { ok: false, msg: 'That task belongs to another council seat.' };
  if ((realm.gold || 0) < (taskDef.cost || 0)) return { ok: false, msg: `You need ${taskDef.cost} gold.` };
  if (taskDef.needsTarget) {
    if (targetId == null) return { ok: false, msg: 'Choose a target.' };
    if (taskDef.needsTarget === 'county' || taskDef.needsTarget === 'demesneCounty') {
      const c = game.counties[targetId];
      if (!c) return { ok: false, msg: 'Invalid county.' };
      if (taskDef.needsTarget === 'demesneCounty' && c.holderId !== realm.rulerId) return { ok: false, msg: 'You may only develop your own demesne.' };
    }
    if (taskDef.needsTarget === 'realm' && !game.realms[targetId]) return { ok: false, msg: 'Invalid realm.' };
    if (taskDef.needsTarget === 'character' && !game.chars[targetId]) return { ok: false, msg: 'Invalid character.' };
  }
  changeGold(game, realmId, -(taskDef.cost || 0));
  realm.councilTasks = realm.councilTasks || {};
  realm.councilTasks[seat] = {
    taskId, seat, targetId,
    startAbs: game.dateAbs,
    endsAbs: game.dateAbs + (taskDef.days || 90)
  };
  if (isPlayerRealm(game, realmId)) {
    notify(game, 'The Council Acts', `${COUNCIL_SEATS.find(s => s.id === seat)?.name || seat} begins: ${taskDef.name}.`, taskDef.icon, { type: 'council' });
    chronicle(game, `${dateStr(game)} — Council task begun: ${taskDef.name}.`, taskDef.icon);
  }
  game.uiDirty = true;
  return { ok: true };
}

export function cancelCouncilTask(game, realmId, seat) {
  const realm = game.realms[realmId];
  if (!realm?.councilTasks?.[seat]) return { ok: false };
  delete realm.councilTasks[seat];
  game.uiDirty = true;
  return { ok: true };
}

function completeCouncilTasks(game, realm) {
  for (const [seat, task] of Object.entries(realm.councilTasks || {})) {
    if (game.dateAbs < task.endsAbs) continue;
    completeCouncilTask(game, realm, seat, task);
    delete realm.councilTasks[seat];
  }
}

function completeCouncilTask(game, realm, seat, task) {
  const def = COUNCIL_TASKS[task.taskId];
  if (!def) return;
  const councilorChar = realm.council?.[seat] ? game.chars[realm.council[seat]] : null;
  const skill = councilorChar ? effectiveStat(game, councilorChar, def.seat === 'marshal' ? 'mar' : def.seat === 'chancellor' ? 'dip' : def.seat === 'steward' ? 'stew' : def.seat === 'spymaster' ? 'int' : 'lea') : 6;
  const isPlayer = realm.id === game.playerRealmId;
  realm.tasksCompleted = (realm.tasksCompleted || 0) + 1;
  let msg = `${def.name} is complete.`;
  const p = game.chars[realm.rulerId];

  switch (task.taskId) {
    case 'fabricate_claim': {
      const c = game.counties[task.targetId];
      if (c && chance(game, 0.35 + skill * 0.035)) {
        addClaim(game, p?.id || realm.rulerId, c.id);
        msg = `Your chancellor has forged a claim on ${c.name}.`;
      } else msg = 'The chancellor\'s forgeries were discovered. No claim was gained.';
      break;
    }
    case 'improve_relations': {
      const other = game.realms[task.targetId];
      if (other) {
        other.opinion = clamp((other.opinion || 0) + 12 + skill, -100, 100);
        msg = `Envoys to ${other.short || other.name} have improved relations. (+${12 + skill} opinion)`;
        if (other.opinion > 55 && !(realm.allies || []).includes(other.id)) {
          realm.allies = [...new Set([...(realm.allies || []), other.id])];
          other.allies = [...new Set([...(other.allies || []), realm.id])];
          msg += ' An alliance has been sealed!';
        }
      }
      break;
    }
    case 'domestic_affairs': {
      for (const id of realm.countyIds) { const c = game.counties[id]; if (c) c.control = clamp(c.control + 5, 0, 100); }
      msg = 'Your chancellor has settled disputes across the realm. (+5 control)';
      break;
    }
    case 'train_troops': {
      realm.levyBonus = (realm.levyBonus || 0) + 0.16;
      realm.levyBonusUntil = game.dateAbs + 365 * 3;
      msg = 'Your levies are drilled and ready. (+16% levy for 3 years)';
      break;
    }
    case 'suppress_revolts': {
      for (const id of realm.countyIds) { const c = game.counties[id]; if (c) { c.control = clamp(c.control + 7, 0, 100); c.revolt = Math.max(0, (c.revolt || 0) - 20); } }
      realm.tyranny = Math.max(0, (realm.tyranny || 0) - 1);
      msg = 'The marshal has broken up the bands of malcontents. (+7 control)';
      break;
    }
    case 'organize_army': {
      realm.armyBonus = (realm.armyBonus || 0) + 0.12;
      realm.armyBonusUntil = game.dateAbs + 365 * 2;
      msg = 'The army is reorganised and supplied. (+12% battle strength for 2 years)';
      break;
    }
    case 'collect_taxes': {
      const gain = 18 + skill * 2;
      changeGold(game, realm.id, gain);
      for (const v of vassalsOf(game, realm.id)) addOpinionMod(game, v, -2, 'Heavy taxes', 24);
      msg = `The steward has squeezed ${gain} gold from the realm.`;
      break;
    }
    case 'develop_county': {
      const c = game.counties[task.targetId];
      if (c) { c.dev += 1; c.prosperity = Math.min(60, (c.prosperity || 0) + 5); msg = `${c.name} has grown and prospered. (+1 development)`; }
      break;
    }
    case 'promote_culture': {
      const c = game.counties[task.targetId];
      if (c && chance(game, 0.2 + skill * 0.035)) { c.culture = realm.culture; msg = `${c.name} has embraced ${CULTURES[realm.culture]?.name || realm.culture} ways.`; }
      else if (c) msg = `The people of ${c.name} cling to their old customs.`;
      break;
    }
    case 'discover_secrets': {
      if (chance(game, 0.5 + skill * 0.02)) {
        const gain = 15 + randInt(game, 0, 25);
        changeGold(game, realm.id, gain);
        msg = `Your spymaster has uncovered a plot and seized ${gain} gold from the conspirators.`;
      } else {
        const target = game.counties[randInt(game, 0, game.counties.length - 1)];
        addClaim(game, p?.id || realm.rulerId, target.id);
        msg = `A stolen letter reveals a claim on ${target.name}.`;
      }
      break;
    }
    case 'scheme': {
      const target = game.chars[task.targetId];
      if (!target || !target.alive) { msg = 'The scheme came to nothing.'; break; }
      if (chance(game, 0.3 + skill * 0.035)) {
        target.health = Math.max(0, target.health - 25);
        if (!target.traits?.includes('wounded')) target.traits = [...(target.traits || []), 'wounded'].slice(0, 6);
        msg = `Your spymaster\'s knife found ${target.name}. They are wounded and humiliated.`;
        if (target.health <= 0) {
          killCharacter(game, target, 'a knife in the dark');
          msg = `${target.name} is dead. The court whispers of murder.`;
          realm.tyranny = (realm.tyranny || 0) + 3;
        }
      } else {
        target.opinion = clamp((target.opinion || 0) - 20, -100, 100);
        msg = `The plot against ${target.name} failed. They know someone in your court is scheming.`;
      }
      break;
    }
    case 'counter_schemes': {
      realm.schemeShieldUntil = game.dateAbs + 365;
      msg = 'Your spymaster has swept the court for plots. The shadows are quieter.';
      break;
    }
    case 'convert_county': {
      const c = game.counties[task.targetId];
      if (c && chance(game, 0.3 + skill * 0.035)) { c.religion = realm.religion; msg = `${c.name} has returned to the true faith.`; }
      else if (c) msg = `The people of ${c.name} rejected your missionaries.`;
      break;
    }
    case 'improve_religion': {
      const gain = 18 + skill;
      changePiety(game, realm.id, gain);
      msg = `The faith flourishes. (+${gain} piety)`;
      break;
    }
    case 'legitimize': {
      realm.legitimacy = clamp((realm.legitimacy || 80) + 8, 0, 100);
      const heir = realm.heirId ? game.chars[realm.heirId] : null;
      if (heir) { heir.traits = (heir.traits || []).filter(t => t !== 'bastard'); addOpinionMod(game, heir, 8, 'Legitimized'); }
      msg = 'The Church has blessed your heir. The succession is stronger.';
      break;
    }
    default: break;
  }
  realm.lastTaskResult = { text: msg, abs: game.dateAbs, seat };
  if (isPlayer) {
    notify(game, def.name, msg, def.icon, { type: 'council' });
    chronicle(game, `${dateStr(game)} — ${def.name}: ${msg}`, def.icon);
  }
}

export function setCouncilor(game, realmId, seat, charId) {
  const realm = game.realms[realmId];
  const ch = game.chars[charId];
  if (!realm || !ch || !ch.alive) return { ok: false, msg: 'Invalid councillor.' };
  const old = realm.council?.[seat] ? game.chars[realm.council[seat]] : null;
  if (old && old.id !== charId) old.councilSeat = null;
  realm.council = realm.council || {};
  realm.council[seat] = charId;
  ch.councilSeat = seat;
  ch.courtRealmId = realm.id;
  if (!realm.court.includes(charId)) realm.court.push(charId);
  if (realm.councilTasks?.[seat]) delete realm.councilTasks[seat];
  game.uiDirty = true;
  return { ok: true };
}

export function councilCandidates(game, realmId) {
  const realm = game.realms[realmId];
  if (!realm) return [];
  return (realm.court || []).map(id => game.chars[id]).filter(c => c && c.alive && c.id !== realm.rulerId)
    .sort((a, b) => (b.stats?.dip + b.stats?.mar + b.stats?.stew + b.stats?.int + b.stats?.lea) - (a.stats?.dip + a.stats?.mar + a.stats?.stew + a.stats?.int + a.stats?.lea));
}

// ---------- Laws and buildings ----------
export function setLaw(game, realmId, lawId, value) {
  const realm = game.realms[realmId];
  const law = LAWS[lawId];
  if (!realm || !law) return { ok: false, msg: 'Unknown law.' };
  if (value < 0 || value >= law.values.length) return { ok: false, msg: 'Invalid value.' };
  if (realm.laws[lawId] === value) return { ok: false, msg: 'That law is already in force.' };
  const cost = law.costs?.[value] || 0;
  if ((realm.prestige || 0) < cost) return { ok: false, msg: `You need ${cost} prestige for that reform.` };
  changePrestige(game, realmId, -cost);
  realm.laws[lawId] = value;
  for (const v of vassalsOf(game, realmId)) {
    const dir = lawId === 'crownAuthority' || lawId === 'taxLaw' || lawId === 'levyLaw' ? (value > (value - 1) ? -4 : 4) : (lawId === 'councilPower' ? 5 : 0);
    if (dir) addOpinionMod(game, v, dir, `Law: ${law.name}`, 36);
  }
  realm.monthlyIncome = realmIncome(game, realm).total;
  realm.monthlyExpense = realmExpense(game, realm).total;
  if (isPlayerRealm(game, realmId)) {
    notify(game, 'Law Reformed', `${law.name} is now ${law.values[value]}.`, 'scroll', { type: 'realm' });
    chronicle(game, `${dateStr(game)} — ${law.name} set to ${law.values[value]}.`, 'scroll');
  }
  game.uiDirty = true;
  return { ok: true };
}

export function buildBuilding(game, realmId, countyId, type) {
  const realm = game.realms[realmId];
  const c = game.counties[countyId];
  const b = BUILDINGS[type];
  if (!realm || !c || !b) return { ok: false, msg: 'Invalid building.' };
  if (c.holderId !== realm.rulerId) return { ok: false, msg: 'You can only build in your own demesne.' };
  if (c.occupiedBy) return { ok: false, msg: 'The county is occupied.' };
  const level = c.buildings?.[type] || 0;
  if (level >= 3) return { ok: false, msg: `${b.name} is already fully built.` };
  const cost = b.baseCost * (level + 1);
  if ((realm.gold || 0) < cost) return { ok: false, msg: `You need ${cost} gold.` };
  changeGold(game, realmId, -cost);
  c.buildings[type] = level + 1;
  if (type === 'city') c.dev += 1;
  if (type === 'church') c.control = clamp(c.control + 2, 0, 100);
  if (isPlayerRealm(game, realmId)) {
    notify(game, 'Construction Complete', `${b.name} raised in ${c.name}.`, b.icon, { type: 'realm', countyId });
    chronicle(game, `${dateStr(game)} — ${b.name} built in ${c.name}.`, b.icon);
  }
  realm.monthlyIncome = realmIncome(game, realm).total;
  game.uiDirty = true;
  game.mapDirty = true;
  return { ok: true };
}

// ---------- Grants, marriages, titles, legacies ----------
export function grantCountyTo(game, countyId, charId) {
  const c = game.counties[countyId];
  const ch = game.chars[charId];
  const realm = playerRealm(game);
  if (!c || !ch || !realm) return { ok: false, msg: 'Invalid grant.' };
  if (c.realmId !== realm.id || c.holderId !== realm.rulerId) return { ok: false, msg: 'You do not hold that county.' };
  if (!ch.alive) return { ok: false, msg: 'The dead cannot hold land.' };
  grantCounty(game, countyId, charId, true);
  ch.courtRealmId = realm.id;
  ch.realmId = realm.id;
  if (!realm.court.includes(charId)) realm.court.push(charId);
  addOpinionMod(game, ch, 25, 'Granted a county', 120);
  updateCountyOwnership(game);
  notify(game, 'County Granted', `${c.name} is granted to ${ch.name} ${ch.dynasty}.`, 'scroll', { type: 'realm', countyId });
  chronicle(game, `${dateStr(game)} — ${c.name} granted to ${ch.name} ${ch.dynasty}.`, 'scroll');
  game.uiDirty = true;
  return { ok: true };
}

export function grantCandidates(game) {
  const realm = playerRealm(game);
  if (!realm) return [];
  const seen = new Set();
  const list = [];
  for (const id of realm.court) {
    const c = game.chars[id];
    if (!c || !c.alive || c.id === realm.rulerId || seen.has(c.id)) continue;
    if (c.titles?.length) continue;
    seen.add(c.id);
    list.push(c);
  }
  return list.sort((a, b) => (b.stats?.dip || 0) + (b.stats?.stew || 0) - (a.stats?.dip || 0) - (a.stats?.stew || 0)).slice(0, 20);
}

export function marriageCandidates(game, realmId = game.playerRealmId) {
  const realm = game.realms[realmId];
  if (!realm) return [];
  const p = game.chars[realm.rulerId];
  if (!p || p.spouseId) return [];
  const list = [];
  const ownCourt = (realm.court || []).map(id => game.chars[id]).filter(c => c && c.alive && !c.spouseId && c.id !== p.id && isAdult(game, c) && c.gender !== p.gender);
  for (const c of ownCourt.slice(0, 6)) list.push({ charId: c.id, local: true });
  ensureMarriageOffers(game);
  if (!game.marriageOffers[realmId] || game.marriageOffers[realmId].length < 3) refreshMarriageOffers(game, realmId);
  for (const id of game.marriageOffers[realmId] || []) {
    const c = game.chars[id];
    if (c && c.alive && !c.spouseId && isAdult(game, c) && c.gender !== p.gender) list.push({ charId: c.id, local: false });
  }
  return list;
}

export function refreshMarriageOffers(game, realmId = game.playerRealmId) {
  ensureMarriageOffers(game);
  const realm = game.realms[realmId];
  if (!realm) return;
  const p = game.chars[realm.rulerId];
  if (!p || p.spouseId) return;
  const ids = [];
  const neighbors = realmNeighborIds(game, realmId);
  const pool = neighbors.length ? neighbors : Object.keys(game.realms).filter(id => id !== realmId);
  for (let i = 0; i < 5 && pool.length; i++) {
    const other = game.realms[pick(game, pool)];
    if (!other) continue;
    const targetGender = p.gender === 'm' ? 'f' : 'm';
    const poolNames = NAME_POOLS[other.culture] || NAME_POOLS.english;
    const ch = createCharacter(game, {
      name: pick(game, targetGender === 'm' ? poolNames.m : poolNames.f),
      dynasty: pick(game, poolNames.houses),
      gender: targetGender, culture: other.culture, religion: other.religion,
      age: clamp((game.date.y - p.birthYear) + randInt(game, -8, 8), 16, 38),
      realmId: other.id, courtRealmId: other.id,
      stats: {
        dip: randInt(game, 4, 15), mar: randInt(game, 2, 12), stew: randInt(game, 3, 14),
        int: randInt(game, 3, 14), lea: randInt(game, 3, 14), pro: randInt(game, 3, 13)
      },
      traits: ['beautiful', 'diplomat', 'kind', 'proud', 'patient', 'shrewd'].filter(() => chance(game, 0.16)).slice(0, 2)
    });
    ch.foreignRealmId = other.id;
    other.court.push(ch.id);
    ids.push(ch.id);
  }
  game.marriageOffers[realmId] = ids;
}

export function arrangeMarriage(game, charId) {
  const realm = playerRealm(game);
  const p = player(game);
  const c = game.chars[charId];
  if (!realm || !p || !c) return { ok: false, msg: 'Invalid match.' };
  if (p.spouseId) return { ok: false, msg: 'You are already married.' };
  if (!c.alive || c.spouseId) return { ok: false, msg: 'That match is no longer available.' };
  if ((realm.prestige || 0) < 15) return { ok: false, msg: 'You need 15 prestige for the wedding.' };
  changePrestige(game, realm.id, -15);
  marry(game, p, c);
  c.realmId = realm.id;
  c.courtRealmId = realm.id;
  if (!realm.court.includes(c.id)) realm.court.push(c.id);
  if (c.foreignRealmId && game.realms[c.foreignRealmId]) {
    const other = game.realms[c.foreignRealmId];
    other.opinion = clamp((other.opinion || 0) + 20, -100, 100);
    other.court = other.court.filter(id => id !== c.id);
    if (!(realm.allies || []).includes(other.id) && (other.opinion || 0) > 20) {
      realm.allies = [...new Set([...(realm.allies || []), other.id])];
      other.allies = [...new Set([...(other.allies || []), realm.id])];
      notify(game, 'Alliance Sealed', `Your marriage to ${c.name} binds ${realm.short} and ${other.short} together.`, 'rings', { type: 'diplomacy' });
    }
  }
  if (!realm.heirId) { try { realm.heirId = chooseHeir(game, realm); } catch {} }
  notify(game, 'A Wedding', `${p.name} weds ${c.name} ${c.dynasty}. The realm celebrates.`, 'rings', { type: 'dynasty', charId: c.id });
  chronicle(game, `${dateStr(game)} — ${p.name} marries ${c.name} ${c.dynasty}.`, 'rings');
  game.uiDirty = true;
  return { ok: true };
}

export function titleCandidates(game) {
  const realm = playerRealm(game);
  if (!realm) return [];
  const p = player(game);
  const out = [];
  for (const t of Object.values(game.titles)) {
    if (!t || t.holderId || !['duchy', 'kingdom', 'empire'].includes(t.type)) continue;
    const req = titleCreationRequirement(game, t);
    const counties = titleCounties(game, t);
    let held = 0;
    for (const cid of counties) if (game.counties[cid]?.realmId === realm.id) held++;
    out.push({ title: t, held, total: counties.length, need: Math.ceil(counties.length / 2), ...req, heldNow: held });
  }
  return out.sort((a, b) => (b.heldNow / Math.max(1, b.total)) - (a.heldNow / Math.max(1, a.total))).slice(0, 30);
}

export function createTitle(game, titleId) {
  const realm = playerRealm(game);
  const p = player(game);
  const t = game.titles[titleId];
  if (!realm || !p || !t) return { ok: false, msg: 'Unknown title.' };
  if (t.holderId) return { ok: false, msg: 'That title is already held.' };
  const req = titleCreationRequirement(game, t);
  if (req.held < req.need) return { ok: false, msg: `You hold only ${req.held} of ${req.total} counties; ${req.need} are needed.` };
  if ((realm.gold || 0) < req.gold) return { ok: false, msg: `You need ${req.gold} gold.` };
  if ((realm.prestige || 0) < req.prestige) return { ok: false, msg: `You need ${req.prestige} prestige.` };
  changeGold(game, realm.id, -req.gold);
  changePrestige(game, realm.id, -req.prestige);
  t.holderId = p.id;
  t.realmId = realm.id;
  if (!p.titles.some(x => x.id === t.id)) p.titles.push({ type: t.type, id: t.id });
  if (!realm.primaryTitleId || (t.type === 'kingdom' && game.titles[realm.primaryTitleId]?.type === 'duchy')) realm.primaryTitleId = t.id;
  realm.legitimacy = clamp((realm.legitimacy || 80) + 5, 0, 100);
  game.stats.titlesCreated = (game.stats.titlesCreated || 0) + 1;
  notify(game, 'A Title Proclaimed', `${titleDisplay(game, t)} is now yours by right.`, 'crown', { type: 'success' });
  chronicle(game, `${dateStr(game)} — ${p.name} creates ${titleDisplay(game, t)}.`, 'crown');
  game.uiDirty = true;
  return { ok: true };
}

export function buyLegacy(game, key) {
  const legacies = game.dynasty.legacies;
  if (!(key in legacies)) return { ok: false, msg: 'Unknown legacy.' };
  const level = legacies[key] || 0;
  if (level >= 5) return { ok: false, msg: 'That legacy is complete.' };
  const cost = 100 + level * 100;
  if ((game.dynasty.renown || 0) < cost) return { ok: false, msg: `You need ${cost} renown.` };
  game.dynasty.renown -= cost;
  legacies[key] = level + 1;
  const p = player(game);
  if (key === 'war' && p) p.stats.mar = Math.min(20, p.stats.mar + 1);
  if (key === 'guile' && p) p.stats.int = Math.min(20, p.stats.int + 1);
  if (key === 'learning' && p) p.stats.lea = Math.min(20, p.stats.lea + 1);
  notify(game, 'Dynasty Legacy', `Your house embraces a new ${key} legacy.`, 'laurel', { type: 'dynasty' });
  chronicle(game, `${dateStr(game)} — A new ${key} legacy is embraced by the dynasty.`, 'laurel');
  game.uiDirty = true;
  return { ok: true };
}

export function nameHeir(game, charId) {
  const realm = playerRealm(game);
  const ch = game.chars[charId];
  if (!realm || !ch || !ch.alive) return { ok: false, msg: 'Invalid heir.' };
  setHeir(game, realm, charId);
  notify(game, 'Heir Named', `${ch.name} ${ch.dynasty} is proclaimed your heir.`, 'crown', { type: 'dynasty' });
  game.uiDirty = true;
  return { ok: true };
}

// ---------- AI ----------
function realmNeighborIds(game, realmId) {
  const realm = game.realms[realmId];
  if (!realm) return [];
  const ids = new Set();
  for (const cid of realm.countyIds) {
    for (const nb of neighborsOf(cid)) {
      const r = game.counties[nb]?.realmId;
      if (r && r !== realmId) ids.add(r);
    }
  }
  return [...ids];
}

function aiMonthly(game, realm) {
  const ruler = game.chars[realm.rulerId];
  if (!ruler || !ruler.alive) return;

  // Raise an army when at war.
  const wars = currentWarsOf(game, realm.id);
  realm.atWar = wars.length > 0;
  if (wars.length) {
    const standing = realmStandingArmy(game, realm.id);
    if (standing < 50 && availableLevy(game, realm.id) > 100 && !game.counties[realm.capitalId].occupiedBy) {
      raiseArmy(game, realm.id, realm.capitalId, Math.round(availableLevy(game, realm.id) * 0.7));
    }
    aiMoveArmies(game, realm);
  } else if (game.armies.some(a => a.realmId === realm.id) && chance(game, 0.03)) {
    const a = game.armies.find(x => x.realmId === realm.id);
    if (a && a.troops < 150) disbandArmy(game, a.id);
  }

  // Build and administer.
  if (realm.gold > 160 && chance(game, 0.18)) {
    const cap = game.counties[realm.capitalId];
    if (cap && cap.holderId === realm.rulerId && !cap.occupiedBy) {
      const types = Object.keys(BUILDINGS).filter(t => (cap.buildings[t] || 0) < 3);
      if (types.length) buildBuilding(game, realm.id, cap.id, pick(game, types));
    }
  }
  if (realm.gold > 90 && chance(game, 0.08)) {
    const emptySeat = COUNCIL_SEATS.find(s => !realm.council[s.id]);
    if (emptySeat) {
      const cand = councilCandidates(game, realm.id).find(c => !Object.values(realm.council).includes(c.id));
      if (cand) setCouncilor(game, realm.id, emptySeat.id, cand.id);
    }
    const seat = COUNCIL_SEATS.find(s => realm.council[s.id] && !realm.councilTasks[s.id]);
    if (seat) {
      const tasks = Object.values(COUNCIL_TASKS).filter(t => t.seat === seat.id && (!t.needsTarget || t.needsTarget === 'county'));
      if (tasks.length) {
        const task = pick(game, tasks);
        let target = null;
        if (task.needsTarget === 'county') target = pick(game, realm.countyIds);
        if (!task.needsTarget || target != null) startCouncilTask(game, realm.id, seat.id, Object.keys(COUNCIL_TASKS).find(k => COUNCIL_TASKS[k] === task), target);
      }
    }
  }

  // Marriage for unmarried rulers.
  if (!ruler.spouseId && isAdult(game, ruler) && chance(game, 0.03)) {
    const pool = NAME_POOLS[realm.culture] || NAME_POOLS.english;
    const sp = createCharacter(game, {
      gender: ruler.gender === 'm' ? 'f' : 'm', age: clamp(ageOf(game, ruler) + randInt(game, -6, 6), 16, 40),
      culture: realm.culture, religion: realm.religion, realmId: realm.id, courtRealmId: realm.id,
      dynasty: pick(game, pool.houses)
    });
    marry(game, ruler, sp);
    realm.court.push(sp.id);
  }

  // War declarations.
  if (!wars.length && game.wars.filter(w => w.active).length < 12 && chance(game, aiAggression(realm, ruler))) {
    aiTryDeclareWar(game, realm);
  }
}

function aiAggression(realm, ruler) {
  const trait = realm.aiTrait;
  let p = { bold: 0.022, scheming: 0.017, greedy: 0.014, cruel: 0.019, honourable: 0.004, cautious: 0.005, patient: 0.008, pious: 0.012 }[trait] ?? 0.009;
  if (ruler.traits?.includes('ambitious')) p *= 1.5;
  if (ruler.traits?.includes('content')) p *= 0.6;
  if (realm.legitimacy < 55) p *= 0.5;
  return p;
}

function aiTryDeclareWar(game, realm) {
  const neighbors = realmNeighborIds(game, realm.id);
  const candidates = neighbors.map(id => game.realms[id]).filter(r => r && r.id !== game.playerRealmId
    && (r.opinion || 0) > -55
    && !(realm.truces?.[r.id] > game.dateAbs)
    && !warBetween(game, realm.id, r.id)
    && !(realm.allies || []).includes(r.id));
  if (!candidates.length) return;
  const ruler = game.chars[realm.rulerId];
  const myLevy = realmMaxLevy(game, realm);
  const targets = candidates.filter(r => realmMaxLevy(game, r) < myLevy * 1.35);
  if (!targets.length) return;
  const target = pick(game, targets);
  const border = target.countyIds.find(cid => realm.countyIds.some(own => neighborsOf(own).has(cid)));
  if (border == null) return;
  const differentFaith = religionInfo(realm.religion).group !== religionInfo(target.religion).group;
  let cb = differentFaith && realm.religion !== 'pagan' ? 'holy_war' : 'conquest';
  if (realm.prestige < (CASUS_BELLI[cb]?.prestige || 0)) cb = 'conquest';
  if ((realm.prestige || 0) < 150 && cb === 'conquest') return;
  declareWar(game, realm.id, target.id, cb, border);
}

function aiMoveArmies(game, realm) {
  const wars = currentWarsOf(game, realm.id);
  if (!wars.length) return;
  for (const a of game.armies.filter(x => x.realmId === realm.id)) {
    if (a.path?.length) continue;
    if (a.siege > 0 && a.siege < 100) continue;
    const war = wars.find(w => (w.attacker === realm.id || w.attackerAllies?.includes(realm.id)) ? true : (w.defender === realm.id || w.defenderAllies?.includes(realm.id)));
    if (!war) continue;
    const enemyId = war.attacker === realm.id || war.attackerAllies?.includes(realm.id) ? war.defender : war.attacker;
    const enemy = game.realms[enemyId];
    if (!enemy) continue;
    const c = game.counties[a.countyId];
    const targetCounty = war.targetCountyId != null && game.counties[war.targetCountyId]?.realmId === enemyId ? game.counties[war.targetCountyId] : game.counties[enemy.capitalId];
    if (!targetCounty) continue;
    if (a.countyId === targetCounty.id) continue;
    const path = findPath(game, a.countyId, targetCounty.id);
    if (path) { a.path = path; a.targetCountyId = targetCounty.id; a.progress = 0; }
  }
}

// ---------- Events ----------
function monthlyEvents(game) {
  if (game.pendingEvent || game.gameOver) return;
  const abs = game.dateAbs || 0;
  if (abs - (game.lastEventAbs || 0) < 22) return;
  if (!chance(game, 0.34)) return;
  const ev = pickEvent(game);
  if (!ev) return;
  game.pendingEvent = createEventInstance(game, ev);
  game.paused = true;
  game._pausedByEvent = true;
}

export function resolvePendingEvent(game, optionIndex) {
  if (!game.pendingEvent) return null;
  const result = resolveEvent(game, game.pendingEvent, optionIndex);
  game.paused = false;
  game._pausedByEvent = false;
  game.lastEventAbs = game.dateAbs;
  return result;
}

export function dismissPendingEvent(game) {
  if (!game.pendingEvent) return;
  game.eventHistory = game.eventHistory || {};
  game.eventHistory[game.pendingEvent.eventId] = (game.eventHistory[game.pendingEvent.eventId] || 0) + 1;
  game.pendingEvent = null;
  game.paused = false;
  game._pausedByEvent = false;
  game.lastEventAbs = game.dateAbs;
}

// ---------- Info helpers ----------
export function realmRelation(game, realmId) {
  const realm = game.realms[realmId];
  if (!realm) return 0;
  if (realmId === game.playerRealmId) return 100;
  let op = realm.opinion || 0;
  if (realm.allies?.includes(game.playerRealmId)) op += 30;
  if (warBetween(game, realmId, game.playerRealmId)) op -= 60;
  if (realm.truces?.[game.playerRealmId] > game.dateAbs) op += 5;
  return clamp(Math.round(op), -100, 100);
}

export function relationLabel(v) {
  if (v >= 75) return 'Devoted';
  if (v >= 45) return 'Friendly';
  if (v >= 15) return 'Cordial';
  if (v > -15) return 'Neutral';
  if (v > -45) return 'Cold';
  if (v > -75) return 'Hostile';
  return 'Nemesis';
}

export function canRaiseArmy(game) {
  return availableLevy(game, game.playerRealmId) >= 50;
}

export function realmSummary(game, realmId = game.playerRealmId) {
  const realm = game.realms[realmId];
  if (!realm) return null;
  const income = realmIncome(game, realm);
  const expense = realmExpense(game, realm);
  return {
    income, expense, net: income.total - expense.total,
    levy: realmMaxLevy(game, realm), standing: realmStandingArmy(game, realmId),
    control: realmAverageControl(game, realm),
    counties: realm.countyIds.length
  };
}

export function recentNotifications(game, limit = 12) {
  return (game.notifications || []).slice(0, limit);
}

export function unreadCount(game) {
  return (game.notifications || []).filter(n => !n.read).length;
}

export function markNotificationsRead(game) {
  for (const n of game.notifications || []) n.read = true;
  game.uiDirty = true;
}

export function isPaused(game) { return !!game.paused || !!game.pendingEvent || !!game.gameOver; }

export function togglePause(game) {
  if (game.gameOver || game.pendingEvent) return;
  game.paused = !game.paused;
  game.uiDirty = true;
}

// Export for UI convenience.
export { COUNCIL_TASKS, CASUS_BELLI, LAWS, BUILDINGS, COUNCIL_SEATS };
