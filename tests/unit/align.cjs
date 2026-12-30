// Which paragraph was which one in the Word file, and what in it is different. No browser needed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { align, difference } = require("../../src/script/toWord/original/align.ts");

const lines = (...texts) => texts.map((text) => ({ key: text, text }));
const OLD = lines("The harbour is quiet", "Only the radio plays", "Good night");

test("lines without a change are found, also when others are added or removed", () => {
  assert.deepEqual(align(OLD, OLD), [0, 1, 2]);
  assert.deepEqual(align(OLD, lines("Hello", "The harbour is quiet", "Good night")), [-1, 0, 2]);
  assert.deepEqual(align([], OLD), [-1, -1, -1]);
  assert.deepEqual(align(OLD, []), []);
});

test("a changed line belongs to its old version", () => {
  assert.deepEqual(align(OLD, lines("The harbour is very quiet", "A new line", "Only the radio plays on", "Good night")), [0, -1, 1, 2]);
});

test("a line that replaces another one stands for it", () => {
  assert.deepEqual(align(OLD, lines("The harbour is quiet", "Something else", "Good night")), [0, 1, 2]);
});

test("the same line twice: the order decides", () => {
  assert.deepEqual(
    align(lines("Yes", "No", "Yes"), lines("Yes", "No", "Yes", "Yes")).filter((n) => n >= 0),
    [0, 1, 2],
  );
});

test("the difference is the part between what is the same", () => {
  const letters = (text, look = "") => text.split("").map((ch) => ({ ch, look }));
  assert.deepEqual(difference(letters("a quiet sea"), letters("a loud sea")), [2, 7]);
  assert.deepEqual(difference(letters("aa"), letters("aaa")), [2, 2]);
  assert.deepEqual(difference(letters("ab"), [...letters("a"), ...letters("b", "bold")]), [1, 2]);
});
