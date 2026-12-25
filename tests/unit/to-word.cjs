// How clips stand in a Word document: set apart or in the line, and what is written about them. No browser needed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { clipWord, describeClip, pieces } = require("../../src/script/toWord/clips.ts");

const text = (words) => ({ type: "text", text: words });
const CLIP = { source: "/private/x.wav", name: "x.wav", start: 72, end: 80, text: "It was dark.", speaker: "Jonas", segments: null };
const clip = (attrs = {}) => ({ type: "clip", attrs: { ...CLIP, ...attrs } });
/** "text | CLIP | text": a paragraph as it is taken apart, clips in the line are a "+". */
const shape = (...content) =>
  pieces(content)
    .map((piece) => ("clip" in piece ? `CLIP${piece.label ? `(${piece.label})` : ""}` : piece.text.map((n) => n.text ?? "+").join("")))
    .join(" | ");

test("a clip on its own, and one between sentences, is set apart", () => {
  assert.equal(shape(clip()), "CLIP");
  assert.equal(shape(text("He was there. "), clip(), text(" Then it ended.")), "He was there.  | CLIP |  Then it ended.");
  assert.equal(shape(clip(), clip()), "CLIP | CLIP");
  assert.equal(shape(text("And he says: "), clip()), "And he says:  | CLIP");
});

test("a short clip in the middle of a sentence stays there", () => {
  assert.equal(shape(text("He said "), clip(), text(" and left.")), "He said + and left.");
  assert.equal(shape(text("He said "), clip(), text(", twice.")), "He said +, twice.");
  assert.equal(shape(text("He called "), clip({ text: "word ".repeat(60) }), text(" and left.")), "He called  | CLIP |  and left.");
});

test("a label right before the clip is not written twice", () => {
  assert.equal(shape(text("O-Ton Jonas: "), clip()), "CLIP(O-Ton Jonas:)");
});

test("an empty paragraph stays one", () => assert.equal(shape(), ""));

test("the label names the speaker, the source the recording without its folder", () => {
  assert.deepEqual(describeClip(CLIP, [], "O-Ton"), {
    label: "O-Ton Jonas:",
    lines: ["It was dark."],
    source: "x.wav, 00:01:12 – 00:01:20",
  });
  assert.equal(describeClip({ ...CLIP, speaker: null }, [], "Clip").label, "Clip:");
});

test("music has a name and no text", () => {
  assert.deepEqual(describeClip({ ...CLIP, name: "Theme.wav", text: "♪ Theme" }, [], "Clip").lines, []);
  assert.equal(describeClip({ ...CLIP, name: "Theme.wav", text: "♪ Theme" }, [], "Clip").label, "Audio: Theme");
});

test("cuts and changing speakers can be read", () => {
  const word = (w, start, speakerName) => ({ word: ` ${w}`, start, end: start + 1, speakerName });
  const words = [word("One", 0, "Ada"), word("um", 1, "Ada"), word("two.", 2, "Ada"), word("Three.", 3, "Ben")];
  const cut = [
    { start: 0, end: 1 },
    { start: 2, end: 4 },
  ];
  assert.deepEqual(describeClip({ ...CLIP, start: 0, end: 4, text: "One two. Three.", segments: cut }, words, "Clip").lines, [
    "Ada: One […] two.",
    "Ben: Three.",
  ]);
});

test("the word for a clip follows the language of the script", () => {
  assert.equal(clipWord("Das ist der Anfang und wir sind da."), "O-Ton");
  assert.equal(clipWord("This is the start and we are here."), "Clip");
});
