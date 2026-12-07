import { expect, test } from "@playwright/test";
import { horizontalOverflow } from "./helpers";

test("uses the bundled catalog offline, labels daylight and honors the elevation floor", async ({ page, context }) => {
  await page.goto("/sky/star-planner");
  const calculate = page.getByRole("button", { name: "Calculate star positions" });
  await expect(calculate).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("Time (UTC)").fill("2024-03-20T12:00");
  await page.getByLabel("Latitude (°)").fill("51.4769");
  await page.getByLabel("Longitude (°, east positive)").fill("0");
  await page.getByLabel("Star name or HIP number (optional)").fill("HIP 11767");
  await calculate.click();
  const estimates = page.getByRole("region", { name: "Predicted star positions" });
  await expect(estimates.getByText("PREDICTED", { exact: true })).toBeVisible();
  await expect(estimates.getByText(/not be visible even when above/)).toBeVisible();
  await expect(estimates.getByRole("heading", { name: "Polaris · HIP 11767" })).toBeVisible();
  await expect(estimates.getByText(/Elevation 5[0-2]\.\d° · Azimuth /)).toBeVisible();
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
  await page.getByLabel("Minimum elevation (°)").fill("70");
  await expect(estimates).toHaveCount(0);
  await calculate.click();
  await expect(estimates.getByText(/No matching catalog stars above 70°/)).toBeVisible();
  await expect(page).toHaveURL(/\/sky\/star-planner$/);
});

test("finds the star planner from Sky controls", async ({ page }) => {
  await page.goto("/sky");
  if (page.viewportSize()!.width < 768) {
    const toggle = page.getByTestId("sky-sheet").locator(".sheet-toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  }
  await page.getByRole("link", { name: "Bright star planner" }).click();
  await expect(page).toHaveURL(/\/sky\/star-planner$/);
});

test("plans dark windows for an exact target after disconnecting", async ({ page, context }) => {
  await page.goto("/sky/star-planner");
  const calculate = page.getByRole("button", { name: "Find dark windows" });
  await expect(calculate).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("Time (UTC)").fill("2024-12-21T12:00");
  await page.getByLabel("Latitude (°)").fill("85");
  await page.getByLabel("Longitude (°, east positive)").fill("0");
  await page.getByLabel("Minimum elevation (°)").fill("70");
  await page.getByLabel("Star name or HIP number (optional)").fill("Pol");
  await calculate.click();
  await expect(page.getByRole("form", { name: "Star planner inputs" }).getByRole("alert")).toContainText(/one exact star name/);
  await page.getByLabel("Star name or HIP number (optional)").fill("HIP 11767");
  await calculate.focus();
  await page.keyboard.press("Enter");
  const estimates = page.getByRole("region", { name: "Estimated dark windows" });
  await expect(estimates.getByText("PREDICTED", { exact: true })).toBeVisible();
  await expect(estimates.getByRole("listitem")).toHaveCount(1);
  await expect(estimates.getByRole("listitem").first()).toContainText("2024-12-21 00:00:00 UTC to 2024-12-22 00:00:00 UTC");
  await page.getByLabel("Time (UTC)").fill("2024-06-21T12:00");
  await expect(estimates).toHaveCount(0);
  await calculate.click();
  await expect(estimates.getByText(/No qualifying window/)).toBeVisible();
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
});
