import type { Metadata } from "next";
import source from "../../../../public/data/stars.json";
import type { NamedStar } from "@/lib/astro/star-planner";
import { StarPlanner } from "./StarPlanner";

export const metadata: Metadata = { title: "Bright star planner · AETHERRA" };

// Project the already bundled catalog on the server; only the bounded bright,
// named subset is serialized into this route, with no provider fetch.
const catalog = source.stars.flatMap((row): NamedStar[] => {
  const [hip, ra, dec, magnitude, , name] = row;
  return typeof hip === "number" && hip > 0 &&
    typeof ra === "number" && ra >= 0 && ra < 360 &&
    typeof dec === "number" && dec >= -90 && dec <= 90 &&
    typeof magnitude === "number" && magnitude <= 4 &&
    typeof name === "string" && name.trim() && name.length <= 64
    ? [{ hip, ra, dec, magnitude, name }]
    : [];
}).sort((a, b) => a.magnitude - b.magnitude || a.hip - b.hip).slice(0, 256);

export default function Page() {
  return <StarPlanner catalog={catalog} />;
}
