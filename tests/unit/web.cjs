// Addresses that are written out in the script: where they start and end, and where they lead. All examples are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { withoutGrownLinks, writtenLinks } = require("../../src/script/web/model.ts");

const found = (text) => writtenLinks(text).map(({ from, to, href }) => [text.slice(from, to), href]);
const A = "https://www.example.com/watch?v=a-b__M";

test("an address ends before the bracket or full stop behind it", () => {
  assert.deepEqual(found(`O-Ton (${A})`), [[A, A]]);
  assert.deepEqual(found(`See ${A}. And https://example.com/x_(y), too`), [
    [A, A],
    ["https://example.com/x_(y)", "https://example.com/x_(y)"],
  ]);
});

test("the same address twice is found in both places", () => {
  assert.deepEqual(
    writtenLinks(`${A} ${A}`).map(({ from }) => from),
    [0, A.length + 1],
  );
});

test("addresses without https and mail addresses", () => {
  assert.deepEqual(found("(www.example.com/a), jonas@example.com."), [
    ["www.example.com/a", "https://www.example.com/a"],
    ["jonas@example.com", "mailto:jonas@example.com"],
  ]);
  assert.deepEqual(found("https://www.example.com/@jonas?m=jonas@example.com"), [
    ["https://www.example.com/@jonas?m=jonas@example.com", "https://www.example.com/@jonas?m=jonas@example.com"],
  ]);
});

test("other words are no links", () => {
  for (const text of ["Interview.wav", "Das war es.Im Garten", "www.", "https://", "10.30 Uhr", "@jonas"]) assert.deepEqual(found(text), [], text);
});

test("a saved link that took in the bracket behind it is freed, others stay", () => {
  const doc = (text, href) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text, marks: [{ type: "bold" }, { type: "link", attrs: { href } }] }] }],
  });
  const marks = (text, href) => withoutGrownLinks(doc(text, href)).content[0].content[0].marks.map((m) => m.type);
  assert.deepEqual(marks(`${A})`, A), ["bold"]);
  assert.deepEqual(marks(`${A})`, `${A})`), ["bold"]);
  assert.deepEqual(marks(A, A), ["bold", "link"]);
  assert.deepEqual(marks(A, "https://example.com/other"), ["bold", "link"]);
  assert.deepEqual(marks("the talk (2)", A), ["bold", "link"]);
});
