"use client";
import { useEffect, useState } from "react";
import type * as CesiumNS from "cesium";

export type CesiumLib = typeof CesiumNS;
declare global { interface Window { Cesium?: CesiumLib; CESIUM_BASE_URL?: string } }

const LOAD_DEADLINE_MS = 10_000;
let pending: Promise<CesiumLib> | null = null;
let loads = 0;

function usableCesium(): CesiumLib | undefined {
  return typeof window.Cesium?.Viewer === "function" ? window.Cesium : undefined;
}

/** Share one in-flight attempt. A failed local bundle is never cached as a rejection. */
export function loadCesium(): Promise<CesiumLib> {
  if (typeof window === "undefined") return Promise.reject(new Error("browser only"));
  const installed = usableCesium();
  if (installed) return Promise.resolve(installed);
  if (pending) return pending;

  window.CESIUM_BASE_URL = "/cesium/";
  if (!document.querySelector('link[data-aetherra-cesium]')) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/cesium/Widgets/widgets.css";
    css.dataset.aetherraCesium = "";
    css.onerror = () => css.remove();
    document.head.appendChild(css);
  }

  pending = new Promise<CesiumLib>((resolve, reject) => {
    const script = document.createElement("script");
    // Removing a hung script does not guarantee the browser aborts its request.
    // Use a distinct URL after failure so retry cannot attach to that request.
    const attempt = loads++;
    script.src = attempt === 0 ? "/cesium/Cesium.js" : `/cesium/Cesium.js?retry=${attempt}`;
    script.async = true;
    const finish = (error?: string) => {
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      script.remove();
      const ready = !error && usableCesium();
      if (ready) resolve(ready);
      else reject(new Error(error ?? "The local globe assets could not start."));
    };
    const timer = window.setTimeout(() => finish("The local globe assets took too long to load."), LOAD_DEADLINE_MS);
    script.onload = () => finish();
    script.onerror = () => finish("The local globe assets could not load.");
    document.head.appendChild(script);
  }).finally(() => { pending = null; });

  return pending;
}

export function useCesium() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; Cesium: CesiumLib | null; error: string | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadCesium().then(
      (Cesium) => { if (!cancelled) setResult({ attempt, Cesium, error: null }); },
      (error: Error) => { if (!cancelled) setResult({ attempt, Cesium: null, error: error.message }); },
    );
    return () => { cancelled = true; };
  }, [attempt]);
  const current = result?.attempt === attempt ? result : null;
  return {
    Cesium: current?.Cesium ?? null,
    error: current?.error ?? null,
    loading: !current,
    retry: () => setAttempt((value) => value + 1),
  };
}

/** Viewer with no Cesium ion dependency by default. ion token (optional) adds terrain + OSM Buildings. */
export function createViewer(C: CesiumLib, el: HTMLElement, opts: { baseLayer: CesiumNS.ImageryLayer }) {
  const token = process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN;
  if (token) C.Ion.defaultAccessToken = token;
  const viewer = new C.Viewer(el, {
    baseLayer: opts.baseLayer, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
    navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false, infoBox: false,
    selectionIndicator: false, terrainProvider: new C.EllipsoidTerrainProvider(), requestRenderMode: false, showRenderLoopErrors: false,
  });
  viewer.scene.globe.enableLighting = true;
  viewer.scene.backgroundColor = C.Color.fromCssColorString("#030409");
  if (viewer.scene.skyAtmosphere) viewer.scene.skyAtmosphere.show = true;
  viewer.scene.globe.showGroundAtmosphere = true;
  return { viewer, ionEnabled: !!token };
}

export const osmLayer = (C: CesiumLib) => new C.ImageryLayer(new C.OpenStreetMapImageryProvider({ url: "https://tile.openstreetmap.org/" }));
