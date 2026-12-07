import { expect, test } from "@playwright/test";

for (const preference of ["reduce", "no-preference"] as const) {
  test(`keyboard globe place navigation respects ${preference} motion preference`, async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: preference });
    if (page.viewportSize()!.width >= 768) await page.setViewportSize({ width: 840, height: 800 });
    const origin = new URL(baseURL!).origin;
    await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
      ? route.fallback() : route.abort());
    await page.route("**/api/launches?**", (route) => route.fulfill({ json: { data: [] } }));
    await page.goto("/earth");
    await expect(page.locator(".cesium-viewer canvas")).toBeVisible();
    await page.evaluate(() => {
      const env = window as unknown as {
        Cesium: { Camera: { prototype: { flyTo: (options: { duration?: number }) => void } } };
        __earthTestFlights: (number | undefined)[];
      };
      env.__earthTestFlights = [];
      const prototype = env.Cesium.Camera.prototype;
      const old = prototype.flyTo;
      prototype.flyTo = function (options) {
        env.__earthTestFlights.push(options.duration);
        return old.call(this, options);
      };
    });

    const sheet = page.getByTestId("earth-sheet");
    if (page.viewportSize()!.width < 768) await sheet.getByRole("button", { name: "Layers & places" }).click();
    await sheet.getByRole("tab", { name: "Launch sites" }).focus();
    await page.keyboard.press("Enter");
    const site = sheet.getByRole("button", { name: "Kennedy Space Center LC-39A" });
    await site.focus();
    await page.keyboard.press("Enter");
    const durations = () => page.evaluate(() =>
      (window as unknown as { __earthTestFlights: (number | undefined)[] }).__earthTestFlights);
    const expected = preference === "reduce" ? 0 : 3;
    await expect.poll(durations).toEqual([expected]);

    await sheet.getByRole("tab", { name: "Webcams" }).focus();
    await page.keyboard.press("Enter");
    const go = sheet.getByRole("button", { name: "Go to NYC DOT traffic cameras on globe" });
    await expect(go).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Go", exact: true })).toHaveCount(0);
    await go.focus();
    await page.keyboard.press("Enter");
    await expect.poll(durations).toEqual([expected, expected]);
    await expect(go).toBeFocused();
  });
}
