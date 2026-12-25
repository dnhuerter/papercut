// A script as a Word document: everything is written, and comes back the same when the document is imported again.
const fs = require("node:fs");
const JSZip = require("jszip");
const { ok, openApp, clips, run } = require("./lib.cjs");

const RED = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==";
const look = (style, words) => `<span style="${style}">${words}</span>`;
const LOOKS = [
  "<h2>Chapter</h2>",
  `<p>Plain, <strong>bold</strong>, <em>italic</em>, <s>gone</s>, <u>under</u> &amp; ${look("color: rgb(192, 0, 0);", "red")}, <a href="https://example.com/?a=1&amp;b=2">link</a></p>`,
  `<p style="text-align: center;">${look("font-family: Georgia, serif; font-size: 18pt;", "Big")} ${look("background-color: yellow;", "marked")}</p>`,
  "<ul><li><p>one</p><ul><li><p>deeper</p></li></ul></li><li><p>two</p></li></ul>",
  '<ol start="3"><li><p>three</p></li></ol>',
  '<table><tbody><tr><td colspan="2"><p>wide</p></td><td rowspan="2"><p>tall</p></td></tr><tr><td><p>a</p></td><td><p>b</p></td></tr></tbody></table>',
  `<p>Picture <img src="${RED}" alt="A red dot" width="40" height="20"> here</p>`,
].join("");

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const write = (html) => p.evaluate((content) => window.__stp.editor.commands.setContent(content), html);
  const html = () => p.evaluate(() => window.__stp.editor.getHTML());
  const exportWord = async () => {
    await p.click("#exportBtn");
    const [file] = await Promise.all([p.waitForEvent("download"), p.click('[data-export="docx"]')]);
    const buffer = fs.readFileSync(await file.path());
    if (process.env.KEEP) fs.copyFileSync(await file.path(), `${process.env.KEEP}/${file.suggestedFilename()}`);
    const zip = await JSZip.loadAsync(buffer);
    return { name: file.suggestedFilename(), buffer, part: (path) => zip.file(path)?.async("string") };
  };
  const importWord = async (buffer) => {
    const before = await p.locator(".treeItem").count();
    await p.setInputFiles("#importInput", { name: "again.docx", mimeType: "application/octet-stream", buffer });
    await p.waitForFunction((n) => document.querySelectorAll(".treeItem").length > n, before);
    await p.waitForTimeout(200);
  };

  // 1. looks, lists, tables, pictures
  await p.click("#newScript");
  await p.fill("#docTitle", "Looks: all & more");
  await write(LOOKS);
  await p.evaluate(() =>
    window.__stp.editor.commands.insertContentAt(window.__stp.editor.state.doc.content.size, {
      type: "paragraph",
      attrs: { pageBreak: true },
      content: [{ type: "text", text: "Next page" }],
    }),
  );
  const looks = await exportWord();
  ok("the file has the name of the script", looks.name === "Looks- all & more.docx", looks.name);
  const main = await looks.part("word/document.xml");
  ok("headings are Word's own styles", main.includes('<w:pStyle w:val="Title"/>') && main.includes('<w:pStyle w:val="Heading1"/>'));
  ok("cells that reach over others are joined", main.includes('<w:gridSpan w:val="2"/>') && main.split("<w:vMerge").length === 3);
  ok("the page break is part of its paragraph", main.includes("<w:pageBreakBefore/>"));
  ok("a list starts with its number", (await looks.part("word/numbering.xml")).includes('<w:startOverride w:val="3"/>'));
  await importWord(looks.buffer);
  const after = await html();
  for (const [what, part] of [
    ["bold, italic, struck and underlined text", /<strong>bold<\/strong>, <em>italic<\/em>, <s>gone<\/s>, <u>under<\/u>/],
    ["the link", /<a [^>]*href="https:\/\/example.com\/\?a=1&amp;b=2"/],
    ["colour", /color: rgb\(192, 0, 0\);[^>]*>red/],
    ["font and size", /<p style="text-align: center;"><span style="font-family: Georgia, serif; font-size: 18pt;">Big/],
    ["marker", /background-color: yellow;[^>]*>marked/],
    ["lists in lists", /<li><p>(<span[^>]*>)?one(<\/span>)?<\/p><ul/],
    ["joined cells", /colspan="2"[\s\S]*rowspan="2"/],
    ["the picture and its size", /<img [^>]*alt="A red dot"[^>]*width="40" height="20"/],
    ["the page break", /<p style="break-before: page;">(<span[^>]*>)?Next page/],
  ])
    ok(`a round trip keeps ${what}`, part.test(after), part.test(after) ? "" : after);

  // 2. clips, with a comment on one of them
  const clip = (name, start, end, words, speaker) => ({
    type: "clip",
    attrs: { source: `${process.env.REC}/${name}`, name: name.split("/").pop(), start, end, text: words, speaker },
  });
  const jonas = clip("Interviews/Interview_Jonas_Reed.wav", 6, 8, "Honestly, I was scared.", "Jonas");
  const line = (...content) => ({ type: "paragraph", content: content.map((c) => (typeof c === "string" ? { type: "text", text: c } : c)) });
  await p.click("#newScript");
  await p.fill("#docTitle", "Clips");
  await write({
    type: "doc",
    content: [
      line("The lights went out."),
      line(jonas),
      line(jonas),
      line("Then he said ", jonas, " and went home."),
      line("It was quiet. ", clip("Music/Theme.wav", 0, 4, "♪ Theme", null)),
    ],
  });
  await p.evaluate(() => window.__stp.editor.chain().focus().setTextSelection({ from: 1, to: 11 }).run());
  await p.click("#commentBtn");
  await p.keyboard.type("Louder & <longer>?");
  await p.keyboard.press("Control+Enter");
  await p.waitForTimeout(100);
  const spoken = await exportWord();
  const written = await spoken.part("word/document.xml");
  const times = (what) => written.split(what).length - 1;
  ok("every clip is in the document", (await clips(p)).length === 4 && times("Honestly, I was scared.") === 3);
  ok(
    "a clip of its own is a block with label, text and source",
    times('w:val="ClipLabel"') === 3 && times('w:val="ClipText"') === 2 && times('w:val="ClipSource"') === 3,
  );
  ok("the label names the speaker", times("Clip Jonas:") === 3, String(times("Clip Jonas:")));
  ok("one in the middle of a sentence stays there", times('<w:rStyle w:val="ClipInline"/>') === 2);
  ok("music has its name", written.includes("Audio: Theme"));
  ok("the source has no folders", written.includes("[Interview_Jonas_Reed.wav, 00:00:06 – 00:00:08]") && !written.includes(process.env.REC));
  ok(
    "the comment is there and has its place",
    (await spoken.part("word/comments.xml")).includes("Louder &amp; &lt;longer&gt;?") &&
      times("<w:commentRangeStart") === 1 &&
      times("<w:commentReference") === 1,
  );
  await importWord(spoken.buffer);
  ok("the text of the clips comes back, too", (await html()).split("Honestly, I was scared.").length === 4);

  // 3. an empty script
  await p.click("#newScript");
  ok("an empty script can be exported", (await (await exportWord()).part("word/document.xml")).includes("<w:sectPr>"));
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
