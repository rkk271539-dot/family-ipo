import { SeededRNG } from '../engine/rng.js';

export const SKIN_TONES = [
  { id: 'porcelain', name: 'Porcelain', base: '#fde2d2', shade: '#ecc0aa', blush: '#f29b91' },
  { id: 'fair', name: 'Fair Warm', base: '#f7d1b9', shade: '#e0ae90', blush: '#ea8d84' },
  { id: 'ivory', name: 'Golden Ivory', base: '#ecc19c', shade: '#d19b72', blush: '#df8578' },
  { id: 'wheat', name: 'Wheatish', base: '#dda77f', shade: '#be8359', blush: '#d17368' },
  { id: 'olive', name: 'Warm Olive', base: '#cf956b', shade: '#ae7248', blush: '#c6685e' },
  { id: 'caramel', name: 'Caramel', base: '#b97c52', shade: '#965a34', blush: '#b45a52' },
  { id: 'chestnut', name: 'Chestnut', base: '#945b39', shade: '#734022', blush: '#994c47' },
  { id: 'espresso', name: 'Deep Espresso', base: '#6b3e26', shade: '#4d2815', blush: '#7b3c3a' },
];

export const HAIR_COLORS = [
  { id: 'jet', name: 'Jet Black', main: '#16161d', hi: '#2f3040' },
  { id: 'espresso', name: 'Dark Espresso', main: '#2a1c17', hi: '#493129' },
  { id: 'chestnut', name: 'Chestnut', main: '#4f2c1d', hi: '#74442f' },
  { id: 'auburn', name: 'Auburn', main: '#722f22', hi: '#9a4534' },
  { id: 'honey', name: 'Honey Blonde', main: '#a87e43', hi: '#cea462' },
  { id: 'silver', name: 'Silver Frost', main: '#9ca3af', hi: '#d1d5db' },
  { id: 'burgundy', name: 'Burgundy Wine', main: '#4c1427', hi: '#78223f' },
  { id: 'midnight', name: 'Midnight Indigo', main: '#181c36', hi: '#2e3666' },
];

export const EYE_COLORS = [
  { id: 'dark_brown', name: 'Dark Brown', color: '#2b1b12' },
  { id: 'hazel', name: 'Hazel', color: '#6b4c24' },
  { id: 'amber', name: 'Amber', color: '#9c661f' },
  { id: 'emerald', name: 'Emerald', color: '#256b52' },
  { id: 'steel_blue', name: 'Steel Blue', color: '#335c81' },
  { id: 'slate', name: 'Slate Grey', color: '#4b5563' },
];

export const LIP_COLORS_FEMALE = [
  { id: 'natural', name: 'Natural Rose', color: '#c46f6d' },
  { id: 'berry', name: 'Velvet Berry', color: '#942e48' },
  { id: 'crimson', name: 'Classic Crimson', color: '#b52836' },
  { id: 'coral', name: 'Warm Coral', color: '#cc5c50' },
  { id: 'plum', name: 'Deep Plum', color: '#6f243d' },
  { id: 'nude', name: 'Soft Peach', color: '#cb8374' },
];

export const OUTFIT_COLORS = [
  { id: 'obsidian', name: 'Obsidian', main: '#1e222d', accent: '#3b4254' },
  { id: 'navy', name: 'Midnight Navy', main: '#172542', accent: '#2c4476' },
  { id: 'emerald', name: 'Emerald', main: '#123c33', accent: '#1f6455' },
  { id: 'crimson', name: 'Burgundy', main: '#4d1927', accent: '#7a293f' },
  { id: 'charcoal', name: 'Charcoal', main: '#2b2d34', accent: '#4c505c' },
  { id: 'gold', name: 'Champagne Gold', main: '#574627', accent: '#947842' },
  { id: 'ivory', name: 'Pearl Ivory', main: '#d8d5cd', accent: '#a8a298' },
  { id: 'indigo', name: 'Royal Indigo', main: '#29224d', accent: '#4a3d88' },
];

