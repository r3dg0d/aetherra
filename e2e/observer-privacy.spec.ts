import { expect, test, type Page } from "@playwright/test";
import { horizontalOverflow } from "./helpers";

const observerKey = "aetherra-observer.v1";
const settingsKey = "aetherra-app";
const mobile = (page: Page) => page.viewportSize()!.width < 768;

async function openSkyWithCatalogs(page: Page) {
  const responses = ["/data/stars.json", "/data/constellations.json"].map((path) =>
    page.waitForResponse((r) => new URL(r.url()).pathname === path && r.ok(), { timeout: 12_000 }));
  await page.goto("/sky");
  for (const response of await Promise.all(responses)) expect(await response.finished()).toBeNull();
}

async function skyPicker(page: Page) {
  if (mobile(page)) {
    const toggle = page.getByTestId("sky-sheet").locator(".sheet-toggle");
    if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
  }
  return page.getByRole("group", { name: "Observer location" });
}

test("scrubs legacy auto-saved observers and only persists an explicit choice", async ({ page, context }) => {
  await page.addInitScript(({ settingsKey }) => {
    if (sessionStorage.getItem("observer-migration-seeded")) return;
    sessionStorage.setItem("observer-migration-seeded", "1");
    localStorage.setItem(settingsKey, JSON.stringify({
      version: 3,
      state: { observer: { name: "legacy synthetic", lat: 23.98765, lon: -15.12345, heightM: 5 }, volume: 0.25 },
    }));
  }, { settingsKey });
  await openSkyWithCatalogs(page);
  let picker = await skyPicker(page);
  const savedRecord = () => page.evaluate((key) => localStorage.getItem(key), observerKey);
  const storedSettings = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), settingsKey);
  await expect(picker.getByLabel("Preset location")).toHaveValue("Greenwich, UK");
  await expect.poll(async () => (await storedSettings()).version).toBe(4);
  expect((await storedSettings()).state.volume).toBe(0.25);
  expect((await storedSettings()).state).not.toHaveProperty("observer");
  expect(await savedRecord()).toBeNull();

  await context.setOffline(true);
  await picker.getByRole("button", { name: "Coordinates" }).click();
  await picker.getByLabel("Latitude", { exact: true }).fill("");
  await picker.getByLabel("Longitude", { exact: true }).fill("-32.125");
  await picker.getByRole("button", { name: "Use coordinates" }).click();
  await expect(picker.getByLabel("Preset location")).toHaveValue("Greenwich, UK");
  await picker.getByLabel("Latitude", { exact: true }).fill("12.375");
  await picker.getByRole("button", { name: "Use coordinates" }).click();
  await expect(picker).toContainText("12.3750°, -32.1250°");
  expect(await savedRecord()).toBeNull();
  expect((await storedSettings()).state).not.toHaveProperty("observer");
  expect((await horizontalOverflow(page)).canScroll).toBe(false);

  await picker.getByRole("button", { name: "Remember this observer" }).click();
  await expect(picker).toContainText("This observer is remembered in this browser.");
  expect(JSON.parse((await savedRecord())!)).toMatchObject({ lat: 12.375, lon: -32.125 });
  await context.setOffline(false);
  await page.reload();
  picker = await skyPicker(page);
  await expect(picker).toContainText("12.3750°, -32.1250°");
  await picker.getByLabel("Preset location").selectOption("Tokyo, Japan");
  await expect(picker).toContainText("A different observer is remembered");
  expect(JSON.parse((await savedRecord())!)).toMatchObject({ lat: 12.375, lon: -32.125 });
  await picker.getByRole("button", { name: "Forget saved observer" }).click();
  await expect(picker.getByLabel("Preset location")).toHaveValue("Tokyo, Japan");
  expect(await savedRecord()).toBeNull();
  await page.reload();
  picker = await skyPicker(page);
  await expect(picker.getByLabel("Preset location")).toHaveValue("Greenwich, UK");
});

