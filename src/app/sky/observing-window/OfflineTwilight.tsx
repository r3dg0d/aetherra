"use client";

import { useEffect, useState } from "react";

const cacheName = "aetherra-twilight-v1";
const plannerPath = "/sky/observing-window";

async function hasSavedCopy() {
  return !!(await window.caches?.match(plannerPath, { cacheName }));
}

export function OfflineTwilight() {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let mounted = true;
    hasSavedCopy().then((available) => { if (mounted) setSaved(available); }).catch(() => {});
    return () => { mounted = false; };
  }, []);
  async function changeCopy(action: "save-twilight" | "remove-twilight") {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let channel: MessageChannel | undefined;
    try {
      if (!("serviceWorker" in navigator) || !window.caches) throw new Error();
      const worker = navigator.serviceWorker;
      channel = new MessageChannel();
      const reply = channel;
      await Promise.race([
        new Promise<never>((_, reject) => { timer = setTimeout(reject, 22_000); }),
        (async () => {
          if (!(await worker.getRegistration("/"))) await worker.register("/sw.js", { scope: "/" });
          const registration = await worker.ready;
          if (!registration.active) throw new Error();
          await new Promise<void>((resolve, reject) => {
            reply.port1.onmessage = (event) => event.data === true ? resolve() : reject(new Error());
            registration.active!.postMessage(action, [reply.port2]);
          });
        })(),
      ]);
      const exists = await hasSavedCopy();
      if (exists !== (action === "save-twilight")) throw new Error();
      setSaved(exists);
      setMessage(exists ? "Twilight planner saved. Reopen this page address when offline." : "Saved offline planner removed.");
    } catch {
      setError("Could not change the offline copy. Try again with a connection and browser storage enabled.");
    } finally {
      clearTimeout(timer);
      channel?.port1.close();
      setBusy(false);
    }
  }

  return (
    <section className="glass space-y-2 p-4" aria-labelledby="twilight-offline">
      <h2 id="twilight-offline" className="font-medium">Offline access</h2>
      <p className="text-sm text-starlight/75">Save the planner while connected, then bookmark or reopen this exact page. Other pages and live data are not saved. Form values and coordinates are not included.</p>
      <p className="text-xs text-starlight/70">{saved ? "An offline copy is available in this browser." : "No offline copy is saved."}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn min-h-11" aria-disabled={busy} onClick={() => void changeCopy("save-twilight")}>
          {saved ? "Update offline copy" : "Save planner for offline use"}
        </button>
        {saved && <button type="button" className="btn min-h-11" aria-disabled={busy} onClick={() => void changeCopy("remove-twilight")}>
          Remove offline copy
        </button>}
      </div>
      {busy && <p role="status">Changing offline copy…</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert" className="text-alert">{error}</p>}
    </section>
  );
}
