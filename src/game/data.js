export const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export const WEEKDAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

export const START_DATE = { y: 1066, m: 8, d: 15 }; // 15 September 1066

export const RELIGIONS = {
  catholic: { name: 'Catholic', short: 'Catholic', color: '#d9c17a', group: 'christian', icon: 'cross', head: 'papal' },
  orthodox: { name: 'Orthodox', short: 'Orthodox', color: '#7f8fc9', group: 'christian', icon: 'crossOrthodox' },
  sunni: { name: 'Sunni', short: 'Sunni', color: '#4f9a6a', group: 'muslim', icon: 'crescent' },
  shia: { name: 'Shia', short: 'Shia', color: '#3f8a8a', group: 'muslim', icon: 'crescent' },
  pagan: { name: 'Pagan', short: 'Pagan', color: '#8a6a4a', group: 'pagan', icon: 'rune' }
};

export const CULTURES = {
  english: { name: 'English', color: '#b5534a', group: 'west germanic' },
  norman: { name: 'Norman', color: '#5a6fae', group: 'west germanic' },
  french: { name: 'French', color: '#6a7fb5', group: 'west frankish' },
  occitan: { name: 'Occitan', color: '#b07a9e', group: 'west frankish' },
  breton: { name: 'Breton', color: '#4f8f88', group: 'celtic' },
  flemish: { name: 'Flemish', color: '#c8a24a', group: 'west germanic' },
  german: { name: 'German', color: '#9a8a55', group: 'east frankish' },
  czech: { name: 'Czech', color: '#b0803a', group: 'west slavic' },
  polish: { name: 'Polish', color: '#c8c8ae', group: 'west slavic' },
  danish: { name: 'Danish', color: '#c85a5a', group: 'norse' },
  norwegian: { name: 'Norwegian', color: '#8a3a48', group: 'norse' },
  swedish: { name: 'Swedish', color: '#d4a83a', group: 'norse' },
  norse: { name: 'Norse', color: '#7a8a9a', group: 'norse' },
  finnish: { name: 'Finnish', color: '#7a8a6a', group: 'baltic finnic' },
  estonian: { name: 'Estonian', color: '#6a9a88', group: 'baltic finnic' },
  livonian: { name: 'Livonian', color: '#6a8a5a', group: 'baltic' },
  lithuanian: { name: 'Lithuanian', color: '#8a7a4a', group: 'baltic' },
  prussian: { name: 'Prussian', color: '#7a7a6a', group: 'baltic' },
  hungarian: { name: 'Hungarian', color: '#5f8a52', group: 'ugric' },
  croatian: { name: 'Croatian', color: '#5a7fb5', group: 'south slavic' },
  serbian: { name: 'Serbian', color: '#9a4a4a', group: 'south slavic' },
  bulgarian: { name: 'Bulgarian', color: '#7a5a8a', group: 'south slavic' },
  vlach: { name: 'Vlach', color: '#8a7a5a', group: 'romance' },
  greek: { name: 'Greek', color: '#8a5a9a', group: 'greek' },
  georgian: { name: 'Georgian', color: '#4f7b5f', group: 'caucasian' },
  armenian: { name: 'Armenian', color: '#9a7a6a', group: 'caucasian' },
  turkish: { name: 'Turkish', color: '#4f8a7a', group: 'turkic' },
  cuman: { name: 'Cuman', color: '#a89a6a', group: 'turkic' },
  alan: { name: 'Alan', color: '#7a6a8a', group: 'iranian' },
  arab: { name: 'Arab', color: '#6a9a5a', group: 'arabic' },
  egyptian: { name: 'Egyptian', color: '#5a9a4a', group: 'arabic' },
  andalusian: { name: 'Andalusian', color: '#8a8a52', group: 'arabic' },
  berber: { name: 'Berber', color: '#9a8a5a', group: 'berber' },
  castilian: { name: 'Castilian', color: '#c0a050', group: 'iberian' },
  galician: { name: 'Galician', color: '#8a9a52', group: 'iberian' },
  basque: { name: 'Basque', color: '#c07a4a', group: 'iberian' },
  aragonese: { name: 'Aragonese', color: '#d0aa52', group: 'iberian' },
  catalan: { name: 'Catalan', color: '#c08a42', group: 'iberian' },
  italian: { name: 'Italian', color: '#9a8a4a', group: 'italian' },
  sicilian: { name: 'Sicilian', color: '#c89a4a', group: 'italian' },
  sardinian: { name: 'Sardinian', color: '#b8a252', group: 'italian' },
  russian: { name: 'Russian', color: '#5a7a9a', group: 'east slavic' },
  scottish: { name: 'Scottish', color: '#4a6f9a', group: 'celtic' },
  welsh: { name: 'Welsh', color: '#4f7a5a', group: 'celtic' },
  irish: { name: 'Irish', color: '#5f8a4f', group: 'celtic' },
  cornish: { name: 'Cornish', color: '#5a7a6a', group: 'celtic' }
};

