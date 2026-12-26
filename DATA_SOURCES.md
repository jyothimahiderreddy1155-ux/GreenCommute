# Data sources

| Provider/product | Purpose | Current state | Coverage / limits | Attribution / licence |
| --- | --- | --- | --- | --- |
| OpenStreetMap Nominatim | Place search | Implemented server-side; no secret required | Public endpoint is rate-limited; suitable only under its usage policy | OpenStreetMap contributors; see [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) |
| OSRM public demo | Car-road geometry, distance and non-traffic duration | Implemented server-side; no secret required | Public demo service; routing only, no live or historical traffic | OpenStreetMap data; production deployment needs a compliant provider/self-hosting plan |
| TomTom Traffic API | Live road flow/incidents | Adapter configuration pending `TOMTOM_API_KEY` | Verify plan, quota, India coverage and terms before enabling | TomTom attribution/terms required |
| TomTom Traffic Stats | Historical road-route analysis | Server-side job creation/polling implemented; blocked pending `TOMTOM_MOVE_PORTAL_KEY` and licensed access | Asynchronous reports; route limit and historical coverage apply. The UI never renders a prediction until a completed provider report is retrieved. | TomTom terms required |
| Official GTFS/GTFS-Realtime | Bus/metro routing and schedule data | Blocked pending a verified operator feed URL | Operator/city-specific; validate feed and licence first | Operator terms required |

No traffic observations, transit schedules, fares, vehicle values, or GPS traces are seeded or fabricated by this application.
