import { expect, it } from "vitest";
import { EARTH_RADIUS_KM } from "@/lib/astro/coords";
import { isViewingCandidate, solarDiskOverlap, sunEarthFixed } from "@/lib/orbit/pass-lighting";

it("classifies full disk eclipse, geometric twilight edge and direct sunlight", () => {
  const sun = [149_600_000, 0, 0] as const;
  expect(solarDiskOverlap([-7000, 0, 0], sun)).toBe("earth-shadow");
  expect(solarDiskOverlap([-7000, EARTH_RADIUS_KM, 0], sun)).toBe("partial");
  expect(solarDiskOverlap([-7000, 7100, 0], sun)).toBe("sunlit");
  expect(solarDiskOverlap([7000, 0, 0], sun)).toBe("sunlit");
  expect(solarDiskOverlap([0, 0, 0], sun)).toBe("unknown");
  expect(solarDiskOverlap([NaN, 0, 0], sun)).toBe("unknown");
});

it("rotates the equinox Sun from the noon to the midnight side in Earth-fixed axes", () => {
  const noon = sunEarthFixed(new Date("2024-03-20T12:00:00Z"));
  const midnight = sunEarthFixed(new Date("2024-03-20T00:00:00Z"));
  expect(noon[0]).toBeGreaterThan(147_000_000);
  expect(midnight[0]).toBeLessThan(-147_000_000);
  expect(Math.abs(noon[2] / Math.hypot(...noon))).toBeLessThan(0.01);
});

it("needs both darkness and an unblocked Sun before suggesting a viewing candidate", () => {
  expect(isViewingCandidate(true, "sunlit")).toBe(true);
  expect(isViewingCandidate(false, "sunlit")).toBe(false);
  expect(isViewingCandidate(null, "sunlit")).toBe(false);
  for (const status of ["earth-shadow", "partial", "unknown"] as const)
    expect(isViewingCandidate(true, status)).toBe(false);
});
