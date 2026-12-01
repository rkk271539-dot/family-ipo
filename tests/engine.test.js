import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUTHORITY_ID,
  LAKH_PAISE,
} from '../src/engine/constants.js';
import {
  ensureHolding,
  getOwnedShares,
  verifyConservation,
} from '../src/engine/accounting.js';
import {
  canChatWithWoman,
  getReplyBankCount,
  sendChatMessage,
} from '../src/engine/chatEngine.js';
import { toggleWomanAutoCare } from '../src/engine/careAndFinance.js';
import { enforcePrimaryCap, runBookBuildingIpo, valuateWomanForIpo } from '../src/engine/ipo.js';
import {
  cancelOrder,
  matchOrderBook,
  placeLimitBuy,
  placeLimitSell,
  placeMarketBuy,
} from '../src/engine/orderBook.js';
import {
  findPrimaryCapViolations,
  giftShares,
  recomputePrimaryHolder,
} from '../src/engine/primaryResolver.js';
import { SeededRNG } from '../src/engine/rng.js';
import { advanceWeek, resolvePendingIpos } from '../src/engine/turnEngine.js';
import { estimateWorthPaise, solveShareSplit } from '../src/engine/worth.js';
import { createGameState } from '../src/engine/worldGen.js';

test('Share-split solver reproduces exact worth for 10,000 random worths', () => {
  const rng = new SeededRNG('split-test-10k');
  for (let i = 0; i < 10_000; i++) {
    const lakhs = rng.randInt(5, 350);
    const worthPaise = lakhs * LAKH_PAISE;
    const split = solveShareSplit(worthPaise, rng);
    assert.equal(
      split.shares * split.pricePaise,
      worthPaise,
      `Failed exact worth at ${lakhs}L`
    );
    if (lakhs >= 10 && lakhs <= 200) {
      assert.ok(
        split.shares >= 400_000 && split.shares <= 1_500_000,
        `Out of band shares ${split.shares} for ${lakhs}L`
      );
    }
  }
});

test('Worth estimator hits reference targets (~25L wife, ~75L daughter)', () => {
  const rng = new SeededRNG('worth-ref-test');
  const state = createGameState({
    seed: 'worth-ref-test',
    includeDaughter: true,
    aiCount: 20,
    marketWomenCount: 5,
  });
  const wife = state.women.find((w) => w.role === 'WIFE');
  const daughter = state.women.find((w) => w.role === 'DAUGHTER');

  const wifeWorth = estimateWorthPaise(wife, 1.0, rng, 1.0);
  const daughterWorth = estimateWorthPaise(daughter, 1.0, rng, 1.0);

  assert.ok(
    wifeWorth >= 20 * LAKH_PAISE && wifeWorth <= 32 * LAKH_PAISE,
    `Wife worth ${wifeWorth / LAKH_PAISE}L not near 25L`
  );
  assert.ok(
    daughterWorth >= 65 * LAKH_PAISE && daughterWorth <= 85 * LAKH_PAISE,
    `Daughter worth ${daughterWorth / LAKH_PAISE}L not near 75L`
  );
});

