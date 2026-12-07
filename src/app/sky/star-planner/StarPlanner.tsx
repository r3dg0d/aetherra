"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { DataBadge } from "@/components/shell/DataBadge";
import { planNamedStars, planNamedStarWindow, type NamedStar } from "@/lib/astro/star-planner";
import { useView } from "@/lib/store/app";

const initial = { utc: "", latitude: "", longitude: "", minAltitude: "15", query: "" };

function inUtc(date: Date) {
  return date.toISOString().slice(0, 19).replace("T", " ") + " UTC";
}

function azimuth(degrees: number) {
  return ((Math.round(degrees * 10) / 10) % 360).toFixed(1);
}

export function StarPlanner({ catalog }: { catalog: readonly NamedStar[] }) {
  const [inputs, setInputs] = useState(initial);
  const [windows, setWindows] = useState<ReturnType<typeof planNamedStarWindow> | null>(null);
  const [prediction, setPrediction] = useState<ReturnType<typeof planNamedStars> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    useView.getState().setData(prediction || windows ? "PREDICTED" : "UNAVAILABLE",
      prediction || windows ? "Catalog-based positions, not observations" : "No star positions calculated");
  }, [prediction, windows]);

  function update(key: keyof typeof initial, value: string) {
    setInputs((previous) => ({ ...previous, [key]: value }));
    setPrediction(null);
    setWindows(null);
    setError("");
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    setPrediction(null);
    setWindows(null);
    try {
      if (submitter?.value === "windows") setWindows(planNamedStarWindow(catalog, inputs));
      else setPrediction(planNamedStars(catalog, inputs));
      setError("");
    } catch (err) {
      setPrediction(null);
      setError(err instanceof Error ? err.message : "Could not calculate star positions.");
    }
  }

  return (
    <div className="scroll-thin h-full overflow-y-auto px-4 pb-24 pt-20">
      <div className="mx-auto max-w-3xl space-y-5 pb-4">
        <header className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Link href="/sky" className="btn min-h-11">Back to Sky</Link>
            <Link href="/sky/observing-window" className="btn min-h-11">Twilight planner</Link>
          </div>
          <h1 className="text-2xl font-light tracking-wide">Bright star planner</h1>
          <p className="text-sm text-starlight/75">Find catalog stars above your chosen elevation at a single UTC minute. Uses {catalog.length} named bright stars from the bundled Hipparcos subset.</p>
          <p className="text-sm text-starlight/75">The calculation stays in this tab without geolocation access. Your inputs are not uploaded or saved.</p>
        </header>
        <form className="glass space-y-4 p-4" onSubmit={calculate} autoComplete="off" aria-label="Star planner inputs">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0 text-sm">Time (UTC)
              <input className="input mt-1 block min-h-11 w-full min-w-0" type="datetime-local" required min="1950-01-01T00:00" max="2050-12-31T23:59"
                value={inputs.utc} onChange={(e) => update("utc", e.target.value)} />
            </label>
            <label className="text-sm">Latitude (°)
              <input className="input mt-1 block min-h-11 w-full" type="number" min="-90" max="90" step="any" required
                value={inputs.latitude} onChange={(e) => update("latitude", e.target.value)} />
            </label>
            <label className="text-sm">Longitude (°, east positive)
              <input className="input mt-1 block min-h-11 w-full" type="number" min="-180" max="180" step="any" required
                value={inputs.longitude} onChange={(e) => update("longitude", e.target.value)} />
            </label>
            <label className="text-sm">Minimum elevation (°)
              <input className="input mt-1 block min-h-11 w-full" type="number" min="0" max="85" step="any" required
                value={inputs.minAltitude} onChange={(e) => update("minAltitude", e.target.value)} />
            </label>
            <label className="min-w-0 text-sm sm:col-span-2">Star name or HIP number (optional)
              <input className="input mt-1 block min-h-11 w-full" placeholder="Sirius or HIP 32349" maxLength={48}
                value={inputs.query} onChange={(e) => update("query", e.target.value)} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" value="positions" className="btn btn-primary min-h-11">Calculate star positions</button>
            <button type="submit" value="windows" className="btn min-h-11" aria-describedby="dark-window-help">Find dark windows</button>
          </div>
          <p id="dark-window-help" className="text-xs text-starlight/65">For dark windows, enter an exact star name or HIP ID. The calculation uses the whole UTC date and ignores the time of day.</p>
          {error && <p role="alert" className="text-sm text-alert">{error}</p>}
        </form>
        {windows && (
          <section className="glass space-y-3 p-4" aria-labelledby="dark-window-results" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="dark-window-results" className="text-lg">Estimated dark windows</h2>
              <DataBadge value="PREDICTED" note="Catalog and Sun estimates, not observations" />
            </div>
            <p className="text-sm">{windows.target.name} · HIP {windows.target.hip} · {windows.day.toISOString().slice(0, 10)} UTC</p>
            <p className="text-sm">Star at or above {windows.minimum}° and Sun below {windows.threshold}°.</p>
            {windows.windows.length === 0 ? (
              <p className="text-sm">No qualifying window estimated on this UTC date.</p>
            ) : (
              <ol className="space-y-2">
                {windows.windows.map(({ start, end }) => (
                  <li key={start.toISOString()} className="break-words rounded-lg border hairline p-2 text-sm">
                    <time dateTime={start.toISOString()}>{inUtc(start)}</time> to <time dateTime={end.toISOString()}>{inUtc(end)}</time>
                  </li>
                ))}
              </ol>
            )}
            <p className="text-xs text-starlight/65">Geometric sea-level estimates. Five-minute star sampling can miss short intervals near a grazing crossing. Moonlight, clouds, terrain and light pollution are not modeled. These windows do not guarantee visibility.</p>
          </section>
        )}
        {prediction && (
          <section className="glass space-y-3 p-4" aria-labelledby="star-results" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="star-results" className="text-lg">Predicted star positions</h2>
              <DataBadge value="PREDICTED" note="Catalog-based positions, not observations" />
            </div>
            <p className="text-sm">Sun elevation: {prediction.solarAltitude.toFixed(1)}°.</p>
            {prediction.solarAltitude >= -6 && <p className="text-sm text-sim">The Sun is at or above the civil twilight threshold. Stars may not be visible even when above the selected elevation.</p>}
            {prediction.total === 0 ? (
              <p className="text-sm">No matching catalog stars above {prediction.minimum}° at that time.</p>
            ) : (
              <>
                <p className="text-sm">Showing {prediction.entries.length} of {prediction.total} matches, brightest catalog magnitude first.</p>
                <ol className="grid gap-2 sm:grid-cols-2">
                  {prediction.entries.map(({ hip, name, magnitude, alt, az }) => (
                    <li key={hip} className="min-w-0 space-y-1 rounded-lg border hairline p-2 text-sm">
                      <h3 className="break-words font-medium">{name} · HIP {hip}</h3>
                      <p>Elevation {alt.toFixed(1)}° · Azimuth {azimuth(az)}°</p>
                      <p>Catalog magnitude {magnitude.toFixed(2)}</p>
                    </li>
                  ))}
                </ol>
              </>
            )}
            <p className="text-xs text-starlight/65">Azimuth is clockwise from true north. Geometric sea-level estimates use fixed J2000 star positions without proper-motion correction. Cloud, terrain, refraction, glare, moonlight and light pollution are not modeled. A position is not a guarantee of visibility.</p>
          </section>
        )}
      </div>
    </div>
  );
}
