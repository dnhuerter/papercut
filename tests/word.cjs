// The look of a script from Word: text colour, highlighting, alignment and indents. They often tell the
// host lines from the quotes. Page breaks and tabs from Word are in pages.cjs.
const { ok, openApp, word, run } = require("./lib.cjs");

const text = (words, look = "") => `<w:r><w:rPr>${look}</w:rPr><w:t xml:space="preserve">${words}</w:t></w:r>`;
const paragraph = (runs, look = "") => `<w:p><w:pPr>${look}</w:pPr>${runs}</w:p>`;

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const expect = async (name, paragraphs, wanted, styles = "") => {
    await p.setInputFiles("#importInput", await word(paragraphs, styles));
    await p.waitForFunction((n) => document.querySelectorAll(".treeItem").length === n, ++scripts);
    const found = await p.evaluate(() => window.__stp.editor.getHTML());
    ok(name, found === wanted, found === wanted ? "" : `wanted ${wanted}, found ${found}`);
  };
  let scripts = 0;

  await expect(
    "text colour",
    paragraph(text("The host ") + text("in blue", '<w:color w:val="1F4E79"/>')),
    '<p>The host <span style="color: rgb(31, 78, 121);">in blue</span></p>',
  );
  await expect(
    "highlighting and shading",
    paragraph(text("marked", '<w:highlight w:val="yellow"/>') + text("shaded", '<w:shd w:val="clear" w:fill="D9EAD3"/>')),
    '<p><span style="background-color: yellow;">marked</span><span style="background-color: rgb(217, 234, 211);">shaded</span></p>',
  );
  await expect(
    "alignment and indents",
    paragraph(text("right"), '<w:jc w:val="right"/>') +
      paragraph(text("justified"), '<w:jc w:val="both"/>') +
      paragraph(text("indented"), '<w:ind w:left="720"/>') +
      paragraph(text("hanging"), '<w:ind w:left="1440" w:hanging="1440"/>'),
    '<p style="text-align: right;">right</p><p style="text-align: justify;">justified</p><p style="margin-left: 36pt;">indented</p><p>hanging</p>',
  );
  await expect(
    "black, automatic and link colours are left to the app",
    paragraph(
      text("a", '<w:color w:val="000000"/>') +
        text("b", '<w:color w:val="auto"/>') +
        `<w:hyperlink>${text("c", '<w:color w:val="1155CC"/>')}</w:hyperlink>`,
    ),
    "<p>abc</p>",
  );
  await expect(
    "the look of a style, also one that builds on another",
    paragraph(text("quote"), '<w:pStyle w:val="Ton2"/>') + paragraph(text("Part"), '<w:pStyle w:val="H1"/>'),
    '<p style="text-align: right;"><span style="color: rgb(192, 0, 0);">quote</span></p><h2>Part</h2><p></p>',
    '<w:style w:type="paragraph" w:styleId="Ton"><w:name w:val="Ton"/><w:pPr><w:jc w:val="right"/></w:pPr><w:rPr><w:color w:val="C00000"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Ton2"><w:name w:val="Ton 2"/><w:basedOn w:val="Ton"/></w:style>' +
      '<w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/><w:rPr><w:color w:val="2F5496"/></w:rPr></w:style>',
  );

  await p.evaluate(() => window.__stp.editor.commands.setContent('<p style="margin-left: 36pt">ab</p>'));
  await p.evaluate(() => window.__stp.editor.chain().focus().setTextSelection(1).run());
  await p.waitForSelector(".prose.ProseMirror-focused");
  await p.keyboard.press("Backspace");
  const left = await p.evaluate(() => window.__stp.editor.getHTML());
  ok("Backspace at the start takes the indent away", left === "<p>ab</p>", left);
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
