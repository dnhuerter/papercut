// Quotes that get a clip from the open folder: which lines are looked for. All examples are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { addresses } = require("../../src/script/links/model.ts");
const { openQuotes, report } = require("../../src/script/nearby/model.ts");
const { recognise } = require("../../src/script/roles/recognise.ts");

const QUOTE = "It was dark in the valley.";

/** Lines as in the app: recognised first. ♪ stands for a clip. */
function read(...texts) {
  const plain = { look: "", title: false, struck: false, linked: false, manual: null };
  const guesses = recognise(texts.map((text) => ({ ...plain, text, title: text === "♪" })));
  return texts.map((text, i) => ({
    text: text === "♪" ? "" : text,
    links: addresses(text).map((address) => ({ address, text: "" })),
    role: guesses[i]?.role ?? null,
    sure: !!guesses[i]?.sure,
    hasClip: text.includes("♪"),
  }));
}
const found = (...texts) => openQuotes(read(...texts)).map(({ text, speaker, at }) => [text, speaker, at]);

test("a quote without its label, and who says it", () => {
  assert.deepEqual(found("MOD: Good evening, everyone.", `O-Ton Jonas Reed: ${QUOTE}`), [[QUOTE, "jonas reed", 1]]);
  assert.deepEqual(found("O-Ton Jonas:", QUOTE), [[QUOTE, "jonas", 1]]);
  assert.deepEqual(found(`OT: ${QUOTE}`), [[QUOTE, null, 0]]);
});

test("a name counts only for the quotes that follow it", () => {
  assert.deepEqual(found(`O-Ton Jonas: ${QUOTE}`, "MOD: Good evening, everyone.", `„${QUOTE}“`).at(-1), [`„${QUOTE}“`, null, 2]);
});

test("host lines, guesses and a few words are left alone", () => {
  assert.deepEqual(found(`MOD: ${QUOTE}`), []);
  assert.deepEqual(found("O-Ton Jonas: Oh no."), []);
  const [line] = read(`O-Ton Jonas: ${QUOTE}`);
  assert.deepEqual(openQuotes([{ ...line, sure: false }]), []);
});

test("a quote that has its clip gets no second one", () => {
  assert.deepEqual(found(`O-Ton Jonas: ${QUOTE} ♪`), []);
  assert.deepEqual(found(`O-Ton Jonas: ${QUOTE}`, "♪"), []);
});

test("a quote with a link gets its clip from there", () => {
  assert.deepEqual(found(`O-Ton Jonas: ${QUOTE}`, "https://example.com/a"), []);
});

test("one message for all of them", () => {
  assert.equal(report(1, 0, 0), "Inserted a quote from your recordings");
  assert.equal(report(120, 14, 3), "Inserted 120 quotes from your recordings · 14 to check · 3 recordings without a transcript");
});
