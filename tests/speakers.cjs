// Speaker names: recognised when a recording is opened, corrected, and see it in the transcript and in clips.
// Run it with `npm run test:e2e speakers.cjs`. Finding the voices themselves needs the Whisper
// environment and is tested in test_speakers.py; here the transcript already tells them apart.
const fs = require("node:fs");
const { ok, openApp, clips, run } = require("./lib.cjs");
const INTERVIEW = `${process.env.REC}/Interviews/Interview_Jonas_Reed`;

/** The demo transcript with numbers instead of names. */
function forgetNames() {
  const transcript = JSON.parse(fs.readFileSync(`${INTERVIEW}.json`, "utf8"));
  for (const s of transcript.segments) s.speaker = { Maya: "SPEAKER_00", Jonas: "SPEAKER_01" }[s.speaker];
  fs.writeFileSync(`${INTERVIEW}.json`, JSON.stringify(transcript));
}

run(async () => {
  forgetNames();
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const names = () => p.locator("#transcript .spk").allTextContents();
  const waitForNames = (first, second) =>
    p.waitForFunction(
      ([a, b]) => {
        const labels = document.querySelectorAll("#transcript .spk");
        return labels[0]?.textContent === a && labels[1]?.textContent === b;
      },
      [first, second],
    );
  const rename = async (from, to, key = "Enter") => {
    await p.locator("#transcript .spk", { hasText: from }).first().click();
    await p.locator(".spkInput").fill(to);
    await p.keyboard.press(key);
  };

  // the file name gives away the guest, but nothing names the host yet
  await p.click("#emptyNew");
  await p.keyboard.type("Episode 1");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".prose.ProseMirror-focused");
  const openInterview = () => p.click(`tr[data-file="${INTERVIEW}.wav"]`);
  await p.keyboard.press("Control+j");
  await p.click(`tr[data-dir="${process.env.REC}"]`);
  await p.click(`tr[data-dir$="/Interviews"]`);
  await openInterview();
  await waitForNames("Speaker 1", "Jonas Reed");
  ok("no speaker labels over the wave", (await p.locator("#overview .spk, #ovLegend").count()) === 0);
  ok("names are recognised without being asked", !(await p.locator("#speakersBtn").count()));
  ok("the reason is in the tooltip", /Jonas/.test(await p.locator("#transcript .spk").nth(1).getAttribute("title")));
  const insert = async (first, last) => {
    await p.evaluate(
      ([a, b]) => {
        const word = (i) => document.querySelector(`#transcript [data-i="${i}"]`).firstChild;
        document.getSelection().setBaseAndExtent(word(a), 0, word(b), word(b).length);
      },
      [first, last],
    );
    await p.click("#insertBtn");
    await p.waitForSelector(".prose.ProseMirror-focused");
  };
  await insert(13, 16);
  await insert(0, 3);
  const speakersOfClips = async () => (await clips(p)).map((c) => c.speaker).join();
  ok("a clip of someone unnamed starts with the number", (await speakersOfClips()) === "Jonas Reed,SPEAKER_00", await speakersOfClips());

  // now the script names the host
  await p.keyboard.press("Enter");
  await p.keyboard.type("HOST (MAYA): Welcome. ");
  await p.waitForTimeout(1200); // the service reads the script from disk
  await p.click(".crumb >> text=Interviews");
  await openInterview();
  await waitForNames("Maya", "Jonas Reed");
  ok("the next time it is opened, the script's name is found", (await names()).slice(0, 2).join() === "Maya,Jonas Reed", (await names()).join());
  ok("clip gets the name", (await speakersOfClips()) === "Jonas Reed,Maya", await speakersOfClips());
  ok("clip shows the name", (await p.locator(".audioParagraphLabel").nth(1).getAttribute("data-label")).startsWith("Maya"));

  // correct, while another script is open
  await p.click("#newScript");
  await rename("Jonas Reed", "Nobody", "Escape");
  ok("Escape changes nothing", (await names()).slice(0, 2).join() === "Maya,Jonas Reed" && !(await p.locator(".spkInput").count()));
  await rename("Jonas Reed", "Jonas <R.>");
  await waitForNames("Maya", "Jonas <R.>");
  ok("a correction counts everywhere in the recording", !(await names()).includes("Jonas Reed"), (await names()).join());
  await p.locator(".treeItem", { hasText: "Episode 1" }).click();
  ok("clip in the other script follows", (await clips(p))[0].speaker === "Jonas <R.>", (await clips(p))[0].speaker);
  await p.waitForTimeout(1200);
  await p.reload();
  await waitForNames("Maya", "Jonas <R.>");
  ok("correction persists", (await clips(p))[0].speaker === "Jonas <R.>");
  await rename("Jonas <R.>", "");
  await waitForNames("Maya", "Jonas Reed");
  ok("an empty name brings the recognised one back", (await clips(p))[0].speaker === "Jonas Reed");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  // The minimum level filters this recording only. Even a completely hidden transcript can be restored.
  const before = await p.textContent("#wordCount");
  const level = p.locator("#minLevel");
  const choose = async (value) => {
    const done = p.waitForResponse((r) => r.url().endsWith("/api/level") && r.request().method() === "PUT");
    await level.selectOption(value);
    ok("level setting accepted", (await done).ok());
    await p.waitForSelector("#minLevel:enabled");
  };
  await choose("-12");
  ok("quiet passages excluded from the count", (await p.textContent("#wordCount")).includes("hidden"));
  await p.reload();
  await p.waitForSelector("#minLevel");
  ok("minimum level survives reopening", (await level.inputValue()) === "-12");
  await choose("");
  await waitForNames("Maya", "Jonas Reed");
  ok("Off restores the full transcript", (await p.textContent("#wordCount")) === before);
  ok("filter leaves existing clips alone", (await speakersOfClips()) === "Jonas Reed,Maya");

  // when it fails, a quiet note, and no second try on every opening
  let asked = 0;
  await p.route("**/api/speakers", (r) => r.fulfill({ status: 500, json: { error: "No module" } }) && asked++);
  await p.route("**/api/health", async (r) => r.fulfill({ json: { ...(await (await r.fetch()).json()), whisper: true } }));
  await p.route("**/api/recording?*", async (r) => {
    const recording = await (await r.fetch()).json();
    for (const w of recording.transcript.words) w[3] = null;
    await r.fulfill({ json: recording });
  });
  await p.reload();
  const note = p.locator("#speakerFacts [title='No module']");
  await note.waitFor();
  await p.click(".crumb >> text=Interviews");
  await openInterview();
  await note.waitFor();
  ok("a failure is a note at the top", (await note.textContent()) === "Speakers not recognised" && asked === 1, String(asked));
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
