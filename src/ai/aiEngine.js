import {
  CARE_ACTIONS,
  MAX_PRIMARY_WOMEN,
  PAISE_PER_RS,
} from '../engine/constants.js';
import {
  computeManFinancials,
  getOwnedShares,
} from '../engine/accounting.js';
import {
  getLoanLimit,
  openFixedDeposit,
  performCareAction,
  redeemDebtShares,
  repayLoanEarly,
  takeLoan,
} from '../engine/careAndFinance.js';
import {
  cancelOrder,
  getBookSummary,
  getCircuitBand,
  placeLimitBuy,
  placeLimitSell,
  placeMarketBuy,
} from '../engine/orderBook.js';
import { getPrimaryWomenForMan } from '../engine/primaryResolver.js';
import {
  computeAppeal,
  computeIntrinsicSharePricePaise,
} from '../engine/worth.js';

/** Deterministic private valuation bias in [-0.075, +0.075] per (man, woman) pair */
function getPrivateValuationBias(manId, womanId) {
  let h = 2166136261 >>> 0;
  const key = `${manId}:${womanId}`;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (((h >>> 0) % 1000) / 1000 - 0.5) * 0.15;
}

function getLeaderInfo(state, woman) {
  const leaderId = woman.primaryId;
  const leaderShares = leaderId ? getOwnedShares(state.menById[leaderId], woman.id) : 0;
  return { leaderId, leaderShares };
}

/**
 * Generate intelligent Book-Building IPO bids from ~200 AI men (Hard difficulty).
 */
export function generateAiIpoBids(state, woman, rng) {
  const bids = [];
  const ipoPrice = woman.ipoPrice;
  const floatShares = Math.round(woman.totalShares * 0.70);
  const intrinsic = computeIntrinsicSharePricePaise(woman, state.marketMood);
  const appeal = computeAppeal(woman);

  const trophyScore =
    (appeal / 100) * 0.65 +
    (woman.age <= 26 ? 0.25 : woman.age <= 32 ? 0.12 : 0.03) +
    (woman.role === 'DAUGHTER' ? 0.15 : 0);

  for (const man of state.men) {
    if (man.isPlayer) continue;

    const myPrimaries = getPrimaryWomenForMan(state, man.id).length;
    const fin = computeManFinancials(state, man);

    let participateProb = 0.14;
    if (man.type === 'ELITE') participateProb = appeal > 66 ? 0.34 : 0.10;
    else if (man.type === 'AGGRESSIVE') participateProb = 0.24;
    else if (man.type === 'VALUE') participateProb = intrinsic >= ipoPrice * 0.96 ? 0.26 : 0.08;
    else if (man.type === 'LONG_TERM') participateProb = woman.age <= 32 ? 0.20 : 0.10;
    else if (man.type === 'SWING') participateProb = 0.14;
    else if (man.type === 'SPECULATOR') participateProb = 0.18 + trophyScore * 0.10;

    if (rng.rand() > participateProb) continue;

    if (
      (man.type === 'AGGRESSIVE' || man.type === 'ELITE') &&
      myPrimaries < MAX_PRIMARY_WOMEN &&
      trophyScore > 0.55 &&
      man.loans.length < 1
    ) {
      const loanRoom = getLoanLimit(state, man, 'SECURED_LOAN');
      if (loanRoom > 1_50_000 * PAISE_PER_RS && rng.rand() < 0.25) {
        const borrowAmt = Math.min(loanRoom, Math.round(fin.netWorth * 0.18));
        if (borrowAmt >= 50_000 * PAISE_PER_RS) {
          takeLoan(state, man, 'SECURED_LOAN', borrowAmt);
        }
      }
    }

    const reserveBuffer = 55_000 * PAISE_PER_RS;
    const deployableCash = Math.max(0, man.cash - reserveBuffer);
    if (deployableCash < ipoPrice * 200) continue;

    let maxMult = 1.0;
    let cashShareToCommit = 0.18;

    switch (man.type) {
      case 'ELITE':
        maxMult = 1.02 + trophyScore * 0.16 + rng.randRange(-0.02, 0.08);
        cashShareToCommit = myPrimaries < MAX_PRIMARY_WOMEN ? 0.35 : 0.18;
        break;
      case 'AGGRESSIVE':
        maxMult = 1.01 + trophyScore * 0.14 + rng.randRange(-0.02, 0.09);
        cashShareToCommit = myPrimaries < MAX_PRIMARY_WOMEN ? 0.38 : 0.16;
        break;
      case 'VALUE':
        maxMult = Math.min(1.09, (intrinsic / ipoPrice) * rng.randRange(0.90, 1.03));
        cashShareToCommit = 0.22;
        break;
      case 'LONG_TERM':
        maxMult = 0.94 + (woman.attributes.education + woman.attributes.health) / 700 + rng.randRange(0, 0.06);
        cashShareToCommit = 0.20;
        break;
      case 'SWING':
        maxMult = 0.92 + rng.randRange(0.01, 0.10);
        cashShareToCommit = 0.16;
        break;
      case 'SPECULATOR':
        maxMult = 0.96 + trophyScore * 0.12 + rng.randRange(-0.04, 0.11);
        cashShareToCommit = 0.24;
        break;
    }

    const maxPrice = Math.max(
      10,
      Math.round(ipoPrice * Math.max(0.82, Math.min(1.24, maxMult)))
    );

    const budget = Math.floor(deployableCash * cashShareToCommit);
    const maxQtyByBudget = Math.floor(budget / maxPrice);
    const qty = Math.min(maxQtyByBudget, Math.floor(floatShares * 0.26));

    if (qty >= 100) {
      bids.push({ manId: man.id, qty, maxPricePaise: maxPrice });
    }
  }

  return bids;
}

