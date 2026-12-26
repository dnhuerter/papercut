// What the transcript search shows for the exact and the similar hits. All examples are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { exactLabel, says, shown, similarLabel, unsaid } = require("../../src/recordings/hits.ts");

const hit = (text, path = "/a.wav") => ({ path, name: path.slice(1), t: 0, text });

test("a passage says a phrase, whatever its case and punctuation", () => {
  assert.ok(says("So: the Night, it began.", "the night"));
  assert.ok(says("Über Nacht wurde es still.", "über nacht"));
  assert.ok(!says("The long night.", "the night"));
});

test("only the last word of a phrase may be unfinished", () => {
  assert.ok(says("The neighbours came.", "the neigh"));
  assert.ok(!says("The neighbours came.", "neigh came"));
  assert.ok(!says("Tonight.", "night"));
});

test("a passage with the exact words is not listed again as similar", () => {
  const passages = [hit("It went quiet."), hit("What a silence.")];
  assert.deepEqual(unsaid(passages, "quiet"), [passages[1]]);
});

test("many exact hits are folded, so the similar ones stay in sight", () => {
  const hits = Array.from({ length: 6 }, () => hit("Night."));
  assert.equal(shown(hits, false).length, 4);
  assert.equal(shown(hits, true).length, 6);
  assert.equal(shown(hits.slice(0, 5), false).length, 5); // no button for a single one
});

test("the exact hits are counted, with the recordings they are in", () => {
  assert.equal(exactLabel({ hits: [hit("a")], scanned: 2 }), "1 exact hit in 1 of 2 transcribed recordings");
  assert.equal(exactLabel({ hits: [hit("a"), hit("b"), hit("c", "/b.wav")], scanned: 9 }), "3 exact hits in 2 of 9 transcribed recordings");
  assert.equal(exactLabel({ hits: [hit("a"), hit("b")], scanned: 1, more: true }), "2+ exact hits in 1 of 1 transcribed recordings");
});

test("the similar hits say when nothing was found word for word", () => {
  assert.equal(similarLabel(2, true), "Similar in meaning");
  assert.equal(similarLabel(2, false), "Not said word for word. Similar in meaning");
  assert.equal(similarLabel(0, true), "Nothing else is similar in meaning");
  assert.equal(similarLabel(0, false), "Nothing found, neither word for word nor in meaning");
});
