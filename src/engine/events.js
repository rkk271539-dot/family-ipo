import { INDIAN_CULTURES } from './constants.js';
import { estimateWorthPaise, solveShareSplit } from './worth.js';

const FIRST_NAMES_F = [
  'Ananya', 'Diya', 'Ira', 'Kavya', 'Meera', 'Naina', 'Pooja', 'Riya', 'Sana', 'Tara',
  'Vanya', 'Zoya', 'Aditi', 'Bhavna', 'Chitra', 'Devika', 'Esha', 'Falguni', 'Gauri', 'Hina',
  'Ishita', 'Jhanvi', 'Kiara', 'Lavanya', 'Mira', 'Nidhi', 'Ojasvi', 'Palak', 'Radhika', 'Shreya',
  'Tanvi', 'Uma', 'Vidya', 'Yashika', 'Zara', 'Aisha', 'Bani', 'Charu', 'Damini', 'Ekta',
  'Farah', 'Gitika', 'Heena', 'Indira', 'Jaya', 'Kritika', 'Leela', 'Mahima', 'Niharika', 'Prerna',
  'Roshni', 'Sakshi', 'Trisha', 'Urvashi', 'Vaishali', 'Yamini', 'Alia', 'Brinda', 'Deepa', 'Kajal',
  'Nandini', 'Pallavi', 'Reva', 'Simran', 'Tanya', 'Veena', 'Elena', 'Nadia', 'Sora', 'Kira',
];

const LAST_NAMES = [
  'Sharma', 'Verma', 'Kapoor', 'Mehta', 'Iyer', 'Nair', 'Patel', 'Reddy', 'Rao', 'Malhotra',
  'Bhatia', 'Chopra', 'Desai', 'Joshi', 'Kulkarni', 'Menon', 'Pillai', 'Sen', 'Bose', 'Das',
  'Gupta', 'Agarwal', 'Bansal', 'Saxena', 'Sinha', 'Tiwari', 'Mishra', 'Khanna', 'Sethi', 'Ahuja',
  'Chawla', 'Gill', 'Sodhi', 'Bedi', 'Chauhan', 'Rathore', 'Thakur', 'Jain', 'Mittal', 'Garg',
];

