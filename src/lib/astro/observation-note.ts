import { deepSkyTargetById } from "./deep-sky";

export const OBSERVATION_NOTE_LIMIT = 4_000;
export const OBSERVATION_FILE_LIMIT = 32_768;
type Draft = { targetId: string; utc: string; notes: string };

export function observationNote(input: Draft) {
  const { targetId, utc, notes } = input;
  if (!deepSkyTargetById(targetId)) throw new Error("Choose a starter-catalog target.");
  if (utc !== "") {
    const date = new Date(utc + ":00Z");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(utc) || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 16) !== utc || date.getUTCFullYear() < 1950 || date.getUTCFullYear() > 2050)
      throw new Error("Enter a valid UTC observation minute between 1950 and 2050 or leave it blank.");
  }
  if (!notes.trim() || notes.length > OBSERVATION_NOTE_LIMIT || /\u0000/.test(notes))
    throw new Error("Enter 1 to 4,000 characters of notes.");
  return { version: 1, targetId, utc, notes } as const;
}

export function parseObservationNote(raw: string) {
  if (new TextEncoder().encode(raw).byteLength > OBSERVATION_FILE_LIMIT)
    throw new Error("Observation note files must be at most 32 KiB.");
  let data: unknown;
  try { data = JSON.parse(raw); }
  catch { throw new Error("Not an Aetherra observation note JSON file."); }
  if (typeof data !== "object" || data === null || Array.isArray(data))
    throw new Error("Not an Aetherra observation note JSON file.");
  const shape = data as Record<string, unknown>;
  if (Object.keys(shape).sort().join(",") !== "notes,targetId,utc,version" || shape.version !== 1 ||
      typeof shape.targetId !== "string" || typeof shape.utc !== "string" || typeof shape.notes !== "string")
    throw new Error("Unsupported observation note format. Only local Aetherra note files are accepted.");
  return observationNote({ targetId: shape.targetId, utc: shape.utc, notes: shape.notes });
}
