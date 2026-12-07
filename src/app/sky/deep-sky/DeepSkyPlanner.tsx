"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { DataBadge } from "@/components/shell/DataBadge";
import { DEEP_SKY_TARGETS, deepSkyTargetById } from "@/lib/astro/deep-sky";
import { deepSkyCalendar } from "@/lib/astro/deep-sky-calendar";
import { planDeepSkyTarget } from "@/lib/astro/star-planner";
import { useView } from "@/lib/store/app";

const initial = { id: "M31", utc: "", latitude: "", longitude: "", minAltitude: "20", utcDays: "1" };
const utc = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ") + " UTC";
const az = (direction: number) => ((Math.round(direction * 10) / 10) % 360).toFixed(1);

export function DeepSkyPlanner() {
  const id = deepSkyTargetById(useSearchParams().get("messier"))?.id ?? initial.id;
  return <DeepSkyPlanningForm key={id} initialTarget={id} />;
}

function DeepSkyPlanningForm({ initialTarget }: { initialTarget: string }) {
  const [form, setForm] = useState(() => ({ ...initial, id: initialTarget }));
  const [result, setResult] = useState<ReturnType<typeof planDeepSkyTarget> | null>(null);
  const [error, setError] = useState("");
  const [calendarError, setCalendarError] = useState("");
  useEffect(() => {
    useView.getState().setData(result ? "PREDICTED" : "UNAVAILABLE",
      result ? "Computed deep-sky catalog geometry, not an observation" : "No deep-sky position calculated");
  }, [result]);

  function update(field: keyof typeof initial, value: string) {
    setForm((old) => ({ ...old, [field]: value }));
    setResult(null);
    setError("");
    setCalendarError("");
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    setError("");
    setCalendarError("");
    try {
      setResult(planDeepSkyTarget(form.id, form, Number(form.utcDays)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not calculate the selected target.");
    }
  }

  function saveWindow(targetId: string, start: Date, end: Date) {
    setCalendarError("");
    try {
      const { filename, contents } = deepSkyCalendar({ targetId, start, end });
      const url = URL.createObjectURL(new Blob([contents], { type: "text/calendar;charset=utf-8" }));
      const link = document.createElement("a");
      try {
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (err) {
      setCalendarError(err instanceof Error ? err.message : "Could not prepare the calendar file.");
    }
  }

  return (
    <div className="scroll-thin h-full overflow-y-auto px-4 pb-24 pt-20">
      <div className="mx-auto max-w-3xl space-y-5">
        <header className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Link href="/sky" className="btn min-h-11">Back to Sky</Link>
            <Link href="/sky/star-planner" className="btn min-h-11">Bright star planner</Link>
          </div>
          <h1 className="text-2xl font-light tracking-wide">Deep-sky starter catalog</h1>
          <p className="text-sm text-starlight/75">Plan one of {DEEP_SKY_TARGETS.length} Messier objects. Locations and times are computed in this tab without geolocation, a provider request, uploads or saved coordinates.</p>
        </header>
        <form className="glass space-y-4 p-4" autoComplete="off" aria-label="Deep-sky planning inputs" onSubmit={calculate}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Catalog object
              <select className="input mt-1 block min-h-11 w-full" value={form.id} onChange={(event) => update("id", event.target.value)}>
                {DEEP_SKY_TARGETS.map(({ id, name }) => <option key={id} value={id}>{id} · {name}</option>)}
              </select>
            </label>
            <label className="min-w-0 text-sm">Time (UTC)
              <input className="input mt-1 block min-h-11 w-full min-w-0" type="datetime-local" required min="1950-01-01T00:00" max="2050-12-31T23:59"
                value={form.utc} onChange={(event) => update("utc", event.target.value)} />
            </label>
            <label className="text-sm">UTC dates to plan
              <select className="input mt-1 block min-h-11 w-full" value={form.utcDays} onChange={(event) => update("utcDays", event.target.value)}>
                <option value="1">1 date</option>
                <option value="3">3 consecutive dates</option>
                <option value="7">7 consecutive dates</option>
              </select>
            </label>
            <label className="text-sm">Latitude (°)
              <input className="input mt-1 block min-h-11 w-full" type="number" required min="-90" max="90" step="any"
                value={form.latitude} onChange={(event) => update("latitude", event.target.value)} />
            </label>
            <label className="text-sm">Longitude (°, east positive)
              <input className="input mt-1 block min-h-11 w-full" type="number" required min="-180" max="180" step="any"
                value={form.longitude} onChange={(event) => update("longitude", event.target.value)} />
            </label>
            <label className="text-sm">Minimum elevation (°)
              <input className="input mt-1 block min-h-11 w-full" type="number" required min="0" max="85" step="any"
                value={form.minAltitude} onChange={(event) => update("minAltitude", event.target.value)} />
            </label>
          </div>
          <button className="btn btn-primary min-h-11" type="submit">Plan this target</button>
          {error && <p role="alert" className="text-sm text-alert">{error}</p>}
        </form>
        {result && (
          <section className="glass space-y-3 p-4" aria-labelledby="target-title" aria-live="polite">
            <h2 id="target-title" className="text-lg">{result.target.id} · {result.target.name}</h2>
            <p className="text-sm">{result.target.kind} · {utc(result.date)}</p>
            <DataBadge value="PREDICTED" note="Catalog geometry, not an observation" />
            <p className="text-sm">Elevation {result.alt.toFixed(1)}° · Azimuth {az(result.az)}° clockwise from true north · Sun elevation {result.solarAltitude.toFixed(1)}°.</p>
            {result.alt < result.minimum && <p className="text-sm">Below the chosen {result.minimum}° floor at the selected minute.</p>}
            <h3 className="font-medium">Estimated dark windows by UTC date</h3>
            <p className="text-xs text-starlight/70">Target at or above {result.minimum}° while the Sun is below {result.dark.threshold}°. Windows crossing midnight appear in separate UTC date groups. The selected time of day controls the position above, not the date groups.</p>
            <p className="text-xs text-starlight/70">Save one window as a local calendar file. Observer coordinates are omitted, but event times can still reveal your plans if shared.</p>
            {calendarError && <p role="alert" className="text-sm text-alert">{calendarError}</p>}
            {result.nightPlan.map(({ day, windows, qualifyingMs }) => {
              const label = day.toISOString().slice(0, 10);
              return (
                <section className="space-y-2" key={label} aria-labelledby={`dark-${label}`}>
                  <h4 id={`dark-${label}`} className="text-sm font-medium">
                    <time dateTime={label}>{label} UTC</time>{qualifyingMs > 0 && ` · ${qualifyingMs < 60_000 ? "<1" : Math.round(qualifyingMs / 60_000)} min total (approx.)`}
                  </h4>
                  {windows.length > 0 ? (
                    <ul className="space-y-2">
                      {windows.map(({ start, end }) => (
                        <li key={start.toISOString()} className="space-y-2 break-words rounded-lg border hairline p-2 text-sm">
                          <div><time dateTime={start.toISOString()}>{utc(start)}</time> to <time dateTime={end.toISOString()}>{utc(end)}</time></div>
                          <button className="btn min-h-11" type="button" aria-label={`Save calendar file for ${result.target.id}, ${utc(start)}`}
                            onClick={() => saveWindow(result.target.id, start, end)}>Save .ics</button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm">No qualifying window estimated on this UTC date.</p>}
                </section>
              );
            })}
            <p className="text-xs text-starlight/70">A rounded catalog reference point, not the extent or brightness of the object. Five-minute sampling can miss brief windows. Moonlight, terrain, refraction, sky brightness and weather are not modeled.</p>
            <p className="text-xs text-starlight/70">The chart uses Sky’s current observer and simulation time, not the coordinates or time from this form.</p>
            <Link href={`/sky?messier=${result.target.id}`} className="btn mr-2 min-h-11">Locate in Sky</Link>
            <Link href={`/sky/observation-notes?messier=${result.target.id}`} className="btn mr-2 min-h-11">Write observation note</Link>
            <a href={result.target.source} className="btn min-h-11" rel="noreferrer">NASA coordinate reference (online)</a>
          </section>
        )}
      </div>
    </div>
  );
}