export const BG_STYLES = [
  { id: 'cyber', name: 'Cyber Slate', top: '#141c2f', bot: '#090d16', glow: '#38bdf8' },
  { id: 'emerald', name: 'Bull Emerald', top: '#0f2822', bot: '#081210', glow: '#10b981' },
  { id: 'gold', name: 'Sovereign Gold', top: '#2b2210', bot: '#120e07', glow: '#eab308' },
  { id: 'crimson', name: 'Velvet Noir', top: '#2c121b', bot: '#12080c', glow: '#f43f5e' },
  { id: 'violet', name: 'Neon Dusk', top: '#221538', bot: '#0c0816', glow: '#a855f7' },
];

export const FEMALE_HAIR_STYLES = [
  'long_wavy',
  'sleek_bob',
  'high_bun',
  'side_swept',
  'shoulder_layers',
  'ponytail',
  'curls',
  'braided_crown',
];

export const MALE_HAIR_STYLES = [
  'side_part',
  'textured_crop',
  'slick_back',
  'curly_top',
  'executive_sweep',
  'buzz_fade',
  'messy_waves',
];

export const FACIAL_HAIR_STYLES = [
  'clean',
  'stubble',
  'trimmed_beard',
  'goatee',
  'mustache',
];

export const GLASSES_STYLES = ['none', 'sleek', 'round', 'aviator', 'cat_eye'];
export const FACE_SHAPES = ['oval', 'heart', 'angular', 'round'];
export const FEMALE_ACCESSORIES = ['none', 'pearls', 'gold_hoops', 'diamond_studs', 'choker'];
export const FEMALE_OUTFITS = ['silk_blouse', 'evening_gown', 'blazer', 'sari_drape'];
export const MALE_OUTFITS = ['suit_tie', 'turtleneck', 'open_blazer', 'vest_shirt'];

export function deriveTraitsFromSeed(seed, gender = 'female') {
  const rng = new SeededRNG(`PORTRAIT_${gender}_${seed}`);
  const isFemale = gender === 'female';

  return {
    gender,
    skinTone: rng.randInt(0, SKIN_TONES.length - 1),
    faceShape: rng.pick(FACE_SHAPES),
    hairStyle: rng.pick(isFemale ? FEMALE_HAIR_STYLES : MALE_HAIR_STYLES),
    hairColor: rng.randInt(0, HAIR_COLORS.length - 1),
    eyeColor: rng.randInt(0, EYE_COLORS.length - 1),
    eyeTilt: rng.randInt(-2, 2),
    lipColor: isFemale ? rng.randInt(0, LIP_COLORS_FEMALE.length - 1) : 0,
    facialHair: isFemale ? 'clean' : rng.weightedPick(FACIAL_HAIR_STYLES, [35, 25, 22, 10, 8]),
    glasses: rng.weightedPick(GLASSES_STYLES, isFemale ? [72, 10, 6, 4, 8] : [65, 16, 8, 11, 0]),
    accessory: isFemale ? rng.pick(FEMALE_ACCESSORIES) : 'none',
    outfit: rng.pick(isFemale ? FEMALE_OUTFITS : MALE_OUTFITS),
    outfitColor: rng.randInt(0, OUTFIT_COLORS.length - 1),
    bgStyle: rng.randInt(0, BG_STYLES.length - 1),
    expression: rng.weightedPick(['calm', 'smile', 'confident'], [35, 45, 20]),
  };
}

function getFacePath(shape) {
  switch (shape) {
    case 'angular':
      return 'M35,48 C35,28 65,28 65,48 L64,65 C63,75 56,82 50,83 C44,82 37,75 36,65 Z';
    case 'heart':
      return 'M34,47 C34,27 66,27 66,47 C66,61 58,78 50,82 C42,78 34,61 34,47 Z';
    case 'round':
      return 'M33,50 C33,28 67,28 67,50 C67,69 59,82 50,82 C41,82 33,69 33,50 Z';
    case 'oval':
    default:
      return 'M34,49 C34,27 66,27 66,49 C66,68 58,82 50,82 C42,82 34,68 34,49 Z';
  }
}

