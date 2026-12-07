import { expect, it } from "vitest";
import { observationNote, parseObservationNote } from "@/lib/astro/observation-note";

const draft = { targetId: "M42", utc: "2024-02-29T11:24", notes: "Not seen\nThere was cloud cover. 🌙" };

it("round trips only supported local notes and rejects hidden location metadata", () => {
  const encoded = observationNote(draft);
  expect(parseObservationNote(JSON.stringify(encoded))).toEqual({ ...draft, version: 1 });
  for (const extra of [{ latitude: 12 }, { longitude: 34 }, { location: "private" }, { coordinates: [] }]) {
    expect(() => parseObservationNote(JSON.stringify({ ...encoded, ...extra }))).toThrow(/format/);
  }
  expect(parseObservationNote(JSON.stringify({ ...encoded, utc: "" })).utc).toBe("");
});

it("rejects unsupported, injected or oversized files without partial parsing", () => {
  const encoded = observationNote(draft);
  for (const bad of ["", "null", "[]", "<script>alert(1)</script>", "{}"])
    expect(() => parseObservationNote(bad)).toThrow();
  expect(() => parseObservationNote("🌙".repeat(8_193))).toThrow(/32 KiB/);
  expect(() => parseObservationNote(JSON.stringify({ ...encoded, version: 2 }))).toThrow(/format/);
  expect(() => observationNote({ ...draft, notes: "x".repeat(4001) })).toThrow(/characters/);
  expect(() => observationNote({ ...draft, notes: "   " })).toThrow(/characters/);
  expect(() => observationNote({ ...draft, targetId: "M900" })).toThrow(/target/);
  expect(() => observationNote({ ...draft, utc: "2025-02-29T11:24" })).toThrow(/minute/);
});
