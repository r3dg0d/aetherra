import type { Metadata } from "next";
import { ObservingWindow } from "./ObservingWindow";

export const metadata: Metadata = { title: "Twilight planner · AETHERRA" };

export default function Page() {
  return <ObservingWindow />;
}
