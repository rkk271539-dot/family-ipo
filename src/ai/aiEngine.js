import {
  AUTHORITY_ID,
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
  cancelManOrders,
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

/**
 * Helper: estimate how many shares are held by the #1 non-Authority holder.
 */
function getLeaderInfo(state, woman) {
  const leaderId = woman.primaryId;
  const leaderShares = leaderId ? getOwnedShares(state.menById[leaderId], woman.id) : 0;
  return { leaderId, leaderShares };
}

/**
 * Generate intelligent Book-Building IPO bids from ~200 AI men (Hard difficulty).
 * Evaluates intrinsic value, appeal, scarcity, primary takeover viability,
 * and uses smart pre-IPO leverage for aggressive/elite bidders.
 */
export function generateAiIpoBids(state, woman, rng) {
  const bids = [];
  const ipoPrice = woman.ipoPrice;
  const floatShares = Math.round(woman.totalShares * 0.70);
  const intrinsic = computeIntrinsicSharePricePaise(woman, state.marketMood);
  const appeal = computeAppeal(woman);

  // Scarcity & prestige premium for top-tier / family IPOs
  const trophyScore =
    (appeal / 100) * 0.65 +
    (woman.age <= 26 ? 0.25 : woman.age <= 32 ? 0.12 : 0.03) +
    (woman.role === 'DAUGHTER' ? 0.15 : 0);

  for (const man of state.men) {
    if (man.isPlayer) continue;

    const myPrimaries = getPrimaryWomenForMan(state, man.id).length;
    const fin = computeManFinancials(state, man);

    // Participation probability by archetype & appeal (disciplined selection among 60+ women)
    let participateProb = 0.14;
    if (man.type === 'ELITE') participateProb = appeal > 66 ? 0.34 : 0.10;
    else if (man.type === 'AGGRESSIVE') participateProb = 0.24;
    else if (man.type === 'VALUE') participateProb = intrinsic >= ipoPrice * 0.96 ? 0.26 : 0.08;
    else if (man.type === 'LONG_TERM') participateProb = woman.age <= 32 ? 0.20 : 0.10;
    else if (man.type === 'SWING') participateProb = 0.14;
    else if (man.type === 'SPECULATOR') participateProb = 0.18 + trophyScore * 0.10;

    if (rng.rand() > participateProb) continue;

    // Strategic pre-IPO leverage for Aggressive / Elite / Speculator chasing high-conviction IPO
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

    // Reserve safety buffer for bills
    const reserveBuffer = 55_000 * PAISE_PER_RS;
    const deployableCash = Math.max(0, man.cash - reserveBuffer);
    if (deployableCash < ipoPrice * 200) continue;

    // Disciplined archetype max valuation multiplier vs ipoPrice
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

    // Cap bid multiplier realistically (0.82x to 1.24x IPO price)
    const maxPrice = Math.max(
      10,
      Math.round(ipoPrice * Math.max(0.82, Math.min(1.24, maxMult)))
    );

    const budget = Math.floor(deployableCash * cashShareToCommit);
    const maxQtyByBudget = Math.floor(budget / maxPrice);
    // Cap single bidder to <= 26% of float so book stays competitive & realistic
    const qty = Math.min(maxQtyByBudget, Math.floor(floatShares * 0.26));

    if (qty >= 100) {
      bids.push({
        manId: man.id,
        qty,
        maxPricePaise: maxPrice,
      });
    }
  }

  return bids;
}

/**
 * Primary-holder Care Optimization for AI men.
 * Chooses care actions with highest marginal worth/income impact within budget.
 */
function runAiPrimaryCare(state, man, rng) {
  const primaries = getPrimaryWomenForMan(state, man.id);
  if (primaries.length === 0) return;

  for (const w of primaries) {
    // Keep 6 weeks bill reserve
    const safeCash = man.cash - 50_000 * PAISE_PER_RS;
    if (safeCash < 4_000 * PAISE_PER_RS) continue;

    // Pick best action based on weakest / highest-leverage attributes
    const candidates = [];
    const a = w.attributes;

    if (w.listed && safeCash >= 25_000 * PAISE_PER_RS && (man.type === 'VALUE' || man.type === 'LONG_TERM' || rng.rand() < 0.45)) {
      candidates.push('HELP_BUSINESS');
    }
    if (a.health < 55) candidates.push('DOCTOR');
    if (a.stress > 65 && safeCash >= 45_000 * PAISE_PER_RS) candidates.push('VACATION');
    else if (a.stress > 55) candidates.push('FAMILY_TIME');
    if (a.health < 78) candidates.push('HEALTHY_FOOD');
    if (a.fitness < 80) candidates.push('GYM');
    if (a.education < 80 && w.age <= 34) candidates.push('EDUCATION');
    if (a.looks < 82) candidates.push('SKINCARE');
    if (a.charm < 82 && safeCash >= 18_000 * PAISE_PER_RS) candidates.push('FASHION');
    if (man.type === 'ELITE' || man.type === 'AGGRESSIVE') candidates.push('MAKEUP');

    // Execute up to 1-2 highest priority affordable actions
    let taken = 0;
    for (const actId of candidates) {
      if (taken >= 2) break;
      const def = CARE_ACTIONS.find((c) => c.id === actId);
      if (!def || man.cash - def.cashPaise < 35_000 * PAISE_PER_RS) continue;
      if (rng.rand() < 0.72) {
        const res = performCareAction(state, man, w, actId);
        if (res.ok) taken++;
      }
    }
  }
}

/**
 * Score a listed woman from the perspective of a specific AI archetype.
 * Returns { buyScore, sellScore, targetBuyPrice, targetSellPrice, targetQty, reason }.
 */
function evaluateWomanForAi(state, man, woman, myPrimaryCount, rng) {
  const intrinsic = computeIntrinsicSharePricePaise(woman, state.marketMood);
  const price = woman.lastPrice;
  const discount = (intrinsic - price) / Math.max(10, price);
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
  const careBonus = Math.max(-0.15, Math.min(0.25, (woman.careVelocity || 0) * 0.12));

  let buyScore = 0;
  let sellScore = 0;
  let maxBuyMult = 1.0;

  switch (man.type) {
    case 'VALUE': {
      buyScore = discount * 2.4 + careBonus;
      sellScore = -discount * 2.1 - careBonus * 0.5;
      maxBuyMult = Math.min(1.04, 1 + discount * 0.45);
      break;
    }
    case 'SWING': {
      // Mean reversion + short-term momentum
      buyScore = (-vsMa4 * 2.5) + (weeklyChg < -0.02 ? 0.35 : 0) + discount * 0.6;
      sellScore = (vsMa4 * 2.4) + (weeklyChg > 0.025 ? 0.38 : 0);
      if (myHold && myHold.avgCostPaise > 0) {
        const gain = (price - myHold.avgCostPaise) / myHold.avgCostPaise;
        if (gain > 0.065) sellScore += 0.45;
        if (gain < -0.09) sellScore += 0.25; // stop-loss
      }
      maxBuyMult = 1.01;
      break;
    }
    case 'LONG_TERM': {
      const quality = (woman.attributes.education + woman.attributes.health) / 200;
      const youth = woman.age <= 32 ? 0.22 : -0.10;
      buyScore = quality * 0.45 + youth + discount * 1.4 + careBonus;
      // Rarely sells unless >30% overvalued or aging drop
      sellScore = discount < -0.28 ? 0.55 : -0.35;
      maxBuyMult = 1.005;
      break;
    }
    case 'AGGRESSIVE': {
      const takeoverPossible =
        !isPrimary &&
        canAddPrimary &&
        gapCost < man.cash * 0.72 &&
        leaderShares < woman.totalShares * 0.28;
      buyScore =
        discount * 1.3 +
        careBonus +
        (takeoverPossible ? 0.75 : 0) +
        (isPrimary && myPct < 0.25 ? 0.35 : 0);
      sellScore = isPrimary ? -0.60 : discount < -0.18 ? 0.40 : 0.05;
      maxBuyMult = takeoverPossible ? 1.045 : 1.02;
      break;
    }
    case 'SPECULATOR': {
      const catalyst = (woman.recentNewsBias || 0) * 0.8 + (book.totalBidQty > book.totalAskQty * 1.4 ? 0.25 : 0);
      buyScore = discount * 1.2 + catalyst + (weeklyChg > 0.015 ? 0.22 : 0);
      sellScore = -catalyst * 0.6 + (weeklyChg < -0.025 ? 0.30 : 0) - discount * 0.9;
      maxBuyMult = 1.035;
      break;
    }
    case 'ELITE': {
      const trophy = (appeal - 60) / 50;
      const trophyTakeover = !isPrimary && canAddPrimary && appeal > 66 && gapCost < man.cash * 0.8;
      buyScore = trophy * 0.7 + discount * 0.9 + (trophyTakeover ? 0.65 : 0);
      sellScore = isPrimary ? -0.80 : appeal < 45 ? 0.55 : -0.1;
      maxBuyMult = trophyTakeover ? 1.048 : 1.025;
      break;
    }
  }

  // Respect 3-primary cap: if already at 3 primaries, don't buy past leader
  const maxAllowedSharesToBuy =
    !isPrimary && !canAddPrimary
      ? Math.max(0, leaderShares - myShares - 50)
      : Math.floor(woman.totalShares * 0.35);

  const rawBid =
    book.bestAsk && buyScore > 0.48
      ? Math.min(book.bestAsk, Math.round(price * maxBuyMult))
      : Math.round((book.bestBid || price) * rng.randRange(0.985, 1.012));

  const targetBuyPrice = Math.max(minPrice, Math.min(maxPrice, rawBid));
  const targetSellPrice = Math.max(
    minPrice,
    Math.min(
      maxPrice,
      Math.round((book.bestBid && sellScore > 0.52 ? book.bestBid : price) * rng.randRange(0.992, 1.025))
    )
  );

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
  };
}

