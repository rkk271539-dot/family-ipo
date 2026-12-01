import {
  AUTHORITY_ID,
  CIRCUIT_LIMIT_PCT,
  TRADING_FEE_BPS,
} from './constants.js';
import {
  ensureHolding,
  getEntity,
  lockShares,
  releaseReservedCash,
  reserveCash,
  unlockShares,
} from './accounting.js';
import { recomputePrimaryHolder } from './primaryResolver.js';

/**
 * Compute weekly +/- 5% circuit breaker band around weekOpenPrice.
 */
export function getCircuitBand(woman) {
  const open = Math.max(10, woman.weekOpenPrice || woman.lastPrice || 100);
  const minPrice = Math.max(10, Math.floor(open * (1 - CIRCUIT_LIMIT_PCT)));
  const maxPrice = Math.max(minPrice + 1, Math.ceil(open * (1 + CIRCUIT_LIMIT_PCT)));
  return { open, minPrice, maxPrice };
}

function calcFee(grossPaise, buyerId) {
  if (buyerId === AUTHORITY_ID) return 0;
  return Math.floor((grossPaise * TRADING_FEE_BPS) / 10000);
}

function sortBuyBook(buys) {
  buys.sort((a, b) => {
    if (b.pricePaise !== a.pricePaise) return b.pricePaise - a.pricePaise;
    return a.seq - b.seq;
  });
}

function sortSellBook(sells) {
  sells.sort((a, b) => {
    if (a.pricePaise !== b.pricePaise) return a.pricePaise - b.pricePaise;
    return a.seq - b.seq;
  });
}

function executeFill(state, woman, buyOrder, sellOrder, fillQty, tradePrice) {
  const buyer = getEntity(state, buyOrder.manId);
  const seller = getEntity(state, sellOrder.manId);
  if (!buyer || !seller || fillQty <= 0) return false;

  const gross = fillQty * tradePrice;
  const fee = calcFee(gross, buyOrder.manId);
  const actualBuyerCost = gross + fee;

  // Determine how much reservedCash corresponds to fillQty
  let reserveSlice;
  if (fillQty === buyOrder.remainingQty) {
    reserveSlice = buyOrder.reservedRemainingPaise;
  } else {
    const perShareMax =
      buyOrder.pricePaise +
      Math.floor((buyOrder.pricePaise * TRADING_FEE_BPS) / 10000);
    reserveSlice = Math.min(
      buyOrder.reservedRemainingPaise,
      fillQty * perShareMax
    );
  }

  // Safety check in case fee rounding ever exceeded slice
  if (reserveSlice < actualBuyerCost) {
    const extraNeeded = actualBuyerCost - reserveSlice;
    if (buyer.cash < extraNeeded) return false;
    buyer.cash -= extraNeeded;
    reserveSlice += extraNeeded;
    buyOrder.reservedRemainingPaise += extraNeeded;
    buyer.reservedCash += extraNeeded;
  }

  // Cash transfer (0 net system delta)
  buyer.reservedCash -= reserveSlice;
  buyOrder.reservedRemainingPaise -= reserveSlice;
  const refund = reserveSlice - actualBuyerCost;
  buyer.cash += refund;
  seller.cash += gross;
  state.authority.cash += fee;

  // Share transfer (0 net share delta)
  const sellerHold = ensureHolding(seller, woman.id);
  const buyerHold = ensureHolding(buyer, woman.id);
  sellerHold.lockedShares -= fillQty;

  // Update buyer weighted average cost
  const prevBuyerShares = buyerHold.shares + buyerHold.lockedShares;
  const newBuyerShares = prevBuyerShares + fillQty;
  if (newBuyerShares > 0) {
    buyerHold.avgCostPaise = Math.round(
      (buyerHold.avgCostPaise * prevBuyerShares + gross) / newBuyerShares
    );
  }
  buyerHold.shares += fillQty;

  // Realized PnL tracking for seller (non-Authority)
  if (seller.stats) {
    const costBasis = (sellerHold.avgCostPaise || tradePrice) * fillQty;
    seller.stats.realizedPnl += gross - costBasis;
    seller.stats.totalVolume += gross;
    seller.stats.tradesCount += 1;
  }
  if (buyer.stats) {
    buyer.stats.totalVolume += gross;
    buyer.stats.tradesCount += 1;
  }

  // Update order quantities
  buyOrder.remainingQty -= fillQty;
  sellOrder.remainingQty -= fillQty;

  // Update woman lastPrice & volume
  woman.lastPrice = tradePrice;
  woman.weekVolumeShares = (woman.weekVolumeShares || 0) + fillQty;
  woman.weekVolumePaise = (woman.weekVolumePaise || 0) + gross;

  // Track Authority flows
  if (fee > 0) {
    state.authority.flowStats.feesCollected += fee;
  }
  state.authority.flowStats.tradeVolumePaise += gross;
  state.authority.flowStats.weeklyTrades += 1;
  state.authority.flowStats.totalTrades += 1;

  // Record in ledger
  const trade = {
    id: `TR_${++state.nextSeq}`,
    week: state.week,
    womanId: woman.id,
    pricePaise: tradePrice,
    qty: fillQty,
    grossPaise: gross,
    feePaise: fee,
    buyerId: buyOrder.manId,
    sellerId: sellOrder.manId,
    buyerName: buyer.name,
    sellerName: seller.name,
  };
  woman.trades.push(trade);
  if (woman.trades.length > 250) {
    woman.trades.shift();
  }

  return trade;
}

