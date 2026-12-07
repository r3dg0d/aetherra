"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { DataBadge } from "@/components/shell/DataBadge";
import { ISS_TEACHING_TLE, parsePlannerTle, parsePlannerUtc, plannerStartRange, plannerWindow, planPasses, PLANNER_HOURS, TEACHING_START } from "@/lib/orbit/pass-planner";
import { useView } from "@/lib/store/app";
import { MAX_CALENDAR_PASSES, passCalendar, selectedPassCalendar } from "@/lib/orbit/pass-calendar";
import { TleCatalogInput } from "./TleCatalogInput";
import { isViewingCandidate, type SatelliteLighting } from "@/lib/orbit/pass-lighting";

const initial = { elements: "", startUtc: "", latitude: "51.4769", longitude: "0", observingFloor: "0" };
const inUtc = (value: Date) => value.toISOString().slice(0, 19).replace("T", " ") + " UTC";
const azimuth = (value: number) => `${Math.round(value) % 360}°`;

type WindowAge = ReturnType<typeof plannerWindow>;

function AgeAssessment({ window }: { window: WindowAge }) {
  const direction = window.direction === "straddles" ? "crosses the element epoch" : `is ${window.direction} the element epoch`;
  return (
    <div data-testid="epoch-assessment" aria-live="polite">
      <p>The window {direction}. Its farthest point is {window.farthestDays.toFixed(1)} days from the epoch.</p>
      {window.age === "outside" && <p className="text-alert">Outside the supported seven-day window. Start nearer the epoch, or find elements nearer the requested date.</p>}
      {window.age === "caution" && <p className="text-sim">Use caution: the window extends more than three days from these elements. Timing may drift.</p>}
      {window.age === "near" && <p>Near the epoch does not guarantee accuracy, especially after a maneuver.</p>}
    </div>
  );
}

const lightingLabel: Record<SatelliteLighting, string> = {
  sunlit: "Satellite estimated sunlit",
  "earth-shadow": "Satellite estimated in Earth's shadow",
  partial: "Satellite estimated partly shadowed",
  unknown: "Satellite illumination unavailable",
};

