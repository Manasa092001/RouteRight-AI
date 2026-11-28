import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { LiveGpsFix, RouteItem, TrafficLight, VehicleId } from '../types';

export interface NavVehicleMarker {
  vehicle: VehicleId;
  lat: number;
  lng: number;
  headingDeg: number;
  isSimulated: boolean;
}

interface Props {
  routes: RouteItem[];
  selectedRouteId: string | null;
  liveGps?: LiveGpsFix | null;
  focusGpsNonce?: number;
  navVehicle?: NavVehicleMarker | null;
  navigationMode?: boolean;
  completedCoords?: [number, number][];
  followVehicle?: boolean;
  recenterNonce?: number;
  onUserMapInteract?: () => void;
  ambulancePosition?: [number, number] | null;
  pinPickMode?: boolean;
  onPickMapDestination?: (lat: number, lng: number) => void;
  onSelectRoute: (routeId: string) => void;
}

const TRAFFIC_LIGHT_COLORS: Record<TrafficLight, string> = {
  green: '#22C55E',  // GREEN — Suitable based on available evidence
  orange: '#F59E0B', // ORANGE — Caution or uncertain accessibility
  red: '#EF4444',    // RED — Evidence-supported incompatibility
};

function resolveTrafficLight(route: RouteItem): TrafficLight {
  if (route.traffic_light) return route.traffic_light;
  if (route.rating === 'Suitable') return 'green';
  if (route.rating === 'Unsuitable') return 'red';
  return 'orange';
}

/** Recognizable top-down/profile SVG glyphs for each of the 6 motorized vehicle categories. */
function buildVehicleMarkerIcon(vehicle: VehicleId, headingDeg: number, isDemo = false): L.DivIcon {
  const palette: Record<VehicleId, { bg: string; svg: string }> = {
    bike: {
      bg: '#0284c7',
      svg: '<path d="M12 3v18M9 6h6M10 18h4" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="11" r="2.2" fill="#fff"/>',
    },
    auto: {
      bg: '#d97706',
      svg: '<path d="M8 17V9c0-2.5 1.8-4.5 4-4.5s4 2 4 4.5v8z" fill="#fff"/><rect x="9.5" y="7" width="5" height="3.2" rx="1" fill="#1e293b"/>',
    },
    car: {
      bg: '#2563eb',
      svg: '<rect x="7.5" y="4.5" width="9" height="15" rx="3" fill="#fff"/><rect x="9" y="7.5" width="6" height="3" rx="1" fill="#1e293b"/><rect x="9" y="13.5" width="6" height="2.2" rx="0.8" fill="#1e293b"/>',
    },
    bus: {
      bg: '#059669',
      svg: '<rect x="7" y="3" width="10" height="18" rx="2" fill="#fff"/><rect x="8.5" y="5" width="7" height="3" rx="0.8" fill="#064e3b"/><rect x="8.5" y="16" width="7" height="2" rx="0.5" fill="#064e3b"/>',
    },
    truck: {
      bg: '#ea580c',
      svg: '<rect x="7" y="9" width="10" height="12" rx="1.2" fill="#fff"/><rect x="8" y="3.5" width="8" height="5" rx="1.2" fill="#fed7aa"/><rect x="9" y="4.8" width="6" height="2" rx="0.6" fill="#7c2d12"/>',
    },
    ambulance: {
      bg: '#dc2626',
      svg: '<rect x="7.5" y="4" width="9" height="16" rx="2.2" fill="#fff"/><path d="M12 8.5v5M9.5 11h5" stroke="#dc2626" stroke-width="2.2" stroke-linecap="round"/>',
    },
  };

  const { bg, svg } = palette[vehicle] ?? palette.car;
  const ring = isDemo ? '2px dashed #fbbf24' : '2.5px solid #ffffff';
  const html = `
    <div data-testid="vehicle-map-marker-${vehicle}" style="
      width:38px;height:38px;border-radius:9999px;background:${bg};
      border:${ring};box-shadow:0 3px 10px rgba(0,0,0,0.35);
      display:flex;align-items:center;justify-content:center;
      transform:rotate(${Math.round(headingDeg)}deg);transition:transform 0.35s linear;
    ">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none">${svg}</svg>
    </div>`;

  return L.divIcon({
    html,
    className: 'rr-vehicle-marker',
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });
}

/**
 * Interactive Leaflet + OpenStreetMap map displaying:
 * - Traffic-light colour-coded alternative routes (Green / Orange / Red)
 * - Rotating vehicle-specific SVG marker during active navigation
 * - Live browser GPS marker + accuracy circle when planning from GPS
 * - Moving Ambulance SVG marker when Emergency Corridor is active
 */
