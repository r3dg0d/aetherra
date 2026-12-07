import { expect, test } from "@playwright/test";
import { horizontalOverflow } from "./helpers";

const fixture = (state: string, name = "Fixture provider") => ({
  providers: [{
    id: "fixture", name, operator: "Local test", homepage: "https://example.invalid/",
    license: "Fixture only", attribution: "Synthetic response", dataClass: "LIVE",
    expectedRefreshSeconds: 60, envVars: [{ name: "FIXTURE", set: false }], status: { state },
  }],
  database: "isolated fixture", webPush: { configured: false }, cesiumIon: { configured: false },
  faaSwim: { notice: "Not configured" },
});

test("shows static attribution and real local server status without polling", async ({ page }) => {
  await page.goto("/status");
  await expect(page.getByRole("heading", { name: "Client-side & bundled sources" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /CelesTrak/ })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Status snapshot received" })).toBeVisible();
  expect((await horizontalOverflow(page)).canScroll).toBe(false);
});

test("keyboard refresh recovers after connection, HTTP, and malformed data failures without stale rows", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/providers", (route) => {
    switch (++requests) {
      case 1: return route.abort("internetdisconnected");
      case 2: return route.fulfill({ status: 503, json: fixture("ok", "Wrong HTTP body") });
      case 3: return route.fulfill({ json: { ...fixture("ok"), providers: [{}] } });
      case 4: return route.fulfill({ json: fixture("down") });
      case 5: return route.abort("internetdisconnected");
      default: return route.fulfill({ json: fixture("ok", "Recovered fixture") });
    }
  });
  await page.goto("/status");
  const alert = page.getByRole("alert").filter({ hasText: "Could not load provider status" });
  const refresh = page.getByRole("button", { name: "Refresh provider status" });
  await expect(alert).toBeVisible();
  await refresh.focus();
  for (const expected of [2, 3]) {
    await page.keyboard.press("Enter");
    await expect.poll(() => requests).toBe(expected);
    await expect(alert).toBeVisible();
    await expect(refresh).toBeFocused();
    await expect(page.getByText("Wrong HTTP body")).toHaveCount(0);
  }
  await page.keyboard.press("Enter");
  const down = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Fixture provider" }) });
  await expect(down.getByText("UNAVAILABLE", { exact: true })).toBeVisible();
  await expect(down.getByText(/Unavailable after repeated failures/)).toBeVisible();
  await expect(down.getByText("LIVE", { exact: true })).toHaveCount(0);
  await expect(alert).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(alert).toBeVisible();
  await expect(down).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Client-side & bundled sources" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Recovered fixture" })).toBeVisible();
  await expect(page.getByText(/Last recorded fetch succeeded/)).toBeVisible();
  await expect(refresh).toBeFocused();
  expect(requests).toBe(6);
});

test("a hung request times out and its late result cannot replace the retried snapshot", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let requests = 0;
  await page.clock.install();
  await page.route("**/api/providers", async (route) => {
    if (++requests === 1) {
      await gate;
      await route.fulfill({ json: fixture("ok", "Late old fixture") }).catch(() => {});
    } else await route.fulfill({ json: fixture("ok", "Retry fixture") });
  });
  try {
    await page.goto("/status");
    const refresh = page.getByRole("button", { name: "Refresh provider status" });
    await expect.poll(() => requests).toBe(1);
    await expect(refresh).toHaveAttribute("aria-disabled", "true");
    await refresh.focus();
    await page.keyboard.press("Enter");
    expect(requests).toBe(1);
    await page.clock.fastForward(8_001);
    await expect(page.getByRole("alert").filter({ hasText: "Provider status check timed out" })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Retry fixture" })).toBeVisible();
    release();
    await expect(page.getByRole("heading", { name: "Late old fixture" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Retry fixture" })).toBeVisible();
  } finally {
    release();
  }
});
