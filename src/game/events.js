// Random events for the realm. Each event offers choices with real consequences.
import {
  addClaim, addLog, addNotification, addOpinionMod, chance, changeGold, changePiety,
  changePrestige, createCharacter, effectiveStat, makeCourtier, pick, player,
  playerRealm, randInt, realmMaxLevy, realmVassals
} from './state.js';

const pr = game => playerRealm(game);
const pc = game => player(game);

function vassalOpinion(game, value, label) {
  const realm = pr(game);
  if (!realm) return;
  for (const v of realmVassals(game, realm.id)) addOpinionMod(game, v, value, label, 48);
}

function foreignOpinion(game, realmId, value, label) {
  const realm = game.realms[realmId];
  if (!realm) return;
  realm.opinion = Math.max(-100, Math.min(100, (realm.opinion || 0) + value));
  realm.opinionMods = realm.opinionMods || [];
  realm.opinionMods.push({ value, label, expires: (game.dateAbs || 0) + 48 * 30 });
}

function allCounties(game) {
  const realm = pr(game);
  return realm ? realm.countyIds.map(id => game.counties[id]) : [];
}

function weakestCounty(game) {
  const list = allCounties(game).slice().sort((a, b) => a.control - b.control);
  return list[0] || null;
}

function bestCounty(game) {
  const list = allCounties(game).slice().sort((a, b) => b.dev - a.dev);
  return list[0] || null;
}

function addDev(game, county, amount) {
  if (!county) return;
  county.dev = Math.max(1, (county.dev || 1) + amount);
  county.prosperity = Math.max(0, (county.prosperity || 0) + 3);
}

function adjustControl(game, amount) {
  for (const c of allCounties(game)) c.control = Math.max(0, Math.min(100, c.control + amount));
}

function spawnBand(game, troops) {
  const realm = pr(game);
  if (!realm) return null;
  const county = game.counties[realm.capitalId];
  const army = {
    id: 'a' + (game.nextArmyId++), realmId: realm.id, countyId: county.id,
    troops, morale: 95, maxMorale: 100, leaderId: realm.rulerId,
    name: 'Free Company', siege: 0, path: [], progress: 0, targetCountyId: null,
    mercenary: true, createdAbs: game.dateAbs || 0
  };
  game.armies.push(army);
  return army;
}

function addCourtier(game) {
  const realm = pr(game);
  if (!realm) return null;
  return makeCourtier(game, realm, { statBonus: 4, age: randInt(game, 18, 32) });
}

