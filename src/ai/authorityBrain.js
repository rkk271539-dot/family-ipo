import {
  AUTHORITY_ID,
  AUTHORITY_MAX_PCT,
  AUTHORITY_MIN_PCT,
} from '../engine/constants.js';
import { getOwnedShares } from '../engine/accounting.js';
import {
  cancelManOrders,
  getBookSummary,
  getCircuitBand,
  placeLimitBuy,
  placeLimitSell,
} from '../engine/orderBook.js';
import { computeIntrinsicSharePricePaise } from '../engine/worth.js';

/**
 * Authority Profit-Seeking + Stochastic Brain (GDD 6.1).
 * Always keeps Authority holdings strictly within [10%, 30%] of totalShares.
 */
export function runAuthorityBrain(state, rng) {
  const actionsThisWeek = [];

  for (const woman of state.women) {
    if (!woman.listed || woman.totalShares <= 0) continue;

    // Cancel stale Authority orders on this woman first
    cancelManOrders(state, AUTHORITY_ID, woman.id);

    const minShares = Math.ceil(woman.totalShares * AUTHORITY_MIN_PCT);
    const maxShares = Math.floor(woman.totalShares * AUTHORITY_MAX_PCT);
    const currentShares = getOwnedShares(state.authority, woman.id);

    // 1. Profit-seeking forecast model [-1, +1]
    const intrinsic = computeIntrinsicSharePricePaise(woman, state.marketMood);
    const valGap = (intrinsic - woman.lastPrice) / Math.max(10, woman.lastPrice);

    const careSignal = Math.max(-0.5, Math.min(0.8, (woman.careVelocity || 0) * 0.45));

    const ageSlope =
      woman.age <= 26 ? 0.15 : woman.age <= 31 ? 0.02 : -Math.min(0.35, (woman.age - 31) * 0.03);

    const book = getBookSummary(woman, 3);
    const obImbalance =
      (book.totalBidQty - book.totalAskQty) /
      Math.max(1, book.totalBidQty + book.totalAskQty);

    const hist = woman.priceHistory;
    let momentum = 0;
    if (hist.length >= 3) {
      const pOld = hist[hist.length - 3].price;
      momentum = Math.max(-0.2, Math.min(0.2, (woman.lastPrice - pOld) / Math.max(10, pOld)));
    }

    const newsBias = (woman.recentNewsBias || 0) * 0.25;

    const forecast = Math.max(
      -1,
      Math.min(
        1,
        valGap * 1.8 +
          careSignal * 0.6 +
          ageSlope * 0.5 +
          obImbalance * 0.45 +
          momentum * 0.8 +
          newsBias
      )
    );

    // Map forecast to target % in [10%, 30%]
    let targetPct = 0.20 + forecast * 0.10;

    // 2. Stochastic liquidity nudge (~35% chance per woman per week)
    if (rng.rand() < 0.35) {
      targetPct += rng.randRange(-0.025, 0.025);
    }

    targetPct = Math.max(AUTHORITY_MIN_PCT, Math.min(AUTHORITY_MAX_PCT, targetPct));
    const targetShares = Math.max(
      minShares,
      Math.min(maxShares, Math.round(woman.totalShares * targetPct))
    );

    const diff = targetShares - currentShares;
    const minTradeThreshold = Math.max(500, Math.floor(woman.totalShares * 0.003));
    if (Math.abs(diff) < minTradeThreshold) continue;

    const { minPrice, maxPrice } = getCircuitBand(woman);

    // Cap single-week order size to keep market smooth (<= 2.5% of float)
    const maxWeeklySlice = Math.max(1000, Math.floor(woman.totalShares * 0.025));

    if (diff > 0 && currentShares < maxShares) {
      // Profit-seeking buyback toward 30%
      const buyQty = Math.min(diff, maxShares - currentShares, maxWeeklySlice);
      const bidPrice = Math.min(
        maxPrice,
        Math.max(minPrice, Math.round(woman.lastPrice * rng.randRange(0.99, 1.015)))
      );
      const affordable = Math.floor(state.authority.cash / Math.max(10, bidPrice));
      const finalQty = Math.min(buyQty, affordable);
      if (finalQty > 0) {
        const res = placeLimitBuy(state, AUTHORITY_ID, woman.id, bidPrice, finalQty);
        if (res.ok) {
          const act = {
            week: state.week,
            womanId: woman.id,
            womanName: woman.name,
            action: 'BUYBACK',
            qty: finalQty,
            filledQty: res.filledQty,
            pricePaise: bidPrice,
            forecast: Number(forecast.toFixed(2)),
          };
          actionsThisWeek.push(act);
          state.authority.recentActions.unshift(act);
        }
      }
    } else if (diff < 0 && currentShares > minShares) {
      // Release / dump shares toward 10%
      const sellQty = Math.min(-diff, currentShares - minShares, maxWeeklySlice);
      const askPrice = Math.max(
        minPrice,
        Math.min(maxPrice, Math.round(woman.lastPrice * rng.randRange(0.985, 1.01)))
      );
      if (sellQty > 0) {
        const res = placeLimitSell(state, AUTHORITY_ID, woman.id, askPrice, sellQty);
        if (res.ok) {
          const act = {
            week: state.week,
            womanId: woman.id,
            womanName: woman.name,
            action: 'RELEASE',
            qty: sellQty,
            filledQty: res.filledQty,
            pricePaise: askPrice,
            forecast: Number(forecast.toFixed(2)),
          };
          actionsThisWeek.push(act);
          state.authority.recentActions.unshift(act);
        }
      }
    }
  }

  if (state.authority.recentActions.length > 60) {
    state.authority.recentActions.length = 60;
  }

  return actionsThisWeek;
}
