import {
  BOND_PRODUCTS,
  CARE_ACTIONS,
  FD_PRODUCTS,
  FREELANCE_GIG,
  JOBS,
  LOAN_PRODUCTS,
  MAX_WEEKLY_SLOTS,
  PAISE_PER_RS,
} from './constants.js';
import {
  computeManFinancials,
  recordExternalInflow,
  recordExternalOutflow,
} from './accounting.js';

export function getCareActionDef(actionId) {
  return CARE_ACTIONS.find((a) => a.id === actionId) || null;
}

export function canPerformCare(state, man, woman, actionId) {
  const act = getCareActionDef(actionId);
  if (!act) return { ok: false, reason: 'Unknown action' };
  if (!man || !woman) return { ok: false, reason: 'Invalid target' };

  const isLivingWith = woman.livingWithId === man.id;
  const isPrimaryOrPreIpo = !woman.listed || woman.primaryId === man.id;
  if (!isLivingWith || !isPrimaryOrPreIpo) {
    return { ok: false, reason: 'Only primary holder (while living together) can perform care' };
  }
  if (act.postIpoOnly && !woman.listed) {
    return { ok: false, reason: 'Available only after IPO' };
  }
  if (man.isPlayer && (man.slotsUsed || 0) + act.slots > MAX_WEEKLY_SLOTS) {
    return { ok: false, reason: 'Not enough weekly action slots (max 7)' };
  }
  if (man.cash < act.cashPaise) {
    return { ok: false, reason: 'Insufficient cash' };
  }
  return { ok: true, action: act };
}

/**
 * Apply diminishing-returns attribute boost and deduct slots/cash.
 */
export function performCareAction(state, man, woman, actionId) {
  const check = canPerformCare(state, man, woman, actionId);
  if (!check.ok) return check;
  const act = check.action;

  if (man.isPlayer) {
    man.slotsUsed = (man.slotsUsed || 0) + act.slots;
  }
  if (act.cashPaise > 0) {
    recordExternalOutflow(state, man, act.cashPaise, 'care');
  }

  const deltas = {};
  const attrs = woman.attributes;

  for (const [key, rawGain] of Object.entries(act.effects)) {
    const cur = attrs[key] ?? 50;
    let delta;
    if (key === 'stress') {
      // Negative stress reduces stress proportionally
      delta = rawGain < 0 ? rawGain * (0.6 + (cur / 100) * 0.6) : rawGain;
    } else if (rawGain > 0) {
      // Diminishing returns: harder as attribute approaches 100
      const dim = Math.max(0.22, 1 - (cur / 105) * 0.76);
      delta = rawGain * dim;
    } else {
      delta = rawGain;
    }
    const next = Math.max(5, Math.min(100, cur + delta));
    deltas[key] = Number((next - cur).toFixed(2));
    attrs[key] = Number(next.toFixed(2));
  }

  if (act.addsBaseHealth) {
    woman.baseAttributes.health = Math.min(
      90,
      (woman.baseAttributes.health || 45) + act.addsBaseHealth
    );
  }
  if (act.addsBaseEducation) {
    woman.baseAttributes.education = Math.min(
      95,
      (woman.baseAttributes.education || 45) + act.addsBaseEducation
    );
  }
  if (act.temporaryLooks) {
    woman.tempLooksBoost = Math.min(18, (woman.tempLooksBoost || 0) + 3.5);
  }

  if (act.generatesIncomePaise && act.generatesIncomePaise > 0) {
    const scaledIncome = Math.round(
      act.generatesIncomePaise * (0.7 + (attrs.fame + attrs.talent) / 220)
    );
    recordExternalInflow(state, man, scaledIncome, 'woman_business');
  }

  woman.careCountThisWeek = (woman.careCountThisWeek || 0) + 1;
  woman.careLog.push({ week: state.week, actionId: act.id, byManId: man.id });
  if (woman.careLog.length > 30) woman.careLog.shift();

  return { ok: true, action: act, deltas };
}

/**
 * Weekly natural attribute drift, aging tick, neglect decay, and careVelocity update.
 */
