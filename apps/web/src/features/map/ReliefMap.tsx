import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  haversineDistanceKm,
  type Claim,
  type CollectionPoint,
  type ShelterRequest,
} from '@blanketrun/shared';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';

export interface ReliefMapProps {
  collectionPoints: CollectionPoint[];
  shelterRequests: ShelterRequest[];
  claims?: Claim[];
  selectedCpId: string | null;
  onSelectCollectionPoint: (cpId: string) => void;
}

const URGENCY_TONE: Record<ShelterRequest['urgency'], BadgeTone> = {
  HIGH: 'danger',
  MEDIUM: 'warn',
  LOW: 'success',
};

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getShelterPinColor(req: ShelterRequest): string {
  if (req.needStatus === 'CANCELLED' || req.needStatus === 'FULFILLED') {
    return '#64748b';
  }
  if (req.urgency === 'HIGH') return '#b91c1c';
  if (req.urgency === 'MEDIUM') return '#d97706';
  return '#15803d';
}

export function ReliefMap({
  collectionPoints,
  shelterRequests,
  claims = [],
  selectedCpId,
  onSelectCollectionPoint,
}: ReliefMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const activeCp = useMemo(() => {
    return (
      collectionPoints.find((cp) => cp.cpId === selectedCpId) ??
      collectionPoints[0] ??
      null
    );
  }, [collectionPoints, selectedCpId]);

  const rankedShelters = useMemo(() => {
    return shelterRequests
      .map((req) => ({
        request: req,
        distanceKm: activeCp ? haversineDistanceKm(activeCp, req) : null,
      }))
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  }, [activeCp, shelterRequests]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [28.6139, 77.209],
      zoom: 12,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Re-render CollectionPoint and ShelterRequest pins when data changes
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    for (const cp of collectionPoints) {
      const isSelected = activeCp?.cpId === cp.cpId;
      boundsPoints.push([cp.lat, cp.lng]);

      const marker = L.circleMarker([cp.lat, cp.lng], {
        radius: isSelected ? 10 : 8,
        color: '#1e3a8a',
        weight: isSelected ? 3 : 2,
        fillColor: '#1d4ed8',
        fillOpacity: 0.9,
      });

      marker.bindPopup(
        `<strong>${escapeHtml(cp.name)}</strong><br/>` +
          `CollectionPoint (${escapeHtml(cp.cpId)})<br/>` +
          `${escapeHtml(cp.address)}`,
      );
      marker.on('click', () => onSelectCollectionPoint(cp.cpId));
      marker.addTo(layerGroup);
    }

    for (const req of shelterRequests) {
      boundsPoints.push([req.lat, req.lng]);
      const pinColor = getShelterPinColor(req);
      const distKm = activeCp ? haversineDistanceKm(activeCp, req) : null;

      const marker = L.circleMarker([req.lat, req.lng], {
        radius: 8,
        color: '#0f172a',
        weight: 2,
        fillColor: pinColor,
        fillOpacity: 0.9,
      });

      marker.bindPopup(
        `<strong>${escapeHtml(req.shelterName)}</strong><br/>` +
          `ShelterRequest · ${escapeHtml(req.category)} (${escapeHtml(req.urgency)} / ${escapeHtml(req.needStatus)})<br/>` +
          `Need: ${req.needQty} · Allocated: ${req.allocatedQty} · Delivered: ${req.deliveredQty}` +
          (distKm !== null
            ? `<br/>Distance from ${escapeHtml(activeCp?.name ?? 'selected point')}: <strong>${distKm.toFixed(2)} km</strong>`
            : ''),
      );
      marker.addTo(layerGroup);

      if (activeCp && req.needStatus !== 'CANCELLED') {
        L.polyline(
          [
            [activeCp.lat, activeCp.lng],
            [req.lat, req.lng],
          ],
          {
            color: pinColor,
            weight: 1.5,
            opacity: 0.45,
            dashArray: '4 6',
          },
        ).addTo(layerGroup);
      }
    }

    const cpById = new Map(collectionPoints.map((cp) => [cp.cpId, cp]));
    const reqById = new Map(shelterRequests.map((req) => [req.requestId, req]));
    for (const claim of claims) {
      if (claim.status !== 'CLAIMED' && claim.status !== 'PICKED_UP' && claim.status !== 'IN_TRANSIT') {
        continue;
      }
      const cp = cpById.get(claim.cpId);
      const req = reqById.get(claim.requestId);
      if (!cp || !req) continue;
      const isReroute = claim.rerouteRequired && claim.surplusQty > 0;
      const routeLine = L.polyline(
        [
          [cp.lat, cp.lng],
          [req.lat, req.lng],
        ],
        {
          color: isReroute ? '#dc2626' : '#1d4ed8',
          weight: isReroute ? 4 : 3,
          opacity: 0.85,
        },
      );
      routeLine.bindPopup(
        `<strong>${escapeHtml(claim.volunteerName)}</strong> (${escapeHtml(claim.status)})<br/>` +
          `Carrying ${claim.qty} ${escapeHtml(claim.category)} → ${escapeHtml(req.shelterName)}` +
          (isReroute ? `<br/><strong>SURPLUS_REROUTE_REQUIRED: ${claim.surplusQty}</strong>` : ''),
      );
      routeLine.addTo(layerGroup);
    }

    if (boundsPoints.length > 0) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        padding: [28, 28],
        maxZoom: 14,
      });
    }
  }, [activeCp, claims, collectionPoints, shelterRequests, onSelectCollectionPoint]);

  return (
    <Card
      title="Interactive Relief Map"
      subtitle={
        activeCp
          ? `Haversine distance calculated from ${activeCp.name} (${activeCp.cpId})`
          : 'OpenStreetMap pins for CollectionPoints and ShelterRequests'
      }
      headerAction={<Badge tone="info">OpenStreetMap ($0)</Badge>}
    >
      <div
        className="mb-3 flex flex-wrap items-center gap-3 text-xs text-slate-700"
        aria-label="Map legend"
      >
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-full bg-blue-700"
          />
          CollectionPoint
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-full bg-red-700"
          />
          HIGH urgency
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-full bg-amber-600"
          />
          MEDIUM urgency
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-full bg-green-700"
          />
          LOW urgency
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-full bg-slate-500"
          />
          FULFILLED / CANCELLED
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-0.5 w-4 bg-blue-700"
          />
          Active Volunteer Route
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-1 w-4 bg-red-600"
          />
          Reroute Needed
        </span>
      </div>

      <div
        ref={containerRef}
        role="region"
        aria-label="Interactive map of CollectionPoints and ShelterRequests"
        className="h-72 w-full rounded-lg border border-slate-300 bg-slate-100"
      />

      {rankedShelters.length > 0 && (
        <div className="mt-3">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">
            Haversine Distances from{' '}
            {activeCp ? activeCp.name : 'CollectionPoint'}
          </h3>
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 text-xs">
            {rankedShelters.map(({ request, distanceKm }) => (
              <li
                key={request.requestId}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
              >
                <span className="font-semibold text-slate-900">
                  {request.shelterName}{' '}
                  <span className="font-normal text-slate-600">
                    ({request.category})
                  </span>
                </span>
                <div className="flex items-center gap-2">
                  <Badge tone={URGENCY_TONE[request.urgency]}>
                    {request.urgency}
                  </Badge>
                  <Badge tone="neutral" mono>
                    {distanceKm !== null ? `${distanceKm.toFixed(2)} km` : '—'}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}