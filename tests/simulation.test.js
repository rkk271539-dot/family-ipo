import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUTHORITY_MAX_PCT,
  AUTHORITY_MIN_PCT,
  MAX_PRIMARY_WOMEN,
} from '../src/engine/constants.js';
import { getOwnedShares, verifyConservation } from '../src/engine/accounting.js';
import { getPrimaryWomenForMan } from '../src/engine/primaryResolver.js';
import { simulateWeeksHeadless } from '../src/engine/turnEngine.js';
import { createGameState } from '../src/engine/worldGen.js';

test('300-week full world simulation (200 AI men, 60+ women): exact conservation, Authority 10-30%, cap <= 3, new IPOs', () => {
  const state = createGameState({
    seed: 'full-sim-300w',
    includeDaughter: true,
    aiCount: 200,
    marketWomenCount: 60,
  });

  let iposResolved = 0;
  const reports = simulateWeeksHeadless(state, 300, (s, pendingIds) => {
    iposResolved += pendingIds.length;
    return {}; // "Do nothing" player
  });

  assert.equal(reports.length, 300);

  // Conservation held with ZERO violation every single week
  for (const r of reports) {
    assert.equal(
      r.conservation.ok,
      true,
      `Week ${r.week} conservation failed: ${r.conservation.errors.join('; ')}`
    );
    assert.equal(r.conservation.deltaPaise, 0);
  }

  const finalCons = verifyConservation(state);
  assert.equal(finalCons.ok, true);

  // Authority strictly between 10% and 30% for every listed woman
  for (const w of state.women) {
    if (!w.listed) continue;
    const authPct = getOwnedShares(state.authority, w.id) / w.totalShares;
    assert.ok(
      authPct >= AUTHORITY_MIN_PCT - 0.001 && authPct <= AUTHORITY_MAX_PCT + 0.001,
      `Authority % out of bounds for ${w.name}: ${(authPct * 100).toFixed(2)}%`
    );
  }

  // Every man has <= 3 primary women
  for (const man of state.men) {
    const pCount = getPrimaryWomenForMan(state, man.id).length;
    assert.ok(pCount <= MAX_PRIMARY_WOMEN, `${man.name} has ${pCount} primaries`);
  }

  // Family IPO (2) + new IPOs every 30-50 weeks (~6 new IPOs in 300 weeks)
  assert.ok(iposResolved >= 6, `Expected >= 6 IPOs over 300 weeks, got ${iposResolved}`);

  // Do-nothing player loses Wife & Daughter at IPO (Hard difficulty verified)
  const wife = state.women.find((w) => w.role === 'WIFE');
  const daughter = state.women.find((w) => w.role === 'DAUGHTER');
  assert.notEqual(wife.primaryId, state.men[0].id);
  assert.notEqual(daughter.primaryId, state.men[0].id);

  // Market activity check: real trades happened
  assert.ok(
    state.authority.flowStats.totalTrades > 500,
    `Expected > 500 trades, got ${state.authority.flowStats.totalTrades}`
  );
});

test('500-week headless closed-economy stress test: zero drift over 500 weeks', () => {
  const state = createGameState({
    seed: 'stress-500w',
    includeDaughter: false,
    aiCount: 80,
    marketWomenCount: 25,
  });

  const reports = simulateWeeksHeadless(state, 500);
  assert.equal(reports.length, 500);

  for (const r of reports) {
    assert.equal(r.conservation.deltaPaise, 0, `Week ${r.week} cash drift`);
    assert.equal(r.conservation.ok, true, r.conservation.errors.join('; '));
  }
});

test('Active market discovery & AI primary care: trades, price movement, resting books, care logs', () => {
  const state = createGameState({
    seed: 'liquidity-care-check',
    includeDaughter: false,
    aiCount: 200,
    marketWomenCount: 60,
  });

  // Week 1 already has active AI orders, trades, and primary care
  const listedW1 = state.women.filter((w) => w.listed);
  const w1WithOrders = listedW1.filter(
    (w) => w.orderBook.buys.length > 0 || w.orderBook.sells.length > 0
  ).length;
  const w1WithCare = listedW1.filter((w) => w.careLog.length > 0).length;

  assert.ok(w1WithOrders >= 35, `Expected >= 35 women with live W1 orders, got ${w1WithOrders}`);
  assert.ok(w1WithCare >= 35, `Expected >= 35 AI-held women receiving W1 care, got ${w1WithCare}`);
  assert.ok(state.authority.flowStats.totalTrades >= 20, `Expected >= 20 W1 trades, got ${state.authority.flowStats.totalTrades}`);

  // Run 10 weeks and verify active price movement & high trade throughput
  simulateWeeksHeadless(state, 10);
  const movedWomen = listedW1.filter((w) => w.lastPrice !== w.ipoPrice).length;
  assert.ok(movedWomen >= 40, `Expected >= 40 women with price movement, got ${movedWomen}`);
  assert.ok(state.authority.flowStats.totalTrades >= 200, `Expected >= 200 trades over 10w, got ${state.authority.flowStats.totalTrades}`);
});
