// Quotes with a link: which lines belong together, and what is looked for. All examples are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { addresses, linkedQuotes, withoutAddresses } = require("../../src/script/links/model.ts");
const { recognise } = require("../../src/script/roles/recognise.ts");

const A = "https://example.com/a";
const B = "https://example.com/b?t=1:20";
const QUOTE = "It was dark in the valley.";

/** Lines as in the app: recognised first. A hyperlink is written as [words](address). */
function read(texts) {
  const lines = texts.map((raw) => {
    const links = [...raw.matchAll(/\[([^\]]*)\]\((http[^)]*)\)/g)].map(([, text, address]) => ({ address, text }));
    const text = raw.replace(/\[([^\]]*)\]\(http[^)]*\)/g, "$1");
    return { text, links: [...links, ...addresses(text).map((address) => ({ address, text: "" }))] };
  });
  const plain = { look: "", title: false, struck: false, manual: null };
  const guesses = recognise(lines.map((line) => ({ ...plain, ...line, linked: /^\s*https?:/.test(line.text) })));
  return lines.map((line, i) => ({ ...line, role: guesses[i]?.role ?? null, hasClip: line.text.includes("♪") }));
}
const found = (...texts) => linkedQuotes(read(texts)).map(({ link, lines, at }) => [link, lines[0], at[1]]);

test("addresses without what stands behind them", () => {
  assert.deepEqual(addresses(`See ${A}, (${B}) and https://example.com/x_(y).`), [A, B, "https://example.com/x_(y)"]);
  assert.equal(withoutAddresses(`O-Ton Jonas (${A}): Yes.`), "O-Ton Jonas (): Yes.");
});

test("the link in the line of the quote", () => {
  for (const line of [
    `O-Ton Jonas: ${QUOTE} ${A}`,
    `O-Ton Jonas (${A}): ${QUOTE}`,
    `O-Ton Jonas: ${A} ${QUOTE}`,
    `[O-Ton Jonas](${A}): ${QUOTE}`,
    `O-Ton Jonas: [${QUOTE}](${A})`,
    `${A} ${QUOTE}`,
  ])
    assert.deepEqual(found("MOD: Good evening, everyone.", line), [[A, QUOTE, 1]], line);
});

test("the link in a line of its own", () => {
  assert.deepEqual(found(`O-Ton Jonas: ${QUOTE}`, A), [[A, QUOTE, 1]]);
  assert.deepEqual(found(`O-Ton Jonas: ${A}`, QUOTE), [
    [A, undefined, 0], // at once, until the words are found
    [A, QUOTE, 1],
  ]);
  assert.deepEqual(found("MOD: Good evening, everyone.", A, `O-Ton Jonas: ${QUOTE}`), [[A, QUOTE, 2]]);
  const two = [`OT: ${QUOTE}`, A, "OT: And then the light came back.", `(${B})`];
  assert.deepEqual(
    found(...two).map(([link, , at]) => [link, at]),
    [
      [A, 1],
      [B, 3],
    ],
  );
});

test("other links are left alone", () => {
  assert.deepEqual(found(`MOD: More about the valley in the north: ${A}`, `O-Ton Jonas: ${QUOTE}`), []);
  assert.deepEqual(found(`O-Ton Jonas: ${QUOTE}`, `Musik: ${A}`), []);
});

test("a quote that has its clip gets no second one", () => {
  assert.deepEqual(found(`O-Ton Jonas: ${QUOTE} ♪ ${A}`), []);
  const lines = read([`O-Ton Jonas: ${QUOTE} ${A}`]);
  assert.deepEqual(linkedQuotes([...lines, { text: "", links: [], role: null, hasClip: true }]), []);
});

test("a short hyperlink may be part of the quote or not, and dots stay", () => {
  const [{ lines }] = linkedQuotes(read([`O-Ton Jonas: It was dark (...) in the whole valley. [YouTube](${A})`]));
  assert.deepEqual(lines, ["It was dark… in the whole valley. YouTube", "It was dark… in the whole valley."]);
});

test("a label without the words gets all of the recording", () => {
  for (const line of [`O-Ton (${A})`, `O-Ton: ${A}`, `O-Ton Jonas (${A})`, `O-Ton Jonas: Angst ${A}`, `[O-Ton](${A})`]) {
    assert.deepEqual(found("MOD: Good evening, everyone.", line, "MOD: And now to the weather."), [[A, undefined, 1]], line);
  }
  assert.deepEqual(found(`MOD (${A})`), []);
  assert.deepEqual(found(`Musik (${A})`), []);
});

test("a note and a label without a colon: all of it first, then the words", () => {
  const words = [
    [A, undefined, 0],
    [A, QUOTE, 0],
  ];
  assert.deepEqual(found(`O-Ton (${A}) ${QUOTE}`), [[A, QUOTE, 0]]);
  assert.deepEqual(found(`O-Ton ${QUOTE} (${A})`), words);
});

test("words that are written later take the place of the whole recording", () => {
  const whole = { text: "", links: [], role: null, hasClip: true, wholeOfLink: A };
  const [label, text] = read([`O-Ton (${A})`, QUOTE]);
  const places = (...lines) => linkedQuotes(lines).map(({ at, instead }) => [...at, instead]);
  assert.deepEqual(places(label, whole), []);
  assert.deepEqual(places(label, whole, text), [[0, 2, 1]]);
  assert.deepEqual(places(label, text, whole), [[0, 1, 2]]);
  assert.deepEqual(places(label, { ...whole, wholeOfLink: B }, text), []);
  assert.deepEqual(places(...read([`O-Ton (${A}) ${QUOTE}`]), whole), [[0, 0, 1]]);
});

test("a clip or a text far below belongs to something else", () => {
  const clip = { text: "", links: [], role: null, hasClip: true };
  const [label, text] = read([`O-Ton (${A})`, QUOTE]);
  assert.equal(linkedQuotes([label, clip]).length, 0);
  assert.equal(linkedQuotes([label, { ...clip, blanks: 1 }]).length, 1);
  const found = (clipText) => linkedQuotes([label, text, { ...clip, blanks: 1, clipText }]).flatMap(({ lines }) => lines);
  assert.deepEqual(found("Something else about the weather."), [QUOTE]);
  assert.deepEqual(found("Yes, it was dark in that valley."), []);
  assert.deepEqual(
    linkedQuotes([label, { ...text, blanks: 5 }]).map(({ lines }) => lines),
    [[]],
  );
});
