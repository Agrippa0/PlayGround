// Deterministic pixel portraits and heraldry.
const SKIN = ['#f0c49a', '#e3b083', '#d29a6c', '#bf8558', '#a96d47', '#8c5638'];
const HAIR = ['#2b1b12', '#4a2d18', '#6b4520', '#966028', '#c58a45', '#d8c8a8', '#7a2e1a'];
const CLOTH_DARK = ['#1d242b', '#252027', '#1c2a26', '#2b211b', '#22252e'];
const ACCENTS = ['#e8c574', '#efe3bd', '#c8d4d0', '#c96a5a', '#7d9a86', '#9b86b5'];

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < String(str).length; i++) h = Math.imul(h ^ String(str).charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}

function hexRgb(hex) {
  const h = (hex || '#8a7a5a').replace('#', '');
  const n = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
}

export function shade(hex, amount) {
  const [r, g, b] = hexRgb(hex);
  const f = v => Math.max(0, Math.min(255, Math.round(v + amount)));
  return '#' + [f(r), f(g), f(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}

export function mix(hexA, hexB, t = 0.5) {
  const a = hexRgb(hexA), b = hexRgb(hexB);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}

function rect(x, y, w = 1, h = 1, fill = '#000') {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
}

// 16x16 portrait. Rulers wear crowns; women may wear veils; men may grow beards.
export function portraitSVG(ch, opts = {}) {
  if (!ch) return '';
  const age = opts.age ?? ch.ageYears ?? 30;
  const seed = hashString((ch.id || '') + (ch.name || '') + (ch.dynasty || ''));
  const skin = SKIN[seed % SKIN.length];
  const skinShade = shade(skin, -28);
  const hairColor = age > 55 ? HAIR[5] : HAIR[(seed >> 4) % (HAIR.length - 1)];
  const hairShade = shade(hairColor, -22);
  const cloth = opts.cloth || CLOTH_DARK[(seed >> 8) % CLOTH_DARK.length];
  const accent = opts.accent || ACCENTS[(seed >> 12) % ACCENTS.length];
  const eye = '#201a16';
  const isRuler = !!ch.isRuler;
  const female = ch.gender === 'f';
  const beard = !female && ((seed >> 5) % 3 === 0 || age > 34);
  const old = age > 52;
  const veil = female && ((seed >> 6) % 2 === 0);
  const longHair = female || ((seed >> 7) % 4 === 0);
  const scar = (seed >> 9) % 7 === 0;
  const out = [];

  // Background: quiet heraldic dither.
  const bgA = shade(mix(opts.realmColor || '#3d4650', '#151a1f', 0.62), 0);
  const bgB = shade(bgA, -12);
  out.push(rect(0, 0, 16, 16, bgA));
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if ((x + y * 3) % 7 === 0) out.push(rect(x, y, 1, 1, bgB));
    }
  }
  // Halo / frame light.
  out.push(rect(2, 1, 12, 1, shade(bgA, 14)));
  out.push(rect(1, 12, 14, 1, shade(bgA, 10)));

  // Shoulders and torso.
  out.push(rect(2, 13, 12, 3, cloth));
  out.push(rect(3, 12, 10, 1, cloth));
  out.push(rect(4, 11, 8, 1, skinShade));
  out.push(rect(4, 12, 8, 1, accent));
  out.push(rect(3, 14, 10, 2, shade(cloth, -12)));
  out.push(rect(0, 13, 2, 3, shade(cloth, -18)));
  out.push(rect(14, 13, 2, 3, shade(cloth, -18)));
  out.push(rect(6, 13, 4, 2, accent));
  out.push(rect(7, 14, 2, 1, shade(accent, -22)));

  // Neck.
  out.push(rect(6, 10, 4, 2, skinShade));

  // Head.
  out.push(rect(4, 4, 8, 7, skin));
  out.push(rect(3, 6, 1, 3, skinShade));
  out.push(rect(12, 6, 1, 3, skinShade));
  out.push(rect(5, 4, 6, 1, shade(skin, 10)));
  out.push(rect(4, 10, 8, 1, skinShade));

  // Hair.
  if (longHair) {
    out.push(rect(3, 3, 10, 2, hairColor));
    out.push(rect(2, 4, 2, 7, hairColor));
    out.push(rect(12, 4, 2, 7, hairColor));
    out.push(rect(2, 8, 1, 3, hairShade));
    out.push(rect(13, 8, 1, 3, hairShade));
    out.push(rect(4, 3, 8, 1, shade(hairColor, 16)));
  } else {
    out.push(rect(3, 3, 10, 2, hairColor));
    out.push(rect(3, 5, 1, 2, hairColor));
    out.push(rect(12, 5, 1, 2, hairColor));
    out.push(rect(4, 3, 8, 1, shade(hairColor, 18)));
  }
  if (old) {
    out.push(rect(3, 3, 2, 1, hairShade));
    out.push(rect(11, 3, 2, 1, hairShade));
  }

  // Brows, eyes, nose, mouth.
  out.push(rect(5, 6, 2, 1, hairShade));
  out.push(rect(9, 6, 2, 1, hairShade));
  out.push(rect(5, 7, 1, 1, eye));
  out.push(rect(10, 7, 1, 1, eye));
  out.push(rect(5, 7, 1, 1, eye));
  out.push(rect(10, 7, 1, 1, eye));
  out.push(rect(7, 7, 2, 1, skinShade));
  out.push(rect(7, 8, 2, 1, shade(skin, -16)));
  out.push(rect(6, 9, 4, 1, '#8a4c3a'));
  out.push(rect(7, 9, 2, 1, shade('#8a4c3a', 12)));

  if (beard) {
    out.push(rect(4, 9, 8, 1, hairColor));
    out.push(rect(5, 10, 6, 1, hairColor));
    out.push(rect(6, 11, 4, 1, hairShade));
    out.push(rect(7, 9, 2, 1, '#8a4c3a'));
    out.push(rect(6, 8, 4, 1, hairColor));
  }
  if (scar) {
    out.push(rect(10, 5, 1, 1, shade(skin, -38)));
    out.push(rect(9, 6, 1, 1, shade(skin, -38)));
  }

  // Headwear.
  if (isRuler) {
    out.push(rect(3, 1, 10, 2, '#c9a24a'));
    out.push(rect(3, 3, 10, 1, '#8a6428'));
    out.push(rect(4, 0, 1, 2, '#e8c574'));
    out.push(rect(7, 0, 2, 2, '#e8c574'));
    out.push(rect(11, 0, 1, 2, '#e8c574'));
    out.push(rect(5, 2, 1, 1, '#b03a3a'));
    out.push(rect(10, 2, 1, 1, '#3a6a8a'));
  } else if (veil) {
    out.push(rect(3, 2, 10, 2, shade(accent, -34)));
    out.push(rect(2, 4, 1, 8, shade(accent, -34)));
    out.push(rect(13, 4, 1, 8, shade(accent, -34)));
    out.push(rect(4, 2, 8, 1, accent));
  } else if (female) {
    out.push(rect(3, 2, 10, 1, '#c9a24a'));
    out.push(rect(7, 2, 2, 1, '#e8c574'));
  }

  return `<svg class="pixel-portrait" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-label="${escapeAttr(ch.name || 'Portrait')}">${out.join('')}</svg>`;
}