// Events ---------------------------------------------------------------
export const EVENTS = [
  {
    id: 'good_harvest', icon: 'wheat', title: 'A Bountiful Harvest',
    weight: g => 3,
    condition: g => !pr(g)?.atWar,
    text: g => `The fields of ${pr(g)?.short || 'the realm'} have yielded more than any man can remember. The granaries are full and the peasants sing as they bring in the sheaves. Your steward asks what is to be done with the surplus.`,
    options: [
      { label: 'Tithe the surplus', hint: '+30 gold, vassals grumble', apply: g => { changeGold(g, pr(g).id, 30); vassalOpinion(g, -3, 'Tithed the harvest'); return 'The tithe carts roll into your treasury. (+30 gold)'; } },
      { label: 'Feast the realm', hint: '+Prestige, vassals pleased, -10 gold', apply: g => { changePrestige(g, pr(g).id, 25); changeGold(g, pr(g).id, -10); vassalOpinion(g, 6, 'A generous feast'); return 'Your hall overflows with mead and laughter. Your vassals remember such generosity. (+25 prestige)'; } },
      { label: 'Fill the winter stores', hint: '+Control across the realm', apply: g => { adjustControl(g, 4); return 'Barns are filled against the lean months. Your people feel safer. (+4 control)'; } }
    ]
  },
  {
    id: 'bad_harvest', icon: 'wheat', title: 'The Rain Will Not Cease',
    weight: g => 2.4,
    condition: g => true,
    text: g => `Weeks of rain have beaten the grain into the mud. In ${weakestCounty(g)?.name || 'the villages'} the peasants stare at empty fields, and talk of hunger turns to talk of revolt.`,
    options: [
      { label: 'Buy grain from abroad', hint: '-30 gold, +control', requires: g => pr(g).gold >= 30, apply: g => { changeGold(g, pr(g).id, -30); adjustControl(g, 5); return 'Foreign grain ships arrive in time. The hungry are fed, and the realm holds. (-30 gold)'; } },
      { label: 'Open the royal granaries', hint: '-15 gold, vassals and people grateful', requires: g => pr(g).gold >= 15, apply: g => { changeGold(g, pr(g).id, -15); vassalOpinion(g, 5, 'Opened the granaries'); adjustControl(g, 2); return 'The people bless your name as the granaries open. (-15 gold)'; } },
      { label: 'Let them endure', hint: '-Control, +5 gold in taxes', apply: g => { adjustControl(g, -7); changeGold(g, pr(g).id, 5); return 'The tax collectors still come. So does the resentment. (+5 gold, -7 control)'; } }
    ]
  },
  {
    id: 'merchant_charter', icon: 'coin', title: 'A Merchant of Lucca',
    weight: g => 2,
    condition: g => true,
    text: g => `A wealthy merchant named Bonifacio requests a charter to found a market town in ${bestCounty(g)?.name || 'your lands'}. He promises silver, trade, and the envy of your neighbours.`,
    options: [
      { label: 'Grant the charter', hint: '-60 gold, +Town, +Development', requires: g => pr(g).gold >= 60, apply: g => { const c = bestCounty(g); changeGold(g, pr(g).id, -60); if (c) { c.buildings.city = Math.min(3, (c.buildings.city || 0) + 1); addDev(g, c, 1); } return `A market square rises in ${c?.name || 'your lands'}. Merchants and coin follow. (-60 gold)`; } },
      { label: 'Tax his enterprise', hint: '+35 gold', apply: g => { changeGold(g, pr(g).id, 35); return 'Bonifacio pays handsomely for the privilege of trade. (+35 gold)'; } },
      { label: 'Send him away', hint: '+Prestige among the old nobility', apply: g => { changePrestige(g, pr(g).id, 10); return 'The old lords approve. The merchant goes elsewhere with his silver. (+10 prestige)'; } }
    ]
  },
  {
    id: 'vassal_dispute', icon: 'scales', title: 'A Quarrel Among Lords',
    weight: g => realmVassals(g, pr(g).id).length ? 2.5 : 0,
    condition: g => realmVassals(g, pr(g).id).length > 1,
    text: g => `Two of your vassals have fallen to feuding over a boundary stone, a mill, and a matter of family honour. Both demand your judgement, and both have swords.`,
    options: [
      { label: 'Judge fairly', hint: '+Prestige, small opinion gain', apply: g => { changePrestige(g, pr(g).id, 18); vassalOpinion(g, 3, 'A fair judgement'); return 'You hear both sides and rule with an even hand. (+18 prestige)'; } },
      { label: 'Side with the stronger lord', hint: '+Gold, -Opinion', apply: g => { changeGold(g, pr(g).id, 20); vassalOpinion(g, -4, 'Favoured a rival'); return 'The stronger lord is grateful. The weaker one will not forget. (+20 gold)'; } },
      { label: 'Demand they make peace', hint: '+Control, -Prestige', apply: g => { adjustControl(g, 3); changePrestige(g, pr(g).id, -10); return 'Both lords sheath their swords, though neither thanks you for it. (+3 control)'; } }
    ]
  },
  {
    id: 'papal_legate', icon: 'cross', title: 'A Legate from Rome',
    weight: g => pr(g)?.religion === 'catholic' ? 2.2 : 0,
    condition: g => pr(g)?.religion === 'catholic',
    text: g => `An envoy of the Holy Father arrives with letters sealed in red wax. He speaks of the needs of the Church, the sins of Christendom, and the generosity expected of a Christian prince.`,
    options: [
      { label: 'Donate to the Church', hint: '-25 gold, +30 piety', requires: g => pr(g).gold >= 25, apply: g => { changeGold(g, pr(g).id, -25); changePiety(g, pr(g).id, 30); return 'The legate departs well pleased. Your name is entered in the prayers of Rome. (-25 gold, +30 piety)'; } },
      { label: 'Plead poverty', hint: '+Gold, -15 piety', apply: g => { changeGold(g, pr(g).id, 10); changePiety(g, pr(g).id, -15); return 'The legate smiles thinly and departs. Rome has a long memory. (+10 gold, -15 piety)'; } },
      { label: 'Debate theology', hint: '+Prestige, +Learning flavour', apply: g => { const p = pc(g); changePrestige(g, pr(g).id, 12 + Math.floor(effectiveStat(g, p, 'lea') / 3)); return 'Your learned arguments surprise the legate. Word of your wisdom spreads. (+prestige)'; } }
    ]
  },
  {
    id: 'peasant_unrest', icon: 'people', title: 'Murmurs in the Villages',
    weight: g => 2,
    condition: g => allCounties(g).some(c => c.control < 55),
    text: g => `The people of ${weakestCounty(g)?.name || 'your lands'} have stopped paying the hearth tax. A crowd has gathered before the church, and the priest's appeals for calm are growing hoarse.`,
    options: [
      { label: 'Hear their grievances', hint: '+Control, +Opinion, -10 gold', requires: g => pr(g).gold >= 10, apply: g => { changeGold(g, pr(g).id, -10); adjustControl(g, 8); vassalOpinion(g, 2, 'Heard the people'); return 'You listen, and promise redress. The crowd disperses. (-10 gold)'; } },
      { label: 'Send the marshal', hint: '+Control, +Tyranny', apply: g => { const r = pr(g); r.tyranny = (r.tyranny || 0) + 4; adjustControl(g, 10); vassalOpinion(g, -5, 'Crushed a petition'); return 'The levy disperses the crowd. Order returns, and so does fear. (+10 control, +4 tyranny)'; } },
      { label: 'Ignore it', hint: '-Control, +5 gold', apply: g => { adjustControl(g, -9); changeGold(g, pr(g).id, 5); return 'The unrest festers. The tax still does not come. (+5 gold, -9 control)'; } }
    ]
  },
  {
    id: 'landless_knight', icon: 'sword', title: 'A Knight in Need',
    weight: g => 2,
    condition: g => true,
    text: g => `A scarred knight named ${['Renaud', 'Baldwin', 'Gerold', 'Turstin', 'Hamo'][randInt(g, 0, 4)]} kneels before you. His lands were taken by a treacherous neighbour, and he offers his sword to your household in exchange for bread and a place at your table.`,
    options: [
      { label: 'Take him into your service', hint: '+A skilled courtier', apply: g => { const c = addCourtier(g); if (c) { c.traits = [...new Set([...(c.traits || []), 'brave'])].slice(0, 3); c.stats.mar = Math.max(c.stats.mar, 12); } return `${c?.name || 'The knight'} joins your court, grateful and battle-tested.`; } },
      { label: 'Give him gold and send him on', hint: '-20 gold, +Prestige', requires: g => pr(g).gold >= 20, apply: g => { changeGold(g, pr(g).id, -20); changePrestige(g, pr(g).id, 15); return 'The knight departs with a full purse and speaks well of you. (-20 gold, +15 prestige)'; } },
      { label: 'Refuse', hint: 'No cost', apply: g => { return 'The knight rises, bows stiffly, and leaves without a word.'; } }
    ]
  },
  {
    id: 'sudden_illness', icon: 'health', title: 'A Fever in the Night',
    weight: g => pc(g) && pc(g).health < 85 ? 2.2 : 1.2,
    condition: g => true,
    text: g => `You wake shivering, your brow hot to the touch. The physicians mutter about bad air and worse humours. The court waits anxiously for news.`,
    options: [
      { label: 'Call the physician', hint: '-25 gold, recover health', requires: g => pr(g).gold >= 25, apply: g => { changeGold(g, pr(g).id, -25); const p = pc(g); p.health = Math.min(100, p.health + 10); return 'The physician bleeds you, wraps you in warm cloths, and by morning the fever breaks. (+10 health)'; } },
      { label: 'Pray and rest', hint: '+Piety, small health gain', apply: g => { changePiety(g, pr(g).id, 8); const p = pc(g); p.health = Math.min(100, p.health + 4); return 'You place your fate in God\'s hands. The fever passes slowly. (+8 piety)'; } },
      { label: 'Ignore it and rule', hint: '+Control, -10 health', apply: g => { adjustControl(g, 3); const p = pc(g); p.health = Math.max(5, p.health - 10); return 'You work through the fever. The realm is governed; your body pays the price. (-10 health)'; } }
    ]
  },
  {
    id: 'hunt', icon: 'hunter', title: 'The Royal Hunt',
    weight: g => 1.8,
    condition: g => true,
    text: g => `The stags are fat in the autumn woods. Your companions urge you to ride out, to feel the wind and the thrill of the chase.`,
    options: [
      { label: 'Ride out with the hunt', hint: 'Chance of prestige... or a wound', apply: g => { if (chance(g, 0.7)) { changePrestige(g, pr(g).id, 22); return 'Your spear finds the great stag. The court will speak of it for years. (+22 prestige)'; } const p = pc(g); p.health = Math.max(5, p.health - 12); p.traits = [...new Set([...(p.traits || []), 'wounded'])].slice(0, 5); return 'Your horse stumbles on a root. You are carried home bleeding, but alive. (-12 health, Wounded)'; } },
      { label: 'Remain with your books', hint: '+Learning flavour, +Piety', apply: g => { changePiety(g, pr(g).id, 6); changePrestige(g, pr(g).id, 5); return 'You spend the day with the Scriptures and the ledgers. Quiet progress is still progress. (+6 piety)'; } },
      { label: 'Send your heir in your place', hint: '+Heir prestige', apply: g => { const r = pr(g); const h = r.heirId && g.chars[r.heirId]; if (h) { h.prestige += 20; return `${h.name} returns flushed with triumph. The succession looks stronger for it.`; } changePrestige(g, r.id, 8); return 'The hunt rides without you. The day passes quietly.'; } }
    ]
  },
  {
    id: 'heresy', icon: 'cross', title: 'A Preacher of Strange Doctrine',
    weight: g => 1.7,
    condition: g => true,
    text: g => `A wandering preacher has gathered a following in ${weakestCounty(g)?.name || 'a market town'}, preaching that the Church has grown rich and corrupt. The local priest demands that he be silenced.`,
    options: [
      { label: 'Send the chaplain to debate him', hint: 'Chance to convert county, +Piety', apply: g => { const c = weakestCounty(g); changePiety(g, pr(g).id, 12); if (c && chance(g, 0.55)) { c.religion = pr(g).religion; return `Your chaplain wins the argument. ${c.name} returns to the true faith. (+12 piety)`; } return 'The debate ends in shouting and confusion. At least the Church sees you try. (+12 piety)'; } },
      { label: 'Tolerate the preacher', hint: '+Control, -Piety', apply: g => { adjustControl(g, 4); changePiety(g, pr(g).id, -12); return 'You let the man speak. The people love you for it; the Church does not. (+4 control, -12 piety)'; } },
      { label: 'Burn him at the stake', hint: '+Piety, +Tyranny, -Control', apply: g => { const r = pr(g); r.tyranny += 6; changePiety(g, r.id, 18); adjustControl(g, -6); return 'The smoke rises over the square. The Church praises your zeal. The people do not. (+18 piety, +6 tyranny)'; } }
    ]
  },
  {
    id: 'foreign_envoy', icon: 'handshake', title: 'An Envoy from Afar',
    weight: g => 2,
    condition: g => Object.keys(g.realms).length > 1,
    text: g => { const other = foreignNeighbor(g); return `An envoy arrives from ${other ? other.name : 'a distant court'}, bearing gifts and carefully worded compliments. He seeks your friendship, or at least your neutrality.`; },
    options: [
      { label: 'Receive him warmly', hint: '+Gold, +Relations', apply: g => { const other = foreignNeighbor(g); changeGold(g, pr(g).id, 20); if (other) foreignOpinion(g, other.id, 12, 'Warm reception'); return 'The envoy is feasted and sent home with gifts of his own. (+20 gold)'; } },
      { label: 'Demand tribute', hint: '+40 gold, -Relations', apply: g => { const other = foreignNeighbor(g); changeGold(g, pr(g).id, 40); if (other) foreignOpinion(g, other.id, -18, 'Demanded tribute'); return 'The envoy pays what he must, but his master will remember the insult. (+40 gold)'; } },
      { label: 'Dismiss him', hint: '+Prestige', apply: g => { changePrestige(g, pr(g).id, 8); return 'You grant the envoy a brief audience and a shorter farewell. (+8 prestige)'; } }
    ]
  },
  {
    id: 'marriage_proposal', icon: 'rings', title: 'A Proposal of Marriage',
    weight: g => { const p = pc(g); return p && !p.spouseId ? 3 : 0; },
    condition: g => { const p = pc(g); return p && !p.spouseId; },
    text: g => `A messenger brings a proposal from a neighbouring house. The match would bring prestige, a dowry, and perhaps an ally. Your councillors await your answer.`,
    options: [
      { label: 'Accept the proposal', hint: '+Spouse, +Prestige, +Alliance', apply: g => { const r = pr(g); const other = foreignNeighbor(g); const p = pc(g); if (p) { const sp = createCharacter(g, { age: Math.max(16, (g.date.y - p.birthYear) + randInt(g, -5, 5)), gender: p.gender === 'm' ? 'f' : 'm', culture: p.culture, religion: p.religion, realmId: r.id, courtRealmId: r.id, dynasty: other?.culture ? undefined : undefined }); p.spouseId = sp.id; sp.spouseId = p.id; sp.courtRealmId = r.id; r.court.push(sp.id); changePrestige(g, r.id, 20); if (other) { foreignOpinion(g, other.id, 20, 'Marriage alliance'); r.allies = [...new Set([...(r.allies || []), other.id])]; other.allies = [...new Set([...(other.allies || []), r.id])]; } return `You are wed to ${sp.name} ${sp.dynasty}. The hall is decked with banners, and a new alliance is born.`; } return 'The proposal is accepted.'; } },
      { label: 'Decline politely', hint: '+Prestige, -Relations', apply: g => { const other = foreignNeighbor(g); changePrestige(g, pr(g).id, 5); if (other) foreignOpinion(g, other.id, -8, 'Refused a match'); return 'The messenger bows and withdraws. Some doors close quietly.'; } }
    ]
  },
  {
    id: 'mercenaries', icon: 'banner', title: 'A Company of Wolves',
    weight: g => 1.5,
    condition: g => true,
    text: g => `A captain of mercenaries offers you the service of his company: hardened men, good steel, and no questions asked. His price is steep, but so are the times.`,
    options: [
      { label: 'Hire the company', hint: '-80 gold, +600 troops', requires: g => pr(g).gold >= 80, apply: g => { changeGold(g, pr(g).id, -80); spawnBand(g, 600); return 'Six hundred sellswords march beneath your banner. Their captain smiles. (-80 gold)'; } },
      { label: 'Hire a smaller band', hint: '-35 gold, +250 troops', requires: g => pr(g).gold >= 35, apply: g => { changeGold(g, pr(g).id, -35); spawnBand(g, 250); return 'A smaller band joins your host. Every sword counts. (-35 gold)'; } },
      { label: 'Refuse', hint: '+Prestige among the pious', apply: g => { changePiety(g, pr(g).id, 8); changePrestige(g, pr(g).id, 5); return 'You will not put your trust in men who fight for coin alone. (+8 piety)'; } }
    ]
  },
  {
    id: 'tournament', icon: 'banner', title: 'A Tournament',
    weight: g => 1.8,
    condition: g => true,
    text: g => `A tournament is proclaimed at ${bestCounty(g)?.name || 'your capital'}. Knights from across the land will come to tilt, to boast, and to spend silver in your taverns.`,
    options: [
      { label: 'Host a grand tournament', hint: '-45 gold, +Prestige, vassals pleased', requires: g => pr(g).gold >= 45, apply: g => { changeGold(g, pr(g).id, -45); changePrestige(g, pr(g).id, 40); vassalOpinion(g, 5, 'A grand tournament'); return 'The lists thunder with hooves and lances. Your name is on every lip. (-45 gold, +40 prestige)'; } },
      { label: 'Enter the lists yourself', hint: 'Chance of glory or injury', apply: g => { if (chance(g, 0.62)) { changePrestige(g, pr(g).id, 35); return 'You unhorse three knights and take the prize. The crowd roars your name. (+35 prestige)'; } const p = pc(g); p.health = Math.max(5, p.health - 15); p.traits = [...new Set([...(p.traits || []), 'wounded'])].slice(0, 5); return 'A lance splinters against your shield and you are thrown. You rise, bruised, to polite applause. (-15 health)'; } },
      { label: 'Forbid the tournament', hint: '+Piety, -Prestige', apply: g => { changePiety(g, pr(g).id, 12); changePrestige(g, pr(g).id, -10); return 'You will not countenance such vanity. The Church approves. The knights grumble. (+12 piety)'; } }
    ]
  },
  {
    id: 'relic', icon: 'star', title: 'A Pilgrim\'s Relic',
    weight: g => 1.4,
    condition: g => true,
    text: g => `A ragged pilgrim claims to carry a splinter of the True Cross. He will part with it for a sum fit for a king, and the monks swear to its authenticity.`,
    options: [
      { label: 'Buy the relic', hint: '-50 gold, +Piety, +Prestige', requires: g => pr(g).gold >= 50, apply: g => { changeGold(g, pr(g).id, -50); changePiety(g, pr(g).id, 45); changePrestige(g, pr(g).id, 15); return 'The relic is enshrined in your chapel. Pilgrims begin to arrive. (-50 gold)'; } },
      { label: 'Have it examined', hint: 'Chance of fraud or miracle', apply: g => { if (chance(g, 0.5)) { changePiety(g, pr(g).id, 20); changePrestige(g, pr(g).id, 10); return 'The monks pronounce it genuine. A modest miracle for a modest price. (+20 piety)'; } return 'The pilgrim is exposed as a fraud and driven from the gates. The court laughs, but Rome frowns. (-5 piety)'; } },
      { label: 'Turn him away', hint: 'No cost', apply: g => { changePiety(g, pr(g).id, -3); return 'The pilgrim shuffles off into the rain. You feel a pang of something like guilt.'; } }
    ]
  },
  {
    id: 'raiders', icon: 'sail', title: 'Sails on the Horizon',
    weight: g => { const r = pr(g); return r && r.countyIds.some(id => g.counties[id].coastal) ? 2 : 0; },
    condition: g => pr(g)?.countyIds.some(id => g.counties[id].coastal),
    text: g => `Lookouts report longships off the coast. Raiders have already burned a fishing village and taken captives. The people demand protection.`,
    options: [
      { label: 'Pay the Danegeld', hint: '-40 gold, no bloodshed', requires: g => pr(g).gold >= 40, apply: g => { changeGold(g, pr(g).id, -40); return 'The raiders take your silver and sail away. The people are safe, if not proud. (-40 gold)'; } },
      { label: 'Meet them in battle', hint: 'Chance of victory or devastation', apply: g => { if (chance(g, 0.55 + effectiveStat(g, pc(g), 'mar') / 60)) { changePrestige(g, pr(g).id, 25); adjustControl(g, 3); return 'Your levies drive the raiders back into the sea. The skalds will sing of it. (+25 prestige)'; } adjustControl(g, -10); changeGold(g, pr(g).id, -20); return 'The raiders burn the coast and escape with plunder. (-20 gold, -10 control)'; } },
      { label: 'Fortify the coast', hint: '-25 gold, +Castle', requires: g => pr(g).gold >= 25, apply: g => { const c = allCounties(g).find(x => x.coastal) || bestCounty(g); changeGold(g, pr(g).id, -25); if (c) c.buildings.castle = Math.min(3, (c.buildings.castle || 0) + 1); return `A new watchtower rises over ${c?.name || 'the coast'}. The fishermen sleep easier. (-25 gold)`; } }
    ]
  },
  {
    id: 'court_scandal', icon: 'mask', title: 'A Scandal at Court',
    weight: g => 1.6,
    condition: g => true,
    text: g => `A servant whispers that your steward has been seen leaving the chambers of a nobleman's wife. By noon the whole court knows. By evening, the nobleman is sharpening his knife.`,
    options: [
      { label: 'Punish the steward', hint: '+Prestige, -Council skill', apply: g => { const r = pr(g); changePrestige(g, r.id, 15); const seat = Object.entries(r.council).find(([k, v]) => v && g.chars[v]?.titles); if (seat) { const ch = g.chars[seat[1]]; addOpinionMod(g, ch, -10, 'Publicly disgraced'); } return 'The steward is dismissed in disgrace. Justice is seen to be done. (+15 prestige)'; } },
      { label: 'Cover it up', hint: '-20 gold, +Control', requires: g => pr(g).gold >= 20, apply: g => { changeGold(g, pr(g).id, -20); adjustControl(g, 2); return 'Silver changes hands, tongues are stilled, and the court pretends to have seen nothing. (-20 gold)'; } },
      { label: 'Ignore the gossip', hint: '-Prestige, vassals amused', apply: g => { changePrestige(g, pr(g).id, -8); vassalOpinion(g, 2, 'The court scandal'); return 'You refuse to dignify rumor with attention. The court moves on to fresher gossip. (-8 prestige)'; } }
    ]
  },
  {
    id: 'miracle', icon: 'star', title: 'A Sign in the Sky',
    weight: g => 1.2,
    condition: g => true,
    text: g => `A comet hangs over the realm for three nights, its tail burning gold. Priests say it heralds God's favour. Old women say it heralds plague. The court looks to you for meaning.`,
    options: [
      { label: 'Proclaim it a sign of favour', hint: '+Prestige, +Piety', apply: g => { changePrestige(g, pr(g).id, 20); changePiety(g, pr(g).id, 15); vassalOpinion(g, 3, 'A heavenly sign'); return 'You declare the comet a blessing upon your reign. The people rejoice. (+20 prestige, +15 piety)'; } },
      { label: 'Order prayers and fasting', hint: '+Piety, -Control', apply: g => { changePiety(g, pr(g).id, 25); adjustControl(g, -3); return 'The realm fasts and prays. The comet fades. The people feel closer to God, if hungrier. (+25 piety)'; } },
      { label: 'Consult the scholars', hint: '+Learning flavour, +Prestige', apply: g => { const p = pc(g); changePrestige(g, pr(g).id, 5 + Math.floor(effectiveStat(g, p, 'lea') / 2)); return 'Your scholars chart the heavens and pronounce it a natural wonder. Their treatise brings you renown.'; } }
    ]
  },
  {
    id: 'betrothal', icon: 'rings', title: 'A Match for Your Heir',
    weight: g => { const r = pr(g); return r?.heirId && g.chars[r.heirId] ? 2 : 0; },
    condition: g => { const r = pr(g); return r?.heirId && g.chars[r.heirId] && !g.chars[r.heirId].spouseId; },
    text: g => { const r = pr(g); const h = g.chars[r.heirId]; return `Your heir ${h.name} is of an age to be wed. An ambitious neighbouring house proposes a match that would bind your dynasties together.`; },
    options: [
      { label: 'Arrange the match', hint: '+Alliance, +Prestige', apply: g => { const r = pr(g); const h = g.chars[r.heirId]; const other = foreignNeighbor(g); if (h) { const sp = createCharacter(g, { age: Math.max(16, (g.date.y - h.birthYear) + randInt(g, -4, 4)), gender: h.gender === 'm' ? 'f' : 'm', culture: h.culture, religion: h.religion, realmId: r.id, courtRealmId: r.id }); h.spouseId = sp.id; sp.spouseId = h.id; r.court.push(sp.id); changePrestige(g, r.id, 18); if (other) { foreignOpinion(g, other.id, 15, 'Betrothal'); r.allies = [...new Set([...(r.allies || []), other.id])]; other.allies = [...new Set([...(other.allies || []), r.id])]; } return `${h.name} is betrothed to ${sp.name} ${sp.dynasty}. The two houses are bound.`; } return 'The match is arranged.'; } },
      { label: 'Seek a better match', hint: '+Prestige, -Relations', apply: g => { const other = foreignNeighbor(g); changePrestige(g, pr(g).id, 6); if (other) foreignOpinion(g, other.id, -10, 'Rejected a betrothal'); return 'You thank the envoys but do not commit. Better prospects may yet come.'; } }
    ]
  }
];