export const TERRAIN = {
  plains: { name: 'Plains', color: '#a8a06a', move: 4, defense: 0, supply: 6, icon: 'grass' },
  farmland: { name: 'Farmland', color: '#a8b06a', move: 4, defense: 0, supply: 7, icon: 'wheat' },
  forest: { name: 'Forest', color: '#5f7a4f', move: 6, defense: 0.1, supply: 4, icon: 'tree' },
  taiga: { name: 'Taiga', color: '#4f6a5f', move: 7, defense: 0.1, supply: 3, icon: 'tree' },
  hills: { name: 'Hills', color: '#9a8a5f', move: 6, defense: 0.15, supply: 4, icon: 'hill' },
  mountains: { name: 'Mountains', color: '#8a8078', move: 9, defense: 0.25, supply: 2, icon: 'mountain' },
  marsh: { name: 'Marsh', color: '#6a8a7a', move: 7, defense: 0.15, supply: 3, icon: 'reed' },
  coast: { name: 'Coast', color: '#9aaa8a', move: 4, defense: 0, supply: 6, icon: 'wave' },
  desert: { name: 'Desert', color: '#c8b07a', move: 7, defense: 0.05, supply: 2, icon: 'sun' },
  steppe: { name: 'Steppe', color: '#b0a070', move: 4, defense: 0, supply: 4, icon: 'grass' },
  volcanic: { name: 'Volcanic', color: '#7a6a6a', move: 8, defense: 0.15, supply: 1, icon: 'mountain' }
};