export function resolveWomanWeeklyAttributes(state, woman, rng) {
  const attrs = woman.attributes;
  const cared = woman.careCountThisWeek || 0;

  // Update smoothed careVelocity (-1 to +3) for AI & Authority signals
  const prevVel = woman.careVelocity || 0;
  woman.careVelocity = Number((prevVel * 0.65 + (cared - 0.6) * 0.35).toFixed(3));

  // Neglect effects if 0 care actions this week
  if (cared === 0) {
    attrs.stress = Math.min(100, attrs.stress + 3.2);
    attrs.mood = Math.max(10, attrs.mood - 2.6);
    attrs.fitness = Math.max(20, attrs.fitness - 0.8);
    attrs.charm = Math.max(20, attrs.charm - 0.6);
  } else {
    attrs.stress = Math.max(5, attrs.stress - 1.0);
  }

  // Temporary makeup fades gradually
  if (woman.tempLooksBoost && woman.tempLooksBoost > 0) {
    const fade = cared > 0 ? 0.5 : 1.4;
    const actualFade = Math.min(woman.tempLooksBoost, fade);
    woman.tempLooksBoost -= actualFade;
    attrs.looks = Math.max(25, attrs.looks - actualFade * 0.45);
  }

  // Lasting base floors gently pull health & education up or protect downside
  const baseH = woman.baseAttributes?.health ?? 45;
  if (attrs.health < baseH) {
    attrs.health = Math.min(100, attrs.health + 0.6);
  } else if (cared === 0) {
    attrs.health = Math.max(baseH, attrs.health - 0.5);
  }

  // Stress drag on health & looks when chronically stressed
  if (attrs.stress > 65) {
    attrs.health = Math.max(15, attrs.health - 0.9);
    attrs.looks = Math.max(20, attrs.looks - 0.5);
  }

  // Slight organic randomness
  attrs.mood = Math.max(10, Math.min(100, attrs.mood + rng.randRange(-1.0, 1.0)));

  // Age advances 1 year every 52 weeks
  if (state.week % 52 === 0) {
    woman.age += 1;
  }

  // Round cleanly
  for (const k of Object.keys(attrs)) {
    attrs[k] = Number(Math.max(5, Math.min(100, attrs[k])).toFixed(2));
  }

  woman.careCountThisWeek = 0;
}

/**
 * Freelance / overtime gig for player during Prep or Open Market.
 */
export function performFreelance(state, man) {
  if (!man.isPlayer) return { ok: false, reason: 'Player only' };
  if ((man.slotsUsed || 0) + FREELANCE_GIG.slots > MAX_WEEKLY_SLOTS) {
    return { ok: false, reason: 'Not enough weekly action slots' };
  }
  man.slotsUsed += FREELANCE_GIG.slots;
  recordExternalInflow(state, man, FREELANCE_GIG.payoutPaise, 'freelance');
  return { ok: true, payoutPaise: FREELANCE_GIG.payoutPaise };
}

/**
 * Switch to a higher-tier job if qualified.
 */
export function switchJob(state, man, jobId) {
  const job = JOBS.find((j) => j.id === jobId);
  if (!job) return { ok: false, reason: 'Invalid job' };
  const fin = computeManFinancials(state, man);
  if (state.week < job.minWeek) {
    return { ok: false, reason: `Requires Week ${job.minWeek}+` };
  }
  if (fin.netWorth < job.minNetWorthPaise) {
    return { ok: false, reason: 'Net worth too low for this position' };
  }
  man.job = {
    id: job.id,
    title: job.title,
    weeklySalaryPaise: job.weeklySalaryPaise,
    growthRate: job.growthRate,
    tier: job.tier,
  };
  return { ok: true, job: man.job };
}

/**
 * Compute maximum borrowing headroom across loans for a man.
 */
export function getLoanLimit(state, man, productId) {
  const prod = LOAN_PRODUCTS.find((p) => p.id === productId);
  if (!prod) return 0;
  const fin = computeManFinancials(state, man);
  const existingDebt = fin.loansPrincipal + fin.debtSharesLiability;

  if (prod.collateralRatio === 0) {
    const existingPersonal = (man.loans || [])
      .filter((l) => l.productId === productId)
      .reduce((s, l) => s + l.remainingPrincipalPaise, 0);
    return Math.max(0, prod.maxAmountPaise - existingPersonal);
  }

  const collateralBase = fin.holdingsValue + (man.house?.valuePaise || 0);
  const maxByCollateral = Math.floor(collateralBase * prod.collateralRatio);
  return Math.max(0, Math.min(prod.maxAmountPaise, maxByCollateral - existingDebt));
}

export function takeLoan(state, man, productId, amountPaise) {
  const prod = LOAN_PRODUCTS.find((p) => p.id === productId);
  if (!prod) return { ok: false, reason: 'Invalid loan product' };
  const amt = Math.floor(amountPaise);
  if (amt < 10_000 * PAISE_PER_RS) return { ok: false, reason: 'Minimum loan is 10,000 rs' };

  const limit = getLoanLimit(state, man, productId);
  if (amt > limit) {
    return { ok: false, reason: 'Exceeds eligible credit limit' };
  }

  // Standard amortizing weekly payment approximation (fixed principal + interest each week)
  man.cash += amt;
  man.loans.push({
    id: `LN_${++state.nextSeq}`,
    productId: prod.id,
    name: prod.name,
    originalPrincipalPaise: amt,
    remainingPrincipalPaise: amt,
    weeklyRate: prod.weeklyRate,
    remainingWeeks: prod.termWeeks,
    startWeek: state.week,
  });

  return { ok: true, amountPaise: amt };
}

