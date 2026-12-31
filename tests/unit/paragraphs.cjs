// How a passage of a transcript is cut into clips: one per paragraph. All examples are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { passages, readTranscript } = require("../../src/recordings/paragraphs.ts");

const word = (i, speaker) => [`word${i}`, i, i + 0.5, speaker];
const { paragraphs } = readTranscript([word(0, "A"), word(1, "A"), word(2, "B"), word(3, "B"), word(4, "A")]);

test("the whole transcript gives one passage per paragraph", () => {
  const expected = [
    { first: 0, last: 1 },
    { first: 2, last: 3 },
    { first: 4, last: 4 },
  ];
  assert.deepEqual(passages(paragraphs, { first: 0, last: 4 }), expected);
});

test("a selection keeps its own start and end", () => {
  const expected = [
    { first: 1, last: 1 },
    { first: 2, last: 2 },
  ];
  assert.deepEqual(passages(paragraphs, { first: 1, last: 2 }), expected);
  assert.deepEqual(passages(paragraphs, { first: 2, last: 3 }), [{ first: 2, last: 3 }]);
});
