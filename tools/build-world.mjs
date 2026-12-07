import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const countiesSrc = JSON.parse(fs.readFileSync(path.join(root, 'data/counties.json'), 'utf8')).counties;
const realmsSrc = JSON.parse(fs.readFileSync(path.join(root, 'data/realms.json'), 'utf8')).realms;
const mapdataSrc = fs.readFileSync(path.join(root, 'src/data/mapdata.js'), 'utf8');
const MAP = JSON.parse(mapdataSrc.split('export const MAP = ')[1].replace(/;\s*$/, ''));

const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const titleCase = s => s.replace(/\b\w/g, c => c.toUpperCase());

const countyIdByName = new Map();
const counties = countiesSrc.map((c, id) => {
  countyIdByName.set(c.name, id);
  return { ...c, id };
});

// de jure duchies
const duchies = {};
const duchyOrder = [];
for (const c of counties) {
  const id = 'd_' + slug(c.duchy);
  if (!duchies[id]) {
    duchies[id] = { id, type: 'duchy', name: c.duchy, kingdomId: 'k_' + slug(c.kingdom), counties: [] };
    duchyOrder.push(id);
  }
  duchies[id].counties.push(c.id);
}
// de jure kingdoms
const kingdoms = {};
for (const d of Object.values(duchies)) {
  if (!kingdoms[d.kingdomId]) kingdoms[d.kingdomId] = { id: d.kingdomId, type: 'kingdom', name: counties.find(c => 'k_' + slug(c.kingdom) === d.kingdomId).kingdom, duchies: [], counties: [] };
  kingdoms[d.kingdomId].duchies.push(d.id);
}
for (const c of counties) kingdoms['k_' + slug(c.kingdom)].counties.push(c.id);

// de jure empires
const EMPIRE_GROUPS = {
  Britannia: ['England', 'Wales', 'Scotland', 'Leinster', 'Meath', 'Munster', 'Connacht', 'Ulster'],
  Francia: ['France'],
  Germania: ['Germany'],
  Italia: ['Italy'],
  Arles: ['Arles'],
  Bohemia: ['Bohemia'],
  Polonia: ['Poland'],
  Scandia: ['Denmark', 'Norway', 'Sweden', 'Finland'],
  Baltia: ['Estonia', 'Livonia', 'Lithuania', 'Prussia'],
  Carpathia: ['Hungary', 'Croatia', 'Serbia'],
  Byzantium: ['Thrace', 'Hellas', 'Epirus', 'Anatolia', 'Cyprus', 'Crete', 'Bulgaria'],
  Hispania: ['Leon', 'Castile', 'Galicia', 'Navarra', 'Aragon', 'Barcelona', 'Toledo', 'Badajoz', 'Sevilla', 'Granada', 'Valencia', 'Zaragoza', 'Mallorca'],
  Persia: ['Rum', 'Syria', 'Iraq', 'Persia'],
  Arabia: ['Egypt', 'Jerusalem'],
  Africa: ['Ifriqiya', 'Maghreb', 'Morocco', 'Tripolitania'],
  Rus: ['Rus', 'Novgorod', 'Polotsk', 'Smolensk', 'Vladimir', 'Ryazan', 'Cumania', 'Crimea', 'Alania'],
  Caucasia: ['Georgia', 'Armenia'],
  Atlantic: ['Iceland']
};
const empires = {};
const kingdomToEmpire = {};
for (const [ename, klist] of Object.entries(EMPIRE_GROUPS)) {
  const id = 'e_' + slug(ename);
  empires[id] = { id, type: 'empire', name: ename, kingdoms: [] };
  for (const kn of klist) {
    const k = kingdoms['k_' + slug(kn)];
    if (!k) { console.log('missing kingdom for empire', ename, kn); continue; }
    empires[id].kingdoms.push(k.id);
    kingdomToEmpire[k.id] = id;
    k.empireId = id;
  }
}

// special realm titles
const titles = {};
for (const d of Object.values(duchies)) titles[d.id] = { ...d, special: false };
for (const k of Object.values(kingdoms)) titles[k.id] = { ...k, special: false };
for (const e of Object.values(empires)) titles[e.id] = { ...e, special: false };

