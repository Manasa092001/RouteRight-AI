/**
 * Purpose: Interactive Leaflet map for Phase 4 Smart Emergency Corridor visualization.
 * Use cases: Renders the confirmed ambulance route, active forward alert corridor,
 * live simulated ambulance marker, and participating simulated drivers color-coded
 * by deterministic targeting status (alerted ahead vs. behind vs. unrelated road).
 */

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { EmergencyCorridorSnapshot } from '../../../shared/emergencyTypes';
import type { RoadNetworkSegment } from '../../../shared/navigationTypes';

interface EmergencyCorridorMapProps {
  segments: readonly RoadNetworkSegment[];
  snapshot: EmergencyCorridorSnapshot | null;
  highlightDriverId?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function EmergencyCorridorMap({
  segments,
  snapshot,
  highlightDriverId,
}: EmergencyCorridorMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [12.9735, 77.6095],
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors · Simulated Emergency Corridor',
      maxZoom: 18,
    }).addTo(map);

    const tilePane = map.getPane('tilePane');
    if (tilePane) {
      tilePane.style.filter = 'brightness(0.72) contrast(1.08) saturate(0.75)';
    }

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: L.LatLngExpression[] = [];

    // 1. Base demonstration road segments
    for (const seg of segments) {
      const pts = seg.geometry.map((p): [number, number] => [p.lat, p.lng]);
      pts.forEach((pt) => bounds.push(pt));
      L.polyline(pts, {
        color: '#475569',
        weight: 3,
        opacity: 0.45,
      }).addTo(group);
    }

    const journey = snapshot?.activeJourney;
    if (journey && journey.status === 'active') {
      // 2. Confirmed Ambulance Route
      const routePts = journey.confirmedRoute.geometry.map((p): [number, number] => [p.lat, p.lng]);
      L.polyline(routePts, {
        color: '#38bdf8',
        weight: 5,
        opacity: 0.75,
      }).addTo(group);

      // 3. Active Forward Alert Corridor
      const corridorPts = journey.alertCorridorGeometry.map((p): [number, number] => [p.lat, p.lng]);
      if (corridorPts.length >= 2) {
        L.polyline(corridorPts, {
          color: '#f43f5e',
          weight: 7,
          opacity: 0.9,
        })
          .bindPopup(
            `<div style="font-size:12px;color:#0f172a;">
              <strong style="color:#be123c;">Active Alert Corridor (Demo)</strong><br/>
              Only drivers ahead on this corridor receive advance notifications.
            </div>`,
          )
          .addTo(group);
      }

      // 4. Simulated Ambulance Position
      const ambPt: [number, number] = [
        journey.ambulanceCoordinates.lat,
        journey.ambulanceCoordinates.lng,
      ];
      L.circleMarker(ambPt, {
        radius: 10,
        color: '#ffffff',
        weight: 3,
        fillColor: '#e11d48',
        fillOpacity: 1,
      })
        .bindPopup(
          `<div style="font-size:12px;color:#0f172a;">
            <strong style="color:#be123c;">Simulated Ambulance</strong><br/>
            <span>Segment: ${escapeHtml(journey.currentSegmentName)}</span><br/>
            <span>Progress: ${journey.ambulanceDistanceKm} / ${journey.confirmedRoute.totalDistanceKm} km (demo)</span>
          </div>`,
        )
        .addTo(group);
    }

    // 5. Participating Simulated Drivers
    for (const ev of snapshot?.targetEvaluations ?? []) {
      const isHighlighted = ev.driverId === highlightDriverId;
      const fillColor = ev.shouldAlert
        ? '#f59e0b'
        : ev.reason === 'unrelated_road'
          ? '#64748b'
          : '#2dd4bf';

      L.circleMarker([ev.coordinates.lat, ev.coordinates.lng], {
        radius: isHighlighted ? 10 : 7.5,
        color: isHighlighted ? '#fef08a' : '#07111e',
        weight: isHighlighted ? 3 : 2,
        fillColor,
        fillOpacity: 0.95,
      })
        .bindPopup(
          `<div style="font-size:12px;color:#0f172a;max-width:240px;">
            <strong>${escapeHtml(ev.label)}</strong><br/>
            <span>Language: <strong>${escapeHtml(ev.preferredLanguage)}</strong></span><br/>
            <span>Segment: ${escapeHtml(ev.segmentName)} (${ev.direction})</span><br/>
            <span>Status: <strong>${ev.shouldAlert ? 'ALERTED AHEAD' : ev.reason.replace(/_/g, ' ')}</strong></span>
          </div>`,
        )
        .addTo(group);
    }

    if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 15 });
    }
  }, [segments, snapshot, highlightDriverId]);

  return (
    <div className="rounded-xl border border-slate-700/60 bg-[#081423] overflow-hidden">
      <div
        ref={containerRef}
        className="w-full h-[340px] sm:h-[400px] z-0"
        aria-label="Simulated Smart Emergency Corridor Map"
      />
      <div className="border-t border-slate-800/80 bg-[#0A1626] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-rose-600 border-2 border-white inline-block" />
            Simulated Ambulance
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-1 rounded bg-rose-500 inline-block" />
            Active Alert Corridor
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
            Driver Alerted Ahead
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-500 inline-block" />
            Not Alerted (Unrelated/Behind)
          </span>
        </div>
        <span className="font-mono text-slate-400">Simulated Demonstration Data</span>
      </div>
    </div>
  );
}
