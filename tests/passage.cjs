// Selected words of a clip and Space: exactly these words play, and the script stays where it is.
const path = require("node:path");
const { ok, openApp, run } = require("./lib.cjs");
const SCRIPT = path.resolve(__dirname, "../examples/demo/signal-and-noise-ep1.md");
const INTERVIEW = `${process.env.REC}/Interviews/Interview_Jonas_Reed.wav`;

/** Where the browser keeps the keyboard while the words are selected. It differs between browsers. */
const FOCUS = {
  clip: () => {},
  page: () => document.activeElement.blur(),
  editor: () => {
    const { anchorNode, anchorOffset, focusNode, focusOffset } = getSelection();
    window.__stp.editor.view.dom.focus({ preventScroll: true });
    getSelection().setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
  },
};

/** The whole interview as one clip at the end of the script, and the cursor at its start. */
const insertInterview = (page) =>
  page.evaluate(async (source) => {
    const { editor } = window.__stp;
    const attrs = { source, name: "x", start: 0, end: 60, text: "", speaker: null, segments: null, meta: { id: "long" } };
    const found = await fetch(`/api/recording?path=${encodeURIComponent(source)}`).then((r) => r.json());
    const words = found.transcript.words;
    attrs.end = words.at(-1)[2];
    attrs.text = words.map(([word]) => word.trim()).join(" ");
    editor
      .chain()
      .insertContentAt(editor.state.doc.content.size, { type: "paragraph", content: [{ type: "clip", attrs }] })
      .setTextSelection(1)
      .run();
  }, INTERVIEW);

run(async () => {
  const { page: p, errors } = await openApp();
  await p.setInputFiles("#importInput", SCRIPT);
  await p.waitForSelector(".prose .audioPill");
  await insertInterview(p);
  const words = p.locator('.audioPill[data-block="long"] .inlineWord');
  await words.nth(40).waitFor();

  const select = async (first, last) => {
    await words.nth(last).evaluate((word) => word.scrollIntoView({ block: "center" }));
    const [a, z] = [await words.nth(first).boundingBox(), await words.nth(last).boundingBox()];
    await p.mouse.move(a.x + 1, a.y + a.height / 2);
    await p.mouse.down();
    await p.mouse.move(z.x + z.width / 2, z.y + z.height / 2, { steps: 5 }); // half of the last word
    await p.mouse.up();
  };
  const place = () => p.evaluate(() => [document.querySelector("#scroller").scrollTop, JSON.stringify(window.__stp.editor.getJSON())].join());
  const listen = () =>
    p.evaluate(() => {
      window.__heard = new Set();
      clearInterval(window.__watch);
      window.__watch = setInterval(() => {
        for (const word of document.querySelectorAll(".wordPlaying")) window.__heard.add(word.textContent);
      }, 10);
    });
  const heard = () => p.evaluate(() => [...window.__heard].join(" "));
  const playing = () => p.locator(".audioPill.playing").count();

  const passage = (await words.allTextContents()).slice(38, 41).join(" ");
  for (const [name, focus] of Object.entries(FOCUS)) {
    await select(38, 40);
    await p.evaluate(focus);
    await listen();
    const was = await place();
    await p.keyboard.press("Space");
    await p.waitForTimeout(2500); // longer than the three words
    ok(
      `Space plays exactly the selected words (keyboard: ${name})`,
      (await heard()) === passage && !(await playing()),
      `${await heard()} / ${passage}`,
    );
    ok(`it neither scrolls nor types (keyboard: ${name})`, (await place()) === was);
    await p.evaluate(() => getSelection().removeAllRanges());
  }

  await select(20, 40);
  await p.keyboard.press("Space");
  await p.waitForSelector(".wordPlaying");
  await p.waitForTimeout(400);
  await p.keyboard.press("Space");
  ok("the next Space stops", !(await playing()));
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
