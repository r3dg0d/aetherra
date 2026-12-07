import { Suspense } from "react";
import type { Metadata } from "next";
import { DeepSkyPlanner } from "./DeepSkyPlanner";

export const metadata: Metadata = { title: "Deep-sky starter catalog · AETHERRA" };

export default function Page() {
  return <Suspense fallback={<p className="px-4 pt-20">Loading deep-sky planner…</p>}><DeepSkyPlanner /></Suspense>;
}