function renderBackHair(style, hc) {
  switch (style) {
    case 'long_wavy':
      return `
        <path d="M27,46 C24,62 21,80 24,98 L76,98 C79,80 76,62 73,46 C71,22 29,22 27,46 Z" fill="${hc.main}" />
        <path d="M27,54 C24,70 23,84 26,98 L33,98 C30,82 31,66 33,54 Z" fill="${hc.hi}" opacity="0.35" />
        <path d="M73,54 C76,70 77,84 74,98 L67,98 C70,82 69,66 67,54 Z" fill="${hc.hi}" opacity="0.35" />
      `;
    case 'sleek_bob':
      return `<path d="M28,45 C25,62 26,74 32,81 L68,81 C74,74 75,62 72,45 C70,22 30,22 28,45 Z" fill="${hc.main}" />`;
    case 'high_bun':
      return `
        <circle cx="50" cy="18" r="11" fill="${hc.main}" />
        <path d="M42,15 C46,11 54,11 58,15" stroke="${hc.hi}" stroke-width="1.8" fill="none" opacity="0.6" />
        <ellipse cx="50" cy="44" rx="19" ry="20" fill="${hc.main}" />
      `;
    case 'ponytail':
      return `
        <path d="M62,38 C76,42 82,66 77,94 L66,94 C69,72 67,52 58,44 Z" fill="${hc.main}" />
        <ellipse cx="50" cy="44" rx="19" ry="20" fill="${hc.main}" />
      `;
    case 'curls':
      return `
        <g fill="${hc.main}">
          <circle cx="30" cy="46" r="10"/><circle cx="70" cy="46" r="10"/>
          <circle cx="27" cy="60" r="10"/><circle cx="73" cy="60" r="10"/>
          <circle cx="29" cy="74" r="9"/><circle cx="71" cy="74" r="9"/>
          <circle cx="34" cy="86" r="8"/><circle cx="66" cy="86" r="8"/>
          <ellipse cx="50" cy="40" rx="21" ry="18"/>
        </g>
      `;
    case 'shoulder_layers':
    case 'side_swept':
      return `<path d="M28,46 C25,64 25,84 29,96 L71,96 C75,84 75,64 72,46 C70,22 30,22 28,46 Z" fill="${hc.main}" />`;
    case 'braided_crown':
      return `
        <ellipse cx="50" cy="44" rx="20" ry="20" fill="${hc.main}" />
        <path d="M31,55 L28,96 L36,96 L37,62 Z" fill="${hc.main}" />
      `;
    default:
      return `<ellipse cx="50" cy="42" rx="18" ry="17" fill="${hc.main}" />`;
  }
}

