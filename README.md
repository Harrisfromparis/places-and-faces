# Places & Faces

Door-to-seat route planning and venue previews, built on universal design. *Change the environment, not the person.*

Live site: the Places & Faces Wix site (static files from this repository).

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
