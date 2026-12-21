import { useEffect, useMemo, useState } from 'react';
import { Check, Pause, Play, RotateCcw } from 'lucide-react';
import type {
  BusPayoutAccount,
  CorridorBus,
  CorridorStop,
  EconomicsConfig,
  FuelType,
  SplitSettlementTx,
  ThemeMode,
} from '../types';
import {
  calculateEconomics,
  DEFAULT_PETROL_PRICE,
  formatNaira,
  MAX_PETROL_PRICE,
  MIN_PETROL_PRICE,
} from '../lib/economics';
import {
  detectPaystackMode,
  getActivePaystackPublicKey,
  getPaystackModeLabel,
  validatePaystackPublicKey,
} from '../services/paystack';
import { CorridorMap } from './CorridorMap';
import { PayoutWalletCard } from './PayoutWalletCard';

interface DispatchViewProps {
  stops: CorridorStop[];
  buses: CorridorBus[];
  theme: ThemeMode;
  simulatorRunning: boolean;
  economics: EconomicsConfig;
  paystackPublicKey: string;
  platformWalletBalance: number;
  splitTransactions: SplitSettlementTx[];
  onToggleSimulator: () => void;
  onResetSimulator: () => void;
  onSimulateRushHourFill: () => void;
  onToggleBusHold: (busId: string) => void;
  onUpdatePetrolPrice: (price: number) => void;
  onChangeFuelType: (type: FuelType) => void;
  onSavePaystackPublicKey: (key: string) => void;
  onUpdatePayoutAccount: (busId: string, account: BusPayoutAccount) => void;
}

