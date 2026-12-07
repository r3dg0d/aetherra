"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { DEEP_SKY_TARGETS, deepSkyTargetById } from "@/lib/astro/deep-sky";
import { OBSERVATION_FILE_LIMIT, OBSERVATION_NOTE_LIMIT, observationNote, parseObservationNote } from "@/lib/astro/observation-note";

export function ObservationNotes() {
  const target = deepSkyTargetById(useSearchParams().get("messier"));
  return <NotesEditor key={target?.id ?? ""} initialTarget={target?.id ?? ""} />;
}

function NotesEditor({ initialTarget }: { initialTarget: string }) {
  const [draft, setDraft] = useState({ targetId: initialTarget, utc: "", notes: "" });
  const [staged, setStaged] = useState<ReturnType<typeof parseObservationNote> | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const importGeneration = useRef(0);

  function update(field: keyof typeof draft, value: string) {
    importGeneration.current++;
    setStaged(null);
    setDraft((previous) => ({ ...previous, [field]: value }));
    setError("");
    setMessage("");
  }

  function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      const note = observationNote(draft);
      const url = URL.createObjectURL(new Blob([JSON.stringify(note, null, 2) + "\n"], { type: "application/json" }));
      const link = document.createElement("a");
      try {
        link.href = url;
        link.download = `aetherra-observation-${note.targetId.toLowerCase()}.json`;
        document.body.appendChild(link);
        link.click();
        setMessage("Observation note download requested.");
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare the observation note.");
    }
  }

  async function readFile(file: File) {
    const generation = ++importGeneration.current;
    setStaged(null);
    setError("");
    setMessage("");
    try {
      if (file.size > OBSERVATION_FILE_LIMIT) throw new Error("Observation note files must be at most 32 KiB.");
      const note = parseObservationNote(await file.text());
      if (importGeneration.current === generation) setStaged(note);
    } catch (err) {
      if (importGeneration.current === generation)
        setError(err instanceof Error ? err.message : "Could not read the observation note.");
    }
  }

  return (
    <div className="scroll-thin h-full overflow-y-auto px-4 pb-24 pt-20">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Link href="/sky" className="btn min-h-11">Back to Sky</Link>
            <Link href={draft.targetId ? `/sky/deep-sky?messier=${draft.targetId}` : "/sky/deep-sky"} className="btn min-h-11">Deep-sky planner</Link>
          </div>
          <h1 className="text-2xl font-light tracking-wide">Observation notes</h1>
          <p className="text-sm text-starlight/75">Record what you saw, or note that the target wasn’t visible. These are your notes, not verified observations or model predictions.</p>
          <p className="text-sm text-starlight/75">This editor doesn’t use your location, upload notes or save drafts in your browser. Download or open a local file explicitly. Avoid typing sensitive details into a note you plan to share.</p>
        </header>
        <form className="glass space-y-3 p-4" aria-label="Observation note editor" onSubmit={save} autoComplete="off">
          <label className="block text-sm">Catalog object
            <select className="input mt-1 block min-h-11 w-full" required value={draft.targetId} onChange={(event) => update("targetId", event.target.value)}>
              <option value="">Choose a target</option>
              {DEEP_SKY_TARGETS.map(({ id, name }) => <option key={id} value={id}>{id} · {name}</option>)}
            </select>
          </label>
          <label className="block min-w-0 text-sm">Observation time (UTC, optional)
            <input type="datetime-local" className="input mt-1 block min-h-11 w-full min-w-0" min="1950-01-01T00:00" max="2050-12-31T23:59"
              value={draft.utc} onChange={(event) => update("utc", event.target.value)} />
          </label>
          <label className="block text-sm">Your notes
            <textarea className="input mt-1 block min-h-32 w-full" rows={5} maxLength={OBSERVATION_NOTE_LIMIT} required
              value={draft.notes} onChange={(event) => update("notes", event.target.value)} />
          </label>
          <button className="btn btn-primary min-h-11" type="submit">Save note as JSON</button>
        </form>
        <section className="glass space-y-3 p-4" aria-label="Open observation note">
          <label className="block text-sm">Choose a local note file
            <input type="file" className="mt-1 block min-h-11 w-full" accept=".json,application/json" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void readFile(file);
            }} />
          </label>
          {staged && (
            <div className="space-y-2">
              <p role="status">Note for {staged.targetId} is ready. Opening it replaces the current draft in this tab.</p>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-primary min-h-11" type="button" onClick={() => {
                  const { targetId, utc, notes } = staged;
                  setDraft({ targetId, utc, notes });
                  setStaged(null);
                  setMessage("Local observation note opened.");
                }}>Open note and replace draft</button>
                <button className="btn min-h-11" type="button" onClick={() => setStaged(null)}>Keep current draft</button>
              </div>
            </div>
          )}
        </section>
        {message && <p role="status" className="text-sm">{message}</p>}
        {error && <p role="alert" className="text-sm text-alert">{error}</p>}
      </div>
    </div>
  );
}
