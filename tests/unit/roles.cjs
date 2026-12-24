// Who speaks which line of a script: the host, or someone in a recording. All examples are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { readLabel, isCue } = require("../../src/script/roles/label.ts");
const { styleScore } = require("../../src/script/roles/style.ts");
const { recognise } = require("../../src/script/roles/recognise.ts");

/** A line of a script; the look is what sets it apart, for example "italic" or "right". */
const line = (text, more = {}) => ({ text, look: "", title: false, struck: false, linked: false, manual: null, ...more });
/** The roles in short: H host, Q quote, - not spoken, . unknown; small letters are guesses. */
const short = (...lines) =>
  recognise(lines.map((l) => (typeof l === "string" ? line(l) : l)))
    .map((g) => (g ? { host: "h", quote: "q", cue: "-" }[g.role][g.sure ? "toUpperCase" : "toString"]() : "."))
    .join("");

test("labels for the host", () => {
  for (const label of [
    "MOD:",
    "Mod Maya:",
    "Moderation:",
    "Moderatorin:",
    "Moderator:in:",
    "HOST (MAYA):",
    "Maya Off:",
    "Maya (Off):",
    "OFF-Text:",
    "Sprecherin 2:",
    "[MOD]",
    "MOD –",
  ])
    assert.equal(readLabel(`${label} Hallo zusammen.`)?.role, "host", label);
});

test("labels for a quote", () => {
  for (const label of [
    "OT:",
    "O-Ton Jonas:",
    "O-TON 3:",
    "OT2 Jonas Reed:",
    "o ton:",
    "O-Ton Jonas [Studio]:",
    "Jonas (O-Ton):",
    "Einspieler 4:",
    "CLIP JONAS:",
    "[O-Ton Jonas]",
  ])
    assert.equal(readLabel(`${label} Da war es still.`)?.role, "quote", label);
});

test("a label tells the name", () => {
  assert.equal(readLabel("HOST (MAYA): Hi").name, "maya");
  assert.equal(readLabel("Jonas Reed: Hi").name, "jonas reed");
  assert.equal(readLabel("O-Ton Jonas Reed [Studio, 2]: Hi").name, "jonas reed");
  assert.equal(readLabel("Maya Off: Hi").name, "maya");
  assert.equal(readLabel("Jonas Reed: Hi").role, null);
});

test("a label can stand alone in its line", () => {
  for (const text of ["MOD", "O-Ton Jonas Reed", "Moderation 1.2", "[OT Jonas 12:30-12:50]"]) assert.equal(readLabel(text)?.alone, true, text);
  assert.equal(readLabel("MOD: Hallo")?.alone, false);
});

test("a colon in a sentence is no label", () => {
  for (const text of [
    "Und dann war klar: Der Sender ist tot.",
    "Das Problem: Niemand merkte es.",
    "Richtung: Norden.",
    "https://example.org/a",
    "Moderation ist harte Arbeit.",
    "Um 12:30 war Schluss.",
  ])
    assert.equal(readLabel(text), null, text);
});

test("music, sounds and directions are not spoken", () => {
  for (const text of ["[SFX: rain]", "Musik: Titelthema", "ATMO: Regen", "(lacht)", "*seufzt*", "[MUSIC: theme in]"]) assert.ok(isCue(text), text);
  for (const text of ["Musik war sein Leben.", "(Nein) sagte er.", "MOD: Hallo"]) assert.ok(!isCue(text), text);
});

test("style: hosts introduce and report, guests tell their own story", () => {
  for (const text of [
    "Willkommen zu einer neuen Folge. Heute geht es um eine Nacht ohne Radio.",
    "Jonas Reed hat neunzehn Jahre lang den Sender betreut. Er erzählt, wie es war.",
    "Welcome back to the show. Today we meet Jonas.",
    "Das war Jonas Reed. Mehr dazu in der nächsten Folge.",
  ])
    assert.ok(styleScore(text) >= 2, `${text} ${styleScore(text)}`);
  for (const text of [
    "Ja, also ich bin dann halt hoch aufs Dach und hab gedacht, das gibt's doch nicht.",
    "Honestly? No. I mean, it was, you know, the most peaceful thing I have ever heard.",
    "Ähm, wir haben uns da irgendwie dran gewöhnt, ne?",
  ])
    assert.ok(styleScore(text) <= -2, `${text} ${styleScore(text)}`);
});

test("explicit labels are sure, headings and cues are not spoken", () => {
  assert.equal(
    short(line("Teil 1", { title: true }), "MOD: Hallo.", "[Musik]", "O-Ton Jonas: Da war es still.", line("alt", { struck: true })),
    "-H-Q-",
  );
});

test("what follows a label belongs to it, until a new part begins", () => {
  assert.equal(short("MOD: Hallo.", "Der Sender war weg.", "OT Jonas:", "Es war dunkel.", "Es war kalt."), "HH-QQ");
  assert.equal(short("O-Ton Jonas: Es war dunkel.", line("Teil 2", { title: true }), "Die Nacht war lang.")[2], "h");
});