const realmIds = new Set(realmsSrc.map(r => r.id));
for (const c of counties) {
  if (!realmIds.has(c.realm)) throw new Error('unknown realm ' + c.realm + ' for ' + c.name);
  const m = MAP.counties[c.id];
  c.x = m.x; c.y = m.y; c.cx = m.cx; c.cy = m.cy; c.area = m.area; c.coastal = m.coastal;
  c.duchyId = 'd_' + slug(c.duchy);
  c.kingdomId = 'k_' + slug(c.kingdom);
  c.empireId = kingdomToEmpire[c.kingdomId] || null;
}
for (const c of counties) {
  const r = realmsSrc.find(r => r.id === c.realm);
  c.culture = c.culture || r.culture;
  c.religion = c.religion || r.religion;
  c.dev = c.dev ?? Math.max(2, 4 + ((c.name.length * 7 + c.id * 13) % 3));
  c.fort = c.terrain === 'mountains' ? 3 : c.terrain === 'hills' ? 2 : 1;
  c.supply = c.terrain === 'desert' ? 2 : c.terrain === 'mountains' ? 3 : 5;
}

// realm primary titles
const realms = realmsSrc.map(r => {
  const rs = counties.filter(c => c.realm === r.id);
  if (!rs.length) throw new Error('no counties for realm ' + r.id);
  let match = null;
  if (r.rank === 'empire') {
    match = Object.values(empires).find(e => slug(e.name).includes(slug(r.short)) || slug(r.name).includes(slug(e.name)));
  } else if (r.rank === 'kingdom') {
    match = Object.values(kingdoms).find(k => k.name.toLowerCase() === r.short.toLowerCase() || k.name.toLowerCase() === r.name.toLowerCase().replace('kingdom of ', '') || slug(k.name) === slug(r.short));
  } else if (r.rank === 'duchy') {
    match = Object.values(duchies).find(d => d.name.toLowerCase() === r.short.toLowerCase() || d.name.toLowerCase() === r.name.toLowerCase().replace('duchy of ', '') || slug(d.name) === slug(r.short));
  } else {
    match = Object.values(duchies).find(d => d.name.toLowerCase() === r.short.toLowerCase());
  }
  const cap = countyIdByName.get(r.capital);
  if (cap === undefined) throw new Error('bad capital ' + r.capital + ' for ' + r.id);
  let primaryId;
  if (match && !titles[match.id].holderRealm) {
    primaryId = match.id;
    // The primary title's de jure set should not be duplicated; mark it primary for the realm.
  } else {
    primaryId = 't_realm_' + r.id;
    titles[primaryId] = { id: primaryId, type: r.rank, name: r.name, special: true, counties: [], duchies: [], kingdoms: [], realmTitle: true };
  }
  return {
    id: r.id, name: r.name, short: r.short, rank: r.rank, rulerTitle: r.rulerTitle,
    color: r.color, capitalId: cap, religion: r.religion, culture: r.culture,
    government: r.government, difficulty: r.difficulty, blurb: r.blurb, ai: r.ai,
    rulerData: r.ruler || null, primaryTitleId: primaryId,
    countyIds: rs.map(c => c.id), primaryKingdomId: 'k_' + slug(rs[0].kingdom)
  };
});

// Ensure primary title is unique per realm
const used = new Set();
for (const r of realms) {
  if (used.has(r.primaryTitleId)) {
    const id = 't_realm_' + r.id;
    titles[id] = { id, type: r.rank, name: r.name, special: true, counties: [], duchies: [], kingdoms: [], realmTitle: true };
    r.primaryTitleId = id;
  }
  used.add(r.primaryTitleId);
  titles[r.primaryTitleId].holderRealm = r.id;
  titles[r.primaryTitleId].titleHolderRealm = r.id;
}

const out = {
  COUNTIES: counties,
  REALMS: realms,
  DUCHIES: duchies,
  KINGDOMS: kingdoms,
  EMPIRES: empires,
  TITLES: titles
};

const js = `// Generated by tools/build-world.mjs. Do not edit by hand.\n// Map geometry: Natural Earth 1:50m (public domain).\nexport const WORLD = ${JSON.stringify(out)};\n`;
fs.writeFileSync(path.join(root, 'src/data/world.js'), js);
console.log('wrote world.js', (js.length / 1024).toFixed(1), 'KB');
console.log('realms', realms.length, 'counties', counties.length, 'duchies', Object.keys(duchies).length, 'kingdoms', Object.keys(kingdoms).length, 'empires', Object.keys(empires).length, 'titles', Object.keys(titles).length);

// sanity: every county has de jure ids
const missing = counties.filter(c => !duchies[c.duchyId] || !kingdoms[c.kingdomId]);
console.log('missing de jure', missing.map(c => c.name));
// realm rank mismatches / duplicates
console.log('special titles', Object.values(titles).filter(t => t.realmTitle).map(t => t.name).join(', '));
