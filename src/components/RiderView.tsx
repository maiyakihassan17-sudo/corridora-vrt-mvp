import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  Loader2,
  LocateFixed,
  MapPin,
  ReceiptText,
  Search,
  Share2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  BoardingPass,
  CorridorBus,
  CorridorStop,
  DestinationOption,
  PastRideReceipt,
  ThemeMode,
} from '../types';
import { DESTINATIONS, findNearestStop, matchBusesForStop } from '../corridorData';
import { formatNaira } from '../lib/economics';
import { speakMessage } from '../lib/audio';
import { copyTextToClipboard } from '../lib/clipboard';
import { CorridorMap } from './CorridorMap';
import { QrCodeSvg } from './QrCodeSvg';

interface RiderViewProps {
  stops: CorridorStop[];
  buses: CorridorBus[];
  theme: ThemeMode;
  audioEnabled: boolean;
  pickupStopId: string;
  destinationId: string;
  customPickupLabel?: string | null;
  customDestinationLabel?: string | null;
  userLocation?: { lat: number; lng: number; label?: string } | null;
  walletBalance: number;
  creditScore?: number;
  ridesCompleted?: number;
  singleTripFare: number;
  weeklyPassPrice: number;
  activePass: BoardingPass | null;
  pastRides: PastRideReceipt[];
  receiptsOpen: boolean;
  onSetReceiptsOpen: (open: boolean) => void;
  onChangePickup: (
    stopId: string,
    options?: {
      customLabel?: string | null;
      userLocation?: { lat: number; lng: number; label?: string } | null;
    }
  ) => void;
  onChangeDestination: (destinationId: string, customLabel?: string | null) => void;
  onBookSeat: (busId: string) => void;
  onCancelPass: () => void;
  onOpenTopUp: () => void;
  onNotify: (message: string, tone?: 'teal' | 'amber' | 'terracotta' | 'neutral') => void;
}

function formatSpokenCode(code: string): string {
  return code.split('').join(' ');
}

