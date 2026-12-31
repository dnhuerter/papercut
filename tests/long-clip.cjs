// A clip that is longer than a page: it goes on over several pages, on screen and in print, and stays one clip.
const fs = require("node:fs");
const { ok, openApp, clips, run } = require("./lib.cjs");
const LONG = `${process.env.REC}/Long.wav`;
const WORDS = 1000;

const text = (i) => `${["night", "radio", "harbour", "again"][(i * 7) % 4]}${i % 12 === 11 ? "." : ""}`;
const words = Array.from({ length: WORDS }, (_, i) => ({ word: ` ${text(i)}`, start: i * 0.48, end: i * 0.48 + 0.4 }));
const said = words.map(({ word }) => word.trim()).join(" ");

run(async () => {
  fs.copyFileSync(`${process.env.REC}/Gong.wav`, LONG);
  fs.writeFileSync(
    LONG.replace(".wav", ".json"),
    JSON.stringify({ language: "en", segments: [{ start: 0, end: WORDS * 0.48, text: "", speaker: "SPEAKER_00", words }] }),
  );
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const paragraph = (...content) => ({ type: "paragraph", content });
  const line = (n) => paragraph({ type: "text", text: "Some words before and after. ".repeat(n) });
  const clip = (text) => ({ type: "clip", attrs: { source: LONG, name: "Long.wav", start: 0, end: WORDS * 0.48, text, meta: { id: "long" } } });
  const write = async (...content) => {
    await p.evaluate((content) => window.__stp.editor.commands.setContent({ type: "doc", content }), content);
    await p.waitForTimeout(400);
  };
  const pages = () => p.locator(".sheet").count();
  const isA4 = () => p.evaluate(() => [...document.querySelectorAll(".sheet")].every((sheet) => sheet.offsetHeight === 1122));
  /** Lines of text outside the margins of their page. */
  const outside = () =>
    p.evaluate(() => {
      const sheets = [...document.querySelectorAll(".sheet")].map((s) => s.getBoundingClientRect());
      const fits = (r) => sheets.some((s) => r.top > s.top + 84 && r.bottom < s.bottom - 92);
      const texts = [];
      const walker = document.createTreeWalker(document.querySelector(".prose"), NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) texts.push(walker.currentNode);
      const shown = texts.filter((text) => text.data.trim() && !text.parentElement.closest(".question, .cutPanel"));
      const boxes = shown.flatMap((text) => {
        const range = document.createRange();
        range.selectNodeContents(text);
        return [...range.getClientRects()];
      });
      return boxes.filter((box) => !fits(box)).length;
    });
  /** How often the pages are drawn again although nothing changes. */
  const redraws = () =>
    p.evaluate(async () => {
      let count = 0;
      const watch = new MutationObserver(() => count++);
      watch.observe(document.querySelector("#pageCount"), { childList: true });
      await new Promise((done) => setTimeout(done, 300));
      watch.disconnect();
      return count;
    });

  await p.click("#emptyNew");
  await write(line(20), paragraph(clip(said), { type: "text", text: " " }), line(60));
  await p.waitForSelector(".inlineWord");
  await p.waitForTimeout(300);
  const count = await pages();
  ok("a long clip goes on over several pages", count === 4 && (await p.locator(".clipSpace").count()) >= 2, `${count} pages`);
  ok("every page is A4", await isA4());
  ok("no word stands outside the margins", (await outside()) === 0, `${await outside()} pieces`);
  ok("the pages stay still", (await redraws()) === 0);
  ok("it starts right below the text before", (await p.locator(".audioPill").boundingBox()).y < (await p.locator(".sheet").nth(1).boundingBox()).y);
  const pieces = () =>
    p.evaluate(() => {
      const colours = [];
      const texts = document.createTreeWalker(document.querySelector(".pillLabel"), NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) colours.push(getComputedStyle(texts.currentNode.parentElement).color);
      return colours.filter((colour, i) => colour !== colours[i - 1]).length;
    });
  ok("words and spaces have one colour, or macOS converts every one of them", (await pieces()) === 1, `${await pieces()} pieces`);
  ok("it is still one clip with all its words", (await clips(p)).length === 1 && (await p.locator(".inlineWord").count()) === WORDS);
  const pdf = (await p.pdf({ preferCSSPageSize: true })).toString("latin1").match(/\/Type\s*\/Page\b/g).length;
  ok("print has the same pages", pdf === count, `${pdf} in print`);

  // the cursor beside it
  const caret = async (pos) => {
    await p.evaluate((pos) => window.__stp.editor.chain().focus().setTextSelection(pos).run(), pos);
    await p.waitForTimeout(150);
    return p.locator(".clipCaret").boundingBox();
  };
  const at = (await clips(p))[0].pos;
  const pill = () => p.locator(".audioPill").boundingBox();
  let [cursor, box] = [await caret(at), await pill()];
  ok("the cursor before it stands at its first line", cursor.height < 30 && cursor.y - box.y < 30 && cursor.x <= box.x, JSON.stringify(cursor));
  for (const behind of [1, 2]) {
    [cursor, box] = [await caret(at + behind), await pill()];
    const isLast = cursor.height < 30 && box.y + box.height - cursor.y < 40 && cursor.x >= box.x + box.width;
    ok(`the cursor ${behind} behind it stands at its last line`, isLast, JSON.stringify(cursor));
  }
  await caret(3).catch(() => null);
  ok("in the text the browser draws the cursor", await p.locator(".clipCaret").isHidden());

  // the parts of a clip can be used as before
  const second = p.locator(".clipSpace + .inlineWord").first();
  const first = await second.getAttribute("data-start");
  await second.scrollIntoViewIfNeeded();
  await second.click();
  ok("a click puts the cursor on a word of the next page", (await p.locator(".audioPill").getAttribute("data-seek-start")) === first);
  await p.keyboard.press("ArrowLeft");
  ok("an arrow goes back over the page end", Number(await p.locator(".audioPill").getAttribute("data-seek-start")) < Number(first));
  await p.evaluate(() => {
    const all = document.querySelectorAll(".inlineWord");
    document.getSelection().setBaseAndExtent(all[100].firstChild, 0, all[899].firstChild, all[899].textContent.length);
  });
  await p.keyboard.press("Backspace");
  await p.waitForTimeout(400);
  ok("when it is cut to less than a page, it is in one piece again", (await p.locator(".clipSpace").count()) === 0 && (await isA4()));
  await p.evaluate(() => window.__stp.editor.commands.undo());
  await p.waitForTimeout(400);
  ok("undo brings the pages back", (await pages()) === count && (await outside()) === 0);

  // a text that differs from the transcript has no single words
  await write(paragraph(clip(`${said} And something else.`)));
  ok(
    "a corrected text goes on over pages, too",
    (await p.locator(".clipSpace").count()) >= 2 && (await isA4()) && (await outside()) === 0,
    `${await outside()} pieces`,
  );
  ok("no errors in the page", errors.length === 0, errors.join(" | "));
});