// 16x20 shield with simple heraldic charges.
const SHIELD_ROWS = [
  '..############..',
  '.##############.',
  '################',
  '################',
  '################',
  '################',
  '################',
  '################',
  '.##############.',
  '.##############.',
  '..############..',
  '..############..',
  '...##########...',
  '...##########...',
  '....########....',
  '....########....',
  '.....######.....',
  '.....######.....',
  '......####......',
  '.......##.......'
];

export function coatSVG(realm, opts = {}) {
  if (!realm) return '';
  const seed = hashString(realm.id || realm.name || '');
  const field = realm.color || '#8a7a5a';
  const chargeColors = ['#e8c574', '#efe3bd', '#23201c', '#b03a3a', '#3e6a62', '#7a8ab5'];
  const charge = opts.charge || chargeColors[(seed >> 3) % chargeColors.length];
  const mode = (seed >> 7) % 8;
  const dark = shade(field, -38);
  const light = shade(field, 18);
  const out = [];
  const W = 16, H = 20;

  for (let y = 0; y < H; y++) {
    const row = SHIELD_ROWS[y] || '';
    for (let x = 0; x < W; x++) {
      if (row[x] !== '#') continue;
      let color = field;
      const edge = x === 0 || x === W - 1 || y === 0 || y === H - 1 ||
        (SHIELD_ROWS[y - 1] && SHIELD_ROWS[y - 1][x] !== '#') ||
        (SHIELD_ROWS[y + 1] && SHIELD_ROWS[y + 1][x] !== '#') ||
        (row[x - 1] !== '#') || (row[x + 1] !== '#');
      if (edge) { out.push(rect(x, y, 1, 1, '#17130f')); continue; }
      const innerEdge = (x === 1 || x === W - 2 || y === 1) || (row[x - 1] !== '#') || (row[x + 1] !== '#');
      if (innerEdge) color = '#c9a24a';

      switch (mode) {
        case 0: if (x >= 7 && x <= 8) color = charge; break;
        case 1: if (y >= 8 && y <= 10) color = charge; break;
        case 2: if (Math.abs(x - 7.5) < 5.5 && Math.abs((x - 7.5) - (y - 7)) < 2.2) color = charge; break;
        case 3: if (Math.abs(x - 7.5) < 1.6 || Math.abs(y - 9) < 1.6) color = charge; break;
        case 4: if ((x < 8 && y < 10) || (x >= 8 && y >= 10)) color = charge; break;
        case 5: if (Math.abs(x - 7.5) + Math.abs(y - 9) < 5) color = charge; break;
        case 6: if (y % 5 < 2) color = shade(field, -18); else if (x >= 7 && x <= 8) color = charge; break;
        case 7: if (Math.abs((x - 7.5) - (y - 9)) < 1.5 || Math.abs((x - 7.5) + (y - 9)) < 1.5) color = charge; break;
      }
      // Gentle left-lit field.
      if (color === field && x < 3) color = light;
      if (color === field && x > 12) color = shade(field, -10);
      out.push(rect(x, y, 1, 1, color));
    }
  }
  // Top border highlight.
  out.push(rect(2, 0, 12, 1, '#e0bd68'));
  return `<svg class="pixel-coat" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges" aria-label="${escapeAttr(realm.short || realm.name || 'Arms')}">${out.join('')}</svg>`;
}

function escapeAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function rankGlyph(rank) {
  return { empire: '♛', kingdom: '♚', duchy: '♦', county: '•' }[rank] || '•';
}

export function avatarFor(ch, realm, size = 44) {
  return `<span class="avatar" style="--avatar-size:${size}px">${portraitSVG(ch, { realmColor: realm?.color })}</span>`;
}

export function coatFor(realm, size = 28) {
  return `<span class="coat" style="--coat-size:${size}px">${coatSVG(realm)}</span>`;
}
