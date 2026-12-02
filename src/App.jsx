import React, { useEffect, useMemo, useRef, useState } from 'react';
import MapView from './MapView.jsx';
import { getDrivingRoute, googleMapsDirectionsUrl, reverseGeocode, searchAddress } from './geo.js';

const PICKUP_ADDRESS = '393 Old Ojo Road, opposite SLOT, Apapa/Satellite Town, Lagos, Nigeria';
// Approximate point on Old Ojo Road near Agboju/Satellite Town. Adjust it in
// Pricing settings by dragging the pickup pin to the exact spot.
const DEFAULT_PICKUP = { lat: 6.4584, lng: 3.29 };
const DEFAULT_SETTINGS = { rate: 300, base: 0, pickup: DEFAULT_PICKUP };

const DELIVERIES_KEY = 'alcrux_deliveries';
const SETTINGS_KEY = 'alcrux_settings';

const money = n => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 0 });

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked — nothing more we can do offline */
  }
}

function loadSettings() {
  const s = loadJson(SETTINGS_KEY, {});
  const pickup = s.pickup && Number.isFinite(s.pickup.lat) && Number.isFinite(s.pickup.lng) ? s.pickup : DEFAULT_PICKUP;
  return { ...DEFAULT_SETTINGS, ...s, pickup };
}

function newId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function toCsv(rows) {
  const head = ['Date', 'Order', 'Pickup', 'Destination', 'Rider', 'Distance (km)', 'Distance source', 'Fee (NGN)', 'Fee type', 'Status', 'Paid at', 'Latitude', 'Longitude'];
  const esc = v => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map(x =>
    [
      new Date(x.date).toLocaleString(),
      x.order,
      x.pickupAddress || PICKUP_ADDRESS,
      x.address,
      x.rider,
      x.distance,
      x.distanceSource === 'route' ? 'Map route' : 'Manual entry',
      x.fee,
      x.manual ? 'Approved override' : 'Formula',
      x.status,
      x.paidAt ? new Date(x.paidAt).toLocaleString() : '',
      x.lat ?? '',
      x.lng ?? '',
    ].map(esc).join(',')
  );
  return [head.join(','), ...lines].join('\n');
}

export default function App() {
  const [tab, setTab] = useState('calculator');
  const [deliveries, setDeliveries] = useState(() => loadJson(DELIVERIES_KEY, []));
  const [settings, setSettings] = useState(loadSettings);
  const [note, setNote] = useState('');

  useEffect(() => saveJson(DELIVERIES_KEY, deliveries), [deliveries]);
  useEffect(() => saveJson(SETTINGS_KEY, settings), [settings]);

  const total = deliveries.reduce((s, x) => s + x.fee, 0);
  const pending = deliveries.filter(x => x.status === 'Pending').reduce((s, x) => s + x.fee, 0);

  function switchTab(id) {
    setTab(id);
    setNote('');
  }

  return (
    <main>
      <header>
        <div className="brand">
          ALCRUX <span>RIDER CALCULATOR</span>
        </div>
        <div className="sub">Internal delivery &amp; rider payment tool</div>
      </header>

      <section className="stats">
        <article>
          <small>Saved deliveries</small>
          <strong>{deliveries.length}</strong>
        </article>
        <article>
          <small>Total recorded</small>
          <strong>{money(total)}</strong>
        </article>
        <article>
          <small>Awaiting payment</small>
          <strong>{money(pending)}</strong>
        </article>
      </section>

      <nav>
        {[
          ['calculator', 'Calculator'],
          ['history', 'History'],
          ['settings', 'Pricing settings'],
        ].map(([id, label]) => (
          <button className={tab === id ? 'active' : ''} onClick={() => switchTab(id)} key={id}>
            {label}
          </button>
        ))}
      </nav>

      {/* Kept mounted so a half-filled form survives switching tabs. */}
      <div hidden={tab !== 'calculator'}>
        <Calculator
          settings={settings}
          note={note}
          setNote={setNote}
          onSave={item => {
            setDeliveries(ds => [item, ...ds]);
            setNote('Delivery saved on this device.');
            setTab('history');
          }}
        />
      </div>
      {tab === 'history' && <History deliveries={deliveries} setDeliveries={setDeliveries} pickup={settings.pickup} note={note} />}
      {tab === 'settings' && <Settings settings={settings} setSettings={setSettings} />}

      <footer>
        Alcrux Rider Calculator · Prototype 0.2 · Records stored locally on this device
        <br />
        Maps &amp; routing: © OpenStreetMap contributors · Nominatim · OSRM
      </footer>
    </main>
  );
}

