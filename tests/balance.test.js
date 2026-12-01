import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PAISE_PER_RS,
  PLAYER_ID,
} from '../src/engine/constants.js';
import { getLoanLimit, performCareAction, performFreelance, takeLoan } from '../src/engine/careAndFinance.js';
import { advanceWeek, resolvePendingIpos } from '../src/engine/turnEngine.js';
import { createGameState } from '../src/engine/worldGen.js';
import { deriveTraitsFromSeed, renderPortraitHTML } from '../src/portrait/faceGen.js';

test('Portrait generator produces valid SVG for both female and male seeds', () => {
  for (let i = 0; i < 20; i++) {
    const fSvg = renderPortraitHTML({ gender: 'female', seed: `f_${i}`, size: 64 });
    const mSvg = renderPortraitHTML({ gender: 'male', seed: `m_${i}`, size: 64 });
    assert.ok(fSvg.startsWith('<svg') && fSvg.endsWith('</svg>'));
    assert.ok(mSvg.startsWith('<svg') && mSvg.endsWith('</svg>'));

    const ft = deriveTraitsFromSeed(`f_${i}`, 'female');
    const mt = deriveTraitsFromSeed(`m_${i}`, 'male');
    assert.equal(ft.gender, 'female');
    assert.equal(mt.gender, 'male');
  }
});

test('10 seeded playthroughs: hard difficulty verified (prepared player competes, passive player loses)', () => {
  let passiveLostCount = 0;
  let activeMaxSharePct = 0;

  for (let s = 1; s <= 10; s++) {
    const seed = `bal-seed-${s}`;
    // 1. Passive playthrough
    const passiveState = createGameState({
      seed,
      includeDaughter: false,
      aiCount: 150,
      marketWomenCount: 40,
    });
    for (let w = 0; w < 6; w++) {
      const turn = advanceWeek(passiveState);
      if (turn.pendingIpoWomanIds.length > 0) {
        resolvePendingIpos(passiveState, {});
      }
    }
    const pWife = passiveState.women.find((x) => x.role === 'WIFE');
    if (pWife.primaryId !== PLAYER_ID) passiveLostCount++;

    // 2. Active prepared playthrough (freelance + personal/secured loan + aggressive IPO bid)
    const activeState = createGameState({
      seed,
      includeDaughter: false,
      aiCount: 150,
      marketWomenCount: 40,
    });
    const player = activeState.men[0];
    const wife = activeState.women.find((x) => x.role === 'WIFE');

    for (let w = 0; w < 6; w++) {
      // Maximize cash via freelance gigs + modest care
      performFreelance(activeState, player);
      performFreelance(activeState, player);
      performFreelance(activeState, player);
      performCareAction(activeState, player, wife, 'FAMILY_TIME');

      if (w === 5) {
        // Draw maximum available loans before Week 7 IPO
        const pLim = getLoanLimit(activeState, player, 'PERSONAL_LOAN');
        if (pLim >= 10_000 * PAISE_PER_RS) takeLoan(activeState, player, 'PERSONAL_LOAN', pLim);
        const sLim = getLoanLimit(activeState, player, 'SECURED_LOAN');
        if (sLim >= 10_000 * PAISE_PER_RS) takeLoan(activeState, player, 'SECURED_LOAN', sLim);
      }

      const turn = advanceWeek(activeState);
      if (turn.pendingIpoWomanIds.length > 0) {
        const bidPrice = Math.round(wife.ipoPrice * 1.15);
        const maxQty = Math.floor(player.cash / bidPrice);
        const bids = { [wife.id]: [{ qty: Math.min(maxQty, Math.round(wife.totalShares * 0.35)), maxPricePaise: bidPrice }] };
        const ipoOut = resolvePendingIpos(activeState, bids);
        assert.equal(ipoOut.conservation.ok, true);
        const pHold = player.holdings[wife.id]?.shares || 0;
        activeMaxSharePct = Math.max(activeMaxSharePct, pHold / wife.totalShares);
      }
    }
  }

  assert.ok(passiveLostCount >= 9, `Expected passive player to lose >=9/10 times on Hard, lost ${passiveLostCount}/10`);
  assert.ok(activeMaxSharePct >= 0.15, `Expected prepared player to win meaningful stake, got ${(activeMaxSharePct * 100).toFixed(1)}%`);
});
