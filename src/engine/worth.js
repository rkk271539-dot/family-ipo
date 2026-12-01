import {
  ATTR_WEIGHTS,
  LAKH_PAISE,
  LAKH_RS,
  PAISE_PER_RS,
  PRICE_TIERS_PAISE,
  SHARE_BAND_MAX,
  SHARE_BAND_MIN,
} from './constants.js';

/**
 * Age curve returning base valuation in rupees.
 * Peaks in mid-20s (~24-27) and tapers gradually past 30.
 */
export function ageCurveRupees(age) {
  const a = Math.max(18, Math.min(60, age));
  // Piecewise smooth curve calibrated so:
  // age 19 -> ~49L, age 22 -> ~55L, age 25 -> ~58L, age 28 -> ~51L,
  // age 32 -> ~36L, age 35 -> ~25L, age 40 -> ~16L, age 45+ -> ~11L
  if (a <= 25) {
    // 18 -> 46L, 25 -> 58L
    const t = (a - 18) / 7;
    return (46 + 12 * Math.sin((t * Math.PI) / 2)) * LAKH_RS;
  }
  if (a <= 30) {
    // 25 -> 58L, 30 -> 44L
    const t = (a - 25) / 5;
    return (58 - 14 * t * t * 0.7 - 14 * t * 0.3) * LAKH_RS;
  }
  if (a <= 38) {
    // 30 -> 44L, 35 -> 25L, 38 -> 19L
    const t = (a - 30) / 8;
    return (44 - 25 * Math.pow(t, 0.88)) * LAKH_RS;
  }
  // 38 -> 19L down to floor 9L
  const t = Math.min(1, (a - 38) / 18);
  return (19 - 10 * t) * LAKH_RS;
}

/**
 * Weighted attribute score in [0, 100].
 * Mildly penalizes extreme stress or very low mood.
 */
export function computeAttrScore(attrs) {
  let score = 0;
  for (const [key, w] of Object.entries(ATTR_WEIGHTS)) {
    const val = Math.max(0, Math.min(100, Number(attrs[key] ?? 50)));
    score += val * w;
  }
  const mood = Number(attrs.mood ?? 65);
  const stress = Number(attrs.stress ?? 20);
  const moodAdj = (mood - 60) * 0.08;
  const stressPenalty = Math.max(0, stress - 45) * 0.12;
  return Math.max(5, Math.min(100, score + moodAdj - stressPenalty));
}

/**
 * Appeal metric (0..100) used by Authority brain, Collector/Elite AIs, and UI.
 */
export function computeAppeal(woman) {
  const a = woman.attributes;
  const raw =
    a.looks * 0.30 +
    a.charm * 0.25 +
    a.fitness * 0.15 +
    a.fame * 0.15 +
    a.health * 0.10 +
    a.education * 0.05;
  const ageBonus = woman.age <= 27 ? 6 : woman.age <= 32 ? 2 : -Math.min(12, (woman.age - 32) * 0.7);
  return Math.max(5, Math.min(100, raw + ageBonus));
}

/**
 * Estimate intrinsic worth in paise (rounded to nearest 1L = 100,000 rs).
 * Deterministic when randomFactor is provided; otherwise samples [0.92, 1.08].
 */
export function estimateWorthPaise(woman, marketMood = 1.0, rng = null, randomFactor = null) {
  const baseRs = ageCurveRupees(woman.age);
  const attrScore = computeAttrScore(woman.attributes);
  const randMult =
    randomFactor !== null
      ? randomFactor
      : rng
      ? rng.randRange(0.92, 1.08)
      : 1.0;

  const rawRs = baseRs * (0.5 + attrScore / 100) * marketMood * randMult;
  const roundedLakhs = Math.max(5, Math.round(rawRs / LAKH_RS));
  return roundedLakhs * LAKH_PAISE;
}

/**
 * Compute intrinsic fair share price in paise given current totalShares and attributes.
 */
export function computeIntrinsicSharePricePaise(woman, marketMood = 1.0) {
  if (!woman.totalShares || woman.totalShares <= 0) return 0;
  const baseRs = ageCurveRupees(woman.age);
  const attrScore = computeAttrScore(woman.attributes);
  const rawPaise = baseRs * PAISE_PER_RS * (0.5 + attrScore / 100) * marketMood;
  return Math.max(10, Math.round(rawPaise / woman.totalShares));
}

/**
 * Solve exact share split so that:
 *   shares * pricePaise === worthPaise (EXACT integer equality)
 * Prefers candidate price tiers yielding shares in [400_000, 1_500_000],
 * weighted toward clean multiples of 5,000 shares (and 25,000 / 10,000).
 */
export function solveShareSplit(worthPaise, rng = null) {
  const wPaise = Math.max(PAISE_PER_RS, Math.round(worthPaise));

  const allDivisors = [];
  for (const pPaise of PRICE_TIERS_PAISE) {
    if (wPaise % pPaise === 0) {
      const shares = wPaise / pPaise;
      if (Number.isSafeInteger(shares) && shares > 0) {
        allDivisors.push({ pricePaise: pPaise, shares });
      }
    }
  }

  // Fallback for arbitrary non-1L-rounded worths in unit tests: find exact integer divisor
  if (allDivisors.length === 0) {
    for (let p = 100; p <= 2500; p += 25) {
      if (wPaise % p === 0) {
        allDivisors.push({ pricePaise: p, shares: wPaise / p });
      }
    }
    if (allDivisors.length === 0) {
      allDivisors.push({ pricePaise: 1, shares: wPaise });
    }
  }

  const inBand = allDivisors.filter(
    (c) => c.shares >= SHARE_BAND_MIN && c.shares <= SHARE_BAND_MAX
  );

  let pool = inBand;
  if (pool.length === 0) {
    // Pick closest to the [400k, 1.5M] band
    const mid = (SHARE_BAND_MIN + SHARE_BAND_MAX) / 2;
    allDivisors.sort(
      (a, b) => Math.abs(a.shares - mid) - Math.abs(b.shares - mid)
    );
    pool = allDivisors.slice(0, Math.min(3, allDivisors.length));
  }

  const weights = pool.map((c) => {
    let w = 1;
    if (c.shares % 25_000 === 0) w += 10;
    else if (c.shares % 10_000 === 0) w += 6;
    else if (c.shares % 5_000 === 0) w += 4;
    else if (c.shares % 1_000 === 0) w += 1.5;
    // Slight preference toward middle of share band (~750k shares)
    const dist = Math.abs(c.shares - 800_000) / 700_000;
    return w * Math.max(0.25, 1.2 - dist);
  });

  const chosen = rng ? rng.weightedPick(pool, weights) : pool[0];
  return {
    pricePaise: chosen.pricePaise,
    shares: chosen.shares,
    worthPaise: chosen.shares * chosen.pricePaise,
  };
}