function renderFrontHair(style, hc, isFemale) {
  if (isFemale) {
    switch (style) {
      case 'sleek_bob':
        return `
          <path d="M30,45 C30,25 70,25 70,45 C66,34 58,31 50,33 C42,31 34,34 30,45 Z" fill="${hc.main}" />
          <path d="M36,32 C45,27 57,27 65,33" stroke="${hc.hi}" stroke-width="1.4" fill="none" opacity="0.5"/>
        `;
      case 'side_swept':
        return `
          <path d="M30,48 C30,24 70,24 70,46 C62,32 45,35 34,47 Z" fill="${hc.main}" />
          <path d="M34,34 C46,27 60,29 67,38" stroke="${hc.hi}" stroke-width="1.6" fill="none" opacity="0.5"/>
        `;
      case 'high_bun':
      case 'ponytail':
        return `
          <path d="M32,46 C32,26 68,26 68,46 C64,34 55,32 50,34 C45,32 36,34 32,46 Z" fill="${hc.main}" />
        `;
      case 'curls':
        return `
          <path d="M31,45 C32,25 68,25 69,45 C63,34 56,33 50,35 C44,33 37,34 31,45 Z" fill="${hc.main}" />
          <circle cx="35" cy="35" r="5" fill="${hc.main}"/>
          <circle cx="65" cy="35" r="5" fill="${hc.main}"/>
        `;
      case 'braided_crown':
        return `
          <path d="M31,44 C33,24 67,24 69,44 C64,33 55,31 50,33 C45,31 36,33 31,44 Z" fill="${hc.main}" />
          <path d="M33,34 Q50,25 67,34" stroke="${hc.hi}" stroke-width="2.5" stroke-dasharray="3 2" fill="none" opacity="0.7"/>
        `;
      default: // long_wavy, shoulder_layers
        return `
          <path d="M31,48 C31,24 69,24 69,48 C65,34 56,31 50,35 C44,31 35,34 31,48 Z" fill="${hc.main}" />
          <path d="M36,30 C44,26 56,26 64,31" stroke="${hc.hi}" stroke-width="1.5" fill="none" opacity="0.45"/>
        `;
    }
  }

  // Male hairstyles
  switch (style) {
    case 'slick_back':
      return `
        <path d="M32,45 C31,24 69,24 68,45 C66,33 58,29 50,29 C42,29 34,33 32,45 Z" fill="${hc.main}" />
        <path d="M38,29 L43,24 M49,28 L50,23 M60,29 L56,24" stroke="${hc.hi}" stroke-width="1.4" opacity="0.6"/>
      `;
    case 'curly_top':
      return `
        <g fill="${hc.main}">
          <circle cx="38" cy="30" r="6"/><circle cx="46" cy="27" r="7"/>
          <circle cx="55" cy="27" r="7"/><circle cx="62" cy="31" r="6"/>
          <path d="M32,45 C32,30 68,30 68,45 C64,35 36,35 32,45 Z"/>
        </g>
      `;
    case 'buzz_fade':
      return `
        <path d="M33,44 C33,27 67,27 67,44 C64,34 57,31 50,31 C43,31 36,34 33,44 Z" fill="${hc.main}" opacity="0.9"/>
      `;
    case 'executive_sweep':
      return `
        <path d="M32,45 C30,22 68,20 69,44 C62,31 44,30 34,42 Z" fill="${hc.main}" />
        <path d="M36,28 C46,23 58,24 65,30" stroke="${hc.hi}" stroke-width="1.6" fill="none" opacity="0.6"/>
      `;
    case 'messy_waves':
      return `
        <path d="M31,46 C30,24 70,24 69,46 C64,36 59,39 54,34 C48,38 42,35 37,39 Z" fill="${hc.main}" />
      `;
    case 'textured_crop':
      return `
        <path d="M32,44 C32,25 68,25 68,44 L64,37 L58,39 L52,35 L46,39 L40,36 L35,39 Z" fill="${hc.main}" />
      `;
    case 'side_part':
    default:
      return `
        <path d="M32,45 C31,24 69,24 68,45 C65,34 55,32 45,34 C39,35 35,38 32,45 Z" fill="${hc.main}" />
        <path d="M40,28 C48,25 58,26 64,32" stroke="${hc.hi}" stroke-width="1.4" fill="none" opacity="0.5"/>
      `;
  }
}

function renderFacialHair(style, hc, skin) {
  switch (style) {
    case 'stubble':
      return `<path d="M35,58 C36,74 44,82 50,82 C56,82 64,74 65,58 C62,67 56,70 50,70 C44,70 38,67 35,58 Z" fill="${hc.main}" opacity="0.22"/>`;
    case 'trimmed_beard':
      return `
        <path d="M34,56 C34,74 43,84 50,84 C57,84 66,74 66,56 C63,65 57,68 50,68 C43,68 37,65 34,56 Z" fill="${hc.main}" opacity="0.92"/>
        <path d="M44,69 Q50,66 56,69 Q53,73 50,73 Q47,73 44,69 Z" fill="${skin.base}" opacity="0.25"/>
      `;
    case 'goatee':
      return `
        <path d="M43,67 Q50,65 57,67 C58,76 54,83 50,83 C46,83 42,76 43,67 Z" fill="${hc.main}" opacity="0.9"/>
      `;
    case 'mustache':
      return `
        <path d="M41,66 Q46,63 50,65 Q54,63 59,66 Q55,68 50,67 Q45,68 41,66 Z" fill="${hc.main}" />
      `;
    default:
      return '';
  }
}

