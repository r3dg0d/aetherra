"use client";

import { create } from "zustand";
import type { ObserverLoc } from "@/lib/astro/sky";

export const OBSERVER_PRESETS: ObserverLoc[] = [
  { name: "Greenwich, UK", lat: 51.4769, lon: -0.0005, heightM: 46 },
  { name: "Kennedy Space Center, FL", lat: 28.5729, lon: -80.649, heightM: 3 },
  { name: "Mauna Kea, HI", lat: 19.8207, lon: -155.4681, heightM: 4207 },
  { name: "Atacama (ALMA), Chile", lat: -23.0193, lon: -67.7532, heightM: 5058 },
  { name: "Los Angeles, CA", lat: 34.0522, lon: -118.2437, heightM: 89 },
  { name: "New York, NY", lat: 40.7128, lon: -74.006, heightM: 10 },
  { name: "Tokyo, Japan", lat: 35.6762, lon: 139.6503, heightM: 40 },
  { name: "Sydney, Australia", lat: -33.8688, lon: 151.2093, heightM: 58 },
  { name: "Reykjavík, Iceland", lat: 64.1466, lon: -21.9426, heightM: 20 },
  { name: "Nairobi, Kenya", lat: -1.2921, lon: 36.8219, heightM: 1795 },
];

const SAVED_OBSERVER_KEY = "aetherra-observer.v1";

export function validatedObserver(value: unknown): ObserverLoc | null {
  if (!value || typeof value !== "object") return null;
  const { name, lat, lon, heightM } = value as Partial<ObserverLoc>;
  if (typeof name !== "string" || !name.trim() || name.length > 80 ||
      typeof lat !== "number" || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
      typeof lon !== "number" || !Number.isFinite(lon) || Math.abs(lon) > 180 ||
      typeof heightM !== "number" || !Number.isFinite(heightM) || heightM < -500 || heightM > 100_000) return null;
  return { name, lat, lon, heightM };
}

export const sameObserver = (a: ObserverLoc, b: ObserverLoc | null) => b !== null &&
  a.name === b.name && a.lat === b.lat && a.lon === b.lon && a.heightM === b.heightM;

interface ObserverState {
  observer: ObserverLoc;
  savedObserver: ObserverLoc | null;
  restore: () => void;
  select: (location: ObserverLoc) => void;
  save: () => boolean;
  forget: () => boolean;
}

/** Shared current-tab observer. Only user-invoked save/forget write its key. */
export const useObserver = create<ObserverState>((set, get) => ({
  observer: OBSERVER_PRESETS[0],
  savedObserver: null,
  restore: () => {
    try {
      const raw = localStorage.getItem(SAVED_OBSERVER_KEY);
      const saved = raw ? validatedObserver(JSON.parse(raw)) : null;
      if (saved) set({ observer: saved, savedObserver: saved });
    } catch {
      // A blocked or corrupted browser store does not prevent session use.
    }
  },
  select: (location) => {
    const observer = validatedObserver(location);
    if (observer) set({ observer });
  },
  save: () => {
    const { observer } = get();
    try {
      localStorage.setItem(SAVED_OBSERVER_KEY, JSON.stringify(observer));
    } catch { return false; }
    set({ savedObserver: observer });
    return true;
  },
  forget: () => {
    try {
      localStorage.removeItem(SAVED_OBSERVER_KEY);
    } catch { return false; }
    set({ savedObserver: null });
    return true;
  },
}));
