import { expect, test, type Page } from "@playwright/test";

const earthCanvas = (page: Page) => page.locator(".cesium-viewer canvas");

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
    ? route.fallback() : route.abort());
});

test("restarts after real WebGL context loss without losing imagery options", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/earth");
  const canvas = earthCanvas(page);
  await expect(canvas).toBeVisible();
  const sheet = page.getByTestId("earth-sheet");
  const toggle = sheet.getByRole("button", { name: "Layers & places" });
  const mobile = page.viewportSize()!.width < 768;
  if (mobile) await toggle.click();
  const base = sheet.getByLabel("Base layer");
  const compare = sheet.getByLabel("Compare with (split view)");
  await base.selectOption({ index: 1 });
  await compare.selectOption("osm");
  const selectedBase = await base.inputValue();
  const slider = page.getByRole("slider", { name: "Compare slider" });
  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  const split = await slider.inputValue();
  if (mobile) await toggle.click();
  const globe = page.getByRole("region", { name: "Interactive 3D globe (CesiumJS)" });
  await globe.focus();
  await expect(globe).toBeFocused();

  await canvas.evaluate((element: HTMLCanvasElement) => {
    const gl = element.getContext("webgl2") ?? element.getContext("webgl");
    const ext = gl?.getExtension("WEBGL_lose_context");
    if (!ext) throw new Error("Real browser has no context-loss test extension");
    element.dataset.contextBeforeLoss = "true";
    ext.loseContext();
  });
  const alert = page.getByRole("alert").filter({ hasText: "lost its graphics context" });
  await expect(alert).toBeVisible();
  await expect(canvas).toBeHidden();
  await expect(page.getByRole("link", { name: "Open Sky without a 3D globe" })).toHaveAttribute("href", "/sky");
  const restart = page.getByRole("button", { name: "Restart globe renderer" });
  await expect(restart).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  await expect(canvas).toHaveCount(1);
  await expect(globe).toBeFocused();
  await expect(canvas).not.toHaveAttribute("data-context-before-loss");
  await expect(alert).toHaveCount(0);
  await expect(slider).toHaveValue(split);
  if (mobile) await toggle.click();
  await expect(base).toHaveValue(selectedBase);
  await expect(compare).toHaveValue("osm");
  expect(pageErrors).toEqual([]);
});

test("renderer startup failure leaves a keyboard route to the non-3D Sky", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      if (kind === "webgl2" || kind === "webgl" || kind === "experimental-webgl") return null;
      return Reflect.apply(original, this, [kind, options]);
    } as typeof original;
  });
  await page.goto("/earth");
  await expect(page.getByRole("alert").filter({ hasText: "could not start the globe renderer" })).toBeVisible();
  await expect(earthCanvas(page)).toHaveCount(0);
  const restart = page.getByRole("button", { name: "Restart globe renderer" });
  await restart.focus();
  await page.keyboard.press("Enter");
  await expect(restart).toBeFocused();
  const fallback = page.getByRole("link", { name: "Open Sky without a 3D globe" });
  await fallback.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/sky$/);
  await expect(page.locator("canvas")).toBeVisible();
});

test("does not take focus from imagery settings on globe loss", async ({ page }) => {
  await page.goto("/earth");
  const canvas = earthCanvas(page);
  await expect(canvas).toBeVisible();
  const sheet = page.getByTestId("earth-sheet");
  if (page.viewportSize()!.width < 768) await sheet.getByRole("button", { name: "Layers & places" }).click();
  const base = sheet.getByLabel("Base layer");
  await base.focus();
  await expect(base).toBeFocused();
  await canvas.evaluate((element: HTMLCanvasElement) => {
    const gl = element.getContext("webgl2") ?? element.getContext("webgl");
    const ext = gl?.getExtension("WEBGL_lose_context");
    if (!ext) throw new Error("Real browser has no context-loss test extension");
    ext.loseContext();
  });
  await expect(page.getByRole("alert").filter({ hasText: "lost its graphics context" })).toBeVisible();
  await expect(base).toBeFocused();
});