test('Order book: price-time priority, partial fills, cancel, pending buy outside circuit band', () => {
  const state = createGameState({
    seed: 'ob-unit-test',
    aiCount: 10,
    marketWomenCount: 1,
  });
  const w = state.women.find((x) => x.listed);
  const m1 = state.men[1];
  const m2 = state.men[2];
  const m3 = state.men[3];

  w.orderBook.buys = [];
  w.orderBook.sells = [];
  w.lastPrice = 1000;
  w.weekOpenPrice = 1000;

  ensureHolding(m1, w.id).shares += 1000;
  w.totalShares += 1000;
  const addCash2 = 5_000_000 - m2.cash;
  const addCash3 = 5_000_000 - m3.cash;
  m2.cash = 5_000_000;
  m3.cash = 5_000_000;
  state.flowTracker.initialNetLiquid += addCash2 + addCash3;

  const s1 = placeLimitSell(state, m1.id, w.id, 1020, 300);
  const s2 = placeLimitSell(state, m1.id, w.id, 1000, 400);
  assert.equal(s1.ok, true);
  assert.equal(s2.ok, true);

  const b1 = placeLimitBuy(state, m2.id, w.id, 1025, 500);
  assert.equal(b1.ok, true);
  assert.equal(b1.filledQty, 500);
  assert.equal(b1.remainingQty, 0);
  assert.equal(b1.trades[0].pricePaise, 1000);
  assert.equal(b1.trades[0].qty, 400);
  assert.equal(b1.trades[1].pricePaise, 1020);
  assert.equal(b1.trades[1].qty, 100);

  assert.equal(w.orderBook.sells.length, 1);
  assert.equal(w.orderBook.sells[0].remainingQty, 200);

  const b2 = placeLimitBuy(state, m3.id, w.id, 1060, 300);
  assert.equal(b2.filledQty, 200);
  assert.equal(b2.remainingQty, 100);

  const s3 = placeLimitSell(state, m1.id, w.id, 1060, 100);
  assert.equal(s3.filledQty, 0);
  assert.equal(s3.remainingQty, 100);

  w.weekOpenPrice = 1020;
  const deferredTrades = matchOrderBook(state, w);
  assert.equal(deferredTrades.length, 1);
  assert.equal(deferredTrades[0].qty, 100);
  assert.equal(deferredTrades[0].pricePaise, 1060);

  const cashBefore = m2.cash;
  const b3 = placeLimitBuy(state, m2.id, w.id, 980, 150);
  assert.ok(m2.cash < cashBefore);
  assert.equal(cancelOrder(state, w.id, b3.orderId), true);
  assert.equal(m2.cash, cashBefore);
  assert.equal(m2.reservedCash, 0);

  placeLimitSell(state, m1.id, w.id, 1030, 50);
  const mb = placeMarketBuy(state, m2.id, w.id, 50);
  assert.equal(mb.ok, true);
  assert.equal(mb.filledQty, 50);

  const cons = verifyConservation(state);
  assert.equal(cons.ok, true, cons.errors.join('; '));
});

test('Primary resolver: Authority ignored, ties keep incumbent, gifted shares & floated-not-sold rules', () => {
  const state = createGameState({
    seed: 'primary-edge-test',
    aiCount: 5,
    marketWomenCount: 1,
  });
  const w = state.women.find((x) => x.listed);
  const m1 = state.men[1];
  const m2 = state.men[2];
  const m3 = state.men[3];

  state.authority.holdings[w.id] = { shares: 500_000, lockedShares: 0, avgCostPaise: 100, giftedFrom: {} };
  for (const m of state.men) {
    m.holdings[w.id] = { shares: 0, lockedShares: 0, avgCostPaise: 0, giftedFrom: {} };
  }
  w.totalShares = 800_000;
  w.primaryId = null;

  m1.holdings[w.id].shares = 160_000;
  m2.holdings[w.id].shares = 140_000;
  recomputePrimaryHolder(state, w, 1);
  assert.equal(w.primaryId, m1.id);

  state.authority.holdings[w.id].shares = 480_000;
  m2.holdings[w.id].shares = 160_000;
  recomputePrimaryHolder(state, w, 2);
  assert.equal(w.primaryId, m1.id);

  placeLimitSell(state, m1.id, w.id, 2000, 100_000);
  recomputePrimaryHolder(state, w, 2);
  assert.equal(w.primaryId, m1.id);

  const gOk = giftShares(state, m1, m3, w.id, 50_000);
  assert.equal(gOk, true);
  recomputePrimaryHolder(state, w, 2);
  assert.equal(w.primaryId, m1.id);
});

