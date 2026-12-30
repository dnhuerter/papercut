// A folder of recordings is moved: clips, markers and corrected names stay with their recording.
// Run it with `npm run test:e2e moved.cjs`.
const fs = require("node:fs");
const path = require("node:path");
const { ok, openApp, clips, run } = require("./lib.cjs");
const { REC } = process.env;
const FIRST = `${REC}/Interviews`;
const SECOND = `${REC}/Season 1/Talks`;
const THIRD = `${REC}/Season 2/Talks`;
const DEMO = path.resolve(__dirname, "../examples/demo/signal-and-noise-ep1.md");
const SCRIPT = fs.readFileSync(DEMO, "utf8").replaceAll("examples/demo/audio", FIRST);

function move(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
}

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const script = (name) => p.setInputFiles("#importInput", { name, mimeType: "text/markdown", buffer: Buffer.from(SCRIPT) });
  const openInterview = async (...folders) => {
    for (const folder of folders) await p.click(`tr[data-dir="${folder}"]`);
    await p.click(`tr[data-file="${folders.at(-1)}/Interview_Jonas_Reed.wav"]`);
    await p.waitForSelector("#transcript [data-i]");
  };
  const allIn = async (folder) => {
    const found = await clips(p);
    return found.length > 0 && found.every((c) => path.dirname(c.source) === folder);
  };
  const untilIn = (folder) =>
    p.waitForFunction((place) => {
      const sources = [];
      window.__stp.editor.state.doc.descendants((n) => {
        if (n.type.name === "clip") sources.push(n.attrs.source);
      });
      return sources.length && sources.every((s) => s.startsWith(`${place}/`));
    }, folder);

  await script("one.md");
  await p.waitForSelector(".prose .audioPill .inlineWord");
  const firstScript = await p.getAttribute(".treeItem.active", "data-script");
  await script("two.md"); // a second script with the same clips, which stays closed later
  await p.waitForFunction(
    (id) => document.querySelector(".treeItem.active")?.dataset.script !== id && document.querySelectorAll(".treeItem").length === 2,
    firstScript,
  );
  await p.waitForSelector(".prose .audioPill .inlineWord");
  const before = (await clips(p)).map(({ source, ...rest }) => JSON.stringify(rest)).join();
  await p.click("#recordingsBtn");
  await openInterview(REC, FIRST);
  await p.click("#markBtn");
  await p.locator("#transcript .spk", { hasText: "Jonas" }).first().click();
  await p.locator(".spkInput").fill("Jonas R.");
  await p.keyboard.press("Enter");
  await p.locator("#transcript .spk", { hasText: "Jonas R." }).first().waitFor();
  await p.click(".crumb >> text=Interviews");
  await p.waitForTimeout(800); // saved

  // moved while the app is closed
  move(FIRST, SECOND);
  await p.reload();
  await untilIn(SECOND);
  ok("clips point to the new place", await allIn(SECOND));
  await p.waitForSelector(".prose .audioPill .inlineWord");
  ok("and show their words from there", true);
  const after = (await clips(p)).map(({ source, ...rest }) => JSON.stringify(rest)).join();
  ok("times, text and cuts stay as they were", after.replaceAll("Jonas R.", "Jonas") === before.replaceAll("Jonas R.", "Jonas"));
  await p.waitForTimeout(800);
  const { scripts } = JSON.parse(await p.evaluate(() => fetch("/api/state").then((r) => r.text())));
  ok("also in the script that is closed, and saved", scripts.length === 2 && !JSON.stringify(scripts).includes(`${FIRST}/`));

  await p.locator("#srcBody #backBtn").click();
  await openInterview(REC, `${REC}/Season 1`, SECOND);
  ok("the marker came along", (await p.locator("#markers li").count()) === 1);
  ok("the corrected name came along", (await p.locator("#transcript .spk", { hasText: "Jonas R." }).count()) > 0);
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/moved.png` });

  // moved while the app is open
  await p.click(".crumb >> text=Talks");
  await p.waitForSelector(`tr[data-file^="${SECOND}/"]`);
  const written = () => p.evaluate(() => window.__stp.editor.getText().startsWith("Typed before "));
  await p.evaluate(() => window.__stp.editor.commands.insertContentAt(1, "Typed before "));
  move(SECOND, THIRD);
  await p.click(`.crumb >> text=${path.basename(REC)}`);
  await untilIn(THIRD);
  ok("opening a folder finds what was moved meanwhile", await allIn(THIRD));
  const typed = await written();
  await p.evaluate(() => window.__stp.editor.commands.undo());
  ok("undo takes back the last edit, not the new place", typed && !(await written()) && (await allIn(THIRD)));
  ok("no errors in the page", errors.length === 0, errors.join(" | "));
});
