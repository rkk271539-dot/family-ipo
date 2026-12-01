import { AUTHORITY_ID } from './constants.js';

/** Get entity (man or Authority) by id */
export function getEntity(state, entityId) {
  if (entityId === AUTHORITY_ID) return state.authority;
  return state.menById[entityId] || null;
}

/** Ensure holding slot exists */
export function ensureHolding(entity, womanId) {
  if (!entity.holdings[womanId]) {
    entity.holdings[womanId] = {
      shares: 0,
      lockedShares: 0,
      avgCostPaise: 0,
      giftedFrom: {},
    };
  }
  return entity.holdings[womanId];
}

/** Total owned shares (free + locked) for an entity in a woman */
export function getOwnedShares(entity, womanId) {
  const h = entity?.holdings?.[womanId];
  if (!h) return 0;
  return h.shares + h.lockedShares;
}

/** Lock free shares for an open sell order */
export function lockShares(entity, womanId, qty) {
  if (qty <= 0) return true;
  const h = ensureHolding(entity, womanId);
  if (h.shares < qty) return false;
  h.shares -= qty;
  h.lockedShares += qty;
  return true;
}

/** Unlock shares when a sell order is cancelled */
export function unlockShares(entity, womanId, qty) {
  if (qty <= 0) return true;
  const h = ensureHolding(entity, womanId);
  const release = Math.min(h.lockedShares, qty);
  h.lockedShares -= release;
  h.shares += release;
  return true;
}

/** Reserve cash for a pending buy order */
export function reserveCash(entity, amountPaise) {
  if (amountPaise < 0 || !Number.isInteger(amountPaise)) return false;
  if (entity.cash < amountPaise) return false;
  entity.cash -= amountPaise;
  entity.reservedCash = (entity.reservedCash || 0) + amountPaise;
  return true;
}

/** Release reserved cash back to free cash */
export function releaseReservedCash(entity, amountPaise) {
  if (amountPaise <= 0) return;
  const release = Math.min(entity.reservedCash || 0, amountPaise);
  entity.reservedCash -= release;
  entity.cash += release;
}

/**
 * Record an external cash inflow (salary, business income, FD/bond interest).
 * Keeps closed-economy conservation exact.
 */
export function recordExternalInflow(state, man, amountPaise, category = 'income') {
  if (amountPaise <= 0) return;
  man.cash += amountPaise;
  state.flowTracker.externalInflow += amountPaise;
  state.flowTracker.byCategory[category] =
    (state.flowTracker.byCategory[category] || 0) + amountPaise;
}

/**
 * Record an external cash sink (living bills, care spending, loan interest).
 * Keeps closed-economy conservation exact.
 */
export function recordExternalOutflow(state, man, amountPaise, category = 'expense') {
  if (amountPaise <= 0) return;
  man.cash -= amountPaise;
  state.flowTracker.externalOutflow += amountPaise;
  state.flowTracker.byCategory[category] =
    (state.flowTracker.byCategory[category] || 0) + amountPaise;
}

/**
 * Compute detailed financial snapshot for a man.
 */
export function computeManFinancials(state, man) {
  const freeCash = man.cash;
  const reservedCash = man.reservedCash || 0;
  const totalCash = freeCash + reservedCash;

  let holdingsValue = 0;
  let primaryCount = 0;
  let minorStakesCount = 0;

  for (const woman of state.women) {
    if (!woman.listed) continue;
    const owned = getOwnedShares(man, woman.id);
    if (owned > 0) {
      holdingsValue += owned * woman.lastPrice;
      if (woman.primaryId === man.id) primaryCount++;
      else minorStakesCount++;
    }
  }

  let assetsValue = (man.house?.valuePaise || 0) + (man.business?.valuePaise || 0);
  let fdsPrincipal = 0;
  for (const fd of man.fds || []) {
    fdsPrincipal += fd.principalPaise;
  }
  let bondsValue = 0;
  for (const b of man.bonds || []) {
    bondsValue += b.principalPaise;
  }
  assetsValue += fdsPrincipal + bondsValue;

  let loansPrincipal = 0;
  for (const loan of man.loans || []) {
    loansPrincipal += loan.remainingPrincipalPaise;
  }

  let debtSharesLiability = 0;
  for (const [womanId, qty] of Object.entries(man.debtShares || {})) {
    if (qty > 0) {
      const w = state.womenById[womanId];
      if (w) debtSharesLiability += qty * w.lastPrice;
    }
  }

  const liabilitiesValue = loansPrincipal + debtSharesLiability;
  const netWorth = totalCash + holdingsValue + assetsValue - liabilitiesValue;

  return {
    freeCash,
    reservedCash,
    totalCash,
    holdingsValue,
    assetsValue,
    fdsPrincipal,
    bondsValue,
    loansPrincipal,
    debtSharesLiability,
    liabilitiesValue,
    netWorth,
    primaryCount,
    minorStakesCount,
  };
}

