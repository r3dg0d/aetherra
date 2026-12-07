import { expect, test } from "@playwright/test";
import { horizontalOverflow } from "./helpers";

test("opens the starter catalog from Sky and plans a target offline", async ({ page, context }) => {
  await page.goto("/sky");
  if (page.viewportSize()!.width < 768) {
    const toggle = page.getByTestId("sky-sheet").locator(".sheet-toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  }
  await page.getByRole("link", { name: "Deep-sky catalog" }).click();
  await expect(page).toHaveURL(/\/sky\/deep-sky$/);
  const calc = page.getByRole("button", { name: "Plan this target" });
  await expect(calc).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("Catalog object").selectOption("M42");
  await page.getByLabel("Time (UTC)").fill("2024-01-01T23:00");
  await page.getByLabel("Latitude (°)").fill("0");
  await page.getByLabel("Longitude (°, east positive)").fill("0");
  await calc.focus();
  await page.keyboard.press("Enter");
  const result = page.getByRole("region", { name: "M42 · Orion Nebula" });
  await expect(result.getByText("PREDICTED", { exact: true })).toBeVisible();
  await expect(result.getByText(/Elevation .*Azimuth/)).toBeVisible();
  await expect(result.getByRole("listitem").first()).toContainText(/UTC to .*UTC/);
  await expect(result.getByRole("link", { name: /NASA coordinate reference/ })).toHaveAttribute("href", /science\.nasa\.gov.*orion-nebula/);
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
  await page.getByLabel("Latitude (°)").fill("90");
  await expect(result).toHaveCount(0);
  await calc.click();
  await expect(result.getByText(/No qualifying window/)).toBeVisible();
  await expect(page).toHaveURL(/\/sky\/deep-sky$/);
});

test("compares several UTC dates after disconnecting, including across a year boundary", async ({ page, context }) => {
  await page.goto("/sky/deep-sky?messier=M42");
  const calc = page.getByRole("button", { name: "Plan this target" });
  await expect(page.getByLabel("Catalog object")).toHaveValue("M42");
  await expect(calc).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("Time (UTC)").fill("2024-12-31T23:00");
  await page.getByLabel("UTC dates to plan").selectOption("3");
  await page.getByLabel("Latitude (°)").fill("0");
  await page.getByLabel("Longitude (°, east positive)").fill("0");
  await calc.focus();
  await page.keyboard.press("Enter");
  const result = page.getByRole("region", { name: "M42 · Orion Nebula" });
  await expect(result.getByText("PREDICTED", { exact: true })).toBeVisible();
  await expect(result.getByText(/Nebula · 2024-12-31 23:00:00 UTC/i)).toBeVisible();
  await expect(result.getByRole("heading", { level: 4 })).toHaveCount(3);
  for (const day of ["2024-12-31", "2025-01-01", "2025-01-02"])
    await expect(result.getByRole("heading", { name: new RegExp(day + " UTC") })).toBeVisible();
  await expect(result.getByText(/crossing midnight/)).toBeVisible();
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
  await page.getByLabel("UTC dates to plan").selectOption("7");
  await expect(result).toHaveCount(0);
  await page.getByLabel("Time (UTC)").fill("2050-12-31T00:00");
  await calc.click();
  await expect(page.getByRole("form", { name: "Deep-sky planning inputs" }).getByRole("alert")).toContainText("final UTC date");
  await expect(result).toHaveCount(0);
});

test("explicitly downloads only one predicted window as an offline UTC calendar event", async ({ page, context }) => {
  await page.goto("/sky/deep-sky?messier=M42");
  let downloadCount = 0;
  page.on("download", () => { downloadCount++; });
  const calc = page.getByRole("button", { name: "Plan this target" });
  await expect(calc).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("Time (UTC)").fill("2024-12-31T23:00");
  await page.getByLabel("UTC dates to plan").selectOption("3");
  await page.getByLabel("Latitude (°)").fill("1.234567");
  await page.getByLabel("Longitude (°, east positive)").fill("-2.345678");
  await calc.click();
  const result = page.getByRole("region", { name: "M42 · Orion Nebula" });
  const date = result.getByRole("region", { name: /2025-01-01 UTC/ });
  const window = date.getByRole("listitem").first();
  const save = window.getByRole("button", { name: /Save calendar file for M42/ });
  await expect(save).toBeVisible();
  expect(downloadCount).toBe(0);
  const bounds = await window.locator("time").evaluateAll((times) =>
    times.map((time) => time.getAttribute("datetime")!.slice(0, 19).replace(/[-:]/g, "") + "Z"));
  const downloadPromise = page.waitForEvent("download");
  await save.focus();
  await page.keyboard.press("Enter");
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`aetherra-predicted-deep-sky-m42-${bounds[0]}.ics`);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString("utf8");
  expect(text.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
  expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(text).toContain(`DTSTART:${bounds[0]}\r\nDTEND:${bounds[1]}`);
  expect(text).toContain("SUMMARY:PREDICTED dark window: M42 - Orion Nebula");
  expect(text).toContain("STATUS:TENTATIVE");
  expect(text).not.toMatch(/1\.234567|-2\.345678|(?:LOCATION|GEO|URL|ATTENDEE|ORGANIZER):/);
  await page.getByLabel("Longitude (°, east positive)").fill("10");
  await expect(result).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Save calendar file/ })).toHaveCount(0);
  expect(downloadCount).toBe(1);
});
