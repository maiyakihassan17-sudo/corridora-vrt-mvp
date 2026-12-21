import type {
  BusPayoutAccount,
  CorridoraAppState,
  CorridorBus,
  CorridorStop,
  DestinationOption,
  PastRideReceipt,
  SplitSettlementTx,
  WalletTopUpTx,
} from './types';
import {
  buildSubaccountSplitPayload,
  calculateSplitAmounts,
} from './services/paystack';

export function formatTimeNow(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function generateFourDigitCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function buildQrToken(code4: string, plate: string, seatNumber: number): string {
  const p = plate.replace(/[^A-Z0-9]/g, '').slice(-4);
  return `CRD-${code4}-${p}-S${String(seatNumber).padStart(2, '0')}`;
}

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestStop(
  stops: CorridorStop[],
  lat: number,
  lng: number
): { stop: CorridorStop; distanceKm: number } {
  let best = stops[0];
  let bestDist = Infinity;
  for (const stop of stops) {
    const d = distanceKm(lat, lng, stop.lat, stop.lng);
    if (d < bestDist) {
      bestDist = d;
      best = stop;
    }
  }
  return { stop: best, distanceKm: bestDist };
}

export const CORRIDOR_STOPS: CorridorStop[] = [
  {
    id: 'jikwoyi',
    name: 'Jikwoyi',
    shortCode: 'JKW',
    area: 'East Gate',
    bay: 'Bay 1',
    lat: 9.0008,
    lng: 7.5906,
    index: 0,
    waitingRiders: 2,
  },
  {
    id: 'nyanya-bridge',
    name: 'Nyanya Bridge',
    shortCode: 'NYA',
    area: 'Nyanya',
    bay: 'Bay 2',
    lat: 9.0019,
    lng: 7.5698,
    index: 1,
    waitingRiders: 3,
  },
  {
    id: 'cbn-junction',
    name: 'CBN Junction',
    shortCode: 'CBN',
    area: 'Karu Link',
    bay: 'Bay 1',
    lat: 9.0086,
    lng: 7.5512,
    index: 2,
    waitingRiders: 0,
  },
  {
    id: 'customs',
    name: 'Customs',
    shortCode: 'CST',
    area: 'Karu Express',
    bay: 'Bay 2',
    lat: 9.015,
    lng: 7.5421,
    index: 3,
    waitingRiders: 0,
  },
  {
    id: 'karu-roundabout',
    name: 'Karu Roundabout',
    shortCode: 'KRU',
    area: 'Karu Site',
    bay: 'Bay 3',
    lat: 9.0218,
    lng: 7.5326,
    index: 4,
    waitingRiders: 1,
  },
  {
    id: 'blooming-chicken',
    name: 'Blooming Chicken',
    shortCode: 'BLC',
    area: 'Asokoro / Karu',
    bay: 'Bay 2',
    lat: 9.0276,
    lng: 7.5238,
    index: 5,
    waitingRiders: 2,
  },
  {
    id: 'aya',
    name: 'AYA',
    shortCode: 'AYA',
    area: 'Asokoro',
    bay: 'Bay 1',
    lat: 9.0353,
    lng: 7.5152,
    index: 6,
    waitingRiders: 1,
  },
  {
    id: 'area-1',
    name: 'Area 1',
    shortCode: 'AR1',
    area: 'Garki',
    bay: 'Bay 4',
    lat: 9.0342,
    lng: 7.4694,
    index: 7,
    waitingRiders: 0,
  },
  {
    id: 'berger',
    name: 'Berger',
    shortCode: 'BRG',
    area: 'Wuse II',
    bay: 'Bay 2',
    lat: 9.0642,
    lng: 7.4567,
    index: 8,
    waitingRiders: 0,
  },
  {
    id: 'life-camp',
    name: 'Life Camp',
    shortCode: 'LFC',
    area: 'Life Camp Terminal',
    bay: 'Bay 1',
    lat: 9.0806,
    lng: 7.405,
    index: 9,
    waitingRiders: 0,
    isTerminal: true,
  },
];

export const DESTINATIONS: DestinationOption[] = [
  {
    id: 'finance-junction',
    name: 'Finance Junction, Central Area',
    area: 'Central Area',
    stopId: 'area-1',
  },
  {
    id: 'area-1-dest',
    name: 'Area 1, Garki',
    area: 'Garki',
    stopId: 'area-1',
  },
  {
    id: 'berger-dest',
    name: 'Berger Roundabout, Wuse II',
    area: 'Wuse II',
    stopId: 'berger',
  },
  {
    id: 'life-camp-dest',
    name: 'Life Camp Terminal',
    area: 'Life Camp',
    stopId: 'life-camp',
  },
  {
    id: 'aya-dest',
    name: 'AYA, Asokoro',
    area: 'Asokoro',
    stopId: 'aya',
  },
];

export function createInitialStops(): CorridorStop[] {
  return CORRIDOR_STOPS.map((stop) => ({ ...stop }));
}

export function createInitialPastRides(): PastRideReceipt[] {
  return [
    {
      id: 'ride-105',
      dateLabel: 'Yesterday',
      time: '07:54',
      pickupStopName: 'Blooming Chicken',
      destinationName: 'Finance Junction, Central Area',
      bay: 'Bay 2',
      busPlate: 'ABJ-482-KR',
      seatNumber: 12,
      capacity: 18,
      code4: '4829',
      qrToken: 'CRD-4829-82KR-S12',
      farePaid: 1450,
      bonusPoints: 15,
      onTime: true,
      paymentLabel: 'Pass Wallet',
    },
    {
      id: 'ride-104',
      dateLabel: 'Thu, 18 Dec',
      time: '08:11',
      pickupStopName: 'Karu Roundabout',
      destinationName: 'Area 1, Garki',
      bay: 'Bay 3',
      busPlate: 'ABJ-109-NY',
      seatNumber: 7,
      capacity: 18,
      code4: '7314',
      qrToken: 'CRD-7314-09NY-S07',
      farePaid: 1450,
      bonusPoints: 15,
      onTime: true,
      paymentLabel: 'Pass Wallet',
    },
    {
      id: 'ride-103',
      dateLabel: 'Wed, 17 Dec',
      time: '07:42',
      pickupStopName: 'Nyanya Bridge',
      destinationName: 'Berger Roundabout, Wuse II',
      bay: 'Bay 2',
      busPlate: 'ABJ-731-JK',
      seatNumber: 16,
      capacity: 18,
      code4: '2950',
      qrToken: 'CRD-2950-31JK-S16',
      farePaid: 1450,
      bonusPoints: 10,
      onTime: true,
      paymentLabel: 'Pass Wallet',
    },
    {
      id: 'ride-102',
      dateLabel: 'Tue, 16 Dec',
      time: '08:06',
      pickupStopName: 'Blooming Chicken',
      destinationName: 'Life Camp Terminal',
      bay: 'Bay 2',
      busPlate: 'ABJ-482-KR',
      seatNumber: 4,
      capacity: 18,
      code4: '6182',
      qrToken: 'CRD-6182-82KR-S04',
      farePaid: 1450,
      bonusPoints: 15,
      onTime: true,
      paymentLabel: 'Pass Wallet',
    },
    {
      id: 'ride-101',
      dateLabel: 'Mon, 15 Dec',
      time: '08:19',
      pickupStopName: 'Jikwoyi',
      destinationName: 'Finance Junction, Central Area',
      bay: 'Bay 1',
      busPlate: 'ABJ-109-NY',
      seatNumber: 9,
      capacity: 18,
      code4: '9043',
      qrToken: 'CRD-9043-09NY-S09',
      farePaid: 1400,
      bonusPoints: 5,
      onTime: false,
      paymentLabel: 'Pass Wallet',
    },
  ];
}

export const DEFAULT_PAYOUT_ACCOUNTS: Record<string, BusPayoutAccount> = {
  'bus-1': {
    recipientRole: 'owner',
    accountName: 'Bala Ibrahim Transit',
    bankName: 'GTBank',
    accountNumber: '0124893310',
    subaccountCode: 'ACCT_8k4m2q9x1p',
    walletBalance: 14250,
  },
  'bus-2': {
    recipientRole: 'driver',
    accountName: 'Tolu Adeyemi',
    bankName: 'Moniepoint',
    accountNumber: '8094127765',
    subaccountCode: 'ACCT_3n7v5r2w8c',
    walletBalance: 8550,
  },
  'bus-3': {
    recipientRole: 'owner',
    accountName: 'Okafor Mobility Ltd',
    bankName: 'Zenith',
    accountNumber: '2049186632',
    subaccountCode: 'ACCT_6p1z9h4t2m',
    walletBalance: 5700,
  },
};

export function createInitialBuses(): CorridorBus[] {
  return [
    {
      id: 'bus-1',
      plate: 'ABJ-482-KR',
      label: 'Bus #101',
      driverName: 'Sani Musa',
      capacity: 18,
      boarded: 15,
      positionIndex: 3.4, // Upstream of Blooming Chicken, ~5-7 min away
      status: 'moving',
      payoutAccount: { ...DEFAULT_PAYOUT_ACCOUNTS['bus-1'] },
    },
    {
      id: 'bus-2',
      plate: 'ABJ-109-NY',
      label: 'Bus #102',
      driverName: 'Tolu Adeyemi',
      capacity: 18,
      boarded: 9,
      positionIndex: 0.9, // ~12-14 min behind Bus #101
      status: 'moving',
      payoutAccount: { ...DEFAULT_PAYOUT_ACCOUNTS['bus-2'] },
    },
    {
      id: 'bus-3',
      plate: 'ABJ-731-JK',
      label: 'Bus #103',
      driverName: 'Chidi Okafor',
      capacity: 18,
      boarded: 4,
      positionIndex: 0.0, // Origin Jikwoyi
      status: 'boarding',
      payoutAccount: { ...DEFAULT_PAYOUT_ACCOUNTS['bus-3'] },
    },
  ];
}

export function createInitialWalletTransactions(): WalletTopUpTx[] {
  return [
    {
      id: 'top-102',
      reference: 'TOP-M4K8P-9A21C',
      amount: 10000,
      email: 'rider@corridora.ng',
      mode: 'sandbox',
      status: 'success',
      dateLabel: 'Yesterday',
      time: '07:20',
    },
    {
      id: 'top-101',
      reference: 'TOP-M4H1D-4F82B',
      amount: 5000,
      email: 'rider@corridora.ng',
      mode: 'sandbox',
      status: 'success',
      dateLabel: 'Mon, 15 Dec',
      time: '07:45',
    },
  ];
}

export function createInitialSplitTransactions(): SplitSettlementTx[] {
  const seeds: Array<{
    id: string;
    ref: string;
    dateLabel: string;
    time: string;
    busId: string;
    plate: string;
    route: string;
    code4: string;
    fare: number;
    status: 'settled' | 'pending';
  }> = [
    {
      id: 'spl-105',
      ref: 'SPL-82KR-4829',
      dateLabel: 'Yesterday',
      time: '07:54',
      busId: 'bus-1',
      plate: 'ABJ-482-KR',
      route: 'Blooming Chicken → Finance Junction',
      code4: '4829',
      fare: 1500,
      status: 'settled',
    },
    {
      id: 'spl-104',
      ref: 'SPL-09NY-7314',
      dateLabel: 'Thu, 18 Dec',
      time: '08:11',
      busId: 'bus-2',
      plate: 'ABJ-109-NY',
      route: 'Karu Roundabout → Area 1, Garki',
      code4: '7314',
      fare: 1500,
      status: 'settled',
    },
    {
      id: 'spl-103',
      ref: 'SPL-31JK-2950',
      dateLabel: 'Wed, 17 Dec',
      time: '07:42',
      busId: 'bus-3',
      plate: 'ABJ-731-JK',
      route: 'Nyanya Bridge → Berger, Wuse II',
      code4: '2950',
      fare: 1500,
      status: 'settled',
    },
    {
      id: 'spl-102',
      ref: 'SPL-82KR-6182',
      dateLabel: 'Tue, 16 Dec',
      time: '08:06',
      busId: 'bus-1',
      plate: 'ABJ-482-KR',
      route: 'Blooming Chicken → Life Camp',
      code4: '6182',
      fare: 1500,
      status: 'pending',
    },
  ];

  return seeds.map((s) => {
    const payoutAccount = DEFAULT_PAYOUT_ACCOUNTS[s.busId] ?? DEFAULT_PAYOUT_ACCOUNTS['bus-1'];
    const split = calculateSplitAmounts(s.fare);
    return {
      id: s.id,
      reference: s.ref,
      dateLabel: s.dateLabel,
      time: s.time,
      busId: s.busId,
      busPlate: s.plate,
      riderRoute: s.route,
      code4: s.code4,
      grossFare: split.grossFare,
      platformPct: split.platformPct,
      recipientPct: split.recipientPct,
      platformCut: split.platformCut,
      recipientCut: split.recipientCut,
      recipientRole: payoutAccount.recipientRole,
      recipientName: payoutAccount.accountName,
      bankName: payoutAccount.bankName,
      accountNumber: payoutAccount.accountNumber,
      subaccountCode: payoutAccount.subaccountCode,
      status: s.status,
      paystackPayload: buildSubaccountSplitPayload({
        email: 'rider@corridora.ng',
        grossFareNgn: s.fare,
        reference: s.ref,
        busPlate: s.plate,
        rideCode: s.code4,
        payoutAccount,
      }),
    };
  });
}

export function interpolateBusPosition(
  stops: CorridorStop[],
  positionIndex: number
): [number, number] {
  if (stops.length === 0) return [9.0276, 7.5238];
  const clamped = Math.max(0, Math.min(stops.length - 1, positionIndex));
  const lo = Math.floor(clamped);
  const hi = Math.min(stops.length - 1, lo + 1);
  const t = clamped - lo;
  return [
    stops[lo].lat + (stops[hi].lat - stops[lo].lat) * t,
    stops[lo].lng + (stops[hi].lng - stops[lo].lng) * t,
  ];
}

/**
 * Estimates minutes until bus reaches target stop.
 * Uses realistic Abuja ~3.1 min per corridor segment.
 */
export function estimateMinutesToStop(bus: CorridorBus, stopIndex: number): number {
  const MIN_PER_SEGMENT = 3.1;
  if (bus.positionIndex <= stopIndex + 0.15) {
    const gap = Math.max(0, stopIndex - bus.positionIndex);
    return gap <= 0.2 ? 0 : Math.max(1, Math.round(gap * MIN_PER_SEGMENT));
  }
  // Already passed stop — next return loop estimate
  return Math.max(14, Math.round((9 - bus.positionIndex + stopIndex) * MIN_PER_SEGMENT));
}

export function isBusUpstreamOfStop(bus: CorridorBus, stopIndex: number): boolean {
  return bus.positionIndex <= stopIndex + 0.15;
}

/**
 * Nearest-bus matcher prioritizing buses approaching (upstream of) the rider's stop
 * with open seats. Also returns the closest approaching bus even if full (for overflow UX).
 */
export function matchBusesForStop(buses: CorridorBus[], stopIndex: number) {
  const enriched = buses.map((bus) => {
    const approaching = isBusUpstreamOfStop(bus, stopIndex);
    const etaMinutes = estimateMinutesToStop(bus, stopIndex);
    const isFull = bus.boarded >= bus.capacity;
    const seatsOpen = Math.max(0, bus.capacity - bus.boarded);
    return { bus, approaching, etaMinutes, isFull, seatsOpen };
  });

  // Sort approaching buses by ETA ascending first
  const approachingSorted = enriched
    .filter((item) => item.approaching)
    .sort((a, b) => a.etaMinutes - b.etaMinutes);

  const othersSorted = enriched
    .filter((item) => !item.approaching)
    .sort((a, b) => a.etaMinutes - b.etaMinutes);

  const ordered = [...approachingSorted, ...othersSorted];
  const nearest = ordered[0] ?? null;
  const nearestWithSeat =
    ordered.find((item) => !item.isFull && item.approaching) ??
    ordered.find((item) => !item.isFull) ??
    null;

  return { ordered, nearest, nearestWithSeat };
}

export function createInitialAppState(): CorridoraAppState {
  return {
    role: 'rider',
    theme: 'dark',
    audioEnabled: true,
    offlineCached: true,
    pendingOfflineCount: 0,
    lastSyncedAt: formatTimeNow(),
    simulatorRunning: true,
    stops: createInitialStops(),
    buses: createInitialBuses(),
    activeDriverBusId: 'bus-1',
    pickupStopId: 'blooming-chicken',
    destinationId: 'finance-junction',
    walletBalance: 15000,
    riderEmail: 'rider@corridora.ng',
    paystackPublicKey: '',
    platformWalletBalance: 1500,
    walletTransactions: createInitialWalletTransactions(),
    splitTransactions: createInitialSplitTransactions(),
    passCredits: 10,
    creditScore: 760,
    ridesCompleted: 14,
    activePass: null,
    driverTimerSeconds: 60,
    driverTimerRunning: false,
    driverTimerEnded: false,
    economics: {
      petrolPricePerLiter: 1190,
      fuelType: 'petrol',
      litersPerRoundTrip: 14,
      driverPayoutPerRoundTrip: 7500,
      ownerSharePerRoundTrip: 8500,
      platformMarginPct: 15,
      assumedLoadSeats: 14,
      roundTripsPerBusPerDay: 3,
      workDaysPerWeek: 5,
    },
    events: [
      {
        id: 'ev-1',
        time: formatTimeNow(),
        text: 'Bus #101 (ABJ-482-KR) approaching Blooming Chicken',
        kind: 'info',
      },
      {
        id: 'ev-2',
        time: formatTimeNow(),
        text: '2 riders waiting at Blooming Chicken',
        kind: 'confirm',
      },
    ],
    pastRides: createInitialPastRides(),
  };
}
