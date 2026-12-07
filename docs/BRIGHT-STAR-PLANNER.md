# Offline bright star planner

Open **Sky → Bright star planner**. Enter a date and minute in UTC
(1950–2050), latitude, longitude east of Greenwich, and a minimum
geometric elevation (0°–85°). Search by part of a name or a precise
identifier like **HIP 11767**. The planner lists up to 32 matches,
starting with the lowest (brightest) catalog magnitude, and reports
how many matched in total.

The page includes the 256 brightest named entries from Aetherra's
existing Hipparcos/XHIP subset at magnitude 4 or brighter. It excludes
unnamed stars, fainter stars and deep-sky objects. It projects fixed
J2000 star positions through Astronomy Engine into a geometric
observer horizon. The result is a snapshot at one time, without
proper-motion corrections. The optional dark-window calculation below
uses the same approximation. Azimuth is
clockwise from true north and is not a magnetic bearing.

**PREDICTED** is a geometry label, not a sighting. The estimated Sun
elevation is shown independently, including a daylight/twilight notice.
Moonlight, local obstructions, atmospheric conditions and skyglow are
not modeled. Use the separate [twilight planner](TWILIGHT-PLANNER.md)
to find lower Sun elevations on a UTC date.

The catalog subset travels with the page and works offline after it
loads. The inputs stay in the tab, with no geolocation, provider request,
persistence or URL parameters. See [attribution](attribution.md).

## Find dark windows for one star

Enter an exact name or exact HIP ID and choose **Find dark windows**.
The planner uses the date portion of the UTC input and intersects the
target's minimum-elevation intervals with the times the modeled Sun is
below −18°. Noon or another time on the same UTC date yields the same
windows for the same observer. The result shows UTC midnight explicitly
where a qualifying interval continues through the edge of the day.

The target elevation is sampled every five minutes inside each solar
darkness interval and bracketed threshold crossings are refined. Very
short target intervals near a grazing crossing can be missed. As with
the sky snapshot, the result says nothing about local obstructions,
weather, skyglow, moonlight or actual sightings.