/**
 * Execute weekly AI decisions for all ~200 AI men.
 */
export function runAiWeeklyDecisions(state, rng) {
  const listedWomen = state.women.filter((w) => w.listed);
  if (listedWomen.length === 0) return;

  // Shuffle execution order so no single AI has permanent first-mover bias
  const aiMen = state.men.filter((m) => !m.isPlayer);
  rng.shuffle(aiMen);

  for (const man of aiMen) {
    // 1. Care for primary women
    runAiPrimaryCare(state, man, rng);

    // 2. Cancel stale open orders (> 1 week old, or 60% refresh chance)
    for (const w of listedWomen) {
      const staleIds = [
        ...w.orderBook.buys
          .filter((o) => o.manId === man.id && state.week - o.createdWeek >= 2)
          .map((o) => o.id),
        ...w.orderBook.sells
          .filter((o) => o.manId === man.id && state.week - o.createdWeek >= 2)
          .map((o) => o.id),
      ];
      if (staleIds.length > 0) {
        for (const id of staleIds) {
          cancelManOrders(state, man.id, w.id);
        }
      }
    }

    // 3. Debt hygiene: pay down expensive emergency loans if cash-rich
    if (man.loans.length > 0 && man.cash > 2_50_000 * PAISE_PER_RS) {
      const emg = man.loans.find((l) => l.productId === 'EMERGENCY_CREDIT' || l.weeklyRate >= 0.02);
      if (emg) {
        repayLoanEarly(state, man, emg.id, Math.min(emg.remainingPrincipalPaise, Math.floor(man.cash * 0.4)));
      }
    }

    // Redeem debt shares if cash healthy
    for (const [wid, dQty] of Object.entries(man.debtShares || {})) {
      if (dQty <= 0) continue;
      const w = state.womenById[wid];
      if (w && man.cash > w.lastPrice * dQty + 1_00_000 * PAISE_PER_RS) {
        redeemDebtShares(state, man, wid, Math.min(dQty, Math.floor(dQty * 0.5) + 1));
      }
    }

    // 4. Keep upcoming-IPO dry powder if an IPO is announced within 2 weeks
    const imminentIpo = state.upcomingIpos.some(
      (u) => u.ipoWeek - state.week <= 2 && u.ipoWeek >= state.week
    );
    const cashFloor = imminentIpo ? 1_20_000 * PAISE_PER_RS : 45_000 * PAISE_PER_RS;

    // 5. Evaluate a smart sample (14 women + all existing holdings + family/high-appeal) for speed & realism
    const myPrimaries = getPrimaryWomenForMan(state, man.id).length;
    const sampleSet = new Set();
    for (const wid of Object.keys(man.holdings)) {
      if (getOwnedShares(man, wid) > 0 && state.womenById[wid]?.listed) {
        sampleSet.add(state.womenById[wid]);
      }
    }
    for (let i = 0; i < 12; i++) {
      sampleSet.add(rng.pick(listedWomen));
    }

    const evals = [];
    for (const w of sampleSet) {
      evals.push(evaluateWomanForAi(state, man, w, myPrimaries, rng));
    }

    // 6. Execute Sells (profit taking / rebalancing / liquidity raising)
    const sellCandidates = evals
      .filter((e) => e.freeShares >= 200 && e.sellScore > 0.16)
      .sort((a, b) => b.sellScore - a.sellScore);

    let sellsPlaced = 0;
    for (const s of sellCandidates) {
      if (sellsPlaced >= 2) break;
      const sellFraction = s.isPrimary
        ? 0.08 // Primary holder only trims small excess above #2
        : Math.min(0.45, 0.12 + s.sellScore * 0.25);

      let maxSafeSell = s.freeShares;
      if (s.isPrimary) {
        // Don't accidentally sell away primary status unless desperately needed
        let second = 0;
        for (const other of state.men) {
          if (other.id === man.id) continue;
          const os = getOwnedShares(other, s.woman.id);
          if (os > second) second = os;
        }
        maxSafeSell = Math.max(0, s.myShares - second - 500);
      }

      const qty = Math.min(maxSafeSell, Math.floor(s.freeShares * sellFraction));
      if (qty >= 100) {
        const res = placeLimitSell(state, man.id, s.woman.id, s.targetSellPrice, qty);
        if (res.ok) sellsPlaced++;
      }
    }

    // 7. Execute Buys (top opportunities within cash budget)
    const buyBudget = Math.max(0, man.cash - cashFloor);
    if (buyBudget > 20_000 * PAISE_PER_RS) {
      const buyCandidates = evals
        .filter((e) => e.buyScore > 0.14 && e.maxAllowedSharesToBuy >= 100)
        .sort((a, b) => b.buyScore - a.buyScore);

      let buysPlaced = 0;
      for (const b of buyCandidates) {
        if (buysPlaced >= 2) break;
        const allocRatio = b.buyScore > 0.55 ? 0.42 : 0.22;
        const cashToUse = Math.min(man.cash - cashFloor, Math.floor(buyBudget * allocRatio));
        if (cashToUse < b.targetBuyPrice * 100) continue;

        const qty = Math.min(
          b.maxAllowedSharesToBuy,
          Math.floor(cashToUse / (b.targetBuyPrice * 1.005))
        );
        if (qty < 100) continue;

        if (b.buyScore > 0.65 && (man.type === 'AGGRESSIVE' || man.type === 'ELITE') && rng.rand() < 0.4) {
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

    // 8. Park excess idle cash in Fixed Deposits (Value / Long-Term AIs)
    if (
      (man.type === 'LONG_TERM' || man.type === 'VALUE') &&
      man.cash > 12_00_000 * PAISE_PER_RS &&
      man.fds.length < 2 &&
      rng.rand() < 0.20
    ) {
      openFixedDeposit(state, man, 'FD_8W', Math.floor((man.cash - 6_00_000 * PAISE_PER_RS) * 0.35));
    }
  }
}
