/**
 * Deterministic seeded PRNG (Mulberry32 with FNV-1a string hashing).
 * Ensures every bug and playthrough can be reproduced identically from its seed.
 */
export function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed >>> 0) || 1;
  }
  const str = String(seed ?? 'family-ipo-2080');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

export class SeededRNG {
  constructor(seed = 'family-ipo-2080') {
    this.seedInput = seed;
    this.state = hashSeed(seed);
  }

  /** Returns float in [0, 1) */
  rand() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns integer in [min, max] inclusive */
  randInt(min, max) {
    if (max <= min) return min;
    return min + Math.floor(this.rand() * (max - min + 1));
  }

  /** Returns float in [min, max) */
  randRange(min, max) {
    return min + this.rand() * (max - min);
  }

  /** Approximate standard normal via Box-Muller */
  normal(mean = 0, std = 1) {
    const u1 = Math.max(1e-9, this.rand());
    const u2 = this.rand();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * std;
  }

  /** Pick random element */
  pick(arr) {
    if (!arr || arr.length === 0) return undefined;
    return arr[Math.floor(this.rand() * arr.length)];
  }

  /** Weighted random pick */
  weightedPick(items, weights) {
    let total = 0;
    for (let i = 0; i < weights.length; i++) {
      total += Math.max(0, weights[i]);
    }
    if (total <= 0) return items[0];
    let r = this.rand() * total;
    for (let i = 0; i < items.length; i++) {
      r -= Math.max(0, weights[i]);
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  /** Fisher-Yates in-place shuffle */
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }
}