/**
 * Match all crossing orders in a woman's order book that fall within the
 * weekly +/- 5% circuit breaker band, preserving price-time priority.
 * Note: Resting order sets the trade price.
 */
export function matchOrderBook(state, woman, incomingSide = null) {
  if (!woman.listed) return [];
  const book = woman.orderBook;
  const { minPrice, maxPrice } = getCircuitBand(woman);
  const trades = [];

  sortBuyBook(book.buys);
  sortSellBook(book.sells);

  let guard = 0;
  while (guard++ < 5000) {
    // Find best eligible buy and sell within circuit band, avoiding self-trades
    let matchedAny = false;

    for (let bi = 0; bi < book.buys.length; bi++) {
      const buy = book.buys[bi];
      if (buy.remainingQty <= 0) continue;
      if (buy.pricePaise < minPrice) break; // sorted desc; none below can beat minPrice

      for (let si = 0; si < book.sells.length; si++) {
        const sell = book.sells[si];
        if (sell.remainingQty <= 0) continue;
        if (sell.pricePaise > maxPrice) break; // sorted asc
        if (sell.pricePaise > buy.pricePaise) break; // no cross
        if (buy.manId === sell.manId) continue; // self-trade prevention

        // Determine resting order price clamped to the weekly +/-5% circuit band,
        // ensuring highest bidder & lowest seller are never skipped due to limit > maxPrice
        const resting =
          incomingSide === 'BUY'
            ? sell
            : incomingSide === 'SELL'
            ? buy
            : buy.seq < sell.seq
            ? buy
            : sell;
        const tradePrice = Math.max(minPrice, Math.min(maxPrice, resting.pricePaise));

        if (sell.pricePaise > tradePrice || buy.pricePaise < tradePrice) {
          continue;
        }

        const fillQty = Math.min(buy.remainingQty, sell.remainingQty);
        const trade = executeFill(state, woman, buy, sell, fillQty, tradePrice);
        if (trade) {
          trades.push(trade);
          matchedAny = true;
          break;
        }
      }
      if (matchedAny) break;
    }

    // Prune filled orders
    book.buys = book.buys.filter((o) => o.remainingQty > 0);
    book.sells = book.sells.filter((o) => o.remainingQty > 0);

    if (!matchedAny) break;
  }

  if (trades.length > 0) {
    recomputePrimaryHolder(state, woman, state.week);
  }
  return trades;
}

/**
 * Place a Limit Buy order. Reserves cash immediately; stays pending if unfilled
 * or if outside the weekly circuit band.
 */
