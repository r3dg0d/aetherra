import { expect, it } from "vitest";
import { ISS_TEACHING_TLE } from "@/lib/orbit/pass-planner";
import { readTleCatalog, TLE_FILE_LIMIT } from "@/lib/orbit/tle-catalog";

const historical = [
  "0 Vallado case",
  "1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753",
  "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667",
].join("\n");

it("reads BOM/CRLF, accepts an optional name, and retains records on either side of bad TLEs", async () => {
  const corrupted = ISS_TEACHING_TLE.replace("51.6416", "51.7416");
  const text = ["\uFEFF# teaching fixture", historical, corrupted, ISS_TEACHING_TLE].join("\n").replace(/\n/g, "\r\n");
  const result = await readTleCatalog(new Blob([text]));
  expect(result.entries.map(({ id, name }) => [id, name])).toEqual([
    [5, "Vallado case"], [25544, "ISS-like classroom example (synthetic)"],
  ]);
  expect(result.entries[0].epoch.toISOString()).toMatch(/^2000-06-27T18:50:/);
  expect(result.firstIssue).toContain("Line 6: TLE checksum failed");
  expect(result.skipped).toBe(1);
});

it("reports and skips an incomplete entry without losing the next record", async () => {
  const [,, second] = ISS_TEACHING_TLE.split("\n");
  const result = await readTleCatalog(new Blob([second + "\n1 missing-partner\n" + historical]));
  expect(result.entries.map(({ id }) => id)).toEqual([5]);
  expect(result.skipped).toBe(2);
  expect(result.firstIssue).toContain("Line 1: Second TLE line had no matching first line.");
});

it("rejects bytes, malformed collections, and excessive file/record counts", async () => {
  await expect(readTleCatalog(new Blob([new Uint8Array([255, 254])]))).rejects.toThrow("UTF-8");
  await expect(readTleCatalog(new Blob(["\0"]))).rejects.toThrow("control characters");
  await expect(readTleCatalog(new Blob(["not a catalog"]))).rejects.toThrow("No two-line element records");
  await expect(readTleCatalog(new Blob(["a".repeat(TLE_FILE_LIMIT + 1)]))).rejects.toThrow("128 KiB");
  await expect(readTleCatalog(new Blob([(historical + "\n").repeat(513)]))).rejects.toThrow("512 TLE");
});
