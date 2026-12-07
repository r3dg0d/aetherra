import type { Metadata } from "next";
import { PassPlanner } from "./PassPlanner";

export const metadata: Metadata = { title: "Satellite pass planner · AETHERRA" };

export default function Page() {
  return <PassPlanner />;
}
