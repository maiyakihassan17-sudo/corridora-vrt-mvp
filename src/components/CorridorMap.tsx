import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Box, RotateCcw } from 'lucide-react';
import type { CorridorBus, CorridorStop, ThemeMode } from '../types';
import { interpolateBusPosition } from '../corridorData';
import { GoogleCorridorMap3D, getGoogleMapsApiKey } from './GoogleCorridorMap3D';

interface CorridorMapProps {
  stops: CorridorStop[];
  buses: CorridorBus[];
  theme: ThemeMode;
  pickupStopId?: string;
  destinationStopId?: string;
  onSelectStop?: (stopId: string) => void;
  onSelectBus?: (busId: string) => void;
  userLocation?: { lat: number; lng: number; label?: string } | null;
  heightClass?: string;
  fillViewport?: boolean;
}

function getPalette(theme: ThemeMode) {
  return theme === 'dark'
    ? {
        canvas: '#0A0F1A',
        card: '#131A29',
        subtle: '#1A2334',
        border: 'rgba(255,255,255,0.08)',
        ink: '#F4F6FA',
        muted: '#94A3B8',
        cyan: '#00E5FF',
        teal: '#10B981',
        amber: '#F59E0B',
        terracotta: '#EF4444',
        cta: '#F4F6FA',
        ctaFg: '#0A0F1A',
        road: '#1E293B',
        grid: 'rgba(255,255,255,0.04)',
      }
    : {
        canvas: '#F3F4F6',
        card: '#FFFFFF',
        subtle: '#E5E7EB',
        border: 'rgba(10,15,26,0.09)',
        ink: '#0A0F1A',
        muted: '#475569',
        cyan: '#0284C7',
        teal: '#059669',
        amber: '#D97706',
        terracotta: '#DC2626',
        cta: '#0A0F1A',
        ctaFg: '#F4F6FA',
        road: '#CBD5E1',
        grid: 'rgba(15,23,42,0.06)',
      };
}

