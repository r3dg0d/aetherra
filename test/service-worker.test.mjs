import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const origin = "https://aetherra.example";

function click(clients, url) {
  const calls = [];
  const listeners = new Map();
  runInNewContext(source, {
    URL,
    self: {
      location: { origin },
      addEventListener: (type, listener) => listeners.set(type, listener),
      clients: {
        matchAll: async () => clients,
        openWindow: async (target) => calls.push(["open", target]),
      },
    },
  });
  let pending;
  listeners.get("notificationclick")({
    notification: { data: { url }, close: () => calls.push(["close"]) },
    waitUntil: (promise) => { pending = promise; },
  });
  return { calls, pending };
}

test("focuses the existing destination without navigating an unrelated tab", async () => {
  const unrelated = {
    url: origin + "/earth",
    focus: () => assert.fail("unrelated tab was focused"),
    navigate: () => assert.fail("unrelated tab was navigated"),
  };
  const destination = {
    url: origin + "/launches?tab=upcoming",
    focus: async () => { focused = true; },
  };
  let focused = false;
  const { calls, pending } = click([unrelated, destination], "/launches?tab=upcoming");
  await pending;
  assert.equal(focused, true);
  assert.deepEqual(calls, [["close"]]);
});

test("opens the destination rather than replacing an unrelated tab", async () => {
  const unrelated = {
    url: origin + "/earth",
    focus: () => assert.fail("unrelated tab was focused"),
    navigate: () => assert.fail("unrelated tab was navigated"),
  };
  const { calls, pending } = click([unrelated], "/launches");
  await pending;
  assert.deepEqual(calls, [["close"], ["open", origin + "/launches"]]);
});

test("opens the launch page when the notification lacks a destination", async () => {
  const { calls, pending } = click([], undefined);
  await pending;
  assert.deepEqual(calls, [["close"], ["open", origin + "/launches"]]);
});

test("keeps notification destinations within Aetherra", async () => {
  for (const url of ["https://other.example/launches", "http://["]) {
    const { calls, pending } = click([], url);
    await pending;
    assert.deepEqual(calls, [["close"], ["open", origin + "/launches"]]);
  }
});

function twilight({ caches, fetch }) {
  const listeners = new Map();
  runInNewContext(source, {
    URL, AbortSignal, caches, fetch,
    self: {
      location: { origin },
      addEventListener: (type, listener) => listeners.set(type, listener),
    },
  });
  return (data) => {
    let pending;
    let result;
    listeners.get("message")({
      data,
      source: { url: origin + "/sky/observing-window" },
      ports: [{ postMessage: (value) => { result = value; } }],
      waitUntil: (promise) => { pending = promise; },
    });
    assert.ok(pending);
    return pending.then(() => result);
  };
}

test("finishes an earlier Twilight removal before fetching a later save from another tab", async () => {
  const cacheName = "aetherra-twilight-v1";
  const entries = new Map();
  const removal = Promise.withResolvers();
  const removing = Promise.withResolvers();
  const fetched = [];
  let exists = true;
  const send = twilight({
    caches: {
      keys: async () => exists ? [cacheName] : [],
      delete: async (name) => {
        assert.equal(name, cacheName);
        removing.resolve();
        await removal.promise;
        entries.clear();
        exists = false;
        return true;
      },
      open: async (name) => {
        assert.equal(name, cacheName);
        exists = true;
        return {
          put: async (key, response) => entries.set(new URL(key, origin).href, response),
          keys: async () => [...entries.keys()].map((url) => ({ url })),
        };
      },
    },
    fetch: async (url) => {
      fetched.push(url.pathname);
      return url.pathname.endsWith(".js")
        ? new Response("script", { headers: { "content-type": "application/javascript" } })
        : new Response('<script src="/_next/static/test.js"></script>', { headers: { "content-type": "text/html" } });
    },
  });

  const removed = send("remove-twilight");
  await removing.promise;
  const saved = send("save-twilight");
  await Promise.resolve();
  const fetchedWhileRemoving = [...fetched];
  removal.resolve();
  assert.deepEqual(await Promise.all([removed, saved]), [true, true]);
  assert.deepEqual(fetchedWhileRemoving, []);
  assert.deepEqual(fetched, ["/sky/observing-window", "/_next/static/test.js"]);
  assert.deepEqual([...entries.keys()], [
    origin + "/_next/static/test.js",
    origin + "/sky/observing-window",
  ]);
});

test("allows Twilight removal after a failed save", async () => {
  const deleted = [];
  const send = twilight({
    caches: {
      keys: async () => ["aetherra-twilight-v1", "unrelated"],
      delete: async (name) => deleted.push(name),
    },
    fetch: async () => { throw new Error("offline"); },
  });
  assert.deepEqual(await Promise.all([send("save-twilight"), send("remove-twilight")]), [false, true]);
  assert.deepEqual(deleted, ["aetherra-twilight-v1"]);
});
