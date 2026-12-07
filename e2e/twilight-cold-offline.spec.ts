import { expect, test } from "@playwright/test";

const planner = "/sky/observing-window";
const cacheName = "aetherra-twilight-v1";

test("cold offline reopen is opt-in, local, and removable", async ({ page, context }) => {
  await page.goto(planner);
  const save = page.getByRole("button", { name: "Save planner for offline use" });
  await expect(save).toBeVisible();
  expect(await page.evaluate(() => caches.keys())).not.toContain(cacheName);
  await page.evaluate(async (path) => {
    const legacy = await caches.open("aetherra-twilight-v0");
    await legacy.put(path, new Response("<h1>Unsupported prior snapshot</h1>", { headers: { "Content-Type": "text/html" } }));
    await caches.open("intentionally-unrelated-fixture");
    const worker = navigator.serviceWorker;
    await worker.register("/sw.js", { scope: "/" });
    await worker.ready;
  }, planner);
  // The current worker neither reads the prior version nor caches a visit.
  await context.setOffline(true);
  const unwarmed = await context.newPage();
  await expect(unwarmed.goto(planner)).rejects.toThrow();
  await unwarmed.close();
  await context.setOffline(false);

  // Form values must not be included in the HTML that is saved separately.
  await page.getByLabel("Latitude (°)").fill("41.23456789");
  await page.getByLabel("Longitude (°, east positive)").fill("-76.34567890");
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Twilight planner saved" })).toBeVisible();
  const cache = await page.evaluate(async ({ name, path }) => {
    const offline = await caches.open(name);
    const response = await offline.match(path);
    return { paths: (await offline.keys()).map((request) => new URL(request.url).pathname), html: await response!.text() };
  }, { name: cacheName, path: planner });
  expect(cache.paths.filter((path) => !path.startsWith("/_next/static/"))).toEqual([planner]);
  expect(cache.paths.some((path) => path.endsWith(".js"))).toBe(true);
  expect(cache.html).not.toMatch(/41\.23456789|-76\.34567890/);
  expect(await page.evaluate(() => caches.keys())).not.toContain("aetherra-twilight-v0");

  // An application refresh replaces the old snapshot and drops obsolete
  // hashed build assets without touching an unrelated app cache.
  await page.evaluate(async (name) => {
    await (await caches.open(name)).put("/_next/static/chunks/retired-fixture.js", new Response("retired"));
  }, cacheName);
  const update = page.getByRole("button", { name: "Update offline copy" });
  await update.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Twilight planner saved" })).toBeVisible();
  expect(await page.evaluate(async (name) => {
    return !!(await (await caches.open(name)).match("/_next/static/chunks/retired-fixture.js"));
  }, cacheName)).toBe(false);

  await page.close();
  await context.setOffline(true);
  const reopened = await context.newPage();
  await reopened.goto(planner);
  await expect(reopened.getByRole("heading", { name: "Twilight planner" })).toBeVisible();
  await expect(reopened.getByLabel("Latitude (°)")).toHaveValue("");
  await reopened.getByLabel("Date (UTC)").fill("2024-12-21");
  await reopened.getByLabel("Latitude (°)").fill("85");
  await reopened.getByLabel("Longitude (°, east positive)").fill("0");
  const calc = reopened.getByRole("button", { name: "Calculate twilight" });
  await calc.focus();
  await reopened.keyboard.press("Enter");
  const result = reopened.getByRole("region", { name: "Estimated observing windows" });
  await expect(result.getByText("PREDICTED", { exact: true })).toBeVisible();
  await expect(result.getByText(/1440 minutes/)).toBeVisible();
  // A failed update while offline does not invalidate the retained copy.
  await reopened.getByRole("button", { name: "Update offline copy" }).click();
  await expect(reopened.getByRole("alert").filter({ hasText: "Could not change the offline copy" })).toBeVisible();
  expect(await reopened.evaluate(async ({ name, path }) => !!(await caches.match(path, { cacheName: name })), {
    name: cacheName, path: planner,
  })).toBe(true);
  const remove = reopened.getByRole("button", { name: "Remove offline copy" });
  await expect(remove).toBeVisible();
  await remove.focus();
  await reopened.keyboard.press("Enter");
  await expect(reopened.getByRole("status").filter({ hasText: "Saved offline planner removed" })).toBeVisible();
  expect(await reopened.evaluate(() => caches.keys())).toEqual(["intentionally-unrelated-fixture"]);
  await reopened.close();
  const removed = await context.newPage();
  await expect(removed.goto(planner)).rejects.toThrow();
  await removed.close();
});
