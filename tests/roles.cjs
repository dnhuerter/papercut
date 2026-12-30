// Who speaks: the names in the margin, correcting them with one click, and scripts from Word and plain text.
// The rules themselves are in unit/roles.cjs.
const { ok, openApp, word, run } = require("./lib.cjs");

const text = (words, look = "") => `<w:r><w:rPr>${look}</w:rPr><w:t xml:space="preserve">${words}</w:t></w:r>`;
const paragraph = (runs, look = "") => `<w:p><w:pPr>${look}</w:pPr>${runs}</w:p>`;

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const settle = async () => {
    await p.waitForTimeout(60);
    await p.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    });
  };
  const write = async (html) => {
    await p.evaluate((c) => window.__stp.editor.commands.setContent(c), html);
    await settle();
  };
  const labels = () => p.locator("#roles .role").evaluateAll((all) => all.map((el) => el.querySelector("button").textContent));
  const expect = async (name, ...wanted) => {
    await settle();
    const found = await labels();
    ok(name, found.join() === wanted.join(), found.join() === wanted.join() ? "" : `wanted ${wanted}, found ${found}`);
  };
  const click = async (n, button = 0) => {
    await p.locator("#roles .role").nth(n).hover();
    await p.locator("#roles .role").nth(n).locator("button").nth(button).click();
    await settle();
  };

  // 1. the margin
  await p.click("#emptyNew");
  await write("<h2>Part 1</h2><p>MOD: Good evening.</p><p>O-Ton Jonas: It was dark.</p><p></p><p>[SFX: rain]</p><p>Good evening again.</p>");
  await expect("every line has its speaker", "Not spoken", "Host", "Quote", "Not spoken", "Quote");
  const beside = await p.evaluate(() => {
    const line = [...document.querySelectorAll(".prose p")][1].getBoundingClientRect();
    const label = document.querySelectorAll("#roles .role")[2].getBoundingClientRect();
    return Math.abs(line.top - label.top) < 8 && label.right < line.left;
  });
  ok("the speaker stands beside the line", beside);
  ok("the reason is in the tooltip", (await p.locator("#roles button").nth(1).getAttribute("title")).includes("Labelled “MOD”"));

  // 2. correcting
  await click(4);
  await expect("a click takes the next role", "Not spoken", "Host", "Quote", "Not spoken", "Not spoken");
  await click(4);
  await expect("and the next", "Not spoken", "Host", "Quote", "Not spoken", "Host");
  await p.waitForTimeout(1000);
  await p.reload();
  await p.waitForSelector("#roles .role");
  await expect("a correction is saved", "Not spoken", "Host", "Quote", "Not spoken", "Host");
  await p.evaluate(() => window.__stp.editor.commands.focus("start"));
  await p.keyboard.type("A ");
  await expect("a correction stays with its line", "Not spoken", "Host", "Quote", "Not spoken", "Host");

  await write("<p>MOD: Good evening.</p><p>Well, honestly, I mean, I was just, you know, really scared.</p><p>Another line.</p>");
  await expect("guesses have a question mark", "Host", "Quote?", "Host?");
  ok("no red count", !(await p.locator("#rolesOpen").count()));
  await p.click("#rolesBtn");
  ok(
    "all uncertain lines in script order",
    (await p.locator("#rolesMenu [data-pos] span").allTextContents()).join().endsWith("scared.,Another line."),
  );
  await p.locator("#rolesMenu [data-pos]").last().click();
  await settle();
  ok("selects the exact passage", await p.evaluate(() => window.getSelection().toString() === "Another line."));
  await p.click("#readMore");
  await p.click('[data-voice-id="m22"]');
  await expect("assign the flagged line directly", "Host", "Quote?", "Male voice");
  await p.keyboard.press("ControlOrMeta+z");
  await expect("undo the assignment", "Host", "Quote?", "Host?");
  await click(1);
  await click(2, 1);
  await expect("one click confirms, one click on the other role corrects", "Host", "Quote", "Quote");
  await p.keyboard.press("ControlOrMeta+z");
  await expect("undo brings the guess back", "Host", "Quote", "Host?");

  // 3. plain text is left alone, and the labels can be hidden
  await write("<p>The station was in the valley.</p><p>It was quiet there.</p>");
  await expect("nothing beside plain prose");
  await write("<p>MOD: Good evening.</p>");
  await p.click("#rolesBtn");
  ok("the button hides the speakers", !(await p.locator("#roles .role").first().isVisible()));
  await p.click("#rolesBtn");
  ok("and shows them again", await p.locator("#roles .role").first().isVisible());

  // 4. import
  const blue = '<w:color w:val="1F4E79"/>';
  const right = '<w:jc w:val="right"/>';
  await p.setInputFiles(
    "#importInput",
    await word(
      paragraph(text("Welcome to a new episode. Today we meet Jonas.")) +
        paragraph(text("Well, I was just really tired.", blue), right) +
        paragraph(text("The station was in the valley.")) +
        paragraph(text("It was dark.", blue), right),
    ),
  );
  await p.waitForFunction(() => window.__stp.editor.getText().includes("It was dark"));
  await expect("colour and side from Word tell them apart", "Host?", "Quote?", "Host?", "Quote?");
  const plain = "MOD: Good evening.\nThis is the news.\nOT: It was dark.\nMOD: Good night.";
  await p.setInputFiles("#importInput", { name: "plain.txt", mimeType: "text/plain", buffer: Buffer.from(plain) });
  await p.waitForFunction(() => window.__stp.editor.getText().includes("Good night"));
  await expect("labels below each other in plain text", "Host", "Quote", "Host");
  // 5. the recordings
  await p.keyboard.press("Control+j");
  await p.click(`tr[data-dir="${process.env.REC}"]`);
  await p.waitForSelector("#queueInfo");
  await write("<p>It was the most peaceful silence I have ever heard.</p><p>The station was in the valley.</p>");
  await p.waitForFunction(() => document.querySelector("#roles .role.quote:not(.guess)"));
  await expect("a line from a recording is a quote", "Quote", "Host?");
  const why = await p.locator("#roles button").first().getAttribute("title");
  ok("and says where it is", why.startsWith("Jonas says this in Interview_Jonas_Reed.wav at 00:00:"), why);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
