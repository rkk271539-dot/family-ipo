import {
  AUTHORITY_ID,
  AUTHORITY_IPO_PCT,
  AUTHORITY_MAX_PCT,
  MAX_PRIMARY_WOMEN,
} from './constants.js';
import {
  ensureHolding,
  getEntity,
  getOwnedShares,
} from './accounting.js';
import {
  cancelManOrders,
  getCircuitBand,
  matchOrderBook,
  placeLimitBuy,
  placeLimitSell,
} from './orderBook.js';
import {
  findPrimaryCapViolations,
  recomputePrimaryHolder,
} from './primaryResolver.js';
import { estimateWorthPaise, solveShareSplit } from './worth.js';

/**
 * Value a woman at Valuation Phase (or new IPO generation).
 * Sets totalShares, ipoPrice, lastPrice, weekOpenPrice.
 */
export function valuateWomanForIpo(state, woman, rng) {
  const worthPaise = estimateWorthPaise(woman, state.marketMood, rng);
  const split = solveShareSplit(worthPaise, rng);

  woman.valuationWorthPaise = split.worthPaise;
  woman.totalShares = split.shares;
  woman.ipoPrice = split.pricePaise;
  woman.lastPrice = split.pricePaise;
  woman.weekOpenPrice = split.pricePaise;

  return split;
}

/**
 * Execute Book-Building IPO Auction for a woman.
 * Authority retains 30%; remaining 70% goes to open auction.
 * Bids: [{ manId, qty, maxPricePaise }]
 */
