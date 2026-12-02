// Free, key-less map services built on OpenStreetMap data.
//
// - Type-ahead suggestions: Photon (https://photon.komoot.io).
// - Full search + reverse geocoding: Nominatim (https://nominatim.org) — max
//   1 request/second and no autocomplete, so it only runs on Enter / map taps.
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

// Photon: OpenStreetMap search built for search-as-you-type, with fuzzy and
// partial-word matching ("Yaba tech", "Shoprite Lek").
const PHOTON_URL = (import.meta.env.VITE_PHOTON_URL || 'https://photon.komoot.io').replace(/\/$/, '');
// Lagos plus the neighbouring parts of Ogun State (Ota, Mowe, Ibafo, Abeokuta…).
const REGION_BBOX = '2.6,6.2,4.6,7.3';
const LAGOS_CENTER = { lat: 6.5244, lng: 3.3792 };

function photonPlace(f) {
  const p = f.properties || {};
  const [lng, lat] = f.geometry.coordinates;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const title = p.name || street || p.district || p.locality || p.city || 'Unnamed place';
  const parts = [p.name ? street : '', p.district || p.locality, p.city || p.county, p.state].filter(Boolean);
  const subtitle = [...new Set(parts)].filter(x => x !== title).join(', ');
  return {
    id: `p-${p.osm_type}${p.osm_id}`,
    title,
    subtitle,
    label: [title, subtitle].filter(Boolean).join(', '),
    lat,
    lng,
  };
}

function nominatimPlace(r) {
  const [title, ...rest] = r.display_name.split(', ');
  return {
    id: `n-${r.place_id}`,
    title,
    subtitle: rest.filter(x => x !== 'Nigeria' && !/^\d{6}$/.test(x)).join(', '),
    label: r.display_name,
    lat: Number(r.lat),
    lng: Number(r.lon),
  };
}

// The same place often comes back twice (e.g. a building's outline and its
// pin, or from both search services): drop same-name places within ~400 m.
function dedupe(places) {
  const kept = [];
  for (const p of places) {
    const name = p.title.toLowerCase();
    const dup = kept.some(k => k.title.toLowerCase() === name && Math.abs(k.lat - p.lat) < 0.004 && Math.abs(k.lng - p.lng) < 0.004);
    if (!dup) kept.push(p);
  }
  return kept;
}

// Remember recent answers so backspacing / retyping shows results instantly.
const suggestCache = new Map();

/** Live suggestions while the user types (Photon). */
export async function suggestPlaces(query, near = LAGOS_CENTER, signal, limit = 7) {
  const key = `${query.toLowerCase()}|${near.lat.toFixed(2)},${near.lng.toFixed(2)}|${limit}`;
  if (suggestCache.has(key)) return suggestCache.get(key);
  const params = new URLSearchParams({
    q: query,
    lat: near.lat,
    lon: near.lng,
    limit: String(limit + 3),
    lang: 'en',
    bbox: REGION_BBOX,
  });
  const data = await getJson(`${PHOTON_URL}/api/?${params}`, signal);
  const places = dedupe((data.features || []).map(photonPlace)).slice(0, limit);
  if (suggestCache.size > 200) suggestCache.delete(suggestCache.keys().next().value);
  suggestCache.set(key, places);
  return places;
}

/** Deeper search when the user presses Enter: Photon and Nominatim combined. */
export async function searchPlaces(query, near = LAGOS_CENTER, signal) {
  const [a, b] = await Promise.allSettled([suggestPlaces(query, near, signal, 8), searchAddress(query, signal)]);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
  const photon = a.status === 'fulfilled' ? a.value : [];
  const nominatim = b.status === 'fulfilled' ? b.value : [];
  return dedupe([...photon, ...nominatim]).slice(0, 12);
}

/**
 * Recognise coordinates or a full Google Maps / OpenStreetMap link pasted
 * into the address box, e.g. a location a customer shared on WhatsApp.
 * Returns {lat,lng} or null. Short links (maps.app.goo.gl) must be opened
 * first and the full address-bar link copied, since they hide the coordinates.
 */
export function parseCoordinates(text) {
  const s = decodeURIComponent(String(text || '').trim());
  const patterns = [
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, // Google place link (exact pin)
    /[?&](?:q|query|ll|destination|daddr|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, // ?q=lat,lng
    /@(-?\d+\.\d+),(-?\d+\.\d+)/, // Google map view @lat,lng
    /[#&]map=\d+\/(-?\d+\.\d+)\/(-?\d+\.\d+)/, // openstreetmap.org/#map=z/lat/lng
    /^(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)$/, // "6.4584, 3.2900"
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}

/** Search for an address in Nigeria, biased towards Lagos (Nominatim). */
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
  return rows.map(nominatimPlace);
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