test('Forced 4th-primary liquidation triggers and restores <= 3 primaries with exact conservation', () => {
  const state = createGameState({
    seed: 'cap4-test',
    aiCount: 15,
    marketWomenCount: 5,
  });

  const targetMan = state.men[1];
  const listed = state.women.filter((w) => w.listed);

  const buyer = state.men[2];
  const topUp = 500_000_000;
  buyer.cash += topUp;
  state.flowTracker.initialNetLiquid += topUp;

  for (let i = 0; i < 4; i++) {
    const w = listed[i];
    const prevP = state.menById[w.primaryId];
    if (prevP && prevP.id !== targetMan.id) {
      const q = prevP.holdings[w.id].shares;
      prevP.holdings[w.id].shares = 0;
      ensureHolding(targetMan, w.id).shares += q;
      recomputePrimaryHolder(state, w, state.week + i);
    }
  }

  const fourth = listed[3];
  placeLimitBuy(state, buyer.id, fourth.id, fourth.lastPrice, Math.floor(fourth.totalShares * 0.45));

  const violationsBefore = findPrimaryCapViolations(state);
  assert.equal(violationsBefore.length, 1);

  const actions = enforcePrimaryCap(state);
  assert.ok(actions.length >= 1);

  const violationsAfter = findPrimaryCapViolations(state);
  assert.equal(violationsAfter.length, 0);

  const cons = verifyConservation(state);
  assert.equal(cons.ok, true, cons.errors.join('; '));
});

test('Book-building IPO clears exactly 70% float + 30% Authority', () => {
  const state = createGameState({
    seed: 'ipo-clearing-test',
    includeDaughter: false,
    aiCount: 30,
    marketWomenCount: 3,
  });
  const rng = new SeededRNG('ipo-clearing-test');
  const wife = state.women.find((w) => w.role === 'WIFE');
  valuateWomanForIpo(state, wife, rng);

  const bids = state.men.slice(1, 20).map((m, idx) => ({
    manId: m.id,
    qty: Math.floor(wife.totalShares * 0.08),
    maxPricePaise: Math.round(wife.ipoPrice * (0.9 + idx * 0.02)),
  }));

  const res = runBookBuildingIpo(state, wife, bids);
  assert.equal(res.totalAllocated, res.floatShares);
  assert.equal(
    getOwnedShares(state.authority, wife.id),
    res.authShares
  );
  assert.ok(wife.primaryId && wife.primaryId !== AUTHORITY_ID);

  const cons = verifyConservation(state);
  assert.equal(cons.ok, true, cons.errors.join('; '));
});

test('Order book never skips highest bidder even when limit > +5% circuit cap', () => {
  const state = createGameState({
    seed: 'ob-priority-cap',
    aiCount: 5,
    marketWomenCount: 1,
  });
  const w = state.women.find((x) => x.listed);
  const seller = state.men[1];
  const highBuyer = state.men[2];
  const lowBuyer = state.men[3];

  w.orderBook.buys = [];
  w.orderBook.sells = [];
  w.lastPrice = 1000;
  w.weekOpenPrice = 1000;

  ensureHolding(seller, w.id).shares += 1000;
  w.totalShares += 1000;

  const bHigh = placeLimitBuy(state, highBuyer.id, w.id, 1200, 300);
  const bLow = placeLimitBuy(state, lowBuyer.id, w.id, 1045, 300);
  assert.equal(bHigh.ok, true);
  assert.equal(bLow.ok, true);

  const s = placeLimitSell(state, seller.id, w.id, 1040, 300);
  assert.equal(s.ok, true);
  assert.equal(s.filledQty, 300);
  assert.equal(s.trades[0].buyerId, highBuyer.id);
  assert.equal(s.trades[0].pricePaise, 1050);

  const cons = verifyConservation(state);
  assert.equal(cons.ok, true, cons.errors.join('; '));
});

test('Auto-Care deducts funds/slots automatically on Next Week', () => {
  const state = createGameState({
    seed: 'autocare-test',
    playerCulture: 'Gujarati',
    aiCount: 10,
    marketWomenCount: 1,
  });
  const player = state.men[0];
  const wife = state.women.find((w) => w.role === 'WIFE');

  toggleWomanAutoCare(wife, 'GYM');
  toggleWomanAutoCare(wife, 'MAKEUP');
  const careSpentBefore = player.stats.careSpentPaise || 0;

  const turn = advanceWeek(state);
  assert.equal(turn.autoCareExecuted.length, 2);
  assert.ok((player.stats.careSpentPaise || 0) > careSpentBefore);
  assert.equal(turn.conservation.ok, true);
});

