import {
  AI_TYPE_KEYS,
  AUTHORITY_ID,
  AUTHORITY_IPO_PCT,
  INDIAN_CULTURES,
  JOBS,
  MAX_PRIMARY_WOMEN,
  PAISE_PER_RS,
  PLAYER_ID,
} from './constants.js';
import {
  computeManFinancials,
  computeSystemNetLiquid,
  ensureHolding,
  getOwnedShares,
} from './accounting.js';
import {
  createWomanEntity,
  generateWomanName,
  scheduleNextRandomIpo,
} from './events.js';
import { matchOrderBook } from './orderBook.js';
import { recomputePrimaryHolder } from './primaryResolver.js';
import { SeededRNG } from './rng.js';
import { estimateWorthPaise, solveShareSplit } from './worth.js';
import { runAuthorityBrain } from '../ai/authorityBrain.js';
import { runAiWeeklyDecisions } from '../ai/aiEngine.js';

const MALE_FIRST_NAMES = [
  'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan',
  'Rohan', 'Kabir', 'Karan', 'Dev', 'Vikram', 'Nikhil', 'Siddharth', 'Rajesh', 'Manish', 'Anand',
  'Pranav', 'Harsh', 'Gaurav', 'Tushar', 'Varun', 'Nitin', 'Yash', 'Raghav', 'Tarun', 'Surya',
  'Kunal', 'Ashish', 'Piyush', 'Sameer', 'Deepak', 'Alok', 'Suresh', 'Mahesh', 'Dinesh', 'Ramesh',
  'Ajay', 'Vijay', 'Sanjay', 'Naveen', 'Pankaj', 'Neeraj', 'Vivek', 'Rahul', 'Abhishek', 'Amit',
  'Sumit', 'Mohit', 'Rohit', 'Ankit', 'Akash', 'Sagar', 'Kishan', 'Lakshay', 'Shaurya', 'Aryan',
  'Om', 'Rudra', 'Atharv', 'Dhruv', 'Parth', 'Advait', 'Zain', 'Farhan', 'Imran', 'Armaan',
  'Julian', 'Marcus', 'Victor', 'Darius', 'Damian', 'Adrian', 'Lucas', 'Nathan', 'Roman', 'Cyrus',
];

const LAST_NAMES = [
  'Sharma', 'Verma', 'Kapoor', 'Mehta', 'Iyer', 'Nair', 'Patel', 'Reddy', 'Rao', 'Malhotra',
  'Bhatia', 'Chopra', 'Desai', 'Joshi', 'Kulkarni', 'Menon', 'Pillai', 'Sen', 'Bose', 'Das',
  'Gupta', 'Agarwal', 'Bansal', 'Saxena', 'Sinha', 'Tiwari', 'Mishra', 'Khanna', 'Sethi', 'Ahuja',
  'Chawla', 'Gill', 'Sodhi', 'Bedi', 'Chauhan', 'Rathore', 'Thakur', 'Jain', 'Mittal', 'Garg',
  'Singhania', 'Goenka', 'Birla', 'Bajaj', 'Jindal', 'Oberoi', 'Raheja', 'Piramal', 'Ruia', 'Nanda',
];

/**
 * Create a clean new game world:
 * - Player (with customizable name, age, portrait traits/photo)
 * - Household: Wife (and optional Daughter 18+) living with player for Prep Weeks 1..6
 * - ~200 intelligent AI men across 6 archetypes
 * - ~60 pre-listed market women (30% Authority, 70% distributed among AI men, max 3 primaries each)
 * - Initial open order-book liquidity & exact closed-economy conservation baseline.
 */