function renderGlasses(style) {
  switch (style) {
    case 'sleek':
      return `
        <g stroke="#d1d5db" stroke-width="1.3" fill="rgba(56,189,248,0.08)">
          <rect x="36" y="47" width="11.5" height="7" rx="1.8"/>
          <rect x="52.5" y="47" width="11.5" height="7" rx="1.8"/>
          <line x1="47.5" y1="50" x2="52.5" y2="50"/>
        </g>
      `;
    case 'round':
      return `
        <g stroke="#eab308" stroke-width="1.2" fill="rgba(255,255,255,0.06)">
          <circle cx="41.5" cy="50.5" r="5.5"/>
          <circle cx="58.5" cy="50.5" r="5.5"/>
          <line x1="47" y1="50.5" x2="53" y2="50.5"/>
        </g>
      `;
    case 'aviator':
      return `
        <g stroke="#9ca3af" stroke-width="1.2" fill="rgba(16,185,129,0.10)">
          <path d="M35.5,47 L47.5,47 L46.5,54 C44,56 38,56 36.5,53 Z"/>
          <path d="M52.5,47 L64.5,47 L63.5,53 C62,56 56,56 53.5,54 Z"/>
          <line x1="47.5" y1="48" x2="52.5" y2="48"/>
        </g>
      `;
    case 'cat_eye':
      return `
        <g stroke="#f43f5e" stroke-width="1.3" fill="rgba(244,63,94,0.07)">
          <path d="M34.5,46 L47.5,48 L46,54 C42,55 37,54 36,51 Z"/>
          <path d="M65.5,46 L52.5,48 L54,54 C58,55 63,54 64,51 Z"/>
          <line x1="47.5" y1="49" x2="52.5" y2="49"/>
        </g>
      `;
    default:
      return '';
  }
}

function renderOutfit(outfit, oc, isFemale, skin) {
  if (isFemale) {
    switch (outfit) {
      case 'evening_gown':
        return `
          <path d="M18,100 C20,84 34,82 40,86 L50,94 L60,86 C66,82 80,84 82,100 Z" fill="${oc.main}"/>
          <path d="M39,86 L50,95 L61,86" stroke="${oc.accent}" stroke-width="1.8" fill="none"/>
        `;
      case 'blazer':
        return `
          <path d="M16,100 C18,82 32,79 42,81 L50,96 L58,81 C68,79 82,82 84,100 Z" fill="${oc.main}"/>
          <path d="M41,81 L48,96 L44,100 M59,81 L52,96 L56,100" fill="${oc.accent}"/>
        `;
      case 'sari_drape':
        return `
          <path d="M17,100 C19,83 34,80 42,83 L58,83 C66,80 81,83 83,100 Z" fill="${oc.main}"/>
          <path d="M26,100 L64,82 L75,85 L44,100 Z" fill="${oc.accent}" opacity="0.9"/>
        `;
      case 'silk_blouse':
      default:
        return `
          <path d="M18,100 C20,83 33,80 42,82 L50,90 L58,82 C67,80 80,83 82,100 Z" fill="${oc.main}"/>
          <path d="M41,82 L50,91 L59,82" stroke="${oc.accent}" stroke-width="1.4" fill="none"/>
        `;
    }
  }

  // Male outfits
  switch (outfit) {
    case 'turtleneck':
      return `
        <path d="M15,100 C17,82 32,79 41,80 L59,80 C68,79 83,82 85,100 Z" fill="${oc.main}"/>
        <rect x="41" y="75" width="18" height="9" rx="2" fill="${oc.accent}"/>
      `;
    case 'open_blazer':
      return `
        <path d="M15,100 C17,82 32,79 42,81 L50,95 L58,81 C68,79 83,82 85,100 Z" fill="${oc.main}"/>
        <path d="M43,81 L50,96 L57,81 Z" fill="#e5e7eb"/>
      `;
    case 'vest_shirt':
      return `
        <path d="M15,100 C17,82 32,79 42,81 L58,81 C68,79 83,82 85,100 Z" fill="#e2e8f0"/>
        <path d="M26,100 L35,81 L44,94 L56,94 L65,81 L74,100 Z" fill="${oc.main}"/>
      `;
    case 'suit_tie':
    default:
      return `
        <path d="M15,100 C17,82 32,79 42,81 L50,95 L58,81 C68,79 83,82 85,100 Z" fill="${oc.main}"/>
        <path d="M42,81 L50,95 L58,81 Z" fill="#f1f5f9"/>
        <path d="M48.5,83 L51.5,83 L52.5,96 L50,99 L47.5,96 Z" fill="${oc.accent}"/>
      `;
  }
}

