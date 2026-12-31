// The table read: what is spoken, what is left out, and in which order. All examples are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { spokenText } = require("../../src/script/roles/spoken.ts");
const { planRead, pronunciation, usualLanguage } = require("../../src/script/read/plan.ts");

const clip = (pos) => ({ pos, clip: { source: `${pos}.wav`, start: 0, end: 1 } });
const line = (pos, role, parts, sure = true) => ({ pos, guess: role && { role, sure, why: "" }, parts });
const short = ({ steps }) => steps.map((s) => ("clip" in s ? s.clip.source : s.text));

test("labels are not spoken", () => {
  for (const said of [
    "MOD: Guten Abend.",
    "- MOD: Guten Abend.",
    "Moderator:in: Guten Abend.",
    "HOST (MAYA): Guten Abend.",
    "Maya Off: Guten Abend.",
    "Maya: Guten Abend.",
    "[MOD] Guten Abend.",
    "[MOD]: Guten Abend.",
    "[MOD: Guten Abend.]",
    "MOD – Guten Abend.",
    "MOD\tGuten Abend.",
    "MOD Guten Abend.",
  ])
    assert.equal(spokenText(said), "Guten Abend.", said);
  assert.equal(spokenText("MOD:"), "");
});

test("the text itself stays as it is", () => {
  for (const text of ["Um 12:30 Uhr war es still.", "Er sagte: Nein.", "Die Kolleg:innen kamen – alle.", "Offen gesagt: Ja."])
    assert.equal(spokenText(text), text);
  assert.equal(spokenText("MOD: Um 12:30 Uhr: Stille – und die Hörer:innen warten."), "Um 12:30 Uhr: Stille – und die Hörer:innen warten.");
});

test("directions are not spoken", () => {
  assert.equal(spokenText("MOD: Guten Abend (lacht), liebe Leute [Pause]. *seufzt* Los!"), "Guten Abend, liebe Leute. Los!");
});

test("host lines and clips in the order of the script", () => {
  const plan = planRead(
    [
      line(1, "cue", ["Teil 1"]),
      line(10, "host", ["MOD: Er sagte: ", clip(20), " Und dann."]),
      line(30, "quote", ["Jonas: ", clip(35)]),
      line(40, "cue", [clip(41)]),
      line(50, null, ["Prosa."]),
      line(60, "host", ["…"]),
    ],
    "",
  );
  assert.deepEqual(short(plan), ["Er sagte:", "20.wav", "Und dann.", "35.wav", "41.wav"]);
  assert.deepEqual([plan.guesses, plan.quotes], [[], []]);
});

test("a guess is never spoken, and what is left out is counted", () => {
  const plan = planRead([line(1, "host", ["Vielleicht."], false), line(20, "quote", ["Es war dunkel."]), line(40, "quote", [clip(41)], false)], "");
  assert.deepEqual(short(plan), ["41.wav"]);
  assert.deepEqual([plan.guesses, plan.quotes], [[1, 40], [20]]);
});

test("the assigned voice stays on its paragraph, clips retain their source", () => {
  const voiced = { ...line(1, "host", ["Eins.", clip(6), "Zwei."]), aiVoice: "f01" };
  const { steps } = planRead([voiced, line(20, "host", ["Drei."])], "");
  assert.deepEqual(
    steps.map((s) => s.aiVoice),
    ["f01", undefined, "f01", undefined],
  );
});

test("each language has its voice, and a line that does not tell goes with the script", () => {
  const script = (lines) => lines.map((text, i) => line(i * 100, "host", [text]));
  const spoken = (lines, usual) => planRead(script(lines), "radio = Rahdio", usual).steps.map((s) => [s.language, s.text]);
  assert.deepEqual(spoken(["MOD: Das ist radio, und wir hören es nicht. This is the radio.", "MOD: Okay."]), [
    ["de", "Das ist Rahdio, und wir hören es nicht."],
    ["en", "This is the radio."],
    ["de", "Okay."],
  ]);
  const english = script(["HOST: This was the night of the storm.", "HOST: Okay."]);
  assert.deepEqual(spoken(["HOST: Okay."], usualLanguage(english)), [["en", "Okay."]]); // read from its last line on
});

test("words are said as written down", () => {
  const say = pronunciation("Signal and Noise = Signal änd Neus\nNoise = Neus\n\nohne Zeichen\nC++ = Ce plus plus\nleer =");
  assert.equal(say("Bei signal and noise: Noise, Noisette, C++."), "Bei Signal änd Neus: Neus, Noisette, Ce plus plus.");
  assert.equal(pronunciation("")("Bleibt."), "Bleibt.");
});

test("a quote with its clip in the line below is not missing one", () => {
  const { quotes } = planRead([line(0, "quote", ["It was dark."]), line(9, "cue", [clip(10)]), line(12, "quote", ["Very dark."])], "");
  assert.deepEqual(quotes, [12]);
});
