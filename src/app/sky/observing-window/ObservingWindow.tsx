"use client";

import Link from "next/link";
import { OfflineTwilight } from "./OfflineTwilight";
import { useEffect, useState, type FormEvent } from "react";
import { DataBadge } from "@/components/shell/DataBadge";
import { observingWindow } from "@/lib/astro/observing-window";
import { useView } from "@/lib/store/app";

const initial = { day: "", latitude: "", longitude: "", darkness: "astronomical" };
const utc = (date: Date) => date.toISOString().slice(0, 16).replace("T", " ") + " UTC";

export function ObservingWindow() {
  const [inputs, setInputs] = useState(initial);
  const [prediction, setPrediction] = useState<ReturnType<typeof observingWindow> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    useView.getState().setData(prediction ? "PREDICTED" : "UNAVAILABLE",
      prediction ? "Computed solar elevation, not an observation" : "No twilight estimate calculated");
  }, [prediction]);

  function update(field: keyof typeof initial, value: string) {
    setInputs((prev) => ({ ...prev, [field]: value }));
    setPrediction(null);
    setError("");
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      setPrediction(observingWindow(inputs));
      setError("");
    } catch (err) {
      setPrediction(null);
      setError(err instanceof Error ? err.message : "Could not estimate twilight.");
    }
  }

  return (
    <div className="scroll-thin h-full overflow-y-auto px-4 pb-24 pt-20">
      <div className="mx-auto max-w-3xl space-y-5 pb-4">
        <header>
          <Link href="/sky" className="btn mb-3 min-h-11">Back to Sky</Link>
          <h1 className="text-2xl font-light tracking-wide">Twilight planner</h1>
          <p className="mt-2 text-sm text-starlight/75">Find when the Sun is estimated to be below a chosen twilight threshold during one UTC day.</p>
          <p className="mt-1 text-sm text-starlight/75">The calculation stays in this tab. Your coordinates aren’t requested from the device, uploaded, or saved.</p>
        </header>
        <OfflineTwilight />
        <form onSubmit={calculate} autoComplete="off" className="glass space-y-4 p-4" aria-label="Twilight inputs">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0 text-sm">Date (UTC)
              <input className="input mt-1 block min-h-11 w-full min-w-0" type="date" min="1900-01-01" max="2100-12-31" required
                value={inputs.day} onChange={(event) => update("day", event.target.value)} />
            </label>
            <label className="min-w-0 text-sm">Twilight threshold
              <select className="input mt-1 block min-h-11 w-full min-w-0" value={inputs.darkness}
                onChange={(event) => update("darkness", event.target.value)}>
                <option value="civil">Civil (−6°)</option>
                <option value="nautical">Nautical (−12°)</option>
                <option value="astronomical">Astronomical (−18°)</option>
              </select>
            </label>
            <label className="text-sm">Latitude (°)
              <input className="input mt-1 block min-h-11 w-full" type="number" min="-90" max="90" step="any" required
                value={inputs.latitude} onChange={(event) => update("latitude", event.target.value)} />
            </label>
            <label className="text-sm">Longitude (°, east positive)
              <input className="input mt-1 block min-h-11 w-full" type="number" min="-180" max="180" step="any" required
                value={inputs.longitude} onChange={(event) => update("longitude", event.target.value)} />
            </label>
          </div>
          <button className="btn btn-primary min-h-11" type="submit">Calculate twilight</button>
          {error && <p role="alert" className="text-sm text-alert">{error}</p>}
        </form>
        {prediction && (
          <section className="glass space-y-3 p-4" aria-labelledby="twilight-title" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="twilight-title" className="text-lg">Estimated observing windows</h2>
              <DataBadge value="PREDICTED" note="Computed solar elevation, not an observation" />
            </div>
            <p className="text-sm">Sun below {prediction.threshold}° for about {Math.round(prediction.darkMinutes)} minutes of this UTC day.</p>
            {prediction.windows.length === 0 ? (
              <p className="text-sm">No estimated interval below this threshold on the selected UTC date.</p>
            ) : (
              <ol className="space-y-2">
                {prediction.windows.map(({ start, end }) => (
                  <li key={start.toISOString()} className="rounded-lg border hairline p-2 text-sm">
                    <time dateTime={start.toISOString()}>{utc(start)}</time> to <time dateTime={end.toISOString()}>{utc(end)}</time>
                    {start.getTime() === prediction.start.getTime() && <span className="block text-xs text-starlight/65">Already below the threshold at the start of the day.</span>}
                    {end.getTime() === prediction.end.getTime() && <span className="block text-xs text-starlight/65">Still below the threshold at the end of the day.</span>}
                  </li>
                ))}
              </ol>
            )}
            <p className="text-xs text-starlight/65">Geometric solar center at sea level. Times are estimates rounded down to the displayed minute; very short intervals near a grazing crossing can be missed. Moonlight, clouds, refraction, terrain and light pollution are not modeled.</p>
          </section>
        )}
      </div>
    </div>
  );
}
