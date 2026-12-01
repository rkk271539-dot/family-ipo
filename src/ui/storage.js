const DB_NAME = 'family_ipo_2080_db';
const STORE_NAME = 'saves';
const SAVE_KEY = 'current_save_v2';
const LEGACY_LS_KEY = 'family_ipo_2080_save_v1';

/**
 * Strip redundant lookup maps, zero-share holdings, and oversized history arrays
 * so saves stay ultra-compact (~80-150KB) without losing gameplay state.
 */
export function buildCompactSavePayload(s) {
  const compactMen = s.men.map((m) => {
    const cleanHoldings = {};
    for (const [wid, h] of Object.entries(m.holdings || {})) {
      if ((h.shares || 0) > 0 || (h.lockedShares || 0) > 0) {
        const entry = {
          shares: h.shares,
          lockedShares: h.lockedShares,
          avgCostPaise: h.avgCostPaise,
        };
        if (h.giftedFrom && Object.keys(h.giftedFrom).length > 0) {
          entry.giftedFrom = h.giftedFrom;
        }
        cleanHoldings[wid] = entry;
      }
    }
    return {
      ...m,
      holdings: cleanHoldings,
    };
  });

  const compactWomen = s.women.map((w) => ({
    ...w,
    priceHistory: (w.priceHistory || []).slice(-45),
    trades: (w.trades || []).slice(-10),
    careLog: (w.careLog || []).slice(-8),
    chatHistory: (w.chatHistory || []).slice(-25),
  }));

  return {
    ...s,
    menById: undefined,
    womenById: undefined,
    men: compactMen,
    women: compactWomen,
    news: (s.news || []).slice(0, 30),
    conservationLog: (s.conservationLog || []).slice(-10),
    marketIndexHistory: (s.marketIndexHistory || []).slice(-60),
    playerNetWorthHistory: (s.playerNetWorthHistory || []).slice(-60),
    authority: {
      ...s.authority,
      cashHistory: (s.authority.cashHistory || []).slice(-60),
      recentActions: (s.authority.recentActions || []).slice(0, 20),
    },
  };
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('No IndexedDB'));
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveGameState(state) {
  const payload = buildCompactSavePayload(state);
  // Clean up any legacy bloated localStorage save that may be eating origin quota
  try {
    localStorage.removeItem(LEGACY_LS_KEY);
  } catch {
    // ignore
  }

  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(payload, SAVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return { ok: true, backend: 'indexeddb' };
  } catch {
    // Fallback to localStorage if IndexedDB unavailable
    const json = JSON.stringify(payload);
    localStorage.removeItem(SAVE_KEY);
    localStorage.setItem(SAVE_KEY, json);
    return { ok: true, backend: 'localstorage' };
  }
}

export async function loadGameState() {
  try {
    const db = await openDb();
    const data = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(SAVE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (data) return hydrateLoadedState(data);
  } catch {
    // fallback below
  }

  try {
    const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem(LEGACY_LS_KEY);
    if (!raw) return null;
    return hydrateLoadedState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function hasSavedGameState() {
  try {
    const db = await openDb();
    const exists = await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getKey(SAVE_KEY);
      req.onsuccess = () => resolve(Boolean(req.result));
      req.onerror = () => resolve(false);
    });
    db.close();
    if (exists) return true;
  } catch {
    // fallback
  }
  try {
    return Boolean(localStorage.getItem(SAVE_KEY) || localStorage.getItem(LEGACY_LS_KEY));
  } catch {
    return false;
  }
}

function hydrateLoadedState(parsed) {
  parsed.menById = {};
  for (const m of parsed.men) parsed.menById[m.id] = m;
  parsed.womenById = {};
  for (const w of parsed.women) parsed.womenById[w.id] = w;
  return parsed;
}
