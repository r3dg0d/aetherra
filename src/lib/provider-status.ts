import { DATA_CLASSES, type DataClass } from "./classification";

type FeedState = "ok" | "degraded" | "down" | "idle" | "unconfigured";
type P = {
  id: string; name: string; operator: string; homepage: string; license: string;
  termsUrl?: string; attribution: string; dataClass: DataClass; expectedRefreshSeconds: number;
  rateLimit?: string; envVars: { name: string; set: boolean }[]; status: { state: FeedState };
};

type StatusSnapshot = {
  providers: P[];
  launches?: unknown;
  webPush: { configured: boolean };
  faaSwim: { notice: string };
  cesiumIon: { configured: boolean };
  database: string;
};

const feedStates: readonly FeedState[] = ["ok", "degraded", "down", "idle", "unconfigured"];
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const string = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const link = (value: unknown) => {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
};
const flag = (value: unknown) => object(value) && typeof value.configured === "boolean";

function provider(p: unknown): p is P {
  return object(p) &&
    [p.id, p.name, p.operator, p.license, p.attribution].every(string) &&
    link(p.homepage) && (p.termsUrl === undefined || link(p.termsUrl)) &&
    (p.rateLimit === undefined || string(p.rateLimit)) &&
    DATA_CLASSES.some((value) => value === p.dataClass) &&
    typeof p.expectedRefreshSeconds === "number" && p.expectedRefreshSeconds > 0 && Number.isFinite(p.expectedRefreshSeconds) &&
    Array.isArray(p.envVars) && p.envVars.every((mark) => object(mark) && string(mark.name) && typeof mark.set === "boolean") &&
    object(p.status) && feedStates.some((state) => state === (p.status as Record<string, unknown>).state);
}

export function readProviderStatus(value: unknown): StatusSnapshot {
  if (!object(value) || !Array.isArray(value.providers) || value.providers.length === 0 || !value.providers.every(provider) ||
    new Set(value.providers.map(({ id }) => id)).size !== value.providers.length ||
    !flag(value.webPush) || !flag(value.cesiumIon) ||
    !object(value.faaSwim) || !string(value.faaSwim.notice) || !string(value.database)) {
    throw new Error("Invalid provider status response");
  }
  return value as StatusSnapshot;
}

export const feedHealth: Record<FeedState, string> = {
  ok: "Last recorded fetch succeeded",
  degraded: "Recent fetch failed",
  down: "Unavailable after repeated failures",
  idle: "No recent check recorded",
  unconfigured: "Not configured",
};
