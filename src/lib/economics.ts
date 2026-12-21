import type { EconomicsConfig } from '../types';

export const DEFAULT_PETROL_PRICE = 1190;
export const MIN_PETROL_PRICE = 400;
export const MAX_PETROL_PRICE = 3000;
export const CNG_COST_MULTIPLIER = 0.6; // -40% fuel cost vs petrol

export function sanitizeEconomicsConfig(
  input: Partial<EconomicsConfig> | undefined | null
): EconomicsConfig {
  const num = (val: unknown, fallback: number, min: number, max: number) => {
    const parsed = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  return {
    petrolPricePerLiter: Math.round(
      num(input?.petrolPricePerLiter, DEFAULT_PETROL_PRICE, MIN_PETROL_PRICE, MAX_PETROL_PRICE)
    ),
    fuelType: input?.fuelType === 'cng' ? 'cng' : 'petrol',
    litersPerRoundTrip: num(input?.litersPerRoundTrip, 14, 1, 200),
    driverPayoutPerRoundTrip: Math.round(num(input?.driverPayoutPerRoundTrip, 7500, 500, 100000)),
    ownerSharePerRoundTrip: Math.round(num(input?.ownerSharePerRoundTrip, 8500, 500, 150000)),
    platformMarginPct: num(input?.platformMarginPct, 15, 1, 60),
    assumedLoadSeats: Math.round(num(input?.assumedLoadSeats, 14, 1, 40)),
    roundTripsPerBusPerDay: Math.round(num(input?.roundTripsPerBusPerDay, 3, 1, 20)),
    workDaysPerWeek: Math.round(num(input?.workDaysPerWeek, 5, 1, 7)),
  };
}

export interface EconomicsSummary {
  effectiveFuelCostPerRoundTrip: number;
  fuelSavingsPerRoundTrip: number;
  operatingCostPerRoundTrip: number;
  platformMarginPerRoundTrip: number;
  totalRevenueTargetPerRoundTrip: number;
  breakEvenFarePerSeat: number;
  singleTripFare: number;
  weeklyPassPrice: number;
  weeklyPassPerRide: number;
  activeTripsPerWeek: number;
  grossWeeklyRevenue: number;
  weeklyFuelCost: number;
  weeklyDriverPayouts: number;
  weeklyOwnerShares: number;
  weeklyTotalCosts: number;
  netWeeklyPlatformProfit: number;
  profitMarginPercent: number;
}

export function roundUpTo50(value: number): number {
  return Math.ceil(Math.max(0, value) / 50) * 50;
}

export function formatNaira(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₦${safe.toLocaleString('en-NG')}`;
}

export function calculateEconomics(
  rawConfig: EconomicsConfig,
  activeBusCount: number
): EconomicsSummary {
  const config = sanitizeEconomicsConfig(rawConfig);
  const petrolCost = config.litersPerRoundTrip * config.petrolPricePerLiter;
  const multiplier = config.fuelType === 'cng' ? CNG_COST_MULTIPLIER : 1.0;
  const effectiveFuelCost = petrolCost * multiplier;
  const fuelSavings = petrolCost - effectiveFuelCost;

  const operatingCost =
    effectiveFuelCost + config.driverPayoutPerRoundTrip + config.ownerSharePerRoundTrip;

  const targetRevenue = operatingCost / (1 - config.platformMarginPct / 100);
  const platformMargin = targetRevenue - operatingCost;

  const seatsPerRoundTrip = Math.max(1, config.assumedLoadSeats * 2);
  const breakEvenFarePerSeat = Math.ceil(operatingCost / seatsPerRoundTrip);
  const singleTripFare = Math.max(
    roundUpTo50(breakEvenFarePerSeat * 1.18),
    roundUpTo50(targetRevenue / seatsPerRoundTrip)
  );

  // 5-day weekly pass (10 rides at ~10% savings, always above break-even)
  const weeklyPassPrice = roundUpTo50(
    Math.max(singleTripFare * 10 * 0.9, breakEvenFarePerSeat * 10 * 1.12)
  );
  const weeklyPassPerRide = Math.round(weeklyPassPrice / 10);

  const buses = Math.max(1, Math.floor(Number.isFinite(activeBusCount) ? activeBusCount : 1));
  const activeTripsPerWeek =
    buses * config.roundTripsPerBusPerDay * config.workDaysPerWeek;

  const blendedFare = weeklyPassPerRide * 0.65 + singleTripFare * 0.35;
  const grossWeeklyRevenue = activeTripsPerWeek * seatsPerRoundTrip * blendedFare;
  const weeklyFuelCost = activeTripsPerWeek * effectiveFuelCost;
  const weeklyDriverPayouts = activeTripsPerWeek * config.driverPayoutPerRoundTrip;
  const weeklyOwnerShares = activeTripsPerWeek * config.ownerSharePerRoundTrip;
  const weeklyTotalCosts = weeklyFuelCost + weeklyDriverPayouts + weeklyOwnerShares;
  const netWeeklyPlatformProfit = grossWeeklyRevenue - weeklyTotalCosts;
  const profitMarginPercent =
    grossWeeklyRevenue > 0 ? (netWeeklyPlatformProfit / grossWeeklyRevenue) * 100 : 0;

  return {
    effectiveFuelCostPerRoundTrip: Math.round(effectiveFuelCost),
    fuelSavingsPerRoundTrip: Math.round(fuelSavings),
    operatingCostPerRoundTrip: Math.round(operatingCost),
    platformMarginPerRoundTrip: Math.round(platformMargin),
    totalRevenueTargetPerRoundTrip: Math.round(targetRevenue),
    breakEvenFarePerSeat,
    singleTripFare,
    weeklyPassPrice,
    weeklyPassPerRide,
    activeTripsPerWeek,
    grossWeeklyRevenue: Math.round(grossWeeklyRevenue),
    weeklyFuelCost: Math.round(weeklyFuelCost),
    weeklyDriverPayouts: Math.round(weeklyDriverPayouts),
    weeklyOwnerShares: Math.round(weeklyOwnerShares),
    weeklyTotalCosts: Math.round(weeklyTotalCosts),
    netWeeklyPlatformProfit: Math.round(netWeeklyPlatformProfit),
    profitMarginPercent: Number(profitMarginPercent.toFixed(1)),
  };
}
