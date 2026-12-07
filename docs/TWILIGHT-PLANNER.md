# Offline twilight planner

Open **Sky → Twilight planner**. Enter a latitude, east-positive longitude
and UTC date (1900 through 2100). Choose civil (−6°), nautical (−12°), or
astronomical (−18°) twilight. The planner estimates which portions of that
UTC day put the geometric center of the Sun below the threshold. It
clips intervals to midnight UTC and distinguishes no qualifying time
from an entire day below the threshold. Displayed times are truncated to
the minute; the approximate total is based on unrounded intervals.

The computation uses Astronomy Engine's topocentric Sun position and
altitude crossings at sea level. It does not request geolocation, fetch a
provider, retain the inputs, or use the host time zone. If a bounded
cross-check disagrees with the crossing calculation, the result is
reported as inconclusive. Very short windows near a grazing crossing can
still be missed. The result is a **prediction**, not a visibility,
weather, or observation report. It does not account for moonlight,
obstructions, atmospheric refraction, or light pollution.

Location and time are manually entered. No calendar files, coordinates
in URL parameters, calendar sync, or background reminders are generated.

## Reopen without a connection

While connected, choose **Save planner for offline use**. Bookmark the
plain Twilight planner page and reopen that exact address in the same
browser profile. Saving stores just the planner page and its static
build assets, not form values, locations, other pages or provider data.
The browser must support service workers and retain its Cache Storage.
There is no automatic saving. If you change builds, use **Update offline
copy** while connected; **Remove offline copy** also works offline and
does not unregister the site's existing notification worker.

This does not preserve the state of an open form or make the rest of the
site available offline. Private browsing, cleared site data and browser
storage eviction can remove your saved copy. Web Push permission is not
required.