export function placeLimitBuy(state, manId, womanId, pricePaise, qty) {
  const woman = state.womenById[womanId];
  const man = getEntity(state, manId);
  if (!woman || !woman.listed || !man) {
    return { ok: false, reason: 'Invalid woman or trader' };
  }

  const p = Math.round(pricePaise);
  const q = Math.floor(qty);
  if (p < 10 || q <= 0) {
    return { ok: false, reason: 'Invalid price or quantity' };
  }

  const maxFee = manId === AUTHORITY_ID ? 0 : Math.floor((p * q * TRADING_FEE_BPS) / 10000);
  const reserveTotal = p * q + maxFee;
  if (!reserveCash(man, reserveTotal)) {
    return { ok: false, reason: 'Insufficient cash' };
  }

  const order = {
    id: `ORD_${++state.nextSeq}`,
    seq: state.nextSeq,
    manId,
    womanId,
    side: 'BUY',
    pricePaise: p,
    qty: q,
    remainingQty: q,
    reservedRemainingPaise: reserveTotal,
    createdWeek: state.week,
  };

  woman.orderBook.buys.push(order);
  const trades = matchOrderBook(state, woman, 'BUY');

  return {
    ok: true,
    orderId: order.id,
    filledQty: q - order.remainingQty,
    remainingQty: order.remainingQty,
    trades,
  };
}

/**
 * Place a Limit Sell order. Locks shares immediately; stays pending if unfilled.
 */
export function placeLimitSell(state, manId, womanId, pricePaise, qty) {
  const woman = state.womenById[womanId];
  const man = getEntity(state, manId);
  if (!woman || !woman.listed || !man) {
    return { ok: false, reason: 'Invalid woman or trader' };
  }

  const p = Math.round(pricePaise);
  const q = Math.floor(qty);
  if (p < 10 || q <= 0) {
    return { ok: false, reason: 'Invalid price or quantity' };
  }

  if (!lockShares(man, womanId, q)) {
    return { ok: false, reason: 'Insufficient free shares' };
  }

  // Clear gifted control status when recipient lists shares for sale (GDD 7.5)
  const hold = man.holdings[womanId];
  if (hold && hold.giftedFrom) {
    let toClear = q;
    for (const giverId of Object.keys(hold.giftedFrom)) {
      if (toClear <= 0) break;
      const gQty = hold.giftedFrom[giverId] || 0;
      const used = Math.min(gQty, toClear);
      hold.giftedFrom[giverId] -= used;
      if (hold.giftedFrom[giverId] <= 0) delete hold.giftedFrom[giverId];
      toClear -= used;
    }
  }

  const order = {
    id: `ORD_${++state.nextSeq}`,
    seq: state.nextSeq,
    manId,
    womanId,
    side: 'SELL',
    pricePaise: p,
    qty: q,
    remainingQty: q,
    createdWeek: state.week,
  };

  woman.orderBook.sells.push(order);
  const trades = matchOrderBook(state, woman, 'SELL');

  return {
    ok: true,
    orderId: order.id,
    filledQty: q - order.remainingQty,
    remainingQty: order.remainingQty,
    trades,
  };
}

/**
 * Market Buy: buys immediately at best available sell prices up to the
 * weekly +5% circuit limit (and within buyer's cash). Unfilled remainder is NOT left on book.
 */