test('Woman progression: primary change spikes stress; 10W low-stress surname & 25W culture adoption', () => {
  const state = createGameState({
    seed: 'culture-progress-test',
    playerCulture: 'Gujarati',
    aiCount: 5,
    marketWomenCount: 1,
  });
  const w = state.women.find((x) => x.listed);
  const m1 = state.men[1];
  const m2 = state.men[2];
  m2.name = 'Vikram Kulkarni';
  m2.culture = 'Marathi';

  w.primaryId = m1.id;
  w.livingWithId = m1.id;
  w.livingStreakWeeks = 15;
  w.tookPrimarySurname = true;
  w.adoptedPrimaryCulture = false;
  w.attributes.stress = 20;

  for (const m of state.men) {
    if (m.holdings[w.id]) m.holdings[w.id].shares = 0;
  }
  ensureHolding(m2, w.id).shares = Math.floor(w.totalShares * 0.50);
  recomputePrimaryHolder(state, w, state.week);

  assert.equal(w.primaryId, m2.id);
  assert.equal(w.livingStreakWeeks, 0);
  assert.equal(w.tookPrimarySurname, false);
  assert.equal(w.adoptedPrimaryCulture, false);
  assert.ok(w.attributes.stress >= 35, 'Stress should increase on primary change');

  w.attributes.stress = 25;
  for (let i = 0; i < 26; i++) {
    w.attributes.stress = Math.min(w.attributes.stress, 30);
    const turn = advanceWeek(state);
    if (turn.pendingIpoWomanIds.length > 0) {
      resolvePendingIpos(state, {});
    }
    if (w.primaryId !== m2.id) {
      w.primaryId = m2.id;
      w.livingWithId = m2.id;
    }
  }

  assert.equal(w.tookPrimarySurname, true);
  assert.ok(w.name.endsWith('Kulkarni'), `Expected Kulkarni surname, got ${w.name}`);
  assert.equal(w.adoptedPrimaryCulture, true);
  assert.equal(w.culture, 'Marathi');
});

test('Mobile chat: >250 dynamic replies, 1% stake requirement, gift conservation, and gaslighting', () => {
  assert.ok(getReplyBankCount() >= 250, `Expected >=250 replies, got ${getReplyBankCount()}`);

  const state = createGameState({
    seed: 'chat-test',
    aiCount: 15,
    marketWomenCount: 5,
  });
  const player = state.men[0];
  const listed = state.women.find((w) => w.listed);

  // < 1% stake -> locked
  assert.equal(canChatWithWoman(state, listed).ok, false);
  const failRes = sendChatMessage(state, listed.id, { text: 'Hey!' });
  assert.equal(failRes.ok, false);

  // Give player >= 1% stake
  const twoPct = Math.ceil(listed.totalShares * 0.02);
  const pPrimary = state.menById[listed.primaryId];
  pPrimary.holdings[listed.id].shares -= twoPct;
  ensureHolding(player, listed.id).shares = twoPct;

  assert.equal(canChatWithWoman(state, listed).ok, true);

  // Gaslighting rival increases stress
  const stressBefore = listed.attributes.stress;
  const gasRes = sendChatMessage(state, listed.id, {
    text: 'He barely cares about you.',
    intent: 'GASLIGHT',
  });
  assert.equal(gasRes.ok, true);
  assert.ok(gasRes.reply.length > 5);
  assert.ok(listed.attributes.stress > stressBefore);

  // Sending gift deducts exact cash & preserves conservation
  const giftRes = sendChatMessage(state, listed.id, {
    text: 'Surprise gift',
    intent: 'GIFT_SMALL',
    costPaise: 250_000,
  });
  assert.equal(giftRes.ok, true);
  const cons = verifyConservation(state);
  assert.equal(cons.ok, true, cons.errors.join('; '));
});