export function generateWomanName(rng, usedNames) {
  for (let i = 0; i < 40; i++) {
    const name = `${rng.pick(FIRST_NAMES_F)} ${rng.pick(LAST_NAMES)}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
  return `${rng.pick(FIRST_NAMES_F)} ${rng.pick(LAST_NAMES)}-${rng.randInt(10, 99)}`;
}

/**
 * Create a new woman object ready for valuation/IPO or initial listing.
 */
export function createWomanEntity(id, name, age, role, rng, attrsOverride = null, customPhoto = null) {
  const baseAttrs = attrsOverride || {
    looks: rng.randInt(44, 88),
    health: rng.randInt(50, 90),
    education: rng.randInt(42, 90),
    charm: rng.randInt(44, 88),
    talent: rng.randInt(38, 86),
    fame: rng.randInt(18, 72),
    fitness: rng.randInt(42, 86),
    mood: rng.randInt(55, 82),
    loyalty: rng.randInt(48, 85),
    stress: rng.randInt(12, 34),
  };

  const parts = String(name).trim().split(/\s+/);
  const firstName = parts[0] || name;
  const originCulture = rng.pick(INDIAN_CULTURES);

  return {
    id,
    name,
    firstName,
    age,
    role,
    culture: originCulture,
    originCulture,
    livingStreakWeeks: 0,
    tookPrimarySurname: false,
    adoptedPrimaryCulture: false,
    autoCare: [],
    totalCareInvestedPaise: 0,
    isFamily: role === 'WIFE' || role === 'DAUGHTER',
    portraitSeed: `${id}_${name}_${rng.randInt(1000, 999999)}`,
    portraitTraits: null,
    customPhoto: customPhoto || null,
    listed: false,
    ipoWeek: null,
    attributes: { ...baseAttrs },
    baseAttributes: {
      health: Math.max(30, baseAttrs.health - 12),
      education: Math.max(30, baseAttrs.education - 8),
    },
    tempLooksBoost: 0,
    totalShares: 0,
    ipoPrice: 0,
    ipoClearingPrice: 0,
    valuationWorthPaise: 0,
    lastPrice: 0,
    weekOpenPrice: 0,
    weekVolumeShares: 0,
    weekVolumePaise: 0,
    primaryId: null,
    primarySinceWeek: 0,
    livingWithId: null,
    careCountThisWeek: 0,
    careVelocity: 0,
    recentNewsBias: 0,
    priceHistory: [],
    orderBook: { buys: [], sells: [] },
    trades: [],
    careLog: [],
    giftedFrom: {},
  };
}

/**
 * Schedule next random IPO between 30 and 50 weeks from now (GDD 6.3).
 */
export function scheduleNextRandomIpo(state, rng) {
  const delay = rng.randInt(30, 50);
  const ipoWeek = state.week + delay;
  const announceWeek = ipoWeek - 3;
  const usedNames = new Set(state.women.map((w) => w.name));
  const id = `WOM_${++state.nextWomanSeq}`;
  const name = generateWomanName(rng, usedNames);
  const age = rng.randInt(19, 31);

  const newWoman = createWomanEntity(id, name, age, 'MARKET', rng);
  newWoman.ipoWeek = ipoWeek;
  state.women.push(newWoman);
  state.womenById[newWoman.id] = newWoman;

  state.upcomingIpos.push({
    womanId: newWoman.id,
    name: newWoman.name,
    age: newWoman.age,
    announceWeek,
    ipoWeek,
    announced: false,
  });
}

/**
 * Generate weekly market mood updates, woman-specific catalysts, and IPO announcements.
 */
export function generateWeeklyEvents(state, rng) {
  // Decay recent news bias on all women
  for (const w of state.women) {
    w.recentNewsBias = Number(((w.recentNewsBias || 0) * 0.55).toFixed(3));
  }

  // Mean-revert marketMood gently around 1.0
  state.marketMood = Number(
    Math.max(
      0.82,
      Math.min(1.20, state.marketMood * 0.92 + 1.0 * 0.08 + rng.randRange(-0.02, 0.02))
    ).toFixed(3)
  );

  // 1. Check upcoming IPO announcements (3 weeks before IPO)
  for (const up of state.upcomingIpos) {
    if (!up.announced && state.week >= up.announceWeek && state.week < up.ipoWeek) {
      up.announced = true;
      const w = state.womenById[up.womanId];
      // Pre-estimate indicative worth for news bulletin
      const estWorth = estimateWorthPaise(w, state.marketMood, rng);
      const split = solveShareSplit(estWorth, rng);
      w.valuationWorthPaise = split.worthPaise;
      w.totalShares = split.shares;
      w.ipoPrice = split.pricePaise;
      w.lastPrice = split.pricePaise;
      w.weekOpenPrice = split.pricePaise;

      state.news.unshift({
        week: state.week,
        category: 'IPO_NOTICE',
        womanId: w.id,
        title: `New Bond Listing Scheduled: ${w.name} (${w.age})`,
        body: `Bond Authority announced ${w.name} will float 70% in Week ${up.ipoWeek} at indicative ${(split.pricePaise / 100).toFixed(2)} rs/sh.`,
      });
    }
  }

  // 2. Macro / Authority Market Event (~24% chance per week)
  if (rng.rand() < 0.24) {
    const roll = rng.rand();
    if (roll < 0.30) {
      state.marketMood = Number(Math.min(1.22, state.marketMood + 0.045).toFixed(3));
      state.news.unshift({
        week: state.week,
        category: 'MACRO',
        title: 'Syndicate Liquidity Surge Boosts Stake Index',
        body: 'Broad buyer appetite lifted market sentiment across tier-1 and tier-2 listings.',
      });
    } else if (roll < 0.58) {
      state.marketMood = Number(Math.max(0.82, state.marketMood - 0.045).toFixed(3));
      state.news.unshift({
        week: state.week,
        category: 'MACRO',
        title: 'Authority Tightens Credit Scrutiny',
        body: 'Traders rotated into defensive cash positions after hawkish Authority remarks.',
      });
    } else {
      state.news.unshift({
        week: state.week,
        category: 'AUTHORITY',
        title: 'Authority Quarterly Stake Audit Completed',
        body: 'Central Authority confirmed all registries remain within the 10%-30% compliance band.',
      });
    }
  }

  // 3. Woman-specific event (~45% chance per week on a listed woman)
  const listed = state.women.filter((w) => w.listed);
  if (listed.length > 0 && rng.rand() < 0.45) {
    const target = rng.pick(listed);
    const kind = rng.rand();
    if (kind < 0.35) {
      target.attributes.fame = Math.min(100, target.attributes.fame + 6);
      target.attributes.charm = Math.min(100, target.attributes.charm + 3);
      target.recentNewsBias = 0.65;
      state.news.unshift({
        week: state.week,
        category: 'CATALYST',
        womanId: target.id,
        title: `Spotlight Feature Lifts ${target.name}`,
        body: `${target.name} drew elite syndicate attention after a high-profile public appearance.`,
      });
    } else if (kind < 0.65) {
      target.attributes.education = Math.min(100, target.attributes.education + 5);
      target.attributes.talent = Math.min(100, target.attributes.talent + 4);
      target.recentNewsBias = 0.45;
      state.news.unshift({
        week: state.week,
        category: 'CATALYST',
        womanId: target.id,
        title: `${target.name} Earns Distinction Credential`,
        body: `Value investors raised fair-worth estimates following ${target.name}'s latest achievement.`,
      });
    } else {
      target.attributes.health = Math.max(20, target.attributes.health - 5);
      target.attributes.mood = Math.max(15, target.attributes.mood - 6);
      target.recentNewsBias = -0.55;
      state.news.unshift({
        week: state.week,
        category: 'RISK',
        womanId: target.id,
        title: `Fatigue Concern Reported for ${target.name}`,
        body: `Analysts flagged stress and minor health dip for ${target.name}, prompting cautious bids.`,
      });
    }
  }

  if (state.news.length > 100) {
    state.news.length = 100;
  }
}
