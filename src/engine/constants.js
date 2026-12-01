/**
 * Core game constants, monetary units (integer paise: 100 paise = 1 rs),
 * jobs, care actions, AI archetypes, and Authority bounds.
 */

export const PAISE_PER_RS = 100;
export const LAKH_RS = 100_000;
export const LAKH_PAISE = LAKH_RS * PAISE_PER_RS;

export const AUTHORITY_ID = 'AUTHORITY';
export const PLAYER_ID = 'MAN_0';

export const PREP_WEEKS = 6; // Weeks 1..6 Prep, Valuation at end of Week 6, Week 7 IPO
export const IPO_WEEK = 7;
export const MAX_WEEKLY_SLOTS = 7;
export const MAX_PRIMARY_WOMEN = 3;

export const AUTHORITY_MIN_PCT = 0.10;
export const AUTHORITY_MAX_PCT = 0.30;
export const AUTHORITY_IPO_PCT = 0.30;

export const CIRCUIT_LIMIT_PCT = 0.05; // +/- 5% weekly price band
export const TRADING_FEE_BPS = 25; // 0.25% trading fee collected by Authority (0.0025)

/** Candidate IPO price tiers in rupees and paise */
export const PRICE_TIERS_RS = [1, 1.25, 2, 2.5, 4, 5, 8, 10, 12.5, 16, 20, 25];
export const PRICE_TIERS_PAISE = PRICE_TIERS_RS.map((r) => Math.round(r * PAISE_PER_RS));

export const SHARE_BAND_MIN = 400_000;
export const SHARE_BAND_MAX = 1_500_000;

export const AI_TYPES = {
  AGGRESSIVE: {
    id: 'AGGRESSIVE',
    label: 'Aggressive',
    color: '#f43f5e',
    description: 'Hunts primary control, bids large blocks, uses leverage on takeovers.',
  },
  SWING: {
    id: 'SWING',
    label: 'Swing Trader',
    color: '#f59e0b',
    description: 'Buys sharp dips and sells momentum rallies on short horizons.',
  },
  LONG_TERM: {
    id: 'LONG_TERM',
    label: 'Long-Term Holder',
    color: '#10b981',
    description: 'Accumulates quality women quietly and holds for compounding.',
  },
  VALUE: {
    id: 'VALUE',
    label: 'Value Investor',
    color: '#38bdf8',
    description: 'Computes intrinsic worth vs price; buys deep discounts, sells froth.',
  },
  SPECULATOR: {
    id: 'SPECULATOR',
    label: 'Speculator',
    color: '#a855f7',
    description: 'Trades news catalysts, Authority signals, and debt-share leverage.',
  },
  ELITE: {
    id: 'ELITE',
    label: 'Collector / Elite',
    color: '#eab308',
    description: 'Wealthy aristocrat targeting top-appeal trophy women.',
  },
};

export const AI_TYPE_KEYS = Object.keys(AI_TYPES);

/** Indian Cultural Heritages for men and woman progression */
export const INDIAN_CULTURES = [
  'Gujarati',
  'Marathi',
  'Punjabi',
  'Rajasthani',
  'Bihari',
  'Uttar Pradeshi (UP)',
  'Bengali',
  'Tamil',
  'Telugu',
  'Kannadiga',
  'Malayali',
  'Haryanvi',
  'Kashmiri',
  'Odia',
  'Assamese',
  'Sindhi',
  'Parsi',
  'Goan',
];

/** Attribute weights for intrinsic worth score (sum = 1.0) */
export const ATTR_WEIGHTS = {
  looks: 0.22,
  health: 0.16,
  education: 0.16,
  charm: 0.16,
  talent: 0.12,
  fame: 0.08,
  fitness: 0.10,
};

/**
 * Care and Boost actions (Section 4 of GDD).
 * All cash amounts are in integer paise.
 */
export const CARE_ACTIONS = [
  {
    id: 'GYM',
    name: 'Gym & Fitness',
    slots: 1,
    cashPaise: 1_200 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    effects: { fitness: 4.5, health: 2.2, looks: 1.5, stress: -4 },
    note: 'Steady physical gain',
  },
  {
    id: 'MAKEUP',
    name: 'Makeup & Salon',
    slots: 1,
    cashPaise: 4_200 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    effects: { looks: 5.0, charm: 3.5, mood: 2 },
    temporaryLooks: true,
    note: 'Quick appeal boost',
  },
  {
    id: 'HEALTHY_FOOD',
    name: 'Healthy Food Plan',
    slots: 1,
    cashPaise: 1_800 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    effects: { health: 3.8, looks: 1.4, fitness: 1.4 },
    addsBaseHealth: 1.0,
    note: 'Builds lasting health floor',
  },
  {
    id: 'SKINCARE',
    name: 'Skincare & Spa',
    slots: 1,
    cashPaise: 2_800 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    effects: { looks: 2.8, mood: 5.0, stress: -5 },
    note: 'Lifts mood and glow',
  },
  {
    id: 'FASHION',
    name: 'Fashion & Wardrobe',
    slots: 1,
    cashPaise: 6_500 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    effects: { charm: 5.2, looks: 2.2, fame: 1.5 },
    note: 'Strong appeal spike',
  },
  {
    id: 'EDUCATION',
    name: 'Education & Courses',
    slots: 2,
    cashPaise: 5_500 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    effects: { education: 4.8, talent: 3.6, stress: 2 },
    addsBaseEducation: 1.5,
    note: 'Raises intrinsic worth ceiling',
  },
  {
    id: 'DOCTOR',
    name: 'Doctor & Checkup',
    slots: 1,
    cashPaise: 2_400 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    effects: { health: 6.0, mood: 1.5, stress: -2 },
    fixesHealth: true,
    note: 'Restores vitality',
  },
  {
    id: 'VACATION',
    name: 'Luxury Vacation',
    slots: 2,
    cashPaise: 16_000 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    effects: { mood: 14.0, charm: 4.0, stress: -22, health: 2.0 },
    note: 'Resets stress & boosts poise',
  },
  {
    id: 'FAMILY_TIME',
    name: 'Rest & Family Time',
    slots: 2,
    cashPaise: 400 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    effects: { mood: 8.0, loyalty: 5.5, stress: -12 },
    note: 'Stabilizes loyalty & mood',
  },
  {
    id: 'HELP_BUSINESS',
    name: 'Help Her Business',
    slots: 2,
    cashPaise: 9_500 * PAISE_PER_RS,
    primaryOnlyAfterIpo: true,
    postIpoOnly: true,
    effects: { fame: 5.5, talent: 2.5, education: 1.5, charm: 1.5 },
    generatesIncomePaise: 14_000 * PAISE_PER_RS,
    note: 'Grows fame & weekly income',
  },
];

