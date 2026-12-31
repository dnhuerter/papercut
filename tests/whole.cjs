// A whole transcript in the script: ⌘A takes all of it, and every paragraph becomes a clip of its own.
const fs = require("node:fs");
const { ok, openApp, clips, cursorAt, run } = require("./lib.cjs");
const LONG = `${process.env.REC}/Long.wav`;
const WORDS = 3000; // about 24 minutes, more than the panel has on the page at once

/** The words of a made-up transcript for a recording. */
function transcript() {
  const words = Array.from({ length: WORDS }, (_, i) => {
    const text = ["night", "radio", "harbour", "again"][(i * 7) % 4];
    return { word: ` ${text}${i % 12 === 11 ? "." : ""}`, start: i * 0.48, end: i * 0.48 + 0.4 };
  });
  return JSON.stringify({ language: "en", segments: [{ start: 0, end: WORDS * 0.48, text: "", speaker: "SPEAKER_00", words }] });
}

run(async () => {
  fs.copyFileSync(`${process.env.REC}/Gong.wav`, LONG);
  fs.writeFileSync(LONG.replace(".wav", ".json"), transcript());
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const selected = () => p.textContent("#selInfo");
  const button = p.locator("#insertBtn");
  const lines = () => p.evaluate(() => window.__stp.editor.getJSON().content.map((line) => (line.content ?? []).map((n) => n.text ?? n.type)));
  const saidIn = (all) => all.reduce((n, clip) => n + clip.text.split(" ").length, 0);
  const empty = async (content = "") => {
    await p.evaluate((c) => window.__stp.editor.commands.setContent(c), content);
    await cursorAt(p, "end");
    await p.waitForTimeout(100); // the editor takes the selection once more in the next frame
  };

  await p.click("#emptyNew");
  await p.click("#recordingsBtn");
  await p.click(`tr[data-dir="${process.env.REC}"]`);
  await p.click(`tr[data-file="${LONG}"]`);
  await p.waitForSelector("#transcript [data-i]");
  const paragraphs = Math.ceil(WORDS / 96); // a paragraph ends with the sentence after 90 words

  // 1. ⌘A
  await p.locator("#transcript [data-i='3']").click();
  await p.keyboard.press("ControlOrMeta+a");
  await p.waitForFunction(() => document.querySelector("#selInfo").textContent);
  ok("⌘A selects all words of the transcript", (await selected()).startsWith(`${WORDS} words`), await selected());
  const outside = await p.evaluate(() => document.getSelection().containsNode(document.querySelector("#editor"), true));
  ok("and nothing else on the screen", !outside);
  await button.click();
  let all = await clips(p);
  ok("every paragraph becomes a clip", all.length === paragraphs, `${all.length} of ${paragraphs}`);
  ok("no word is missing", saidIn(all) === WORDS, `${saidIn(all)} words`);
  ok(
    "each in a line of its own",
    (await lines()).every((line) => line.join() === "clip, "),
    JSON.stringify((await lines()).slice(0, 2)),
  );
  await p.waitForTimeout(300);
  ok("they stand on pages", (await p.locator(".sheet").count()) > 5, `${await p.locator(".sheet").count()} pages`);
  ok("a page is not longer than A4", await p.evaluate(() => [...document.querySelectorAll(".sheet")].every((s) => s.offsetHeight === 1122)));
  await p.evaluate(() => window.__stp.editor.commands.undo());
  ok("one undo takes all of them out", (await clips(p)).length === 0);

  // 2. the button without a selection
  await empty("<p>Before</p>");
  ok("without a selection the button offers everything", (await button.textContent()) === "Insert whole transcript");
  await button.dblclick();
  all = await clips(p);
  ok("it inserts everything, once", saidIn(all) === WORDS, `${saidIn(all)} words`);
  ok("below the line of the cursor", (await lines())[0].join() === "Before");

  // 3. some words
  const select = (from, to) =>
    p.evaluate(
      ([from, to]) => {
        const at = (i) => document.querySelector(`#transcript [data-i="${i}"]`).firstChild;
        document.getSelection().setBaseAndExtent(at(from), 0, at(to), 3);
      },
      [from, to],
    );
  await empty("<p>Before</p>");
  await select(2, 6);
  await p.waitForFunction(() => document.querySelector("#insertBtn").textContent === "Insert into script");
  await button.dblclick();
  ok(
    "words of one paragraph stay in the line, a double click changes nothing",
    (await lines()).join("|") === "Before,clip, ",
    JSON.stringify(await lines()),
  );
  await empty("<p>BeforeAfter</p>");
  await p.evaluate(() => window.__stp.editor.commands.setTextSelection(7));
  await p.waitForTimeout(100);
  await select(90, 100);
  await p.waitForFunction(() => document.querySelector("#insertBtn").textContent === "Insert into script");
  await button.click();
  ok(
    "a selection over two paragraphs gives two clips between the text",
    (await lines()).join("|") === "Before|clip, |clip, |After",
    JSON.stringify(await lines()),
  );

  // 4. dragging
  await empty("");
  await select(90, 100);
  await p.waitForFunction(() => document.querySelector("#insertBtn").textContent === "Insert into script");
  const from = await p.locator("#transcript [data-i='92']").boundingBox();
  const to = await p.locator(".prose p").first().boundingBox();
  await p.mouse.move(from.x + 5, from.y + 5);
  await p.mouse.down();
  await p.waitForSelector(".audioDragOverlay", { state: "attached" });
  await p.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 5 });
  await p.waitForFunction(() => document.querySelector(".audioDropCaret").style.display === "block");
  await p.mouse.up();
  ok("dragging does the same", (await lines()).join("|") === "clip, |clip, ", JSON.stringify(await lines()));

  // 5. ⌘A elsewhere
  await cursorAt(p, "end");
  await p.keyboard.press("ControlOrMeta+a");
  await p.waitForTimeout(100);
  ok("in the script ⌘A still takes the script", !(await selected()), await selected());
  ok("no errors in the page", errors.length === 0, errors.join(" | "));
});