function OfflineCorridorFallback({
  stops,
  buses,
  theme,
  pickupStopId,
  destinationStopId,
  onSelectStop,
  onSelectBus,
}: {
  stops: CorridorStop[];
  buses: CorridorBus[];
  theme: ThemeMode;
  pickupStopId?: string;
  destinationStopId?: string;
  onSelectStop?: (stopId: string) => void;
  onSelectBus?: (busId: string) => void;
}) {
  const p = getPalette(theme);

  const bounds = useMemo(() => {
    const lats = stops.map((s) => s.lat);
    const lngs = stops.map((s) => s.lng);
    return {
      minLat: Math.min(...lats) - 0.015,
      maxLat: Math.max(...lats) + 0.015,
      minLng: Math.min(...lngs) - 0.02,
      maxLng: Math.max(...lngs) + 0.02,
    };
  }, [stops]);

  const project = (lat: number, lng: number) => {
    const x =
      52 +
      ((lng - bounds.minLng) / Math.max(0.001, bounds.maxLng - bounds.minLng)) * (720 - 104);
    const y =
      50 +
      ((bounds.maxLat - lat) / Math.max(0.001, bounds.maxLat - bounds.minLat)) * (320 - 100);
    return { x, y };
  };

  const pts = stops.map((s) => project(s.lat, s.lng));
  const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');

  return (
    <svg
      viewBox="0 0 720 320"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full block"
      role="img"
      aria-label="Corridor 1 map from Jikwoyi to Life Camp"
    >
      <defs>
        <pattern id="offline-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M 32 0 L 0 0 0 32" fill="none" stroke={p.grid} strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="720" height="320" fill={p.canvas} />
      <rect width="720" height="320" fill="url(#offline-grid)" />
      <path d="M 20 270 Q 260 220 700 85" fill="none" stroke={p.road} strokeWidth="5" />
      <path d={d} fill="none" stroke={p.card} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={p.cyan} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />

      {stops.map((stop, idx) => {
        const pt = pts[idx];
        const isPickup = stop.id === pickupStopId;
        const isDest = stop.id === destinationStopId;
        const active = isPickup || isDest || stop.waitingRiders > 0;
        const color = isPickup ? p.cta : isDest || stop.waitingRiders > 0 ? p.teal : p.muted;
        const showLabel = isPickup || isDest || idx === 0 || stop.isTerminal;
        return (
          <g
            key={stop.id}
            onClick={() => onSelectStop?.(stop.id)}
            style={{ cursor: onSelectStop ? 'pointer' : 'default' }}
          >
            <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
            <circle cx={pt.x} cy={pt.y} r={active ? 6 : 4} fill={color} stroke={p.canvas} strokeWidth="2" />
            {showLabel && (
              <g transform={`translate(${pt.x}, ${pt.y + (idx % 2 === 0 ? 18 : -12)})`}>
                <rect
                  x={-stop.name.length * 3.1 - 6}
                  y={-9}
                  width={stop.name.length * 6.2 + 12}
                  height={15}
                  rx="4"
                  fill={p.card}
                  stroke={p.border}
                  strokeWidth="0.8"
                />
                <text
                  textAnchor="middle"
                  y="2"
                  fill={p.ink}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="Inter, system-ui, sans-serif"
                >
                  {stop.name}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {buses.map((bus) => {
        const [lat, lng] = interpolateBusPosition(stops, bus.positionIndex);
        const pt = project(lat, lng);
        const isFull = bus.boarded >= bus.capacity;
        const fill = isFull ? p.terracotta : p.cta;
        const fg = isFull ? p.canvas : p.ctaFg;
        return (
          <g
            key={bus.id}
            transform={`translate(${pt.x}, ${pt.y - 18})`}
            onClick={() => onSelectBus?.(bus.id)}
            style={{
              transition: 'transform 500ms linear',
              cursor: onSelectBus ? 'pointer' : 'default',
            }}
          >
            <rect x="-54" y="-11" width="108" height="21" rx="5" fill={fill} stroke={p.canvas} strokeWidth="1.5" />
            <text
              textAnchor="middle"
              y="2.5"
              fill={fg}
              fontSize="9"
              fontWeight="700"
              fontFamily="Inter, system-ui, sans-serif"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {bus.plate} · {isFull ? 'FULL' : `${bus.boarded}/${bus.capacity}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function CorridorMap({
  stops,
  buses,
  theme,
  pickupStopId,
  destinationStopId,
  onSelectStop,
  onSelectBus,
  userLocation,
  heightClass = 'h-[260px] sm:h-[320px] lg:h-[360px]',
  fillViewport = false,
}: CorridorMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const stopsGroupRef = useRef<L.LayerGroup | null>(null);
  const busesGroupRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const lineRef = useRef<L.Polyline | null>(null);
  const onSelectRef = useRef(onSelectStop);
  onSelectRef.current = onSelectStop;
  const onSelectBusRef = useRef(onSelectBus);
  onSelectBusRef.current = onSelectBus;

  const [tilted3D, setTilted3D] = useState(false);
  const [googleFailed, setGoogleFailed] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const tileErrorCountRef = useRef(0);
  const googleApiKey = useMemo(() => getGoogleMapsApiKey(), []);
  const useGoogle3D = Boolean(googleApiKey) && !googleFailed && !tilesFailed;

  const p = getPalette(theme);

  // Track browser offline/online state
  useEffect(() => {
    const goOffline = () => setTilesFailed(true);
    const goOnline = () => {
      tileErrorCountRef.current = 0;
      setTilesFailed(false);
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  // Initialize Leaflet map once (skipped when Google Maps 3D is active)
  useEffect(() => {
    if (useGoogle3D || tilesFailed || !containerRef.current || mapRef.current) return;

    try {
      const map = L.map(containerRef.current, {
        center: [9.0185, 7.5610],
        zoom: 12,
        zoomControl: false,
        scrollWheelZoom: false,
        attributionControl: true,
      });

      const stopsGroup = L.layerGroup().addTo(map);
      const busesGroup = L.layerGroup().addTo(map);
      const coords: [number, number][] = stops.map((s) => [s.lat, s.lng]);

      const spine = L.polyline(coords, {
        color: p.cyan,
        weight: 4,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);

      map.fitBounds(L.latLngBounds(coords), { padding: [28, 28], maxZoom: 13 });

      mapRef.current = map;
      tileLayerRef.current = null;
      stopsGroupRef.current = stopsGroup;
      busesGroupRef.current = busesGroup;
      lineRef.current = spine;

      const t = window.setTimeout(() => {
        if (!mapRef.current) return;
        map.invalidateSize();
        map.fitBounds(L.latLngBounds(coords), { padding: [28, 28], maxZoom: 13 });
      }, 140);

      return () => {
        window.clearTimeout(t);
        map.remove();
        mapRef.current = null;
        tileLayerRef.current = null;
        stopsGroupRef.current = null;
        busesGroupRef.current = null;
        lineRef.current = null;
      };
    } catch {
      setTilesFailed(true);
    }
  }, [useGoogle3D, tilesFailed]);

  // Swap tile layer & polyline tint when theme changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || useGoogle3D || tilesFailed) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    tileErrorCountRef.current = 0;
    const url =
      theme === 'dark'
        ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
        : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

    const layer = L.tileLayer(url, {
      attribution: '&copy; OSM &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 18,
    });

    let loadedAny = false;
    layer.on('tileload', () => {
      loadedAny = true;
    });

    layer.on('tileerror', () => {
      tileErrorCountRef.current += 1;
      if (tileErrorCountRef.current >= 2) {
        setTilesFailed(true);
      }
    });

    const blankTimeout = window.setTimeout(() => {
      if (!loadedAny) {
        setTilesFailed(true);
      }
    }, 4500);

    layer.addTo(map);
    layer.bringToBack();
    tileLayerRef.current = layer;

    if (lineRef.current) {
      lineRef.current.setStyle({ color: p.cyan });
    }

    return () => {
      window.clearTimeout(blankTimeout);
    };
  }, [theme, p.cyan, useGoogle3D, tilesFailed]);

  // Sync stop markers
  useEffect(() => {
    const group = stopsGroupRef.current;
    if (!group || useGoogle3D || tilesFailed) return;
    group.clearLayers();

    stops.forEach((stop) => {
      const isPickup = stop.id === pickupStopId;
      const isDest = stop.id === destinationStopId;
      const hasWaiting = stop.waitingRiders > 0;
      const size = isPickup || isDest ? 14 : hasWaiting ? 11 : 8;
      const dotColor = isPickup ? p.cta : isDest || hasWaiting ? p.teal : p.muted;

      const labelHtml =
        isPickup || isDest || stop.index === 0 || stop.isTerminal
          ? `<span style="position:absolute;top:${size + 3}px;left:50%;transform:translateX(-50%);background:${p.card};color:${p.ink};border:1px solid ${p.border};border-radius:4px;padding:1px 5px;font-size:10px;font-weight:600;white-space:nowrap;">${stop.name}</span>`
          : '';

      const icon = L.divIcon({
        className: 'corridora-stop-pin',
        html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${dotColor};border:2px solid ${p.canvas};"></span>
          ${labelHtml}
        </div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([stop.lat, stop.lng], { icon });
      marker.on('click', () => onSelectRef.current?.(stop.id));
      marker.addTo(group);
    });
  }, [stops, pickupStopId, destinationStopId, p, useGoogle3D, tilesFailed]);

  // Sync live moving bus markers labeled by plate number
  useEffect(() => {
    const group = busesGroupRef.current;
    if (!group || useGoogle3D || tilesFailed) return;
    group.clearLayers();

    buses.forEach((bus) => {
      const [lat, lng] = interpolateBusPosition(stops, bus.positionIndex);
      const isFull = bus.boarded >= bus.capacity;
      const bg = isFull ? p.terracotta : p.cta;
      const fg = isFull ? p.canvas : p.ctaFg;

      const icon = L.divIcon({
        className: 'corridora-bus-pin',
        html: `<div style="display:inline-flex;align-items:center;justify-content:center;width:max-content;transform:translate(-50%,-50%);padding:3px 8px;border-radius:6px;background:${bg};color:${fg};border:1.5px solid ${p.canvas};font-family:Inter,system-ui,sans-serif;font-size:10px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;">${bus.label} · ${isFull ? 'FULL' : `${bus.boarded}/${bus.capacity}`}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([lat, lng], { icon, zIndexOffset: isFull ? 600 : 500 });
      marker.on('click', () => onSelectBusRef.current?.(bus.id));
      marker.addTo(group);
    });
  }, [buses, stops, p, useGoogle3D, tilesFailed]);

  // Sync user GPS pin when available
  useEffect(() => {
    const map = mapRef.current;
    if (!map || useGoogle3D || tilesFailed) return;

    if (userMarkerRef.current) {
      map.removeLayer(userMarkerRef.current);
      userMarkerRef.current = null;
    }

    if (!userLocation) return;

    const icon = L.divIcon({
      className: 'corridora-user-pin',
      html: `<div style="position:relative;width:18px;height:18px;display:flex;align-items:center;justify-content:center;">
        <span style="position:absolute;inset:-4px;border-radius:9999px;border:2px solid ${p.teal};opacity:0.45;"></span>
        <span style="display:block;width:12px;height:12px;border-radius:9999px;background:${p.teal};border:2.5px solid ${p.canvas};"></span>
        <span style="position:absolute;top:20px;left:50%;transform:translateX(-50%);background:${p.card};color:${p.ink};border:1px solid ${p.border};border-radius:4px;padding:1px 5px;font-size:10px;font-weight:700;white-space:nowrap;">You</span>
      </div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });

    userMarkerRef.current = L.marker([userLocation.lat, userLocation.lng], {
      icon,
      zIndexOffset: 700,
    }).addTo(map);

    return () => {
      if (userMarkerRef.current && mapRef.current) {
        mapRef.current.removeLayer(userMarkerRef.current);
        userMarkerRef.current = null;
      }
    };
  }, [userLocation, p, useGoogle3D, tilesFailed]);

  const handleRecenter = () => {
    if (!mapRef.current) return;
    mapRef.current.invalidateSize();
    const coords: [number, number][] = stops.map((s) => [s.lat, s.lng]);
    mapRef.current.fitBounds(L.latLngBounds(coords), { padding: [28, 28], maxZoom: 13 });
  };

  if (useGoogle3D) {
    return (
      <GoogleCorridorMap3D
        stops={stops}
        buses={buses}
        theme={theme}
        pickupStopId={pickupStopId}
        destinationStopId={destinationStopId}
        userLocation={userLocation}
        onSelectStop={onSelectStop}
        onSelectBus={onSelectBus}
        onFatalError={() => setGoogleFailed(true)}
        heightClass={heightClass}
        fillViewport={fillViewport}
      />
    );
  }

  return (
    <div
      className={
        fillViewport
          ? 'relative isolate z-0 w-full h-full overflow-hidden bg-canvas'
          : 'relative isolate z-0 rounded-2xl border border-hairline bg-card overflow-hidden'
      }
    >
      <div
        className={`relative isolate z-0 w-full ${fillViewport ? 'h-full' : heightClass} overflow-hidden`}
        style={{ backgroundColor: p.canvas, perspective: '900px' }}
      >
        <div
          className="w-full h-full transition-transform duration-300 ease-out"
          style={{
            transform: tilted3D ? 'rotateX(28deg) scale(1.09)' : 'rotateX(0deg) scale(1)',
            transformOrigin: '50% 62%',
          }}
        >
          {tilesFailed ? (
            <OfflineCorridorFallback
              stops={stops}
              buses={buses}
              theme={theme}
              pickupStopId={pickupStopId}
              destinationStopId={destinationStopId}
              onSelectStop={onSelectStop}
              onSelectBus={onSelectBus}
            />
          ) : (
            <div
              ref={containerRef}
              className="w-full h-full relative z-0"
              style={
                theme === 'light'
                  ? { filter: 'sepia(0.10) brightness(0.97) contrast(0.97)' }
                  : undefined
              }
            />
          )}
        </div>
      </div>

      {/* Subtle frosted corner controls tucked along the right edge */}
      <div
        className={`absolute right-4 z-20 flex flex-col items-end gap-1.5 ${
          fillViewport ? 'top-[68px]' : 'top-3'
        }`}
      >
        <button
          type="button"
          onClick={() => setTilted3D((v) => !v)}
          aria-pressed={tilted3D}
          className={`h-8 px-3 rounded-full backdrop-blur-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            tilted3D
              ? 'bg-ink text-canvas border-transparent'
              : 'bg-card-glass border-hairline text-ink hover:bg-card'
          }`}
        >
          <Box className="w-3 h-3" />
          <span>3D Tilt</span>
        </button>

        {!tilesFailed && (
          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Recenter route"
            title="Recenter route"
            className="w-9 h-9 rounded-full border border-hairline bg-card-glass backdrop-blur-xl text-ink hover:bg-card inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
