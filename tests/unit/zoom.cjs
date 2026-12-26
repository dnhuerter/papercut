// Zooming and moving the waveform.
const test = require("node:test");
const assert = require("node:assert/strict");
const { centred, columns, covers, loudest, paged, shown, windowAt, zoomed } = require("../../src/recordings/zoom.ts");

const near = (actual, expected) => actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-6, `${actual} instead of ${expected}`));

test("without zoom the whole recording is shown", () => {
  assert.deepEqual(shown(null, 600), [0, 600]);
  assert.deepEqual(shown([10, 20], 600), [10, 20]);
});

test("a window stays inside the recording", () => {
  assert.deepEqual(windowAt(-5, 60, 600), [0, 60]);
  assert.deepEqual(windowAt(590, 60, 600), [540, 600]);
});

test("a window is at least two seconds, and as good as everything is everything", () => {
  assert.deepEqual(windowAt(10, 0.5, 600), [10, 12]);
  assert.equal(windowAt(0, 598, 600), null);
  assert.equal(windowAt(0, 1, 1.5), null);
});

test("zooming in brings the playhead towards the middle", () => {
  near(zoomed(null, 150, 2, 600), [37.5, 337.5]); // from a quarter of the window to 3/8
  const deep = zoomed(null, 150, 100, 600);
  near(deep, [147.015, 153.015]);
});

test("zooming out keeps the playhead where it is on screen and ends with everything", () => {
  near(zoomed([100, 200], 120, 0.5, 600), [80, 280]);
  assert.equal(zoomed([100, 200], 120, 0.01, 600), null);
});

test("zooming brings back a playhead that was scrolled away", () => {
  const [from, to] = zoomed([400, 460], 100, 1.5, 600);
  assert.ok(from <= 100 && to >= 100, `${from} to ${to}`);
});

test("the window turns the page only when the playhead has left it", () => {
  assert.deepEqual(paged([100, 200], 150, 600), [100, 200]);
  assert.deepEqual(paged([100, 200], 300, 600), [290, 390]);
  assert.equal(paged(null, 300, 600), null);
});

test("while it plays the window glides until the playhead is in the middle", () => {
  let lag;
  let range = [100, 200];
  ({ range, lag } = centred(range, 110, 600, lag));
  assert.deepEqual(range, [100, 200]); // no jump at the start
  for (let i = 0; i < 100; i++) ({ range, lag } = centred(range, 110, 600, lag));
  assert.deepEqual(range, [60, 160]);
  assert.deepEqual(centred([0, 100], 10, 600, 0).range, [0, 100]); // the beginning of the recording cannot be in the middle
});

test("a column holds the loudest value of its stretch", () => {
  const wave = { values: [0, 0.2, 0.9, 0.1, 0.4, 0.3], seconds: 1, start: 0 };
  assert.deepEqual(
    columns(wave, [0, 6], 3).filter((c) => c.time > 0 && c.time < 6),
    [
      { time: 1, peak: 0.2 },
      { time: 3, peak: 0.9 },
      { time: 5, peak: 0.4 },
    ],
  );
});

test("a part of the recording knows where it starts", () => {
  const part = { values: [0.5, 0.9], seconds: 1, start: 10 };
  const inside = columns(part, [10, 12], 2).filter((c) => c.time > 10 && c.time < 12);
  assert.deepEqual(inside, [
    { time: 10.5, peak: 0.5 },
    { time: 11.5, peak: 0.9 },
  ]);
  assert.ok(covers(part, [10, 12]) && covers(part, [10.5, 11]));
  assert.ok(!covers(part, [9, 11]) && !covers(part, [11, 14]));
});

test("columns belong to the recording, so moving does not change their shape", () => {
  const wave = { values: Array.from({ length: 1000 }, (_, i) => (i * 37) % 11), seconds: 0.1, start: 0 };
  const before = new Map(columns(wave, [20, 40], 40).map((c) => [c.time.toFixed(4), c.peak]));
  const after = columns(wave, [20.3, 40.3], 40);
  const shared = after.filter((c) => before.has(c.time.toFixed(4)));
  assert.ok(shared.length > 35);
  for (const c of shared) assert.equal(c.peak, before.get(c.time.toFixed(4)));
});

test("columns are never finer than the values and reach both edges", () => {
  const found = columns({ values: [1, 1, 1, 1], seconds: 10, start: 0 }, [12, 28], 300);
  assert.ok(found.length <= 6);
  assert.ok(found[0].time <= 12 && found.at(-1).time >= 28);
});

test("the loudest passages fill the height, a single knock does not count, silence stays small", () => {
  const speech = Array.from({ length: 1000 }, (_, i) => (i % 10 ? 0.05 : 0.2));
  assert.equal(loudest({ values: speech.with(500, 1), seconds: 1, start: 0 }), 0.2);
  assert.equal(loudest({ values: Array(1000).fill(0.001), seconds: 1, start: 0 }), 0.06);
});