test("only a label speaks for the lines after it", () => {
  assert.equal(short("MOD: Hallo.", "O-Ton Jonas: Still.", line("Es war kalt.", { manual: "quote" }), "Der Morgen kam."), "HQQh");
  assert.equal(short("MOD: Hallo.", "„Es war kalt.“", "Der Morgen kam."), "HQH");
});

test("a label on its own counts for the lines that look like the first one below it", () => {
  const quote = { look: "italic" };
  assert.equal(short("MOD: Hallo.", "OT Jonas", line("Still.", quote), line("Dunkel.", quote), "Der Morgen kam."), "H-QQh");
});

test("a script that is nearly all host lines: normal text is the host", () => {
  const narration = Array(12).fill("Ralph geht nach Hause.");
  assert.equal(
    short(
      "OT: The Quiet Night",
      "Es ist Nacht.",
      line("Teil 1", { title: true }),
      "Moderation 1.1",
      ...narration,
      line("Ende", { title: true }),
      "Es wird hell.",
    ),
    `QH--${"H".repeat(12)}-H`,
  );
});

test("a word with a colon is a name only where names are used", () => {
  const prose = Array(8).fill("Der Sender stand im Tal.");
  assert.equal(short(...prose, "Kernfrage: Warum?", "Erste Idee:", "Es war still."), ".".repeat(11));
  assert.equal(short("MOD: Hallo.", "Jonas: Es war still."), "Hq");
});

test("a line in another voice than its label is only a guess", () => {
  assert.equal(short("MOD: Hallo.", "Ja, ähm, ich bin dann halt hoch und hab, na ja, gewartet."), "Hq");
});

test("the same person can be host and quote", () => {
  assert.equal(short("Maya: Ich kann nicht mehr!", "Maya Off: Das bin ich.", "Maya: Noch eine Runde?"), "QHQ");
});

test("names: known from a role label, or everyone but the host", () => {
  assert.equal(short("HOST (MAYA): Hallo.", "Maya: Weiter geht es.", "Jonas: Es war still.", "Jonas: Sehr still."), "HHQQ");
  assert.equal(
    short("Maya: Willkommen zu unserem Podcast, ich bin Maya.", "Jonas: Es war still.", "Maya: Das war Jonas.", "Jonas: Ja, genau.").toUpperCase(),
    "HQHQ",
  );
});

test("the look tells unmarked lines apart", () => {
  const quote = { look: "italic indent" };
  assert.equal(
    short(
      "MOD: Hallo.",
      "MOD: Es war Nacht.",
      line("OT Jonas: Still.", quote),
      line("OT Jonas: Dunkel.", quote),
      line("Noch dunkler.", quote),
      "Danach kam der Morgen.",
    ),
    "HHQQQH",
  );
});

test("a look that no labelled line has is probably a quote", () => {
  assert.equal(
    short("MOD: Hallo.", "Jonas: Es war still.", "Jonas: Sehr still.", "MOD: Und jetzt?", line("Es war kalt.", { look: "italic" })),
    "HQQHq",
  );
  assert.equal(short("MOD: Hallo.", "MOD: Hier ist das Radio.", line("Es war kalt.", { look: "italic" })), "HHq");
});

test("without any label the look and the style decide, as a guess", () => {
  const right = { look: "right" };
  assert.equal(
    short(
      "Willkommen zu einer neuen Folge. Heute geht es um eine Nacht ohne Radio.",
      line("Ja, ich bin dann halt hoch aufs Dach.", right),
      "Der Sender stand seit fünfzig Jahren im Tal.",
      line("Alles war dunkel.", right),
    ),
    "hqhq",
  );
});

test("quotation marks around the whole line, or a link at its start, mean a quote", () => {
  assert.equal(short("MOD: Hallo.", "„Da war es einfach still.“", line("Clip von der Messe", { linked: true })), "HQQ");
});

test("plain prose is left alone", () => {
  assert.equal(short("Der Sender stand im Tal.", "Dort war es ruhig."), "..");
});

test("a correction counts, also for the lines like it", () => {
  assert.equal(short(line("Jonas: Hallo.", { manual: "host" }), "Jonas: Es geht weiter."), "HH");
  assert.equal(
    short(line("Es war dunkel.", { look: "blue", manual: "quote" }), line("Es war kalt.", { look: "blue" }), "Der Sender stand im Tal."),
    "Qqh",
  );
});

test("a line found in a recording is a quote, unless the host says it", () => {
  const found = { speaker: "Jonas Reed", name: "Interview.wav", start: 12 };
  assert.equal(short(line("Es war die friedlichste Stille.", { found })), "Q");
  assert.equal(short("HOST (MAYA): Hallo.", line("Hattest du Angst in der Nacht?", { found: { ...found, speaker: "Maya" } })), "HH");
  assert.equal(short("Jonas: Kurz.", line("Jonas: Es war die friedlichste Stille.", { found })), "QQ");
});
