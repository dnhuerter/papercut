// Quotes that were said in the open folder get their clip without a click or a question.
// Which place is the best one is checked in test_nearby.py. Run: npm run test:e2e nearby.cjs
const fs = require("node:fs");
const path = require("node:path");
const { ok, openApp, clips, run } = require("./lib.cjs");
const CONFIG = path.join(path.dirname(process.env.REC), "data", "config.json");

const SCRIPT = `
  <p>MOD: Good evening, everyone.</p>
  <p>O-Ton Jonas: I walked up to the roof with a torch, and the whole valley was dark.</p>
  <p>MOD: What happened before that?</p>
  <p>O-Ton Jonas: At two in the morning the whole transmitter just stopped, and there was no alarm at all.</p>
  <p>MOD: And in the valley?</p>
  <p>O-Ton Mira: These words were never said by anyone in here.</p>
  <p>MOD: Good night.</p>`;

run(async () => {
  fs.writeFileSync(CONFIG, JSON.stringify({ ...JSON.parse(fs.readFileSync(CONFIG)), whisperPython: path.join(__dirname, "whisper_stand_in.py") }));
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(15000);
  const write = (html) => p.evaluate((c) => window.__stp.editor.commands.setContent(c), html);
  const untilClips = (n) => p.waitForFunction((n) => document.querySelectorAll(".prose .audioPill").length === n, n);
  const kinds = () => p.locator("#rolesMenu [data-pos] small").allTextContents();
  const wait = () => p.waitForTimeout(2500);

  await p.click("#emptyNew");
  await write(SCRIPT);
  await wait();
  ok("without an open folder nothing happens", (await clips(p)).length === 0);

  await p.click("#recordingsBtn");
  await p.click(`tr[data-dir="${process.env.REC}"]`);
  await untilClips(2);
  const [first, second] = await clips(p);
  ok("the clips stand below their quotes, and the text stays", first.text.includes("torch") && second.text.includes("transmitter"));
  ok("only the one with other words is marked", !first.meta.check && !!second.meta.check && (await p.locator(".question:visible").count()) === 1);
  const said = await p.textContent("#toast");
  ok("one message for all", /Inserted 2 quotes from your recordings · 1 to check · 1 recording without/.test(said), said);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  await p.click("#rolesBtn");
  const list = await kinds();
  ok(
    "the list has the one to check and the one that is missing",
    /^Check clip · The words differ/.test(list[0]) && list[1] === "Missing clip" && list.length === 2,
    list.join(),
  );
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace(".png", "-list.png") });
  await p.click("#rolesMenu [data-pos]");
  ok("a click leads to the clip", await p.evaluate((pos) => window.__stp.editor.state.selection.from === pos, second.pos));
  await p.click(".question:visible");
  ok("a click on the question mark confirms it", !(await clips(p))[1].meta.check && !(await p.locator(".question:visible").count()));

  // undo, and look again
  await p.evaluate(() => window.__stp.editor.commands.undo());
  await p.evaluate(() => window.__stp.editor.commands.undo());
  await wait();
  ok("undo takes all clips away, and they stay away", (await clips(p)).length === 0);
  await p.click("#rolesBtn");
  await p.click("#placeAgain");
  await untilClips(2);
  ok("the list brings them back", true);

  // typed by hand: nothing happens before the line is finished
  await p.evaluate(() => window.__stp.editor.chain().focus("end").run());
  await p.waitForFunction(() => window.__stp.editor.view.hasFocus()); // a moment later, the keys would go elsewhere
  await p.keyboard.press("Enter");
  await p.keyboard.type("O-Ton Jonas: It was the most peaceful silence I have ever heard.");
  await wait();
  ok("a line that is being written waits", (await clips(p)).length === 2);
  await p.keyboard.press("Enter");
  await p.keyboard.type("MOD: Thank you.");
  await untilClips(3);
  await p.keyboard.type(" Bye.");
  const text = await p.evaluate(() => window.__stp.editor.state.selection.$from.parent.textContent);
  ok("and writing goes on where it was", text === "MOD: Thank you. Bye.", text);

  await p.click("#rolesBtn");
  await p.click("#transcribeRest");
  await p.waitForFunction(() => /3 of 3 transcribed/.test(document.querySelector("#queueInfo")?.textContent || ""), null, { timeout: 30000 });
  ok("the list transcribes the other recordings", true);
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
