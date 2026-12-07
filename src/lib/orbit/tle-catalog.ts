import { parsePlannerTle } from "./pass-planner";

export const TLE_FILE_LIMIT = 128 * 1024;
const PAIR_LIMIT = 512;

export interface CatalogEntry {
  elements: string;
  id: number;
  name: string;
  epoch: Date;
  line: number;
}

export interface TleCatalog {
  entries: CatalogEntry[];
  skipped: number;
  firstIssue: string | null;
}

/** Decode one explicitly selected local file. Does not read any path or URL. */
export async function readTleCatalog(file: Blob): Promise<TleCatalog> {
  if (file.size > TLE_FILE_LIMIT) throw new Error("Choose a TLE text file at most 128 KiB.");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error("This file could not be read as UTF-8 text.");
  }
  for (const c of text) {
    const code = c.charCodeAt(0);
    if ((code < 32 && c !== "\t" && c !== "\r" && c !== "\n") || code === 127)
      throw new Error("This file contains non-text control characters.");
  }

  const entries: CatalogEntry[] = [];
  let skipped = 0;
  let firstIssue: string | null = null;
  let title = "";
  let seen = 0;
  const lines = text.split(/\r?\n/).map((s, i) => ({ text: s.trim(), line: i + 1 })).filter((s) => s.text && !s.text.startsWith("#"));
  const skip = (line: number, reason: string) => {
    skipped++;
    firstIssue ??= `Line ${line}: ${reason}`;
  };

  for (let i = 0; i < lines.length; i++) {
    const { text: line, line: number } = lines[i];
    if (line.startsWith("1 ")) {
      if (++seen > PAIR_LIMIT) throw new Error("Choose a file with at most 512 TLE records.");
      const next = lines[i + 1]?.text;
      if (!next?.startsWith("2 ")) {
        skip(number, "First TLE line had no matching second line.");
      } else {
        const elements = [title, line, next].filter(Boolean).join("\n");
        i++;
        try {
          const { id, name, epoch } = parsePlannerTle(elements);
          entries.push({ id, name, epoch, elements, line: number });
        } catch (error) {
          skip(number, error instanceof Error ? error.message : "Invalid element set.");
        }
      }
      title = "";
    } else if (line.startsWith("2 ")) {
      skip(number, "Second TLE line had no matching first line.");
      title = "";
    } else {
      // CelesTrak's optional name can be prefixed with zero. Keep this local
      // metadata out of filenames/exports and cap it before validation.
      title = line.replace(/^0\s+/, "").slice(0, 96);
    }
  }
  if (entries.length === 0) throw new Error(firstIssue ?? "No two-line element records were found.");
  return { entries, skipped, firstIssue };
}
