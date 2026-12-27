const { test } = require("node:test");
const assert = require("node:assert/strict");
const store = require("../../src/store.ts");
const state = { scripts: [], folders: [], sidebar: true, activeId: null };

test("browser-only failure cannot report success", async () => {
  global.localStorage = {
    setItem() {
      throw new Error("quota");
    },
  };
  assert.equal(await store.saveNow(state), false);
  let warned = false;
  store.beforeClose(state, {
    preventDefault() {
      warned = true;
    },
  });
  assert.equal(warned, true);
});

test("in-flight edits stay ordered and quit waits for the newest", async () => {
  const calls = [];
  let release;
  store.connect(
    async (s, rev) => {
      calls.push([s.sidebar, rev]);
      if (calls.length === 1)
        await new Promise((resolve) => {
          release = resolve;
        });
      return { revision: String(calls.length) };
    },
    "new",
    null,
  );
  const first = store.saveNow(state);
  const last = store.saveNow({ ...state, sidebar: false });
  assert.equal(calls.length, 1);
  release();
  assert.equal(await first, true);
  assert.equal(await last, true);
  assert.deepEqual(calls, [
    [true, "new"],
    [false, "1"],
  ]);
});

test("a failed server save is not acknowledged or forgotten", async () => {
  const copies = new Map();
  global.localStorage = { setItem: (k, v) => copies.set(k, v), removeItem: (k) => copies.delete(k) };
  store.connect(
    async () => {
      throw new Error("offline");
    },
    "new",
    null,
  );
  assert.equal(await store.saveNow(state), false);
  assert.equal(JSON.parse([...copies.values()][0]).sidebar, true);
});
