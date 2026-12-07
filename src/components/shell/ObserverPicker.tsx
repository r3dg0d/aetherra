"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { OBSERVER_PRESETS, sameObserver, useObserver, validatedObserver } from "@/lib/store/observer";

/** Observer selection; the current tab is the default scope. */
export function ObserverPicker() {
  const { observer, savedObserver, select, save, forget } = useObserver();
  const [manual, setManual] = useState(false);
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);

  const preset = OBSERVER_PRESETS.find((p) => sameObserver(observer, p));
  const isSaved = sameObserver(observer, savedObserver);

  function cancelLocationRequest() {
    request.current++;
    setPending(false);
    setMsg("");
  }

  function setManualObserver(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    cancelLocationRequest();
    const la = Number(lat), lo = Number(lon);
    if (!lat.trim() || !lon.trim() || !Number.isFinite(la) || !Number.isFinite(lo) ||
      Math.abs(la) > 90 || Math.abs(lo) > 180) {
      setMsg("Enter a latitude from −90 to 90 and a longitude from −180 to 180.");
      return;
    }
    select({ name: `${la.toFixed(3)}, ${lo.toFixed(3)}`, lat: la, lon: lo, heightM: 0 });
    setManual(false);
  }

  function useLocation() {
    if (!navigator.geolocation) { setMsg("Geolocation is not supported here."); return; }
    const generation = ++request.current;
    setPending(true);
    setMsg("Requesting location…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (request.current !== generation) return;
        setPending(false);
        const { latitude, longitude, altitude } = position.coords;
        const next = validatedObserver({
          name: "My location", lat: Number(latitude.toFixed(4)), lon: Number(longitude.toFixed(4)),
          heightM: Math.round(altitude ?? 0),
        });
        if (next) {
          select(next);
          setManual(false);
          setMsg(sameObserver(next, useObserver.getState().savedObserver) ?
            "Location received. This observer was already remembered." : "Location received. It has not been saved.");
        } else setMsg("The browser returned invalid coordinates.");
      },
      (error) => {
        if (request.current !== generation) return;
        setPending(false);
        setMsg(error.code === 1 ? "Location permission denied. Use a preset or enter coordinates instead." :
          "Location unavailable. Use a preset or enter coordinates instead.");
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 0 },
    );
  }

  return (
    <div className="glass max-w-[min(100%,360px)] px-3 py-2 text-[12px]" role="group" aria-label="Observer location">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label mr-1">Observer</span>
        <select className="input min-h-11 max-w-[200px]" aria-label="Preset location" value={preset?.name ?? "custom"} onChange={(event) => {
          const next = OBSERVER_PRESETS.find((p) => p.name === event.target.value);
          if (next) { cancelLocationRequest(); select(next); setManual(false); }
        }}>
          {OBSERVER_PRESETS.map((p) => <option key={p.name}>{p.name}</option>)}
          {!preset && <option value="custom">{observer.name}</option>}
        </select>
        <button type="button" className="btn min-h-11" onClick={() => {
          cancelLocationRequest();
          if (!manual) { setLat(String(observer.lat)); setLon(String(observer.lon)); }
          setManual(!manual);
        }} aria-expanded={manual}>Coordinates</button>
        <button type="button" className="btn min-h-11" onClick={useLocation} disabled={pending}>Use my location</button>
      </div>
      {manual && (
        <form className="mt-2 flex flex-wrap items-end gap-1.5" onSubmit={setManualObserver}>
          <label>Latitude<input className="input mono block min-h-11 w-24" required type="number" min="-90" max="90" step="any" value={lat} onChange={(e) => setLat(e.target.value)} /></label>
          <label>Longitude<input className="input mono block min-h-11 w-24" required type="number" min="-180" max="180" step="any" value={lon} onChange={(e) => setLon(e.target.value)} /></label>
          <button className="btn min-h-11" type="submit">Use coordinates</button>
        </form>
      )}
      <p className="mt-1 mono text-[10px] text-starlight/70">{observer.lat.toFixed(4)}°, {observer.lon.toFixed(4)}° · {observer.heightM} m</p>
      <p className="text-[11px] text-starlight/70">{isSaved ? "This observer is remembered in this browser." :
        savedObserver ? "Current observer: this tab only. A different observer is remembered." : "Current observer: this tab only."}</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {!isSaved && <button type="button" className="btn min-h-11" disabled={pending} onClick={() => setMsg(save() ?
          "Observer remembered in this browser." : "Could not remember the observer. This browser may block local storage.")}>Remember this observer</button>}
        {savedObserver && <button type="button" className="btn min-h-11" onClick={() => setMsg(forget() ?
          "Saved observer removed. The current tab is unchanged." : "Could not remove the saved observer. Clear this site’s browser storage to remove it.")}>Forget saved observer</button>}
      </div>
      {msg && <p role="status" className="mt-1 text-[11px]">{msg}</p>}
    </div>
  );
}