function renderAccessory(acc) {
  switch (acc) {
    case 'pearls':
      return `
        <circle cx="33" cy="60" r="1.7" fill="#f8fafc"/>
        <circle cx="67" cy="60" r="1.7" fill="#f8fafc"/>
        <g fill="#f1f5f9">
          <circle cx="43" cy="83" r="1.4"/><circle cx="46.5" cy="84.5" r="1.4"/>
          <circle cx="50" cy="85" r="1.5"/><circle cx="53.5" cy="84.5" r="1.4"/>
          <circle cx="57" cy="83" r="1.4"/>
        </g>
      `;
    case 'gold_hoops':
      return `
        <circle cx="32.5" cy="61" r="3.2" stroke="#fbbf24" stroke-width="1.2" fill="none"/>
        <circle cx="67.5" cy="61" r="3.2" stroke="#fbbf24" stroke-width="1.2" fill="none"/>
      `;
    case 'diamond_studs':
      return `
        <polygon points="33,58 34.6,60 33,62 31.4,60" fill="#e0f2fe"/>
        <polygon points="67,58 68.6,60 67,62 65.4,60" fill="#e0f2fe"/>
      `;
    case 'choker':
      return `<path d="M42,78 Q50,81 58,78" stroke="#1e293b" stroke-width="2.2" fill="none"/>
              <circle cx="50" cy="80" r="1.5" fill="#eab308"/>`;
    default:
      return '';
  }
}

/**
 * Render rich SVG portrait (or custom photo img) as an HTML string.
 */
