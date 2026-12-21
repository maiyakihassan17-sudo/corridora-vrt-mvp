import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  AltitudeMode,
  APILoadingStatus,
  ColorScheme,
  Map as GoogleMap,
  Map3D,
  MapMode,
  Marker3D,
  Pin,
  RenderingType,
  useApiLoadingStatus,
  useMap,
  useMap3D,
} from '@vis.gl/react-google-maps';
import { Box, Compass, Globe, LocateFixed, Navigation, RotateCcw, RotateCw } from 'lucide-react';
import type { CorridorBus, CorridorStop, ThemeMode } from '../types';
import { interpolateBusPosition } from '../corridorData';

const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const ABUJA_CENTER = { lat: 9.0185, lng: 7.561 };
const DEFAULT_3D_HEADING = -62; // Aligns east-to-west corridor from Jikwoyi -> Life Camp
const DEFAULT_3D_TILT = 55; // Uber / Bolt-style angled 3D navigation perspective
const DEFAULT_3D_ZOOM = 12.6;

type MapViewMode = '3d-nav' | '2d' | 'satellite-3d';

export function getGoogleMapsApiKey(): string {
  const raw = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
  if (!raw || raw === 'MY_GOOGLE_MAPS_API_KEY' || raw.includes('your_')) {
    return '';
  }
  return raw;
}

