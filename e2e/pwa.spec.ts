import { expect, test } from "@playwright/test";

test("manifest and service worker are available without Push registration", async ({ page, request }) => {
  await page.goto("/?nointro");
  const manifest = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(manifest).toBeTruthy();
  const response = await request.get(manifest!);
  expect(response.ok()).toBe(true);
  expect((await response.json()).name).toMatch(/AETHERRA/i);

  const worker = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.register("/sw.js");
    const ready = await navigator.serviceWorker.ready;
    const subscription = await ready.pushManager.getSubscription();
    return {
      scope: new URL(registration.scope).pathname,
      script: new URL(ready.active!.scriptURL).pathname,
      subscribed: subscription !== null,
    };
  });
  expect(worker).toEqual({ scope: "/", script: "/sw.js", subscribed: false });
});