test("does not request location until pressed and ignores a stale callback after a new choice", async ({ page, context }) => {
  await page.addInitScript(() => {
    let success: PositionCallback;
    let error: PositionErrorCallback;
    const fixture = { calls: 0, resolve: () => success({
      coords: { latitude: -17.87123, longitude: 31.56789, altitude: 13 },
    } as GeolocationPosition), reject: () => error({ code: 1 } as GeolocationPositionError) };
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition(ok: PositionCallback, failed: PositionErrorCallback) {
        fixture.calls++;
        success = ok; error = failed;
      } },
    });
    Object.assign(window, { observerFixture: fixture });
  });
  const fixture = (action: "calls" | "resolve" | "reject") => page.evaluate((action) => {
    const data = (window as unknown as { observerFixture: { calls: number; resolve(): void; reject(): void } }).observerFixture;
    return action === "calls" ? data.calls : data[action]();
  }, action);
  await openSkyWithCatalogs(page);
  const picker = await skyPicker(page);
  const locate = picker.getByRole("button", { name: "Use my location" });
  expect(await fixture("calls")).toBe(0);
  await context.setOffline(true);
  await locate.click();
  expect(await fixture("calls")).toBe(1);
  await expect(locate).toBeDisabled();
  await picker.getByLabel("Preset location").selectOption("Nairobi, Kenya");
  await fixture("resolve");
  await expect(picker.getByLabel("Preset location")).toHaveValue("Nairobi, Kenya");
  await expect(locate).toBeEnabled();
  await locate.click();
  await fixture("reject");
  await expect(picker.getByRole("status")).toContainText("Location permission denied");
  await locate.click();
  await fixture("resolve");
  await expect(picker).toContainText("-17.8712°, 31.5679°");
  await expect(picker.getByRole("status")).toContainText("It has not been saved");
  expect(await page.evaluate((key) => localStorage.getItem(key), observerKey)).toBeNull();
});

const omm = {
  OBJECT_NAME: "ISS fixture", OBJECT_ID: "1998-067A", NORAD_CAT_ID: 25544,
  EPOCH: "2026-12-03T00:00:00.000", INCLINATION: 51.6, ECCENTRICITY: 0.0005,
  MEAN_MOTION: 15.5, RA_OF_ASC_NODE: 65, ARG_OF_PERICENTER: 17, MEAN_ANOMALY: 22,
  BSTAR: 0.0001, MEAN_MOTION_DOT: 0, MEAN_MOTION_DDOT: 0,
};
test("uses a tab-only observer to recompute Orbit passes and retains it in Sky navigation", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-03T00:30:00Z"));
  await page.route("**/api/satellites?**", (route) => route.fulfill({ json: {
    data: new URL(route.request().url()).searchParams.get("group") === "stations" ? [omm] : [],
    stale: false, dataClass: "PREDICTED", fetchedAt: omm.EPOCH + "Z",
  } }));
  await page.goto("/orbit?sat=25544");
  const toggle = page.getByTestId("orbit-sheet").locator(".sheet-toggle");
  if (mobile(page) && await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
  const details = page.getByRole("complementary", { name: "Satellite details" });
  await expect(details).toContainText("Passes over Greenwich, UK");
  await details.getByText("Change observer", { exact: true }).click();
  const picker = details.getByRole("group", { name: "Observer location" });
  await picker.getByLabel("Preset location").selectOption("Nairobi, Kenya");
  await expect(details).toContainText("Passes over Nairobi, Kenya");
  expect(await page.evaluate((key) => localStorage.getItem(key), observerKey)).toBeNull();
  const navToggle = page.getByRole("button", { name: "Open menu" });
  if (await navToggle.isVisible()) await navToggle.click();
  await page.getByRole("link", { name: "SKY", exact: true }).click({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/sky$/);
  await expect((await skyPicker(page)).getByLabel("Preset location")).toHaveValue("Nairobi, Kenya");
});