export const TRAITS = {
  brave: { name: 'Brave', icon: 'sword', color: '#c85a3a', mods: { mar: 1, pro: 2 }, opinion: 5, desc: '+1 Martial, +2 Prowess. Vassals respect courage.' },
  just: { name: 'Just', icon: 'scales', color: '#6a8ab5', mods: { stew: 1 }, opinion: 6, desc: '+1 Stewardship. Fair rule breeds loyalty.' },
  kind: { name: 'Kind', icon: 'heart', color: '#c85a7a', mods: { dip: 1 }, opinion: 6, desc: '+1 Diplomacy. The court loves you.' },
  patient: { name: 'Patient', icon: 'hourglass', color: '#8a9a7a', mods: { dip: 1, int: 1 }, opinion: 4, desc: '+1 Diplomacy, +1 Intrigue.' },
  generous: { name: 'Generous', icon: 'coin', color: '#d0a84a', mods: { dip: 1 }, opinion: 8, desc: '+1 Diplomacy. Gifts flow freely.' },
  zealous: { name: 'Zealous', icon: 'cross', color: '#d8c27a', mods: { mar: 1, lea: 1 }, opinion: 2, desc: '+1 Martial, +1 Learning. The faith is your sword.' },
  pious: { name: 'Pious', icon: 'cross', color: '#e0cd8a', mods: { lea: 2 }, opinion: 5, desc: '+2 Learning. The Church blesses you.' },
  scholar: { name: 'Scholar', icon: 'book', color: '#7a8ac9', mods: { lea: 2, stew: 1 }, opinion: 2, desc: '+2 Learning, +1 Stewardship.' },
  diplomat: { name: 'Diplomat', icon: 'scroll', color: '#6aa89a', mods: { dip: 2 }, opinion: 4, desc: '+2 Diplomacy. Words are your weapons.' },
  strategist: { name: 'Strategist', icon: 'banner', color: '#a85a4a', mods: { mar: 2 }, opinion: 2, desc: '+2 Martial. War is a game you have studied.' },
  shrewd: { name: 'Shrewd', icon: 'eye', color: '#9a7ab5', mods: { int: 2, stew: 1 }, opinion: 0, desc: '+2 Intrigue, +1 Stewardship.' },
  strong: { name: 'Strong', icon: 'fist', color: '#b56a3a', mods: { pro: 2, health: 10 }, opinion: 2, desc: '+2 Prowess, +10 Health.' },
  beautiful: { name: 'Beautiful', icon: 'star', color: '#d88a9a', mods: { dip: 1, fertility: 10 }, opinion: 4, desc: '+1 Diplomacy, more fertile.' },
  genius: { name: 'Genius', icon: 'star', color: '#d8c04a', mods: { dip: 1, mar: 1, stew: 1, int: 1, lea: 1, pro: 1 }, opinion: 2, desc: 'A mind touched by God. +1 to every skill.' },
  ambitious: { name: 'Ambitious', icon: 'crown', color: '#c83a3a', mods: { mar: 1, int: 1 }, opinion: -5, desc: '+1 Martial, +1 Intrigue. You want more.' },
  lustful: { name: 'Lustful', icon: 'heart', color: '#c84a6a', mods: { fertility: 15 }, opinion: -2, desc: 'More fertile. Temptation follows you.' },
  greedy: { name: 'Greedy', icon: 'coin', color: '#c8a03a', mods: { stew: 1 }, opinion: -4, desc: '+1 Stewardship. Coin is a kind of prayer.' },
  cruel: { name: 'Cruel', icon: 'skull', color: '#7a3a3a', mods: { int: 1 }, opinion: -8, desc: '+1 Intrigue. Fear is a tool.' },
  deceitful: { name: 'Deceitful', icon: 'mask', color: '#7a5a8a', mods: { int: 1 }, opinion: -5, desc: '+1 Intrigue. Every smile hides a knife.' },
  stubborn: { name: 'Stubborn', icon: 'shield', color: '#8a6a4a', mods: { mar: 1 }, opinion: -3, desc: '+1 Martial. You do not bend.' },
  proud: { name: 'Proud', icon: 'crown', color: '#c8a03a', mods: { prestige: 1 }, opinion: -4, desc: '+1 monthly Prestige. You demand respect.' },
  content: { name: 'Content', icon: 'leaf', color: '#7a9a5a', mods: {}, opinion: 5, desc: 'You ask for little, and vassals trust you.' },
  diligent: { name: 'Diligent', icon: 'hammer', color: '#b58a4a', mods: { stew: 1 }, opinion: 2, desc: '+1 Stewardship.' },
  honest: { name: 'Honest', icon: 'scroll', color: '#8aa8a8', mods: { dip: 1 }, opinion: 4, desc: '+1 Diplomacy. Your word is your bond.' },
  humble: { name: 'Humble', icon: 'leaf', color: '#8a9a6a', mods: { lea: 1 }, opinion: 4, desc: '+1 Learning. The humble inherit the earth.' },
  arbitrary: { name: 'Arbitrary', icon: 'mask', color: '#8a6a7a', mods: {}, opinion: -5, desc: 'Your whims are law. Vassals resent it.' },
  lazy: { name: 'Lazy', icon: 'hourglass', color: '#8a8a7a', mods: { stew: -1 }, opinion: -1, desc: '-1 Stewardship.' },
  gluttonous: { name: 'Gluttonous', icon: 'food', color: '#b58a5a', mods: { health: -5 }, opinion: -1, desc: '-5 Health. The table calls.' },
  drunkard: { name: 'Drunkard', icon: 'food', color: '#a87a5a', mods: { stew: -1, health: -5 }, opinion: -2, desc: '-1 Stewardship, -5 Health.' },
  sickly: { name: 'Sickly', icon: 'skull', color: '#8a8a9a', mods: { health: -15 }, opinion: -1, desc: '-15 Health. Every winter is a siege.' },
  hunchback: { name: 'Hunchback', icon: 'skull', color: '#8a7a6a', mods: { pro: -1 }, opinion: -4, desc: '-1 Prowess. The court whispers.' },
  lunatic: { name: 'Lunatic', icon: 'moon', color: '#7a6a9a', mods: { int: -2 }, opinion: -8, desc: '-2 Intrigue. The moon speaks to you.' },
  possessed: { name: 'Possessed', icon: 'skull', color: '#5a4a6a', mods: { int: -1 }, opinion: -10, desc: '-1 Intrigue. Something else wears your face.' },
  excommunicated: { name: 'Excommunicated', icon: 'cross', color: '#6a3a3a', mods: {}, opinion: -25, desc: 'The Church has cast you out. Vassals may revolt.' },
  bastard: { name: 'Bastard', icon: 'mask', color: '#8a7a6a', mods: {}, opinion: -10, desc: 'Born on the wrong side of the blanket.' },
  kinslayer: { name: 'Kinslayer', icon: 'skull', color: '#5a2a2a', mods: {}, opinion: -30, desc: 'Kinslayer. The blood will not wash off.' },
  oathbreaker: { name: 'Oathbreaker', icon: 'broken', color: '#6a4a3a', mods: {}, opinion: -25, desc: 'You broke a sacred oath.' },
  scarred: { name: 'Scarred', icon: 'sword', color: '#8a5a4a', mods: { pro: 1 }, opinion: 3, desc: '+1 Prowess. The scar is a badge.' },
  poet: { name: 'Poet', icon: 'scroll', color: '#b57a9a', mods: { dip: 1 }, opinion: 3, desc: '+1 Diplomacy, +1 monthly Prestige.' },
  hunter: { name: 'Hunter', icon: 'bow', color: '#7a8a4a', mods: { mar: 1, health: 5 }, opinion: 2, desc: '+1 Martial, +5 Health.' },
  wounded: { name: 'Wounded', icon: 'blood', color: '#8a3a3a', mods: { pro: -2, health: -20 }, opinion: -2, desc: '-2 Prowess, -20 Health. A wound that will not close.' },
  infirm: { name: 'Infirm', icon: 'skull', color: '#7a7a8a', mods: { mar: -2, pro: -2, health: -30 }, opinion: -3, desc: '-2 Martial, -2 Prowess, -30 Health.' },
  old: { name: 'Aged', icon: 'hourglass', color: '#9a9a8a', mods: { lea: 1, health: -10 }, opinion: 2, desc: '+1 Learning, -10 Health. The years weigh heavy.' },
  young: { name: 'Young', icon: 'leaf', color: '#8aa86a', mods: { health: 10 }, opinion: -2, desc: '+10 Health. Untested and underestimated.' },
  crusader: { name: 'Crusader', icon: 'cross', color: '#d8b04a', mods: { mar: 1, pro: 2 }, opinion: 8, desc: '+1 Martial, +2 Prowess. The Church sings your name.' }
};