/**
 * Address box with an explicit "Find on map" button (Nominatim forbids
 * search-as-you-type) and a list of matches to pick from.
 */
function AddressSearch({ id, value, onChange, onPick, placeholder, closeSignal }) {
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [msg, setMsg] = useState('');
  const abort = useRef(null);

  // Parent bumps closeSignal (e.g. on map click) to dismiss the result list.
  useEffect(() => {
    setResults([]);
    setMsg('');
  }, [closeSignal]);

  async function run(e) {
    e?.preventDefault();
    const q = value.trim();
    if (q.length < 3) {
      setMsg('Type at least a street, area or landmark to search.');
      return;
    }
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setSearching(true);
    setMsg('');
    setResults([]);
    try {
      const rows = await searchAddress(q, ctrl.signal);
      setResults(rows);
      if (!rows.length) setMsg('No match found. Try a nearby landmark, street or area name, then drag the pin to the exact spot.');
    } catch (err) {
      if (err.name !== 'AbortError') setMsg(`Search failed (${err.message}). You can still enter the distance manually.`);
    } finally {
      if (abort.current === ctrl) setSearching(false);
    }
  }

  return (
    <>
      <form className="search" onSubmit={run}>
        <input id={id} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" />
        <button type="submit" disabled={searching}>
          {searching ? 'Searching…' : 'Find on map'}
        </button>
      </form>
      {results.length > 0 && (
        <ul className="results">
          {results.map(r => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => {
                  setResults([]);
                  onPick(r);
                }}
              >
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {msg && <p className="hint warn">{msg}</p>}
    </>
  );
}

function Calculator({ settings, onSave, note, setNote }) {
  const { rate, base } = settings;

  // Pickup: the main store (default) or a one-off address typed by the user.
  const [pickupMode, setPickupMode] = useState('main'); // 'main' | 'custom'
  const [pickupText, setPickupText] = useState('');
  const [customPickup, setCustomPickup] = useState(null); // {lat,lng,label}
  const pickup = pickupMode === 'main' ? settings.pickup : customPickup;
  const pickupAddress = pickupMode === 'main' ? PICKUP_ADDRESS : pickupText.trim() || customPickup?.label || '';

  const [address, setAddress] = useState('');
  const [order, setOrder] = useState('');
  const [rider, setRider] = useState('');
  const [manual, setManual] = useState('');

  const [destination, setDestination] = useState(null); // {lat,lng,label}
  const [route, setRoute] = useState(null); // {km,minutes,path}
  const [routing, setRouting] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [closeSignal, setCloseSignal] = useState(0);

  const [distance, setDistance] = useState('');
  const [distanceSource, setDistanceSource] = useState('manual');

  const reverseAbort = useRef(null);

  // Fetch a driving route whenever the pickup or destination changes.
  useEffect(() => {
    if (!destination || !pickup) {
      setRoute(null);
      setRouteError('');
      setRouting(false);
      // A distance measured for the previous pickup no longer applies.
      if (distanceSource === 'route') {
        setDistance('');
        setDistanceSource('manual');
      }
      return;
    }
    const ctrl = new AbortController();
    setRouting(true);
    setRouteError('');
    getDrivingRoute(pickup, destination, ctrl.signal)
      .then(r => {
        setRoute(r);
        setDistance(String(r.km));
        setDistanceSource('route');
      })
      .catch(err => {
        if (err.name === 'AbortError') return;
        setRoute(null);
        setRouteError(`Could not get a driving route (${err.message}). Enter the distance manually.`);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setRouting(false);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination?.lat, destination?.lng, pickup?.lat, pickup?.lng]);

  const estimate = useMemo(() => {
    const d = Number(distance);
    const b = Number(base);
    const r = Number(rate);
    return Number.isFinite(d) && d > 0 ? Math.round(b + d * r) : 0;
  }, [distance, base, rate]);
  const fee = manual !== '' ? Number(manual) : estimate;

  async function pickOnMap(latlng) {
    setCloseSignal(n => n + 1);
    setDestination({ ...latlng, label: '' });
    reverseAbort.current?.abort();
    const ctrl = new AbortController();
    reverseAbort.current = ctrl;
    try {
      const label = await reverseGeocode(latlng, ctrl.signal);
      setDestination(d => (d && d.lat === latlng.lat && d.lng === latlng.lng ? { ...d, label } : d));
      // Only fill the address box if the user hasn't typed one.
      if (label) setAddress(a => (a.trim() ? a : label));
    } catch {
      /* pin still works without a name */
    }
  }

  function clearDestination() {
    setDestination(null);
    setRoute(null);
    setDistance('');
    setDistanceSource('manual');
  }

  function changePickupMode(mode) {
    setPickupMode(mode);
    setCloseSignal(n => n + 1);
  }

  function save() {
    if (!pickupAddress) {
      setNote('Enter the pickup address, or choose the main store.');
      return;
    }
    if (!address.trim() || !(Number(distance) > 0) || !(fee > 0)) {
      setNote('Enter a destination, road distance and a valid fee.');
      return;
    }
    onSave({
      id: newId(),
      date: new Date().toISOString(),
      order: order.trim(),
      pickupType: pickupMode,
      pickupAddress,
      pickupLat: pickup?.lat ?? null,
      pickupLng: pickup?.lng ?? null,
      address: address.trim(),
      rider: rider.trim(),
      distance: Number(distance),
      distanceSource,
      durationMin: distanceSource === 'route' ? route?.minutes ?? null : null,
      lat: destination?.lat ?? null,
      lng: destination?.lng ?? null,
      fee: Number(fee),
      manual: manual !== '',
      status: 'Pending',
    });
    // Back to the default (main store) so the next record never silently
    // inherits a one-off pickup.
    setPickupMode('main');
    setPickupText('');
    setCustomPickup(null);
    setAddress('');
    setOrder('');
    setRider('');
    setManual('');
    setCloseSignal(n => n + 1);
    clearDestination();
  }

  return (
    <section className="panel">
      <h1>Calculate rider fee</h1>

      <label htmlFor="pickup-mode">Pickup location</label>
      <select id="pickup-mode" value={pickupMode} onChange={e => changePickupMode(e.target.value)}>
        <option value="main">Main Store: {PICKUP_ADDRESS}</option>
        <option value="custom">Enter a different pickup</option>
      </select>
      {pickupMode === 'main' && (
        <p className="pinned">
          <span className="dot dot-a">A</span> {PICKUP_ADDRESS}
        </p>
      )}
      {pickupMode === 'custom' && (
        <div className="subfield">
          <AddressSearch
            id="pickup"
            value={pickupText}
            onChange={setPickupText}
            onPick={r => setCustomPickup({ lat: r.lat, lng: r.lng, label: r.label })}
            placeholder="Enter pickup address"
            closeSignal={closeSignal}
          />
          {customPickup ? (
            <p className="pinned">
              <span className="dot dot-a">A</span> Pinned pickup: {customPickup.label || `${customPickup.lat.toFixed(5)}, ${customPickup.lng.toFixed(5)}`} — drag pin A to adjust.
            </p>
          ) : (
            <p className="hint">Search the pickup address and choose a match to place pin A on the map.</p>
          )}
        </div>
      )}

      <label htmlFor="dest">Customer destination</label>
      <AddressSearch
        id="dest"
        value={address}
        onChange={setAddress}
        onPick={r => setDestination({ lat: r.lat, lng: r.lng, label: r.label })}
        placeholder="Enter full delivery address"
        closeSignal={closeSignal}
      />

      <MapView
        pickup={pickup}
        center={settings.pickup}
        destination={destination}
        path={route?.path}
        onPickDestination={pickOnMap}
        onMovePickup={pickupMode === 'custom' ? p => setCustomPickup(c => ({ ...p, label: c?.label || '' })) : undefined}
      />
      <p className="hint">
        Search the address, then drag pin <b>B</b> to the exact gate if needed — or just tap the map to drop it. The driving distance fills in automatically.
      </p>

      {destination && (
        <div className="route">
          <div>
            <small>Pinned destination</small>
            <span>{destination.label || `${destination.lat.toFixed(5)}, ${destination.lng.toFixed(5)}`}</span>
            {!pickup && <small className="warn">Pin the pickup address to calculate the route.</small>}
            {routing && <small>Calculating driving route…</small>}
            {route && !routing && (
              <small>
                Driving route: <b>{route.km} km</b> · about {route.minutes} min without traffic
              </small>
            )}
            {routeError && <small className="warn">{routeError}</small>}
          </div>
          <div className="route-actions">
            {pickup && (
              <a href={googleMapsDirectionsUrl(pickup, destination)} target="_blank" rel="noreferrer">
                Open in Google Maps
              </a>
            )}
            <button type="button" onClick={clearDestination}>
              Clear pin
            </button>
          </div>
        </div>
      )}

      <label htmlFor="order">Order number (optional)</label>
      <input id="order" value={order} onChange={e => setOrder(e.target.value)} placeholder="e.g. ALX-1200" />
      <label htmlFor="rider">Rider name (optional)</label>
      <input id="rider" value={rider} onChange={e => setRider(e.target.value)} placeholder="Rider's name" />

      <label htmlFor="distance">Driving distance (km)</label>
      <input
        id="distance"
        type="number"
        min="0"
        step="0.1"
        value={distance}
        onChange={e => {
          setDistance(e.target.value);
          setDistanceSource('manual');
        }}
        placeholder="Filled from the map, or enter it, e.g. 16.7"
      />
      <p className="hint">
        {distanceSource === 'route' && distance
          ? 'From the OpenStreetMap driving route. You can edit it if the rider must take a different road.'
          : 'Entered manually. Pin the destination on the map to calculate it automatically.'}
      </p>

      <div className="estimate">
        <small>Formula estimate</small>
        <strong>{money(estimate)}</strong>
        <small>{Number(distance) > 0 ? `${distance} km × ${money(rate)}/km + ${money(base)} base fee` : 'Enter a distance to calculate'}</small>
      </div>

      <label htmlFor="manual">Approved rider fee (you can override)</label>
      <input id="manual" type="number" min="0" value={manual} onChange={e => setManual(e.target.value)} placeholder={String(estimate || 'Enter approved amount')} />
      <button className="primary" onClick={save}>
        Save delivery record
      </button>
      {note && <p className="note">{note}</p>}
    </section>
  );
}

function History({ deliveries, setDeliveries, pickup, note }) {
  const [filter, setFilter] = useState('All');
  const shown = filter === 'All' ? deliveries : deliveries.filter(x => x.status === filter);

  function setStatus(id, status) {
    setDeliveries(ds => ds.map(x => (x.id === id ? { ...x, status, paidAt: status === 'Paid' ? new Date().toISOString() : undefined } : x)));
  }

  function remove(id) {
    if (window.confirm('Delete this delivery record from this device? This cannot be undone.')) {
      setDeliveries(ds => ds.filter(x => x.id !== id));
    }
  }

  function exportCsv() {
    const blob = new Blob([toCsv(shown)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alcrux-deliveries-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="panel">
      <h1>Delivery history</h1>
      {note && <p className="note">{note}</p>}
      {deliveries.length === 0 ? (
        <p className="hint">No deliveries saved yet. Your records will appear here and remain on this device.</p>
      ) : (
        <>
          <div className="toolbar">
            <div className="chips">
              {['All', 'Pending', 'Paid'].map(f => (
                <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
                  {f}
                </button>
              ))}
            </div>
            <button onClick={exportCsv} disabled={!shown.length}>
              Export CSV
            </button>
          </div>
          {shown.length === 0 && <p className="hint">No {filter.toLowerCase()} deliveries.</p>}
          {shown.map(x => (
            <article className="record" key={x.id}>
              <div>
                <b>{x.address}</b>
                <small>
                  {new Date(x.date).toLocaleString()} · {x.distance} km{x.distanceSource === 'route' ? ' (map)' : ''} · {x.order || 'No order number'}
                </small>
                <small>
                  Rider: {x.rider || 'Not specified'} · <span className={x.status === 'Paid' ? 'paid' : 'pending'}>{x.status}</span>
                  {x.paidAt && ` · paid ${new Date(x.paidAt).toLocaleDateString()}`}
                </small>
                {x.pickupType === 'custom' && <small>Pickup: {x.pickupAddress}</small>}
                {Number.isFinite(x.lat) && Number.isFinite(x.lng) && (
                  <small>
                    <a
                      href={googleMapsDirectionsUrl(Number.isFinite(x.pickupLat) ? { lat: x.pickupLat, lng: x.pickupLng } : pickup, { lat: x.lat, lng: x.lng })}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View route
                    </a>
                  </small>
                )}
              </div>
              <strong>{money(x.fee)}</strong>
              <div className="record-actions">
                {x.status === 'Pending' ? (
                  <button onClick={() => setStatus(x.id, 'Paid')}>Mark paid</button>
                ) : (
                  <button onClick={() => setStatus(x.id, 'Pending')}>Undo paid</button>
                )}
                <button className="danger" onClick={() => remove(x.id)} aria-label="Delete record">
                  Delete
                </button>
              </div>
            </article>
          ))}
        </>
      )}
    </section>
  );
}

function Settings({ settings, setSettings }) {
  const update = patch => setSettings(s => ({ ...s, ...patch }));
  const movedPickup = settings.pickup.lat !== DEFAULT_PICKUP.lat || settings.pickup.lng !== DEFAULT_PICKUP.lng;

  return (
    <section className="panel">
      <h1>Pricing settings</h1>
      <p className="hint">These are provisional settings only. Do not use them as a validated Area Connect formula.</p>
      <label htmlFor="rate">Rate per kilometre (₦)</label>
      <input id="rate" type="number" min="0" value={settings.rate} onChange={e => update({ rate: e.target.value })} />
      <label htmlFor="base">Base fee (₦)</label>
      <input id="base" type="number" min="0" value={settings.base} onChange={e => update({ base: e.target.value })} />
      <p className="hint">The rate is currently a placeholder of ₦300/km, not a proven rate. Your approved manual fee takes priority when saving.</p>

      <label>Pickup pin</label>
      <p className="hint">
        Drag pin <b>A</b> to the exact pickup gate at {PICKUP_ADDRESS}. Routes are measured from this point.
      </p>
      <MapView pickup={settings.pickup} destination={null} path={null} onMovePickup={pickup => update({ pickup })} height={260} />
      <p className="hint">
        Pickup coordinates: {settings.pickup.lat.toFixed(5)}, {settings.pickup.lng.toFixed(5)}
      </p>

      <div className="row">
        <button onClick={() => update({ pickup: DEFAULT_PICKUP })} disabled={!movedPickup}>
          Reset pickup pin
        </button>
        <button onClick={() => setSettings(DEFAULT_SETTINGS)}>Reset all settings</button>
      </div>
      <p className="note">Settings save automatically on this device.</p>
    </section>
  );
}
