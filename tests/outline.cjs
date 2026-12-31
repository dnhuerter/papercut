// The contents beside the page: apart from the scripts, the chapter in view, clicks, and little room.
const { ok, openApp, run } = require("./lib.cjs");

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const settle = () => p.waitForTimeout(150);
  const list = p.locator("#outline");
  const current = () => p.locator("#outline [aria-current]").allTextContents().then(String);
  const isNarrow = () => p.locator("#contents.narrow").count().then(Boolean);
  const scrollTo = async (top) => {
    await p.evaluate((top) => (document.querySelector("#scroller").scrollTop = top), top);
    await settle();
  };
  /** How far a heading of the script is below the top of the column. */
  const depth = (text) =>
    p.evaluate((text) => {
      const heading = [...document.querySelectorAll(".prose h2")].find((h) => h.textContent === text);
      return heading.getBoundingClientRect().bottom - document.querySelector("#scroller").getBoundingClientRect().top;
    }, text);

  await p.click("#emptyNew");
  const lines = "<p>Line</p>".repeat(25);
  await p.evaluate(
    (html) => window.__stp.editor.commands.setContent(html),
    `<h2>One</h2>${lines}<h2>Two</h2>${lines}<h2>Three</h2>${lines}<h2>Four</h2><p>End</p>`,
  );
  await settle();

  const [box, page, side] = await Promise.all(["#outline", "#page", "#sidebar"].map((id) => p.locator(id).boundingBox()));
  ok("the contents stand between the scripts and the page", box.x >= side.x + side.width && box.x + box.width < page.x);
  ok("nothing of them is left in the list of scripts", (await p.locator("#sidebar #outline").count()) === 0);
  ok("at the top the first chapter is bright", (await current()) === "One", await current());

  await scrollTo((await p.evaluate(() => document.querySelector("#scroller").scrollTop)) + (await depth("Two")) - 60);
  ok("scrolling moves on to the next chapter", (await current()) === "Two", await current());
  ok("the list stays in view", Math.abs((await list.boundingBox()).y - box.y) < 1);
  await scrollTo(1e6);
  ok("at the end the last chapter is bright", (await current()) === "Four", await current());

  await scrollTo(0);
  await p.click("#outline li:nth-child(3) button");
  await p.waitForTimeout(900);
  const at = await depth("Three");
  ok("a click brings the chapter to the top", at > 60 && at < 140, String(at));
  ok("and puts the cursor there", await p.evaluate(() => window.__stp.editor.state.selection.$from.parent.textContent === "Three"));
  ok("and marks it", (await current()) === "Three", await current());

  await p.setViewportSize({ width: 1150, height: 900 });
  await p.mouse.move(800, 500);
  await settle();
  ok("without room only short lines stay", (await isNarrow()) && (await list.boundingBox()).width < 30);
  const marks = await list.boundingBox();
  await p.mouse.move(marks.x + 8, marks.y + 10);
  await settle();
  ok("pointing at them brings the titles back", (await list.boundingBox()).width > 200);
  await p.click("#outline li:nth-child(2) button");
  await p.waitForTimeout(900);
  ok("a click there works, too", (await current()) === "Two" && (await depth("Two")) < 140);
  await p.mouse.move(800, 500);
  await settle();
  ok("and they shrink again", (await list.boundingBox()).width < 30);

  await p.setViewportSize({ width: 1600, height: 1000 });
  await settle();
  ok("with room the titles are back", !(await isNarrow()));
  await p.click("#recordingsBtn");
  await p.waitForTimeout(500);
  ok("beside the recordings they are short lines", await isNarrow());
  const beside = await list.boundingBox();
  await p.mouse.move(beside.x + 8, beside.y + 10);
  await p.click("#outline li:nth-child(1) button");
  await settle();
  ok("a click on them leaves the recordings open", await p.evaluate(() => document.body.classList.contains("srcOpen")));

  await p.evaluate(() => window.__stp.editor.commands.setContent("<p>No headings</p>"));
  await settle();
  ok("no headings, no contents", !(await p.locator("#contents").isVisible()));
  await p.evaluate(() => window.__stp.editor.commands.setContent("<h2>&lt;img src=x&gt;</h2>"));
  await settle();
  ok("titles are shown as text", (await p.locator("#outline img").count()) === 0 && (await current()) === "<img src=x>");
  ok("no errors on the page", !errors.length, errors.join(" | "));
});
