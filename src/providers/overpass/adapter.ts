import "server-only";
import { z } from "zod";
import { streetlightViewKey, type StreetlightBounds } from "@/lib/streetlight-view";
import { fetchJson } from "../core/http";
import { cached } from "../core/cache";
import { registerProvider } from "../core/registry";
import type { ProviderMetadata } from "../core/types";

export const OVERPASS_META: ProviderMetadata = registerProvider({
  id: "overpass",
  name: "OpenStreetMap Overpass API",
  operator: "OpenStreetMap contributors / Overpass API operators",
  homepage: "https://wiki.openstreetmap.org/wiki/Overpass_API",
  license: "ODbL 1.0",
  termsUrl: "https://www.openstreetmap.org/copyright",
  attribution: "© OpenStreetMap contributors (ODbL)",
  dataClass: "HISTORICAL",
  expectedRefreshSeconds: 86400,
  requiresCredentials: false,
  envVars: ["OVERPASS_URL"],
  rateLimit: "Fair use; queries limited to small areas and cached 24 h",
});

const MAX_LAMPS = 5000;
const snapshot = z.object({
  elements: z.array(z.object({
    type: z.literal("node"),
    id: z.number().int().positive(),
    lat: z.number(),
    lon: z.number(),
    tags: z.record(z.string(), z.string()).optional(),
  })).max(MAX_LAMPS + 1),
  remark: z.unknown().optional(),
});

function decodeStreetlights(payload: unknown, view: StreetlightBounds) {
  const result = snapshot.safeParse(payload);
  if (!result.success || result.data.remark !== undefined) {
    throw new Error("Overpass returned an incomplete or invalid street lamp response.");
  }
  const { elements } = result.data;
  if (elements.length > MAX_LAMPS) {
    throw new Error("Too many mapped street lamps for this view. Zoom in to see a smaller area.");
  }
  const seen = new Set<number>();
  return elements.map(({ id, lat, lon, tags }) => {
    if (lat < view.s || lat > view.n || lon < view.w || lon > view.e || seen.has(id)) {
      throw new Error("Overpass returned an invalid street lamp position or duplicate.");
    }
    seen.add(id);
    return { id, lat, lon, lampType: tags?.["lamp_type"] ?? tags?.["light:method"] ?? null };
  });
}

/** Streetlights (highway=street_lamp) in a normalized small view. */
export async function getStreetlights(bb: StreetlightBounds) {
  return cached(`overpass:lamps:${streetlightViewKey(bb)}`, 24 * 3600_000, async () => {
    const q = `[out:json][timeout:25];node["highway"="street_lamp"](${streetlightViewKey(bb)});out ${MAX_LAMPS + 1};`;
    return fetchJson(process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter", {
      provider: OVERPASS_META.id, method: "POST", body: new URLSearchParams({ data: q }).toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" }, timeoutMs: 55000, retries: 0,
    }, (payload) => decodeStreetlights(payload, bb));
  });
}