export function repayLoanEarly(state, man, loanId, amountPaise) {
  const idx = man.loans.findIndex((l) => l.id === loanId);
  if (idx === -1) return { ok: false, reason: 'Loan not found' };
  const loan = man.loans[idx];
  const pay = Math.min(
    Math.floor(amountPaise),
    loan.remainingPrincipalPaise,
    man.cash
  );
  if (pay <= 0) return { ok: false, reason: 'Insufficient cash or zero balance' };

  man.cash -= pay;
  loan.remainingPrincipalPaise -= pay;
  if (loan.remainingPrincipalPaise <= 0) {
    man.loans.splice(idx, 1);
  }
  return { ok: true, paidPaise: pay };
}

export function openFixedDeposit(state, man, productId, amountPaise) {
  const prod = FD_PRODUCTS.find((p) => p.id === productId);
  if (!prod) return { ok: false, reason: 'Invalid FD product' };
  const amt = Math.floor(amountPaise);
  if (amt < 10_000 * PAISE_PER_RS) return { ok: false, reason: 'Minimum FD is 10,000 rs' };
  if (man.cash < amt) return { ok: false, reason: 'Insufficient cash' };

  man.cash -= amt;
  man.fds.push({
    id: `FD_${++state.nextSeq}`,
    productId: prod.id,
    name: prod.name,
    principalPaise: amt,
    weeklyRate: prod.weeklyRate,
    remainingWeeks: prod.termWeeks,
    maturityWeek: state.week + prod.termWeeks,
    accruedInterestPaise: 0,
  });
  return { ok: true, amountPaise: amt };
}

export function buyAuthorityBond(state, man, productId, units = 1) {
  const prod = BOND_PRODUCTS.find((p) => p.id === productId);
  if (!prod) return { ok: false, reason: 'Invalid bond' };
  const u = Math.floor(units);
  if (u <= 0) return { ok: false, reason: 'Invalid units' };
  const cost = u * prod.unitPricePaise;
  if (man.cash < cost) return { ok: false, reason: 'Insufficient cash' };

  man.cash -= cost;
  man.bonds.push({
    id: `BND_${++state.nextSeq}`,
    productId: prod.id,
    name: prod.name,
    principalPaise: cost,
    couponRate: prod.couponRate,
    remainingWeeks: prod.termWeeks,
  });
  return { ok: true, costPaise: cost };
}

/**
 * Issue Debt Shares against Authority repo facility (GDD 7.4/7.5).
 * Cash comes strictly from Authority cash (0 net system delta);
 * man owes `qty` shares redeemable at market price.
 */
export function issueDebtShares(state, man, womanId, qty) {
  const woman = state.womenById[womanId];
  if (!woman || !woman.listed) return { ok: false, reason: 'Woman not listed' };
  const q = Math.floor(qty);
  if (q <= 0) return { ok: false, reason: 'Invalid quantity' };

  const fin = computeManFinancials(state, man);
  const proceeds = q * woman.lastPrice;
  const maxDebtShareLimit = Math.max(0, Math.floor(fin.netWorth * 0.40) - fin.debtSharesLiability);
  if (proceeds > maxDebtShareLimit) {
    return { ok: false, reason: 'Exceeds 40% net worth debt-share limit' };
  }
  if (state.authority.cash < proceeds) {
    return { ok: false, reason: 'Authority liquidity facility tight' };
  }

  state.authority.cash -= proceeds;
  man.cash += proceeds;
  man.debtShares[womanId] = (man.debtShares[womanId] || 0) + q;
  return { ok: true, proceedsPaise: proceeds, qty: q };
}

export function redeemDebtShares(state, man, womanId, qty) {
  const woman = state.womenById[womanId];
  if (!woman) return { ok: false, reason: 'Invalid woman' };
  const owed = man.debtShares[womanId] || 0;
  const q = Math.min(owed, Math.floor(qty));
  if (q <= 0) return { ok: false, reason: 'No debt shares to redeem' };

  const cost = q * woman.lastPrice;
  if (man.cash < cost) return { ok: false, reason: 'Insufficient cash to redeem' };

  man.cash -= cost;
  state.authority.cash += cost;
  man.debtShares[womanId] -= q;
  if (man.debtShares[womanId] <= 0) delete man.debtShares[womanId];
  return { ok: true, costPaise: cost, qty: q };
}

/**
 * Resolve weekly salary, business income, living bills, loan payments, FDs, bonds.
 * Prevents cash from ever going negative (auto-restructures shortfall into emergency loan
 * with zero bankruptcy wipeout per GDD 7.5).
 */
