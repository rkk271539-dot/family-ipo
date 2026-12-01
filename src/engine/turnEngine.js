import { AUTHORITY_ID } from './constants.js';
import {
  computeManFinancials,
  getOwnedShares,
  verifyConservation,
} from './accounting.js';
import {
  resolveManWeeklyFinances,
  resolveWomanWeeklyAttributes,
  runPlayerAutoCare,
} from './careAndFinance.js';
import { generateWeeklyEvents, scheduleNextRandomIpo } from './events.js';
import {
  enforcePrimaryCap,
  runBookBuildingIpo,
  valuateWomanForIpo,
} from './ipo.js';
import { matchOrderBook } from './orderBook.js';
import { SeededRNG } from './rng.js';
import { recordMarketSnapshots } from './worldGen.js';
import { runAuthorityBrain } from '../ai/authorityBrain.js';
import { generateAiIpoBids, runAiWeeklyDecisions } from '../ai/aiEngine.js';

function getRng(state) {
  const rng = new SeededRNG(state.seed);
  rng.state = state.rngState;
  return rng;
}

function saveRng(state, rng) {
  state.rngState = rng.state;
}

/**
 * Advance the game by one weekly turn following exact GDD order:
 * 1. Salary and bills + loan/FD/bond interest
 * 2. Attribute changes
 * 3. News event & IPO schedule
 * 4. Authority Brain & AI men decisions
 * 5. Order book matching & 3-primary enforcement
 * 6. Price histories, circuit band reset, conservation verification
 * 7. Valuation / IPO trigger if Week 7 or scheduled New Woman IPO
 */
export function advanceWeek(state) {
  if (state.pendingIpoWomanIds && state.pendingIpoWomanIds.length > 0) {
    throw new Error('Resolve pending IPO auctions before advancing week.');
  }

  const rng = getRng(state);

  // Reset weekly counters
  state.authority.flowStats.weeklyTrades = 0;
  for (const w of state.women) {
    w.weekVolumeShares = 0;
    w.weekVolumePaise = 0;
  }

  // Execute player's ticked Auto-Care actions using remaining slots/cash of the closing week
  const autoCareExecuted = runPlayerAutoCare(state);

  // Advance week counter
  state.week += 1;
  const player = state.men[0];
  player.slotsUsed = 0;

  // 1 & 2. Salary, bills, loan/FD/bond interest for all men
  for (const man of state.men) {
    resolveManWeeklyFinances(state, man);
  }

  // 3. Attribute changes for all women
  for (const w of state.women) {
    resolveWomanWeeklyAttributes(state, w, rng);
  }

  // 4. News events & upcoming IPO announcements
  generateWeeklyEvents(state, rng);

  // 5. Authority Brain & AI men place orders / primary care
  runAuthorityBrain(state, rng);
  runAiWeeklyDecisions(state, rng);

  // 6. Execute order books for all listed women
  for (const w of state.women) {
    if (!w.listed) continue;
    matchOrderBook(state, w);
  }

  // Enforce 3-primary cap if any trade pushed someone over 3
  enforcePrimaryCap(state);

  // 7. Update price histories & reset circuit band open price for next turn
  for (const w of state.women) {
    if (!w.listed) continue;
    const pShares = w.primaryId
      ? getOwnedShares(state.menById[w.primaryId], w.id)
      : 0;
    w.priceHistory.push({
      week: state.week,
      price: w.lastPrice,
      volume: w.weekVolumeShares || 0,
      marketCap: w.lastPrice * w.totalShares,
      primaryPct: Number(((pShares / Math.max(1, w.totalShares)) * 100).toFixed(2)),
    });
    if (w.priceHistory.length > 260) w.priceHistory.shift();

    // New week's circuit reference is current lastPrice
    w.weekOpenPrice = w.lastPrice;
  }

  // Check Family Valuation & IPO trigger (Week 7)
  const pendingIpos = [];
  if (state.week === 7) {
    state.phase = 'IPO';
    for (const w of state.women) {
      if (w.isFamily && !w.listed) {
        valuateWomanForIpo(state, w, rng);
        pendingIpos.push(w.id);
        state.news.unshift({
          week: state.week,
          category: 'IPO_NOTICE',
          womanId: w.id,
          title: `Valuation Revealed: ${w.name} Listed at ${(w.ipoPrice / 100).toFixed(2)} rs`,
          body: `Authority valued ${w.name} at ${(w.valuationWorthPaise / 100).toLocaleString()} rs (${w.totalShares.toLocaleString()} shares). 70% IPO auction is open!`,
        });
      }
    }
  } else {
    state.phase = state.week < 7 ? 'PREP' : 'OPEN_MARKET';
  }

  // Check scheduled New Woman IPOs
  for (const up of state.upcomingIpos) {
    if (up.ipoWeek === state.week) {
      const w = state.womenById[up.womanId];
      if (w && !w.listed) {
        if (!w.totalShares) valuateWomanForIpo(state, w, rng);
        pendingIpos.push(w.id);
      }
    }
  }
  state.pendingIpoWomanIds = pendingIpos;

  // Record player net worth, market snapshots, and conservation check
  const pFin = computeManFinancials(state, player);
  state.playerNetWorthHistory.push({
    week: state.week,
    netWorth: pFin.netWorth,
    cash: pFin.totalCash,
    holdingsValue: pFin.holdingsValue,
  });
  if (state.playerNetWorthHistory.length > 260) {
    state.playerNetWorthHistory.shift();
  }

  recordMarketSnapshots(state);

  const check = verifyConservation(state);
  state.conservationLog.push({
    week: state.week,
    deltaPaise: check.deltaPaise,
    ok: check.ok,
    errors: check.errors,
  });
  if (state.conservationLog.length > 100) state.conservationLog.shift();

  saveRng(state, rng);
  return {
    week: state.week,
    phase: state.phase,
    pendingIpoWomanIds: [...pendingIpos],
    autoCareExecuted,
    conservation: check,
  };
}

