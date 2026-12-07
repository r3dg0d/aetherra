import { Suspense } from "react";
import type { Metadata } from "next";
import { ObservationNotes } from "./ObservationNotes";

export const metadata: Metadata = { title: "Observation notes · AETHERRA" };

export default function Page() {
  return <Suspense fallback={<p className="px-4 pt-20">Loading observation notes…</p>}><ObservationNotes /></Suspense>;
}
