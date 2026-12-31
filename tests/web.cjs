// Addresses in the script are links by themselves, and a click opens them. Run: npm run test:e2e web.cjs
const fs = require("node:fs");
const JSZip = require("jszip");
const { ok, openApp, word, run } = require("./lib.cjs");
const A = "https://www.example.com/watch?v=a-b__M";

/** The text of the exported Word document as XML, and the whole file. */
async function exportWord(p) {
  await p.click("#exportBtn");
  const [download] = await Promise.all([p.waitForEvent("download"), p.click('[data-export="docx"]')]);
  const buffer = fs.readFileSync(await download.path());
  const zip = await JSZip.loadAsync(buffer);
  return [await zip.file("word/document.xml").async("string"), buffer];
}
const hyperlinks = (xml) => [...xml.matchAll(/<w:hyperlink .*?<\/w:hyperlink>/gs)].map(([link]) => link.replace(/<[^>]+>/g, ""));

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  await p.context().route("https://www.example.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<p>there</p>" }));
  const opened = [];
  p.context().on("page", (page) => opened.push(page));
  const write = (html) => p.evaluate((c) => window.__stp.editor.commands.setContent(c), html);
  const links = () => p.evaluate(() => [...document.querySelectorAll(".prose [data-href]")].map((el) => [el.textContent, el.dataset.href]));
  const is = (name, found, wanted) => ok(name, JSON.stringify(found) === JSON.stringify(wanted), JSON.stringify(found));
  const focus = async (at) => {
    await p.evaluate((at) => window.__stp.editor.commands.focus(at), at);
    await p.waitForFunction(() => window.__stp.editor.view.hasFocus());
  };
  const click = async (selector, options) => {
    const before = opened.length;
    await p.locator(selector).first().click(options);
    await p.waitForTimeout(700); // also so that the next click is no double click
    return opened.slice(before).map((page) => page.url());
  };

  await p.click("#emptyNew");
  await focus("start");
  await p.keyboard.type(`O-Ton (${A})`);
  is("a typed address is a link without the bracket behind it", await links(), [[A, A]]);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  is("a click opens it once, in a window of its own", await click(".prose [data-href]"), [A]);
  is("Alt and a click only puts the cursor there", await click(".prose [data-href]", { modifiers: ["Alt"] }), []);
  await p.keyboard.type("x");
  const [[text, href]] = await links();
  ok("so the address can be changed, and the link follows", text === href && text.length === A.length + 1, href);

  await write(`<p>MOD: ${A.replace("M", "<strong>M</strong>")} <a href="https://www.example.com/talk">the talk</a></p>`);
  is("half of it in bold is still one address", [...new Set((await links()).map(([, to]) => to))], [A]);
  is("a hyperlink from a file opens, too", await click(".prose a"), ["https://www.example.com/talk"]);

  await write("<p></p>");
  await p.evaluate((text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    window.__stp.editor.commands.focus("start");
    window.__stp.editor.view.dom.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, A);
  await p.keyboard.type(") and on");
  is("a pasted address does not take in what is typed behind it", await links(), [[A, A]]);

  // saved by an older version, which let the link grow
  await p.evaluate((href) => window.__stp.editor.commands.setContent(`<p>O-Ton (<a href="${href}">${href})</a></p>`), A);
  await p.waitForTimeout(1200);
  await p.reload();
  await p.locator(".prose [data-href]").waitFor();
  is("a link in an old script loses the bracket", await links(), [[A, A]]);

  const [exported] = await exportWord(p);
  ok("it is a hyperlink in the Word document", hyperlinks(exported).join() === A, exported);

  // a script from Word: what was not changed stays as it is in the file, also an address that is no hyperlink there
  const paragraph = (text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
  const file = await word(paragraph(`More: ${A}`) + paragraph("Listen here:"));
  await p.setInputFiles("#importInput", file);
  await p.locator(".prose", { hasText: "Listen here:" }).waitFor();
  is("an address in an imported script is a link", await links(), [[A, A]]);
  await p.waitForTimeout(300);
  ok("and the export is still the file itself", (await exportWord(p))[1].equals(file.buffer));
  await focus("end");
  await p.keyboard.type(" www.example.com/new");
  const [changed] = await exportWord(p);
  ok("a new address is a hyperlink in it, the old line is not touched", hyperlinks(changed).join() === "www.example.com/new", changed);
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
