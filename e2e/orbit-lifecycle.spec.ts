import { expect, test } from "@playwright/test";

const omm = {
  OBJECT_NAME: "ISS fixture", OBJECT_ID: "1998-067A", NORAD_CAT_ID: 25544,
  EPOCH: "2026-12-03T00:00:00.000", INCLINATION: 51.6, ECCENTRICITY: 0.0005,
  MEAN_MOTION: 15.5, RA_OF_ASC_NODE: 65, ARG_OF_PERICENTER: 17, MEAN_ANOMALY: 22,
  BSTAR: 0.0001, MEAN_MOTION_DOT: 0, MEAN_MOTION_DDOT: 0,
};

test("Orbit reuses satellite buffers, preserves selection identity, and retires resized buffers", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-03T00:30:00Z"));
  await page.route("**/api/satellites?**", (route) => {
    const group = new URL(route.request().url()).searchParams.get("group");
    const data = group === "stations" ? [omm] : group === "gps-ops" ? [
      { ...omm, OBJECT_NAME: "GPS fixture", NORAD_CAT_ID: 32001, MEAN_MOTION: 2 },
    ] : [];
    return route.fulfill({ json: { data, stale: false, dataClass: "PREDICTED", fetchedAt: omm.EPOCH + "Z" } });
  });

  // Instrument only the two vec3 attributes on the 2-satellite point cloud,
  // not unrelated scene textures/geometry or browser-level memory.
  await page.addInitScript(() => {
    const stats = { allocations: 0, updates: 0, deletes: 0 };
    Object.assign(window, { __orbitGlProbe: stats });
    const tracked = new WeakSet<WebGLBuffer>();
    const bound = new WeakMap<WebGL2RenderingContext, WebGLBuffer>();
    const prototype = WebGL2RenderingContext.prototype;
    const bind = prototype.bindBuffer, data = prototype.bufferData;
    const subData = prototype.bufferSubData, release = prototype.deleteBuffer;
    prototype.bindBuffer = function (target, buffer) {
      if (target === this.ARRAY_BUFFER) {
        if (buffer) bound.set(this, buffer);
        else bound.delete(this);
      }
      return bind.call(this, target, buffer);
    };
    prototype.bufferData = function (...args: unknown[]) {
      const [target, source, usage] = args;
      const buffer = bound.get(this);
      if (buffer && target === this.ARRAY_BUFFER && usage === this.DYNAMIC_DRAW &&
          source instanceof Float32Array && source.length === 6) {
        stats.allocations++;
        tracked.add(buffer);
      }
      Reflect.apply(data, this, args);
    };
    prototype.bufferSubData = function (...args: unknown[]) {
      const buffer = bound.get(this);
      if (args[0] === this.ARRAY_BUFFER && buffer && tracked.has(buffer)) stats.updates++;
      Reflect.apply(subData, this, args);
    };
    prototype.deleteBuffer = function (buffer) {
      if (buffer && tracked.delete(buffer)) stats.deletes++;
      return release.call(this, buffer);
    };
  });

  const stats = () => page.evaluate(() => (window as unknown as {
    __orbitGlProbe: { allocations: number; updates: number; deletes: number };
  }).__orbitGlProbe);
  await page.goto("/orbit?sat=25544");
  const sheet = page.getByTestId("orbit-sheet");
  const toggle = sheet.locator(".sheet-toggle");
  await expect(sheet).toHaveAttribute("aria-label", "ISS fixture");
  if (page.viewportSize()!.width < 768) {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  }
  const details = page.getByRole("complementary", { name: "Satellite details" });
  await expect(details.getByRole("heading")).toHaveText("ISS fixture");
  await expect.poll(async () => (await stats()).updates, { timeout: 15000 }).toBeGreaterThan(10);
  const steady = await stats();
  expect(steady.allocations - steady.deletes).toBe(2);
  const soak = Number(process.env.AETHERRA_ORBIT_SOAK_SECONDS ?? 0);
  if (soak > 0) {
    test.setTimeout((soak + 60) * 1000);
    // This is specifically a wall-clock soak, not a UI synchronization wait.
    await new Promise((resolve) => setTimeout(resolve, soak * 1000));
    const after = await stats();
    expect(after.updates).toBeGreaterThan(steady.updates);
    expect(after.allocations).toBe(steady.allocations);
    console.log(`Orbit buffer soak (${soak}s): +${after.updates - steady.updates} uploads; ${after.allocations - steady.allocations} new allocations`);
  }
  const stations = page.getByTestId("orbit-group-stations");
  await stations.uncheck();
  await expect(details).toHaveCount(0);
  await expect.poll(async () => (await stats()).deletes).toBeGreaterThan(steady.deletes);
  await stations.check();
  await expect(details.getByRole("heading")).toHaveText("ISS fixture");
});