export const RouteMap: React.FC<Props> = ({
  routes,
  selectedRouteId,
  liveGps,
  focusGpsNonce = 0,
  navVehicle = null,
  navigationMode = false,
  completedCoords = [],
  followVehicle = false,
  recenterNonce = 0,
  onUserMapInteract,
  ambulancePosition = null,
  pinPickMode = false,
  onPickMapDestination,
  onSelectRoute,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const lastFocusNonceRef = useRef(0);
  const lastRecenterNonceRef = useRef(0);
  const navCameraInitializedRef = useRef(false);
  const pinPickRef = useRef(pinPickMode);
  const onPickRef = useRef(onPickMapDestination);
  const onInteractRef = useRef(onUserMapInteract);
  pinPickRef.current = pinPickMode;
  onPickRef.current = onPickMapDestination;
  onInteractRef.current = onUserMapInteract;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = navVehicle
      ? [navVehicle.lat, navVehicle.lng]
      : [20.5937, 78.9629];
    const initialZoom = navigationMode ? 17 : 5;

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: !navigationMode,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (pinPickRef.current && onPickRef.current) {
        onPickRef.current(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    });
    map.on('dragstart', () => {
      onInteractRef.current?.();
    });
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      navCameraInitializedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const allLatLngs: L.LatLngExpression[] = [];

    const ordered = [...routes].sort((a, b) => {
      if (a.id === selectedRouteId) return 1;
      if (b.id === selectedRouteId) return -1;
      return 0;
    });

    ordered.forEach((route) => {
      if (!route.coordinates.length) return;
      const isSelected = route.id === selectedRouteId;
      const light = resolveTrafficLight(route);
      const color = TRAFFIC_LIGHT_COLORS[light];

      const polyline = L.polyline(route.coordinates, {
        color,
        weight: isSelected || route.recommended ? 7 : 5,
        opacity: isSelected ? 0.96 : 0.72,
        dashArray: light === 'red' ? '8 8' : route.rating === 'Uncertain' ? '6 6' : undefined,
      });

      polyline.bindTooltip(
        `${route.name} · ${light.toUpperCase()} (${route.distance_km} km, ${route.duration_min} min)`,
        { sticky: true }
      );
      polyline.on('click', () => onSelectRoute(route.id));
      polyline.addTo(group);

      route.coordinates.forEach((pt) => allLatLngs.push(pt));
    });

    // Distinguish completed route stretch during active navigation
    if (navigationMode && completedCoords.length >= 2) {
      L.polyline(completedCoords, {
        color: '#94a3b8',
        weight: 6,
        opacity: 0.85,
      }).addTo(group);
    }

    const first = routes[0];
    if (first && first.coordinates.length >= 2) {
      const startPt = first.coordinates[0];
      const endPt = first.coordinates[first.coordinates.length - 1];

      L.circleMarker(startPt, {
        radius: 7,
        color: '#ffffff',
        weight: 3,
        fillColor: '#16a34a',
        fillOpacity: 1,
      })
        .bindTooltip('Start', { direction: 'top' })
        .addTo(group);

      L.circleMarker(endPt, {
        radius: 7,
        color: '#ffffff',
        weight: 3,
        fillColor: '#2563eb',
        fillOpacity: 1,
      })
        .bindTooltip('Destination', { direction: 'top' })
        .addTo(group);
    }

    // Active Navigation Vehicle-Specific Rotating SVG Marker
    if (navVehicle && Number.isFinite(navVehicle.lat) && Number.isFinite(navVehicle.lng)) {
      L.marker([navVehicle.lat, navVehicle.lng], {
        icon: buildVehicleMarkerIcon(navVehicle.vehicle, navVehicle.headingDeg, navVehicle.isSimulated),
        zIndexOffset: 900,
      })
        .bindTooltip(
          `${navVehicle.isSimulated ? 'Simulated ' : ''}${navVehicle.vehicle.toUpperCase()}`,
          { direction: 'top' }
        )
        .addTo(group);
    } else if (liveGps && Number.isFinite(liveGps.lat) && Number.isFinite(liveGps.lng)) {
      const gpsLatLng: [number, number] = [liveGps.lat, liveGps.lng];
      const radiusM = Math.min(Math.max(liveGps.accuracyMeters || 25, 10), 2500);

      L.circle(gpsLatLng, {
        radius: radiusM,
        color: '#2563eb',
        weight: 1.5,
        fillColor: '#3b82f6',
        fillOpacity: 0.14,
      }).addTo(group);

      L.circleMarker(gpsLatLng, {
        radius: 9,
        color: '#ffffff',
        weight: 3,
        fillColor: '#2563eb',
        fillOpacity: 1,
      })
        .bindTooltip(
          `Your Live GPS (${liveGps.lat.toFixed(5)}, ${liveGps.lng.toFixed(5)} · ±${Math.round(
            liveGps.accuracyMeters
          )} m)`,
          { direction: 'top' }
        )
        .addTo(group);

      if (routes.length === 0) {
        allLatLngs.push(gpsLatLng);
      }
    }

    // Active Demo Ambulance SVG Marker
    if (ambulancePosition && ambulancePosition.length === 2) {
      L.marker(ambulancePosition, {
        icon: buildVehicleMarkerIcon('ambulance', 0, true),
        zIndexOffset: 1000,
      })
        .bindTooltip('Demo Ambulance', { permanent: true, direction: 'top' })
        .addTo(group);
      allLatLngs.push(ambulancePosition);
    }

    // Active Navigation Camera: ALWAYS stay at street-level zoom (~17), never fitBounds to whole India!
    if (navigationMode && navVehicle) {
      const targetLatLng = L.latLng(navVehicle.lat, navVehicle.lng);
      const computeLowerMiddleCenter = (zoomLevel: number) => {
        try {
          const size = map.getSize();
          const pt = map.project(targetLatLng, zoomLevel);
          // Shift camera slightly ahead (upward on screen) so vehicle sits in lower-middle (~62%)
          const offsetPt = L.point(pt.x, pt.y - Math.round(size.y * 0.12));
          return map.unproject(offsetPt, zoomLevel);
        } catch {
          return targetLatLng;
        }
      };

      if (!navCameraInitializedRef.current) {
        navCameraInitializedRef.current = true;
        const navZoom = 17;
        map.setView(computeLowerMiddleCenter(navZoom), navZoom, { animate: false });
      } else if (recenterNonce > lastRecenterNonceRef.current) {
        lastRecenterNonceRef.current = recenterNonce;
        const navZoom = Math.max(map.getZoom(), 17);
        map.setView(computeLowerMiddleCenter(navZoom), navZoom, { animate: true });
      } else if (followVehicle) {
        const curZoom = map.getZoom() < 16 ? 17 : map.getZoom();
        if (map.getZoom() < 16) {
          map.setView(computeLowerMiddleCenter(curZoom), curZoom, { animate: true });
        } else {
          map.panTo(computeLowerMiddleCenter(curZoom), { animate: true, duration: 0.45 });
        }
      }
      // When followVehicle is false (user manually panned/zoomed) or arrived, preserve current camera!
    } else if (focusGpsNonce > lastFocusNonceRef.current && liveGps) {
      lastFocusNonceRef.current = focusGpsNonce;
      map.setView([liveGps.lat, liveGps.lng], 15);
    } else if (allLatLngs.length === 1 && liveGps) {
      map.setView([liveGps.lat, liveGps.lng], 15);
    } else if (allLatLngs.length > 1) {
      map.fitBounds(L.latLngBounds(allLatLngs), { padding: [36, 36], maxZoom: 16 });
    }
  }, [
    routes,
    selectedRouteId,
    liveGps,
    focusGpsNonce,
    navVehicle,
    navigationMode,
    completedCoords,
    followVehicle,
    recenterNonce,
    ambulancePosition,
    onSelectRoute,
  ]);

  // Expose current zoom on DOM container for QA verification
  const currentZoomAttr = mapRef.current ? Math.round(mapRef.current.getZoom()) : navigationMode ? 17 : 5;

  if (navigationMode) {
    return (
      <div
        data-testid="route-map-wrapper"
        data-zoom={currentZoomAttr}
        className="relative h-full w-full overflow-hidden bg-slate-200 dark:bg-slate-900"
      >
        <div
          ref={containerRef}
          data-testid="route-map"
          className="h-full w-full"
          aria-label="Active navigation map"
        />
      </div>
    );
  }

  return (
    <div
      data-testid="route-map-wrapper"
      data-zoom={currentZoomAttr}
      className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-200/70 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div
        ref={containerRef}
        data-testid="route-map"
        className="h-[320px] w-full sm:h-[400px]"
        aria-label="Interactive route and live location map"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white/95 px-4 py-2 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
            Green (Suitable)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
            Orange (Caution / Uncertain)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
            Red (Incompatible)
          </span>
        </div>
        {navVehicle ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400">
            {navVehicle.isSimulated ? 'Simulated' : 'Live'} {navVehicle.vehicle}
          </span>
        ) : liveGps ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
            Live GPS
          </span>
        ) : null}
      </div>
    </div>
  );
};