export function resolveManWeeklyFinances(state, man) {
  // 1. Job salary & gentle wage growth
  if (man.job) {
    recordExternalInflow(state, man, man.job.weeklySalaryPaise, 'salary');
    man.job.weeklySalaryPaise = Math.round(
      man.job.weeklySalaryPaise * (1 + (man.job.growthRate || 0))
    );
  }

  // 2. Business income (if any)
  if (man.business && man.business.weeklyIncomePaise > 0) {
    recordExternalInflow(state, man, man.business.weeklyIncomePaise, 'business');
  }

  // 3. Bond weekly coupons & maturity
  for (let i = man.bonds.length - 1; i >= 0; i--) {
    const b = man.bonds[i];
    const coupon = Math.round(b.principalPaise * b.couponRate);
    if (coupon > 0) {
      recordExternalInflow(state, man, coupon, 'bond_coupon');
    }
    b.remainingWeeks -= 1;
    if (b.remainingWeeks <= 0) {
      man.cash += b.principalPaise; // principal returns from bond asset to cash (0 net liquid delta)
      man.bonds.splice(i, 1);
    }
  }

  // 4. FD maturity
  for (let i = man.fds.length - 1; i >= 0; i--) {
    const fd = man.fds[i];
    const interest = Math.round(
      (fd.principalPaise + fd.accruedInterestPaise) * fd.weeklyRate
    );
    fd.accruedInterestPaise += interest;
    fd.remainingWeeks -= 1;
    if (fd.remainingWeeks <= 0) {
      man.cash += fd.principalPaise; // principal returns (0 net liquid delta)
      recordExternalInflow(state, man, fd.accruedInterestPaise, 'fd_interest');
      man.fds.splice(i, 1);
    }
  }

  // 5. Living expenses & house maintenance (cannot force negative cash; unpaid accrues as emergency credit)
  const householdMembers = state.women.filter(
    (w) => w.livingWithId === man.id
  ).length;
  const livingCost =
    (man.weeklyLivingBasePaise || 6_000 * PAISE_PER_RS) +
    householdMembers * (3_000 * PAISE_PER_RS) +
    (man.house?.maintenanceWeeklyPaise || 1_500 * PAISE_PER_RS);

  const ensureCashFor = (neededPaise) => {
    if (man.cash >= neededPaise) return true;
    // Try redeeming FDs early without penalty if needed, or take emergency debt
    const shortfall = neededPaise - man.cash;
    // Convert shortfall into emergency credit line (0 net liquid delta: cash += shortfall, loan += shortfall)
    man.cash += shortfall;
    man.loans.push({
      id: `EMG_${++state.nextSeq}`,
      productId: 'EMERGENCY_CREDIT',
      name: 'Authority Emergency Credit',
      originalPrincipalPaise: shortfall,
      remainingPrincipalPaise: shortfall,
      weeklyRate: 0.022,
      remainingWeeks: 12,
      startWeek: state.week,
    });
    return true;
  };

  ensureCashFor(livingCost);
  recordExternalOutflow(state, man, livingCost, 'living_bills');

  // 6. Loan repayments
  for (let i = man.loans.length - 1; i >= 0; i--) {
    const loan = man.loans[i];
    const interest = Math.round(loan.remainingPrincipalPaise * loan.weeklyRate);
    const principalDue =
      loan.remainingWeeks <= 1
        ? loan.remainingPrincipalPaise
        : Math.min(
            loan.remainingPrincipalPaise,
            Math.ceil(loan.remainingPrincipalPaise / loan.remainingWeeks)
          );

    const totalDue = principalDue + interest;
    if (man.cash >= totalDue) {
      // Pay both interest and principal cleanly
      recordExternalOutflow(state, man, interest, 'loan_interest');
      man.cash -= principalDue;
      loan.remainingPrincipalPaise -= principalDue;
      loan.remainingWeeks = Math.max(0, loan.remainingWeeks - 1);
      if (loan.remainingPrincipalPaise <= 0) {
        man.loans.splice(i, 1);
      }
    } else if (man.cash >= interest) {
      // Pay interest only, defer principal (extend term)
      recordExternalOutflow(state, man, interest, 'loan_interest');
      const partialP = Math.min(principalDue, man.cash);
      if (partialP > 0) {
        man.cash -= partialP;
        loan.remainingPrincipalPaise -= partialP;
      }
    } else {
      // Capitalize unpaid interest into principal (0 net liquid delta? Wait:
      // if interest is capitalized into loan.remainingPrincipalPaise, netLiquid drops by interest!
      // So record interest as external outflow & capitalize identically:
      // man.cash += interest - interest -> 0 change to cash, loan += interest -> netLiquid drops by interest,
      // and flowTracker.externalOutflow += interest! Exact conservation!)
      loan.remainingPrincipalPaise += interest;
      state.flowTracker.externalOutflow += interest;
      state.flowTracker.byCategory.loan_interest =
        (state.flowTracker.byCategory.loan_interest || 0) + interest;
    }
  }
}