/** Jobs ladder for the player and AI world */
export const JOBS = [
  {
    id: 'CLERK',
    title: 'Logistics Coordinator',
    weeklySalaryPaise: 18_000 * PAISE_PER_RS,
    growthRate: 0.002,
    minWeek: 1,
    minNetWorthPaise: 0,
    tier: 1,
  },
  {
    id: 'ANALYST',
    title: 'Data & Ledger Analyst',
    weeklySalaryPaise: 26_000 * PAISE_PER_RS,
    growthRate: 0.003,
    minWeek: 1,
    minNetWorthPaise: 0,
    tier: 2,
  },
  {
    id: 'BROKER_ASSOC',
    title: 'Exchange Associate',
    weeklySalaryPaise: 38_000 * PAISE_PER_RS,
    growthRate: 0.004,
    minWeek: 4,
    minNetWorthPaise: 3_00_000 * PAISE_PER_RS,
    tier: 3,
  },
  {
    id: 'PORTFOLIO_MGR',
    title: 'Syndicate Portfolio Manager',
    weeklySalaryPaise: 58_000 * PAISE_PER_RS,
    growthRate: 0.005,
    minWeek: 10,
    minNetWorthPaise: 15_00_000 * PAISE_PER_RS,
    tier: 4,
  },
  {
    id: 'VP_CAPITAL',
    title: 'VP, Sovereign Capital',
    weeklySalaryPaise: 85_000 * PAISE_PER_RS,
    growthRate: 0.006,
    minWeek: 18,
    minNetWorthPaise: 50_00_000 * PAISE_PER_RS,
    tier: 5,
  },
  {
    id: 'DIRECTOR',
    title: 'Managing Partner',
    weeklySalaryPaise: 1_30_000 * PAISE_PER_RS,
    growthRate: 0.007,
    minWeek: 28,
    minNetWorthPaise: 1_50_00_000 * PAISE_PER_RS,
    tier: 6,
  },
];

export const FREELANCE_GIG = {
  id: 'FREELANCE',
  name: 'Overtime / Freelance Contract',
  slots: 2,
  payoutPaise: 14_000 * PAISE_PER_RS,
  note: 'Spend 2 action slots to earn extra cash immediately.',
};

export const LOAN_PRODUCTS = [
  {
    id: 'PERSONAL_LOAN',
    name: 'Personal Micro-Loan',
    maxAmountPaise: 6_00_000 * PAISE_PER_RS,
    weeklyRate: 0.018, // 1.8% per week (hard difficulty!)
    termWeeks: 16,
    collateralRatio: 0,
  },
  {
    id: 'SECURED_LOAN',
    name: 'Asset-Backed Credit Line',
    maxAmountPaise: 35_00_000 * PAISE_PER_RS,
    weeklyRate: 0.011, // 1.1% per week
    termWeeks: 24,
    collateralRatio: 0.55, // up to 55% of house + holdings value
  },
  {
    id: 'SYNDICATE_LOAN',
    name: 'High-Leverage Margin Loan',
    maxAmountPaise: 1_00_00_000 * PAISE_PER_RS,
    weeklyRate: 0.024,
    termWeeks: 12,
    collateralRatio: 0.70,
  },
];

export const FD_PRODUCTS = [
  { id: 'FD_4W', name: '4-Week Fixed Deposit', termWeeks: 4, weeklyRate: 0.0045 },
  { id: 'FD_8W', name: '8-Week Fixed Deposit', termWeeks: 8, weeklyRate: 0.0060 },
  { id: 'FD_12W', name: '12-Week Fixed Deposit', termWeeks: 12, weeklyRate: 0.0078 },
];

export const BOND_PRODUCTS = [
  { id: 'AUTH_BOND_10W', name: 'Authority 10W Treasury Bond', unitPricePaise: 50_000 * PAISE_PER_RS, termWeeks: 10, couponRate: 0.0065 },
  { id: 'AUTH_BOND_20W', name: 'Authority 20W Infrastructure Bond', unitPricePaise: 1_00_000 * PAISE_PER_RS, termWeeks: 20, couponRate: 0.0085 },
];