/**
 * Primary-holder Care Optimization for AI men.
 * Primary providers consistently invest in gym, salon, fashion, healthy food,
 * education & business to raise her attributes and stock value.
 */
function runAiPrimaryCare(state, man, rng) {
  const primaries = getPrimaryWomenForMan(state, man.id);
  if (primaries.length === 0) return;

  for (const w of primaries) {
    const reserveFloor = 22_000 * PAISE_PER_RS;
    if (man.cash <= reserveFloor + 1_500 * PAISE_PER_RS) continue;

    const candidates = [];
    const a = w.attributes;

    // Business income + fame boost (high ROI post-IPO)
    if (w.listed && (man.type === 'VALUE' || man.type === 'LONG_TERM' || man.type === 'SPECULATOR' || rng.rand() < 0.55)) {
      candidates.push('HELP_BUSINESS');
    }
    if (a.health < 62) candidates.push('DOCTOR');
    if (a.stress > 60) candidates.push('VACATION');
    else if (a.stress > 45) candidates.push('FAMILY_TIME');

    if (man.type === 'ELITE' || man.type === 'AGGRESSIVE') {
      if (a.charm < 90) candidates.push('FASHION');
      if (a.looks < 90) candidates.push('MAKEUP');
      if (a.fitness < 88) candidates.push('GYM');
      if (a.looks < 86) candidates.push('SKINCARE');
    } else if (man.type === 'LONG_TERM' || man.type === 'VALUE') {
      if (a.education < 88 && w.age <= 36) candidates.push('EDUCATION');
      if (a.health < 86) candidates.push('HEALTHY_FOOD');
      if (a.fitness < 84) candidates.push('GYM');
      if (a.looks < 82) candidates.push('SKINCARE');
    } else {
      if (a.looks < 85) candidates.push('MAKEUP');
      if (a.charm < 85) candidates.push('FASHION');
      if (a.fitness < 82) candidates.push('GYM');
      if (a.health < 80) candidates.push('HEALTHY_FOOD');
    }

    // Fallback rotation so primary women keep growing even at high stats
    if (candidates.length === 0) {
      candidates.push(rng.pick(['GYM', 'SKINCARE', 'MAKEUP', 'HEALTHY_FOOD']));
    }

    let taken = 0;
    const maxActions = man.cash > 2_00_000 * PAISE_PER_RS ? 2 : 1;
    for (const actId of candidates) {
      if (taken >= maxActions) break;
      const def = CARE_ACTIONS.find((c) => c.id === actId);
      if (!def || man.cash - def.cashPaise < reserveFloor) continue;
      if (rng.rand() < 0.90) {
        const res = performCareAction(state, man, w, actId);
        if (res.ok) taken++;
      }
    }
  }
}