/**
 * Resolve all pending IPO auctions (Family Week 7 IPO or New Woman IPOs).
 * playerBidsByWomanId: { [womanId]: [{ qty, maxPricePaise }] }
 */
export function resolvePendingIpos(state, playerBidsByWomanId = {}) {
  const rng = getRng(state);
  const results = [];
  let hadMarketNewIpo = false;

  for (const wid of state.pendingIpoWomanIds) {
    const woman = state.womenById[wid];
    if (!woman || woman.listed) continue;

    const aiBids = generateAiIpoBids(state, woman, rng);
    const pBidsRaw = playerBidsByWomanId[wid] || [];
    const pBids = pBidsRaw
      .filter((b) => b.qty > 0 && b.maxPricePaise > 0)
      .map((b) => ({
        manId: state.men[0].id,
        qty: Math.floor(b.qty),
        maxPricePaise: Math.round(b.maxPricePaise),
      }));

    const res = runBookBuildingIpo(state, woman, [...aiBids, ...pBids]);
    results.push({ ...res, womanName: woman.name, role: woman.role });

    const primaryMan = res.primaryId ? state.menById[res.primaryId] : null;
    state.news.unshift({
      week: state.week,
      category: 'IPO_RESULT',
      womanId: woman.id,
      title: `IPO Cleared: ${woman.name} @ ${(res.clearingPrice / 100).toFixed(2)} rs/sh`,
      body: `${primaryMan ? primaryMan.name : 'Market'} emerged as Primary Holder. ${woman.name} now lives with ${primaryMan ? primaryMan.name : 'Authority registry'}.`,
    });

    if (woman.role === 'MARKET') {
      hadMarketNewIpo = true;
    }
  }

  // Remove resolved upcoming IPO entries & schedule next one if needed
  state.upcomingIpos = state.upcomingIpos.filter(
    (u) => !state.pendingIpoWomanIds.includes(u.womanId)
  );
  if (hadMarketNewIpo && state.upcomingIpos.length === 0) {
    scheduleNextRandomIpo(state, rng);
  }

  state.pendingIpoWomanIds = [];
  state.lastIpoResults = results;
  state.phase = state.week >= 7 ? 'OPEN_MARKET' : 'PREP';

  // Refresh snapshots & conservation after IPO cash/share settlement
  recordMarketSnapshots(state);
  const pFin = computeManFinancials(state, state.men[0]);
  if (state.playerNetWorthHistory.length > 0) {
    const last = state.playerNetWorthHistory[state.playerNetWorthHistory.length - 1];
    if (last.week === state.week) {
      last.netWorth = pFin.netWorth;
      last.cash = pFin.totalCash;
      last.holdingsValue = pFin.holdingsValue;
    }
  }

  const check = verifyConservation(state);
  saveRng(state, rng);

  return { results, conservation: check };
}

/**
 * Convenience helper for headless simulation: fast-forward N weeks automatically,
 * clearing any IPOs with empty player bids (or provided bid callback).
 */
export function simulateWeeksHeadless(state, numWeeks, playerBidFn = null) {
  const reports = [];
  for (let i = 0; i < numWeeks; i++) {
    const turn = advanceWeek(state);
    if (turn.pendingIpoWomanIds.length > 0) {
      const pBids = playerBidFn ? playerBidFn(state, turn.pendingIpoWomanIds) : {};
      resolvePendingIpos(state, pBids);
    }
    reports.push(turn);
  }
  return reports;
}