export function placeMarketBuy(state, manId, womanId, qty) {
  const woman = state.womenById[womanId];
  const man = getEntity(state, manId);
  if (!woman || !woman.listed || !man) {
    return { ok: false, reason: 'Invalid woman or trader' };
  }

  const q = Math.floor(qty);
  if (q <= 0) return { ok: false, reason: 'Invalid quantity' };

  const { maxPrice } = getCircuitBand(woman);
  sortSellBook(woman.orderBook.sells);

  // Estimate affordable qty at maxPrice (or walk book)
  let remainingWanted = q;
  let totalFilled = 0;
  const allTrades = [];

  for (const sell of woman.orderBook.sells) {
    if (remainingWanted <= 0) break;
    if (sell.remainingQty <= 0) continue;
    if (sell.manId === manId) continue;
    if (sell.pricePaise > maxPrice) break;

    const unitCostWithFee =
      sell.pricePaise +
      (manId === AUTHORITY_ID
        ? 0
        : Math.floor((sell.pricePaise * TRADING_FEE_BPS) / 10000));
    const maxAfford = Math.floor(man.cash / Math.max(1, unitCostWithFee));
    const take = Math.min(remainingWanted, sell.remainingQty, maxAfford);
    if (take <= 0) break;

    const res = placeLimitBuy(state, manId, womanId, sell.pricePaise, take);
    if (res.ok) {
      totalFilled += res.filledQty;
      remainingWanted -= res.filledQty;
      allTrades.push(...res.trades);
      if (res.remainingQty > 0) {
        cancelOrder(state, womanId, res.orderId);
      }
    }
  }

  return {
    ok: totalFilled > 0,
    filledQty: totalFilled,
    trades: allTrades,
    reason: totalFilled === 0 ? 'No matching sell liquidity within circuit band or cash' : undefined,
  };
}

/**
 * Cancel an open order and release reserved cash or locked shares.
 */
export function cancelOrder(state, womanId, orderId) {
  const woman = state.womenById[womanId];
  if (!woman) return false;

  const bIdx = woman.orderBook.buys.findIndex((o) => o.id === orderId);
  if (bIdx !== -1) {
    const [order] = woman.orderBook.buys.splice(bIdx, 1);
    const man = getEntity(state, order.manId);
    if (man && order.reservedRemainingPaise > 0) {
      releaseReservedCash(man, order.reservedRemainingPaise);
      order.reservedRemainingPaise = 0;
    }
    return true;
  }

  const sIdx = woman.orderBook.sells.findIndex((o) => o.id === orderId);
  if (sIdx !== -1) {
    const [order] = woman.orderBook.sells.splice(sIdx, 1);
    const man = getEntity(state, order.manId);
    if (man && order.remainingQty > 0) {
      unlockShares(man, womanId, order.remainingQty);
    }
    return true;
  }

  return false;
}

/**
 * Cancel all open orders for a man across all women (or a specific woman).
 */
export function cancelManOrders(state, manId, womanId = null) {
  const targets = womanId ? [state.womenById[womanId]] : state.women;
  let count = 0;
  for (const w of targets) {
    if (!w) continue;
    const ids = [
      ...w.orderBook.buys.filter((o) => o.manId === manId).map((o) => o.id),
      ...w.orderBook.sells.filter((o) => o.manId === manId).map((o) => o.id),
    ];
    for (const id of ids) {
      if (cancelOrder(state, w.id, id)) count++;
    }
  }
  return count;
}

/**
 * Summarize top book depth (best bid, best ask, spread, aggregated levels).
 */
export function getBookSummary(woman, levels = 5) {
  const buys = [...woman.orderBook.buys].filter((o) => o.remainingQty > 0);
  const sells = [...woman.orderBook.sells].filter((o) => o.remainingQty > 0);
  sortBuyBook(buys);
  sortSellBook(sells);

  const agg = (orders) => {
    const map = new Map();
    for (const o of orders) {
      map.set(o.pricePaise, (map.get(o.pricePaise) || 0) + o.remainingQty);
    }
    return Array.from(map.entries())
      .slice(0, levels)
      .map(([pricePaise, qty]) => ({ pricePaise, qty }));
  };

  const bidLevels = agg(buys);
  const askLevels = agg(sells);
  const bestBid = bidLevels[0]?.pricePaise ?? null;
  const bestAsk = askLevels[0]?.pricePaise ?? null;
  const spread = bestBid !== null && bestAsk !== null ? bestAsk - bestBid : null;

  return {
    bestBid,
    bestAsk,
    spread,
    bidLevels,
    askLevels,
    totalBidQty: buys.reduce((s, o) => s + o.remainingQty, 0),
    totalAskQty: sells.reduce((s, o) => s + o.remainingQty, 0),
  };
}
