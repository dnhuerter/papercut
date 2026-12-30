// Writing on pages: where pages end on screen and in print, page breaks by hand, Tab and lists,
// the keys across a page break, and page breaks from Word.
const fs = require("node:fs");
const JSZip = require("jszip");
const { ok, openApp, run } = require("./lib.cjs");
const SOURCE = `${process.env.REC}/Interviews/Interview_Jonas_Reed.wav`;

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  /** Waits until the pages are drawn: a change is noticed in one frame and laid out in the next, however long they take. */
  const settle = async () => {
    await p.waitForTimeout(60);
    await p.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    });
  };
  const resize = async (width) => {
    await p.setViewportSize({ width, height: 1000 });
    await p.waitForFunction((w) => window.innerWidth === w, width);
    await settle();
  };
  const press = async (...keys) => {
    for (const key of keys) {
      await p.keyboard.press(key);
      await settle();
    }
  };
  const write = async (content) => {
    await p.evaluate((c) => window.__stp.editor.commands.setContent(c), typeof content === "string" ? content : { type: "doc", content });
    await settle();
  };
  const cursor = async (from, to = from) => {
    await p.evaluate(([from, to]) => window.__stp.editor.chain().focus().setTextSelection({ from, to }).run(), [from, to]);
    await settle();
  };
  const position = () => p.evaluate(() => window.__stp.editor.state.selection.head);
  const size = () => p.evaluate(() => window.__stp.editor.state.doc.content.size);
  const html = () => p.evaluate(() => window.__stp.editor.getHTML().replace(/ style="break-before: page;"/g, " break"));
  const expect = async (name, wanted) => {
    const found = await html();
    ok(name, found === wanted, found === wanted ? "" : `wanted ${wanted}, found ${found}`);
  };
  const pages = () => p.locator(".sheet").count();
  const pdfPages = async () => (await p.pdf({ preferCSSPageSize: true })).toString("latin1").match(/\/Type\s*\/Page\b/g).length;
  /** The position of the first letter on page 2. */
  const secondPage = () =>
    p.evaluate(() => {
      const { view } = window.__stp.editor;
      return view.posAtDOM(document.querySelector(".pageSpace").firstChild, 0);
    });
  /** Text and clips that are not completely inside the margins of a page. */
  const outside = () =>
    p.evaluate(() => {
      const sheets = [...document.querySelectorAll(".sheet")].map((s) => s.getBoundingClientRect());
      const fits = (r) => sheets.some((s) => r.top > s.top + 84 && r.bottom < s.bottom - 92);
      const boxes = [...document.querySelectorAll(".audioPill")].map((clip) => clip.getBoundingClientRect());
      const texts = document.createTreeWalker(document.querySelector(".prose"), NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        if (texts.currentNode.parentElement.closest(".audioPill")) continue;
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        boxes.push(...range.getClientRects());
      }
      return boxes.filter((box) => !fits(box)).length;
    });

  const words = (n) => Array.from({ length: n }, (_, i) => ["night", "radio", "harbour", "a"][(i * 7) % 4]).join(" ");
  const text = (n, marks) => ({ type: "text", text: `${words(n)} `, marks });
  const paragraph = (...content) => ({ type: "paragraph", content });
  const clip = (text) => ({ type: "clip", attrs: { source: SOURCE, name: "x", start: 6.647, end: 8.045, text, meta: { id: text } } });

  // 1. a long script with everything in it
  await p.click("#emptyNew");
  const long = Array.from({ length: 12 }, (_, i) => [
    { type: "heading", attrs: { level: 2 + (i % 3) }, content: [{ type: "text", text: `Part ${i}` }] },
    paragraph(text(60 + i * 9), text(9, [{ type: "italic" }]), text(40 + i)),
    { type: "bulletList", content: [30, 5].map((n) => ({ type: "listItem", content: [paragraph(text(n + i))] })) },
    paragraph(text(5), clip(words(20 + i * 6)), text(30)),
    { type: "horizontalRule" },
  ]).flat();
  await write(long);
  const count = await pages();
  ok("a long script has several pages", count > 3, `${count} pages`);
  ok("nothing stands outside the margins", (await outside()) === 0, `${await outside()} pieces`);
  ok("the number of pages is shown", (await p.textContent("#pageCount")).includes(`${count} pages`));
  ok("print has the same pages", (await pdfPages()) === count, `${await pdfPages()} in print`);
  const firstLetters = () => p.evaluate(() => [...document.querySelectorAll(".pageSpace")].map((el) => el.textContent.slice(0, 30)).join("/"));
  const letters = await firstLetters();
  await p
    .locator(".sheet")
    .nth(3)
    .evaluate((el) => el.scrollIntoView());
  await resize(900);
  const column = await p.locator("#scroller").boundingBox();
  const sheet = await p.locator(".sheet").nth(3).boundingBox();
  // the window without the scripts and the buttons at both edges
  ok("the column follows the window at once", column.width === 900 - 280 - 2 * 48, String(column.width));
  ok("a narrow window makes the pages smaller", sheet.width < 640 && sheet.x >= column.x && sheet.x + sheet.width <= column.x + column.width);
  ok("page breaks stay where they are", (await pages()) === count && (await firstLetters()) === letters);
  ok("the same page stays in view", Math.abs(sheet.y - column.y) < 60, String(sheet.y - column.y));
  ok("print from a narrow window has the same pages", (await pdfPages()) === count);
  await resize(1600);
  ok("the pages grow again with more room", (await p.locator(".sheet").first().boundingBox()).width === 794);

  // every line more moves the breaks, so pages end in all kinds of places
  const differing = [];
  for (let lines = 1; lines <= 12; lines++) {
    await write([paragraph(...Array(lines).fill({ type: "hardBreak" })), ...long]);
    const [screen, print] = [await pages(), await pdfPages()];
    if (screen !== print || (await outside())) differing.push(`${lines} lines: ${screen} and ${print}`);
  }
  ok("print and screen agree wherever the pages end", differing.length === 0, differing.join(", "));

  // Blank paragraphs and consecutive line breaks must keep their space across layout passes.
  for (const [name, content] of [
    ["empty paragraphs", "<p>Text</p><p></p>".repeat(105)],
    ["blank lines", `<p>${"Text<br><br>".repeat(84)}End</p>`],
  ]) {
    await write(content);
    const stable = await p.evaluate(async () => {
      const scroller = document.querySelector("#scroller");
      const editor = window.__stp.editor;
      const doc = editor.state.doc;
      const spaces = [...document.querySelectorAll(".pageSpace")];
      let changes = 0;
      const count = () => changes++;
      editor.on("transaction", count);
      for (let i = 0; i <= 8; i++) {
        scroller.scrollTop = ((scroller.scrollHeight - scroller.clientHeight) * i) / 8;
        await new Promise(requestAnimationFrame);
      }
      editor.off("transaction", count);
      return !changes && doc.eq(editor.state.doc) && spaces.length > 1 && spaces.every((el) => el.isConnected);
    });
    ok(`page breaks stay still while scrolling through ${name}`, stable);
    ok(`text around ${name} stays on the paper`, (await outside()) === 0);
  }

  // the cursor in a clip and a dragged clip have to fit the smaller page
  await write([paragraph(clip("I knew every hum of")), ...long]);
  await resize(900);
  await p
    .locator(".audioPill")
    .first()
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await p.locator(".inlineWord").nth(2).click();
  const [caret, third] = [await p.locator(".audioSeekCaret").boundingBox(), await p.locator(".inlineWord").nth(2).boundingBox()];
  ok("the cursor stands at the word", Math.abs(caret.y - third.y) < 2 && Math.abs(caret.x - third.x) < 4, JSON.stringify([caret, third]));
  const pill = await p.locator(".audioPill").first().boundingBox();
  await p.mouse.move(pill.x + pill.width / 2, pill.y + 2);
  await p.mouse.down();
  await p.mouse.move(pill.x + 30, pill.y + 60, { steps: 4 });
  const ghost = await p.locator(".audioDragGhost").boundingBox();
  await p.keyboard.press("Escape");
  await p.mouse.up();
  ok("a dragged clip is as small as on the page", Math.abs(ghost.width - pill.width) < 2, `${ghost.width} and ${pill.width}`);
  await resize(1600);

  // An empty paragraph can start a page, too. The space above it must not reach into the heading below, or the page break jumps.
  const [empty, heading] = [{ type: "paragraph" }, { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Ending" }] }];
  const headingBelow = async (lines) => {
    await write([...Array(lines).fill(empty), heading]);
    return p.evaluate(() => {
      const { top, height } = document.querySelector(".prose h2").getBoundingClientRect();
      return { top, height, isBelowSpace: document.querySelector(".pageSpace")?.tagName === "P" };
    });
  };
  const [one, two] = [await headingBelow(27), await headingBelow(28)];
  ok(
    "every empty line at the top of a page pushes the heading down",
    one.isBelowSpace && two.top - one.top > 20 && two.height < 60,
    JSON.stringify([one, two]),
  );

  // 2. keys at the first letter of a page, in the middle of a paragraph
  const across = async (key) => {
    await write([paragraph(text(900))]);
    const start = await secondPage();
    await cursor(start);
    const before = await size();
    await press(key);
    return [(await position()) - start, (await size()) - before];
  };
  for (const [key, moved, grown] of [
    ["ArrowLeft", -1, 0],
    ["ArrowRight", 1, 0],
    ["Backspace", -1, -1],
    ["Delete", 0, -1],
    ["x", 1, 1],
  ]) {
    const found = await across(key);
    ok(`${key} at the top of a page`, found[0] === moved && found[1] === grown, found.join(", "));
  }

  // 3. a page break by hand
  await write("<p>onetwo</p>");
  await cursor(4);
  await press("ControlOrMeta+Enter");
  await expect("⌘Enter starts a new page", "<p>one</p><p break>two</p>");
  ok("and there are two pages", (await pages()) === 2 && (await pdfPages()) === 2);
  await cursor(7);
  await press("Enter");
  await expect("Enter keeps the break with the first half", "<p>one</p><p break>t</p><p>wo</p>");
  await cursor(6);
  await press("Backspace");
  await expect("Backspace takes the break away first", "<p>one</p><p>t</p><p>wo</p>");
  await press("ControlOrMeta+z");
  ok("undo brings it back", (await pages()) === 2);
  await write('<h2 style="break-before: page">Head</h2>');
  await cursor(1);
  await press("Enter");
  ok("a line above a heading moves to the new page, too", (await html()).startsWith("<p break></p><h2>Head</h2>"), await html());

  // 4. Tab
  await write("<p>ab</p><p>cd</p>");
  await cursor(2);
  await press("Tab");
  await expect("Tab in text", "<p>a\tb</p><p>cd</p>");
  await cursor(2, 7);
  await press("Tab");
  await expect("Tab indents selected paragraphs and keeps the text", "<p>\ta\tb</p><p>\tcd</p>");
  await press("Shift+Tab");
  await expect("Shift+Tab takes the tabs away", "<p>a\tb</p><p>cd</p>");
  await write("<ul><li><p>x</p></li><li><p>y</p></li></ul><p>z</p>");
  await cursor(8);
  await press("Tab");
  await expect("Tab in a list goes one level deeper", "<ul><li><p>x</p><ul><li><p>y</p></li></ul></li></ul><p>z</p>");
  await press("Shift+Tab");
  await expect("Shift+Tab goes back", "<ul><li><p>x</p></li><li><p>y</p></li></ul><p>z</p>");
  await write([paragraph(clip("I knew every hum of"), { type: "text", text: "b" })]);
  await p.locator(".inlineWord").nth(1).click();
  await press("Tab");
  ok("Tab inside a clip goes on after it", (await html()).endsWith("</span>\tb</p>"), await html());
  await write("<p>ab</p>");
  await cursor(1);
  await press("ArrowUp");
  ok("up from the first line leads to the title", await p.evaluate(() => document.activeElement.id === "docTitle"));

  // 5. Word: page breaks and tabs come in, page breaks go out
  await p.setInputFiles("#importInput", `${__dirname}/fixtures/page-breaks.docx`);
  await p.waitForFunction(() => window.__stp.editor.getText().includes("After"));
  const cambria = (words) => `<span style="font-family: Cambria, sans-serif; font-size: 11pt;">${words}</span>`;
  await expect(
    "page breaks and tabs from Word",
    `<p>${cambria("Host\tHello")}</p><p break>${cambria("After")}</p><p>${cambria("First")}</p><p break>${cambria("second")}</p>`,
  );
  const [file] = await Promise.all([p.waitForEvent("download"), p.click("#exportBtn").then(() => p.click('[data-export="docx"]'))]);
  const exported = await (await JSZip.loadAsync(fs.readFileSync(await file.path()))).file("word/document.xml").async("string");
  ok("page breaks in the export for Word", exported.match(/<w:pageBreakBefore\/>|<w:br w:type="page"\/>/g).length === 2);
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
