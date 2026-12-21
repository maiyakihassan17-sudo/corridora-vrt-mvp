import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { formatNaira } from '../lib/economics';
import {
  detectPaystackMode,
  getActivePaystackPublicKey,
  getPaystackModeLabel,
  initiatePaystackCheckout,
} from '../services/paystack';
import type { WalletTopUpTx } from '../types';

interface WalletTopUpModalProps {
  open: boolean;
  walletBalance: number;
  defaultEmail: string;
  paystackPublicKey: string;
  transactions: WalletTopUpTx[];
  onClose: () => void;
  onSuccess: (params: {
    amount: number;
    email: string;
    reference: string;
    mode: 'sandbox' | 'test' | 'live';
    fallbackUsed?: boolean;
  }) => void;
}

const QUICK_AMOUNTS = [2000, 5000, 10000, 20000];

export function WalletTopUpModal({
  open,
  walletBalance,
  defaultEmail,
  paystackPublicKey,
  transactions,
  onClose,
  onSuccess,
}: WalletTopUpModalProps) {
  const [selectedAmount, setSelectedAmount] = useState<number>(5000);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [email, setEmail] = useState<string>(defaultEmail || 'rider@corridora.ng');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubmitting(false);
    setEmail((prev) => prev || defaultEmail || 'rider@corridora.ng');
  }, [open, defaultEmail]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const activeKey = getActivePaystackPublicKey(paystackPublicKey);
  const mode = detectPaystackMode(activeKey);
  const modeLabel = getPaystackModeLabel(mode);

  const effectiveAmount = customAmount.trim()
    ? Number(customAmount.trim())
    : selectedAmount;

  const handlePay = async () => {
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address for your receipt.');
      return;
    }
    if (!Number.isFinite(effectiveAmount) || effectiveAmount < 500) {
      setError('Minimum top-up amount is ₦500.');
      return;
    }
    if (effectiveAmount > 500000) {
      setError('Maximum single top-up is ₦500,000.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await initiatePaystackCheckout({
        publicKey: paystackPublicKey,
        email: trimmedEmail,
        amountNgn: effectiveAmount,
      });

      if (result.cancelled) {
        setSubmitting(false);
        return;
      }

      onSuccess({
        amount: result.amountNgn,
        email: result.email,
        reference: result.reference,
        mode: result.mode,
        fallbackUsed: result.fallbackUsed,
      });
      setCustomAmount('');
      setSubmitting(false);
      onClose();
    } catch {
      setSubmitting(false);
      setError('Could not start payment. Please try again.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-6"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Top up wallet"
        className="animate-sheet-enter w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-card/95 backdrop-blur-xl border-t sm:border border-hairline overflow-hidden max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <span className="w-9 h-1 rounded-full bg-ink/20" aria-hidden="true" />
        </div>

        <div className="px-5 pt-3 pb-4 border-b border-hairline flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
              Top Up Wallet
            </h2>
            <p className="text-[13px] text-muted mt-0.5 tabular-nums">
              Balance {formatNaira(walletBalance)} · {modeLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-subtle text-muted hover:text-ink inline-flex items-center justify-center disabled:opacity-40 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-5 overflow-y-auto">
          {/* Quick Amount Segmented Selector */}
          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-medium text-muted">Amount</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {QUICK_AMOUNTS.map((amt) => {
                const active = !customAmount.trim() && selectedAmount === amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      setSelectedAmount(amt);
                      setCustomAmount('');
                      if (error) setError(null);
                    }}
                    className={`min-h-[44px] px-2 rounded-xl text-[13px] font-semibold tracking-[-0.01em] tabular-nums transition-colors cursor-pointer ${
                      active
                        ? 'bg-ink text-canvas'
                        : 'bg-subtle text-ink hover:bg-ink/10'
                    }`}
                  >
                    {formatNaira(amt)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Amount & Email */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="topup-custom-amount" className="text-[12px] font-medium text-muted">
                Custom amount (₦)
              </label>
              <input
                id="topup-custom-amount"
                type="number"
                inputMode="numeric"
                min={500}
                max={500000}
                step={100}
                value={customAmount}
                onChange={(e) => {
                  setCustomAmount(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="7500"
                className="w-full min-h-[48px] px-4 rounded-xl bg-subtle border border-hairline text-[15px] font-semibold text-ink placeholder:text-tertiary tabular-nums focus:outline-none focus:border-ink"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="topup-email" className="text-[12px] font-medium text-muted">
                Receipt email
              </label>
              <input
                id="topup-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="you@example.com"
                className="w-full min-h-[48px] px-4 rounded-xl bg-subtle border border-hairline text-[15px] text-ink placeholder:text-tertiary focus:outline-none focus:border-ink"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-[13px] font-medium text-terracotta">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={handlePay}
              className="w-full min-h-[52px] px-5 rounded-2xl bg-cta text-cta-fg text-[15px] font-semibold tracking-[-0.01em] inline-flex items-center justify-center gap-2 hover:opacity-92 disabled:opacity-50 transition-opacity cursor-pointer tabular-nums"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Processing…</span>
                </>
              ) : (
                <span>
                  Pay with Paystack ·{' '}
                  {Number.isFinite(effectiveAmount) && effectiveAmount > 0
                    ? formatNaira(effectiveAmount)
                    : '₦0'}
                </span>
              )}
            </button>

            <p className="text-[12px] text-tertiary text-center leading-snug">
              {mode === 'sandbox'
                ? 'Sandbox demo — credits immediately and saves locally.'
                : `${modeLabel} checkout · Balance updates right after confirmation.`}
            </p>
          </div>

          {transactions.length > 0 && (
            <div className="pt-4 border-t border-hairline flex flex-col gap-1">
              <span className="text-[12px] font-medium text-muted pb-1">Recent top-ups</span>
              <div className="divide-y divide-hairline">
                {transactions.slice(0, 3).map((tx) => (
                  <div
                    key={tx.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink tabular-nums">
                        +{formatNaira(tx.amount)}
                      </p>
                      <p className="text-[12px] text-tertiary truncate tabular-nums">
                        {tx.reference} · {tx.dateLabel}
                      </p>
                    </div>
                    <span className="text-[12px] font-medium text-teal whitespace-nowrap shrink-0">
                      {tx.status === 'success' ? 'Paid' : 'Pending'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
