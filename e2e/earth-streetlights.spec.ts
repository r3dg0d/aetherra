import { expect, test, type Page } from "@playwright/test";

const lamp = { lat: 11.01, lon: 12.01 };

async function openGlobe(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
    ? route.fallback() : route.abort());
  await page.goto("/earth");
  await expect(page.locator(".cesium-viewer canvas")).toBeVisible();
  await page.evaluate(() => {
    const { Cesium } = window as unknown as {
      Cesium: {
        Camera: { prototype: { computeViewRectangle: () => unknown } };
        Rectangle: { fromDegrees: (west: number, south: number, east: number, north: number) => unknown };
      };
    };
    Cesium.Camera.prototype.computeViewRectangle = () => Cesium.Rectangle.fromDegrees(12, 11, 12.02, 11.02);
  });
  const sheet = page.getByTestId("earth-sheet");
  if (page.viewportSize()!.width < 768) await sheet.getByRole("button", { name: "Layers & places" }).click();
  return { load: sheet.getByRole("button", { name: "Load in view" }), status: sheet.getByRole("status") };
}

test("reports stale map positions and recovers from a failed load by keyboard", async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { load, status } = await openGlobe(page, baseURL!);
  let requests = 0;
  await page.route("**/api/streetlights?**", (route) => {
    requests++;
    if (requests === 2) return route.abort();
    return route.fulfill({ json: { dataClass: "HISTORICAL", stale: requests === 1, data: [lamp] } });
  });
  await load.focus();
  await page.keyboard.press("Enter");
  await expect(status).toContainText("1 cached mapped street lamp");
  await expect(load).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toContainText("Street lamps unavailable");
  await expect(load).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toContainText("1 mapped street lamp");
  expect(errors).toEqual([]);
});

test("a completed superseded response cannot replace the newest markers", async ({ page, baseURL }) => {
  const { load, status } = await openGlobe(page, baseURL!);
  // Force a late completion even if a browser or middleware ignores cancellation.
  await page.evaluate(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, options) => {
      if (typeof input !== "string" || !input.startsWith("/api/streetlights?")) return original(input, options);
      const response = await original(input, { ...options, signal: undefined });
      const json = response.json.bind(response);
      response.json = async () => {
        const data = await json();
        if (data.stale) requestAnimationFrame(() => requestAnimationFrame(() => {
          document.documentElement.dataset.lateStreetlightsDecoded = "true";
        }));
        return data;
      };
      return response;
    };
  });
  const first = Promise.withResolvers<void>();
  let requests = 0;
  await page.route("**/api/streetlights?**", async (route) => {
    requests++;
    if (requests === 1) {
      await first.promise;
      return route.fulfill({ json: { dataClass: "HISTORICAL", stale: true, data: [] } });
    }
    return route.fulfill({ json: { dataClass: "HISTORICAL", stale: false, data: [lamp, lamp] } });
  });
  try {
    await load.click();
    await expect.poll(() => requests).toBe(1);
    await load.click();
    await expect(status).toContainText("2 mapped street lamps");
    first.resolve();
    await expect(page.locator("html")).toHaveAttribute("data-late-streetlights-decoded", "true");
    await expect(status).toContainText("2 mapped street lamps");
  } finally {
    first.resolve();
  }
});

test("a delayed street lamp response is withheld after the viewport changes", async ({ page, baseURL }) => {
  const { load, status } = await openGlobe(page, baseURL!);
  const release = Promise.withResolvers<void>();
  let requests = 0;
  await page.route("**/api/streetlights?**", async (route) => {
    const request = ++requests;
    if (request === 1) await release.promise;
    await route.fulfill({ json: { dataClass: "HISTORICAL", data: [request === 1 ? lamp : { ...lamp, lon: 13.01 }] } });
  });
  try {
    await load.click();
    await expect.poll(() => requests).toBe(1);
    await page.evaluate(() => {
      const { Cesium } = window as unknown as {
        Cesium: {
          Camera: { prototype: { computeViewRectangle: () => unknown } };
          Rectangle: { fromDegrees: (west: number, south: number, east: number, north: number) => unknown };
        };
      };
      Cesium.Camera.prototype.computeViewRectangle = () => Cesium.Rectangle.fromDegrees(13, 11, 13.02, 11.02);
    });
    release.resolve();
    await expect(status).toContainText("View changed");
    await load.click();
    await expect(status).toContainText("1 mapped street lamp");
  } finally {
    release.resolve();
  }
});
