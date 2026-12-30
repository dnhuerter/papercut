// Actions that cross multiple parts of the editor and survive a reload.
const { ok, openApp, run } = require("./lib.cjs");
run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  await p.click("#emptyNew");
  await p.click("#newScript");
  await p.locator(".treeItem:not(.active) .name").first().dblclick();
  await p.waitForSelector(".name[contenteditable]");
  await p.keyboard.type("Episode 2");
  await p.keyboard.press("Enter");
  ok("script title follows a double click", (await p.textContent("#docTitle")) === "Episode 2");
  await p.evaluate(() => {
    const { editor } = window.__stp;
    editor.commands.setContent(`<p>The first sentence.</p><p>The second sentence.</p>${"<p>Some more text</p>".repeat(90)}`);
    editor.commands.setTextSelection({ from: 2, to: 29 });
  });
  await p.click("#readMore");
  await p.click('#readMenu [data-voice-id="f01"]');
  await p.waitForSelector('.role:has-text("Female voice")');
  ok(
    "two paragraphs, two visible assignments",
    (await p.locator('.role:has-text("Female voice"):visible').count()) === 2 && (await p.locator('[data-voice="f01"]').count()) === 2,
  );
  const requests = [];
  p.on("request", (r) => {
    if (r.url().endsWith("/api/voice")) requests.push(r.postDataJSON());
  });
  await p.evaluate(() => window.__stp.editor.commands.setTextSelection(11));
  await p.click("#readPlay");
  await p.waitForTimeout(400);
  await p.click("#readPlay");
  ok("AI starts mid-paragraph", requests[0]?.voice === "f01" && requests[0]?.text === "sentence.", JSON.stringify(requests.slice(0, 2)));
  await p.evaluate(() => window.__stp.editor.chain().focus().setTextSelection({ from: 23, to: 31 }).run());
  await p.click("#commentBtn");
  await p.fill(".commentCard textarea", "First");
  await p.keyboard.press("Enter");
  await p.click('[data-act="reply"]');
  await p.fill(".commentCard textarea", "Answer");
  await p.keyboard.press("Shift+Enter");
  await p.keyboard.type("More");
  await p.keyboard.press("Enter");
  await p.click("#commentBtn");
  ok("toggle hides comments", await p.isHidden("#comments"));
  await p.click("#commentBtn");
  await p.waitForTimeout(1000);
  await p.reload();
  await p.waitForSelector(".reply");
  ok(
    "thread, voices and title survive reload",
    (await p.textContent(".reply")) === "Answer\nMore" &&
      (await p.locator('[data-voice="f01"]').count()) === 2 &&
      (await p.textContent("#docTitle")) === "Episode 2",
  );
  const width = async () => (await p.locator("#page").boundingBox()).width;
  const original = await width();
  const zoom = async (deltaY) => {
    await p.dispatchEvent("#scroller", "wheel", { ctrlKey: true, deltaY, clientX: 700, clientY: 280 });
    await p.waitForTimeout(300);
  };
  await zoom(-30);
  ok("pinch grows script only", (await width()) > original);
  await zoom(30);
  ok("pinch returns to original size", Math.abs((await width()) - original) < 1);
  const y = async (s) => (await p.locator(s).first().boundingBox()).y;
  ok("card follows its anchor", Math.abs((await y(".commentAnchor")) - (await y(".commentCard"))) < 3);
  await p.evaluate(() => (document.querySelector("#scroller").scrollTop = 1600));
  ok("comment scrolls away with page", (await y(".commentCard")) < 0);
  ok("scroll area reaches right edge", await p.evaluate(() => document.querySelector("#scroller").getBoundingClientRect().right === innerWidth));
  await p.click("#recordingsBtn");
  await p.click("tr[data-dir]");
  await p.click("#pinBtn");
  await p.waitForSelector("#pinBtn.on");
  await p.click(".crumb.start");
  await p.dblclick(".projectName");
  await p.waitForSelector(".projectName[contenteditable]");
  await p.keyboard.type("Studio");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(1000);
  await p.reload();
  await p.waitForSelector(".projectName");
  ok(
    "project renamed, folder unchanged",
    (await p.textContent(".projectName")) === "Studio" && (await p.getAttribute(".projRow", "data-dir")) === process.env.REC,
  );
  ok("no page errors", !errors.length, errors.join(" | "));
});
