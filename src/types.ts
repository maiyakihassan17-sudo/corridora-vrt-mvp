export type UserRole = 'rider' | 'driver' | 'dispatch';

export type ThemeMode = 'dark' | 'light';

export type FuelType = 'petrol' | 'cng';

export type PayoutRecipientRole = 'owner' | 'driver';

export type NigerianBankName =
  | 'GTBank'
  | 'Access'
  | 'Zenith'
  | 'UBA'
  | 'Moniepoint'
  | 'OPay'
  | 'Kuda';

export interface BusPayoutAccount {
  recipientRole: PayoutRecipientRole;
  accountName: string;
  bankName: NigerianBankName;
  accountNumber: string; // 10 digits
  subaccountCode: string; // e.g. ACCT_xxxxxxxxxx
  walletBalance: number; // 95% accrued earnings
}

export interface WalletTopUpTx {
  id: string;
  reference: string;
  amount: number;
  email: string;
  mode: 'sandbox' | 'test' | 'live';
  status: 'success' | 'pending';
  dateLabel: string;
  time: string;
}

export interface PaystackSplitPayload {
  key: string;
  email: string;
  amount: number; // kobo
  currency: 'NGN';
  ref: string;
  subaccount: string;
  percentage_charge: number;
  bearer: 'subaccount' | 'account';
  metadata: {
    bus_plate: string;
    recipient_role: PayoutRecipientRole;
    recipient_name: string;
    ride_code: string;
    platform_cut_ngn: number;
    recipient_cut_ngn: number;
  };
}

export interface SplitSettlementTx {
  id: string;
  reference: string;
  dateLabel: string;
  time: string;
  busId: string;
  busPlate: string;
  riderRoute: string;
  code4: string;
  grossFare: number;
  platformPct: number; // locked default 5
  recipientPct: number; // locked default 95
  platformCut: number;
  recipientCut: number;
  recipientRole: PayoutRecipientRole;
  recipientName: string;
  bankName: NigerianBankName;
  accountNumber: string;
  subaccountCode: string;
  status: 'settled' | 'pending';
  paystackPayload: PaystackSplitPayload;
}

export interface CorridorStop {
  id: string;
  name: string;
  shortCode: string;
  area: string;
  bay: string;
  lat: number;
  lng: number;
  index: number;
  waitingRiders: number;
  isTerminal?: boolean;
}

export interface DestinationOption {
  id: string;
  name: string;
  area: string;
  stopId: string;
}

export interface CorridorBus {
  id: string;
  plate: string;
  label: string;
  driverName: string;
  capacity: number;
  boarded: number;
  /** Fractional index along Corridor 1 stops (0 .. stops.length - 1) */
  positionIndex: number;
  status: 'moving' | 'boarding' | 'full_express' | 'held';
  payoutAccount: BusPayoutAccount;
}

export interface BoardingPass {
  id: string;
  code4: string; // e.g. "4829"
  qrToken: string;
  busId: string;
  busPlate: string;
  busLabel: string;
  pickupStopId: string;
  pickupStopName: string;
  destinationName: string;
  bay: string;
  seatNumber: number;
  farePaid: number;
  bookedAt: string;
  boardingSecondsLeft: number;
  status: 'locked' | 'boarded';
}

export interface PastRideReceipt {
  id: string;
  dateLabel: string;
  time: string;
  pickupStopName: string;
  destinationName: string;
  bay: string;
  busPlate: string;
  seatNumber: number;
  capacity: number;
  code4: string;
  qrToken: string;
  farePaid: number;
  bonusPoints: number;
  onTime: boolean;
  paymentLabel: string;
  paymentReference?: string;
}

export interface EconomicsConfig {
  petrolPricePerLiter: number; // default 1190
  fuelType: FuelType; // petrol | cng (-40% fuel cost)
  litersPerRoundTrip: number;
  driverPayoutPerRoundTrip: number;
  ownerSharePerRoundTrip: number;
  platformMarginPct: number;
  assumedLoadSeats: number;
  roundTripsPerBusPerDay: number;
  workDaysPerWeek: number;
}

export interface RiderEvent {
  id: string;
  time: string;
  text: string;
  kind: 'info' | 'confirm' | 'warn' | 'full';
}

export interface CorridoraAppState {
  role: UserRole;
  theme: ThemeMode;
  audioEnabled: boolean;
  offlineCached: boolean;
  pendingOfflineCount: number;
  lastSyncedAt?: string;
  simulatorRunning: boolean;
  stops: CorridorStop[];
  buses: CorridorBus[];
  activeDriverBusId: string;
  pickupStopId: string;
  destinationId: string;
  customPickupLabel?: string | null;
  customDestinationLabel?: string | null;
  userLocation?: { lat: number; lng: number; label?: string } | null;
  walletBalance: number;
  riderEmail: string;
  paystackPublicKey: string;
  platformWalletBalance: number;
  walletTransactions: WalletTopUpTx[];
  splitTransactions: SplitSettlementTx[];
  passCredits: number;
  creditScore: number;
  ridesCompleted: number;
  activePass: BoardingPass | null;
  driverTimerSeconds: number;
  driverTimerRunning: boolean;
  driverTimerEnded: boolean;
  economics: EconomicsConfig;
  events: RiderEvent[];
  pastRides: PastRideReceipt[];
}

export interface ToastNotice {
  id: number;
  message: string;
  tone: 'teal' | 'amber' | 'terracotta' | 'neutral';
}
