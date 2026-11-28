/**
 * Purpose: Interactive Leaflet map component for RouteRight AI Phase 3 Vehicle-Aware Navigation.
 * Use cases: Renders the clearly labelled demonstration road network over OpenStreetMap tiles,
 * highlights recommended, alternative, and excluded corridors, and displays interactive markers
 * for origin, destination, predictive bottlenecks, and last-mile access points.
 */

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type {
  NavigationRouteResponse,
  RoadNetworkNode,
  RoadNetworkSegment,
} from '../../../shared/navigationTypes';

interface NavigationMapProps {
  nodes: readonly RoadNetworkNode[];
  segments: readonly RoadNetworkSegment[];
  routeResponse: NavigationRouteResponse | null;
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string) => void;
  pinDropMode?: boolean;
  droppedPin?: { lat: number; lng: number; label?: string } | null;
  onDropDestinationPin?: (coords: { lat: number; lng: number }) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders the interactive Leaflet map with vehicle-aware corridors and bottleneck overlays.
 */
export function NavigationMap({
  nodes,
  segments,
  routeResponse,
  selectedRouteId,
  onSelectRoute,
  pinDropMode = false,
  droppedPin = null,
  onDropDestinationPin,
}: NavigationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const pinDropCallbackRef = useRef(onDropDestinationPin);
  const pinDropModeRef = useRef(pinDropMode);

  useEffect(() => {
    pinDropCallbackRef.current = onDropDestinationPin;
    pinDropModeRef.current = pinDropMode;
    if (containerRef.current) {
      containerRef.current.style.cursor = pinDropMode ? 'crosshair' : '';
    }
  }, [onDropDestinationPin, pinDropMode]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = L.map(containerRef.current, {
      center: [12.9718, 77.6095],
      zoom: 14,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors · Demonstration Road Graph',
      maxZoom: 18,
    }).addTo(map);

    const tilePane = map.getPane('tilePane');
    if (tilePane) {
      tilePane.style.filter = 'brightness(0.72) contrast(1.08) saturate(0.75)';
    }

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayGroupRef.current = group;

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (pinDropModeRef.current && pinDropCallbackRef.current) {
        pinDropCallbackRef.current({
          lat: Number(ev.latlng.lat.toFixed(6)),
          lng: Number(ev.latlng.lng.toFixed(6)),
        });
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
      overlayGroupRef.current = null;
    };
  }, []);

  // Re-render road graph, candidate routes, bottlenecks, and last-mile markers
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) {
      return;
    }

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    const isDemoGraph = routeResponse?.providerMode === 'demonstration_graph';

    // 1. Base demonstration road network edges (ONLY shown in explicit demonstration_graph mode)
    if (isDemoGraph) {
      for (const seg of segments) {
        const latlngs = seg.geometry.map((p): [number, number] => [p.lat, p.lng]);
        for (const pt of latlngs) boundsPoints.push(pt);
        L.polyline(latlngs, {
          color: seg.baselineVerified ? '#475569' : '#64748b',
          weight: 3,
          opacity: 0.45,
          dashArray: seg.baselineVerified ? undefined : '4 6',
        })
          .bindPopup(
            `<div style="font-size:12px;color:#0f172a;">
              <strong>${escapeHtml(seg.name)}</strong><br/>
              <span>${seg.distanceKm} km · ~${seg.baseDurationMin} min (demo)</span><br/>
              <span>${seg.baselineVerified ? 'Baseline verified' : 'Unverified segment'}</span>
            </div>`,
          )
          .addTo(group);
      }
    }

    // 2. Excluded routes (dashed crimson)
    if (routeResponse) {
      for (const route of routeResponse.excludedRoutes) {
        const isSelected = route.routeId === selectedRouteId;
        const latlngs = route.geometry.map((p): [number, number] => [p.lat, p.lng]);
        const line = L.polyline(latlngs, {
          color: '#f43f5e',
          weight: isSelected ? 6 : 3.5,
          opacity: isSelected ? 0.95 : 0.65,
          dashArray: '7 7',
        })
          .bindPopup(
            `<div style="font-size:12px;color:#0f172a;max-width:240px;">
              <strong>Excluded: ${escapeHtml(route.corridorName)}</strong><br/>
              <span>${route.totalDistanceKm} km (demo)</span><br/>
              <span style="color:#be123c;">${escapeHtml(route.exclusionReasons[0] ?? 'Incompatible for selected vehicle')}</span>
            </div>`,
          )
          .addTo(group);
        line.on('click', () => onSelectRoute(route.routeId));
      }

      // 3. Compatible candidate routes (alternatives first, then active/recommended on top)
      const sortedCompatible = [...routeResponse.candidateRoutes].sort((a, b) => {
        const aSelected = a.routeId === selectedRouteId ? 1 : 0;
        const bSelected = b.routeId === selectedRouteId ? 1 : 0;
        return aSelected - bSelected;
      });

      for (const route of sortedCompatible) {
        const isSelected = route.routeId === selectedRouteId;
        const isRecommended = route.status === 'recommended' || route.rank === 1;
        const latlngs = route.geometry.map((p): [number, number] => [p.lat, p.lng]);

        // Exact 5-tier map color contract:
        // Teal = Recommended, Blue = Available alternative, Grey = Not recommended (specific concern),
        // Orange = Caution (uncertain conditions), Red = Excluded/Incompatible
        const color =
          route.status === 'recommended'
            ? '#2dd4bf'
            : route.status === 'caution'
              ? '#f59e0b'
              : route.status === 'not_recommended'
                ? '#94a3b8'
                : '#38bdf8';

        const statusLabel =
          route.status === 'recommended'
            ? 'Recommended'
            : route.status === 'not_recommended'
              ? 'Not Recommended'
              : route.status === 'caution'
                ? 'Caution'
                : `Available Alternative #${route.rank}`;

        const line = L.polyline(latlngs, {
          color,
          weight: isSelected ? 7 : isRecommended ? 5.5 : 4.5,
          opacity: isSelected ? 1 : route.status === 'not_recommended' ? 0.65 : 0.85,
        })
          .bindPopup(
            `<div style="font-size:12px;color:#0f172a;max-width:250px;">
              <strong>${statusLabel}: ${escapeHtml(route.corridorName)}</strong><br/>
              <span>${route.totalDistanceKm} km · ~${route.estimatedDurationMin} min</span><br/>
              <span>Heuristic Accessibility: ${route.scoreBreakdown.suitabilityScore}/100 · Evidence: ${route.evidenceCoveragePercent}%</span>
              ${route.notRecommendedReason ? `<br/><em style="color:#475569;">${escapeHtml(route.notRecommendedReason)}</em>` : ''}
            </div>`,
          )
          .addTo(group);
        for (const pt of latlngs) boundsPoints.push(pt);
        line.on('click', () => onSelectRoute(route.routeId));
      }

      // 4. Predictive Bottleneck warning markers
      for (const bn of routeResponse.allBottlenecks) {
        const markerColor = bn.severity === 'high' ? '#f43f5e' : '#f59e0b';
        L.circleMarker([bn.coordinates.lat, bn.coordinates.lng], {
          radius: 7,
          color: '#07111e',
          weight: 2,
          fillColor: markerColor,
          fillOpacity: 0.95,
        })
          .bindPopup(
            `<div style="font-size:12px;color:#0f172a;max-width:250px;">
              <strong style="color:${bn.severity === 'high' ? '#be123c' : '#b45309'};">Bottleneck: ${escapeHtml(bn.title)}</strong><br/>
              <span><strong>Segment:</strong> ${escapeHtml(bn.segmentName)}</span><br/>
              <span>${escapeHtml(bn.description)}</span>
              ${bn.ambulanceSpecificNote ? `<br/><em style="color:#b45309;">${escapeHtml(bn.ambulanceSpecificNote)}</em>` : ''}
            </div>`,
          )
          .addTo(group);
      }

      // 5. Last-mile access point markers
      for (const lm of routeResponse.lastMileAccessPoints) {
        L.circleMarker([lm.coordinates.lat, lm.coordinates.lng], {
          radius: 9,
          color: '#fef08a',
          weight: 2.5,
          fillColor: '#a855f7',
          fillOpacity: 0.95,
        })
          .bindPopup(
            `<div style="font-size:12px;color:#0f172a;max-width:250px;">
              <strong style="color:#6b21a8;">Last-Mile Staging Point</strong><br/>
              <strong>${escapeHtml(lm.nodeName)}</strong> (${lm.remainingDistanceKm} km from destination)<br/>
              <span>${escapeHtml(lm.verificationNotice)}</span>
            </div>`,
          )
          .addTo(group);
      }
    }

    // 6. Origin, Destination & Landmark nodes
    const nodesToRender =
      !isDemoGraph && routeResponse
        ? [routeResponse.origin, routeResponse.destination]
        : isDemoGraph
          ? nodes
          : [];

    for (const node of nodesToRender) {
      const isOrigin = routeResponse?.origin.id === node.id;
      const isDest = routeResponse?.destination.id === node.id;
      boundsPoints.push([node.coordinates.lat, node.coordinates.lng]);
      L.circleMarker([node.coordinates.lat, node.coordinates.lng], {
        radius: isOrigin || isDest ? 9 : 5,
        color: isOrigin ? '#2dd4bf' : isDest ? '#38bdf8' : '#cbd5e1',
        weight: isOrigin || isDest ? 3 : 1.5,
        fillColor: isOrigin ? '#0f766e' : isDest ? '#0369a1' : '#1e293b',
        fillOpacity: 1,
      })
        .bindPopup(
          `<div style="font-size:12px;color:#0f172a;">
            <strong>${escapeHtml(node.name)}</strong> ${isOrigin ? '(Start)' : isDest ? '(Destination)' : ''}<br/>
            <span>${escapeHtml(node.area)}</span><br/>
            <span>${escapeHtml(node.description)}</span>
          </div>`,
        )
        .addTo(group);
    }

    // 7. User-dropped or confirmed destination pin (before route is computed)
    if (droppedPin) {
      boundsPoints.push([droppedPin.lat, droppedPin.lng]);
      L.circleMarker([droppedPin.lat, droppedPin.lng], {
        radius: 10,
        color: '#fef08a',
        weight: 3,
        fillColor: '#0ea5e9',
        fillOpacity: 0.95,
      })
        .bindPopup(
          `<div style="font-size:12px;color:#0f172a;">
            <strong>Confirmed Destination Pin</strong><br/>
            <span>${escapeHtml(droppedPin.label ?? `${droppedPin.lat}, ${droppedPin.lng}`)}</span>
          </div>`,
        )
        .addTo(group);
    }

    if (boundsPoints.length > 0) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [28, 28], maxZoom: 15 });
    }
  }, [nodes, segments, routeResponse, selectedRouteId, onSelectRoute, droppedPin]);

  return (
    <div className="relative rounded-xl border border-slate-700/60 bg-[#081423] overflow-hidden">
      <div
        ref={containerRef}
        className="w-full h-[380px] sm:h-[440px] z-0"
        aria-label="Interactive vehicle-aware demonstration road network map"
      />

      {/* Explicit Demonstration & Map Legend Overlay */}
      <div className="border-t border-slate-800/80 bg-[#0A1626] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-1 rounded bg-teal-400 inline-block" />
            Recommended
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-1 rounded bg-sky-400 inline-block" />
            Alternative
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-1 rounded bg-slate-400 inline-block" />
            Not Recommended
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-1 rounded bg-amber-400 inline-block" />
            Caution
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 border-t-2 border-dashed border-rose-400 inline-block" />
            Incompatible
          </span>
        </div>
        <span className="text-slate-400 font-mono">
          {routeResponse?.providerMode === 'valhalla_osm'
            ? `Valhalla OSM · ${routeResponse.routingProfileUsed ?? 'Vehicle Profile'}`
            : routeResponse?.providerMode === 'osm_osrm'
              ? 'OpenStreetMap · OSRM Fallback'
              : 'Leaflet + OSM · Demonstration Graph'}
        </span>
      </div>
    </div>
  );
}
