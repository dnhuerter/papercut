// Speaker names: recognise them, correct one, and see it in the transcript and in clips.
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
  const legend = () => p.locator("#ovLegend").textContent();
  const legendShows = (text) => p.waitForFunction((t) => document.querySelector("#ovLegend")?.textContent === t, text);
  const rename = async (from, to, key = "Enter") => {
    await p.locator("#transcript .spk", { hasText: from }).first().click();
    await p.locator(".spkInput").fill(to);
    await p.keyboard.press(key);
  };

  // a script with a host and a clip of the guest
  await p.click("#emptyNew");
  await p.keyboard.type("Episode 1");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".prose.ProseMirror-focused");
  await p.keyboard.type("HOST (MAYA): Welcome. ");
  await p.keyboard.press("Control+j");
  await p.click(`tr[data-dir="${process.env.REC}"]`);
  await p.click(`tr[data-dir$="/Interviews"]`);
  await p.click(`tr[data-file="${INTERVIEW}.wav"]`);
  await p.waitForSelector("#transcript .spk");
  ok("speakers start as numbers", (await legend()) === "Speaker 1Speaker 2", await legend());
  await p.evaluate(() => {
    const word = (i) => document.querySelector(`#transcript [data-i="${i}"]`).firstChild;
    document.getSelection().setBaseAndExtent(word(13), 0, word(16), 5);
  });
  await p.click("#insertBtn");
  ok("clip starts with the number", (await clips(p))[0].speaker === "SPEAKER_01", (await clips(p))[0].speaker);
  await p.waitForTimeout(1200); // the service reads the script from disk

  // recognise
  await p.click("#speakersBtn");
  await legendShows("MayaJonas Reed");
  // the transcript is drawn right after the legend
  await p.waitForFunction(() => document.querySelector("#transcript .spk")?.textContent === "Maya").catch(() => {});
  ok("names from the script and the file name", (await names()).slice(0, 2).join() === "Maya,Jonas Reed", (await names()).join());
  ok("the reason is in the tooltip", /Jonas/.test(await p.locator("#transcript .spk").nth(1).getAttribute("title")));
  ok("nothing left to recognise", !(await p.locator("#speakersBtn").count()));
  ok("clip gets the name", (await clips(p))[0].speaker === "Jonas Reed", (await clips(p))[0].speaker);
  ok("clip shows the name", (await p.locator(".audioParagraphLabel").first().getAttribute("data-label")).startsWith("Jonas Reed"));

  // correct, while another script is open
  await p.click("#newScript");
  await rename("Jonas Reed", "Nobody", "Escape");
  ok("Escape changes nothing", (await legend()) === "MayaJonas Reed" && !(await p.locator(".spkInput").count()));
  await rename("Jonas Reed", "Jonas <R.>");
  await legendShows("MayaJonas <R.>");
  ok("a correction counts everywhere in the recording", !(await names()).includes("Jonas Reed"), (await names()).join());
  await p.locator(".treeItem", { hasText: "Episode 1" }).click();
  ok("clip in the other script follows", (await clips(p))[0].speaker === "Jonas <R.>", (await clips(p))[0].speaker);
  await p.waitForTimeout(1200);
  await p.reload();
  await legendShows("MayaJonas <R.>");
  ok("correction persists", (await clips(p))[0].speaker === "Jonas <R.>");
  await rename("Jonas <R.>", "");
  await legendShows("MayaJonas Reed");
  ok("an empty name brings the recognised one back", (await clips(p))[0].speaker === "Jonas Reed");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