export function runBookBuildingIpo(state, woman, rawBids) {
  if (!woman.totalShares || !woman.ipoPrice) {
    throw new Error(`Woman ${woman.id} not valuated before IPO`);
  }

  const totalShares = woman.totalShares;
  const authShares = Math.round(totalShares * AUTHORITY_IPO_PCT);
  const floatShares = totalShares - authShares;

  // Give Authority its 30% stake
  const authHold = ensureHolding(state.authority, woman.id);
  authHold.shares += authShares;
  authHold.avgCostPaise = woman.ipoPrice;

  // Aggregate & validate bids per man (take all valid bids with affordable cash)
  const validBids = [];
  for (let i = 0; i < rawBids.length; i++) {
    const b = rawBids[i];
    const man = getEntity(state, b.manId);
    if (!man || b.manId === AUTHORITY_ID) continue;
    const qty = Math.floor(b.qty);
    const maxP = Math.round(b.maxPricePaise);
    if (qty <= 0 || maxP < 10) continue;
    validBids.push({
      manId: b.manId,
      qty,
      maxPricePaise: maxP,
      seq: i,
    });
  }

  // Candidate clearing prices: unique bid max prices sorted desc, plus floor at 70% IPO price
  const floorPrice = Math.max(10, Math.round(woman.ipoPrice * 0.70));
  const priceSet = new Set(validBids.map((b) => b.maxPricePaise));
  priceSet.add(woman.ipoPrice);
  priceSet.add(floorPrice);
  const candidates = Array.from(priceSet).sort((a, b) => b - a);

  // Track cumulative cash per bidder so multiple bids from same man don't overspend his cash
  const affordableDemandAt = (price) => {
    const spentByMan = {};
    let total = 0;
    const eligible = [];
    // Higher maxPrice bids get priority
    const sorted = validBids
      .filter((b) => b.maxPricePaise >= price)
      .sort((a, b) => b.maxPricePaise - a.maxPricePaise || a.seq - b.seq);

    for (const b of sorted) {
      const man = state.menById[b.manId];
      const availCash = man.cash - (spentByMan[b.manId] || 0);
      const maxAffordQty = Math.floor(availCash / price);
      const q = Math.min(b.qty, maxAffordQty);
      if (q > 0) {
        spentByMan[b.manId] = (spentByMan[b.manId] || 0) + q * price;
        total += q;
        eligible.push({ ...b, effectiveQty: q });
      }
    }
    return { total, eligible };
  };

  let clearingPrice = floorPrice;
  let chosenEligible = [];

  for (const p of candidates) {
    if (p < floorPrice) continue;
    const res = affordableDemandAt(p);
    if (res.total >= floatShares) {
      clearingPrice = p;
      chosenEligible = res.eligible;
      break;
    }
    // Keep highest demand fallback in case total demand < floatShares
    if (res.total > chosenEligible.reduce((s, e) => s + e.effectiveQty, 0)) {
      clearingPrice = p;
      chosenEligible = res.eligible;
    }
  }

  // Allocate floatShares among chosenEligible (strictly higher bids first, marginal pro-rata)
  const allocations = new Map(); // manId -> qty
  const totalEligibleDemand = chosenEligible.reduce((s, e) => s + e.effectiveQty, 0);

  if (totalEligibleDemand >= floatShares) {
    const strictlyAbove = chosenEligible.filter((b) => b.maxPricePaise > clearingPrice);
    const atClearing = chosenEligible.filter((b) => b.maxPricePaise === clearingPrice);
    const sumAbove = strictlyAbove.reduce((s, b) => s + b.effectiveQty, 0);

    let remaining = floatShares;
    if (sumAbove <= floatShares) {
      for (const b of strictlyAbove) {
        allocations.set(b.manId, (allocations.get(b.manId) || 0) + b.effectiveQty);
        remaining -= b.effectiveQty;
      }
      // Pro-rata at marginal clearing price
      const sumAt = atClearing.reduce((s, b) => s + b.effectiveQty, 0);
      if (remaining > 0 && sumAt > 0) {
        let given = 0;
        for (const b of atClearing) {
          const share = Math.floor((remaining * b.effectiveQty) / sumAt);
          allocations.set(b.manId, (allocations.get(b.manId) || 0) + share);
          given += share;
        }
        let leftover = remaining - given;
        for (const b of atClearing) {
          if (leftover <= 0) break;
          allocations.set(b.manId, (allocations.get(b.manId) || 0) + 1);
          leftover--;
        }
      }
    } else {
      // Even strictly above exceeds floatShares: pro-rata across strictlyAbove
      let given = 0;
      for (const b of strictlyAbove) {
        const share = Math.floor((floatShares * b.effectiveQty) / sumAbove);
        allocations.set(b.manId, (allocations.get(b.manId) || 0) + share);
        given += share;
      }
      let leftover = floatShares - given;
      for (const b of strictlyAbove) {
        if (leftover <= 0) break;
        allocations.set(b.manId, (allocations.get(b.manId) || 0) + 1);
        leftover--;
      }
    }
  } else {
    // Undersubscribed fallback: fill all eligible, and syndicate/cash-rich men underwrite remainder at floor
    let remaining = floatShares;
    for (const b of chosenEligible) {
      allocations.set(b.manId, (allocations.get(b.manId) || 0) + b.effectiveQty);
      remaining -= b.effectiveQty;
    }
    if (remaining > 0) {
      // Cash-richest men absorb remaining float at floorPrice so Authority stays strictly 30%
      const richMen = [...state.men]
        .filter((m) => !m.isPlayer && m.cash >= clearingPrice * 100)
        .sort((a, b) => b.cash - a.cash);
      for (const m of richMen) {
        if (remaining <= 0) break;
        const alreadyCost = (allocations.get(m.id) || 0) * clearingPrice;
        const canAfford = Math.floor((m.cash - alreadyCost) / clearingPrice);
        const take = Math.min(remaining, Math.max(0, Math.floor(canAfford * 0.25)));
        if (take > 0) {
          allocations.set(m.id, (allocations.get(m.id) || 0) + take);
          remaining -= take;
        }
      }
      // If still remaining in tiny headless tests, allocate to richest affordable men up to 80% cash
      if (remaining > 0) {
        for (const m of richMen) {
          if (remaining <= 0) break;
          const alreadyCost = (allocations.get(m.id) || 0) * clearingPrice;
          const canAfford = Math.floor((m.cash - alreadyCost) / clearingPrice);
          const take = Math.min(remaining, canAfford);
          if (take > 0) {
            allocations.set(m.id, (allocations.get(m.id) || 0) + take);
            remaining -= take;
          }
        }
      }
      // Final safety: if still unplaced, Authority holds remainder temporarily (reduces on market next turn)
      if (remaining > 0) {
        authHold.shares += remaining;
      }
    }
  }

  // Settle cash & shares cleanly
  let totalIpoCash = 0;
  let totalAllocated = 0;
  const winners = [];

  for (const [manId, qty] of allocations.entries()) {
    if (qty <= 0) continue;
    const man = state.menById[manId];
    const cost = qty * clearingPrice;
    if (man.cash < cost) continue; // safety guard
    man.cash -= cost;
    state.authority.cash += cost;
    totalIpoCash += cost;
    totalAllocated += qty;

    const h = ensureHolding(man, woman.id);
    const prev = h.shares + h.lockedShares;
    h.avgCostPaise = Math.round((h.avgCostPaise * prev + cost) / (prev + qty));
    h.shares += qty;
    winners.push({ manId, name: man.name, qty, costPaise: cost });
  }

  // Mark woman listed
  woman.listed = true;
  woman.ipoClearingPrice = clearingPrice;
  woman.lastPrice = clearingPrice;
  woman.weekOpenPrice = clearingPrice;
  woman.weekVolumeShares = totalAllocated;
  woman.weekVolumePaise = totalIpoCash;

  state.authority.flowStats.ipoProceeds += totalIpoCash;

  // Record IPO price point in history
  woman.priceHistory.push({
    week: state.week,
    price: clearingPrice,
    volume: totalAllocated,
    marketCap: clearingPrice * woman.totalShares,
    primaryPct: 0,
  });

  // Recompute Primary Holder
  const prevPrimary = woman.primaryId;
  recomputePrimaryHolder(state, woman, state.week);
  const latestPt = woman.priceHistory[woman.priceHistory.length - 1];
  if (woman.primaryId && latestPt) {
    const pMan = state.menById[woman.primaryId];
    latestPt.primaryPct = Number(
      ((getOwnedShares(pMan, woman.id) / woman.totalShares) * 100).toFixed(2)
    );
  }

  // Enforce max 3 primary women cap
  const liquidations = enforcePrimaryCap(state);

  return {
    womanId: woman.id,
    clearingPrice,
    ipoPrice: woman.ipoPrice,
    totalShares,
    authShares,
    floatShares,
    totalAllocated,
    totalIpoCash,
    primaryId: woman.primaryId,
    prevPrimaryId: prevPrimary,
    winners: winners.sort((a, b) => b.qty - a.qty),
    liquidations,
  };
}

