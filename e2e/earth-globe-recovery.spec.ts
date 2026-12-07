import { expect, test } from "@playwright/test";

// These are same-origin asset failure scenarios, not provider or mapping tests.
for (const mode of ["unreachable", "bad script", "stalled"] as const) {
  test(`Earth recovers from ${mode === "unreachable" ? "an" : "a"} ${mode} local globe bundle without reloading the page`, async ({ page, baseURL }) => {
    let requests = 0;
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // No requests to providers, even if a test is run outside the sealed runner.
    await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(baseURL!).origin
      ? route.fallback()
      : route.abort());
    await page.route(/\/cesium\/Cesium\.js(?:\?.*)?$/, async (route) => {
      if (++requests > 1) return route.continue();
      if (mode === "bad script") return route.fulfill({ contentType: "text/javascript", body: "/* no Cesium global */" });
      if (mode === "stalled") {
        // Playwright holds this first request while the application deadline expires.
        return;
      }
      return route.abort();
    });
    await page.goto("/earth", { waitUntil: "domcontentloaded" });
    const alert = page.getByRole("alert").filter({ hasText: "local globe assets" });
    if (mode === "stalled") await expect(page.getByRole("status").filter({ hasText: "Loading local globe assets" })).toBeVisible();
    await expect(alert).toContainText(mode === "stalled" ? "too long" : mode === "bad script" ? "could not start" : "could not load");
    await expect(page.locator(".cesium-viewer canvas")).toHaveCount(0);
    expect(requests).toBe(1);
    const retry = page.getByRole("button", { name: "Retry globe" });
    await retry.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".cesium-viewer canvas")).toBeVisible({ timeout: 30_000 });
    await expect(alert).toHaveCount(0);
    await expect(retry).toHaveCount(0);
    await expect(page.locator('link[data-aetherra-cesium]')).toHaveCount(1);
    expect(requests).toBe(2);
    expect(errors).toEqual([]);
  });
}