export function renderPortraitHTML({
  gender = 'female',
  seed = 'default',
  traits = null,
  customPhoto = null,
  size = 64,
  className = '',
  attributes = null,
} = {}) {
  if (customPhoto) {
    return `<img src="${customPhoto}" alt="Portrait" class="portrait-img ${className}" style="width:${size}px;height:${size}px;object-fit:cover;border-radius:inherit;" />`;
  }

  const t = traits ? { ...deriveTraitsFromSeed(seed, gender), ...traits } : deriveTraitsFromSeed(seed, gender);
  const isFemale = t.gender === 'female';
  const skin = SKIN_TONES[t.skinTone % SKIN_TONES.length];
  const hc = HAIR_COLORS[t.hairColor % HAIR_COLORS.length];
  const ec = EYE_COLORS[t.eyeColor % EYE_COLORS.length];
  const oc = OUTFIT_COLORS[t.outfitColor % OUTFIT_COLORS.length];
  const bg = BG_STYLES[t.bgStyle % BG_STYLES.length];
  const lipColor = isFemale
    ? LIP_COLORS_FEMALE[t.lipColor % LIP_COLORS_FEMALE.length].color
    : skin.shade;

  const uid = `p_${Math.abs(
    String(seed)
      .split('')
      .reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)
  )}_${Math.floor(Math.random() * 10000)}`;

  const moodVal = attributes?.mood ?? 70;
  const stressVal = attributes?.stress ?? 20;
  const expr = stressVal > 70 ? 'calm' : moodVal > 72 ? 'smile' : t.expression;

  const mouthPath =
    expr === 'smile'
      ? 'M44,68 Q50,72.5 56,68'
      : expr === 'confident'
      ? 'M45,68.5 Q51,71 56,67.5'
      : 'M45,68.5 Q50,69.5 55,68.5';

  const blushOpacity = isFemale ? (attributes?.looks > 75 ? '0.32' : '0.22') : '0.08';

  return `
<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="portrait-svg ${className}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Character Portrait">
  <defs>
    <linearGradient id="${uid}_bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${bg.top}"/>
      <stop offset="100%" stop-color="${bg.bot}"/>
    </linearGradient>
    <radialGradient id="${uid}_glow" cx="50%" cy="42%" r="55%">
      <stop offset="0%" stop-color="${bg.glow}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${bg.glow}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="100" height="100" fill="url(#${uid}_bg)"/>
  <rect width="100" height="100" fill="url(#${uid}_glow)"/>

  ${isFemale ? renderBackHair(t.hairStyle, hc) : ''}

  <!-- Neck & Collar Shadow -->
  <path d="M42,72 L42,88 L58,88 L58,72 Z" fill="${skin.shade}"/>
  <path d="M43,72 L43,82 Q50,86 57,82 L57,72 Z" fill="#000" opacity="0.14"/>

  <!-- Outfit -->
  ${renderOutfit(t.outfit, oc, isFemale, skin)}

  <!-- Ears -->
  <ellipse cx="33.5" cy="54" rx="3" ry="5" fill="${skin.shade}"/>
  <ellipse cx="66.5" cy="54" rx="3" ry="5" fill="${skin.shade}"/>

  <!-- Face Base -->
  <path d="${getFacePath(t.faceShape)}" fill="${skin.base}"/>
  <path d="${getFacePath(t.faceShape)}" fill="none" stroke="${skin.shade}" stroke-width="0.9" opacity="0.6"/>

  <!-- Subtle Cheek Shading / Blush -->
  <ellipse cx="40" cy="59" rx="4.5" ry="2.6" fill="${skin.blush}" opacity="${blushOpacity}"/>
  <ellipse cx="60" cy="59" rx="4.5" ry="2.6" fill="${skin.blush}" opacity="${blushOpacity}"/>

  <!-- Facial Hair (Men) -->
  ${!isFemale ? renderFacialHair(t.facialHair, hc, skin) : ''}

  <!-- Eyes -->
  <g>
    <ellipse cx="42" cy="50" rx="4.2" ry="${isFemale ? 2.9 : 2.5}" fill="#f8fafc"/>
    <ellipse cx="58" cy="50" rx="4.2" ry="${isFemale ? 2.9 : 2.5}" fill="#f8fafc"/>
    <circle cx="42.2" cy="50" r="2.2" fill="${ec.color}"/>
    <circle cx="58.2" cy="50" r="2.2" fill="${ec.color}"/>
    <circle cx="42.2" cy="50" r="1.1" fill="#09090b"/>
    <circle cx="58.2" cy="50" r="1.1" fill="#09090b"/>
    <circle cx="43.1" cy="49.1" r="0.65" fill="#ffffff"/>
    <circle cx="59.1" cy="49.1" r="0.65" fill="#ffffff"/>
    <!-- Upper Eyelash / Lid Line -->
    <path d="M37.5,49.2 Q42,46.2 46.5,49.2" stroke="#18181b" stroke-width="${isFemale ? 1.5 : 1.1}" fill="none" stroke-linecap="round"/>
    <path d="M53.5,49.2 Q58,46.2 62.5,49.2" stroke="#18181b" stroke-width="${isFemale ? 1.5 : 1.1}" fill="none" stroke-linecap="round"/>
  </g>

  <!-- Eyebrows -->
  <path d="M37,44.5 Q42,42 46.5,44" stroke="${hc.main}" stroke-width="${isFemale ? 1.3 : 1.9}" fill="none" stroke-linecap="round"/>
  <path d="M53.5,44 Q58,42 63,44.5" stroke="${hc.main}" stroke-width="${isFemale ? 1.3 : 1.9}" fill="none" stroke-linecap="round"/>

  <!-- Nose -->
  <path d="M50,50 L48.8,60 Q50,61.5 51.8,60" stroke="${skin.shade}" stroke-width="1.2" fill="none" stroke-linecap="round"/>

  <!-- Lips -->
  ${
    isFemale
      ? `<path d="M44,68 Q47,66 50,67.2 Q53,66 56,68 Q50,72.2 44,68 Z" fill="${lipColor}" opacity="0.9"/>
         <path d="${mouthPath}" stroke="#59252a" stroke-width="0.7" fill="none" stroke-linecap="round"/>`
      : `<path d="${mouthPath}" stroke="#6b3c35" stroke-width="1.4" fill="none" stroke-linecap="round"/>`
  }

  <!-- Front Hair -->
  ${renderFrontHair(t.hairStyle, hc, isFemale)}

  <!-- Accessories & Glasses -->
  ${isFemale ? renderAccessory(t.accessory) : ''}
  ${renderGlasses(t.glasses)}
</svg>`.trim();
}
