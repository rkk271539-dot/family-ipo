import { AUTHORITY_ID, MAX_PRIMARY_WOMEN } from './constants.js';
import { getOwnedShares } from './accounting.js';

/**
 * Compute effective control shares for every man in a given woman.
 * Rules (GDD 6.1, 7.5):
 * - Authority is ALWAYS ignored for primary status (even if largest holder).
 * - Locked shares (listed in open sell orders) STILL count until actually bought on the market.
 * - Gifted shares count with the giver for control until listed/sold.
 */
export function computeControlSharesMap(state, woman) {
  const control = {};
  for (const man of state.men) {
    const owned = getOwnedShares(man, woman.id);
    if (owned > 0) {
      control[man.id] = (control[man.id] || 0) + owned;
    }
    // Gifted shares credited back to original giver while held by recipient
    const h = man.holdings[woman.id];
    if (h && h.giftedFrom) {
      for (const [giverId, giftQty] of Object.entries(h.giftedFrom)) {
        if (giftQty > 0 && giverId !== AUTHORITY_ID) {
          // Transfer control credit from recipient to giver
          control[man.id] = Math.max(0, (control[man.id] || 0) - giftQty);
          control[giverId] = (control[giverId] || 0) + giftQty;
        }
      }
    }
  }
  // Gifted shares held directly by the woman herself (if tracked on woman.giftedFrom)
  if (woman.giftedFrom) {
    for (const [giverId, giftQty] of Object.entries(woman.giftedFrom)) {
      if (giftQty > 0 && giverId !== AUTHORITY_ID) {
        control[giverId] = (control[giverId] || 0) + giftQty;
      }
    }
  }
  return control;
}

/**
 * Recompute primary holder for a listed woman.
 * - Authority excluded.
 * - Ties keep current primary if tied at top (incumbency stability).
 * - Returns { primaryId, changed, prevPrimaryId }.
 */
export function recomputePrimaryHolder(state, woman, currentWeek = state.week) {
  if (!woman.listed) {
    return { primaryId: woman.primaryId, changed: false, prevPrimaryId: woman.primaryId };
  }

  const control = computeControlSharesMap(state, woman);
  let bestManId = null;
  let bestShares = 0;

  for (const [manId, shares] of Object.entries(control)) {
    if (shares <= 0) continue;
    if (shares > bestShares) {
      bestShares = shares;
      bestManId = manId;
    } else if (shares === bestShares && manId === woman.primaryId) {
      // Incumbent wins ties
      bestManId = manId;
    }
  }

  const prevPrimaryId = woman.primaryId;
  const changed = bestManId !== prevPrimaryId;

  if (changed && bestManId) {
    woman.primaryId = bestManId;
    woman.livingWithId = bestManId;
    woman.primarySinceWeek = currentWeek;

    if (prevPrimaryId && prevPrimaryId !== bestManId) {
      // Moving to a new primary man resets streak/milestones and spikes stress
      woman.livingStreakWeeks = 0;
      woman.tookPrimarySurname = false;
      woman.adoptedPrimaryCulture = false;
      woman.autoCare = [];
      if (woman.attributes) {
        woman.attributes.stress = Number(
          Math.min(100, (woman.attributes.stress || 20) + 18).toFixed(2)
        );
        woman.attributes.mood = Number(
          Math.max(10, (woman.attributes.mood || 60) - 10).toFixed(2)
        );
        woman.attributes.loyalty = Number(
          Math.max(15, (woman.attributes.loyalty || 60) - 12).toFixed(2)
        );
      }
    }
  } else if (!bestManId) {
    woman.primaryId = null;
  }

  return { primaryId: woman.primaryId, changed, prevPrimaryId };
}

/**
 * Get all women where manId is currently primary, sorted oldest-acquired first.
 */
export function getPrimaryWomenForMan(state, manId) {
  return state.women
    .filter((w) => w.listed && w.primaryId === manId)
    .sort((a, b) => (a.primarySinceWeek || 0) - (b.primarySinceWeek || 0));
}

/**
 * Check if any man exceeds MAX_PRIMARY_WOMEN (3) and return violations.
 */
export function findPrimaryCapViolations(state) {
  const counts = {};
  for (const w of state.women) {
    if (!w.listed || !w.primaryId) continue;
    if (!counts[w.primaryId]) counts[w.primaryId] = [];
    counts[w.primaryId].push(w);
  }
  const violations = [];
  for (const [manId, womenList] of Object.entries(counts)) {
    if (womenList.length > MAX_PRIMARY_WOMEN) {
      violations.push({ manId, womenList });
    }
  }
  return violations;
}

/**
 * Gift shares from giver to recipient (control remains with giver until sold/listed).
 */
export function giftShares(state, giver, recipient, womanId, qty) {
  if (qty <= 0) return false;
  const giverHold = giver.holdings[womanId];
  if (!giverHold || giverHold.shares < qty) return false;

  giverHold.shares -= qty;
  if (!recipient.holdings[womanId]) {
    recipient.holdings[womanId] = {
      shares: 0,
      lockedShares: 0,
      avgCostPaise: 0,
      giftedFrom: {},
    };
  }
  const recHold = recipient.holdings[womanId];
  recHold.shares += qty;
  recHold.giftedFrom[giver.id] = (recHold.giftedFrom[giver.id] || 0) + qty;
  return true;
}
