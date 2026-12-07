import { normalizeStreetlightView } from "@/lib/streetlight-view";
import { json, bad } from "@/server/http";
import { getStreetlights, OVERPASS_META } from "@/providers/overpass/adapter";
import { envelope } from "@/providers/core/envelope";
import { ProviderError } from "@/providers/core/types";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const b = { s: Number(sp.get("s")), w: Number(sp.get("w")), n: Number(sp.get("n")), e: Number(sp.get("e")) };
  if (["s", "w", "n", "e"].some((k) => !sp.get(k)?.trim()) || Object.values(b).some((v) => !Number.isFinite(v))) return bad("s,w,n,e required");
  const view = normalizeStreetlightView(b);
  if (!view) return bad("Street lamp bounds must describe an ordered view within 0.05 square degrees.");
  try {
    const r = await getStreetlights(view);
    return json(envelope(OVERPASS_META, r.value, r.fetchedAt, {
      stale: r.stale,
      notice: r.stale
        ? "Showing cached OpenStreetMap street lamp positions because the refresh is unavailable."
        : "Mapped OpenStreetMap street lamp positions.",
    }), r.stale ? {} : { maxAge: 3600 });
  } catch (e) {
    const retry = e instanceof ProviderError ? e.retryAfterSeconds : undefined;
    return json(envelope(OVERPASS_META, [], null, { notice: (e as Error).message }), {
      status: 502,
      headers: retry === undefined ? undefined : { "Retry-After": String(retry) },
    });
  }
}
