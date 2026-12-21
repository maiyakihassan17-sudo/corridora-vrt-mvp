import type {
  BusPayoutAccount,
  NigerianBankName,
  PaystackSplitPayload,
} from '../types';

export const PAYSTACK_PUBLIC_KEY_STORAGE = 'corridora_paystack_public_key_v1';

export const PLATFORM_SPLIT_PCT = 5;
export const RECIPIENT_SPLIT_PCT = 95;

export const NIGERIAN_BANKS: NigerianBankName[] = [
  'GTBank',
  'Access',
  'Zenith',
  'UBA',
  'Moniepoint',
  'OPay',
  'Kuda',
];

export type PaystackMode = 'sandbox' | 'test' | 'live';

const PLACEHOLDER_KEY_TOKENS = ['your_public_key', 'my_paystack', 'placeholder', 'example'];

function isRealLookingPublicKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_KEY_TOKENS.some((tok) => lower.includes(tok))) return false;
  return /^(pk_test_|pk_live_)[A-Za-z0-9_]{12,}$/.test(trimmed);
}

/**
 * Validates user-supplied Paystack keys strictly on the client.
 * Explicitly blocks secret keys (sk_*) from ever being stored in browser state or localStorage.
 */
export function validatePaystackPublicKey(raw: string): {
  valid: boolean;
  key: string;
  reason?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, key: '' };
  }
  if (trimmed.startsWith('sk_')) {
    return {
      valid: false,
      key: '',
      reason: 'Secret keys (sk_) must stay on your backend server. Paste only a public key (pk_).',
    };
  }
  if (!trimmed.startsWith('pk_test_') && !trimmed.startsWith('pk_live_')) {
    return {
      valid: false,
      key: '',
      reason: 'Public key must start with pk_test_ or pk_live_ (or leave blank for Sandbox Demo).',
    };
  }
  if (trimmed.length < 16) {
    return {
      valid: false,
      key: '',
      reason: 'That public key looks incomplete. Double-check and paste the full key.',
    };
  }
  return { valid: true, key: trimmed };
}

export function detectPaystackMode(publicKey?: string): PaystackMode {
  const key = (publicKey ?? '').trim();
  if (!isRealLookingPublicKey(key)) return 'sandbox';
  if (key.startsWith('pk_live_')) return 'live';
  if (key.startsWith('pk_test_')) return 'test';
  return 'sandbox';
}

export function getPaystackModeLabel(mode: PaystackMode): string {
  switch (mode) {
    case 'live':
      return 'Paystack Live';
    case 'test':
      return 'Paystack Test';
    default:
      return 'Sandbox Demo';
  }
}

export function getActivePaystackPublicKey(storedKey?: string): string {
  const candidate = (storedKey ?? '').trim();
  if (isRealLookingPublicKey(candidate)) return candidate;
  const envKey = String(import.meta.env.VITE_PAYSTACK_PUBLIC_KEY ?? '').trim();
  if (isRealLookingPublicKey(envKey)) return envKey;
  return '';
}

export function generatePaystackReference(prefix = 'CRD'): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

/**
 * Locked default split formula:
 * - Corridora Platform Wallet: 5%
 * - Assigned Car Owner or Driver Wallet: 95%
 * Ensures platformCut + recipientCut always equals grossFare exactly.
 */
export function calculateSplitAmounts(grossFare: number): {
  grossFare: number;
  platformPct: number;
  recipientPct: number;
  platformCut: number;
  recipientCut: number;
} {
  const safeGross = Math.max(0, Math.round(Number.isFinite(grossFare) ? grossFare : 0));
  const platformCut = Math.round((safeGross * PLATFORM_SPLIT_PCT) / 100);
  const recipientCut = safeGross - platformCut;
  return {
    grossFare: safeGross,
    platformPct: PLATFORM_SPLIT_PCT,
    recipientPct: RECIPIENT_SPLIT_PCT,
    platformCut,
    recipientCut,
  };
}

/**
 * Exact Paystack Subaccount Split payload structure for production wiring.
 * NOTE: In production, initialize/verify transactions via your backend using
 * process.env.PAYSTACK_SECRET_KEY (never exposed to browser clients).
 */
