# Orbit rendering and feed reliability

The Orbit view estimates positions from CelesTrak GP elements with SGP4; these are predictions, not live observations. If no group has usable results, the status notes whether sources are loading, unavailable, or unselected. Failed groups can be retried explicitly. The provider cache uses a two-hour refresh interval and can serve stale elements when an upstream fetch fails.

A worker owns the orbital models for the active catalog. Each catalog replacement gets a new generation, and only matching frames can update the point cloud. Changing groups retains the selection by NORAD ID, not by its index in the current catalog. The selected orbit and ground track are refreshed once per 30 seconds of simulated time using bounded sample counts.

Satellite position and color attributes stay allocated while the catalog size is unchanged. Incoming values update those same buffers, and obsolete buffers are disposed when sizing changes or the scene unmounts. The browser regression records the two satellite buffers, checks they are reused and retired, and uses deliberately synthetic element data; it does not measure total browser memory or native GPU time.

To rerun against a local production build:

```bash
# Start a local server first; use loopback and use a temporary PGlite directory.
BASE_URL=http://127.0.0.1:3000 CHROME_PATH=/path/to/headless-chromium \
  npm run e2e -- e2e/orbit-lifecycle.spec.ts
# Optional fixed-duration software WebGL soak:
AETHERRA_ORBIT_SOAK_SECONDS=60 BASE_URL=http://127.0.0.1:3000 CHROME_PATH=/path/to/headless-chromium \
  npm run e2e -- e2e/orbit-lifecycle.spec.ts --project desktop --grep "Orbit reuses"
```

The software-rendered browser smoke does not verify real data providers, native Safari/mobile hardware, Quest/WebXR, or multi-hour stability.

## If local positions stop updating

An Orbit worker startup error, crash, invalid position reply, or
six-second missing reply clears the last worker-produced point
cloud. The catalog is not deleted: the chosen satellite and
its catalog details remain available and the UI labels local
position calculation unavailable. **Retry position calculation**
creates a new worker using the already loaded elements, without
refetching the provider. The position badge recovers after a new,
matching frame. A separate **Retry unavailable groups** action
still applies to provider/element loading failures.

The private Chromium suite exercises rejected startup, simulated
worker failure, and a missing reply while real workers render the
fixture before or after failure. The controlled software-rendering
soak tracks two dynamic satellite buffers. It is not a whole-browser
memory check or a physical GPU/phone benchmark.