function hasWebGL2Support(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

function computeBearingDeg(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(toLng - fromLng);
  const y = Math.sin(dLng) * Math.cos(toRad(toLat));
  const x =
    Math.cos(toRad(fromLat)) * Math.sin(toRad(toLat)) -
    Math.sin(toRad(fromLat)) * Math.cos(toRad(toLat)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Imperative corridor polyline layer (stored in useRef per React GMP guardrails).
 * Draws a soft outer glow casing + crisp Electric Cyan spine like Uber/Bolt route guidance.
 */
function CorridorPolylineLayer({
  stops,
  theme,
}: {
  stops: CorridorStop[];
  theme: ThemeMode;
}) {
  const map = useMap();
  const outerLineRef = useRef<google.maps.Polyline | null>(null);
  const innerLineRef = useRef<google.maps.Polyline | null>(null);

  const pathKey = useMemo(
    () => stops.map((s) => `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`).join('|'),
    [stops]
  );

  useEffect(() => {
    if (!map || stops.length < 2 || typeof google === 'undefined' || !google.maps?.Polyline) {
      return;
    }
    const path = stops.map((s) => ({ lat: s.lat, lng: s.lng }));
    const cyan = theme === 'dark' ? '#00E5FF' : '#0284C7';
    const casing = theme === 'dark' ? '#0A0F1A' : '#FFFFFF';

    if (!outerLineRef.current) {
      outerLineRef.current = new google.maps.Polyline({
        path,
        strokeColor: casing,
        strokeOpacity: 0.85,
        strokeWeight: 8,
        zIndex: 1,
        map,
      });
    } else {
      outerLineRef.current.setOptions({ path, strokeColor: casing, map });
    }

    if (!innerLineRef.current) {
      innerLineRef.current = new google.maps.Polyline({
        path,
        strokeColor: cyan,
        strokeOpacity: 0.95,
        strokeWeight: 5,
        zIndex: 2,
        map,
      });
    } else {
      innerLineRef.current.setOptions({ path, strokeColor: cyan, map });
    }
  }, [map, pathKey, theme, stops]);

  useEffect(() => {
    return () => {
      outerLineRef.current?.setMap(null);
      innerLineRef.current?.setMap(null);
      outerLineRef.current = null;
      innerLineRef.current = null;
    };
  }, []);

  return null;
}

/**
 * Syncs Uber/Bolt-style 3D tilt, heading, zoom, and recenter actions onto the vector Map.
 */
function CameraController({
  stops,
  mode,
  heading,
  recenterSignal,
}: {
  stops: CorridorStop[];
  mode: MapViewMode;
  heading: number;
  recenterSignal: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || mode === 'satellite-3d') return;
    const targetTilt = mode === '3d-nav' ? DEFAULT_3D_TILT : 0;
    const targetHeading = mode === '3d-nav' ? heading : 0;
    try {
      map.moveCamera({
        tilt: targetTilt,
        heading: targetHeading,
      });
    } catch {
      // Ignore if vector map hasn't finished booting
    }
  }, [map, mode, heading]);

  useEffect(() => {
    if (!map || recenterSignal === 0 || stops.length === 0) return;
    const lats = stops.map((s) => s.lat);
    const lngs = stops.map((s) => s.lng);
    const bounds = {
      north: Math.max(...lats) + 0.008,
      south: Math.min(...lats) - 0.008,
      east: Math.max(...lngs) + 0.012,
      west: Math.min(...lngs) - 0.012,
    };
    map.fitBounds(bounds, { top: 44, right: 32, bottom: 32, left: 32 });
    if (mode === '3d-nav') {
      window.setTimeout(() => {
        try {
          map.moveCamera({ tilt: DEFAULT_3D_TILT, heading });
        } catch {
          // Ignore camera error
        }
      }, 220);
    }
  }, [map, recenterSignal, stops, mode, heading]);

  return null;
}

/**
 * Draws an extruded 3D polyline along Corridor 1 inside Photorealistic <Map3D>.
 */
function Corridor3DPolyline({ stops }: { stops: CorridorStop[] }) {
  const map3d = useMap3D();
  const polyRef = useRef<HTMLElement | null>(null);

  const pathKey = useMemo(
    () => stops.map((s) => `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`).join('|'),
    [stops]
  );

  useEffect(() => {
    if (!map3d || stops.length < 2) return;
    if (polyRef.current?.parentNode) {
      polyRef.current.parentNode.removeChild(polyRef.current);
      polyRef.current = null;
    }

    try {
      const polyline = document.createElement('gmp-polyline-3d');
      const el = polyline as unknown as Record<string, unknown>;
      el.altitudeMode = 'RELATIVE_TO_GROUND';
      el.strokeColor = '#00E5FF';
      el.strokeWidth = 10;
      el.drawsOccludedSegments = true;
      el.path = stops.map((s) => ({ lat: s.lat, lng: s.lng, altitude: 18 }));
      map3d.appendChild(polyline);
      polyRef.current = polyline;
    } catch {
      // Gracefully skip if browser lacks 3D polyline web component
    }

    return () => {
      if (polyRef.current?.parentNode) {
        polyRef.current.parentNode.removeChild(polyRef.current);
        polyRef.current = null;
      }
    };
  }, [map3d, pathKey, stops]);

  return null;
}

interface GoogleCorridorMap3DProps {
  stops: CorridorStop[];
  buses: CorridorBus[];
  theme: ThemeMode;
  pickupStopId?: string;
  destinationStopId?: string;
  userLocation?: { lat: number; lng: number; label?: string } | null;
  onSelectStop?: (stopId: string) => void;
  onSelectBus?: (busId: string) => void;
  onFatalError: () => void;
  heightClass: string;
  fillViewport?: boolean;
}

export function GoogleCorridorMap3D({
  stops,
  buses,
  theme,
  pickupStopId,
  destinationStopId,
  userLocation,
  onSelectStop,
  onSelectBus,
  onFatalError,
  heightClass,
  fillViewport = false,
}: GoogleCorridorMap3DProps) {
  const apiStatus = useApiLoadingStatus();
  const [viewMode, setViewMode] = useState<MapViewMode>('3d-nav');
  const [heading, setHeading] = useState<number>(DEFAULT_3D_HEADING);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [webGL2Ready] = useState(() => hasWebGL2Support());
  const errorCallbackRef = useRef(onFatalError);
  errorCallbackRef.current = onFatalError;

  // Fail over cleanly if Google Maps fails to load, hits auth error, or quota fires
  useEffect(() => {
    if (
      apiStatus === APILoadingStatus.FAILED ||
      apiStatus === APILoadingStatus.AUTH_FAILURE
    ) {
      errorCallbackRef.current();
    }
  }, [apiStatus]);

  useEffect(() => {
    const onQuota = () => errorCallbackRef.current();
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Safety timeout if script stays stuck loading in a blocked network
  useEffect(() => {
    if (apiStatus === APILoadingStatus.LOADED) return;
    const timer = window.setTimeout(() => {
      errorCallbackRef.current();
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [apiStatus]);

  const handleToggleSatellite3D = () => {
    if (viewMode === 'satellite-3d') {
      setViewMode('3d-nav');
      return;
    }
    if (!webGL2Ready) {
      setViewMode('3d-nav');
      return;
    }
    setViewMode('satellite-3d');
  };

  const pickupStop = stops.find((s) => s.id === pickupStopId);
  const initialCenter = pickupStop
    ? { lat: pickupStop.lat, lng: pickupStop.lng }
    : ABUJA_CENTER;

  return (
    <div
      className={
        fillViewport
          ? 'relative isolate z-0 w-full h-full overflow-hidden bg-canvas'
          : `relative isolate z-0 w-full ${heightClass} rounded-2xl overflow-hidden border border-hairline bg-canvas`
      }
    >
      {viewMode === 'satellite-3d' && webGL2Ready ? (
        <Map3D
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          mode={MapMode.SATELLITE}
          defaultCenter={{ lat: initialCenter.lat, lng: initialCenter.lng, altitude: 60 }}
          defaultRange={11500}
          defaultTilt={62}
          defaultHeading={heading}
          defaultRoll={0}
          style={{ width: '100%', height: '100%' }}
        >
          <Corridor3DPolyline stops={stops} />

          {stops.map((stop) => {
            const isPickup = stop.id === pickupStopId;
            const isDest = stop.id === destinationStopId;
            const hasWaiting = stop.waitingRiders > 0;
            const bg = isPickup
              ? '#00E5FF'
              : isDest
                ? '#10B981'
                : hasWaiting
                  ? '#F4F6FA'
                  : '#131A29';
            const fg = isPickup || hasWaiting ? '#0A0F1A' : '#F4F6FA';

            return (
              <Marker3D
                key={stop.id}
                position={{ lat: stop.lat, lng: stop.lng, altitude: isPickup || isDest ? 90 : 50 }}
                altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
                extruded
                label={stop.name}
                onClick={() => onSelectStop?.(stop.id)}
              >
                <Pin
                  background={bg}
                  borderColor="#0B132B"
                  glyphColor={fg}
                  glyphText={hasWaiting ? `+${stop.waitingRiders}` : stop.shortCode.slice(0, 2)}
                  scale={isPickup || isDest ? 1.15 : 0.9}
                />
              </Marker3D>
            );
          })}

          {buses.map((bus) => {
            const [lat, lng] = interpolateBusPosition(stops, bus.positionIndex);
            const isFull = bus.boarded >= bus.capacity;
            return (
              <Marker3D
                key={bus.id}
                position={{ lat, lng, altitude: 110 }}
                altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
                extruded
                label={`${bus.label} · ${isFull ? 'FULL' : `${bus.boarded}/${bus.capacity}`}`}
                onClick={() => onSelectBus?.(bus.id)}
              >
                <Pin
                  background={isFull ? '#EF4444' : '#00E5FF'}
                  borderColor="#0B132B"
                  glyphColor={isFull ? '#F1F5F9' : '#0B132B'}
                  glyphText={isFull ? 'F' : bus.label.replace(/\D/g, '').slice(-2) || 'B'}
                  scale={1.2}
                />
              </Marker3D>
            );
          })}
        </Map3D>
      ) : (
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          renderingType={RenderingType.VECTOR}
          colorScheme={theme === 'dark' ? ColorScheme.DARK : ColorScheme.LIGHT}
          defaultCenter={initialCenter}
          defaultZoom={DEFAULT_3D_ZOOM}
          defaultTilt={viewMode === '3d-nav' ? DEFAULT_3D_TILT : 0}
          defaultHeading={viewMode === '3d-nav' ? heading : 0}
          gestureHandling="greedy"
          disableDefaultUI
          tiltInteractionEnabled
          headingInteractionEnabled
          style={{ width: '100%', height: '100%' }}
        >
          <CorridorPolylineLayer stops={stops} theme={theme} />
          <CameraController
            stops={stops}
            mode={viewMode}
            heading={heading}
            recenterSignal={recenterSignal}
          />

          {/* Corridor 1 Stop Pins */}
          {stops.map((stop) => {
            const isPickup = stop.id === pickupStopId;
            const isDest = stop.id === destinationStopId;
            const hasWaiting = stop.waitingRiders > 0;
            const showLabel = isPickup || isDest || stop.index === 0 || stop.isTerminal;

            return (
              <AdvancedMarker
                key={stop.id}
                position={{ lat: stop.lat, lng: stop.lng }}
                title={stop.name}
                zIndex={isPickup ? 40 : isDest ? 35 : hasWaiting ? 25 : 10}
                onClick={() => onSelectStop?.(stop.id)}
              >
                <div className="relative flex flex-col items-center cursor-pointer select-none">
                  <span
                    className={`rounded-full border-2 border-canvas transition-transform ${
                      isPickup
                        ? 'w-3.5 h-3.5 bg-cyan-accent'
                        : isDest
                          ? 'w-3.5 h-3.5 bg-teal'
                          : hasWaiting
                            ? 'w-3 h-3 bg-ink'
                            : 'w-2 h-2 bg-muted/70'
                    }`}
                  />
                  {hasWaiting && !isPickup && !isDest && (
                    <span className="mt-1 px-1.5 py-0.5 rounded-full bg-card-glass backdrop-blur-md border border-hairline text-ink text-[9px] font-semibold tabular-nums leading-none">
                      +{stop.waitingRiders}
                    </span>
                  )}
                  {showLabel && (
                    <span className="mt-1 px-2 py-0.5 rounded-full bg-card-glass backdrop-blur-md border border-hairline text-ink text-[10px] font-medium whitespace-nowrap leading-none">
                      {stop.name}
                    </span>
                  )}
                </div>
              </AdvancedMarker>
            );
          })}

          {/* Live Moving Buses (flat Uber/Bolt-style plate & direction pill) */}
          {buses.map((bus) => {
            const [lat, lng] = interpolateBusPosition(stops, bus.positionIndex);
            const [nextLat, nextLng] = interpolateBusPosition(
              stops,
              Math.min(stops.length - 1, bus.positionIndex + 0.15)
            );
            const bearing = computeBearingDeg(lat, lng, nextLat, nextLng);
            const isFull = bus.boarded >= bus.capacity;

            return (
              <AdvancedMarker
                key={bus.id}
                position={{ lat, lng }}
                title={`${bus.label} (${bus.plate})`}
                zIndex={isFull ? 90 : 80}
                onClick={() => onSelectBus?.(bus.id)}
              >
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-canvas font-semibold text-[11px] tabular-nums whitespace-nowrap cursor-pointer ${
                    isFull
                      ? 'bg-terracotta text-ink'
                      : 'bg-ink text-canvas'
                  }`}
                >
                  <Navigation
                    className="w-3 h-3 shrink-0"
                    style={{ transform: `rotate(${Math.round(bearing)}deg)` }}
                  />
                  <span>
                    {bus.label.replace('Bus ', '')} · {isFull ? 'Full' : `${bus.boarded}/${bus.capacity}`}
                  </span>
                </div>
              </AdvancedMarker>
            );
          })}

          {/* User GPS Pin */}
          {userLocation && (
            <AdvancedMarker
              position={{ lat: userLocation.lat, lng: userLocation.lng }}
              title="Your location"
              zIndex={100}
            >
              <div className="flex flex-col items-center select-none">
                <span className="w-3.5 h-3.5 rounded-full bg-cyan-accent border-2 border-canvas" />
                <span className="mt-1 px-2 py-0.5 rounded-full bg-card-glass backdrop-blur-md border border-hairline text-ink text-[10px] font-medium leading-none">
                  {userLocation.label ?? 'You'}
                </span>
              </div>
            </AdvancedMarker>
          )}
        </GoogleMap>
      )}

      {/* Subtle Frosted Map Edge Controls (tucked cleanly below top bar in full-bleed mode) */}
      <div
        className={`absolute right-4 z-20 flex flex-col items-end gap-2 ${
          fillViewport ? 'top-[68px]' : 'top-3'
        }`}
      >
        <div className="inline-flex items-center p-0.5 rounded-full bg-card-glass backdrop-blur-xl border border-hairline">
          <button
            type="button"
            onClick={() => setViewMode('3d-nav')}
            className={`h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === '3d-nav'
                ? 'bg-ink text-canvas'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Box className="w-3 h-3 shrink-0" />
            <span>3D Nav</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('2d')}
            className={`h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === '2d'
                ? 'bg-ink text-canvas'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Compass className="w-3 h-3 shrink-0" />
            <span>2D</span>
          </button>

          {webGL2Ready && (
            <button
              type="button"
              onClick={handleToggleSatellite3D}
              className={`h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'satellite-3d'
                  ? 'bg-ink text-canvas'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Globe className="w-3 h-3 shrink-0" />
              <span>3D Sat</span>
            </button>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          {viewMode === '3d-nav' && (
            <>
              <button
                type="button"
                onClick={() => setHeading((h) => h - 30)}
                aria-label="Rotate map left"
                title="Rotate left"
                className="w-9 h-9 rounded-full bg-card-glass backdrop-blur-xl border border-hairline text-ink hover:bg-card inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setHeading((h) => h + 30)}
                aria-label="Rotate map right"
                title="Rotate right"
                className="w-9 h-9 rounded-full bg-card-glass backdrop-blur-xl border border-hairline text-ink hover:bg-card inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              if (viewMode === '3d-nav') setHeading(DEFAULT_3D_HEADING);
              setRecenterSignal((n) => n + 1);
            }}
            aria-label="Recenter corridor"
            title="Recenter corridor"
            className="w-9 h-9 rounded-full bg-card-glass backdrop-blur-xl border border-hairline text-ink hover:bg-card inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <LocateFixed className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