export function PassPlanner() {
  const [inputs, setInputs] = useState(initial);
  const [result, setResult] = useState<ReturnType<typeof planPasses> | null>(null);
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const elementInfo = useMemo(() => {
    if (!inputs.elements.trim()) return null;
    try {
      const { id, epoch, sample } = parsePlannerTle(inputs.elements);
      return { id, epoch, sample, range: plannerStartRange(epoch) };
    } catch {
      return null;
    }
  }, [inputs.elements]);
  const assessment = useMemo(() => {
    if (!elementInfo || !inputs.startUtc) return null;
    try {
      return plannerWindow(elementInfo.epoch, parsePlannerUtc(inputs.startUtc));
    } catch {
      return null;
    }
  }, [elementInfo, inputs.startUtc]);
  useEffect(() => {
    if (!result) {
      useView.getState().setData("UNAVAILABLE", "No pass estimate calculated");
    } else {
      useView.getState().setData(result.sample ? "SIMULATED" : "PREDICTED",
        result.sample ? "Synthetic teaching elements, not the real ISS" : "Local SGP4 calculation; not an observation");
    }
  }, [result]);

  function update(next: typeof initial) {
    setInputs(next);
    setSelected(new Set());
    setDownloadError("");
    setResult(null);
    setError("");
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSelected(new Set());
    setDownloadError("");
    try {
      setResult(planPasses(inputs));
      setError("");
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Could not predict passes for these inputs.");
    }
  }

  const displayed = result?.passes.slice(0, MAX_CALENDAR_PASSES) ?? [];
  const calendarContext = result && {
    epoch: result.epoch, noradId: result.id, simulated: result.sample, windowStart: result.start, observingFloor: result.observingFloor,
  };

  function togglePass(key: number, checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function downloadCalendar(build: () => { filename: string; contents: string }) {
    setDownloadError("");
    let calendar;
    try {
      calendar = build();
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Could not prepare this calendar.");
      return;
    }
    const { filename, contents } = calendar;
    const url = URL.createObjectURL(new Blob([contents], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  return (
    <div className="scroll-thin h-full overflow-y-auto px-4 pb-24 pt-20">
      <div className="mx-auto max-w-3xl space-y-5 pb-4">
        <header>
          <Link href="/orbit" className="btn mb-3">Back to Orbit</Link>
          <h1 className="text-2xl font-light tracking-wide">Satellite pass planner</h1>
          <p className="mt-2 text-sm text-starlight/70">Estimate when a satellite such as the ISS passes over a chosen point. Supply a two-line element set (TLE) or load the offline teaching example.</p>
          <p className="mt-1 text-sm text-starlight/70">This tool uses only the coordinates you type and computes in this tab. It doesn’t request geolocation, upload or save your inputs, or fetch orbital elements.</p>
        </header>
        <form onSubmit={calculate} className="glass space-y-4 p-4" aria-label="Pass planner inputs">
          <label className="block text-sm">
            <span className="mb-1 block">Two-line element set (TLE)</span>
            <textarea className="input mono w-full resize-y" value={inputs.elements} onChange={(e) => update({ ...inputs, elements: e.target.value })}
              rows={4} maxLength={512} required spellCheck={false} autoComplete="off" aria-describedby="tle-help" />
          </label>
          <p id="tle-help" className="text-xs text-starlight/60">Paste both lines with their original spacing and checksums. A name on the first line is optional.</p>
          <TleCatalogInput onSelect={(elements) => update({ ...inputs, elements })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Latitude (°)
              <input className="input mt-1 block min-h-11 w-full" type="number" step="any" min="-90" max="90" required
                value={inputs.latitude} onChange={(e) => update({ ...inputs, latitude: e.target.value })} />
            </label>
            <label className="text-sm">Longitude (°, east positive)
              <input className="input mt-1 block min-h-11 w-full" type="number" step="any" min="-180" max="180" required
                value={inputs.longitude} onChange={(e) => update({ ...inputs, longitude: e.target.value })} />
            </label>
            <label className="text-sm">Minimum observing elevation (°)
              <input className="input mt-1 block min-h-11 w-full" type="number" step="any" min="0" max="60" required
                value={inputs.observingFloor} onChange={(e) => update({ ...inputs, observingFloor: e.target.value })} aria-describedby="observing-floor-help" />
            </label>
            <label className="text-sm">Prediction starts (UTC)
              <input className="input mt-1 block min-h-11 w-full" type="datetime-local" required
                value={inputs.startUtc} onChange={(e) => update({ ...inputs, startUtc: e.target.value })} />
            </label>
          </div>
          <p id="observing-floor-help" className="text-xs text-starlight/60">Use 0° for the geometric horizon. Raise the observing floor to ignore low segments, such as those behind buildings or trees. A pass must still peak at 10° or higher.</p>
          <p className="text-xs text-starlight/60">Coordinates default to Greenwich at sea level. The {PLANNER_HOURS}-hour window must stay within seven days of the TLE epoch.</p>
          {elementInfo && (
            <section className="space-y-2 rounded-lg border hairline p-3 text-xs text-starlight/75" aria-label="Element epoch and timing">
              <p className="text-sm">NORAD {elementInfo.id} · Element epoch: {inUtc(elementInfo.epoch)}</p>
              {elementInfo.sample && <p className="text-sim">Synthetic teaching elements, not the real ISS.</p>}
              <p>Allowed starts (UTC): {inUtc(elementInfo.range.earliest)} to {inUtc(elementInfo.range.latest)}.</p>
              <button className="btn min-h-11" type="button" onClick={() => update({ ...inputs, startUtc: elementInfo.range.atEpoch.toISOString().slice(0, 16) })}>Start at element epoch</button>
              {assessment && <AgeAssessment window={assessment} />}
            </section>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary min-h-11" type="submit">Calculate passes</button>
            <button className="btn min-h-11" type="button" onClick={() => update({ ...initial, elements: ISS_TEACHING_TLE, startUtc: TEACHING_START })}>Load synthetic ISS example</button>
          </div>
          {error && <p role="alert" className="text-sm text-alert">{error}</p>}
        </form>
        {result && (
          <section className="glass space-y-3 p-4" aria-labelledby="pass-title" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="pass-title" className="text-lg">Pass estimates</h2>
              <DataBadge value={result.sample ? "SIMULATED" : "PREDICTED"} note={result.sample ? "Teaching example, not the real ISS" : "Computed from the supplied elements, not observed"} />
            </div>
            <p className="text-sm">{result.name} · NORAD {result.id}</p>
            <p className="break-words text-xs text-starlight/70">Element epoch: {inUtc(result.epoch)}. Window: {inUtc(result.start)} to {inUtc(result.end)}.</p>
            <p className="text-xs text-starlight/70">Observing floor: {result.observingFloor}°. Minimum peak: {result.minimumPeak}°.</p>
            {result.sample && <p className="text-sm text-sim">Synthetic teaching orbit. These are not real or current ISS passes.</p>}
            {result.window.age === "caution" && <p className="text-sm text-sim">Parts of this window are over three days from the element epoch. Treat these times as rough estimates.</p>}
            {result.passes.length === 0 ? (
              <p className="text-sm">No passes reaching {result.minimumPeak}° and dropping below the observing floor before the window ends were found.</p>
            ) : (
              <fieldset className="min-w-0 space-y-2">
                <legend className="text-sm font-medium">Choose passes for one calendar file</legend>
                <ol className="space-y-2">
                  {displayed.map((pass) => (
                    <li key={pass.rise.toISOString()} className="space-y-1 rounded-lg border hairline p-3 text-sm">
                      <p>{pass.rise.getTime() === result.start.getTime()
                        ? (result.observingFloor === 0 ? "Already above the horizon when the window opens" : `Already above ${result.observingFloor}° when the window opens`)
                        : `${result.observingFloor === 0 ? "Rise" : `Reaches ${result.observingFloor}°`}: ${inUtc(pass.rise)} · ${azimuth(pass.riseAzDeg)} azimuth`}</p>
                      <p>{pass.culmination.getTime() === result.start.getTime() ? "Highest sample in window" : "Peak"}: {inUtc(pass.culmination)} · {pass.maxElevationDeg.toFixed(1)}° elevation</p>
                      <p>{result.observingFloor === 0 ? "Set" : `Falls below ${result.observingFloor}°`}: {inUtc(pass.set)} · {azimuth(pass.setAzDeg)} azimuth</p>
                      <p className="text-xs text-starlight/60">{pass.visible == null ? "Observer twilight unavailable" : pass.visible ? "Observer Sun below −6°" : "Observer Sun at or above −6°"} · {lightingLabel[pass.satelliteLighting]}</p>
                      {isViewingCandidate(pass.visible, pass.satelliteLighting) && (
                        <p className="text-xs text-teal">Viewing candidate at this sample, not guaranteed visible.</p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-4">
                        <label className="inline-flex min-h-11 items-center gap-2">
                          <input type="checkbox" checked={selected.has(pass.rise.getTime())}
                            aria-label={`Include pass starting at ${inUtc(pass.rise)} in selected calendar`}
                            onChange={(e) => togglePass(pass.rise.getTime(), e.target.checked)} />
                          Include in selection
                        </label>
                        <button type="button" className="btn min-h-11" onClick={() => calendarContext && downloadCalendar(() => passCalendar({ ...calendarContext, pass }))} aria-label={`Download calendar event for the pass at ${inUtc(pass.culmination)}`}>Download calendar event</button>
                      </div>
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="btn min-h-11" disabled={selected.size === 0}
                    onClick={() => calendarContext && selected.size > 0 && downloadCalendar(() => selectedPassCalendar(
                      calendarContext, displayed.filter((pass) => selected.has(pass.rise.getTime())),
                    ))}>Download selected calendar</button>
                  <span role="status" className="text-xs text-starlight/70">{selected.size} selected</span>
                </div>
              </fieldset>
            )}
            {downloadError && <p role="alert" className="text-sm text-alert">{downloadError}</p>}
            {result.passes.length > 0 && <p className="text-xs text-starlight/60">Downloads are tentative local calendar files. They omit your coordinates but still contain the pass time.</p>}
            {result.passes.length > MAX_CALENDAR_PASSES && <p className="text-xs">Showing the first {MAX_CALENDAR_PASSES} of {result.passes.length} estimates.</p>}
            <p className="text-xs text-starlight/60">Geometric estimates from 20-second samples and SGP4. Timing worsens as elements age. Lighting is a spherical Earth-shadow estimate at the highest sampled point, not for the full pass. Weather, terrain, obstacles, and apparent brightness are not modeled. Not for mission planning.</p>
          </section>
        )}
      </div>
    </div>
  );
}
