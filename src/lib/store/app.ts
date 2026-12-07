"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { DataClass } from "@/lib/classification";

export type Quality = "low" | "medium" | "high" | "ultra" | "auto";

interface AppState {
  quality: Quality;
  setQuality: (q: Quality) => void;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
  showPerf: boolean;
  togglePerf: () => void;
  clientId: string | null;
  ensureClientId: () => string;
  /** Sound: muted by default; audio only starts after a user gesture (autoplay policy). */
  muted: boolean;
  setMuted: (v: boolean) => void;
  volume: number;
  setVolume: (v: number) => void;
  ambient: boolean;
  setAmbient: (v: boolean) => void;
  uiSounds: boolean;
  setUiSounds: (v: boolean) => void;
  /** AETHERRA Voice (simulated assistant): spoken replies + speech rate/pitch. */
  voiceReplies: boolean;
  setVoiceReplies: (v: boolean) => void;
  voiceRate: number;
  setVoiceRate: (v: number) => void;
  voicePitch: number;
  setVoicePitch: (v: number) => void;
  /** Static NASA Blue Marble cloud composite (illustrative, not live weather). */
  showClouds: boolean;
  setShowClouds: (v: boolean) => void;
}

const preferenceKeys = ["quality", "reducedMotion", "showPerf", "clientId", "muted", "volume", "ambient",
  "uiSounds", "voiceReplies", "voiceRate", "voicePitch", "showClouds"] as const;

const pickPreferences = (value: unknown) => {
  const state = (value ?? {}) as Partial<AppState>;
  return Object.fromEntries(preferenceKeys.flatMap((key) =>
    state[key] === undefined ? [] : [[key, state[key]]])) as Partial<Pick<AppState, typeof preferenceKeys[number]>>;
};

export const useApp = create<AppState>()(persist<AppState, [], [], ReturnType<typeof pickPreferences>>((set, get) => ({
  quality: "auto",
  setQuality: (quality) => set({ quality }),
  reducedMotion: false,
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  showPerf: false,
  togglePerf: () => set((s) => ({ showPerf: !s.showPerf })),
  muted: true,
  setMuted: (muted) => set({ muted }),
  volume: 0.6,
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
  ambient: true,
  setAmbient: (ambient) => set({ ambient }),
  uiSounds: true,
  setUiSounds: (uiSounds) => set({ uiSounds }),
  showClouds: true,
  setShowClouds: (showClouds) => set({ showClouds }),
  voiceReplies: true,
  setVoiceReplies: (voiceReplies) => set({ voiceReplies }),
  voiceRate: 1,
  setVoiceRate: (voiceRate) => set({ voiceRate: Math.max(0.6, Math.min(1.5, voiceRate)) }),
  voicePitch: 1,
  setVoicePitch: (voicePitch) => set({ voicePitch: Math.max(0.5, Math.min(1.6, voicePitch)) }),
  clientId: null,
  ensureClientId: () => {
    const c = get().clientId;
    if (c) return c;
    const id = crypto.randomUUID();
    set({ clientId: id });
    return id;
  },
}), {
  name: "aetherra-app", version: 4, skipHydration: true,
  // Observer data has its own explicitly opted-in key. Never copy a legacy
  // observer into either memory or the settings snapshot when migrating.
  partialize: pickPreferences,
  merge: (persisted, current) => ({ ...current, ...pickPreferences(persisted) }),
  migrate: (persisted, version) => {
    const p = pickPreferences(persisted);
    if (version < 3) return { ...p, quality: (p.quality as Quality) ?? "auto", muted: p.muted ?? true, volume: p.volume ?? 0.6, ambient: p.ambient ?? true, uiSounds: p.uiSounds ?? true, showClouds: p.showClouds ?? true, voiceReplies: true, voiceRate: 1, voicePitch: 1 };
    return p;
  },
}));

/** Live view telemetry shown in the bottom bar. Not persisted. */
interface ViewState {
  dataClass: DataClass;
  dataNote: string;
  cursor: { lat: number; lon: number } | null;
  camera: { lat: number; lon: number; altKm: number; distanceKm: number } | null;
  setData: (c: DataClass, note?: string) => void;
  setCamera: (c: ViewState["camera"]) => void;
  setCursor: (c: ViewState["cursor"]) => void;
  /** Screenshot mode: hides all chrome (H key or the eye button). */
  hideUi: boolean;
  setHideUi: (v: boolean) => void;
}

export const useView = create<ViewState>((set) => ({
  dataClass: "LIVE", dataNote: "", cursor: null, camera: null,
  setData: (dataClass, dataNote = "") => set({ dataClass, dataNote }),
  setCamera: (camera) => set({ camera }),
  setCursor: (cursor) => set({ cursor }),
  hideUi: false,
  setHideUi: (hideUi) => set({ hideUi }),
}));