/**
 * Enforce MAX_PRIMARY_WOMEN (3) rule (Section 6.4).
 * If a man holds > 3 primaries, Authority forces liquidation of shares in his
 * 4th (newest) primary woman in slices into the order book.
 */
export function enforcePrimaryCap(state) {
  const actions = [];
  let guard = 0;

  while (guard++ < 25) {
    const violations = findPrimaryCapViolations(state);
    if (violations.length === 0) break;

    for (const { manId, womenList } of violations) {
      const man = state.menById[manId];
      // Choose newest primary (4th acquired) to liquidate first
      const sorted = [...womenList].sort(
        (a, b) => (b.primarySinceWeek || 0) - (a.primarySinceWeek || 0)
      );
      const targetWoman = sorted[0];

      // Cancel his open buy orders in targetWoman first
      const buyIds = targetWoman.orderBook.buys
        .filter((o) => o.manId === manId)
        .map((o) => o.id);
      for (const id of buyIds) {
        // cancelOrder imported via orderBook
        const idx = targetWoman.orderBook.buys.findIndex((o) => o.id === id);
        if (idx !== -1) {
          const [ord] = targetWoman.orderBook.buys.splice(idx, 1);
          man.reservedCash -= ord.reservedRemainingPaise;
          man.cash += ord.reservedRemainingPaise;
        }
      }

      // Find #2 non-Authority holder's shares
      let secondShares = 0;
      for (const other of state.men) {
        if (other.id === manId) continue;
        const s = getOwnedShares(other, targetWoman.id);
        if (s > secondShares) secondShares = s;
      }

      const myHold = ensureHolding(man, targetWoman.id);
      const myTotal = myHold.shares + myHold.lockedShares;
      // Target dropping below secondShares (or liquidate 55% if secondShares is 0)
      const targetKeep = secondShares > 0 ? Math.max(0, secondShares - 1) : Math.floor(myTotal * 0.4);
      const toLiquidate = Math.min(myHold.shares, Math.max(1, myTotal - targetKeep));

      if (toLiquidate <= 0) {
        // Unlock his existing sell orders if needed or skip
        break;
      }

      const { minPrice } = getCircuitBand(targetWoman);
      const slices = 4;
      const perSlice = Math.floor(toLiquidate / slices);
      let rem = toLiquidate;
      let soldQty = 0;

      for (let s = 0; s < slices; s++) {
        const q = s === slices - 1 ? rem : Math.min(rem, perSlice);
        if (q <= 0) continue;
        rem -= q;
        // Price slices progressively down toward circuit floor to clear against bids
        const slicePrice = Math.max(
          minPrice,
          Math.round(targetWoman.lastPrice * (1 - 0.01 * s))
        );
        const res = placeLimitSell(state, manId, targetWoman.id, slicePrice, q);
        if (res.ok) soldQty += res.filledQty;
      }

      // If book bids weren't deep enough to take her below #2, Authority can buy up to its 30% cap
      recomputePrimaryHolder(state, targetWoman, state.week);
      if (targetWoman.primaryId === manId) {
        const authHold = getOwnedShares(state.authority, targetWoman.id);
        const maxAuth = Math.floor(targetWoman.totalShares * AUTHORITY_MAX_PCT);
        const authRoom = Math.max(0, maxAuth - authHold);
        if (authRoom > 0 && state.authority.cash >= minPrice) {
          matchOrderBook(state, targetWoman);
          const stillNeeded = Math.max(
            0,
            getOwnedShares(man, targetWoman.id) - Math.max(0, secondShares - 1)
          );
          const authBuyQty = Math.min(
            authRoom,
            stillNeeded,
            Math.floor(state.authority.cash / minPrice)
          );
          if (authBuyQty > 0) {
            const bRes = placeLimitBuy(
              state,
              AUTHORITY_ID,
              targetWoman.id,
              targetWoman.lastPrice,
              authBuyQty
            );
            if (bRes.ok) soldQty += bRes.filledQty;
          }
        }
      }

      recomputePrimaryHolder(state, targetWoman, state.week);
      actions.push({
        manId,
        manName: man.name,
        womanId: targetWoman.id,
        womanName: targetWoman.name,
        liquidatedListed: toLiquidate,
        filledImmediately: soldQty,
        newPrimaryId: targetWoman.primaryId,
      });

      state.news.unshift({
        week: state.week,
        category: 'AUTHORITY',
        womanId: targetWoman.id,
        title: `Forced Liquidation: ${man.name} Breached 3-Primary Cap`,
        body: `Authority ordered ${man.name} to liquidate ${toLiquidate.toLocaleString()} shares of ${targetWoman.name} to restore the 3-primary limit.`,
      });
    }
  }

  return actions;
}
