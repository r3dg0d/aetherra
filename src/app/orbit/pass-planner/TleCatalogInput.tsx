"use client";

import { useRef, useState } from "react";
import { readTleCatalog, type TleCatalog } from "@/lib/orbit/tle-catalog";

export function TleCatalogInput({ onSelect }: { onSelect: (elements: string) => void }) {
  const request = useRef(0);
  const [catalog, setCatalog] = useState<TleCatalog | null>(null);
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function open(file: File | null) {
    if (!file) return; // Closing the picker does not clear a valid prior import.
    const id = ++request.current;
    setPending(true);
    setError("");
    setCatalog(null);
    setChoice("");
    try {
      const result = await readTleCatalog(file);
      if (request.current === id) {
        setCatalog(result);
        if (result.entries.length === 1) setChoice("0");
      }
    } catch (err) {
      if (request.current === id) setError(err instanceof Error ? err.message : "Could not read this TLE file.");
    } finally {
      if (request.current === id) setPending(false);
    }
  }

  const selected = catalog && choice !== "" ? catalog.entries[Number(choice)] : null;
  return (
    <section className="space-y-2 rounded-lg border hairline p-3 text-sm" aria-label="Local TLE catalog">
      <label className="block">
        Open local TLE file
        <input type="file" accept=".tle,.txt,text/plain" className="input mt-1 block min-h-11 w-full"
          aria-describedby="tle-file-help" onChange={(event) => {
            const file = event.currentTarget.files?.item(0) ?? null;
            event.currentTarget.value = "";
            void open(file);
          }} />
      </label>
      <p id="tle-file-help" className="text-xs text-starlight/70">UTF-8 text, up to 128 KiB and 512 records. The file is read in this tab, not uploaded.</p>
      {pending && <p role="status">Reading local element records…</p>}
      {error && <p role="alert" className="text-alert">{error} Your existing planner inputs were kept.</p>}
      {catalog && (
        <>
          <p role="status">{catalog.entries.length} valid {catalog.entries.length === 1 ? "record" : "records"}{catalog.skipped ? `; ${catalog.skipped} invalid or incomplete skipped.` : "."}</p>
          {catalog.firstIssue && <p className="text-xs text-sim">{catalog.firstIssue}</p>}
          <label className="block">
            Element record
            <select value={choice} onChange={(event) => setChoice(event.target.value)} className="input mt-1 block min-h-11 w-full max-w-full">
              <option value="" disabled>Choose one record…</option>
              {catalog.entries.map((entry, index) => (
                <option value={index} key={entry.line}>{entry.name} · NORAD {entry.id} · {entry.epoch.toISOString().slice(0, 16).replace("T", " ")} UTC</option>
              ))}
            </select>
          </label>
          <button type="button" className="btn min-h-11" disabled={!selected} onClick={() => { if (selected) onSelect(selected.elements); }}>Use selected elements</button>
        </>
      )}
    </section>
  );
}
