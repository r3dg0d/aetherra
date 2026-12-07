# Offline deep-sky starter catalog

Open **Sky → Deep-sky catalog**, pick an object and enter your latitude,
east-positive longitude, a UTC date/minute (1950–2050) and a minimum
elevation. The result shows geometric elevation and azimuth clockwise
from true north at that instant, even below your chosen floor. It also
shows estimated intervals when the target is at or above the floor and
the modeled Sun is below −18°. Choose 1, 3 or 7 consecutive UTC dates to
compare each date’s windows and approximate total time, including dates
with no window. The selected minute controls the position snapshot only.
UTC midnight splits a window between date groups; these are not local
evenings. The last requested date must remain in the supported range.

The bundled starter set is deliberately small:

- [M1, Crab Nebula](https://science.nasa.gov/asset/hubble/scale-and-compass-for-crab-nebula/)
- [M13, Hercules Globular Cluster](https://science.nasa.gov/asset/hubble/ground-based-image-of-m13/)
- [M31, Andromeda Galaxy](https://science.nasa.gov/asset/hubble/compass-and-scale-image-of-m31/)
- [M42, Orion Nebula](https://science.nasa.gov/asset/hubble/evolution-of-the-orion-nebula-m42/)

The displayed source links identify the NASA Science reference
coordinates used, rounded to 0.001° and used as fixed equatorial aim
points in the app's J2000 transform. These reference points are not
extent, brightness profiles, live images, or precision pointing data.
No images or entire third-party catalog are copied. The coordinates are
included locally; the only link out is explicit. Manual observer inputs
stay in the tab and do not appear in the URL.

Geometric predictions are not observations and cannot establish
visibility. Earth location is at sea level. Five-minute target
sampling may miss short intervals. Atmospheric refraction, terrain,
cloud, moonlight and skyglow are not part of the calculation.

Use **Save .ics** on a single window to download a tentative local
calendar file. It uses UTC and marks the window as a prediction. The
file does not include observer coordinates, open a calendar account, or
create a reminder. The target and event times can still reveal observing
plans if you share the file or import it into a synced calendar.
For import behavior, see the [pass planner calendar notes](PASS-PLANNER.md#download-passes-to-your-calendar).

Use **Write observation note** after planning, or **Observation notes**
under Sky, to record your own result. Only the selected catalog ID
passes from the plan; the editor does not bring its coordinates or
predicted time. An observation time is optional and must be entered
as UTC. **Save note as JSON** makes a local file; draft text disappears
on reload unless you manually open a saved file. Choosing a local
note shows a confirmation before replacing the draft. The editor
does not verify observations, contact an account, or include any
observer location fields. You control what identifying text goes into
your notes, so review any file before sharing it.
