// The rules for clip times: moving edges, cutting words, taking a passage out. No browser needed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { cutWords, edgeTime, hasCut, isValid, moveEdge, previewParts, takeOut } = require("../../src/script/clip/model.ts");

// one word per second: "a" from 10 to 11, "b" from 11 to 12 …
const words = [..."abcdef"].map((word, i) => ({ word, start: 10 + i, end: 11 + i }));
const clip = { source: "/x.wav", name: "x.wav", start: 11, end: 15, text: "b c d e", speaker: null, segments: null };
const cut = cutWords(clip, [words[2]], words); // b | d e
const START = { side: "start", cut: null };
const END = { side: "end", cut: null };

test("cutting a word leaves two parts and the other words", () => {
  assert.deepEqual(cut.segments, [
    { start: 11, end: 12 },
    { start: 13, end: 15 },
  ]);
  assert.equal(cut.text, "b d e");
  assert.equal(clip.segments, null, "the original is not changed");
});

test("cutting at the edge shortens the clip, cutting everything is refused", () => {
  const shorter = cutWords(clip, [words[1]], words);
  assert.deepEqual([shorter.start, shorter.end, shorter.segments.length], [12, 15, 1]);
  assert.equal(cutWords(clip, words, words), null);
});

test("an outer edge moves, brings words along and stays inside the recording", () => {
  assert.equal(moveEdge(clip, END, 16, 60, words).text, "b c d e f");
  assert.equal(moveEdge(clip, END, 99, 20, words).end, 20);
  assert.equal(moveEdge(clip, START, -5, 60, words).start, 0);
  assert.ok(moveEdge(clip, START, 99, 60, words).start < clip.end);
});

test("the sides of a cut stop at each other", () => {
  assert.equal(moveEdge(cut, { side: "end", cut: 0 }, 14, 60, words).segments[0].end, 13);
  assert.equal(moveEdge(cut, { side: "start", cut: 0 }, 5, 60, words).segments[1].start, 12);
  assert.equal(edgeTime(cut, { side: "start", cut: 0 }), 13);
  assert.deepEqual([hasCut(cut, 0), hasCut(cut, 1), hasCut(clip, 0)], [true, false, false]);
});

test("a sound without a transcript keeps its name", () => {
  assert.equal(moveEdge({ ...clip, text: "♪ Gong" }, END, 13, 60, []).text, "♪ Gong");
});

test("taking a passage out leaves the rest, taking everything leaves nothing", () => {
  const { taken, rest } = takeOut(cut, { start: 11, end: 14 }, words);
  assert.deepEqual([taken.text, taken.segments.length, rest.text], ["b d", 2, "e"]);
  assert.equal(takeOut(clip, clip, words).rest, null);
});

test("the preview plays the kept side, or both sides of a cut", () => {
  assert.deepEqual(previewParts(clip, START), [{ start: 11, end: 12.5 }]);
  assert.deepEqual(previewParts(clip, END), [{ start: 13.5, end: 15 }]);
  assert.deepEqual(previewParts(cut, { side: "end", cut: 0 }), [
    { start: 11.15, end: 12 },
    { start: 13, end: 13.85 },
  ]);
});

test("broken times are recognised", () => {
  assert.ok(isValid(clip) && isValid(cut));
  assert.ok(!isValid({ ...clip, end: Number.NaN }));
  assert.ok(!isValid({ ...clip, start: 20 }));
  assert.ok(!isValid({ ...cut, segments: [...cut.segments].reverse() }));
  assert.ok(!isValid({ ...clip, source: "" }));
});
