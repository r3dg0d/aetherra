# Renaissance release notes

Local engineering notes for Earth layers, offline planners and the launch delivery queue.

## What changed

- Flights limits the rounded OpenSky query, clips cached positions back
  to the requested view, and reflects the age of the oldest displayed
  position. The route omits aircraft without a valid position timestamp
  and honors the provider's quota reset delay.

- Earth labels cached OpenStreetMap street lamp positions, clears the previous
  layer when loading a new view, and gives a keyboard-accessible retry after a
  failed load. Late replies from a superseded load cannot replace the current
  markers.

- Provider requests honor HTTP dates and second counts in `Retry-After`.
  Older concurrent replies and scheduled retries respect an active
  cooldown. Each throttled request records one failure and releases
  its unused response body.

- Orbit reuses and releases WebGL satellite buffers, ignores outdated worker frames, retains selection by NORAD ID, labels unavailable groups with an explicit retry, and can restart failed local position calculation without re-fetching the elements.
- **Orbit → Offline pass planner** accepts a checksum-validated numeric TLE and calculates a 48-hour SGP4 window from manually entered coordinates. It previews valid UTC dates, flags distance from the element epoch, and preserves descending passes already above the cutoff when the window opens. A bounded local UTF-8 catalog can be opened without upload; valid records show NORAD ID and epoch, and malformed records are skipped without overwriting the current planner inputs.
- The planner separately estimates observer twilight and satellite illumination at the highest sampled point. A modeled sunlit satellite above a dark observer is only a viewing candidate. The synthetic ISS example is **SIMULATED**; user-supplied element calculations are **PREDICTED**, not observations.
- Set an observing floor from 0° to 60° to exclude low portions of a pass. The planner estimates when the satellite crosses that elevation, not just whether it peaks above it. The default geometric horizon with a 10° minimum peak remains unchanged. The synthetic 20° fixture narrowed the interval from 13:20:45–13:31:17 UTC to 13:24:14–13:27:47 without changing the sampled peak. The floor is uniform, not a terrain or visibility model.
- The planner can download a private, tentative UTC calendar file with the selected observing floor and its UTC interval, but without coordinates, raw TLE, a calendar account, or an invitation. Timing can still reveal observing plans. Local PWA smoke confirms the manifest and service worker without subscribing to Push.
- Select multiple displayed passes to export one chronological calendar without adding unselected estimates. The tab clears selection on recalculation.
- **Sky → Twilight planner** estimates civil, nautical, or astronomical darkness over one UTC day. It runs offline after loading, separates full and empty polar-day estimates, and never fetches geolocation.

- **Sky → Bright star planner** estimates elevation and true-north azimuth for 256 named catalog stars at a single UTC minute. It has an elevation floor, name/HIP search and a separate daylight notice. An exact target can also be planned across one UTC day by intersecting elevation with astronomical darkness. No visibility guarantee.

- **Sky → Deep-sky catalog** plans four attributed Messier objects offline. It shows elevation/azimuth at a UTC minute and estimates same-day qualifying dark windows. This is a small starter set of coordinate reference points, not imagery or visibility verification.

## Verification

The launch reminder queue now gives each delivery attempt a two-minute
database lease. Overlapping workers skip a claimed event. An expired
attempt can be retried within the usual three-attempt budget, and the
newer attempt owns the delivery result. Web Push has a 30-second socket
inactivity timeout. In-app notifications retain their database dedupe key.
An endpoint can still receive a duplicate if it accepted a push before
the worker lost its lease or could record success.

The application applies the additive `0001_delivery_lease` migration on
database startup. The migration journal and changes share one transaction
under a database advisory lock. New workers wait for the preceding
migration transaction before checking the journal. A failed startup
closes its database connection and a later request can retry. Stop older
workers before starting an upgraded worker.
Before rolling back, stop scheduling and let active attempts finish. If
workers were interrupted, use the upgraded worker to settle expired
claims before returning to the older version. Keep the nullable column
in place during an application rollback.

The earlier planner snapshot passed a production build, 150 Vitest tests, four service-worker tests, typecheck, lint on changed files, and **60 production browser checks** for the four planners; the prior isolated Orbit worker-recovery suite and soak still cover worker behavior on desktop, iPhone, Android and iPad Chromium profiles. The earlier Orbit change passed eight dedicated production browser checks; a 60-second software-WebGL run saw 36 uploads and no new allocations for the two tracked satellite buffers. That run was not a whole-browser memory or hardware FPS benchmark.

The latest planner run verified private network, IPC, runtime and device isolation before browser startup; browser contexts went offline after the planner loaded. Use a disposable profile, a private loopback-only network, and no provider/Push credentials. Install dependencies from a prepared cache when working offline; browser tests require an installed headless Chromium binary.

```bash
export NEXT_TELEMETRY_DISABLED=1 AETHERRA_SCHEDULER=off
npm run build
npm test
npm run typecheck
# Run separately while the Playwright tests are active:
PGLITE_DIR="$(mktemp -d)/pglite" npm run start -- --hostname 127.0.0.1 --port 39451
```

```bash
BASE_URL=http://127.0.0.1:39451 CHROME_PATH=/path/to/headless-chromium \
  npm run e2e -- e2e/deep-sky.spec.ts e2e/orbit-lifecycle.spec.ts e2e/star-planner.spec.ts e2e/observing-window.spec.ts e2e/pass-planner.spec.ts e2e/pwa.spec.ts \
  --project desktop --project iphone --project android --project ipad
```

For the relevant navigation/voice smoke suites, `AETHERRA_E2E_OFFLINE=1` also enables explicit search and satellite fixtures; the default test mode is unchanged. See [twilight planner](TWILIGHT-PLANNER.md), [pass planner](PASS-PLANNER.md) and [Orbit reliability](ORBIT-RELIABILITY.md) for model details and focused browser commands.

## Remaining gates

- Verify physical Android and iOS/Safari behavior, additional desktop calendar clients, and Quest/WebXR. The Sky and Orbit fixtures imported into a disposable local Thunderbird calendar. Chromium viewport emulation does not cover physical devices or Safari.
- Verify live provider freshness, outages/recovery, and legitimate opt-in Web Push delivery. Fixtures and localhost worker tests establish neither live data behavior nor a real notification send.
- Profile multi-hour sessions and large real catalogs on desktop and mobile GPUs. The planner works after its page loads; first-load offline installation/caching is not covered. No current ISS pass, visibility, or mission-grade accuracy is claimed.
