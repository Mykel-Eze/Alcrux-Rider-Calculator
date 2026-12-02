# Alcrux Rider Calculator — prototype 0.3

Web app for internal Alcrux use: work out a rider's delivery fee from the real driving distance, record the delivery, and track which riders have been paid.

## Features
- Mobile-friendly React interface, installable on Android as an app (PWA) and usable offline for saved records
- **Pickup location dropdown**
  - *Main Store* (default): 393 Old Ojo Road, opposite SLOT, Apapa/Satellite Town, Lagos
  - *Enter a different pickup*: start typing any address (e.g. another store), pick a suggestion, and drag pin **A** to the exact spot
  - The form returns to *Main Store* after each saved record
- **Interactive map with automatic driving distance**
  - **Suggestions appear as you type** (like ride-hailing apps); use ↑/↓ and Enter, or tap one
  - Press **Enter** (or "Search more places") for a deeper search across two map databases
  - **Paste a Google Maps link or coordinates** (e.g. a location the customer shared on WhatsApp) to pin that exact spot
  - Or tap the map to drop pin **B**; drag either pin to fine-tune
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
| Suggestions while typing | [Photon](https://photon.komoot.io) (OpenStreetMap search-as-you-type) |
| Deeper search & place names | [Nominatim](https://nominatim.org) (OpenStreetMap geocoder) |
| Driving distance | [OSRM](https://project-osrm.org) public routing server |

These public servers are free but meant for light use. Photon handles the live suggestions (it is built for that, and answers usually take 1–3 seconds); Nominatim is only asked when you press Enter, at most once per second as its rules require. This suits internal use. If usage grows, run your own servers or use a hosted provider, then set `VITE_PHOTON_URL` / `VITE_NOMINATIM_URL` / `VITE_OSRM_URL` (see `.env.example`).

Notes:
- All of these use OpenStreetMap data, which has fewer Lagos businesses and house numbers than Google. When a place isn't listed: search for the street, estate or a landmark and drag the pin to the gate, or paste the customer's Google Maps link. Google-level search would need the Google Maps APIs (free monthly allowance, but a billing account with a card is required).
- Google's short share links (`maps.app.goo.gl/…`) hide the coordinates: open the link first, then copy the full link from the address bar.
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
