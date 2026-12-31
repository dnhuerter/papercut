// Which language a host line is spoken in. All examples are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { byLanguage, languageOf } = require("../../src/script/read/language.ts");

test("common words tell the language", () => {
  for (const text of [
    "Das war Jonas Reed.",
    "Heute: eine Nacht ohne Radio.",
    "Rund 4.800 Haushalte hörten Rauschen.",
    "Guten Abend.",
    "Denk an die Nacht mit Jonas.",
  ])
    assert.equal(languageOf(text), "de", text);
  for (const text of ["That was Jonas Reed.", "Welcome back.", "It’s two in the morning.", "He had a small radio station in the valley."])
    assert.equal(languageOf(text), "en", text);
  for (const text of ["Okay.", "Jonas Reed.", "2:15"]) assert.equal(languageOf(text), null, text);
});

test("an English name does not make a German sentence English", () => {
  for (const text of ["Willkommen bei Signal and Noise, dem Podcast über Geräusche.", "Ihr hört „The Night Shift“ mit Maya."])
    assert.deepEqual(byLanguage(text), [{ text, language: "de" }]);
});

test("a line in both languages is cut between its sentences", () => {
  assert.deepEqual(byLanguage("Das war die Nacht. Okay. Then the radio went silent. Nobody knew. Und heute?"), [
    { text: "Das war die Nacht. Okay.", language: "de" },
    { text: "Then the radio went silent. Nobody knew.", language: "en" },
    { text: "Und heute?", language: "de" },
  ]);
});

test("a line that does not tell goes with the script, its start with what follows", () => {
  assert.deepEqual(byLanguage("Okay.", "en"), [{ text: "Okay.", language: "en" }]);
  assert.deepEqual(byLanguage("Okay. This is the end."), [{ text: "Okay. This is the end.", language: "en" }]);
  assert.deepEqual(byLanguage(" "), []);
});

test("times, abbreviations and quotation marks do not cut a sentence", () => {
  for (const text of ["Um 2.15 Uhr war es still.", "Er sagte: „Nein.“ Dann ging er mit ihr."]) assert.equal(byLanguage(text).length, 1, text);
});
