// Free, key-less map services built on OpenStreetMap data.
//
// - Geocoding: Nominatim (https://nominatim.org) — max 1 request/second,
//   no type-ahead autocomplete. We only search when the user presses Search.
// - Routing: OSRM public demo server (https://project-osrm.org) — car profile.
//
// Both public servers are intended for light use. For heavier traffic, point
// these URLs at a self-hosted instance or a hosted provider via the
// VITE_NOMINATIM_URL / VITE_OSRM_URL environment variables.

const NOMINATIM_URL = (import.meta.env.VITE_NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
const OSRM_URL = (import.meta.env.VITE_OSRM_URL || 'https://router.project-osrm.org').replace(/\/$/, '');

// Rough bounding box of Lagos State, used to bias (not restrict) search results.
const LAGOS_VIEWBOX = '2.70,6.75,4.35,6.35';

// Nominatim allows at most one request per second; queue calls to respect that.
let lastNominatimCall = 0;
async function nominatimThrottle() {
  const wait = lastNominatimCall + 1100 - Date.now();
  lastNominatimCall = Date.now() + Math.max(wait, 0);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
}

async function getJson(url, signal) {
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Map service responded with ${res.status}`);
  return res.json();
}

/** Search for an address in Nigeria, biased towards Lagos. */
export async function searchAddress(query, signal) {
  await nominatimThrottle();
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query,
    countrycodes: 'ng',
    viewbox: LAGOS_VIEWBOX,
    bounded: '0',
    limit: '6',
    addressdetails: '0',
    'accept-language': 'en',
  });
  const rows = await getJson(`${NOMINATIM_URL}/search?${params}`, signal);
  return rows.map(r => ({
    id: r.place_id,
    label: r.display_name,
    lat: Number(r.lat),
    lng: Number(r.lon),
  }));
}

/** Turn a map point into a readable place name (best effort). */
export async function reverseGeocode({ lat, lng }, signal) {
  await nominatimThrottle();
  const params = new URLSearchParams({ format: 'jsonv2', lat, lon: lng, zoom: '17', 'accept-language': 'en' });
  const row = await getJson(`${NOMINATIM_URL}/reverse?${params}`, signal);
  return row?.display_name || '';
}

/** Driving route between two points. Returns km, minutes and [lat, lng] geometry. */
export async function getDrivingRoute(from, to, signal) {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const data = await getJson(`${OSRM_URL}/route/v1/driving/${coords}?overview=full&geometries=geojson`, signal);
  if (data.code !== 'Ok' || !data.routes?.length) {
    throw new Error(data.message || 'No driving route found to this point.');
  }
  const route = data.routes[0];
  return {
    km: Math.round(route.distance / 100) / 10,
    minutes: Math.round(route.duration / 60),
    path: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
  };
}

/** Link that opens the same trip in Google Maps (no API key needed). */
export function googleMapsDirectionsUrl(from, to) {
  const params = new URLSearchParams({
    api: '1',
    origin: `${from.lat},${from.lng}`,
    destination: `${to.lat},${to.lng}`,
    travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${params}`;
}