export function DispatchView({
  stops,
  buses,
  theme,
  simulatorRunning,
  economics,
  paystackPublicKey,
  platformWalletBalance,
  splitTransactions,
  onToggleSimulator,
  onResetSimulator,
  onSimulateRushHourFill,
  onToggleBusHold,
  onUpdatePetrolPrice,
  onChangeFuelType,
  onSavePaystackPublicKey,
  onUpdatePayoutAccount,
}: DispatchViewProps) {
  const [dispatchTab, setDispatchTab] = useState<'fleet' | 'payments'>('fleet');
  const [selectedPayoutBusId, setSelectedPayoutBusId] = useState<string>(buses[0]?.id ?? 'bus-1');
  const [keyInput, setKeyInput] = useState(paystackPublicKey);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keySaved, setKeySaved] = useState(false);

  const [priceInput, setPriceInput] = useState(String(economics.petrolPricePerLiter));
  useEffect(() => {
    setPriceInput(String(economics.petrolPricePerLiter));
  }, [economics.petrolPricePerLiter]);

  useEffect(() => {
    setKeyInput(paystackPublicKey);
  }, [paystackPublicKey]);

  const calc = calculateEconomics(economics, buses.length);
  const bus1 = buses[0];
  const bus1Full = Boolean(bus1 && bus1.boarded >= bus1.capacity);

  const totalBoarded = buses.reduce((s, b) => s + b.boarded, 0);
  const totalCapacity = buses.reduce((s, b) => s + b.capacity, 0);
  const totalWaiting = stops.reduce((s, st) => s + st.waitingRiders, 0);

  const activeKey = getActivePaystackPublicKey(paystackPublicKey);
  const paystackMode = detectPaystackMode(activeKey);
  const modeLabel = getPaystackModeLabel(paystackMode);

  const treasuryTotals = useMemo(() => {
    let grossFares = 0;
    let platformRevenue = 0;
    let settledToPartners = 0;
    let pendingToPartners = 0;
    for (const tx of splitTransactions) {
      grossFares += tx.grossFare;
      platformRevenue += tx.platformCut;
      if (tx.status === 'settled') {
        settledToPartners += tx.recipientCut;
      } else {
        pendingToPartners += tx.recipientCut;
      }
    }
    return { grossFares, platformRevenue, settledToPartners, pendingToPartners };
  }, [splitTransactions]);

  const selectedPayoutBus =
    buses.find((b) => b.id === selectedPayoutBusId) ?? buses[0];

  const handleSaveKey = () => {
    setKeyError(null);
    const check = validatePaystackPublicKey(keyInput);
    if (!check.valid) {
      setKeyError(check.reason ?? 'Invalid public key.');
      return;
    }
    onSavePaystackPublicKey(check.key);
    setKeyInput(check.key);
    setKeySaved(true);
    window.setTimeout(() => setKeySaved(false), 1800);
  };

  return (
    <div className="w-full flex flex-col gap-8">
      {/* Header & Underlined Fintech Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-ink leading-tight">
            {dispatchTab === 'fleet' ? 'Dispatch' : 'Payments & API'}
          </h1>
          <p className="text-[14px] text-muted mt-1 tabular-nums">
            {dispatchTab === 'fleet'
              ? `${buses.length} buses · ${totalBoarded}/${totalCapacity} onboard · ${totalWaiting} waiting`
              : `${modeLabel} · 5% platform / 95% partner split`}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Dispatch sections"
          className="inline-flex items-center p-1 rounded-full bg-subtle self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={dispatchTab === 'fleet'}
            onClick={() => setDispatchTab('fleet')}
            className={`h-9 px-4 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              dispatchTab === 'fleet'
                ? 'bg-ink text-canvas'
                : 'text-muted hover:text-ink'
            }`}
          >
            Fleet & Economics
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={dispatchTab === 'payments'}
            onClick={() => setDispatchTab('payments')}
            className={`h-9 px-4 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              dispatchTab === 'payments'
                ? 'bg-ink text-canvas'
                : 'text-muted hover:text-ink'
            }`}
          >
            Payments & API
          </button>
        </div>
      </div>

      {dispatchTab === 'fleet' ? (
        <>
          {/* Calm Simulator Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleSimulator}
                className="min-h-[42px] px-4 rounded-xl bg-subtle text-ink text-[13px] font-medium inline-flex items-center gap-2 hover:bg-ink/10 transition-colors cursor-pointer"
              >
                {simulatorRunning ? (
                  <>
                    <Pause className="w-3.5 h-3.5 text-muted" />
                    <span>Pause fleet</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 text-teal" />
                    <span>Resume fleet</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onResetSimulator}
                className="min-h-[42px] px-3.5 rounded-xl bg-subtle text-muted hover:text-ink text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onSimulateRushHourFill}
              className={`min-h-[42px] px-4 rounded-xl text-[13px] font-semibold transition-opacity cursor-pointer ${
                bus1Full
                  ? 'bg-terracotta-tint text-terracotta'
                  : 'bg-cta text-cta-fg hover:opacity-92'
              }`}
            >
              {bus1Full ? `Reset ${bus1.label} (15/18)` : 'Simulate rush hour fill'}
            </button>
          </div>

          {/* Live 3D Corridor Map */}
          <CorridorMap
            stops={stops}
            buses={buses}
            theme={theme}
            onSelectBus={onToggleBusHold}
            heightClass="h-[300px] sm:h-[360px]"
          />

          {/* Fleet Roster — Clean Hairline Fintech Table */}
          <section className="flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                Fleet roster
              </h2>
              <span className="text-[12px] text-tertiary tabular-nums">
                5–15 min target headway
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-hairline text-[12px] font-medium text-tertiary">
                    <th className="py-3 pr-4">Plate</th>
                    <th className="py-3 px-4">Bus</th>
                    <th className="py-3 px-4">Driver</th>
                    <th className="py-3 px-4">Position</th>
                    <th className="py-3 px-4 text-right">Seats</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 pl-4 text-right">Control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {buses.map((bus) => {
                    const isFull = bus.boarded >= bus.capacity;
                    const isHeld = bus.status === 'held';
                    const stopIdx = Math.min(stops.length - 1, Math.max(0, Math.round(bus.positionIndex)));
                    const nearStop = stops[stopIdx]?.name ?? 'Jikwoyi';

                    return (
                      <tr key={bus.id}>
                        <td className="py-4 pr-4 font-medium text-ink tabular-nums whitespace-nowrap">
                          {bus.plate}
                        </td>
                        <td className="py-4 px-4 text-muted whitespace-nowrap">
                          {bus.label}
                        </td>
                        <td className="py-4 px-4 text-muted whitespace-nowrap">
                          {bus.driverName}
                        </td>
                        <td className="py-4 px-4 text-muted whitespace-nowrap">
                          Near {nearStop}
                        </td>
                        <td className="py-4 px-4 text-right font-semibold tabular-nums whitespace-nowrap text-ink">
                          {bus.boarded}/{bus.capacity}
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <span
                            className={`text-[12px] font-medium inline-flex items-center gap-1.5 ${
                              isFull
                                ? 'text-terracotta'
                                : isHeld
                                  ? 'text-amber-tone'
                                  : 'text-teal'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isFull
                                  ? 'bg-terracotta'
                                  : isHeld
                                    ? 'bg-amber-tone'
                                    : 'bg-teal'
                              }`}
                              aria-hidden="true"
                            />
                            {isFull ? 'Express locked' : isHeld ? 'Held' : 'Active'}
                          </span>
                        </td>
                        <td className="py-4 pl-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onToggleBusHold(bus.id)}
                            className="h-8 px-3 rounded-full bg-subtle text-ink text-[12px] font-medium hover:bg-ink/10 transition-colors cursor-pointer"
                          >
                            {isHeld ? 'Resume' : 'Hold'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Fuel-Indexed Pricing & Weekly P&L (Clean Split Grid) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2">
            <section className="lg:col-span-5 flex flex-col gap-5">
              <div className="pb-3 border-b border-hairline">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                  Fuel pricing
                </h2>
                <p className="text-[12px] text-tertiary mt-0.5">
                  Updates commuter fares and 5-day pass margins live
                </p>
              </div>

              <div className="grid grid-cols-2 p-1 rounded-full bg-subtle">
                <button
                  type="button"
                  onClick={() => onChangeFuelType('petrol')}
                  className={`h-10 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
                    economics.fuelType === 'petrol'
                      ? 'bg-ink text-canvas'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  Petrol (PMS)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeFuelType('cng')}
                  className={`h-10 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
                    economics.fuelType === 'cng'
                      ? 'bg-ink text-canvas'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  CNG (-40%)
                </button>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="petrol-price-input" className="text-[13px] text-muted">
                    Pump price (₦/L)
                  </label>
                  <div className="inline-flex items-center gap-1 border-b border-hairline pb-1">
                    <span className="text-[14px] text-tertiary">₦</span>
                    <input
                      id="petrol-price-input"
                      type="number"
                      min={MIN_PETROL_PRICE}
                      max={MAX_PETROL_PRICE}
                      step={10}
                      value={priceInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setPriceInput(raw);
                        const val = Number(raw);
                        if (
                          raw !== '' &&
                          Number.isFinite(val) &&
                          val >= MIN_PETROL_PRICE &&
                          val <= MAX_PETROL_PRICE
                        ) {
                          onUpdatePetrolPrice(val);
                        }
                      }}
                      onBlur={() => {
                        const val = Number(priceInput);
                        const clamped =
                          priceInput === '' || !Number.isFinite(val) || val <= 0
                            ? DEFAULT_PETROL_PRICE
                            : Math.max(MIN_PETROL_PRICE, Math.min(MAX_PETROL_PRICE, val));
                        setPriceInput(String(clamped));
                        onUpdatePetrolPrice(clamped);
                      }}
                      className="w-16 bg-transparent text-right text-[16px] font-semibold tracking-[-0.02em] text-ink focus:outline-none tabular-nums"
                    />
                  </div>
                </div>
                <input
                  type="range"
                  min={600}
                  max={2000}
                  step={10}
                  value={economics.petrolPricePerLiter}
                  onChange={(e) => onUpdatePetrolPrice(Number(e.target.value))}
                  aria-label="Adjust Abuja fuel price per liter"
                  className="corridora-slider w-full"
                />
                <div className="flex items-center justify-between text-[11px] text-tertiary tabular-nums">
                  <span>₦600</span>
                  <span>₦{DEFAULT_PETROL_PRICE.toLocaleString('en-NG')}</span>
                  <span>₦2,000</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-hairline">
                <div>
                  <span className="block text-[12px] text-tertiary">Single fare</span>
                  <span className="block text-[26px] font-semibold tracking-[-0.025em] text-ink tabular-nums mt-0.5">
                    {formatNaira(calc.singleTripFare)}
                  </span>
                  <span className="text-[11px] text-muted tabular-nums">
                    Break-even {formatNaira(calc.breakEvenFarePerSeat)}
                  </span>
                </div>
                <div>
                  <span className="block text-[12px] text-tertiary">5-day pass</span>
                  <span className="block text-[26px] font-semibold tracking-[-0.025em] text-teal tabular-nums mt-0.5">
                    {formatNaira(calc.weeklyPassPrice)}
                  </span>
                  <span className="text-[11px] text-muted tabular-nums">
                    {formatNaira(calc.weeklyPassPerRide)} / ride
                  </span>
                </div>
              </div>
            </section>

            <section className="lg:col-span-7 flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-hairline">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                  Weekly P&L
                </h2>
                <span className="text-[12px] text-tertiary tabular-nums">
                  {calc.activeTripsPerWeek} round-trips
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-hairline text-[12px] font-medium text-tertiary">
                      <th className="py-3 pr-4">Item</th>
                      <th className="py-3 px-4 text-right">Per trip</th>
                      <th className="py-3 pl-4 text-right">Weekly</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline tabular-nums">
                    <tr>
                      <td className="py-3.5 pr-4 text-ink">Gross revenue</td>
                      <td className="py-3.5 px-4 text-right text-ink">
                        {formatNaira(calc.totalRevenueTargetPerRoundTrip)}
                      </td>
                      <td className="py-3.5 pl-4 text-right font-semibold text-ink">
                        {formatNaira(calc.grossWeeklyRevenue)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-3.5 pr-4 text-muted">
                        Fuel ({economics.litersPerRoundTrip}L · {economics.fuelType.toUpperCase()})
                      </td>
                      <td className="py-3.5 px-4 text-right text-muted">
                        {formatNaira(calc.effectiveFuelCostPerRoundTrip)}
                      </td>
                      <td className="py-3.5 pl-4 text-right text-muted">
                        {formatNaira(calc.weeklyFuelCost)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-3.5 pr-4 text-muted">Driver payout</td>
                      <td className="py-3.5 px-4 text-right text-muted">
                        {formatNaira(economics.driverPayoutPerRoundTrip)}
                      </td>
                      <td className="py-3.5 pl-4 text-right text-muted">
                        {formatNaira(calc.weeklyDriverPayouts)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-3.5 pr-4 text-muted">Owner share</td>
                      <td className="py-3.5 px-4 text-right text-muted">
                        {formatNaira(economics.ownerSharePerRoundTrip)}
                      </td>
                      <td className="py-3.5 pl-4 text-right text-muted">
                        {formatNaira(calc.weeklyOwnerShares)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-4 pr-4 font-semibold text-ink">
                        Net margin ({calc.profitMarginPercent}%)
                      </td>
                      <td className="py-4 px-4 text-right font-semibold text-teal">
                        {formatNaira(calc.platformMarginPerRoundTrip)}
                      </td>
                      <td className="py-4 pl-4 text-right font-semibold text-teal text-[16px] tracking-[-0.02em]">
                        {formatNaira(calc.netWeeklyPlatformProfit)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      ) : (
        /* Payments & API — Stripe / Mercury Minimalist Fintech Layout */
        <div className="flex flex-col gap-10">
          {/* Treasury Row (flat metrics separated by vertical hairlines) */}
          <section className="flex flex-col gap-4">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                Corridora Treasury
              </h2>
              <span className="text-[12px] text-tertiary tabular-nums">
                5% platform / 95% partner
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-0 sm:divide-x sm:divide-hairline">
              <div className="sm:pr-6">
                <span className="block text-[12px] text-tertiary">Gross fares</span>
                <p className="text-[28px] font-semibold tracking-[-0.03em] text-ink tabular-nums mt-1 leading-none">
                  {formatNaira(treasuryTotals.grossFares)}
                </p>
                <span className="block text-[12px] text-muted mt-1.5 tabular-nums">
                  {splitTransactions.length} completed trips
                </span>
              </div>

              <div className="sm:px-6">
                <span className="block text-[12px] text-tertiary">Platform revenue (5%)</span>
                <p className="text-[28px] font-semibold tracking-[-0.03em] text-teal tabular-nums mt-1 leading-none">
                  {formatNaira(treasuryTotals.platformRevenue)}
                </p>
                <span className="block text-[12px] text-muted mt-1.5 tabular-nums">
                  Wallet {formatNaira(platformWalletBalance)}
                </span>
              </div>

              <div className="sm:pl-6">
                <span className="block text-[12px] text-tertiary">Settled to partners (95%)</span>
                <p className="text-[28px] font-semibold tracking-[-0.03em] text-ink tabular-nums mt-1 leading-none">
                  {formatNaira(treasuryTotals.settledToPartners)}
                </p>
                <span className="block text-[12px] text-muted mt-1.5 tabular-nums">
                  Pending {formatNaira(treasuryTotals.pendingToPartners)}
                </span>
              </div>
            </div>
          </section>

          {/* Paystack API Key Configuration */}
          <section className="flex flex-col gap-4 max-w-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                Paystack API
              </h2>
              <span className="text-[12px] font-medium text-muted">{modeLabel}</span>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="paystack-pk-input" className="text-[12px] font-medium text-muted">
                Public key (pk_test_... or pk_live_...)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="paystack-pk-input"
                  type="text"
                  value={keyInput}
                  onChange={(e) => {
                    setKeyInput(e.target.value);
                    if (keyError) setKeyError(null);
                  }}
                  placeholder="pk_test_your_public_key_here"
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-subtle border border-hairline text-[14px] text-ink placeholder:text-tertiary focus:outline-none focus:border-ink"
                />
                <button
                  type="button"
                  onClick={handleSaveKey}
                  className="min-h-[46px] px-5 rounded-xl bg-cta text-cta-fg text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-92 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {keySaved ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <span>Save key</span>
                  )}
                </button>
              </div>
              {keyError && (
                <p role="alert" className="text-[12px] text-terracotta">
                  {keyError}
                </p>
              )}
              <p className="text-[12px] text-tertiary leading-relaxed mt-1">
                Leave blank for Sandbox demo mode. Keep <span className="text-muted">PAYSTACK_SECRET_KEY</span> (sk_...) strictly on your backend — never in browser code.
              </p>
            </div>
          </section>

          {/* Per-Bus Payout Accounts */}
          {selectedPayoutBus && (
            <section className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                  Partner payout accounts
                </h2>
                <div className="inline-flex items-center p-1 rounded-full bg-subtle">
                  {buses.map((b) => {
                    const selected = b.id === selectedPayoutBus.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedPayoutBusId(b.id)}
                        className={`h-8 px-3 rounded-full text-[12px] font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                          selected ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
                        }`}
                      >
                        {b.plate}
                      </button>
                    );
                  })}
                </div>
              </div>

              <PayoutWalletCard
                bus={selectedPayoutBus}
                splitTransactions={splitTransactions}
                onUpdatePayoutAccount={onUpdatePayoutAccount}
              />
            </section>
          )}

          {/* Split Transactions Ledger */}
          <section className="flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                Split transactions
              </h2>
              <span className="text-[12px] text-tertiary tabular-nums">
                {splitTransactions.length} entries
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-hairline text-[12px] font-medium text-tertiary">
                    <th className="py-3 pr-4">Trip</th>
                    <th className="py-3 px-4 text-right">Fare</th>
                    <th className="py-3 px-4 text-right">Platform (5%)</th>
                    <th className="py-3 px-4 text-right">Partner (95%)</th>
                    <th className="py-3 px-4">Recipient</th>
                    <th className="py-3 px-4">Subaccount</th>
                    <th className="py-3 pl-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline tabular-nums">
                  {splitTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-muted">
                        No settlements yet. Board a passenger in Driver HUD to log a split.
                      </td>
                    </tr>
                  ) : (
                    splitTransactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-3.5 pr-4 whitespace-nowrap">
                          <p className="font-medium text-ink">{tx.busPlate} · {tx.code4}</p>
                          <p className="text-[11px] text-tertiary">
                            {tx.dateLabel} · {tx.time}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-ink whitespace-nowrap">
                          {formatNaira(tx.grossFare)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-teal whitespace-nowrap">
                          {formatNaira(tx.platformCut)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-ink whitespace-nowrap">
                          {formatNaira(tx.recipientCut)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <p className="text-ink">{tx.recipientName}</p>
                          <p className="text-[11px] text-tertiary">
                            {tx.bankName} · {tx.accountNumber}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-[12px] text-tertiary whitespace-nowrap">
                          {tx.subaccountCode}
                        </td>
                        <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                          <span
                            className={`text-[12px] font-medium ${
                              tx.status === 'settled' ? 'text-teal' : 'text-amber-tone'
                            }`}
                          >
                            {tx.status === 'settled' ? 'Settled' : 'Pending'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
