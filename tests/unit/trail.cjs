// The path at the top of the recordings panel. All examples are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { folded, isInside, trail } = require("../../src/recordings/trail.ts");

test("the path starts at the allowed folder and marks projects", () => {
  const steps = trail("/home/kim/Shows/Rain", "/home/kim", ["/home/kim/Shows"]);
  assert.deepEqual(steps, [
    { name: "kim", path: "/home/kim", project: false },
    { name: "Shows", path: "/home/kim/Shows", project: true },
    { name: "Rain", path: "/home/kim/Shows/Rain", project: false },
  ]);
  assert.equal(trail("/home/kim", "/home/kim", []).length, 1);
});

test("a folder with a similar name is not inside", () => {
  assert.ok(isInside("/a/Show/Take", "/a/Show"));
  assert.ok(isInside("/a/Show", "/a/Show"));
  assert.ok(!isInside("/a/Show 2", "/a/Show"));
});

test("nothing is folded while the path fits", () => {
  assert.equal(folded([100, 100, 100], 300, 40), 0);
});

test("folders are folded from the top, only as many as needed", () => {
  assert.equal(folded([100, 100, 100, 100], 350, 40), 1);
  assert.equal(folded([100, 100, 100, 100], 339, 40), 2);
});

test("the last name always stays", () => {
  assert.equal(folded([100, 100, 100, 100], 10, 40), 3);
  assert.equal(folded([100], 10, 40), 0);
});
