# Google Maps 2.0 (family project, not affiliated with Google)
A Home Screen web app for iPhone that keeps your position on the railway, with a map that moves and turns with the train.

- `app/` is the whole app: static files, no build step, no API keys. Host it on any HTTPS site (GPS needs HTTPS).
- On iPhone: open the address in Safari, Share, Add to Home Screen.
- `node test/sim.js` runs simulated journeys; `node test/ui.js <screenshot folder>` runs the browser test (needs Playwright).

Track data © OpenStreetMap contributors (ODbL), downloaded once via the Private.coffee Overpass API by `tools/build-tracks.js` and shipped in `app/tracks/` (UK and Ireland). Map: OpenFreeMap, © OpenMapTiles.

The Feedback tab uses Netlify Forms: turn on form detection for the site before deploying, then add an email notification under Forms.