export const RANDOM_TRAITS = ['brave','just','kind','patient','generous','zealous','pious','scholar','diplomat','strategist','shrewd','strong','beautiful','ambitious','lustful','greedy','cruel','deceitful','stubborn','proud','content','diligent','honest','humble','arbitrary','lazy','gluttonous','sickly','hunchback','scarred','poet','hunter'];

export const COUNCIL_SEATS = [
  { id: 'chancellor', name: 'Chancellor', stat: 'dip', icon: 'scroll', color: '#6a8ab5', desc: 'Speaks with your voice abroad and manages the realm.' },
  { id: 'marshal', name: 'Marshal', stat: 'mar', icon: 'sword', color: '#b55a3a', desc: 'Commands your armies and keeps the peace.' },
  { id: 'steward', name: 'Steward', stat: 'stew', icon: 'coin', color: '#c8a03a', desc: 'Collects taxes and develops your demesne.' },
  { id: 'spymaster', name: 'Spymaster', stat: 'int', icon: 'eye', color: '#8a6a9a', desc: 'Weaves secrets and guards your life.' },
  { id: 'chaplain', name: 'Court Chaplain', stat: 'lea', icon: 'cross', color: '#d8c27a', desc: 'Tends to the faith and the souls of your people.' }
];

export const COUNCIL_TASKS = {
  fabricate_claim: { seat: 'chancellor', name: 'Fabricate a Claim', icon: 'scroll', days: 150, cost: 25, needsTarget: 'county', desc: 'Forge a legal claim on a foreign county. Success depends on Diplomacy.' },
  improve_relations: { seat: 'chancellor', name: 'Improve Relations', icon: 'handshake', days: 90, cost: 10, needsTarget: 'realm', desc: 'Send envoys to a foreign court. Improves opinion and opens the door to alliance.' },
  domestic_affairs: { seat: 'chancellor', name: 'Domestic Affairs', icon: 'scroll', days: 120, cost: 0, desc: 'Travel your demesne and settle disputes, raising control in all your counties.' },
  train_troops: { seat: 'marshal', name: 'Train Troops', icon: 'banner', days: 90, cost: 20, desc: 'Drill your levies. Increases the realm levy for three years.' },
  suppress_revolts: { seat: 'marshal', name: 'Suppress Revolts', icon: 'shield', days: 120, cost: 15, desc: 'Crush unrest before it spreads. Raises control and lowers revolt risk.' },
  organize_army: { seat: 'marshal', name: 'Organize the Army', icon: 'sword', days: 100, cost: 20, desc: 'Reorganize supply and command. Your armies fight harder in the next war.' },
  collect_taxes: { seat: 'steward', name: 'Collect Taxes', icon: 'coin', days: 60, cost: 0, desc: 'Squeeze the realm for coin. Fills your treasury at the cost of a little goodwill.' },
  develop_county: { seat: 'steward', name: 'Develop County', icon: 'hammer', days: 160, cost: 30, needsTarget: 'demesneCounty', desc: 'Invest in roads, mills, and markets. Raises a county\'s development.' },
  promote_culture: { seat: 'steward', name: 'Promote Culture', icon: 'people', days: 200, cost: 25, needsTarget: 'county', desc: 'Settle your people and spread your customs. Slowly converts a county\'s culture.' },
  discover_secrets: { seat: 'spymaster', name: 'Discover Secrets', icon: 'eye', days: 90, cost: 10, desc: 'Listen at keyholes. May uncover a secret worth gold, or a lever to use against a rival.' },
  scheme: { seat: 'spymaster', name: 'Weave a Scheme', icon: 'dagger', days: 160, cost: 40, needsTarget: 'character', desc: 'Plot against a character. A successful scheme can discredit or even kill them.' },
  counter_schemes: { seat: 'spymaster', name: 'Counter Schemes', icon: 'shield', days: 120, cost: 15, desc: 'Watch for knives in the dark. Protects you and your heir from hostile plots.' },
  convert_county: { seat: 'chaplain', name: 'Convert County', icon: 'cross', days: 200, cost: 20, needsTarget: 'county', desc: 'Send missionaries to a county of another faith. May convert it to your religion.' },
  improve_religion: { seat: 'chaplain', name: 'Tend the Faith', icon: 'cross', days: 90, cost: 10, desc: 'Pray, preach, and patronize the Church. Gain Piety and the goodwill of the clergy.' },
  legitimize: { seat: 'chaplain', name: 'Legitimize Heir', icon: 'crown', days: 140, cost: 50, desc: 'Petition the Church to bless your chosen heir, strengthening their claim and your legitimacy.' }
};