test("Orbit labels interrupted feeds unavailable and retries on request", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-03T00:30:00Z"));
  let attempts = 0;
  await page.route("**/api/satellites?**", (route) => {
    const group = new URL(route.request().url()).searchParams.get("group");
    if (group === "stations" && ++attempts === 1) return route.abort();
    return route.fulfill({ json: {
      data: group === "stations" ? [omm] : [],
      stale: false, dataClass: "PREDICTED", fetchedAt: omm.EPOCH + "Z",
    } });
  });
  await page.goto("/orbit?sat=25544");
  const toggle = page.getByTestId("orbit-sheet").locator(".sheet-toggle");
  await expect(page.getByLabel("Data status UNAVAILABLE: No CelesTrak elements available")).toBeAttached();
  if (page.viewportSize()!.width < 768) {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  }
  const retry = page.getByRole("button", { name: "Retry unavailable groups" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.getByRole("complementary", { name: "Satellite details" }).getByRole("heading")).toHaveText("ISS fixture");
  expect(attempts).toBe(2);
});

for (const failure of ["crash", "silent"] as const) {
  test(`Orbit marks ${failure === "crash" ? "a worker crash" : "a missing worker reply"} unavailable and retries locally`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-03T00:30:00Z"));
    let stationsFetches = 0;
    await page.route("**/api/satellites?**", (route) => {
      const group = new URL(route.request().url()).searchParams.get("group");
      if (group === "stations") stationsFetches++;
      return route.fulfill({ json: {
        data: group === "stations" ? [omm] : [],
        stale: false, dataClass: "PREDICTED", fetchedAt: omm.EPOCH + "Z",
      } });
    });
    await page.addInitScript(() => {
      const probe = { failure: "", failedTicks: 0, workers: 0 };
      Object.assign(window, { __workerRecovery: probe });
      const known = new WeakSet<Worker>();
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message: unknown, ...rest: unknown[]) {
        const data = message as { type?: string; generation?: number; omms?: unknown[] } | null;
        if (data?.type === "load" && Number.isInteger(data.generation) && Array.isArray(data.omms) && !known.has(this)) {
          known.add(this);
          probe.workers++;
        }
        if (data?.type === "tick" && known.has(this) && probe.failure) {
          if (probe.failedTicks++ === 0 && probe.failure === "crash")
            queueMicrotask(() => this.dispatchEvent(new ErrorEvent("error", { message: "sealed synthetic worker crash" })));
          return;
        }
        Reflect.apply(post, this, [message, ...rest]);
      };
    });
    await page.goto("/orbit?sat=25544");
    const sheet = page.getByTestId("orbit-sheet");
    if (page.viewportSize()!.width < 768) await sheet.locator(".sheet-toggle").click();
    const details = page.getByRole("complementary", { name: "Satellite details" });
    const predicted = page.getByLabel(/Data status PREDICTED: SGP4 propagation/);
    await expect(predicted).toBeAttached();
    await expect(details.getByRole("heading")).toHaveText("ISS fixture");
    await page.evaluate((mode) => {
      (window as unknown as { __workerRecovery: { failure: string } }).__workerRecovery.failure = mode;
    }, failure);
    await expect(sheet.getByRole("alert")).toContainText("Local satellite positions stopped updating");
    await expect(page.getByLabel("Data status UNAVAILABLE: Local satellite position calculation stopped")).toBeAttached();
    await expect(predicted).toHaveCount(0);
    await expect(details.getByRole("heading")).toHaveText("ISS fixture");
    await page.evaluate(() => {
      (window as unknown as { __workerRecovery: { failure: string } }).__workerRecovery.failure = "";
    });
    await sheet.getByRole("button", { name: "Retry position calculation" }).click();
    await expect(predicted).toBeAttached();
    await expect(sheet.getByRole("alert")).toHaveCount(0);
    await expect(details.getByRole("heading")).toHaveText("ISS fixture");
    const result = await page.evaluate(() => (window as unknown as {
      __workerRecovery: { workers: number; failedTicks: number };
    }).__workerRecovery);
    expect(result.workers).toBe(2);
    expect(result.failedTicks).toBe(1);
    expect(stationsFetches).toBe(1);
  });
}

test("Orbit offers a retry when this browser rejects worker startup", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-03T00:30:00Z"));
  let fetched = 0;
  await page.route("**/api/satellites?**", (route) => {
    const group = new URL(route.request().url()).searchParams.get("group");
    if (group === "stations") fetched++;
    return route.fulfill({ json: {
      data: group === "stations" ? [omm] : [],
      stale: false, dataClass: "PREDICTED", fetchedAt: omm.EPOCH + "Z",
    } });
  });
  await page.addInitScript(() => {
    const nativeWorker = window.Worker;
    let failed = false;
    window.Worker = class extends nativeWorker {
      constructor(url: URL | string, options?: WorkerOptions) {
        if (!failed) {
          failed = true;
          throw new DOMException("sealed worker construction failure", "SecurityError");
        }
        super(url, options);
      }
    };
  });
  await page.goto("/orbit?sat=25544");
  const sheet = page.getByTestId("orbit-sheet");
  if (page.viewportSize()!.width < 768) await sheet.locator(".sheet-toggle").click();
  await expect(sheet.getByRole("alert")).toContainText("Local satellite positions stopped updating");
  await expect(page.getByLabel("Data status UNAVAILABLE: Local satellite position calculation stopped")).toBeAttached();
  await sheet.getByRole("button", { name: "Retry position calculation" }).click();
  await expect(page.getByLabel(/Data status PREDICTED: SGP4 propagation/)).toBeAttached();
  await expect(page.getByRole("complementary", { name: "Satellite details" }).getByRole("heading")).toHaveText("ISS fixture");
  expect(fetched).toBe(1);
});
