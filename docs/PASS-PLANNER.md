# Offline satellite pass planner

Open **Orbit → Offline pass planner**. Give it one standard, numeric-catalog two-line element set (with optional name), coordinates, and a UTC start time. You can also load a deliberately fictional ISS-like orbit at Greenwich and a matching historical time. User inputs are used only in the tab, not saved, transmitted, or taken from browser geolocation. The planner continues to work without a connection after the page assets load; this is not an offline install/cache guarantee.

The **SIMULATED** example is not the real ISS. Manually supplied records are handled as input for **PREDICTED** estimates, not observations or independently verified provider data. Data comes from the supplied element set; the app does not fetch a fresh TLE for this workflow. Two records must refer to the same numeric catalog ID and match the fixed-width format and checksums. Extended catalog IDs are not supported by this input form.

Predictions use satellite.js (SGP4) for 48 hours at roughly 20-second sample resolution. The planner reports available horizon rise/peak/set estimates that reach a peak elevation of at least 10°, ignoring terrain or local obstructions and excluding passes that do not set within the window. A pass already above the horizon at the start is identified rather than pretending it just rose. If the opening sample is the highest in the chosen window, it is marked as such rather than claiming to know when the pass actually peaked. Local observer elevation is fixed at sea level. The planner estimates whether the Sun is below −6° for the observer and whether Earth's disk blocks the Sun from the satellite. Both refer to the highest sampled point, not the whole pass. A dark observer plus an unblocked Sun is a viewing candidate, not a visibility prediction. The approximation uses a spherical Earth and apparent solar direction from Astronomy Engine. Brightness, attitude, clouds, atmosphere and terrain are not modeled.

The 48-hour window must stay within seven days of the input epoch. That is a conservative UI limit, not a claim that a week-old element set stays accurate. Drag, maneuvering and differences between a real observer and the model can quickly change useful observation windows. Do not use this tool for mission planning.

Implementation references:
- [CelesTrak NORAD two-line element set format](https://celestrak.org/norad/documentation/tle-fmt.php)
- [Vallado et al., Revisiting Spacetrack Report #3](https://celestrak.org/publications/AIAA/2006-6753/)

## Download passes to your calendar

Use **Download calendar event** on an estimate to save a local [iCalendar
file](https://www.rfc-editor.org/rfc/rfc5545.html). The event uses UTC timestamps
and includes the input epoch and the model's uncertainty. It is marked
tentative and private, does not mark you busy, and adds no reminder or
attendee. The title preserves the predicted or simulated label. Coordinates,
the source TLE and its display name are omitted, but the timing may reveal
your plans. Import the file into the calendar of your choice; Aetherra does
not connect to a calendar or send an invitation.

To put several displayed passes in one file, check **Include in selection** on
each pass you want and choose **Download selected calendar**. Only your selected
passes are included, in time order. Selecting nothing downloads nothing, and
editing inputs or recalculating clears the selection. The export uses the same
event IDs as individual downloads; import and duplicate handling depend on
your calendar application. Thunderbird 157.0.1 imports new events into a
local calendar. Re-importing the same file into that calendar can show a
write error while keeping the existing events. If you see this error,
check the calendar for the original events before retrying.

## Choose a window near the element epoch

After a TLE validates, the planner shows its epoch and the earliest and latest
permitted UTC start times. Those bounds are rounded inward to whole minutes
and account for the entire 48-hour prediction window. **Start at element
epoch** fills the epoch minute (rounded down) without running a calculation.

The preview distinguishes windows before, after or crossing the epoch and
warns if any part is more than three days away. Seven days is the existing
hard limit. These distances refer to the requested window, not today's date:
a historical TLE can be useful for a historical exercise without being
suitable for present-day predictions. The caution is conservative UI
guidance, not a measured accuracy guarantee.

## Open a local TLE catalog

**Open local TLE file** reads a UTF-8 text file in the current tab. Files
can contain up to 512 fixed-width records and be at most 128 KiB. Optional
names (including the zero prefix) and comment lines starting with # are
supported. Valid records show their catalog ID and epoch. Bad or incomplete
records are skipped with a count and the first diagnostic. Select a record
and choose **Use selected elements** to copy just that record into the
planner. Opening a bad file does not erase the existing form; the planner
doesn't upload, persist or export the catalog.

## Adjust for an obstructed horizon

Set **Minimum observing elevation** from 0° to 60° to model a uniform
floor, for example to ignore segments behind buildings. The default 0°
reports geometric rise/set, and passes still need a sampled peak of at least
10°. Above 0°, the list reports entering and leaving the chosen elevation
rather than calling those times satellite rise/set. Calendar downloads use
the same window and record the threshold. A raised floor can hide entire
passes and does not model actual terrain, obstacles, or brightness.
