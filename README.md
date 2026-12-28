# Faces and Places

Door-to-seat route planning and venue previews, built on universal design. *Change the environment, not the person.*

Live site: the Faces and Places Wix site (static files from this repository).

## What's here

| Page | What it does |
|---|---|
| `index.html` | Homepage, with the 360° walk (street → entrance → lobby) in Pannellum. Photos by Hillyfield Productions. |
| `plan.html` | **Visitor route planner.** Choose a destination, set your needs (step-free, quieter, softer light, fewer crowds, seating, fewer turns), see the route on a floor plan, in 3D or on the street map, preview every step with pictures and read-aloud, then follow it live: GPS to the entrance, then checkpoint by checkpoint to the seat. |
| `studio.html` | **Venue studio.** Map a building: floor plans (PNG/JPG/SVG/PDF), georeferencing, checkpoints, rooms, connections, closures, crowd updates, landmarks and 360° links, publish versions, print QR checkpoint sheets, import directories, run an axe-core check. |

## Engine (`src/`)

- `core.mjs`: graph validation, Dijkstra and A* with accessibility constraints, instructions, distance and geofence
- `geo.mjs`: three-point affine georeferencing
- `pdr.mjs`: step detection and pedestrian dead reckoning, snapped to the route
- `outdoor.mjs`: Valhalla walking and wheelchair routes with an offline bearing fallback; MapLibre map
- `directory.mjs`: CSV, JSON and GeoJSON directory adapter, API client, QR checkpoint links
- `storage.mjs`: versioned draft and publish storage adapter
- `plan*.mjs`: visitor planner (controller, guide text, SVG floor plan, 3D, street map)
- `studio.mjs`: venue studio

## Run locally

```sh
npm test                      # 22 engine tests
python3 -m http.server 4173   # then open http://localhost:4173/plan.html
```

`tools/verify-plan.py` is the headless-Chrome check for the planner.

## Origins and licences

The engine and studio began as *Places Navigation Ultimate v0.3* (MIT), written independently from the five reference projects; none of their code is included. See `ATTRIBUTION.md` and `licenses/`. Bundled libraries are in `vendor/`: MapLibre GL JS (BSD-3), three.js (MIT), Pannellum (MIT), fonts (OFL); see `vendor/LICENSES.txt`. Map data © OpenStreetMap contributors.

The demo GP practice is illustrative and not surveyed. This is not for emergency or evacuation guidance.

## Map of Ireland (`ireland.html`)

All-island map of 32 counties and 4 provinces with Census 2022 figures. Two renderers share one state:

- **SVG engine** (`src/ireland/svg-engine.mjs`): counties, provinces, statistics (population, density, census towns, guides) and culture layers (Gaeltacht, dioceses, NUTS 3). No map library needed; keyboard focusable; works offline once saved.
- **MapLibre** (`vendor/maplibre-gl.js`): street map and route guides with clustering.

Also: search (counties in English and Irish, provinces, 866 Census 2022 towns, guides, NI postcodes), category and verified-accessibility filters, near me with radius, Standard/Sensory/Contrast/Mono/Dark themes, Irish names, link sharing with full state in the URL, embed code (`?embed=1`), GeoJSON and SVG export, print, CSV/GeoJSON import (device only) and offline saving (`sw.js`).

Tests: `npm test` (unit) and `python3 tools/verify-ireland.py` (browser, needs `python3 -m http.server 8765`).

## Worldwide lookup, whole-route guide and open data

- **Address search in any country** (`src/lookup.mjs`): the map search accepts an address, an Eircode or a postcode from 20 or so countries. It uses two free, keyless services on OpenStreetMap data, Photon first and Nominatim as the fallback, called only when a visitor chooses to search. Open map data holds only some full Eircodes, so the page says when it is showing an area instead of an exact point.
- **The whole route in one go** (`src/audio-guide.mjs`): in the preview, visitors can listen to the full guide from start to arrival, or save it as a text file to print or share. It is built from the same steps and "what to expect" lines as the screen.
- **Open accessibility data** (`src/open-data.mjs`): "Download accessibility data" on the map exports every listed place in an A11yJSON-style format, with facts worked out from the venue map (step-free reach, entrance, accessible toilets, quiet room, sound and light). See `docs/OPEN-DATA.md`.

Checks: `npm test` and `python3 tools/verify-upgrades.py` (browser, needs `python3 -m http.server 8765`).