function foreignNeighbor(game) {
  const realm = pr(game);
  if (!realm) return null;
  const candidates = Object.values(game.realms).filter(r => r && r.id !== realm.id && (r.opinion || 0) > -60);
  if (!candidates.length) return null;
  return pick(game, candidates);
}

export function eventWeight(game, ev) {
  try {
    if (ev.condition && !ev.condition(game)) return 0;
    const w = typeof ev.weight === 'function' ? ev.weight(game) : (ev.weight || 1);
    return Math.max(0, w);
  } catch { return 0; }
}

export function pickEvent(game) {
  const history = game.eventHistory || {};
  const pool = [];
  let total = 0;
  for (const ev of EVENTS) {
    if (history[ev.id] >= 3) continue;
    const w = eventWeight(game, ev);
    if (w <= 0) continue;
    pool.push({ ev, w });
    total += w;
  }
  if (!pool.length || total <= 0) return null;
  let roll = Math.random() * total;
  for (const entry of pool) {
    roll -= entry.w;
    if (roll <= 0) return entry.ev;
  }
  return pool[pool.length - 1].ev;
}

export function createEventInstance(game, ev) {
  return {
    id: 'ev' + (game.nextEventId++),
    eventId: ev.id,
    title: ev.title,
    icon: ev.icon,
    text: typeof ev.text === 'function' ? ev.text(game) : ev.text,
    firedAbs: game.dateAbs || 0,
    options: ev.options.map((o, i) => ({
      index: i,
      label: o.label,
      hint: o.hint || '',
      enabled: !o.requires || !!o.requires(game)
    })),
    raw: ev
  };
}

export function resolveEvent(game, instance, optionIndex) {
  const ev = instance.raw;
  const option = ev.options[optionIndex];
  let result = 'The matter is settled.';
  try {
    result = option.apply(game) || result;
  } catch (error) {
    result = 'The chroniclers argue over what happened, but the realm endures.';
    console.error(error);
  }
  game.eventHistory = game.eventHistory || {};
  game.eventHistory[ev.id] = (game.eventHistory[ev.id] || 0) + 1;
  addLog(game, `${instance.title}: ${result}`);
  addNotification(game, { type: 'event', title: instance.title, text: result, icon: ev.icon });
  game.pendingEvent = null;
  game.lastEventAbs = game.dateAbs || 0;
  game.uiDirty = true;
  return result;
}
