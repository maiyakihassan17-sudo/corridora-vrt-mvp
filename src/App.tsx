import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Menu,
  Moon,
  Navigation,
  ReceiptText,
  Sun,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { DispatchView } from './components/DispatchView';
import { DriverView } from './components/DriverView';
import { getGoogleMapsApiKey } from './components/GoogleCorridorMap3D';
import { RiderView } from './components/RiderView';
import { ToastBanner } from './components/ToastBanner';
import { WalletTopUpModal } from './components/WalletTopUpModal';
import {
  buildQrToken,
  createInitialBuses,
  createInitialStops,
  DESTINATIONS,
  estimateMinutesToStop,
  formatTimeNow,
  generateFourDigitCode,
} from './corridorData';
import { playCue, speakMessage } from './lib/audio';
import {
  calculateEconomics,
  formatNaira,
  MAX_PETROL_PRICE,
  MIN_PETROL_PRICE,
} from './lib/economics';
import {
  buildSubaccountSplitPayload,
  calculateSplitAmounts,
  generatePaystackReference,
} from './services/paystack';
import {
  cacheOfflinePass,
  cacheOfflineStopList,
  loadAppState,
  saveAppState,
  saveStoredPaystackPublicKey,
} from './storage';
import type {
  BusPayoutAccount,
  CorridoraAppState,
  FuelType,
  RiderEvent,
  SplitSettlementTx,
  ThemeMode,
  ToastNotice,
  UserRole,
  WalletTopUpTx,
} from './types';

function appendEvent(
  existing: RiderEvent[],
  text: string,
  kind: RiderEvent['kind']
): RiderEvent[] {
  const entry: RiderEvent = {
    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    time: formatTimeNow(),
    text,
    kind,
  };
  return [entry, ...existing].slice(0, 24);
}

const ROLE_OPTIONS: { id: UserRole; label: string; desc: string; icon: typeof User }[] = [
  { id: 'rider', label: 'Rider', desc: 'Book a seat & view pass', icon: User },
  { id: 'driver', label: 'Driver', desc: 'Stop queue, 4-digit code & timer', icon: Navigation },
  { id: 'dispatch', label: 'Dispatch', desc: 'Fleet simulator & fuel pricing', icon: LayoutDashboard },
];

