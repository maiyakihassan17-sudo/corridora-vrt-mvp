import {
  createInitialAppState,
  DEFAULT_PAYOUT_ACCOUNTS,
  formatTimeNow,
} from './corridorData';
import { sanitizeEconomicsConfig } from './lib/economics';
import { PAYSTACK_PUBLIC_KEY_STORAGE, validatePaystackPublicKey } from './services/paystack';
import type {
  BoardingPass,
  CorridoraAppState,
  CorridorBus,
  CorridorStop,
} from './types';

const STORAGE_KEY = 'corridora_clean_mvp_v3';
const FALLBACK_PASS_KEY = 'corridora_offline_pass_fallback';
const FALLBACK_MANIFEST_KEY = 'corridora_offline_manifest_fallback';
const IDB_NAME = 'corridora_offline_db';
const IDB_VERSION = 1;
const IDB_STORE = 'offline_records';

export function loadStoredPaystackPublicKey(): string {
  try {
    const raw = window.localStorage.getItem(PAYSTACK_PUBLIC_KEY_STORAGE) ?? '';
    const check = validatePaystackPublicKey(raw);
    return check.valid ? check.key : '';
  } catch {
    return '';
  }
}

export function saveStoredPaystackPublicKey(key: string): void {
  try {
    const check = validatePaystackPublicKey(key);
    if (!check.valid) return;
    if (check.key) {
      window.localStorage.setItem(PAYSTACK_PUBLIC_KEY_STORAGE, check.key);
    } else {
      window.localStorage.removeItem(PAYSTACK_PUBLIC_KEY_STORAGE);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadAppState(): CorridoraAppState {
  const initial = createInitialAppState();
  const storedKey = loadStoredPaystackPublicKey();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...initial, paystackPublicKey: storedKey };
    }
    const parsed = JSON.parse(raw) as Partial<CorridoraAppState>;
    if (!Array.isArray(parsed.stops) || !Array.isArray(parsed.buses)) {
      return { ...initial, paystackPublicKey: storedKey };
    }

    const fallbackPass = !parsed.activePass ? loadFallbackPass() : null;

    // Ensure every bus carries a valid payoutAccount when migrating older saved state
    const migratedBuses: CorridorBus[] = parsed.buses.map((bus, idx) => {
      const fallback =
        DEFAULT_PAYOUT_ACCOUNTS[bus.id] ??
        DEFAULT_PAYOUT_ACCOUNTS[`bus-${idx + 1}`] ??
        DEFAULT_PAYOUT_ACCOUNTS['bus-1'];
      const pa = bus.payoutAccount;
      const upgradedLabel =
        bus.id === 'bus-1' && bus.label === 'Bus 1'
          ? 'Bus #101'
          : bus.id === 'bus-2' && bus.label === 'Bus 2'
            ? 'Bus #102'
            : bus.id === 'bus-3' && bus.label === 'Bus 3'
              ? 'Bus #103'
              : bus.label;
      return {
        ...bus,
        label: upgradedLabel,
        payoutAccount:
          pa && pa.accountNumber && pa.subaccountCode
            ? {
                ...fallback,
                ...pa,
                walletBalance:
                  typeof pa.walletBalance === 'number' && Number.isFinite(pa.walletBalance)
                    ? pa.walletBalance
                    : fallback.walletBalance,
              }
            : { ...fallback },
      };
    });

    const parsedKeyCheck = validatePaystackPublicKey(
      typeof parsed.paystackPublicKey === 'string' ? parsed.paystackPublicKey : ''
    );

    return {
      ...initial,
      ...parsed,
      buses: migratedBuses,
      economics: sanitizeEconomicsConfig(parsed.economics),
      activePass: parsed.activePass ?? fallbackPass,
      pastRides: Array.isArray(parsed.pastRides) ? parsed.pastRides : initial.pastRides,
      walletTransactions: Array.isArray(parsed.walletTransactions)
        ? parsed.walletTransactions
        : initial.walletTransactions,
      splitTransactions: Array.isArray(parsed.splitTransactions)
        ? parsed.splitTransactions
        : initial.splitTransactions,
      platformWalletBalance:
        typeof parsed.platformWalletBalance === 'number' &&
        Number.isFinite(parsed.platformWalletBalance)
          ? parsed.platformWalletBalance
          : initial.platformWalletBalance,
      riderEmail:
        typeof parsed.riderEmail === 'string' && parsed.riderEmail.trim()
          ? parsed.riderEmail
          : initial.riderEmail,
      paystackPublicKey: storedKey || (parsedKeyCheck.valid ? parsedKeyCheck.key : ''),
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : formatTimeNow(),
      driverTimerRunning: false,
      theme: parsed.theme === 'light' ? 'light' : 'dark',
    };
  } catch {
    return { ...initial, paystackPublicKey: storedKey };
  }
}

export function saveAppState(state: CorridoraAppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function loadFallbackPass(): BoardingPass | null {
  try {
    const raw = window.localStorage.getItem(FALLBACK_PASS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BoardingPass;
    return parsed && parsed.id && parsed.code4 ? parsed : null;
  } catch {
    return null;
  }
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Persists the active QR boarding pass to IndexedDB with an automatic localStorage fallback.
 */
export async function cacheOfflinePass(pass: BoardingPass | null): Promise<void> {
  // Always maintain lightweight localStorage fallback first
  try {
    if (pass) {
      window.localStorage.setItem(FALLBACK_PASS_KEY, JSON.stringify(pass));
    } else {
      window.localStorage.removeItem(FALLBACK_PASS_KEY);
    }
  } catch {
    // Ignore quota errors
  }

  const db = await openOfflineDb();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    if (pass) {
      store.put(pass, 'active_pass');
    } else {
      store.delete('active_pass');
    }
  } catch {
    // IndexedDB unavailable — localStorage fallback already persisted
  }
}

/**
 * Persists the Corridor 1 offline stop manifest to IndexedDB with a localStorage fallback.
 */
export async function cacheOfflineStopList(stops: CorridorStop[]): Promise<void> {
  const payload = { updatedAt: new Date().toISOString(), stops };
  try {
    window.localStorage.setItem(FALLBACK_MANIFEST_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }

  const db = await openOfflineDb();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(payload, 'driver_stops');
  } catch {
    // IndexedDB unavailable — localStorage fallback already persisted
  }
}
