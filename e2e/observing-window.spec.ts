import { test, expect } from "@playwright/test";
import { horizontalOverflow } from "./helpers";

test("calculates two twilight windows after disconnecting", async ({ page, context }) => {
  await page.goto("/sky/observing-window");
  await expect(page.getByRole("heading", { name: "Twilight planner" })).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("Date (UTC)").fill("2024-03-20");
  await page.getByLabel("Latitude (°)").fill("0");
  await page.getByLabel("Longitude (°, east positive)").fill("0");
  await page.getByRole("button", { name: "Calculate twilight" }).click();
  const estimates = page.getByRole("region", { name: "Estimated observing windows" });
  await expect(estimates.getByText("PREDICTED", { exact: true })).toBeVisible();
  await expect(estimates.getByRole("listitem")).toHaveCount(2);
  await expect(estimates.getByText(/Already below.*start/)).toBeVisible();
  await expect(estimates.getByText(/Still below.*end/)).toBeVisible();
  await expect(estimates.getByText(/Sun below -18°/)).toBeVisible();
  await page.getByLabel("Twilight threshold").selectOption("civil");
  await expect(estimates).toHaveCount(0);
  await page.getByRole("button", { name: "Calculate twilight" }).click();
  await expect(estimates.getByText(/Sun below -6°/)).toBeVisible();
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
});

test("distinguishes no qualifying interval from a full UTC day", async ({ page, context }) => {
  await page.goto("/sky/observing-window");
  const calc = page.getByRole("button", { name: "Calculate twilight" });
  await expect(calc).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("Date (UTC)").fill("2024-06-21");
  await page.getByLabel("Latitude (°)").fill("85");
  await page.getByLabel("Longitude (°, east positive)").fill("0");
  await calc.click();
  const estimates = page.getByRole("region", { name: "Estimated observing windows" });
  await expect(estimates.getByText(/No estimated interval/)).toBeVisible();
  await expect(estimates.getByRole("listitem")).toHaveCount(0);
  await page.getByLabel("Date (UTC)").fill("2024-12-21");
  await calc.click();
  await expect(estimates.getByText(/1440 minutes/)).toBeVisible();
  await expect(estimates.getByRole("listitem")).toHaveCount(1);
});

test("opens the twilight planner from Sky controls", async ({ page }) => {
  await page.goto("/sky");
  if (page.viewportSize()!.width < 768) {
    const toggle = page.getByTestId("sky-sheet").locator(".sheet-toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  }
  await page.getByRole("link", { name: "Twilight planner" }).click();
  await expect(page).toHaveURL(/\/sky\/observing-window$/);
});