/**
 * Compute Authority holdings value and cash.
 */
export function computeAuthorityFinancials(state) {
  let holdingsValue = 0;
  for (const w of state.women) {
    if (!w.listed) continue;
    const owned = getOwnedShares(state.authority, w.id);
    holdingsValue += owned * w.lastPrice;
  }
  return {
    cash: state.authority.cash,
    reservedCash: state.authority.reservedCash || 0,
    holdingsValue,
    totalValue: state.authority.cash + (state.authority.reservedCash || 0) + holdingsValue,
  };
}

/**
 * Compute total system net liquid money for exact conservation check:
 *   sum(man.cash + man.reservedCash) + authority.cash + authority.reservedCash
 *   + sum(man.fds) + sum(man.bonds) - sum(man.loans)
 */
export function computeSystemNetLiquid(state) {
  let total = state.authority.cash + (state.authority.reservedCash || 0);
  for (const man of state.men) {
    total += man.cash + (man.reservedCash || 0);
    for (const fd of man.fds || []) total += fd.principalPaise;
    for (const b of man.bonds || []) total += b.principalPaise;
    for (const l of man.loans || []) total -= l.remainingPrincipalPaise;
  }
  return total;
}

/**
 * Verify all conservation invariants across cash, shares, and non-negativity.
 * Returns { ok, deltaPaise, errors[] }.
 */
export function verifyConservation(state) {
  const errors = [];

  if (state.authority.cash < 0 || (state.authority.reservedCash || 0) < 0) {
    errors.push(`Authority negative cash: ${state.authority.cash}`);
  }

  for (const man of state.men) {
    if (man.cash < 0) {
      errors.push(`${man.id} (${man.name}) negative cash: ${man.cash}`);
    }
    if ((man.reservedCash || 0) < 0) {
      errors.push(`${man.id} negative reservedCash: ${man.reservedCash}`);
    }
    for (const [wid, h] of Object.entries(man.holdings)) {
      if (h.shares < 0 || h.lockedShares < 0) {
        errors.push(`${man.id} negative shares in ${wid}: ${h.shares}/${h.lockedShares}`);
      }
    }
  }

  for (const [wid, h] of Object.entries(state.authority.holdings)) {
    if (h.shares < 0 || h.lockedShares < 0) {
      errors.push(`Authority negative shares in ${wid}: ${h.shares}/${h.lockedShares}`);
    }
  }

  // Share conservation per listed woman
  for (const w of state.women) {
    if (!w.listed) continue;
    let sumShares = getOwnedShares(state.authority, w.id);
    for (const man of state.men) {
      sumShares += getOwnedShares(man, w.id);
    }
    if (sumShares !== w.totalShares) {
      errors.push(
        `Share drift in ${w.id} (${w.name}): sum=${sumShares} !== total=${w.totalShares}`
      );
    }
  }

  // Liquid cash conservation
  const actualLiquid = computeSystemNetLiquid(state);
  const expectedLiquid =
    state.flowTracker.initialNetLiquid +
    state.flowTracker.externalInflow -
    state.flowTracker.externalOutflow;
  const deltaPaise = actualLiquid - expectedLiquid;

  if (deltaPaise !== 0) {
    errors.push(
      `Cash conservation violation: actual=${actualLiquid} expected=${expectedLiquid} delta=${deltaPaise}`
    );
  }

  return {
    ok: errors.length === 0,
    deltaPaise,
    actualLiquid,
    expectedLiquid,
    errors,
  };
}
