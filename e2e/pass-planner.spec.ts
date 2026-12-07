import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { horizontalOverflow } from "./helpers";
import { ISS_TEACHING_TLE } from "../src/lib/orbit/pass-planner";

const vallado = [
  "Vallado verification case 00005",
  "1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753",
  "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667",
].join("\n");

async function downloadCalendar(page: Page) {
  const nextDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: /Download calendar event for the pass at/ }).first().click();
  const download = await nextDownload;
  const contents = (await readFile(await download.path(), "utf8")).replace(/\r\n /g, "");
  return { filename: download.suggestedFilename(), contents };
}

test("the planner works offline from Orbit and labels synthetic ISS passes", async ({ page, context }) => {
  await page.route("**/api/satellites?**", (route) => route.fulfill({
    json: { provider: "celestrak", dataClass: "UNAVAILABLE", stale: true, data: [] },
  }));
  await page.goto("/orbit");
  if (page.viewportSize()!.width < 768) {
    await expect(page.getByLabel("Data status UNAVAILABLE: No CelesTrak elements available")).toBeAttached();
    const toggle = page.getByTestId("orbit-sheet").locator(".sheet-toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  }
  await page.getByRole("link", { name: "Offline pass planner" }).click();
  await expect(page).toHaveURL(/\/orbit\/pass-planner$/);
  await expect(page.getByRole("heading", { name: "Satellite pass planner" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Load synthetic ISS example" }).click();
  await expect(page.getByLabel("Prediction starts (UTC)")).toHaveValue("2024-01-01T12:00");
  await page.getByRole("button", { name: "Calculate passes" }).click();
  const estimates = page.getByRole("region", { name: "Pass estimates" });
  await expect(estimates.getByText("SIMULATED", { exact: true })).toBeVisible();
  await expect(estimates.getByText(/not real or current ISS passes/)).toBeVisible();
  await expect(estimates.getByText(/Element epoch: 2024-01-01 12:00:00 UTC/)).toBeVisible();
  await expect(estimates.getByRole("listitem").first()).toContainText(/Rise:.*UTC/);
  await expect(estimates.getByRole("listitem").first()).toContainText(/Peak:.*elevation/);
  await expect(estimates.getByRole("listitem").first()).toContainText(/Set:.*UTC/);
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
  const calendar = await downloadCalendar(page);
  expect(calendar.filename).toMatch(/^aetherra-simulated-pass-25544-.*\.ics$/);
  expect(calendar.contents).toContain("SUMMARY:SIMULATED teaching pass (NORAD 25544)");
  expect(calendar.contents).toContain("not an actual or current ISS pass");
  expect(calendar.contents).not.toMatch(/51\.4769|\r\n(?:GEO|LOCATION|ATTENDEE):|VALARM/);

  await page.getByLabel("Prediction starts (UTC)").fill("2024-02-01T12:00");
  await expect(estimates).toHaveCount(0);
  await page.getByRole("button", { name: "Calculate passes" }).click();
  await expect(page.getByRole("form", { name: "Pass planner inputs" }).getByRole("alert")).toContainText(/within seven days of the TLE epoch/);
});

test("a supplied historical verification record is an estimate, not an observation", async ({ page, context }) => {
  await page.goto("/orbit/pass-planner");
  const elements = page.getByLabel("Two-line element set (TLE)");
  await expect(elements).toBeVisible();
  await context.setOffline(true);
  // Vallado et al. AIAA 2006-6753, verification case 00005.
  await elements.fill(vallado);
  await page.getByLabel("Prediction starts (UTC)").fill("2000-06-27T19:00");
  await page.getByRole("button", { name: "Calculate passes" }).click();
  const estimates = page.getByRole("region", { name: "Pass estimates" });
  await expect(estimates.getByText("PREDICTED", { exact: true })).toBeVisible();
  await expect(estimates.getByLabel("Data status PREDICTED: Computed from the supplied elements, not observed")).toBeVisible();
  await expect(estimates.getByText(/Vallado verification case 00005 · NORAD 5/)).toBeVisible();
  const calendar = await downloadCalendar(page);
  expect(calendar.filename).toMatch(/^aetherra-predicted-pass-5-.*\.ics$/);
  expect(calendar.contents).toContain("SUMMARY:PREDICTED satellite pass (NORAD 5)");
  expect(calendar.contents).toMatch(/DTSTART:\d{8}T\d{6}Z\r\nDTEND:\d{8}T\d{6}Z/);
  expect(calendar.contents).toContain("STATUS:TENTATIVE\r\nCLASS:PRIVATE");
  expect(calendar.contents).not.toContain("Vallado verification case");
});

test("TLE epoch shortcut and time-window warnings work before calculation", async ({ page, context }) => {
  await page.goto("/orbit/pass-planner");
  const elements = page.getByLabel("Two-line element set (TLE)");
  await expect(elements).toBeVisible();
  await context.setOffline(true);
  await elements.fill(vallado);
  const metadata = page.getByRole("region", { name: "Element epoch and timing" });
  await expect(metadata.getByText(/Element epoch: 2000-06-27 18:50:/)).toBeVisible();
  await expect(metadata.getByText(/Allowed starts.*2000-06-20 18:51:00 UTC.*2000-07-02 18:50:00 UTC/)).toBeVisible();
  const start = page.getByLabel("Prediction starts (UTC)");
  await page.getByRole("button", { name: "Start at element epoch" }).click();
  await expect(start).toHaveValue("2000-06-27T18:50");
  const assessment = page.getByTestId("epoch-assessment");
  await expect(assessment).toContainText("crosses the element epoch");
  await expect(assessment).toContainText("does not guarantee accuracy");
  await start.fill("2000-07-01T18:50");
  await expect(assessment).toContainText("is after the element epoch");
  await expect(assessment).toContainText("Timing may drift");
  await start.fill("2000-06-19T18:50");
  await expect(assessment).toContainText("Outside the supported seven-day window");
  await expect(page.getByRole("region", { name: "Pass estimates" })).toHaveCount(0);
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
});

test("a descending pass above the cutoff at window open still appears", async ({ page, context }) => {
  await page.goto("/orbit/pass-planner");
  await expect(page.getByRole("button", { name: "Load synthetic ISS example" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Load synthetic ISS example" }).click();
  // The public Greenwich teaching fixture is at 10.685° at the opening
  // minute and falls to 8.713° by the next sample at +20 seconds.
  await page.getByLabel("Prediction starts (UTC)").fill("2024-01-01T13:29");
  await page.getByRole("button", { name: "Calculate passes" }).click();
  const first = page.getByRole("region", { name: "Pass estimates" }).getByRole("listitem").first();
  await expect(first).toContainText("Already above the horizon when the window opens");
  await expect(first).toContainText("Highest sample in window: 2024-01-01 13:29:00 UTC · 10.7° elevation");
  await expect(first).toContainText("Set: 2024-01-01 13:31:17 UTC");
});

test("observer darkness does not imply a satellite is illuminated", async ({ page, context }) => {
  await page.goto("/orbit/pass-planner");
  await expect(page.getByRole("button", { name: "Load synthetic ISS example" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Load synthetic ISS example" }).click();
  // Synthetic 45 N, 0 E fixture. No browser location access.
  await page.getByLabel("Latitude (°)").fill("45");
  await page.getByRole("button", { name: "Calculate passes" }).click();
  const rows = page.getByRole("region", { name: "Pass estimates" }).getByRole("listitem");
  const candidate = rows.filter({ hasText: "18:16:40 UTC" });
  await expect(candidate).toContainText("Observer Sun below −6° · Satellite estimated sunlit");
  await expect(candidate).toContainText("Viewing candidate at this sample, not guaranteed visible.");
  const shadowed = rows.filter({ hasText: "19:53:00 UTC" });
  await expect(shadowed).toContainText("Observer Sun below −6° · Satellite estimated in Earth's shadow");
  await expect(shadowed).not.toContainText("Viewing candidate");
  const partial = rows.filter({ hasText: "19:04:40 UTC" });
  await expect(partial).toContainText("Satellite estimated partly shadowed");
  await expect(partial).not.toContainText("Viewing candidate");
});

test("a local TLE catalog can recover from a bad file and choose one valid record offline", async ({ page, context }) => {
  await page.goto("/orbit/pass-planner");
  const catalog = page.getByRole("region", { name: "Local TLE catalog" });
  await expect(catalog).toBeVisible();
  await context.setOffline(true);

  const textInput = page.getByLabel("Two-line element set (TLE)");
  await textInput.fill(vallado);
  await page.getByLabel("Latitude (°)").fill("45");
  const file = catalog.getByLabel("Open local TLE file");
  await file.setInputFiles({ name: "bad.tle", mimeType: "text/plain", buffer: Buffer.from([0xff, 0xfe, 0x00]) });
  await expect(catalog.getByRole("alert")).toContainText("UTF-8 text");
  await expect(textInput).toHaveValue(vallado);

  await file.setInputFiles({
    name: "private-example.tle",
    mimeType: "text/plain",
    buffer: Buffer.from([vallado, ISS_TEACHING_TLE.replace("51.6416", "51.7416"), ISS_TEACHING_TLE].join("\n")),
  });
  await expect(catalog.getByRole("status")).toHaveText("2 valid records; 1 invalid or incomplete skipped.");
  await expect(catalog.getByText(/Line 5: TLE checksum failed/)).toBeVisible();
  await expect(catalog.getByRole("button", { name: "Use selected elements" })).toBeDisabled();
  await catalog.getByLabel("Element record").selectOption({ label: "ISS-like classroom example (synthetic) · NORAD 25544 · 2024-01-01 12:00 UTC" });
  await catalog.getByRole("button", { name: "Use selected elements" }).click();
  await expect(textInput).toHaveValue(ISS_TEACHING_TLE);
  await expect(page.getByLabel("Latitude (°)")).toHaveValue("45");
  await page.getByRole("button", { name: "Start at element epoch" }).click();
  await page.getByRole("button", { name: "Calculate passes" }).click();
  await expect(page.getByRole("region", { name: "Pass estimates" }).getByText("SIMULATED", { exact: true })).toBeVisible();
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
});

test("an obstructed horizon narrows the estimated observing and calendar window offline", async ({ page, context }) => {
  await page.goto("/orbit/pass-planner");
  await expect(page.getByRole("button", { name: "Load synthetic ISS example" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Load synthetic ISS example" }).click();
  const calculate = page.getByRole("button", { name: "Calculate passes" });
  await calculate.click();
  const results = page.getByRole("region", { name: "Pass estimates" });
  const first = results.getByRole("listitem").first();
  await expect(first).toContainText("Rise: 2024-01-01 13:20:45 UTC");
  await expect(first).toContainText("Set: 2024-01-01 13:31:17 UTC");

  await page.getByLabel("Minimum observing elevation (°)").fill("20");
  await expect(results).toHaveCount(0);
  await calculate.click();
  await expect(results).toContainText("Observing floor: 20°. Minimum peak: 20°.");
  await expect(first).toContainText("Reaches 20°: 2024-01-01 13:24:14 UTC");
  await expect(first).toContainText("Peak: 2024-01-01 13:26:00 UTC");
  await expect(first).toContainText("Falls below 20°: 2024-01-01 13:27:47 UTC");
  const calendar = await downloadCalendar(page);
  expect(calendar.filename).toContain("-floor-20.ics");
  expect(calendar.contents).toContain("DTSTART:20240101T132414Z\r\nDTEND:20240101T132747Z");
  expect(calendar.contents).toContain("Observing floor: 20 deg elevation (not geometric rise and set).");
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
});

test("downloads exactly the chosen passes in one offline calendar and resets selection", async ({ page, context }) => {
  await page.goto("/orbit/pass-planner");
  await expect(page.getByRole("button", { name: "Load synthetic ISS example" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Load synthetic ISS example" }).click();
  await page.getByRole("button", { name: "Calculate passes" }).click();
  const estimates = page.getByRole("region", { name: "Pass estimates" });
  const choices = estimates.getByRole("checkbox");
  const download = estimates.getByRole("button", { name: "Download selected calendar" });
  await expect(choices.nth(2)).toBeVisible();
  await expect(download).toBeDisabled();
  // Keyboard selection and reverse selection order still produce chronological events.
  await choices.nth(2).focus();
  await page.keyboard.press("Space");
  await choices.first().check();
  await expect(estimates.getByRole("status")).toHaveText("2 selected");
  const pending = page.waitForEvent("download");
  await download.click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/^aetherra-simulated-selected-passes-25544-\d+T\d+Z\.ics$/);
  const body = (await readFile(await file.path(), "utf8")).replace(/\r\n /g, "");
  expect(body.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
  expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(body.match(/CLASS:PRIVATE/g)).toHaveLength(2);
  expect(body.match(/STATUS:TENTATIVE/g)).toHaveLength(2);
  expect(body).not.toMatch(/51\.4769|\r\n(?:GEO|LOCATION|ATTENDEE|ORGANIZER|URL):|VALARM/);
  const start = (await choices.all()).map(async (choice) =>
    (await choice.getAttribute("aria-label"))!.match(/starting at (.*) UTC /)![1].replace(/[-:]/g, "").replace(" ", "T") + "Z",
  );
  const starts = await Promise.all(start);
  expect(body.match(/^DTSTART:(\d+T\d+Z)$/gm)).toEqual([0, 2].map((i) => `DTSTART:${starts[i]}`));
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
  await page.getByRole("button", { name: "Calculate passes" }).click();
  await expect(download).toBeDisabled();
  await expect(estimates.getByRole("status")).toHaveText("0 selected");
  await choices.first().check();
  await page.getByLabel("Latitude (°)").fill("52");
  await expect(estimates).toHaveCount(0);
  await page.getByRole("button", { name: "Calculate passes" }).click();
  await expect(download).toBeDisabled();
});