export function buildSubaccountSplitPayload(params: {
  publicKey?: string;
  email: string;
  grossFareNgn: number;
  reference: string;
  busPlate: string;
  rideCode: string;
  payoutAccount: BusPayoutAccount;
  bearer?: 'subaccount' | 'account';
}): PaystackSplitPayload {
  const split = calculateSplitAmounts(params.grossFareNgn);
  const key = getActivePaystackPublicKey(params.publicKey) || 'pk_test_sandbox_placeholder';

  return {
    key,
    email: params.email.trim() || 'rider@corridora.ng',
    amount: split.grossFare * 100, // Paystack expects amounts in kobo
    currency: 'NGN',
    ref: params.reference,
    subaccount: params.payoutAccount.subaccountCode,
    percentage_charge: PLATFORM_SPLIT_PCT, // 5% routed to Corridora platform wallet
    bearer: params.bearer ?? 'subaccount',
    metadata: {
      bus_plate: params.busPlate,
      recipient_role: params.payoutAccount.recipientRole,
      recipient_name: params.payoutAccount.accountName,
      ride_code: params.rideCode,
      platform_cut_ngn: split.platformCut,
      recipient_cut_ngn: split.recipientCut,
    },
  };
}

interface PaystackInlineHandler {
  openIframe: () => void;
}

interface PaystackPopGlobal {
  setup: (config: {
    key: string;
    email: string;
    amount: number;
    currency: 'NGN';
    ref: string;
    subaccount?: string;
    percentage_charge?: number;
    bearer?: 'subaccount' | 'account';
    callback: (response: { reference: string; status?: string }) => void;
    onClose: () => void;
  }) => PaystackInlineHandler;
}

declare global {
  interface Window {
    PaystackPop?: PaystackPopGlobal;
  }
}

let paystackScriptPromise: Promise<boolean> | null = null;

function loadPaystackInlineScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.PaystackPop) return Promise.resolve(true);
  if (paystackScriptPromise) return paystackScriptPromise;

  paystackScriptPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (!ok) {
        paystackScriptPromise = null;
      }
      resolve(ok);
    };

    const timeoutId = window.setTimeout(() => finish(false), 5000);

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-paystack-inline="true"]'
    );
    if (existing) {
      if (window.PaystackPop) {
        finish(true);
        return;
      }
      existing.addEventListener('load', () => finish(Boolean(window.PaystackPop)), { once: true });
      existing.addEventListener('error', () => finish(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v1/inline.js';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.paystackInline = 'true';
    script.onload = () => finish(Boolean(window.PaystackPop));
    script.onerror = () => {
      script.remove();
      finish(false);
    };
    document.body.appendChild(script);
  });

  return paystackScriptPromise;
}

export interface CheckoutResult {
  reference: string;
  mode: PaystackMode;
  amountNgn: number;
  email: string;
  cancelled?: boolean;
  fallbackUsed?: boolean;
}

/**
 * Launches Paystack Inline popup when a valid pk_test_ / pk_live_ key is active
 * and the Paystack script loads cleanly; otherwise completes via instant Simulated Sandbox mode.
 */
export async function initiatePaystackCheckout(params: {
  publicKey?: string;
  email: string;
  amountNgn: number;
  reference?: string;
}): Promise<CheckoutResult> {
  const safeAmount = Math.max(0, Math.round(Number.isFinite(params.amountNgn) ? params.amountNgn : 0));
  const safeEmail = params.email.trim() || 'rider@corridora.ng';
  const reference = params.reference ?? generatePaystackReference('TOP');
  const activeKey = getActivePaystackPublicKey(params.publicKey);
  const mode = detectPaystackMode(activeKey);

  // Instant Simulated Sandbox Mode when blank or placeholder
  if (mode === 'sandbox' || !activeKey) {
    await new Promise((resolve) => window.setTimeout(resolve, 650));
    return {
      reference,
      mode: 'sandbox',
      amountNgn: safeAmount,
      email: safeEmail,
    };
  }

  const loaded = await loadPaystackInlineScript();
  if (!loaded || !window.PaystackPop) {
    // Graceful preview fallback if external script is blocked/offline
    await new Promise((resolve) => window.setTimeout(resolve, 450));
    return {
      reference,
      mode: 'sandbox',
      amountNgn: safeAmount,
      email: safeEmail,
      fallbackUsed: true,
    };
  }

  return new Promise<CheckoutResult>((resolve) => {
    try {
      const handler = window.PaystackPop!.setup({
        key: activeKey,
        email: safeEmail,
        amount: safeAmount * 100, // kobo
        currency: 'NGN',
        ref: reference,
        callback: (res) => {
          resolve({
            reference: res.reference || reference,
            mode,
            amountNgn: safeAmount,
            email: safeEmail,
          });
        },
        onClose: () => {
          resolve({
            reference,
            mode,
            amountNgn: safeAmount,
            email: safeEmail,
            cancelled: true,
          });
        },
      });
      handler.openIframe();
    } catch {
      resolve({
        reference,
        mode: 'sandbox',
        amountNgn: safeAmount,
        email: safeEmail,
        fallbackUsed: true,
      });
    }
  });
}