export default function App() {
  const [state, setState] = useState<CorridoraAppState>(loadAppState);
  const [menuOpen, setMenuOpen] = useState(false);
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [receiptsOpen, setReceiptsOpen] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [quotaDismissed, setQuotaDismissed] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const announcedArrivalPassRef = useRef<string | null>(null);
  const googleMapsApiKey = useMemo(() => getGoogleMapsApiKey(), []);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const activeTheme: ThemeMode = state.theme === 'light' ? 'light' : 'dark';

  // Sync Tailwind v4 @custom-variant dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (activeTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [activeTheme]);

  // Persist app state locally
  useEffect(() => {
    saveAppState(state);
  }, [state]);

  // Cache active boarding pass in IndexedDB for offline access
  useEffect(() => {
    cacheOfflinePass(state.activePass);
  }, [state.activePass]);

  // Cache stop list in IndexedDB for Driver offline mode
  useEffect(() => {
    cacheOfflineStopList(state.stops);
  }, [state.stops]);

  const showToast = useCallback(
    (message: string, tone: ToastNotice['tone'] = 'teal') => {
      setToast({ id: Date.now(), message, tone });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Close Menu drawer on Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const economicsSummary = useMemo(
    () => calculateEconomics(state.economics, state.buses.length),
    [state.economics, state.buses.length]
  );

  // Live Fleet GPS Simulator (2s ticks)
  useEffect(() => {
    if (!state.simulatorRunning) return;
    const id = window.setInterval(() => {
      setState((prev) => {
        const lastIdx = prev.stops.length - 1;
        const nextBuses = prev.buses.map((bus) => {
          if (bus.status === 'held') return bus;
          let nextPos = bus.positionIndex + 0.045;
          let nextBoarded = bus.boarded;
          let nextStatus = bus.status;

          if (nextPos >= lastIdx) {
            nextPos = 0;
            nextBoarded = Math.floor(Math.random() * 4) + 2;
            nextStatus = 'boarding';
          }
          return {
            ...bus,
            positionIndex: Number(nextPos.toFixed(3)),
            boarded: nextBoarded,
            status: nextStatus,
          };
        });
        return { ...prev, buses: nextBuses };
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, [state.simulatorRunning]);

  // Read aloud "Bus arriving in 2 min" once when booked bus gets close
  useEffect(() => {
    const pass = state.activePass;
    if (!pass || pass.status !== 'locked' || !state.audioEnabled) return;
    if (announcedArrivalPassRef.current === pass.id) return;

    const bus = state.buses.find((b) => b.id === pass.busId);
    const stop = state.stops.find((s) => s.id === pass.pickupStopId);
    if (!bus || !stop) return;

    const eta = estimateMinutesToStop(bus, stop.index);
    if (eta > 0 && eta <= 2) {
      announcedArrivalPassRef.current = pass.id;
      speakMessage(`Bus arriving in ${eta} minute${eta === 1 ? '' : 's'}.`, true);
      showToast(`Bus arriving in ${eta} min`, 'teal');
    }
  }, [state.activePass, state.buses, state.stops, state.audioEnabled, showToast]);

  // Live 60s boarding window countdown on active pass
  const passSecondsZero = state.activePass?.boardingSecondsLeft === 0;
  useEffect(() => {
    if (!state.activePass || state.activePass.status !== 'locked' || passSecondsZero) {
      return;
    }
    const id = window.setInterval(() => {
      setState((prev) => {
        if (!prev.activePass || prev.activePass.status !== 'locked') return prev;
        const nextSec = Math.max(0, prev.activePass.boardingSecondsLeft - 1);
        return {
          ...prev,
          activePass: { ...prev.activePass, boardingSecondsLeft: nextSec },
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.activePass?.id, state.activePass?.status, passSecondsZero]);

  // Live 60s Driver Stop Dwell Timer
  useEffect(() => {
    if (!state.driverTimerRunning) return;
    const id = window.setInterval(() => {
      setState((prev) => {
        if (!prev.driverTimerRunning) return prev;
        const next = prev.driverTimerSeconds - 1;
        if (next === 10) {
          playCue('timer_warn', prev.audioEnabled);
          showToast('10 seconds left at stop', 'amber');
        }
        if (next <= 0) {
          playCue('timer_done', prev.audioEnabled);
          showToast('60s stop timer ended — ready to move', 'terracotta');
          return {
            ...prev,
            driverTimerSeconds: 0,
            driverTimerRunning: false,
            driverTimerEnded: true,
            events: appendEvent(prev.events, '60s stop timer ended', 'warn'),
          };
        }
        return { ...prev, driverTimerSeconds: next };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.driverTimerRunning, showToast]);

  const activeDriverBus =
    state.buses.find((b) => b.id === state.activeDriverBusId) ?? state.buses[0];

  // --- Global Menu Actions ---
  const handleSelectRole = (role: UserRole) => {
    setState((prev) => ({ ...prev, role }));
    setMenuOpen(false);
    showToast(
      role === 'rider'
        ? 'Rider view'
        : role === 'driver'
          ? 'Driver HUD'
          : 'Dispatch view',
      'neutral'
    );
  };

  const handleToggleTheme = () => {
    setState((prev) => {
      const next: ThemeMode = prev.theme === 'light' ? 'dark' : 'light';
      showToast(next === 'dark' ? 'Dark Mode on' : 'Light Mode on', 'neutral');
      return { ...prev, theme: next };
    });
  };

  const handleToggleAudio = () => {
    setState((prev) => {
      const next = !prev.audioEnabled;
      if (next) {
        playCue('board', true);
      }
      showToast(next ? 'Audio alerts on' : 'Audio alerts muted', 'neutral');
      return { ...prev, audioEnabled: next };
    });
  };

  // --- Rider Actions ---
  const handleBookSeat = (busId: string) => {
    const fare = economicsSummary.singleTripFare;
    setState((prev) => {
      const bus = prev.buses.find((b) => b.id === busId);
      const pickup = prev.stops.find((s) => s.id === prev.pickupStopId);
      const dest = DESTINATIONS.find((d) => d.id === prev.destinationId) ?? DESTINATIONS[0];
      if (!bus || !pickup) return prev;

      if (bus.boarded >= bus.capacity) {
        playCue('full', prev.audioEnabled);
        showToast(`${bus.plate} is FULL — pick next bus`, 'terracotta');
        return prev;
      }

      if (prev.walletBalance < fare) {
        showToast('Low pass wallet — tap Top Up ₦5,000', 'amber');
        return prev;
      }

      const code4 = generateFourDigitCode();
      const seatNumber = bus.boarded + 1;
      const qrToken = buildQrToken(code4, bus.plate, seatNumber);

      playCue('board', prev.audioEnabled);
      speakMessage(`Your code is ${code4.split('').join(' ')}. Seat ${seatNumber}.`, prev.audioEnabled);
      showToast(`Seat ${seatNumber} locked · Code: ${code4}`, 'teal');

      return {
        ...prev,
        walletBalance: prev.walletBalance - fare,
        stops: prev.stops.map((s) =>
          s.id === pickup.id ? { ...s, waitingRiders: s.waitingRiders + 1 } : s
        ),
        activePass: {
          id: `pass-${Date.now()}`,
          code4,
          qrToken,
          busId: bus.id,
          busPlate: bus.plate,
          busLabel: bus.label,
          pickupStopId: pickup.id,
          pickupStopName: prev.customPickupLabel || pickup.name,
          destinationName: prev.customDestinationLabel || dest.name,
          bay: pickup.bay,
          seatNumber,
          farePaid: fare,
          bookedAt: formatTimeNow(),
          boardingSecondsLeft: 60,
          status: 'locked',
        },
        events: appendEvent(
          prev.events,
          `Seat #${seatNumber} locked at ${prev.customPickupLabel || pickup.name} (Code ${code4})`,
          'confirm'
        ),
      };
    });
  };

  const handleCancelPass = () => {
    setState((prev) => {
      if (!prev.activePass) return prev;
      const pass = prev.activePass;
      showToast(`Refunded ${formatNaira(pass.farePaid)} to wallet`, 'amber');
      return {
        ...prev,
        walletBalance: prev.walletBalance + pass.farePaid,
        stops: prev.stops.map((s) =>
          s.id === pass.pickupStopId
            ? { ...s, waitingRiders: Math.max(0, s.waitingRiders - 1) }
            : s
        ),
        activePass: null,
        events: appendEvent(
          prev.events,
          `Cancelled code ${pass.code4} at ${pass.pickupStopName}`,
          'warn'
        ),
      };
    });
  };

  const handleTopUpWallet = (amount: number) => {
    setState((prev) => ({
      ...prev,
      walletBalance: prev.walletBalance + amount,
      events: appendEvent(prev.events, `Wallet topped up +${formatNaira(amount)}`, 'confirm'),
    }));
    showToast(`Added ${formatNaira(amount)} to pass wallet`, 'teal');
  };

  const handlePaystackTopUpSuccess = (params: {
    amount: number;
    email: string;
    reference: string;
    mode: 'sandbox' | 'test' | 'live';
    fallbackUsed?: boolean;
  }) => {
    const tx: WalletTopUpTx = {
      id: `top-${Date.now()}`,
      reference: params.reference,
      amount: params.amount,
      email: params.email,
      mode: params.mode,
      status: 'success',
      dateLabel: 'Today',
      time: formatTimeNow(),
    };
    setState((prev) => ({
      ...prev,
      walletBalance: prev.walletBalance + params.amount,
      riderEmail: params.email,
      walletTransactions: [tx, ...prev.walletTransactions].slice(0, 30),
      events: appendEvent(
        prev.events,
        `Paystack top-up +${formatNaira(params.amount)} (${params.reference})`,
        'confirm'
      ),
    }));
    playCue('board', state.audioEnabled);
    showToast(
      `Wallet credited +${formatNaira(params.amount)} · Ref ${params.reference.slice(0, 12)}`,
      'teal'
    );
  };

  const handleUpdateBusPayoutAccount = (busId: string, account: BusPayoutAccount) => {
    setState((prev) => {
      const target = prev.buses.find((b) => b.id === busId);
      if (!target) return prev;
      return {
        ...prev,
        buses: prev.buses.map((b) =>
          b.id === busId ? { ...b, payoutAccount: { ...account } } : b
        ),
        events: appendEvent(
          prev.events,
          `Payout for ${target.plate} set to ${account.recipientRole === 'owner' ? 'Car Owner' : 'Driver'} (${account.bankName})`,
          'info'
        ),
      };
    });
    showToast(
      `Saved ${account.recipientRole === 'owner' ? 'Car Owner' : 'Driver'} payout account`,
      'teal'
    );
  };

  const handleSavePaystackPublicKey = (key: string) => {
    saveStoredPaystackPublicKey(key);
    setState((prev) => ({
      ...prev,
      paystackPublicKey: key,
      events: appendEvent(
        prev.events,
        key
          ? key.startsWith('pk_live_')
            ? 'Paystack Live public key saved'
            : 'Paystack Test public key saved'
          : 'Switched Paystack to Sandbox Demo mode',
        'info'
      ),
    }));
    showToast(
      key
        ? key.startsWith('pk_live_')
          ? 'Paystack Live mode active'
          : 'Paystack Test mode active'
        : 'Sandbox Demo mode active',
      'teal'
    );
  };

  // --- Driver Actions ---
  const handleToggleOffline = () => {
    setState((prev) => {
      const nextOffline = !prev.offlineCached;
      const synced = !nextOffline && prev.pendingOfflineCount > 0;
      if (synced) {
        showToast(`Back online · ${prev.pendingOfflineCount} offline check-in(s) updated`, 'teal');
      } else {
        showToast(
          nextOffline ? 'Offline Cached mode on' : 'Live sync on',
          nextOffline ? 'amber' : 'neutral'
        );
      }
      return {
        ...prev,
        offlineCached: nextOffline,
        pendingOfflineCount: nextOffline ? prev.pendingOfflineCount : 0,
        lastSyncedAt: nextOffline ? prev.lastSyncedAt : formatTimeNow(),
        splitTransactions: nextOffline
          ? prev.splitTransactions
          : prev.splitTransactions.map((tx) =>
              tx.status === 'pending' ? { ...tx, status: 'settled' } : tx
            ),
        events: appendEvent(
          prev.events,
          nextOffline
            ? 'Driver switched to offline cached mode'
            : synced
              ? `Uploaded ${prev.pendingOfflineCount} offline check-in(s)`
              : 'Live connection restored',
          nextOffline ? 'warn' : 'confirm'
        ),
      };
    });
  };

  const handleBoardAtStop = (stopId: string, enteredCode?: string) => {
    setState((prev) => {
      const bus = prev.buses.find((b) => b.id === prev.activeDriverBusId) ?? prev.buses[0];
      const stop = prev.stops.find((s) => s.id === stopId);
      if (!stop) return prev;

      if (bus.boarded >= bus.capacity) {
        playCue('full', prev.audioEnabled);
        showToast(`FULL (${bus.capacity}/${bus.capacity}) — Express bypass active`, 'terracotta');
        return prev;
      }

      const codeMatched = Boolean(
        prev.activePass &&
          prev.activePass.status === 'locked' &&
          enteredCode &&
          enteredCode === prev.activePass.code4
      );
      const stopMatched = Boolean(
        !enteredCode &&
          prev.activePass &&
          prev.activePass.status === 'locked' &&
          prev.activePass.pickupStopId === stopId
      );
      const matchedPass = codeMatched || stopMatched;

      if (enteredCode && !codeMatched) {
        showToast(`Code ${enteredCode} not found — check rider pass`, 'amber');
        return prev;
      }

      const nextBoarded = bus.boarded + 1;
      const nowFull = nextBoarded >= bus.capacity;

      playCue(nowFull ? 'full' : 'board', prev.audioEnabled);
      if (nowFull) {
        showToast(`${bus.plate} FULL (18/18) — Skipping unbooked stops`, 'terracotta');
      } else if (matchedPass && prev.activePass) {
        showToast(`Code ${prev.activePass.code4} boarded at ${stop.name}`, 'teal');
      } else {
        showToast(`Boarded at ${stop.name} (${nextBoarded}/${bus.capacity})`, 'teal');
      }

      // Automated 5% Corridora / 95% Assigned Owner-or-Driver Split Settlement
      const settledFare =
        matchedPass && prev.activePass
          ? prev.activePass.farePaid
          : calculateEconomics(prev.economics, prev.buses.length).singleTripFare;
      const split = calculateSplitAmounts(settledFare);
      const splitRef = generatePaystackReference('SPL');
      const rideCode = matchedPass && prev.activePass ? prev.activePass.code4 : 'WALK';
      const routeLabel =
        matchedPass && prev.activePass
          ? `${prev.activePass.pickupStopName} → ${prev.activePass.destinationName}`
          : `${stop.name} → Central Area`;

      const splitTx: SplitSettlementTx = {
        id: `spl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        reference: splitRef,
        dateLabel: 'Today',
        time: formatTimeNow(),
        busId: bus.id,
        busPlate: bus.plate,
        riderRoute: routeLabel,
        code4: rideCode,
        grossFare: split.grossFare,
        platformPct: split.platformPct,
        recipientPct: split.recipientPct,
        platformCut: split.platformCut,
        recipientCut: split.recipientCut,
        recipientRole: bus.payoutAccount.recipientRole,
        recipientName: bus.payoutAccount.accountName,
        bankName: bus.payoutAccount.bankName,
        accountNumber: bus.payoutAccount.accountNumber,
        subaccountCode: bus.payoutAccount.subaccountCode,
        status: prev.offlineCached ? 'pending' : 'settled',
        paystackPayload: buildSubaccountSplitPayload({
          publicKey: prev.paystackPublicKey,
          email: prev.riderEmail,
          grossFareNgn: settledFare,
          reference: splitRef,
          busPlate: bus.plate,
          rideCode,
          payoutAccount: bus.payoutAccount,
        }),
      };

      const completedReceipt =
        matchedPass && prev.activePass
          ? {
              id: `ride-${Date.now()}`,
              dateLabel: 'Today',
              time: formatTimeNow(),
              pickupStopName: prev.activePass.pickupStopName,
              destinationName: prev.activePass.destinationName,
              bay: prev.activePass.bay,
              busPlate: prev.activePass.busPlate,
              seatNumber: prev.activePass.seatNumber,
              capacity: bus.capacity,
              code4: prev.activePass.code4,
              qrToken: prev.activePass.qrToken,
              farePaid: prev.activePass.farePaid,
              bonusPoints: prev.activePass.boardingSecondsLeft > 0 ? 15 : 10,
              onTime: prev.activePass.boardingSecondsLeft > 0,
              paymentLabel: 'Pass Wallet',
              paymentReference: splitRef,
            }
          : null;

      return {
        ...prev,
        platformWalletBalance: prev.platformWalletBalance + split.platformCut,
        splitTransactions: [splitTx, ...prev.splitTransactions].slice(0, 60),
        creditScore: matchedPass ? Math.min(1000, prev.creditScore + 15) : prev.creditScore,
        ridesCompleted: matchedPass ? prev.ridesCompleted + 1 : prev.ridesCompleted,
        pendingOfflineCount: prev.offlineCached
          ? prev.pendingOfflineCount + 1
          : prev.pendingOfflineCount,
        activePass: matchedPass ? null : prev.activePass,
        pastRides: completedReceipt ? [completedReceipt, ...prev.pastRides] : prev.pastRides,
        stops: prev.stops.map((s) =>
          s.id === stopId ? { ...s, waitingRiders: Math.max(0, s.waitingRiders - 1) } : s
        ),
        buses: prev.buses.map((b) =>
          b.id === bus.id
            ? {
                ...b,
                boarded: nextBoarded,
                status: nowFull ? 'full_express' : b.status,
                payoutAccount: {
                  ...b.payoutAccount,
                  walletBalance: b.payoutAccount.walletBalance + split.recipientCut,
                },
              }
            : b
        ),
        events: appendEvent(
          prev.events,
          nowFull
            ? `${bus.plate} FULL (18/18) at ${stop.name} · Split ${formatNaira(split.platformCut)}/${formatNaira(split.recipientCut)}`
            : matchedPass && prev.activePass
              ? `Code ${prev.activePass.code4} boarded · Split 5% (${formatNaira(split.platformCut)}) / 95% (${formatNaira(split.recipientCut)})`
              : `Boarded at ${stop.name} · Split 5% (${formatNaira(split.platformCut)}) / 95% (${formatNaira(split.recipientCut)})`,
          nowFull ? 'full' : 'confirm'
        ),
      };
    });
  };

  const handleUndoBoard = () => {
    setState((prev) => {
      const bus = prev.buses.find((b) => b.id === prev.activeDriverBusId) ?? prev.buses[0];
      if (bus.boarded <= 0) return prev;
      const nextBoarded = bus.boarded - 1;
      showToast(`${bus.plate}: ${nextBoarded}/${bus.capacity}`, 'amber');
      return {
        ...prev,
        buses: prev.buses.map((b) =>
          b.id === bus.id
            ? {
                ...b,
                boarded: nextBoarded,
                status: b.status === 'full_express' ? 'boarding' : b.status,
              }
            : b
        ),
      };
    });
  };

  const handleToggleTimer = () => {
    setState((prev) => {
      if (prev.driverTimerRunning) {
        return { ...prev, driverTimerRunning: false };
      }
      playCue('timer_start', prev.audioEnabled);
      return {
        ...prev,
        driverTimerSeconds:
          prev.driverTimerEnded || prev.driverTimerSeconds <= 0 ? 60 : prev.driverTimerSeconds,
        driverTimerRunning: true,
        driverTimerEnded: false,
      };
    });
  };

  const handleResetTimer = () => {
    setState((prev) => ({
      ...prev,
      driverTimerSeconds: 60,
      driverTimerRunning: false,
      driverTimerEnded: false,
    }));
  };

  const handleAdvanceToNextPingedStop = () => {
    setState((prev) => {
      const bus = prev.buses.find((b) => b.id === prev.activeDriverBusId) ?? prev.buses[0];
      const currentIdx = Math.round(bus.positionIndex);
      const isFull = bus.boarded >= bus.capacity;

      let targetStop = prev.stops[prev.stops.length - 1];
      if (!isFull) {
        const nextPing = prev.stops.slice(currentIdx + 1).find((s) => s.waitingRiders > 0);
        if (nextPing) targetStop = nextPing;
      }
      if (currentIdx >= prev.stops.length - 1) {
        targetStop = prev.stops[0];
      }

      playCue('depart', prev.audioEnabled);
      showToast(
        isFull
          ? `${bus.plate} Express → ${targetStop.name}`
          : `${bus.plate} → ${targetStop.name}`,
        'neutral'
      );

      return {
        ...prev,
        driverTimerRunning: false,
        driverTimerSeconds: 60,
        driverTimerEnded: false,
        buses: prev.buses.map((b) =>
          b.id === bus.id
            ? {
                ...b,
                positionIndex: targetStop.index,
                boarded: targetStop.index === 0 ? 2 : b.boarded,
                status:
                  targetStop.index === 0 ? 'boarding' : isFull ? 'full_express' : 'boarding',
              }
            : b
        ),
        events: appendEvent(
          prev.events,
          isFull
            ? `${bus.plate} skipped unbooked stops → ${targetStop.name}`
            : `${bus.plate} moved to ${targetStop.name}`,
          'info'
        ),
      };
    });
  };

  // --- Dispatch Actions ---
  const handleToggleSimulator = () => {
    setState((prev) => {
      const next = !prev.simulatorRunning;
      showToast(next ? 'Fleet simulator running' : 'Fleet simulator paused', 'neutral');
      return { ...prev, simulatorRunning: next };
    });
  };

  const handleResetSimulator = () => {
    setState((prev) => ({
      ...prev,
      stops: createInitialStops(),
      buses: createInitialBuses(),
      simulatorRunning: true,
      driverTimerRunning: false,
      driverTimerSeconds: 60,
      driverTimerEnded: false,
      events: appendEvent(prev.events, 'Fleet reset to staggered spacing', 'info'),
    }));
    showToast('Fleet reset to 5–15 min spacing', 'neutral');
  };

  const handleSimulateRushHourFill = () => {
    setState((prev) => {
      const bus1 = prev.buses.find((b) => b.id === 'bus-1');
      const alreadyFull = Boolean(bus1 && bus1.boarded >= bus1.capacity);
      if (alreadyFull) {
        showToast('Bus #101 (ABJ-482-KR) reopened at 15/18', 'teal');
        return {
          ...prev,
          buses: prev.buses.map((b) =>
            b.id === 'bus-1' ? { ...b, boarded: 15, status: 'moving' } : b
          ),
          events: appendEvent(
            prev.events,
            'Bus #101 (ABJ-482-KR) reset to 15/18 seats',
            'confirm'
          ),
        };
      }
      playCue('full', prev.audioEnabled);
      showToast('Bus #101 (ABJ-482-KR) is now FULL — Bus #102 offered', 'terracotta');
      return {
        ...prev,
        buses: prev.buses.map((b) =>
          b.id === 'bus-1' ? { ...b, boarded: b.capacity, status: 'full_express' } : b
        ),
        events: appendEvent(
          prev.events,
          'Rush hour fill: Bus #101 (ABJ-482-KR) FULL 18/18',
          'full'
        ),
      };
    });
  };

  const handleToggleBusHold = (busId: string) => {
    setState((prev) => {
      const target = prev.buses.find((b) => b.id === busId);
      if (!target) return prev;
      const willHold = target.status !== 'held';
      showToast(
        willHold ? `${target.plate} held` : `${target.plate} resumed`,
        willHold ? 'amber' : 'teal'
      );
      return {
        ...prev,
        buses: prev.buses.map((b) =>
          b.id === busId
            ? {
                ...b,
                status: willHold
                  ? 'held'
                  : b.boarded >= b.capacity
                    ? 'full_express'
                    : 'moving',
              }
            : b
        ),
      };
    });
  };

  const handleUpdatePetrolPrice = (price: number) => {
    if (!Number.isFinite(price) || price <= 0) return;
    const clamped = Math.round(Math.min(MAX_PETROL_PRICE, Math.max(MIN_PETROL_PRICE, price)));
    setState((prev) => ({
      ...prev,
      economics: { ...prev.economics, petrolPricePerLiter: clamped },
    }));
  };

  const handleChangeFuelType = (fuelType: FuelType) => {
    setState((prev) => ({
      ...prev,
      economics: { ...prev.economics, fuelType },
      events: appendEvent(
        prev.events,
        fuelType === 'cng' ? 'Switched pricing model to CNG (-40%)' : 'Switched to Petrol',
        fuelType === 'cng' ? 'confirm' : 'warn'
      ),
    }));
    showToast(fuelType === 'cng' ? 'CNG savings (-40%) active' : 'Petrol pricing active', 'teal');
  };

  const isRider = state.role === 'rider';

  const appContent = (
    <div
      className={`w-full bg-canvas text-ink flex flex-col transition-colors duration-200 ${
        isRider ? 'h-[100dvh] overflow-hidden relative' : 'min-h-screen'
      }`}
    >
      {quotaExceeded && !quotaDismissed && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs sticky top-0 z-50 flex items-center justify-center gap-3">
          <span className="text-center">
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setQuotaDismissed(true)}
            aria-label="Dismiss notice"
            className="shrink-0 p-1 rounded text-amber-900 hover:bg-amber-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Single Minimal Header — Floating frosted on Commuter Map, clean hairline bar on Driver/Dispatch */}
      <header
        className={
          isRider
            ? 'fixed top-0 left-0 right-0 z-40 px-4 pt-3.5 pb-2 flex items-center justify-between gap-3 pointer-events-none'
            : 'sticky top-0 z-40 w-full bg-canvas/90 backdrop-blur-xl border-b border-hairline'
        }
      >
        <div
          className={
            isRider
              ? 'w-full flex items-center justify-between gap-3'
              : 'w-full max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3'
          }
        >
          <span
            className={`text-[18px] font-semibold tracking-[-0.03em] text-ink whitespace-nowrap pointer-events-auto ${
              isRider
                ? 'px-3.5 py-2 rounded-full bg-card-glass backdrop-blur-xl border border-hairline leading-none'
                : ''
            }`}
          >
            Corridora
          </span>

          <div className="flex items-center gap-2 shrink-0 pointer-events-auto">
            {isRider ? (
              <button
                type="button"
                onClick={() => setTopUpOpen(true)}
                aria-label="Top up wallet balance"
                className="h-10 px-3.5 rounded-full bg-card-glass backdrop-blur-xl border border-hairline text-ink text-[13px] font-semibold tracking-[-0.01em] inline-flex items-center tabular-nums whitespace-nowrap hover:bg-card transition-colors cursor-pointer"
              >
                {formatNaira(state.walletBalance)}
              </button>
            ) : (
              <span className="text-[12px] font-medium text-muted px-2 hidden sm:inline">
                {state.role === 'driver' ? 'Driver HUD' : 'Dispatch'}
              </span>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              className={`w-10 h-10 rounded-full inline-flex items-center justify-center text-ink transition-colors cursor-pointer ${
                isRider
                  ? 'bg-card-glass backdrop-blur-xl border border-hairline hover:bg-card'
                  : 'bg-subtle hover:bg-ink/10'
              }`}
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Floating Frosted Toast */}
      {toast && (
        <div className="fixed top-[68px] left-1/2 -translate-x-1/2 z-[60] px-4 max-w-[calc(100vw-2rem)] pointer-events-none flex justify-center">
          <div className="pointer-events-auto">
            <ToastBanner notice={toast} onDismiss={() => setToast(null)} />
          </div>
        </div>
      )}

      {/* Main Screen */}
      <main
        className={
          isRider
            ? 'flex-1 w-full h-full'
            : 'flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col'
        }
      >
        {state.role === 'rider' && (
          <RiderView
            stops={state.stops}
            buses={state.buses}
            theme={activeTheme}
            audioEnabled={state.audioEnabled}
            pickupStopId={state.pickupStopId}
            destinationId={state.destinationId}
            customPickupLabel={state.customPickupLabel}
            customDestinationLabel={state.customDestinationLabel}
            userLocation={state.userLocation}
            walletBalance={state.walletBalance}
            creditScore={state.creditScore}
            ridesCompleted={state.ridesCompleted}
            singleTripFare={economicsSummary.singleTripFare}
            weeklyPassPrice={economicsSummary.weeklyPassPrice}
            activePass={state.activePass}
            pastRides={state.pastRides}
            receiptsOpen={receiptsOpen}
            onSetReceiptsOpen={setReceiptsOpen}
            onChangePickup={(stopId, options) =>
              setState((prev) => ({
                ...prev,
                pickupStopId: stopId,
                customPickupLabel:
                  options && 'customLabel' in options ? options.customLabel : prev.customPickupLabel,
                userLocation:
                  options && 'userLocation' in options ? options.userLocation : prev.userLocation,
              }))
            }
            onChangeDestination={(destId, customLabel) =>
              setState((prev) => ({
                ...prev,
                destinationId: destId,
                customDestinationLabel: customLabel === undefined ? null : customLabel,
              }))
            }
            onBookSeat={handleBookSeat}
            onCancelPass={handleCancelPass}
            onOpenTopUp={() => setTopUpOpen(true)}
            onNotify={showToast}
          />
        )}

        {state.role === 'driver' && (
          <DriverView
            buses={state.buses}
            activeBus={activeDriverBus}
            stops={state.stops}
            activePass={state.activePass}
            offlineCached={state.offlineCached}
            pendingOfflineCount={state.pendingOfflineCount}
            lastSyncedAt={state.lastSyncedAt}
            timerSeconds={state.driverTimerSeconds}
            timerRunning={state.driverTimerRunning}
            timerEnded={state.driverTimerEnded}
            events={state.events}
            splitTransactions={state.splitTransactions}
            onSelectBus={(busId) =>
              setState((prev) => ({ ...prev, activeDriverBusId: busId }))
            }
            onToggleOffline={handleToggleOffline}
            onBoardAtStop={handleBoardAtStop}
            onUndoBoard={handleUndoBoard}
            onToggleTimer={handleToggleTimer}
            onResetTimer={handleResetTimer}
            onAdvanceToNextPingedStop={handleAdvanceToNextPingedStop}
            onUpdatePayoutAccount={handleUpdateBusPayoutAccount}
          />
        )}

        {state.role === 'dispatch' && (
          <DispatchView
            stops={state.stops}
            buses={state.buses}
            theme={activeTheme}
            simulatorRunning={state.simulatorRunning}
            economics={state.economics}
            paystackPublicKey={state.paystackPublicKey}
            platformWalletBalance={state.platformWalletBalance}
            splitTransactions={state.splitTransactions}
            onToggleSimulator={handleToggleSimulator}
            onResetSimulator={handleResetSimulator}
            onSimulateRushHourFill={handleSimulateRushHourFill}
            onToggleBusHold={handleToggleBusHold}
            onUpdatePetrolPrice={handleUpdatePetrolPrice}
            onChangeFuelType={handleChangeFuelType}
            onSavePaystackPublicKey={handleSavePaystackPublicKey}
            onUpdatePayoutAccount={handleUpdateBusPayoutAccount}
          />
        )}
      </main>

      {/* Clean Apple-Style Menu Sheet (Role Switcher + Past Rides + Preferences) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
          onClick={() => setMenuOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Corridora menu"
            className="animate-sheet-enter w-full max-w-xs h-full bg-card/95 backdrop-blur-xl border-l border-hairline p-5 flex flex-col gap-6 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-hairline">
              <span className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
                Corridora
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="w-9 h-9 rounded-full bg-subtle text-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Role Switcher */}
            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-tertiary px-2 pb-1">
                Workspace
              </span>
              <div className="flex flex-col divide-y divide-hairline">
                {ROLE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = state.role === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectRole(opt.id)}
                      className="min-h-[56px] px-2 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-subtle rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-accent' : 'text-muted'}`}
                        />
                        <div className="min-w-0">
                          <p className="text-[15px] font-medium text-ink leading-tight">
                            {opt.id === 'rider'
                              ? 'Commuter'
                              : opt.id === 'driver'
                                ? 'Driver HUD'
                                : 'Dispatch'}
                          </p>
                          <p className="text-[12px] text-tertiary truncate mt-0.5">{opt.desc}</p>
                        </div>
                      </div>
                      {active && (
                        <span className="w-2 h-2 rounded-full bg-cyan-accent shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Past Rides Shortcut */}
            <div className="flex flex-col gap-1 pt-4 border-t border-hairline">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setState((prev) => ({ ...prev, role: 'rider' }));
                  setReceiptsOpen(true);
                }}
                className="min-h-[48px] px-2 flex items-center justify-between text-[15px] font-medium text-ink hover:bg-subtle rounded-lg transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-3">
                  <ReceiptText className="w-4 h-4 text-muted" />
                  <span>Past Rides & Receipts</span>
                </span>
                <span className="text-[12px] text-tertiary tabular-nums">
                  {state.pastRides.length}
                </span>
              </button>
            </div>

            {/* Display & Audio Controls */}
            <div className="flex flex-col gap-1 pt-4 border-t border-hairline divide-y divide-hairline">
              <button
                type="button"
                onClick={handleToggleTheme}
                className="min-h-[48px] px-2 flex items-center justify-between text-[14px] font-medium text-ink hover:bg-subtle transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-3">
                  {activeTheme === 'dark' ? (
                    <Moon className="w-4 h-4 text-muted" />
                  ) : (
                    <Sun className="w-4 h-4 text-muted" />
                  )}
                  <span>Appearance</span>
                </span>
                <span className="text-[13px] text-muted">
                  {activeTheme === 'dark' ? 'Dark' : 'Light'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleAudio}
                className="min-h-[48px] px-2 flex items-center justify-between text-[14px] font-medium text-ink hover:bg-subtle transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-3">
                  {state.audioEnabled ? (
                    <Volume2 className="w-4 h-4 text-muted" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-muted" />
                  )}
                  <span>Audio alerts</span>
                </span>
                <span className="text-[13px] text-muted">
                  {state.audioEnabled ? 'On' : 'Off'}
                </span>
              </button>
            </div>

            {/* Wallet Section */}
            <div className="mt-auto pt-4 border-t border-hairline flex flex-col gap-3">
              <div className="flex items-center justify-between text-[14px] px-1">
                <span className="text-muted">Wallet balance</span>
                <strong className="font-semibold tracking-[-0.01em] text-ink tabular-nums">
                  {formatNaira(state.walletBalance)}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setTopUpOpen(true);
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-cta text-cta-fg text-[14px] font-semibold hover:opacity-92 transition-opacity cursor-pointer"
              >
                Top Up Wallet
              </button>
              <button
                type="button"
                onClick={() => handleTopUpWallet(5000)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-subtle text-muted hover:text-ink text-[12px] font-medium transition-colors tabular-nums cursor-pointer"
              >
                Add ₦5,000 demo credit
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Rider Paystack Wallet Top-Up Bottom Sheet */}
      <WalletTopUpModal
        open={topUpOpen}
        walletBalance={state.walletBalance}
        defaultEmail={state.riderEmail}
        paystackPublicKey={state.paystackPublicKey}
        transactions={state.walletTransactions}
        onClose={() => setTopUpOpen(false)}
        onSuccess={handlePaystackTopUpSuccess}
      />
    </div>
  );

  if (googleMapsApiKey) {
    return (
      <APIProvider
        apiKey={googleMapsApiKey}
        language="en"
        region="NG"
        libraries={['marker', 'maps3d']}
      >
        {appContent}
      </APIProvider>
    );
  }

  return appContent;
}