export const BUILDINGS = {
  castle: { name: 'Castle', icon: 'castle', desc: 'Fortifies the county and raises its levy.', baseCost: 70 },
  church: { name: 'Church', icon: 'church', desc: 'Raises piety, control, and tax income.', baseCost: 60 },
  city: { name: 'Town', icon: 'city', desc: 'Raises tax income and development.', baseCost: 80 }
};

export const LAWS = {
  crownAuthority: {
    name: 'Crown Authority', values: ['Minimal', 'Limited', 'Balanced', 'Elevated', 'Absolute'],
    desc: 'Higher authority increases vassal taxes and levies, but angers your lords.',
    costs: [0, 100, 200, 350, 550]
  },
  taxLaw: {
    name: 'Taxation', values: ['Light', 'Standard', 'Heavy'], rates: [0.10, 0.16, 0.26],
    desc: 'How heavily you tax your vassals.', costs: [0, 100, 250]
  },
  levyLaw: {
    name: 'Military Obligation', values: ['Light', 'Standard', 'Heavy'], rates: [0.25, 0.50, 0.75],
    desc: 'How many levies your vassals must provide.', costs: [0, 100, 250]
  },
  succession: {
    name: 'Succession Law', values: ['Partition', 'Seniority', 'Primogeniture'],
    desc: 'Who inherits your titles. Partition divides them; Seniority favors the eldest kin; Primogeniture the eldest child.',
    costs: [0, 200, 400]
  },
  councilPower: {
    name: 'Council Power', values: ['Subservient', 'Balanced', 'Powerful'],
    desc: 'How much the council may block your decrees. A powerful council pleases vassals but binds your hands.',
    costs: [100, 0, 150]
  }
};

export const CASUS_BELLI = {
  de_jure: { name: 'De Jure Claim', icon: 'scroll', desc: 'Press your lawful claim to a county within a kingdom you rule.', prestige: 50, piety: 0, score: 'county' },
  fabricated: { name: 'Fabricated Claim', icon: 'scroll', desc: 'Press a claim forged by your chancellor.', prestige: 25, piety: 0, score: 'county' },
  holy_war: { name: 'Holy War', icon: 'cross', desc: 'Wage holy war against a ruler of another faith. The Church blesses conquest.', prestige: 0, piety: 100, score: 'county' },
  conquest: { name: 'Conquest', icon: 'sword', desc: 'A blunt war of conquest. Costly in prestige, but no claim is needed.', prestige: 150, piety: 0, score: 'county' },
  press_claim: { name: 'Press a Claim', icon: 'crown', desc: 'Fight for a claim held by you or a courtier on a county.', prestige: 75, piety: 0, score: 'county' },
  crusade: { name: 'Crusade', icon: 'cross', desc: 'A holy war for a kingdom. Only the most pious may lead one.', prestige: 300, piety: 300, score: 'kingdom' }
};