export function RiderView({
  stops,
  buses,
  theme,
  audioEnabled,
  pickupStopId,
  destinationId,
  customPickupLabel,
  customDestinationLabel,
  userLocation,
  walletBalance,
  creditScore = 760,
  ridesCompleted = 14,
  singleTripFare,
  weeklyPassPrice,
  activePass,
  pastRides,
  receiptsOpen,
  onSetReceiptsOpen,
  onChangePickup,
  onChangeDestination,
  onBookSeat,
  onCancelPass,
  onOpenTopUp,
  onNotify,
}: RiderViewProps) {
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [pickupSheetOpen, setPickupSheetOpen] = useState(false);
  const [destSheetOpen, setDestSheetOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<PastRideReceipt | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [pickupQuery, setPickupQuery] = useState('');
  const [destQuery, setDestQuery] = useState('');
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const dragStartYRef = useRef<number | null>(null);

  const totalBonusPoints = useMemo(
    () => pastRides.reduce((sum, r) => sum + r.bonusPoints, 0),
    [pastRides]
  );
  const totalSpent = useMemo(
    () => pastRides.reduce((sum, r) => sum + r.farePaid, 0),
    [pastRides]
  );
  const onTimeCount = useMemo(
    () => pastRides.filter((r) => r.onTime).length,
    [pastRides]
  );

  // Close any open modal/sheet with Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPickupSheetOpen(false);
      setDestSheetOpen(false);
      setShareSheetOpen(false);
      setQrModalOpen(false);
      setSelectedReceipt(null);
      onSetReceiptsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSetReceiptsOpen]);

  const pickupStop = stops.find((s) => s.id === pickupStopId) ?? stops[5] ?? stops[0];
  const destination: DestinationOption =
    DESTINATIONS.find((d) => d.id === destinationId) ?? DESTINATIONS[0];

  const displayedPickupName = customPickupLabel || pickupStop.name;
  const displayedDestName = customDestinationLabel || destination.name;

  const filteredStops = useMemo(() => {
    const q = pickupQuery.trim().toLowerCase();
    if (!q) return stops;
    return stops.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.area.toLowerCase().includes(q) ||
        s.shortCode.toLowerCase().includes(q)
    );
  }, [stops, pickupQuery]);

  const filteredDestinations = useMemo(() => {
    const q = destQuery.trim().toLowerCase();
    if (!q) return DESTINATIONS;
    return DESTINATIONS.filter(
      (d) => d.name.toLowerCase().includes(q) || d.area.toLowerCase().includes(q)
    );
  }, [destQuery]);

  const handleUseCurrentLocation = () => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      const msg = 'Location is not available on this device. Type your pickup below.';
      setGeoError(msg);
      setPickupSheetOpen(true);
      onNotify('Location unavailable — enter manually', 'amber');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const { stop, distanceKm } = findNearestStop(stops, latitude, longitude);
        const distText =
          distanceKm < 1
            ? `${Math.round(distanceKm * 1000)} m away`
            : `${distanceKm.toFixed(distanceKm < 10 ? 1 : 0)} km away`;

        setLocating(false);
        setSelectedBusId(null);
        setPickupSheetOpen(false);
        setPickupQuery('');

        if (distanceKm <= 40) {
          onChangePickup(stop.id, {
            customLabel: `Current location · near ${stop.name}`,
            userLocation: { lat: latitude, lng: longitude, label: 'You' },
          });
          onNotify(`Located near ${stop.name} (${distText})`, 'teal');
        } else {
          onChangePickup(stop.id, {
            customLabel: `GPS (${latitude.toFixed(2)}, ${longitude.toFixed(2)}) · ${stop.name}`,
            userLocation: { lat: latitude, lng: longitude, label: 'You' },
          });
          onNotify(`Matched nearest stop: ${stop.name} (${distText})`, 'neutral');
        }
      },
      (err) => {
        setLocating(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission blocked. Type your pickup stop or address below.'
            : 'Could not get your GPS location. Type your pickup stop below.';
        setGeoError(msg);
        setPickupSheetOpen(true);
        onNotify('Enter your pickup stop manually', 'amber');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
    );
  };

  const { ordered, nearest, nearestWithSeat } = useMemo(
    () => matchBusesForStop(buses, pickupStop.index),
    [buses, pickupStop.index]
  );

  const primaryMatch = useMemo(() => {
    if (selectedBusId) {
      const manual = ordered.find((m) => m.bus.id === selectedBusId);
      if (manual && !manual.isFull) return manual;
    }
    return nearestWithSeat ?? nearest;
  }, [ordered, selectedBusId, nearestWithSeat, nearest]);

  const nearestIsFull = Boolean(nearest && nearest.isFull);
  const overflowReplacement =
    nearestIsFull && nearestWithSeat && nearestWithSeat.bus.id !== nearest?.bus.id
      ? nearestWithSeat
      : null;

  const activePassBus = activePass
    ? buses.find((b) => b.id === activePass.busId) ?? null
    : null;
  const activePassEta = activePass
    ? ordered.find((m) => m.bus.id === activePass.busId)?.etaMinutes ?? 4
    : 0;

  const needsTopUp = walletBalance < singleTripFare;

  const shareText = activePass
    ? `I'm riding Corridora bus ${activePass.busPlate} (Seat ${activePass.seatNumber}). Pickup: ${activePass.pickupStopName} (${activePass.bay}) → ${activePass.destinationName}. Boarding code: ${activePass.code4}.`
    : '';

  const handleCopyShare = async () => {
    const ok = await copyTextToClipboard(shareText);
    if (ok) {
      setCopiedShare(true);
      onNotify('Trip details copied', 'teal');
      window.setTimeout(() => setCopiedShare(false), 2000);
    } else {
      onNotify('Copy unavailable — select text above', 'amber');
    }
  };

  const handleReadEta = () => {
    if (!primaryMatch) return;
    const msg =
      primaryMatch.etaMinutes === 0
        ? `Bus ${primaryMatch.bus.plate.replace(/-/g, ' ')} has arrived at ${pickupStop.name}.`
        : `Bus arriving at ${pickupStop.name} in ${primaryMatch.etaMinutes} minutes.`;
    speakMessage(msg, true);
    onNotify(
      primaryMatch.etaMinutes === 0
        ? `Arrived at ${pickupStop.name}`
        : `${primaryMatch.etaMinutes} min away`,
      'neutral'
    );
  };

  const handleReadCode = () => {
    if (!activePass) return;
    const msg = `Your code is ${formatSpokenCode(activePass.code4)}. Seat ${activePass.seatNumber} on plate ${activePass.busPlate.replace(/-/g, ' ')}.`;
    speakMessage(msg, true);
    onNotify(`Code: ${activePass.code4}`, 'teal');
  };

  const handleCopyReceipt = async (receipt: PastRideReceipt) => {
    const text = `Corridora Ride Receipt\n${receipt.dateLabel} · ${receipt.time}\nRoute: ${receipt.pickupStopName} (${receipt.bay}) → ${receipt.destinationName}\nBus: ${receipt.busPlate} · Seat ${receipt.seatNumber}/${receipt.capacity}\nBoarding Code: ${receipt.code4}\nFare Paid: ${formatNaira(receipt.farePaid)} (${receipt.paymentLabel})\nPunctuality Bonus: +${receipt.bonusPoints} pts (${receipt.onTime ? 'On time' : 'Standard'})`;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedReceipt(true);
      onNotify('Receipt copied', 'teal');
      window.setTimeout(() => setCopiedReceipt(false), 2000);
    } else {
      onNotify('Copy unavailable', 'amber');
    }
  };

  const handleSheetPointerDown = (e: React.PointerEvent) => {
    dragStartYRef.current = e.clientY;
  };

  const handleSheetPointerUp = (e: React.PointerEvent) => {
    if (dragStartYRef.current === null) return;
    const delta = dragStartYRef.current - e.clientY;
    dragStartYRef.current = null;
    if (delta > 28) {
      setSheetExpanded(true);
    } else if (delta < -28) {
      setSheetExpanded(false);
    } else {
      setSheetExpanded((v) => !v);
    }
  };

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-canvas">
      {/* Full-Bleed Live 3D Google Map Layer */}
      <div className="absolute inset-0 z-0">
        <CorridorMap
          stops={stops}
          buses={buses}
          theme={theme}
          pickupStopId={pickupStop.id}
          destinationStopId={destination.stopId}
          userLocation={userLocation}
          fillViewport
          onSelectStop={(id) => {
            const picked = stops.find((s) => s.id === id);
            onChangePickup(id, { customLabel: null });
            setSelectedBusId(null);
            if (picked) onNotify(`Pickup set to ${picked.name}`, 'neutral');
          }}
          onSelectBus={(busId) => {
            const target = ordered.find((m) => m.bus.id === busId);
            if (!target) return;
            if (target.isFull) {
              onNotify(`${target.bus.plate} is full — pick next bus`, 'terracotta');
              return;
            }
            setSelectedBusId(busId);
            onNotify(`Selected ${target.bus.label} (${target.seatsOpen} open)`, 'teal');
          }}
        />
      </div>

      {/* Apple Maps-style Floating Bottom Sheet (2-Tap Booking OR Active Pass) */}
      <section
        aria-label={activePass ? 'Your Boarding Pass' : 'Book your ride'}
        className="fixed bottom-0 left-0 right-0 z-30 sm:bottom-5 sm:left-5 sm:right-auto sm:w-[400px] rounded-t-3xl sm:rounded-3xl bg-card-glass backdrop-blur-xl border-t sm:border border-hairline flex flex-col max-h-[78dvh]"
      >
        {/* Crisp Grab Handle */}
        <button
          type="button"
          onPointerDown={handleSheetPointerDown}
          onPointerUp={handleSheetPointerUp}
          aria-label={sheetExpanded ? 'Collapse trip sheet' : 'Expand trip sheet'}
          className="w-full pt-2.5 pb-1.5 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
        >
          <span className="w-9 h-1 rounded-full bg-ink/20" aria-hidden="true" />
        </button>

        <div className="px-5 pb-5 pt-1 flex flex-col gap-3.5 overflow-y-auto">
          {activePass ? (
            /* Active Boarding Pass Inside Sheet */
            <>
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-hairline">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-teal shrink-0" aria-hidden="true" />
                    <p className="text-[14px] font-semibold tracking-[-0.01em] text-ink">
                      Seat locked · {activePassEta === 0 ? 'Arrived' : `${activePassEta} min`}
                    </p>
                  </div>
                  <p className="text-[12px] text-muted mt-0.5 truncate">
                    {activePass.pickupStopName} → {activePass.destinationName}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="block text-[11px] text-tertiary">Board in</span>
                  <span
                    className={`text-[24px] leading-none font-semibold tracking-[-0.02em] tabular-nums ${
                      activePass.boardingSecondsLeft <= 15 ? 'text-terracotta' : 'text-ink'
                    }`}
                  >
                    {String(activePass.boardingSecondsLeft).padStart(2, '0')}s
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="block text-[12px] text-muted">Boarding code</span>
                  <p className="text-[42px] leading-none font-semibold tracking-[0.06em] text-ink tabular-nums mt-1">
                    {activePass.code4}
                  </p>
                  <p className="text-[13px] text-muted mt-2 tabular-nums">
                    {activePass.busPlate} · Seat {activePass.seatNumber}/{activePassBus?.capacity ?? 18} · {activePass.bay}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  aria-label="Enlarge offline QR boarding pass"
                  className="rounded-xl overflow-hidden shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                >
                  <QrCodeSvg value={activePass.qrToken} size={84} />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-hairline">
                <button
                  type="button"
                  onClick={handleReadCode}
                  className="min-h-[44px] px-2 rounded-xl bg-subtle text-ink text-[13px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-ink/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="w-4 h-4 text-muted shrink-0" />
                  <span>Speak</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShareSheetOpen(true)}
                  className="min-h-[44px] px-2 rounded-xl bg-cta text-cta-fg text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-92 transition-opacity cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>Share</span>
                </button>

                <button
                  type="button"
                  onClick={onCancelPass}
                  className="min-h-[44px] px-2 rounded-xl bg-subtle text-muted hover:text-terracotta text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            /* 2-Tap Commuter Booking Flow (Zero Nested Borders) */
            <>
              {/* Route Inputs (separated by hairline divider only) */}
              <div className="flex flex-col">
                <button
                  type="button"
                  onClick={() => {
                    setDestQuery('');
                    setDestSheetOpen(true);
                  }}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left group cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-sm bg-ink shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium text-tertiary leading-none">
                        Where to?
                      </span>
                      <span className="block text-[17px] font-semibold tracking-[-0.02em] text-ink truncate mt-1">
                        {displayedDestName}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-tertiary group-hover:text-ink transition-colors shrink-0" />
                </button>

                <div className="border-t border-hairline" />

                <div className="w-full py-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPickupQuery('');
                      setGeoError(null);
                      setPickupSheetOpen(true);
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-accent shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium text-tertiary leading-none">
                        Pickup
                      </span>
                      <span className="block text-[14px] font-medium text-ink truncate mt-1">
                        {displayedPickupName}{' '}
                        <span className="text-tertiary font-normal">· {pickupStop.bay}</span>
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={handleUseCurrentLocation}
                    disabled={locating}
                    aria-label="Use my current location"
                    title="Use my current location"
                    className="w-9 h-9 rounded-full bg-subtle text-muted hover:text-ink inline-flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {locating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LocateFixed className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Overflow Alert (Calm flat inline notice when Wave #1 is 18/18 FULL) */}
              {nearestIsFull && nearest && (
                <div
                  role="status"
                  className="pt-3 border-t border-hairline flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-ink flex items-center gap-1.5 tabular-nums">
                      <span className="w-2 h-2 rounded-full bg-terracotta shrink-0" aria-hidden="true" />
                      {nearest.bus.label} full ({nearest.bus.boarded}/{nearest.bus.capacity})
                    </p>
                    <p className="text-[12px] text-muted mt-0.5 tabular-nums">
                      {overflowReplacement
                        ? `${overflowReplacement.bus.label} next · ${Math.max(12, overflowReplacement.etaMinutes)}–${Math.max(18, overflowReplacement.etaMinutes + 6)} min`
                        : 'Express bypass active'}
                    </p>
                  </div>
                  {overflowReplacement && (
                    <button
                      type="button"
                      onClick={() => {
                        if (needsTopUp) {
                          onOpenTopUp();
                          return;
                        }
                        setSelectedBusId(overflowReplacement.bus.id);
                        onBookSeat(overflowReplacement.bus.id);
                      }}
                      className="min-h-[38px] px-3 rounded-full bg-amber-tint text-amber-tone text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      Reserve {overflowReplacement.bus.label}
                    </button>
                  )}
                </div>
              )}

              {/* Nearest Live Bus Summary */}
              {primaryMatch && (
                <div className="pt-3 border-t border-hairline flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            primaryMatch.isFull ? 'bg-terracotta' : 'bg-teal'
                          }`}
                          aria-hidden="true"
                        />
                        <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink tabular-nums truncate">
                          {primaryMatch.bus.label} · {primaryMatch.bus.plate}
                        </p>
                      </div>
                      <p className="text-[13px] text-muted mt-0.5 tabular-nums">
                        {primaryMatch.isFull
                          ? 'Express bypass — no seats left'
                          : `${primaryMatch.seatsOpen} of ${primaryMatch.bus.capacity} seats open`}
                        {' · '}
                        {primaryMatch.etaMinutes === 0 ? 'Arrived' : `${primaryMatch.etaMinutes} min`}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-[20px] font-semibold tracking-[-0.02em] text-ink tabular-nums leading-none">
                        {formatNaira(singleTripFare)}
                      </p>
                      <button
                        type="button"
                        onClick={handleReadEta}
                        aria-label="Read arrival time aloud"
                        className="mt-1 text-[11px] font-medium text-tertiary hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Volume2 className={`w-3 h-3 ${audioEnabled ? 'text-muted' : ''}`} />
                        <span>ETA</span>
                      </button>
                    </div>
                  </div>

                  {/* Single High-Contrast Flat Primary Action Button */}
                  <button
                    type="button"
                    disabled={primaryMatch.isFull && !overflowReplacement}
                    onClick={() => {
                      if (primaryMatch.isFull) {
                        if (overflowReplacement) {
                          setSelectedBusId(overflowReplacement.bus.id);
                          onNotify(`Switched to ${overflowReplacement.bus.plate}`, 'teal');
                        }
                        return;
                      }
                      if (needsTopUp) {
                        onOpenTopUp();
                        return;
                      }
                      onBookSeat(primaryMatch.bus.id);
                    }}
                    className="w-full min-h-[52px] px-5 rounded-2xl bg-cta text-cta-fg text-[15px] font-semibold tracking-[-0.01em] inline-flex items-center justify-center hover:opacity-92 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer tabular-nums"
                  >
                    {primaryMatch.isFull
                      ? overflowReplacement
                        ? `Reserve Next Bus · ${formatNaira(singleTripFare)}`
                        : 'Bus Full — Wait for Next Wave'
                      : needsTopUp
                        ? 'Top Up Wallet to Lock Seat'
                        : `Lock Seat · ${formatNaira(singleTripFare)}`}
                  </button>
                </div>
              )}

              {/* Quiet Metadata Footer (plus extra detail when expanded) */}
              <div className="pt-2.5 border-t border-hairline flex items-center justify-between gap-2 text-[12px] text-tertiary tabular-nums">
                <span>
                  Score {creditScore}/1000 · {ridesCompleted} rides
                </span>
                <button
                  type="button"
                  onClick={() => onSetReceiptsOpen(true)}
                  className="text-muted hover:text-ink font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>Past rides</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {sheetExpanded && (
                <div className="pt-3 border-t border-hairline flex flex-col gap-2 text-[13px]">
                  <div className="flex items-center justify-between">
                    <span className="text-muted">5-day commuter pass (10 rides)</span>
                    <span className="font-semibold text-ink tabular-nums">
                      {formatNaira(weeklyPassPrice)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Available buses on route</span>
                    <span className="font-medium text-ink tabular-nums">{buses.length} active</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Credit progress</span>
                    <span className="font-medium text-teal tabular-nums">+15 pts / on-time</span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Past Rides & Receipts Modal Sheet */}
      {receiptsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-6"
          onClick={() => onSetReceiptsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Past Rides and Receipts"
            className="animate-sheet-enter w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-card/95 backdrop-blur-xl border-t sm:border border-hairline overflow-hidden max-h-[86dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden pt-3 pb-1 flex justify-center">
              <span className="w-9 h-1 rounded-full bg-ink/20" aria-hidden="true" />
            </div>

            <div className="px-5 pt-3 pb-4 border-b border-hairline flex items-center justify-between">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
                Past Rides
              </h2>
              <button
                type="button"
                onClick={() => onSetReceiptsOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-subtle text-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Clean Fintech Summary Strip */}
            <div className="px-5 py-4 border-b border-hairline grid grid-cols-3 divide-x divide-hairline">
              <div className="pr-3">
                <span className="block text-[11px] text-tertiary">Rides</span>
                <p className="text-[20px] font-semibold tracking-[-0.02em] text-ink tabular-nums mt-0.5">
                  {pastRides.length}
                </p>
                <span className="text-[11px] text-muted tabular-nums">{onTimeCount} on time</span>
              </div>
              <div className="px-3">
                <span className="block text-[11px] text-tertiary">Bonus</span>
                <p className="text-[20px] font-semibold tracking-[-0.02em] text-teal tabular-nums mt-0.5">
                  +{totalBonusPoints}
                </p>
                <span className="text-[11px] text-muted">points</span>
              </div>
              <div className="pl-3">
                <span className="block text-[11px] text-tertiary">Spent</span>
                <p className="text-[20px] font-semibold tracking-[-0.02em] text-ink tabular-nums mt-0.5 truncate">
                  {formatNaira(totalSpent)}
                </p>
                <span className="text-[11px] text-muted">wallet</span>
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-hairline">
              {pastRides.length === 0 ? (
                <div className="px-5 py-12 text-center flex flex-col items-center gap-2">
                  <ReceiptText className="w-6 h-6 text-tertiary" />
                  <p className="text-[14px] font-medium text-ink">No past rides yet</p>
                  <p className="text-[13px] text-muted">
                    Completed trips and receipts appear here.
                  </p>
                </div>
              ) : (
                pastRides.map((ride) => (
                  <button
                    key={ride.id}
                    type="button"
                    onClick={() => {
                      setSelectedReceipt(ride);
                      setCopiedReceipt(false);
                    }}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-subtle transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-ink truncate">
                        {ride.pickupStopName} → {ride.destinationName}
                      </p>
                      <p className="text-[12px] text-muted mt-0.5 tabular-nums truncate">
                        {ride.dateLabel} · {ride.time} · {ride.busPlate} · Code {ride.code4}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[14px] font-semibold text-ink tabular-nums">
                        {formatNaira(ride.farePaid)}
                      </span>
                      <ChevronRight className="w-4 h-4 text-tertiary" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pickup Landmark Bottom Sheet */}
      {pickupSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-6"
          onClick={() => setPickupSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Choose pickup stop"
            className="animate-sheet-enter w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-card/95 backdrop-blur-xl border-t sm:border border-hairline overflow-hidden max-h-[82dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden pt-3 pb-1 flex justify-center">
              <span className="w-9 h-1 rounded-full bg-ink/20" aria-hidden="true" />
            </div>

            <div className="px-5 pt-3 pb-4 border-b border-hairline flex items-center justify-between">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
                Pickup location
              </h2>
              <button
                type="button"
                onClick={() => setPickupSheetOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-subtle text-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-hairline flex flex-col gap-3">
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locating}
                className="w-full min-h-[46px] px-4 rounded-xl bg-subtle text-ink text-[14px] font-medium inline-flex items-center justify-center gap-2 hover:bg-ink/10 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {locating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Finding location…</span>
                  </>
                ) : (
                  <>
                    <LocateFixed className="w-4 h-4 text-cyan-accent" />
                    <span>Use current location</span>
                  </>
                )}
              </button>

              {geoError && (
                <p role="alert" className="text-[12px] text-terracotta px-1">
                  {geoError}
                </p>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-tertiary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={pickupQuery}
                  onChange={(e) => setPickupQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && pickupQuery.trim()) {
                      const typed = pickupQuery.trim();
                      onChangePickup(pickupStop.id, { customLabel: typed });
                      setSelectedBusId(null);
                      setPickupSheetOpen(false);
                      onNotify(`Pickup set to ${typed}`, 'teal');
                    }
                  }}
                  placeholder="Search stop or enter landmark"
                  aria-label="Search or enter custom pickup location"
                  className="w-full min-h-[46px] pl-10 pr-3 rounded-xl bg-subtle border border-hairline text-[14px] text-ink placeholder:text-tertiary focus:outline-none focus:border-ink"
                />
              </div>

              {pickupQuery.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const typed = pickupQuery.trim();
                    onChangePickup(pickupStop.id, { customLabel: typed });
                    setSelectedBusId(null);
                    setPickupSheetOpen(false);
                    onNotify(`Pickup set to ${typed} (near ${pickupStop.name})`, 'teal');
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-cta text-cta-fg text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span className="truncate">Use &ldquo;{pickupQuery.trim()}&rdquo;</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-hairline overflow-y-auto">
              {filteredStops.length === 0 ? (
                <p className="px-5 py-8 text-[13px] text-muted text-center">
                  No stop matched — use &ldquo;{pickupQuery.trim()}&rdquo; above.
                </p>
              ) : (
                filteredStops.map((stop) => {
                  const selected = !customPickupLabel && stop.id === pickupStop.id;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => {
                        onChangePickup(stop.id, { customLabel: null });
                        setSelectedBusId(null);
                        setPickupSheetOpen(false);
                        setPickupQuery('');
                        onNotify(`Pickup set to ${stop.name}`, 'neutral');
                      }}
                      className="w-full min-h-[56px] px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-subtle transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-ink truncate">{stop.name}</p>
                        <p className="text-[12px] text-tertiary">
                          {stop.area} · {stop.bay}
                        </p>
                      </div>
                      {selected && <Check className="w-4 h-4 text-cyan-accent shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Destination Picker Bottom Sheet */}
      {destSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-6"
          onClick={() => setDestSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Choose destination"
            className="animate-sheet-enter w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-card/95 backdrop-blur-xl border-t sm:border border-hairline overflow-hidden max-h-[82dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden pt-3 pb-1 flex justify-center">
              <span className="w-9 h-1 rounded-full bg-ink/20" aria-hidden="true" />
            </div>

            <div className="px-5 pt-3 pb-4 border-b border-hairline flex items-center justify-between">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
                Where to?
              </h2>
              <button
                type="button"
                onClick={() => setDestSheetOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-subtle text-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-hairline flex flex-col gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-tertiary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={destQuery}
                  onChange={(e) => setDestQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && destQuery.trim()) {
                      const typed = destQuery.trim();
                      onChangeDestination(destination.id, typed);
                      setDestSheetOpen(false);
                      onNotify(`Going to ${typed}`, 'teal');
                    }
                  }}
                  placeholder="Enter destination"
                  aria-label="Search or enter custom destination"
                  className="w-full min-h-[46px] pl-10 pr-3 rounded-xl bg-subtle border border-hairline text-[14px] text-ink placeholder:text-tertiary focus:outline-none focus:border-ink"
                />
              </div>

              {destQuery.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const typed = destQuery.trim();
                    onChangeDestination(destination.id, typed);
                    setDestSheetOpen(false);
                    onNotify(`Going to ${typed}`, 'teal');
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-cta text-cta-fg text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span className="truncate">Go to &ldquo;{destQuery.trim()}&rdquo;</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-hairline overflow-y-auto">
              {filteredDestinations.length === 0 ? (
                <p className="px-5 py-8 text-[13px] text-muted text-center">
                  Tap &ldquo;Go to {destQuery.trim()}&rdquo; above to set this destination.
                </p>
              ) : (
                filteredDestinations.map((opt) => {
                  const selected = !customDestinationLabel && opt.id === destination.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onChangeDestination(opt.id, null);
                        setDestSheetOpen(false);
                        setDestQuery('');
                        onNotify(`Going to ${opt.name}`, 'neutral');
                      }}
                      className="w-full min-h-[56px] px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-subtle transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-ink truncate">{opt.name}</p>
                        <p className="text-[12px] text-tertiary">{opt.area}</p>
                      </div>
                      {selected && <Check className="w-4 h-4 text-cyan-accent shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Share Trip Modal */}
      {shareSheetOpen && activePass && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-6"
          onClick={() => setShareSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share trip"
            className="animate-sheet-enter w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-card/95 backdrop-blur-xl border-t sm:border border-hairline p-5 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
                Share live trip
              </h2>
              <button
                type="button"
                onClick={() => setShareSheetOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-subtle text-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-muted leading-relaxed select-all py-3 border-y border-hairline">
              {shareText}
            </p>
            <button
              type="button"
              onClick={handleCopyShare}
              className="w-full min-h-[50px] px-4 rounded-2xl bg-cta text-cta-fg text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-92 transition-opacity cursor-pointer"
            >
              {copiedShare ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy trip details</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Itemized Receipt Sheet */}
      {selectedReceipt && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs sm:p-6"
          onClick={() => setSelectedReceipt(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Ride receipt"
            className="animate-sheet-enter w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-card/95 backdrop-blur-xl border-t sm:border border-hairline overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
              <div>
                <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
                  Ride Receipt
                </h2>
                <p className="text-[12px] text-tertiary tabular-nums">
                  {selectedReceipt.dateLabel} · {selectedReceipt.time}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-subtle text-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-hairline">
                <div className="min-w-0">
                  <span className="text-[12px] text-tertiary">Boarding code</span>
                  <p className="text-[32px] leading-none font-semibold tracking-[0.06em] text-ink tabular-nums mt-1">
                    {selectedReceipt.code4}
                  </p>
                  <p className="text-[12px] text-muted tabular-nums mt-1.5">
                    {selectedReceipt.busPlate} · Seat {selectedReceipt.seatNumber}/{selectedReceipt.capacity}
                  </p>
                </div>
                <QrCodeSvg value={selectedReceipt.qrToken} size={72} />
              </div>

              <div className="flex flex-col gap-2.5 text-[13px]">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted">Pickup</span>
                  <span className="text-ink font-medium text-right">
                    {selectedReceipt.pickupStopName} ({selectedReceipt.bay})
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted">Destination</span>
                  <span className="text-ink font-medium text-right">
                    {selectedReceipt.destinationName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted">Payment</span>
                  <span className="text-ink font-medium">{selectedReceipt.paymentLabel}</span>
                </div>
                {selectedReceipt.paymentReference && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted">Reference</span>
                    <span className="text-ink font-medium tabular-nums text-[12px]">
                      {selectedReceipt.paymentReference}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted">Punctuality bonus</span>
                  <span className="font-medium text-teal tabular-nums">
                    +{selectedReceipt.bonusPoints} pts
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 pt-3 border-t border-hairline">
                  <span className="text-[14px] font-semibold text-ink">Total paid</span>
                  <span className="text-[18px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
                    {formatNaira(selectedReceipt.farePaid)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleCopyReceipt(selectedReceipt)}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-cta text-cta-fg text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-92 transition-opacity cursor-pointer"
              >
                {copiedReceipt ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy receipt</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Offline QR Boarding Pass Modal */}
      {qrModalOpen && activePass && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Offline QR boarding pass"
            className="animate-sheet-enter w-full max-w-sm rounded-3xl bg-card border border-hairline p-6 flex flex-col items-center gap-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between">
              <span className="text-[13px] font-medium text-muted">Offline Pass</span>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-subtle text-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <QrCodeSvg value={activePass.qrToken} size={188} />
            <div>
              <span className="block text-[12px] text-tertiary">Boarding code</span>
              <p className="text-[44px] leading-none font-semibold tracking-[0.08em] text-ink tabular-nums mt-1.5">
                {activePass.code4}
              </p>
              <p className="text-[13px] text-muted mt-2 tabular-nums">
                {activePass.busPlate} · Seat {activePass.seatNumber}/{activePassBus?.capacity ?? 18} ·{' '}
                {String(activePass.boardingSecondsLeft).padStart(2, '0')}s
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQrModalOpen(false)}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-cta text-cta-fg text-[14px] font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
