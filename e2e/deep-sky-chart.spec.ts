import { expect, test } from "@playwright/test";
import { horizontalOverflow } from "./helpers";

test.use({ timezoneId: "UTC" });

test("plots, centers and inspects Messier aim points without a provider", async ({ page, context }, testInfo) => {
  await page.addInitScript(() => {
    // Actual frame labels, reset at the recorded chart’s full background fill.
    const fill = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      if (this.canvas.getAttribute("aria-label")?.startsWith("All-sky chart")) this.canvas.dataset.targetLabels = "";
      return fill.apply(this, args);
    };
    const text = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (this.canvas.getAttribute("aria-label")?.startsWith("All-sky chart") && /^M\d+$/.test(args[0])) {
        this.canvas.dataset.targetLabels += " " + args[0];
      }
      return text.apply(this, args);
    };
  });
  await page.goto("/sky");
  const sheet = page.getByTestId("sky-sheet");
  const toggle = sheet.locator(".sheet-toggle");
  const mobileSheet = page.viewportSize()!.width < 768;
  if (mobileSheet) await toggle.click();
  const clock = page.getByLabel("Simulation date and time (local)");
  await clock.fill("2024-01-01T23:00");
  await expect(clock).toHaveValue("2024-01-01T23:00");
  await context.setOffline(true);

  const layer = page.getByLabel("Messier markers");
  const chart = page.getByRole("img", { name: /^All-sky chart/ });
  await expect(layer).not.toBeChecked();
  await expect(chart).toHaveAttribute("data-target-labels", "");
  await layer.check();
  await page.getByLabel("Locate a Messier object").selectOption("M42");
  const details = page.getByRole("complementary", { name: "Details for M42 · Orion Nebula" });
  await expect(details).toContainText("Above the geometric horizon");
  await details.getByRole("button", { name: "Center on chart" }).click();
  await expect(details).toContainText("not observed or a promise of visibility");
  await expect(details.getByRole("link", { name: "Plan this target" })).toHaveAttribute("href", "/sky/deep-sky?messier=M42");
  await expect(chart).toHaveAttribute("data-target-labels", /\bM42\b/);
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
  // A real selected diamond/ring is rendered at canvas centre, not merely represented in the DOM.
  await expect.poll(() => chart.evaluate((element: HTMLCanvasElement) => {
    const ctx = element.getContext("2d")!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const radius = Math.ceil(15 * dpr);
    const { data } = ctx.getImageData(element.width / 2 - radius, element.height / 2 - radius, 2 * radius, 2 * radius);
    let gold = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 251 && data[i + 1] === 208 && data[i + 2] === 115) gold++;
    }
    return gold;
  })).toBeGreaterThan(20);
  if (testInfo.project.name === "desktop") {
    await details.getByRole("button", { name: "Close details" }).click();
    await chart.click();
    await expect(details).toBeVisible();
  }

  await clock.fill("2024-01-02T11:00");
  await expect(details).toContainText("At or below the geometric horizon; not drawn");
  await expect(details.getByRole("button", { name: "Center on chart" })).toHaveCount(0);
  await expect(chart).not.toHaveAttribute("data-target-labels", /\bM42\b/);
  await layer.uncheck();
  await expect(details).toHaveCount(0);
  await expect(chart).toHaveAttribute("data-target-labels", "");
});

test("round-trips only an allowlisted target ID between planner and chart", async ({ page }) => {
  await page.goto("/sky/deep-sky?messier=M13");
  await expect(page.getByLabel("Catalog object")).toHaveValue("M13");
  await page.getByLabel("Time (UTC)").fill("2024-01-01T23:00");
  await page.getByLabel("Latitude (°)").fill("0");
  await page.getByLabel("Longitude (°, east positive)").fill("0");
  await page.getByRole("button", { name: "Plan this target" }).click();
  const locate = page.getByRole("link", { name: "Locate in Sky" });
  await expect(locate).toHaveAttribute("href", "/sky?messier=M13");
  await locate.click();
  await expect(page.getByRole("complementary", { name: "Details for M13 · Hercules Globular Cluster" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Messier markers" })).toBeChecked();
  await page.getByRole("link", { name: "Plan this target" }).click();
  await expect(page.getByLabel("Catalog object")).toHaveValue("M13");
  await expect(page.getByLabel("Latitude (°)")).toHaveValue("");
  await expect(page.getByLabel("Longitude (°, east positive)")).toHaveValue("");
  await expect(page.getByLabel("Time (UTC)")).toHaveValue("");
  await page.goto("/sky/deep-sky?messier=unknown");
  await expect(page.getByLabel("Catalog object")).toHaveValue("M31");
});
