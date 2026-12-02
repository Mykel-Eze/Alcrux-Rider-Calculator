import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const pin = (cls, letter) =>
  L.divIcon({
    className: '',
    html: `<div class="pin ${cls}"><span>${letter}</span></div>`,
    iconSize: [30, 40],
    iconAnchor: [15, 38],
  });

const PICKUP_ICON = pin('pin-pickup', 'A');
const DEST_ICON = pin('pin-dest', 'B');
const LAGOS = { lat: 6.5244, lng: 3.3792 };

/**
 * Leaflet map showing the pickup point, an optional destination and route.
 *
 * Props:
 *  - pickup {lat,lng}|null            pickup location (null = not chosen yet)
 *  - center {lat,lng}                 initial view when there is no pickup
 *  - destination {lat,lng}|null       customer location
 *  - path [[lat,lng],...]|null        route geometry to draw
 *  - onPickDestination(latlng)        map click / destination drag
 *  - onMovePickup(latlng)             if set, pickup marker is draggable
 */
export default function MapView({ pickup, center = LAGOS, destination, path, onPickDestination, onMovePickup, height = 300 }) {
  const el = useRef(null);
  const map = useRef(null);
  const layers = useRef({});
  const handlers = useRef({});
  handlers.current = { onPickDestination, onMovePickup };

  // Create the map once.
  useEffect(() => {
    const start = pickup || center;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([start.lat, start.lng], 13);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    m.on('click', e => handlers.current.onPickDestination?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    map.current = m;
    // The container can change size when tabs switch; keep tiles aligned.
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
      layers.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pickup marker.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layers.current.pickup?.remove();
    layers.current.pickup = null;
    if (!pickup) return;
    const marker = L.marker([pickup.lat, pickup.lng], {
      icon: PICKUP_ICON,
      draggable: Boolean(onMovePickup),
      title: 'Pickup',
      zIndexOffset: 500,
    }).addTo(m);
    marker.on('dragend', () => {
      const p = marker.getLatLng();
      handlers.current.onMovePickup?.({ lat: p.lat, lng: p.lng });
    });
    layers.current.pickup = marker;
    if (!destination) m.setView([pickup.lat, pickup.lng], Math.max(m.getZoom(), 13));
  }, [pickup?.lat, pickup?.lng, Boolean(onMovePickup)]);

  // Destination marker.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layers.current.dest?.remove();
    layers.current.dest = null;
    if (!destination) return;
    const marker = L.marker([destination.lat, destination.lng], {
      icon: DEST_ICON,
      draggable: true,
      title: 'Destination (drag to adjust)',
    }).addTo(m);
    marker.on('dragend', () => {
      const p = marker.getLatLng();
      handlers.current.onPickDestination?.({ lat: p.lat, lng: p.lng });
    });
    layers.current.dest = marker;
    if (!path) m.setView([destination.lat, destination.lng], Math.max(m.getZoom(), 14));
  }, [destination?.lat, destination?.lng]);

  // Route line.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layers.current.route?.remove();
    layers.current.route = null;
    if (!path?.length) return;
    const line = L.polyline(path, { color: '#171717', weight: 5, opacity: 0.8 }).addTo(m);
    layers.current.route = line;
    m.fitBounds(line.getBounds(), { padding: [30, 30] });
  }, [path]);

  return <div ref={el} className="map" style={{ height }} />;
}