export function createGameState(config = {}) {
  const seed = config.seed || `IPO-${Date.now()}`;
  const rng = new SeededRNG(seed);

  const playerName = (config.playerName || 'Aarav Mehta').trim();
  const playerAge = Number(config.playerAge || 37);
  const includeDaughter = Boolean(config.includeDaughter);

  const state = {
    seed,
    rngState: rng.state,
    week: 1,
    phase: 'PREP', // 'PREP' | 'VALUATION' | 'IPO' | 'OPEN_MARKET'
    difficulty: 'HARD',
    householdOption: includeDaughter ? 'WIFE_AND_DAUGHTER' : 'WIFE_ONLY',
    marketMood: 1.0,
    nextSeq: 1,
    nextWomanSeq: 0,
    men: [],
    menById: {},
    women: [],
    womenById: {},
    authority: {
      id: AUTHORITY_ID,
      name: 'Central Bond Authority',
      cash: 85_00_00_000 * PAISE_PER_RS, // 85 Cr deep sovereign reserve
      reservedCash: 0,
      holdings: {},
      cashHistory: [],
      recentActions: [],
      flowStats: {
        ipoProceeds: 0,
        feesCollected: 0,
        tradeVolumePaise: 0,
        weeklyTrades: 0,
        totalTrades: 0,
      },
    },
    flowTracker: {
      initialNetLiquid: 0,
      externalInflow: 0,
      externalOutflow: 0,
      byCategory: {},
    },
    upcomingIpos: [],
    pendingIpoWomanIds: [],
    lastIpoResults: [],
    marketIndexHistory: [],
    playerNetWorthHistory: [],
    news: [],
    conservationLog: [],
  };

  // 1. Create Player (Index 0) - modest starting cash, solid job, small house & liability (Hard difficulty)
  const startJob = JOBS[1]; // Data & Ledger Analyst (26,000 rs/week)
  const playerCulture = INDIAN_CULTURES.includes(config.playerCulture)
    ? config.playerCulture
    : INDIAN_CULTURES[0];
  const player = {
    id: PLAYER_ID,
    name: playerName,
    age: playerAge,
    culture: playerCulture,
    isPlayer: true,
    type: 'PLAYER',
    portraitSeed: `PLAYER_${playerName}_${seed}`,
    portraitTraits: config.playerTraits || null,
    customPhoto: config.playerPhoto || null,
    cash: 2_20_000 * PAISE_PER_RS, // 2.20L starting cash (hard!)
    reservedCash: 0,
    slotsUsed: 0,
    job: {
      id: startJob.id,
      title: startJob.title,
      weeklySalaryPaise: startJob.weeklySalaryPaise,
      growthRate: startJob.growthRate,
      tier: startJob.tier,
    },
    business: null,
    house: {
      name: 'Sector 14 Family Flat',
      valuePaise: 14_00_000 * PAISE_PER_RS,
      maintenanceWeeklyPaise: 2_500 * PAISE_PER_RS,
    },
    weeklyLivingBasePaise: 6_500 * PAISE_PER_RS,
    loans: [
      {
        id: `LN_${++state.nextSeq}`,
        productId: 'PERSONAL_LOAN',
        name: 'Pre-Law Household Loan',
        originalPrincipalPaise: 1_20_000 * PAISE_PER_RS,
        remainingPrincipalPaise: 1_20_000 * PAISE_PER_RS,
        weeklyRate: 0.012,
        remainingWeeks: 20,
        startWeek: 1,
      },
    ],
    fds: [],
    bonds: [],
    debtShares: {},
    holdings: {},
    stats: { totalVolume: 0, realizedPnl: 0, tradesCount: 0 },
  };
  state.men.push(player);
  state.menById[player.id] = player;

  // 2. Create ~200 AI Men across 6 archetypes
  const aiCount = config.aiCount ?? 200;
  const typeWeights = [18, 22, 22, 18, 12, 8]; // Aggressive, Swing, LongTerm, Value, Speculator, Elite
  const usedMenNames = new Set([playerName]);

  for (let i = 1; i <= aiCount; i++) {
    const type = rng.weightedPick(AI_TYPE_KEYS, typeWeights);
    let mName = `${rng.pick(MALE_FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
    while (usedMenNames.has(mName)) {
      mName = `${rng.pick(MALE_FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
    }
    usedMenNames.add(mName);

    let startCashRs;
    let jobTierIdx;
    let houseValRs;
    let bizIncomeRs = 0;

    if (type === 'ELITE') {
      startCashRs = rng.randInt(45_00_000, 1_15_00_000);
      jobTierIdx = rng.randInt(4, 5);
      houseValRs = rng.randInt(80_00_000, 2_20_00_000);
      bizIncomeRs = rng.randInt(35_000, 95_000);
    } else if (type === 'AGGRESSIVE' || type === 'VALUE') {
      startCashRs = rng.randInt(14_00_000, 48_00_000);
      jobTierIdx = rng.randInt(2, 4);
      houseValRs = rng.randInt(25_00_000, 75_00_000);
      bizIncomeRs = rng.rand() < 0.45 ? rng.randInt(12_000, 40_000) : 0;
    } else {
      startCashRs = rng.randInt(5_50_000, 26_00_000);
      jobTierIdx = rng.randInt(1, 3);
      houseValRs = rng.randInt(12_00_000, 45_00_000);
      bizIncomeRs = rng.rand() < 0.25 ? rng.randInt(6_000, 22_000) : 0;
    }

    const j = JOBS[jobTierIdx];
    const aiMan = {
      id: `MAN_${i}`,
      name: mName,
      age: rng.randInt(25, 54),
      culture: rng.pick(INDIAN_CULTURES),
      isPlayer: false,
      type,
      portraitSeed: `MAN_${i}_${mName}_${seed}`,
      portraitTraits: null,
      customPhoto: null,
      cash: startCashRs * PAISE_PER_RS,
      reservedCash: 0,
      slotsUsed: 0,
      job: {
        id: j.id,
        title: j.title,
        weeklySalaryPaise: Math.round(j.weeklySalaryPaise * rng.randRange(0.9, 1.15)),
        growthRate: j.growthRate,
        tier: j.tier,
      },
      business:
        bizIncomeRs > 0
          ? {
              name: `${mName.split(' ')[1]} Ventures`,
              valuePaise: bizIncomeRs * 40 * PAISE_PER_RS,
              weeklyIncomePaise: bizIncomeRs * PAISE_PER_RS,
            }
          : null,
      house: {
        name: type === 'ELITE' ? 'Skyline Penthouse' : 'City Residence',
        valuePaise: houseValRs * PAISE_PER_RS,
        maintenanceWeeklyPaise: Math.round(houseValRs * 0.0012) * PAISE_PER_RS,
      },
      weeklyLivingBasePaise: (type === 'ELITE' ? 18_000 : 7_500) * PAISE_PER_RS,
      loans: [],
      fds: [],
      bonds: [],
      debtShares: {},
      holdings: {},
      stats: { totalVolume: 0, realizedPnl: 0, tradesCount: 0 },
    };
    state.men.push(aiMan);
    state.menById[aiMan.id] = aiMan;
  }

  // 3. Create Player's Family (Wife + optional Daughter 18+), unfloated in Weeks 1..6
  const usedWomanNames = new Set();
  const wifeName = (config.wifeName || 'Meera Mehta').trim();
  const wifeAge = Number(config.wifeAge || 35);
  usedWomanNames.add(wifeName);

  const wifeAttrs = {
    looks: 54,
    health: 58,
    education: 52,
    charm: 55,
    talent: 48,
    fame: 22,
    fitness: 50,
    mood: 68,
    loyalty: 76,
    stress: 22,
  };
  const wife = createWomanEntity(
    `WOM_${++state.nextWomanSeq}`,
    wifeName,
    wifeAge,
    'WIFE',
    rng,
    wifeAttrs,
    config.wifePhoto || null
  );
  wife.portraitTraits = config.wifeTraits || null;
  wife.ipoWeek = 7;
  wife.livingWithId = PLAYER_ID;
  wife.primaryId = PLAYER_ID;
  wife.primarySinceWeek = 1;
  wife.culture = playerCulture;
  wife.originCulture = config.wifeCulture || playerCulture;
  wife.livingStreakWeeks = 52;
  wife.tookPrimarySurname = true;
  wife.adoptedPrimaryCulture = wife.culture === playerCulture;
  state.women.push(wife);
  state.womenById[wife.id] = wife;

  if (includeDaughter) {
    const daughterName = (config.daughterName || 'Ananya Mehta').trim();
    const daughterAge = Math.max(18, Number(config.daughterAge || 22));
    usedWomanNames.add(daughterName);

    const daughterAttrs = {
      looks: 86,
      health: 88,
      education: 84,
      charm: 87,
      talent: 82,
      fame: 52,
      fitness: 85,
      mood: 76,
      loyalty: 82,
      stress: 16,
    };
    const daughter = createWomanEntity(
      `WOM_${++state.nextWomanSeq}`,
      daughterName,
      daughterAge,
      'DAUGHTER',
      rng,
      daughterAttrs,
      config.daughterPhoto || null
    );
    daughter.portraitTraits = config.daughterTraits || null;
    daughter.ipoWeek = 7;
    daughter.livingWithId = PLAYER_ID;
    daughter.primaryId = PLAYER_ID;
    daughter.primarySinceWeek = 1;
    daughter.culture = playerCulture;
    daughter.originCulture = playerCulture;
    daughter.livingStreakWeeks = 52;
    daughter.tookPrimarySurname = true;
    daughter.adoptedPrimaryCulture = true;
    state.women.push(daughter);
    state.womenById[daughter.id] = daughter;
  }

  // 4. Create ~60 Pre-Listed Market Women (30% Authority, 70% distributed among AI men)
  const marketWomenCount = config.marketWomenCount ?? 60;
  const aiPrimaryCounts = {};
  const aiList = state.men.filter((m) => !m.isPlayer);

  for (let i = 0; i < marketWomenCount; i++) {
    const wName = generateWomanName(rng, usedWomanNames);
    const age = rng.randInt(19, 41);
    const w = createWomanEntity(
      `WOM_${++state.nextWomanSeq}`,
      wName,
      age,
      'MARKET',
      rng
    );
    const worthPaise = estimateWorthPaise(w, state.marketMood, rng);
    const split = solveShareSplit(worthPaise, rng);

    w.listed = true;
    w.ipoWeek = 1;
    w.valuationWorthPaise = split.worthPaise;
    w.totalShares = split.shares;
    w.ipoPrice = split.pricePaise;
    w.lastPrice = split.pricePaise;
    w.weekOpenPrice = split.pricePaise;

    // 30% Authority
    const authShares = Math.round(w.totalShares * AUTHORITY_IPO_PCT);
    const authHold = ensureHolding(state.authority, w.id);
    authHold.shares = authShares;
    authHold.avgCostPaise = w.ipoPrice;

    // 70% distributed across 1 primary (18-28% of total) + 6..12 minority investors
    let remainingFloat = w.totalShares - authShares;

    // Pick eligible primary (< 3 primaries)
    const eligiblePrimaries = aiList.filter(
      (m) => (aiPrimaryCounts[m.id] || 0) < MAX_PRIMARY_WOMEN
    );
    const primaryMan =
      rng.pick(eligiblePrimaries.length > 0 ? eligiblePrimaries : aiList);
    aiPrimaryCounts[primaryMan.id] = (aiPrimaryCounts[primaryMan.id] || 0) + 1;

    const primaryStake = Math.min(
      remainingFloat,
      Math.round(w.totalShares * rng.randRange(0.18, 0.27))
    );
    const pHold = ensureHolding(primaryMan, w.id);
    pHold.shares += primaryStake;
    pHold.avgCostPaise = w.ipoPrice;
    remainingFloat -= primaryStake;

    const minorCount = rng.randInt(6, 12);
    const minorMen = [];
    for (let k = 0; k < minorCount; k++) {
      const candidate = rng.pick(aiList);
      if (candidate.id !== primaryMan.id && !minorMen.includes(candidate)) {
        minorMen.push(candidate);
      }
    }

    for (let k = 0; k < minorMen.length && remainingFloat > 0; k++) {
      const m = minorMen[k];
      const maxBelowPrimary = Math.max(0, primaryStake - 500 - (ensureHolding(m, w.id).shares));
      const slice =
        k === minorMen.length - 1
          ? Math.min(remainingFloat, maxBelowPrimary)
          : Math.min(
              remainingFloat,
              maxBelowPrimary,
              Math.max(1000, Math.floor((remainingFloat / (minorMen.length - k)) * rng.randRange(0.6, 1.3)))
            );
      if (slice > 0) {
        const mh = ensureHolding(m, w.id);
        mh.shares += slice;
        mh.avgCostPaise = w.ipoPrice;
        remainingFloat -= slice;
      }
    }
    // Any rounding remainder goes to primary or last minor holder cleanly
    if (remainingFloat > 0) {
      pHold.shares += remainingFloat;
    }

    recomputePrimaryHolder(state, w, 1);
    w.livingStreakWeeks = rng.randInt(1, 16);
    if (w.livingStreakWeeks >= 10 && w.attributes.stress <= 45 && w.primaryId) {
      const pm = state.menById[w.primaryId];
      if (pm) {
        w.name = `${w.firstName} ${pm.name.trim().split(/\s+/).pop()}`;
        w.tookPrimarySurname = true;
      }
    }

    // Seed 6 weeks of historical price points so charts have immediate visual context
    let histP = Math.round(w.lastPrice * rng.randRange(0.92, 1.04));
    for (let hw = -5; hw <= 0; hw++) {
      histP = Math.max(10, Math.round(histP * rng.randRange(0.975, 1.028)));
      w.priceHistory.push({
        week: hw,
        price: hw === 0 ? w.lastPrice : histP,
        volume: rng.randInt(4000, 35000),
        marketCap: (hw === 0 ? w.lastPrice : histP) * w.totalShares,
        primaryPct: Number(((primaryStake / w.totalShares) * 100).toFixed(2)),
      });
    }

    state.women.push(w);
    state.womenById[w.id] = w;
  }

  // 5. Schedule first random new woman IPO (30..50 weeks ahead)
  scheduleNextRandomIpo(state, rng);

  // 6. Record exact initial net liquid money for conservation invariant
  state.flowTracker.initialNetLiquid = computeSystemNetLiquid(state);

  // 7. Seed Week 1 live order books & opening trading session so market is active immediately
  if (config.seedOpeningBook !== false && marketWomenCount >= 10) {
    runAuthorityBrain(state, rng);
    runAiWeeklyDecisions(state, rng);
    for (const w of state.women) {
      if (!w.listed) continue;
      matchOrderBook(state, w);
      const pShares = w.primaryId ? getOwnedShares(state.menById[w.primaryId], w.id) : 0;
      w.priceHistory.push({
        week: 1,
        price: w.lastPrice,
        volume: w.weekVolumeShares || 0,
        marketCap: w.lastPrice * w.totalShares,
        primaryPct: Number(((pShares / Math.max(1, w.totalShares)) * 100).toFixed(2)),
      });
      w.weekOpenPrice = w.lastPrice;
    }
    state.rngState = rng.state;
  }

  // 8. Record Week 1 initial snapshots
  const pFin = computeManFinancials(state, player);
  state.playerNetWorthHistory.push({
    week: 1,
    netWorth: pFin.netWorth,
    cash: pFin.totalCash,
    holdingsValue: pFin.holdingsValue,
  });

  recordMarketSnapshots(state);

  state.news.push({
    week: 1,
    category: 'AUTHORITY',
    title: 'Stake Law Enacted — 6-Week Household Valuation Countdown Begins',
    body: `The 2080 Stake Law is now live. ${wife.name}${
      includeDaughter ? ` and ${state.women[2].name}` : ''
    } will be valued at the end of Week 6 and auctioned in Week 7.`,
  });

  return state;
}

/**
 * Snapshot market-wide index, Authority cash, and total cap.
 */
export function recordMarketSnapshots(state) {
  let totalCap = 0;
  let sumChg = 0;
  let listedCount = 0;
  let authHoldVal = 0;

  for (const w of state.women) {
    if (!w.listed) continue;
    listedCount++;
    totalCap += w.lastPrice * w.totalShares;
    const prev =
      w.priceHistory.length >= 2
        ? w.priceHistory[w.priceHistory.length - 2].price
        : w.ipoPrice || w.lastPrice;
    sumChg += (w.lastPrice - prev) / Math.max(10, prev);
    const aHold = state.authority.holdings[w.id];
    if (aHold) authHoldVal += (aHold.shares + aHold.lockedShares) * w.lastPrice;
  }

  const baseDivisor = Math.max(1, listedCount * 100_000 * PAISE_PER_RS);
  const indexValue = Number(((totalCap / baseDivisor) * 100).toFixed(2));
  const avgChangePct = listedCount > 0 ? Number(((sumChg / listedCount) * 100).toFixed(2)) : 0;

  state.marketIndexHistory.push({
    week: state.week,
    indexValue,
    totalMarketCap: totalCap,
    avgChangePct,
  });
  if (state.marketIndexHistory.length > 260) state.marketIndexHistory.shift();

  state.authority.cashHistory.push({
    week: state.week,
    cash: state.authority.cash,
    holdingsValue: authHoldVal,
  });
  if (state.authority.cashHistory.length > 260) state.authority.cashHistory.shift();
}
