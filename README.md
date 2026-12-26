# GreenCommute

GreenCommute is a Next.js journey-planning foundation that uses only real provider responses. It never fills unavailable transport, traffic, fare, or location data with sample values.

## Implemented in this phase

- Responsive journey flow with real OpenStreetMap Nominatim place search.
- Server-side OSRM car-road route request with route geometry, distance, non-traffic duration, provider and retrieval time.
- Planned-departure input and a server-side TomTom Traffic Stats Route Analysis job adapter. It sends the actual selected route, a matching weekday/time window, and a previous-eight-week analysis range only after the user supplies a licensed key.
- A source-labelled petrol-car CO₂e calculation using the specified 162 gCO₂e/passenger-km baseline. It is disclosed as an average operational estimate, not measured trip emissions.
- Explicit integration status for traffic, historical traffic, transit and persistence.
- In-browser route confirmation and immutable route-lock domain model. Live GPS updates can only add tracking state; they cannot mutate, reroute, or replace a locked route.
- Consent-based browser GPS start/stop controls, location accuracy, last update, and off-route warning.
- Unit tests for route immutability and no-reroute deviation handling.

## Deliberately unavailable until configured

Traffic-aware departure predictions and historical congestion charts still require a completed licensed provider report; GTFS bus/metro results, verified fares, vehicle cost, persistent journeys, accounts, and retained GPS data are not implemented as faux results. See [DATA_SOURCES.md](DATA_SOURCES.md).

## Setup

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:3000`. GPS needs an explicit **Start journey** click plus browser permission. Production requires HTTPS.

## Required credentials for the next phases

- `TOMTOM_API_KEY` for live traffic, or `HERE_API_KEY` for the alternative provider.
- `TOMTOM_MOVE_PORTAL_KEY` plus a licensed Traffic Stats plan for historical traffic analysis.
- `TRANSIT_FEED_URL` pointing to a verified official GTFS feed for a specific operator/city.
- `DATABASE_URL` for a PostgreSQL database with PostGIS enabled before persistent locked journeys, consent and minimal GPS trace retention can be enabled. Its safe template is in `.env.example`.

All secret-bearing values stay server-side and must remain in `.env`, which is ignored by Git. `.env.example` contains placeholders only.

## Checks

```powershell
npm run typecheck
npm test
npm run lint
npm run build
```
