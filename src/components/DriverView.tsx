import { useState } from 'react';
import {
  CloudOff,
  FastForward,
  Minus,
  Pause,
  RotateCcw,
  Timer,
  Wifi,
} from 'lucide-react';
import type {
  BoardingPass,
  BusPayoutAccount,
  CorridorBus,
  CorridorStop,
  RiderEvent,
  SplitSettlementTx,
} from '../types';
import { PayoutWalletCard } from './PayoutWalletCard';

interface DriverViewProps {
  buses: CorridorBus[];
  activeBus: CorridorBus;
  stops: CorridorStop[];
  activePass: BoardingPass | null;
  offlineCached: boolean;
  pendingOfflineCount: number;
  lastSyncedAt?: string;
  timerSeconds: number;
  timerRunning: boolean;
  timerEnded: boolean;
  events: RiderEvent[];
  splitTransactions: SplitSettlementTx[];
  onSelectBus: (busId: string) => void;
  onToggleOffline: () => void;
  onBoardAtStop: (stopId: string, enteredCode?: string) => void;
  onUndoBoard: () => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onAdvanceToNextPingedStop: () => void;
  onUpdatePayoutAccount: (busId: string, account: BusPayoutAccount) => void;
}

export function DriverView({
  buses,
  activeBus,
  stops,
  activePass,
  offlineCached,
  pendingOfflineCount,
  lastSyncedAt,
  timerSeconds,
  timerRunning,
  timerEnded,
  events,
  splitTransactions,
  onSelectBus,
  onToggleOffline,
  onBoardAtStop,
  onUndoBoard,
  onToggleTimer,
  onResetTimer,
  onAdvanceToNextPingedStop,
  onUpdatePayoutAccount,
}: DriverViewProps) {
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  const isFull = activeBus.boarded >= activeBus.capacity;
  const fillPct = Math.min(100, (activeBus.boarded / activeBus.capacity) * 100);
  const currentIdx = Math.min(stops.length - 1, Math.max(0, Math.round(activeBus.positionIndex)));
  const currentStop = stops[currentIdx];

  const nextPingedAhead = stops
    .slice(currentIdx + 1)
    .find((s) => s.waitingRiders > 0 && !s.isTerminal);

  const timerProgress = Math.max(0, Math.min(100, (timerSeconds / 60) * 100));

  const handleVerifyCode = () => {
    const trimmed = codeInput.trim();
    if (trimmed.length < 4) {
      setCodeError('Enter all 4 digits from the rider pass.');
      return;
    }
    if (!activePass || activePass.code4 !== trimmed) {
      setCodeError(`Code ${trimmed} does not match an active pass.`);
      onBoardAtStop(currentStop.id, trimmed);
      return;
    }
    setCodeError(null);
    onBoardAtStop(activePass.pickupStopId, trimmed);
    setCodeInput('');
  };

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Primary Mounted-Phone Glance Surface */}
      <div className="lg:col-span-7 flex flex-col gap-6">
        {/* Bus Selector Tabs + Sync Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 rounded-full bg-subtle self-start">
            {buses.map((bus) => {
              const selected = bus.id === activeBus.id;
              const full = bus.boarded >= bus.capacity;
              return (
                <button
                  key={bus.id}
                  type="button"
                  onClick={() => onSelectBus(bus.id)}
                  aria-pressed={selected}
                  className={`h-9 px-3.5 rounded-full text-[12px] font-semibold whitespace-nowrap tabular-nums inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-ink text-canvas'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <span>{bus.label.replace('Bus ', '')}</span>
                  <span
                    className={`opacity-75 ${full && !selected ? 'text-terracotta' : ''}`}
                  >
                    {bus.boarded}/{bus.capacity}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleOffline}
            className="h-9 px-3 rounded-full bg-subtle text-[12px] font-medium text-muted hover:text-ink inline-flex items-center gap-2 self-start sm:self-auto transition-colors cursor-pointer tabular-nums"
          >
            {offlineCached ? (
              <CloudOff className="w-3.5 h-3.5 text-amber-tone shrink-0" />
            ) : (
              <Wifi className="w-3.5 h-3.5 text-teal shrink-0" />
            )}
            <span>
              {offlineCached ? 'Offline cached' : 'Synced'}
              {pendingOfflineCount > 0 ? ` · ${pendingOfflineCount} queued` : ''}
            </span>
            <span className="text-tertiary hidden sm:inline">{lastSyncedAt ?? '—'}</span>
          </button>
        </div>

        {/* Capacity Lock Banner (overrides boarding controls cleanly) */}
        {isFull && (
          <div
            role="alert"
            className="rounded-2xl bg-terracotta-tint border border-terracotta-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-semibold tracking-[-0.01em] text-terracotta tabular-nums">
                Capacity locked · Express bypass active
              </p>
              <p className="text-[13px] text-muted mt-0.5 tabular-nums">
                {activeBus.capacity}/{activeBus.capacity} seats filled. Skip remaining pickup stops.
              </p>
            </div>
            <button
              type="button"
              onClick={onAdvanceToNextPingedStop}
              className="min-h-[44px] px-4 rounded-xl bg-terracotta text-ink text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:opacity-92 transition-opacity"
            >
              <FastForward className="w-4 h-4" />
              <span>Skip to CBD</span>
            </button>
          </div>
        )}

        {/* 1-Second Glance Card: Giant Stop Name + Seat Counter + Primary Action */}
        <article className="rounded-3xl bg-card border border-hairline p-6 flex flex-col gap-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-muted tabular-nums">
                {activeBus.plate} · {currentStop.bay}
              </p>
              <h1 className="text-[34px] sm:text-[42px] leading-[1.05] font-semibold tracking-[-0.03em] text-ink mt-1 truncate">
                {currentStop.name}
              </h1>
              <p className="text-[14px] text-muted mt-2 tabular-nums">
                {currentStop.waitingRiders > 0
                  ? `${currentStop.waitingRiders} waiting here`
                  : nextPingedAhead
                    ? `Next waiting: ${nextPingedAhead.name} (+${nextPingedAhead.waitingRiders})`
                    : 'No waiting riders at this stop'}
              </p>
            </div>

            <div className="text-right shrink-0">
              <span className="block text-[12px] text-tertiary">Seats</span>
              <p
                className={`text-[34px] sm:text-[42px] leading-none font-semibold tracking-[-0.03em] tabular-nums mt-1 ${
                  isFull ? 'text-terracotta' : 'text-ink'
                }`}
              >
                {activeBus.boarded}
                <span className="text-tertiary font-normal">/{activeBus.capacity}</span>
              </p>
              <p
                className={`text-[13px] font-medium tabular-nums mt-2 ${
                  timerEnded || (timerRunning && timerSeconds <= 10)
                    ? 'text-terracotta'
                    : timerRunning
                      ? 'text-amber-tone'
                      : 'text-tertiary'
                }`}
              >
                {timerEnded ? '00s dwell' : `${String(timerSeconds).padStart(2, '0')}s dwell`}
              </p>
            </div>
          </div>

          {/* Hairline Capacity & Dwell Progress */}
          <div className="flex flex-col gap-2">
            <div className="w-full h-1.5 rounded-full bg-subtle overflow-hidden">
              <div
                style={{ width: `${fillPct}%` }}
                className={`h-full transition-all duration-300 ${
                  isFull ? 'bg-terracotta' : 'bg-teal'
                }`}
              />
            </div>
            {(timerRunning || timerSeconds < 60 || timerEnded) && (
              <div className="w-full h-1 rounded-full bg-subtle overflow-hidden">
                <div
                  style={{ width: `${timerProgress}%` }}
                  className={`h-full transition-all duration-300 ${
                    timerEnded || timerSeconds <= 10 ? 'bg-terracotta' : 'bg-amber-tone'
                  }`}
                />
              </div>
            )}
          </div>

          {/* Single Primary CTA */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={isFull}
              onClick={() => onBoardAtStop(currentStop.id)}
              className={`flex-1 min-h-[56px] px-5 rounded-2xl text-[16px] font-semibold tracking-[-0.01em] inline-flex items-center justify-center transition-opacity cursor-pointer disabled:cursor-not-allowed ${
                isFull
                  ? 'bg-subtle text-tertiary opacity-70'
                  : 'bg-cta text-cta-fg hover:opacity-92'
              }`}
            >
              {isFull
                ? `Full (${activeBus.capacity}/${activeBus.capacity})`
                : 'Board Passenger'}
            </button>

            <button
              type="button"
              onClick={onToggleTimer}
              className="min-h-[56px] px-5 rounded-2xl bg-subtle text-ink text-[15px] font-medium inline-flex items-center justify-center gap-2 hover:bg-ink/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              {timerRunning ? (
                <>
                  <Pause className="w-4 h-4 text-amber-tone shrink-0" />
                  <span className="tabular-nums">Pause {String(timerSeconds).padStart(2, '0')}s</span>
                </>
              ) : timerEnded ? (
                <>
                  <RotateCcw className="w-4 h-4 text-amber-tone shrink-0" />
                  <span>Restart 60s</span>
                </>
              ) : (
                <>
                  <Timer className="w-4 h-4 text-muted shrink-0" />
                  <span>60s timer</span>
                </>
              )}
            </button>
          </div>

          {/* 4-Digit Rider Code Check-In */}
          <div className={`pt-4 border-t border-hairline flex flex-col gap-2 ${isFull ? 'opacity-45' : ''}`}>
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                disabled={isFull}
                placeholder={
                  isFull
                    ? 'Boarding locked'
                    : activePass
                      ? `4-digit code (e.g. ${activePass.code4})`
                      : 'Enter 4-digit boarding code'
                }
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                  if (codeError) setCodeError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isFull) handleVerifyCode();
                }}
                aria-label="4-digit rider boarding code"
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-subtle border border-hairline text-[14px] font-medium text-ink placeholder:text-tertiary tabular-nums focus:outline-none focus:border-ink disabled:cursor-not-allowed"
              />
              <button
                type="button"
                disabled={isFull}
                onClick={handleVerifyCode}
                className="min-h-[44px] px-4 rounded-xl bg-subtle text-ink text-[13px] font-semibold hover:bg-ink/10 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                Verify
              </button>
            </div>
            {codeError && !isFull && (
              <p role="alert" className="text-[12px] text-terracotta px-1">
                {codeError}
              </p>
            )}
          </div>

          {/* Quiet Utility Controls */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-hairline text-[13px]">
            <button
              type="button"
              onClick={onUndoBoard}
              disabled={activeBus.boarded <= 0}
              className="min-h-[38px] px-2 text-muted hover:text-ink inline-flex items-center gap-1 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
              <span>Undo seat</span>
            </button>

            <button
              type="button"
              onClick={onResetTimer}
              className="min-h-[38px] px-2 text-muted hover:text-ink transition-colors cursor-pointer"
            >
              Reset timer
            </button>

            <button
              type="button"
              onClick={onAdvanceToNextPingedStop}
              className="min-h-[38px] px-2 text-ink font-semibold hover:text-cyan-accent transition-colors cursor-pointer"
            >
              {isFull
                ? 'Express to CBD →'
                : nextPingedAhead
                  ? `Next: ${nextPingedAhead.shortCode} →`
                  : 'Advance stop →'}
            </button>
          </div>
        </article>

        {/* Active Incoming Ping (flat row, zero neon box) */}
        {activePass && activePass.status === 'locked' && (
          <div className="py-4 border-y border-hairline flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink tabular-nums">
                Incoming code {activePass.code4} · Seat {activePass.seatNumber}
              </p>
              <p className="text-[12px] text-muted truncate mt-0.5">
                {activePass.pickupStopName} → {activePass.destinationName}
              </p>
            </div>
            <button
              type="button"
              disabled={isFull}
              onClick={() => onBoardAtStop(activePass.pickupStopId, activePass.code4)}
              className="min-h-[40px] px-4 rounded-xl bg-subtle text-ink text-[13px] font-semibold hover:bg-ink/10 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Board {activePass.code4}
            </button>
          </div>
        )}

        {/* Subtle Hairline Stop Queue */}
        <section aria-label="Corridor 1 stop queue" className="flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">
              Upcoming stops
            </h2>
            <span className="text-[12px] text-tertiary tabular-nums">
              {stops.filter((s) => s.waitingRiders > 0).length} with pickups
            </span>
          </div>

          <div className="divide-y divide-hairline">
            {stops.map((stop) => {
              const hasWaiting = stop.waitingRiders > 0;
              const isCurrent = stop.index === currentIdx;
              const isPassed = stop.index < currentIdx;
              const isLockedSkip = isFull && !stop.isTerminal && !isPassed && stop.index < 7;

              return (
                <div
                  key={stop.id}
                  className={`py-3.5 flex items-center justify-between gap-3 ${
                    isPassed ? 'opacity-40' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isPassed
                          ? 'bg-tertiary'
                          : isLockedSkip
                            ? 'bg-terracotta'
                            : hasWaiting
                              ? 'bg-cyan-accent'
                              : isCurrent
                                ? 'bg-teal'
                                : 'bg-ink/20'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium text-ink truncate">
                        {stop.name}
                        {isCurrent && !isPassed && (
                          <span className="ml-2 text-[11px] font-medium text-teal">Current</span>
                        )}
                      </p>
                      <p className="text-[12px] text-tertiary tabular-nums">
                        {stop.bay}
                        {hasWaiting && !isPassed && !isLockedSkip
                          ? ` · ${stop.waitingRiders} waiting`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0">
                    {isPassed ? (
                      <span className="text-[12px] text-tertiary">Passed</span>
                    ) : isLockedSkip ? (
                      <span className="text-[12px] font-medium text-terracotta">Bypass</span>
                    ) : hasWaiting && !isFull ? (
                      <button
                        type="button"
                        onClick={() => onBoardAtStop(stop.id)}
                        className="h-8 px-3 rounded-full bg-subtle text-ink text-[12px] font-semibold hover:bg-ink/10 transition-colors cursor-pointer"
                      >
                        Board
                      </button>
                    ) : stop.isTerminal ? (
                      <span className="text-[12px] font-medium text-teal">Terminal</span>
                    ) : (
                      <span className="text-[12px] text-tertiary">Skip</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Secondary Column: Seat Map, Payout Wallet & Activity */}
      <aside className="lg:col-span-5 flex flex-col gap-6">
        <div className="rounded-3xl bg-card border border-hairline p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
              Cabin seats
            </h2>
            <span className="text-[13px] text-muted tabular-nums">
              {activeBus.boarded}/{activeBus.capacity} filled
            </span>
          </div>

          <div className="grid grid-cols-6 gap-2">
            {Array.from({ length: activeBus.capacity }, (_, i) => {
              const filled = i < activeBus.boarded;
              return (
                <div
                  key={i}
                  className={`h-9 rounded-lg flex items-center justify-center text-[12px] font-medium tabular-nums transition-colors ${
                    isFull && filled
                      ? 'bg-terracotta-tint text-terracotta'
                      : filled
                        ? 'bg-teal-tint text-teal'
                        : 'bg-subtle text-tertiary'
                  }`}
                >
                  {String(i + 1).padStart(2, '0')}
                </div>
              );
            })}
          </div>
        </div>

        <PayoutWalletCard
          bus={activeBus}
          splitTransactions={splitTransactions}
          compact
          onUpdatePayoutAccount={onUpdatePayoutAccount}
        />

        <div className="flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">
              Recent activity
            </h2>
            {offlineCached && (
              <span className="text-[12px] text-amber-tone">Offline</span>
            )}
          </div>
          <div className="divide-y divide-hairline max-h-[300px] overflow-y-auto">
            {events.map((event) => (
              <div key={event.id} className="py-3 flex items-baseline gap-3 text-[13px]">
                <span className="text-[11px] text-tertiary tabular-nums shrink-0">
                  {event.time}
                </span>
                <span className="text-muted leading-snug">{event.text}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
