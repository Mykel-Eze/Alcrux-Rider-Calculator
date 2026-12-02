# Alcrux Rider Calculator — prototype 0.2

Web app for internal Alcrux use: work out a rider's delivery fee from the real driving distance, record the delivery, and track which riders have been paid.

## Features
- Mobile-friendly React interface, installable on Android as an app (PWA) and usable offline for saved records
- **Pickup location dropdown**
  - *Main Store* (default): 393 Old Ojo Road, opposite SLOT, Apapa/Satellite Town, Lagos
  - *Enter a different pickup*: type any address (e.g. another store), pick it from the search results, and drag pin **A** to the exact spot
  - The form returns to *Main Store* after each saved record
- **Interactive map with automatic driving distance**
  - Search the customer's address, or tap the map to drop pin **B**; drag either pin to fine-tune
  - The driving route is drawn on the map and the distance (km) and travel time fill in automatically
  - "Open in Google Maps" opens the same trip for the rider
  - The distance can still be typed or edited by hand (e.g. if the map can't find an address or the rider must take another road)
- Provisional distance formula (rate per km + base fee) with a manual approved-fee override
- Delivery history with Pending/Paid filter, mark-as-paid (and undo), delete, and CSV export
- Pricing settings and the main store's pin position are saved on the device

## Maps (free, no API key)
| Purpose | Service |
| --- | --- |
| Map display | [Leaflet](https://leafletjs.com) 1.9 + OpenStreetMap tiles |
| Address search | [Nominatim](https://nominatim.org) (OpenStreetMap geocoder) |
| Driving distance | [OSRM](https://project-osrm.org) public routing server |

These public servers are free but meant for light use (Nominatim: max 1 search per second, which the app enforces; searches only run when you press **Find on map**). This suits internal use. If usage grows, run your own Nominatim/OSRM or use a hosted provider, then set `VITE_NOMINATIM_URL` / `VITE_OSRM_URL` (see `.env.example`).

Notes:
- OpenStreetMap is weaker than Google on Lagos house numbers. Search for the street, estate or a landmark, then drag the pin to the gate.
- Distances are road distances without traffic. They may differ slightly from Google Maps.
- The default Main Store pin is an approximate point on Old Ojo Road near Agboju/Satellite Town. **Go to Pricing settings and drag pin A to the exact store entrance** once; it is remembered on that device.

## Important limitations
- Not deployed or connected to a shared database yet
- Local records do not sync between phones/computers (use **Export CSV** to share them)
- Team login and permissions are not implemented yet
- ₦300/km is only a placeholder, not a validated Alcrux pricing policy. Use manual approved fees until a rate is properly tested.

## Run locally
Install Node.js 20+, then in this folder:

```
npm install
npm run dev
```

Production build: `npm run build` (output in `dist/`, can be hosted on any static host such as Netlify, Vercel or GitHub Pages). The offline/installable mode is active in production builds only.

## Next stage
1. Create a Supabase project for team authentication and shared delivery records.
2. Add offline-first sync with conflict handling.
3. Deploy to a private HTTPS address and install as a PWA on Android.
4. Validate the per-km rate against real rider payments.
