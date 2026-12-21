import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { formatNaira } from '../lib/economics';
import { NIGERIAN_BANKS } from '../services/paystack';
import type {
  BusPayoutAccount,
  CorridorBus,
  NigerianBankName,
  PayoutRecipientRole,
  SplitSettlementTx,
} from '../types';

interface PayoutWalletCardProps {
  bus: CorridorBus;
  splitTransactions: SplitSettlementTx[];
  compact?: boolean;
  onUpdatePayoutAccount: (busId: string, account: BusPayoutAccount) => void;
}

export function PayoutWalletCard({
  bus,
  splitTransactions,
  compact = false,
  onUpdatePayoutAccount,
}: PayoutWalletCardProps) {
  const account = bus.payoutAccount;
  const [editing, setEditing] = useState(!compact);
  const [recipientRole, setRecipientRole] = useState<PayoutRecipientRole>(account.recipientRole);
  const [accountName, setAccountName] = useState(account.accountName);
  const [bankName, setBankName] = useState<NigerianBankName>(account.bankName);
  const [accountNumber, setAccountNumber] = useState(account.accountNumber);
  const [subaccountCode, setSubaccountCode] = useState(account.subaccountCode);
  const [error, setError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setRecipientRole(bus.payoutAccount.recipientRole);
    setAccountName(bus.payoutAccount.accountName);
    setBankName(bus.payoutAccount.bankName);
    setAccountNumber(bus.payoutAccount.accountNumber);
    setSubaccountCode(bus.payoutAccount.subaccountCode);
    setError(null);
  }, [
    bus.id,
    bus.payoutAccount.recipientRole,
    bus.payoutAccount.accountName,
    bus.payoutAccount.bankName,
    bus.payoutAccount.accountNumber,
    bus.payoutAccount.subaccountCode,
  ]);

  const busHistory = splitTransactions.filter((tx) => tx.busId === bus.id);

  const handleToggleRecipient = (role: PayoutRecipientRole) => {
    setRecipientRole(role);
    onUpdatePayoutAccount(bus.id, {
      ...account,
      recipientRole: role,
    });
  };

  const handleSave = () => {
    setError(null);
    const trimmedName = accountName.trim();
    const digitsOnly = accountNumber.replace(/\D/g, '');
    const trimmedSub = subaccountCode.trim();

    if (!trimmedName) {
      setError('Enter the account holder name.');
      return;
    }
    if (digitsOnly.length !== 10) {
      setError('Account number must be exactly 10 digits.');
      return;
    }
    if (!/^ACCT_[A-Za-z0-9]{4,}$/.test(trimmedSub)) {
      setError('Subaccount code should start with ACCT_.');
      return;
    }

    onUpdatePayoutAccount(bus.id, {
      ...account,
      recipientRole,
      accountName: trimmedName,
      bankName,
      accountNumber: digitsOnly,
      subaccountCode: trimmedSub,
    });
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1800);
    if (compact) setEditing(false);
  };

  return (
    <section className="rounded-3xl bg-card border border-hairline overflow-hidden">
      <div className="p-5 flex items-start justify-between gap-3 border-b border-hairline">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
            Payout wallet · {bus.plate}
          </h3>
          <p className="text-[12px] text-muted mt-0.5 truncate tabular-nums">
            {account.recipientRole === 'owner' ? 'Car Owner' : 'Driver'} · {account.accountName} · {account.bankName}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <span className="block text-[11px] text-tertiary">95% accrued</span>
            <span className="text-[20px] font-semibold tracking-[-0.02em] text-teal tabular-nums leading-tight">
              {formatNaira(account.walletBalance)}
            </span>
          </div>
          {compact && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="h-8 px-3 rounded-full bg-subtle text-ink text-[12px] font-medium hover:bg-ink/10 transition-colors cursor-pointer"
            >
              {editing ? 'Hide' : 'Edit'}
            </button>
          )}
        </div>
      </div>

      {editing && (
        <div className="p-5 flex flex-col gap-4 border-b border-hairline">
          <div className="grid grid-cols-2 p-1 rounded-full bg-subtle">
            <button
              type="button"
              onClick={() => handleToggleRecipient('owner')}
              className={`h-9 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
                recipientRole === 'owner' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
              }`}
            >
              Car Owner
            </button>
            <button
              type="button"
              onClick={() => handleToggleRecipient('driver')}
              className={`h-9 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
                recipientRole === 'driver' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
              }`}
            >
              Driver
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-1">
              <label htmlFor={`acct-name-${bus.id}`} className="text-[12px] text-muted">
                Account name
              </label>
              <input
                id={`acct-name-${bus.id}`}
                type="text"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="Bala Ibrahim Transit"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-subtle border border-hairline text-[14px] text-ink placeholder:text-tertiary focus:outline-none focus:border-ink"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`bank-name-${bus.id}`} className="text-[12px] text-muted">
                Bank
              </label>
              <select
                id={`bank-name-${bus.id}`}
                value={bankName}
                onChange={(e) => setBankName(e.target.value as NigerianBankName)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-subtle border border-hairline text-[14px] text-ink focus:outline-none focus:border-ink"
              >
                {NIGERIAN_BANKS.map((bank) => (
                  <option key={bank} value={bank}>
                    {bank}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`acct-num-${bus.id}`} className="text-[12px] text-muted">
                Account number
              </label>
              <input
                id={`acct-num-${bus.id}`}
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="0123456789"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-subtle border border-hairline text-[14px] font-medium text-ink tabular-nums placeholder:text-tertiary focus:outline-none focus:border-ink"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`subacct-${bus.id}`} className="text-[12px] text-muted">
                Subaccount code
              </label>
              <input
                id={`subacct-${bus.id}`}
                type="text"
                value={subaccountCode}
                onChange={(e) => setSubaccountCode(e.target.value.trim())}
                placeholder="ACCT_xxxxxxxxxx"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-subtle border border-hairline text-[14px] font-medium text-ink tabular-nums placeholder:text-tertiary focus:outline-none focus:border-ink"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-[12px] text-terracotta">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-tertiary tabular-nums">
              5% Corridora · 95% {recipientRole === 'owner' ? 'Owner' : 'Driver'}
            </span>
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[42px] px-5 rounded-xl bg-cta text-cta-fg text-[13px] font-semibold inline-flex items-center gap-1.5 hover:opacity-92 transition-opacity cursor-pointer"
            >
              {savedFlash ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Saved</span>
                </>
              ) : (
                <span>Save account</span>
              )}
            </button>
          </div>
        </div>
      )}

      <div className="divide-y divide-hairline max-h-[220px] overflow-y-auto">
        {busHistory.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-tertiary text-center">
            No payouts recorded for {bus.plate} yet.
          </p>
        ) : (
          busHistory.slice(0, 5).map((tx) => (
            <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-3 text-[13px]">
              <div className="min-w-0">
                <p className="font-medium text-ink truncate">{tx.riderRoute}</p>
                <p className="text-[11px] text-tertiary tabular-nums mt-0.5 truncate">
                  {tx.dateLabel} · {tx.time} · Fare {formatNaira(tx.grossFare)}
                </p>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <p className="font-semibold text-teal">+{formatNaira(tx.recipientCut)}</p>
                <span className={`text-[11px] ${tx.status === 'settled' ? 'text-muted' : 'text-amber-tone'}`}>
                  {tx.status === 'settled' ? 'Settled' : 'Pending'}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