/**
 * Multi-factor valuation & order pricing per AI archetype.
 */
function evaluateWomanForAi(state, man, woman, myPrimaryCount, rng) {
  const intrinsic = computeIntrinsicSharePricePaise(woman, state.marketMood);
  const price = woman.lastPrice;
  const privateBias = getPrivateValuationBias(man.id, woman.id);
  const personalFair = Math.round(intrinsic * (1 + privateBias + rng.randRange(-0.025, 0.025)));

  const discount = (personalFair - price) / Math.max(10, price);
  const appeal = computeAppeal(woman);

  const hist = woman.priceHistory;
  const prevPrice = hist.length >= 2 ? hist[hist.length - 2].price : price;
  const ma4 =
    hist.length >= 4
      ? hist.slice(-4).reduce((s, p) => s + p.price, 0) / 4
      : price;
  const weeklyChg = (price - prevPrice) / Math.max(10, prevPrice);
  const vsMa4 = (price - ma4) / Math.max(10, ma4);

  const myShares = getOwnedShares(man, woman.id);
  const myHold = man.holdings[woman.id];
  const myPct = myShares / Math.max(1, woman.totalShares);
  const isPrimary = woman.primaryId === man.id;

  const { leaderShares } = getLeaderInfo(state, woman);
  const gapToPrimary = Math.max(0, leaderShares - myShares + 1);
  const gapCost = gapToPrimary * price;

  const book = getBookSummary(woman, 3);
  const { minPrice, maxPrice } = getCircuitBand(woman);

  const canAddPrimary = myPrimaryCount < MAX_PRIMARY_WOMEN;
  const careBonus = Math.max(-0.12, Math.min(0.28, (woman.careVelocity || 0) * 0.16));

  let unrealizedGain = 0;
  if (myHold && myHold.avgCostPaise > 0 && myShares > 0) {
    unrealizedGain = (price - myHold.avgCostPaise) / myHold.avgCostPaise;
  }

  const isSoaring =
    vsMa4 >= 0.05 ||
    unrealizedGain >= 0.10 ||
    (woman.ipoPrice > 0 && price >= woman.ipoPrice * 1.15);

  let buyScore = 0;
  let sellScore = 0;
  let maxBuyMult = 1.01;
  let aggressiveCross = false;

  switch (man.type) {
    case 'VALUE': {
      buyScore = discount * 2.6 + careBonus;
      sellScore = -discount * 2.4 + (unrealizedGain > 0.04 ? 0.25 : 0);
      if (isPrimary && isSoaring && man.cash < 2_50_000 * PAISE_PER_RS) {
        sellScore = Math.max(sellScore, 0.14);
      }
      maxBuyMult = Math.min(1.045, 1 + Math.max(0, discount) * 0.65);
      aggressiveCross = discount > 0.045;
      break;
    }
    case 'SWING': {
      // Mean reversion + heavy profit booking when price soars
      buyScore = -vsMa4 * 2.8 + (weeklyChg < -0.01 ? 0.28 : 0) + discount * 1.1;
      sellScore =
        vsMa4 * 2.5 +
        (weeklyChg > 0.012 ? 0.30 : 0) +
        (unrealizedGain > 0.025 ? 0.38 : 0) +
        (isSoaring ? 0.45 : 0);
      if (unrealizedGain < -0.07) sellScore += 0.28; // disciplined stop-loss
      maxBuyMult = 1.022;
      aggressiveCross = buyScore > 0.28;
      break;
    }
    case 'LONG_TERM': {
      // Long-term accumulators hold primary tightly; on heavy soar only trim excess to fund care
      const quality = (woman.attributes.education + woman.attributes.health) / 200;
      const youth = woman.age <= 32 ? 0.16 : -0.08;
      buyScore = quality * 0.32 + youth + discount * 1.8 + careBonus;
      if (isPrimary && isSoaring && (man.cash < 2_50_000 * PAISE_PER_RS || vsMa4 >= 0.06)) {
        sellScore = 0.14; // trim small safe buffer above #2 to fund care
      } else {
        sellScore = !isPrimary && (discount < -0.14 || unrealizedGain > 0.22) ? 0.35 : -0.25;
      }
      maxBuyMult = 1.015;
      aggressiveCross = discount > 0.06;
      break;
    }
    case 'AGGRESSIVE': {
      const takeoverPossible =
        !isPrimary &&
        canAddPrimary &&
        gapCost < man.cash * 0.72 &&
        leaderShares < woman.totalShares * 0.28;
      buyScore =
        discount * 1.6 +
        careBonus +
        (takeoverPossible ? 0.65 : 0) +
        (isPrimary && myPct < 0.24 ? 0.30 : 0);
      sellScore = isPrimary
        ? isSoaring && man.cash < 1_80_000 * PAISE_PER_RS
          ? 0.12
          : -0.50
        : discount < -0.06 || unrealizedGain > 0.05
        ? 0.32
        : 0.08;
      maxBuyMult = takeoverPossible ? 1.048 : 1.03;
      aggressiveCross = buyScore > 0.32;
      break;
    }
    case 'SPECULATOR': {
      const catalyst =
        (woman.recentNewsBias || 0) * 0.85 +
        (book.totalBidQty > book.totalAskQty * 1.25 ? 0.18 : 0);
      buyScore = discount * 1.5 + catalyst + (weeklyChg > 0.008 ? 0.20 : 0) + careBonus * 0.5;
      sellScore =
        -catalyst * 0.65 +
        (weeklyChg < -0.015 ? 0.25 : 0) -
        discount * 1.4 +
        (unrealizedGain > 0.03 ? 0.32 : 0) +
        (isSoaring ? 0.35 : 0);
      maxBuyMult = 1.04;
      aggressiveCross = buyScore > 0.26;
      break;
    }
    case 'ELITE': {
      const trophy = (appeal - 58) / 55;
      const trophyTakeover =
        !isPrimary && canAddPrimary && appeal > 64 && gapCost < man.cash * 0.80;
      buyScore = trophy * 0.65 + discount * 1.2 + careBonus + (trophyTakeover ? 0.55 : 0);
      sellScore = isPrimary
        ? isSoaring && man.cash < 2_50_000 * PAISE_PER_RS
          ? 0.10
          : -0.75
        : appeal < 48 || discount < -0.08
        ? 0.36
        : 0.02;
      maxBuyMult = trophyTakeover ? 1.048 : 1.032;
      aggressiveCross = buyScore > 0.34;
      break;
    }
  }

  const maxAllowedSharesToBuy =
    !isPrimary && !canAddPrimary
      ? Math.max(0, leaderShares - myShares - 50)
      : Math.floor(woman.totalShares * 0.35);

  // Price discovery: crossing orders move lastPrice, resting orders build 2-sided depth
  let rawBid;
  if (book.bestAsk && (aggressiveCross || buyScore > 0.24) && book.bestAsk <= Math.round(price * maxBuyMult)) {
    rawBid = book.bestAsk; // Lift the ask -> real trade & price discovery!
  } else {
    const bidOffset = buyScore > 0.18 ? rng.randRange(0.992, 1.022) : rng.randRange(0.968, 1.004);
    rawBid = Math.round(price * bidOffset);
  }

  let rawAsk;
  if (book.bestBid && sellScore > 0.26 && book.bestBid >= Math.round(price * 0.965)) {
    rawAsk = book.bestBid; // Hit the bid to lock in profits / exit!
  } else {
    const askOffset = sellScore > 0.18 ? rng.randRange(0.978, 1.008) : rng.randRange(1.002, 1.032);
    rawAsk = Math.round(price * askOffset);
  }

  const targetBuyPrice = Math.max(minPrice, Math.min(maxPrice, rawBid));
  const targetSellPrice = Math.max(minPrice, Math.min(maxPrice, rawAsk));

  return {
    woman,
    buyScore,
    sellScore,
    targetBuyPrice,
    targetSellPrice,
    maxAllowedSharesToBuy,
    isPrimary,
    myShares,
    freeShares: myHold ? myHold.shares : 0,
    aggressiveCross,
  };
}