export const NAME_POOLS = {
  english: { m: ['Harold','William','Robert','Henry','Edward','Edwin','Morcar','Leofric','Godwin','Siward','Ralph','Richard','Walter','Gilbert','Osbern','Eadric','Aethelred','Cnut','Leofwine','Gyrth','Tostig','Wulfnoth'], f: ['Edith','Matilda','Adeliza','Gunhild','Ealdgyth','Margaret','Alice','Emma','Godiva','Agatha','Wulfhild','Aelfgifu'], houses: ['Godwin','Leofric','Siward','Mercia','Wessex','Northumbria','Hastings','Beaumont'] },
  norman: { m: ['William','Robert','Richard','Roger','Ralph','Hugh','Geoffrey','Odo','Gilbert','Baldwin','Eustace','Henry','Ranulf','Walter','Hamo'], f: ['Matilda','Adeliza','Emma','Hawise','Judith','Sibylla','Alice','Constance','Mabel'], houses: ['Normandy','Beaumont','Montgomery','FitzOsbern','Mortain','Evreux','Clare','Blois'] },
  french: { m: ['Philip','Louis','Hugh','Robert','Henry','William','Guy','Thibaut','Odo','Raoul','Fulk','Geoffrey','Charles','Peter','Simon','Amaury','John'], f: ['Adele','Isabella','Constance','Bertha','Agnes','Eleanor','Alix','Marie','Jeanne','Blanche'], houses: ['Capet','Vermandois','Blois','Anjou','Burgundy','Courtenay','Dreux','Valois'] },
  occitan: { m: ['William','Raymond','Alfonso','Roger','Bernard','Peter','Guilhem','Aymeric','Pons','Eudes','Raimond','Bertrand'], f: ['Philippa','Mathilde','Almodis','Ermengarde','Agnes','Beatrice','Constance'], houses: ['Toulouse','Poitiers','Foix','Carcassonne','Narbonne','Montpellier'] },
  breton: { m: ['Conan','Alan','Hoel','Eudo','Geoffrey','Rivallon','Judicael','Salomon'], f: ['Ermengarde','Havoise','Bertha','Constance','Alix'], houses: ['Rennes','Cornouaille','Vannes','Leon','Penthievre'] },
  flemish: { m: ['Baldwin','Robert','Philip','Thierry','William','Charles','Arnulf'], f: ['Matilda','Adela','Richilde','Gertrude','Sibylla'], houses: ['Flanders','Hainaut','Boulogne','Lens','Aalst'] },
  german: { m: ['Henry','Conrad','Frederick','Otto','Welf','Berthold','Hermann','Godfrey','Bruno','Lothair','Albert','Ulrich','Werner','Egbert'], f: ['Agnes','Bertha','Adelaide','Matilda','Judith','Cunigunde','Gisela','Sophia'], houses: ['Salian','Welf','Hohenstaufen','Babenberg','Wettin','Zähringen','Luxembourg','Habsburg'] },
  czech: { m: ['Vratislaus','Bretislaus','Spytihnev','Jaromir','Oldrich','Boleslav','Svatopluk'], f: ['Adelaide','Judith','Ludmila','Bozena','Vilemína'], houses: ['Premyslid','Slavnik','Vrsovci'] },
  polish: { m: ['Boleslaw','Mieszko','Wladyslaw','Kazimierz','Siemowit','Zbigniew','Henryk','Leszek'], f: ['Wyszeslawa','Jadwiga','Judyta','Rycheza','Swietoslawa'], houses: ['Piast','Pomerania','Silesia','Masovia'] },
  danish: { m: ['Sweyn','Harald','Canute','Olaf','Erik','Valdemar','Niels','Magnus'], f: ['Gyda','Estrid','Thyra','Sigrid','Ingeborg','Margrete'], houses: ['Estridsen','Knytling','Hvide','Skjalm'] },
  norwegian: { m: ['Harald','Magnus','Olaf','Sigurd','Eystein','Ingi','Hakon','Sverre'], f: ['Elisiv','Astrid','Ingrid','Thora','Ragnhild'], houses: ['Hardrada','Fairhair','Sverre','Jarlsberg'] },
  swedish: { m: ['Stenkil','Inge','Halsten','Philip','Ragnvald','Sverker','Erik','Karl'], f: ['Ingamoder','Helena','Kristina','Ulvhild','Rikissa'], houses: ['Stenkil','Sverker','Erik','Bjornsson'] },
  norse: { m: ['Leif','Ragnar','Bjorn','Gunnar','Thorvald','Eirik','Olaf'], f: ['Freydis','Astrid','Gudrid','Thora'], houses: ['Bolverk','Eiriksson','Hrafn','Thorbrand'] },
  finnish: { m: ['Kaleva','Ilmari','Vainamoinen','Lemminkainen','Joukahainen'], f: ['Aino','Kyllikki','Lempi','Tuuli'], houses: ['Kaleva','Ilmarinen','Pohjola'] },
  estonian: { m: ['Lembitu','Vello','Meelis','Kaupo','Viljo'], f: ['Linda','Kalevipoeg','Maimu'], houses: ['Lembitu','Sakala','Ugandi'] },
  livonian: { m: ['Viesturs','Caupo','Ako','Dabrelis'], f: ['Laimdota','Zane'], houses: ['Viesturs','Turaida','Livs'] },
  lithuanian: { m: ['Kestutis','Vytautas','Mindaugas','Algirdas','Treniota','Daumantas'], f: ['Aldona','Danute','Birute','Eufemija'], houses: ['Palemonids','Gediminids','Samogitia'] },
  prussian: { m: ['Prutenis','Widewuto','Bruteno','Sambor'], f: ['Pamede','Nadruva'], houses: ['Pruteni','Sambia','Sudovia'] },
  hungarian: { m: ['Solomon','Geza','Laszlo','Andrew','Bela','Stephen','Peter','Samuel'], f: ['Judith','Anastasia','Piroska','Ilona','Adelaide'], houses: ['Arpad','Aba','Borsa','Csak'] },
  croatian: { m: ['Kresimir','Peter','Zvonimir','Slavac','Gradislav','Dmitar'], f: ['Jadwiga','Neda','Helena','Marija'], houses: ['Kresimirovic','Trpimirovic','Domagojevic'] },
  serbian: { m: ['Mihailo','Bodin','Vukan','Stefan','Nemanja','Uros','Radoslav'], f: ['Jelena','Marija','Ana','Teodora'], houses: ['Vojislavljevic','Nemanjic','Vukanovic'] },
  bulgarian: { m: ['Ivan','Peter','Samuel','Boris','Simeon','Asen','Kaloyan','Gavril'], f: ['Maria','Anna','Elena','Keratsa'], houses: ['Asen','Shishman','Kometopuli'] },
  vlach: { m: ['Basarab','Radu','Vlad','Mircea','Ioan'], f: ['Maria','Stana','Doamna'], houses: ['Basarab','Dobromir'] },
  greek: { m: ['Constantine','Michael','Alexios','John','Nikephoros','Andronikos','Romanos','Basil','Leo','Theodore','George','Niketas','Isaac','Manuel'], f: ['Anna','Eudokia','Zoe','Theodora','Maria','Irene','Helena','Doukaina'], houses: ['Doukas','Komnenos','Makedon','Phokas','Palaiologos','Laskaris','Argyros'] },
  georgian: { m: ['Bagrat','George','David','Gagik','Ashot','Smbat','Leo','Demetre'], f: ['Mariam','Tamar','Borena','Ketevan'], houses: ['Bagrationi','Orbeliani','Liparit'] },
  armenian: { m: ['Gagik','Ashot','Smbat','Levon','Ruben','Thoros','Hethum'], f: ['Mariam','Zabel','Gohar','Arda'], houses: ['Bagratuni','Rubenid','Hethumid','Mamikonian'] },
  turkish: { m: ['Alp Arslan','Malik Shah','Tutush','Danishmend','Suleiman','Kilij Arslan','Tughril','Chaghri','Bek','Atsiz'], f: ['Aka','Turkan','Seide','Gulbahar',"Mu'min"], houses: ['Seljuk','Danishmend','Artuqid','Saltukid'] },
  cuman: { m: ['Sharukan','Otrok','Tugor','Khan','Sokal','Gzak'], f: ['Kuban','Yayik','Sarukhan'], houses: ['Sharukanid','Otrokid','Kipchak'] },
  alan: { m: ['Dorgolel','Akhsartak','Urdu','Respendial'], f: ['Satenik','Zarina'], houses: ['Akhsartak','Alania'] },
  arab: { m: ['al-Mutamid','al-Muqtadir','Yusuf','Ali','Muhammad','Ahmad','Tamim','Badis','Yahya','Abdallah','Hasan','al-Mansur','Nizar'], f: ['Zaynab','Aisha','Fatima','Maryam','Rumaykiyya','Lubna'], houses: ['Abbadid','Hudid','Zirid','Aftasid','Dhulnun','Amirid','Mujahid'] },
  egyptian: { m: ['al-Mustansir','Nizar','al-Afdal','al-Malik','Tarik','Hassan'], f: ['Sitt al-Mulk','Zaynab','Fatima','Maryam'], houses: ['Fatimid','Ayyubid','Tulunid'] },
  andalusian: { m: ['al-Mutamid','al-Muqtadir','Yahya','Abd al-Aziz','Badis','al-Mutawakkil'], f: ['Rumaykiyya','Zaynab','Aisha','Lubna'], houses: ['Abbadid','Hudid','Dhulnun','Aftasid','Amirid'] },
  berber: { m: ['Yusuf','Tashfin','Abu Bakr','Tamim','al-Nasir','Ziri','Hammad','Tugor'], f: ['Zaynab','Fatima','Tazrut'], houses: ['Almoravid','Zirid','Hammadid','Maghrawa','Zenata'] },
  castilian: { m: ['Alfonso','Sancho','Garcia','Ramiro','Fernando','Pedro','Diego','Rodrigo','Bermudo','Ordoño','Ramon'], f: ['Urraca','Sancha','Elvira','Teresa','Jimena','Muniadona','Constanza'], houses: ['Jimenez','Lara','Haroe','Castro','Ansurez'] },
  galician: { m: ['Garcia','Alfonso','Bermudo','Ordoño','Nuño','Pelayo'], f: ['Urraca','Sancha','Elvira','Aldonza'], houses: ['Jimenez','Trava','Sarria'] },
  basque: { m: ['Sancho','Garcia','Ramiro','Fortun','Inigo','Aznar'], f: ['Sancha','Toda','Jimena','Urraca'], houses: ['Jimenez','Arista','Velas'] },
  aragonese: { m: ['Sancho','Ramiro','Pedro','Alfonso','Garcia','Gonzalo'], f: ['Sancha','Urraca','Felicia','Toda'], houses: ['Jimenez','Aragon','Sobrarbe'] },
  catalan: { m: ['Ramon','Berenguer','Ramon Berenguer','Peter','Arnau','Guillem','Roger'], f: ['Almodis','Ermessenda','Sibylla','Dolca'], houses: ['Barcelona','Urgell','Besalu','Cerdanya'] },
  italian: { m: ['Roger','Robert','Bohemond','Jordan','William','Peter','Gregory','Urban','Alexander','Innocent','Domenico','Ranieri','Orso','Boniface'], f: ['Matilda','Adelasia','Constance','Beatrice','Alberada','Sichelgaita'], houses: ['Hauteville','Canossa','Contarini','Grimaldi','Lacon','Aldobrandeschi'] },
  sicilian: { m: ['Roger','Robert','Jordan','William','Simon','Tancred'], f: ['Judith','Adelasia','Constance','Elvira'], houses: ['Hauteville','Sicily','Aleramici'] },
  sardinian: { m: ['Orzocco','Marian','Torchitorio','Gonario','Barisone'], f: ['Elena','Giorgia','Susanna'], houses: ['Lacon','Torres','Arborea'] },
  russian: { m: ['Iziaslav','Vsevolod','Svyatoslav','Vladimir','Yaroslav','Mstislav','Vseslav','Vyacheslav','Igor','Oleg','Rostislav','Gleb','Yaropolk','Mikhail'], f: ['Gertrude','Anna','Yaroslavna','Predslava','Eupraxia','Maria','Olga'], houses: ['Rurikid','Olgovich','Monomach','Polotsk','Chernigov'] },
  scottish: { m: ['Malcolm','Duncan','Donald','Macbeth','Lulach','Edgar','Alexander','David','Ethelred','Crinan'], f: ['Margaret','Ingibiorg','Bethoc','Gruoch','Sybilla'], houses: ['Dunkeld','Alpin','Moray','Atholl'] },
  welsh: { m: ['Bleddyn','Rhys','Gruffydd','Owain','Cadwgan','Maredudd','Iorwerth','Cynfyn','Trahaearn'], f: ['Gwenllian','Nest','Angharad','Elen'], houses: ['Mathrafal','Gwynedd','Deheubarth','Powys'] },
  irish: { m: ['Murchad','Diarmait','Toirdelbach','Conchobar','Domnall','Ruaidri','Aed','Donnchad','Muirchertach','Enna'], f: ['Mor','Gormlaith','Derbforgaill','Aoife','Dubchoblaig'], houses: ['Ui Chennselaig','Ui Briain','Ui Neill','Ui Conchobair','MacMurrough'] },
  cornish: { m: ['Cadoc','Ryw','Conan','Alan','Hoel'], f: ['Elen','Morgause','Isolde'], houses: ['Cornwall','Dumnonia'] }
};

export const TITLE_RANK_NAME = { county: 'Count', duchy: 'Duke', kingdom: 'King', empire: 'Emperor' };
export const TITLE_RANK_NAME_F = { county: 'Countess', duchy: 'Duchess', kingdom: 'Queen', empire: 'Empress' };

export const AI_NAMES = ['bold','cautious','scheming','pious','greedy','honourable','cruel','patient'];

export const DIFFICULTY = ['Very Easy','Easy','Moderate','Hard','Very Hard'];