/**
 * Execute weekly AI decisions for all ~200 AI men.
 */
export function runAiWeeklyDecisions(state, rng) {
  const listedWomen = state.women.filter((w) => w.listed);
  if (listedWomen.length === 0) return;

  const aiMen = state.men.filter((m) => !m.isPlayer);
  rng.shuffle(aiMen);

  for (const man of aiMen) {
    // 1. Primary providers invest in her care (Gym, Salon, Education, Fashion, etc.)
    runAiPrimaryCare(state, man, rng);

    // 2. Cancel stale open orders (>= 2 weeks old) cleanly per order ID
    for (const w of listedWomen) {
      const staleIds = [
        ...w.orderBook.buys
          .filter((o) => o.manId === man.id && state.week - o.createdWeek >= 2)
          .map((o) => o.id),
        ...w.orderBook.sells
          .filter((o) => o.manId === man.id && state.week - o.createdWeek >= 2)
          .map((o) => o.id),
      ];
      for (const id of staleIds) {
        cancelOrder(state, w.id, id);
      }
    }

    // 3. Debt hygiene
    if (man.loans.length > 0 && man.cash > 2_50_000 * PAISE_PER_RS) {
      const emg = man.loans.find((l) => l.productId === 'EMERGENCY_CREDIT' || l.weeklyRate >= 0.02);
      if (emg) {
        repayLoanEarly(state, man, emg.id, Math.min(emg.remainingPrincipalPaise, Math.floor(man.cash * 0.4)));
      }
    }

    for (const [wid, dQty] of Object.entries(man.debtShares || {})) {
      if (dQty <= 0) continue;
      const w = state.womenById[wid];
      if (w && man.cash > w.lastPrice * dQty + 1_00_000 * PAISE_PER_RS) {
        redeemDebtShares(state, man, wid, Math.min(dQty, Math.floor(dQty * 0.5) + 1));
      }
    }

    const imminentIpo = state.upcomingIpos.some(
      (u) => u.ipoWeek - state.week <= 2 && u.ipoWeek >= state.week
    );
    const cashFloor = imminentIpo ? 1_00_000 * PAISE_PER_RS : 35_000 * PAISE_PER_RS;

    // 4. Evaluate all held positions + 14 market opportunities
    const myPrimaries = getPrimaryWomenForMan(state, man.id).length;
    const sampleSet = new Set();
    for (const wid of Object.keys(man.holdings)) {
      if (getOwnedShares(man, wid) > 0 && state.womenById[wid]?.listed) {
        sampleSet.add(state.womenById[wid]);
      }
    }
    for (let i = 0; i < 14; i++) {
      sampleSet.add(rng.pick(listedWomen));
    }

    const evals = [];
    for (const w of sampleSet) {
      evals.push(evaluateWomanForAi(state, man, w, myPrimaries, rng));
    }

    // 5. Execute Sells (profit-taking, portfolio rotation, two-sided liquidity)
    const sellCandidates = evals
      .filter((e) => e.freeShares >= 150 && e.sellScore > 0.05)
      .sort((a, b) => b.sellScore - a.sellScore);

    let sellsPlaced = 0;
    let soldToFundCare = false;
    for (const s of sellCandidates) {
      if (sellsPlaced >= 3) break;
      const isSwingSeller = man.type === 'SWING' || man.type === 'SPECULATOR';
      const sellFraction =
        s.isPrimary && !isSwingSeller
          ? 0.05
          : Math.min(0.75, 0.16 + Math.max(0, s.sellScore) * 0.50);

      let maxSafeSell = s.freeShares;
      if (s.isPrimary && !isSwingSeller) {
        // Non-swing primary holders (Long-Term, Value, Elite, Aggressive) NEVER sell below #2 + safety buffer
        let second = 0;
        for (const other of state.men) {
          if (other.id === man.id) continue;
          const os = getOwnedShares(other, s.woman.id);
          if (os > second) second = os;
        }
        const safetyBuffer = Math.max(600, Math.floor(s.woman.totalShares * 0.015));
        maxSafeSell = Math.max(0, s.myShares - second - safetyBuffer);
      }

      const qty = Math.min(maxSafeSell, Math.floor(s.freeShares * sellFraction));
      if (qty >= 100) {
        const res = placeLimitSell(state, man.id, s.woman.id, s.targetSellPrice, qty);
        if (res.ok) {
          sellsPlaced++;
          if (s.isPrimary && res.filledQty > 0) soldToFundCare = true;
        }
      }
    }

    // If a primary man just trimmed soaring shares to raise cash, immediately fund more care for her
    if (soldToFundCare) {
      runAiPrimaryCare(state, man, rng);
    }

    // 6. Execute Buys (long-term accumulation, swing dips, aggressive sweeps)
    const buyBudget = Math.max(0, man.cash - cashFloor);
    if (buyBudget > 15_000 * PAISE_PER_RS) {
      const buyCandidates = evals
        .filter((e) => e.buyScore > 0.06 && e.maxAllowedSharesToBuy >= 100)
        .sort((a, b) => b.buyScore - a.buyScore);

      let buysPlaced = 0;
      for (const b of buyCandidates) {
        if (buysPlaced >= 3) break;
        const allocRatio = b.buyScore > 0.45 ? 0.36 : 0.18;
        const cashToUse = Math.min(man.cash - cashFloor, Math.floor(buyBudget * allocRatio));
        if (cashToUse < b.targetBuyPrice * 100) continue;

        const qty = Math.min(
          b.maxAllowedSharesToBuy,
          Math.floor(cashToUse / (b.targetBuyPrice * 1.005))
        );
        if (qty < 100) continue;

        if (b.aggressiveCross && (man.type === 'AGGRESSIVE' || man.type === 'ELITE') && rng.rand() < 0.45) {
          const mRes = placeMarketBuy(state, man.id, b.woman.id, qty);
          if (mRes.ok) {
            buysPlaced++;
            continue;
          }
        }
        const res = placeLimitBuy(state, man.id, b.woman.id, b.targetBuyPrice, qty);
        if (res.ok) buysPlaced++;
      }
    }

    // 7. Park excess idle cash in Fixed Deposits (Value / Long-Term AIs)
    if (
      (man.type === 'LONG_TERM' || man.type === 'VALUE') &&
      man.cash > 16_00_000 * PAISE_PER_RS &&
      man.fds.length < 2 &&
      rng.rand() < 0.15
    ) {
      openFixedDeposit(state, man, 'FD_8W', Math.floor((man.cash - 8_00_000 * PAISE_PER_RS) * 0.30));
    }
  }
}
