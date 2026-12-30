// A script that was imported from Word is exported into that file: only what changed is written, the rest stays as it was.
const fs = require("node:fs");
const JSZip = require("jszip");
const { ok, openApp, word, NAMESPACES, run } = require("./lib.cjs");

const text = (words, look = "") => `<w:r><w:rPr>${look}</w:rPr><w:t xml:space="preserve">${words}</w:t></w:r>`;
const par = (runs, look = "") => `<w:p><w:pPr>${look}</w:pPr>${runs}</w:p>`;
const style = (id, name, look = "", more = "") => `<w:style w:type="paragraph" ${more} w:styleId="${id}"><w:name w:val="${name}"/>${look}</w:style>`;
const cell = (words) =>
  `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${words ? par(text(words), '<w:spacing w:after="7"/>') : "<w:p/>"}</w:tc>`;
const row = (...cells) => `<w:tr><w:trPr><w:trHeight w:val="333"/></w:trPr>${cells.map(cell).join("")}</w:tr>`;
const entry = (words) => par(text(words), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr>');

const HOST = text("MOD: ", '<w:b/><w:spacing w:val="20"/>') + text("The harbour is quiet tonight", '<w:lang w:val="en-GB"/>');
const NOTE = '<w:r><w:footnoteReference w:id="2"/></w:r>';
const FIELD = `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> DATE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${text("Monday")}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
const TRACKED = `<w:ins w:id="90" w:author="A" w:date="2026-01-01T00:00:00Z">${text("added")}</w:ins><w:del w:id="91" w:author="A" w:date="2026-01-01T00:00:00Z"><w:r><w:delText>gone</w:delText></w:r></w:del>`;
const SECTION = '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:cols w:num="2"/></w:sectPr>';
const APART = par(`${text("Page one")}<w:r><w:br w:type="page"/></w:r>${text("Page two")}`);
const BODY = [
  par(text("The Harbour"), '<w:pStyle w:val="Titel"/>'),
  par(text("Part one"), '<w:pStyle w:val="berschrift1"/>'),
  par(HOST + NOTE + text(", only the radio plays."), '<w:keepLines/><w:spacing w:line="333"/>'),
  "<w:p/>",
  par(text("It is ") + FIELD + text(", and  text was ") + TRACKED + text("."), ""),
  par(text("Last line of the first section."), SECTION),
  entry("first"),
  entry("second"),
  `<w:tbl><w:tblPr><w:tblStyle w:val="Fancy"/><w:tblCaption w:val="Plan"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>${row("Time", "Text")}${row("00:10", "Music fades in")}${row("00:20", "")}</w:tbl>`,
  APART,
  par(text("The end of the show.")),
].join("");
const PARTS = {
  "word/_rels/document.xml.rels":
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>',
  "[Content_Types].xml":
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
  "word/footnotes.xml": `<w:footnotes ${NAMESPACES}><w:footnote w:id="2">${par(text("City archive."))}</w:footnote></w:footnotes>`,
  "word/numbering.xml": `<w:numbering ${NAMESPACES}><w:abstractNum w:abstractNumId="4"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1)"/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="4"/></w:num></w:numbering>`,
  "word/settings.xml": "<unknown>kept</unknown>",
};
const STYLES =
  style("Standard", "Normal", "", 'w:default="1"') +
  style("Titel", "Title", '<w:rPr><w:sz w:val="50"/></w:rPr>') +
  style("berschrift1", "heading 1", '<w:rPr><w:color w:val="00AA00"/></w:rPr>');

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  let scripts = 0;
  const open = async (file) => {
    await p.setInputFiles("#importInput", file);
    await p.waitForFunction((n) => document.querySelectorAll(".treeItem").length === n, ++scripts);
    await p.waitForTimeout(200);
  };
  const exportWord = async () => {
    await p.click("#exportBtn");
    const [file] = await Promise.all([p.waitForEvent("download"), p.click('[data-export="docx"]')]);
    const buffer = fs.readFileSync(await file.path());
    if (process.env.KEEP) fs.writeFileSync(`${process.env.KEEP}/original-${Date.now()}.docx`, buffer);
    const zip = await JSZip.loadAsync(buffer);
    return { name: file.suggestedFilename(), buffer, part: async (path) => (await zip.file(path)?.async("string")) ?? "" };
  };
  /** The blocks of the document, as the browser writes them. */
  const blocks = (xml) =>
    p.evaluate((s) => {
      const body = new DOMParser().parseFromString(s, "text/xml").documentElement.firstElementChild;
      return [...body.children].map((el) => el.outerHTML.replace(/ xmlns(:\w+)?="[^"]*"/g, ""));
    }, xml);
  /** Selects words in the script and types over them. */
  const edit = async (words, instead) => {
    await p.evaluate((w) => {
      const { editor } = window.__stp;
      editor.state.doc.descendants((node, pos) => {
        const at = node.isTextblock ? node.textBetween(0, node.content.size, "", "x").indexOf(w) : -1;
        if (at >= 0)
          editor
            .chain()
            .focus()
            .setTextSelection({ from: pos + 1 + at, to: pos + 1 + at + w.length })
            .run();
      });
    }, words);
    await p.waitForTimeout(60); // the editor takes the focus a moment later
    if (instead !== undefined) await p.keyboard.insertText(instead);
  };

  const file = await word(BODY, STYLES, PARTS);
  const before = await blocks(`<w:document ${NAMESPACES}><w:body>${BODY}</w:body></w:document>`);
  /** Which blocks are not in the exported file any more, and which are new. */
  const changes = async (written) => {
    const now = await blocks(await written.part("word/document.xml"));
    return { gone: before.map((_, i) => i).filter((i) => !now.includes(before[i])), added: now.filter((xml) => !before.includes(xml)), now };
  };
  const list = (found) => found.join();

  // 1. nothing changed
  await open(file);
  ok("without a change the export is the file itself", (await exportWord()).buffer.equals(file.buffer));

  // 2. a word is changed
  await edit("quiet", "loud");
  let written = await exportWord();
  let found = await changes(written);
  ok("only the paragraph with the change is different", list(found.gone) === "2" && found.added.length === 1, `${list(found.gone)} ${found.added}`);
  const [host] = found.added;
  ok(
    "it keeps its settings, its footnote and the looks the app does not know",
    ['<w:keepLines/><w:spacing w:line="333"/>', '<w:footnoteReference w:id="2"/>', '<w:b/><w:spacing w:val="20"/>'].every((s) => host.includes(s)),
    host,
  );
  ok("the new word looks like the one it replaces", /<w:lang w:val="en-GB"\/><\/w:rPr><w:t[^>]*>loud</.test(host), host);
  ok(
    "other parts of the file are not touched",
    (await written.part("word/settings.xml")) === PARTS["word/settings.xml"] && (await written.part("word/footnotes.xml")).includes("City archive."),
  );

  // 3. around a field and a tracked change
  await edit("and text", "and this text");
  found = await changes(await exportWord());
  ok(
    "fields and tracked changes stay in a changed line",
    list(found.gone) === "2,4" && found.added[1].includes("DATE") && found.added[1].includes("<w:delText>gone") && found.added[1].includes("<w:ins "),
    found.added[1],
  );

  // 4. new, removed and split paragraphs
  await edit("The end of the show.");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Enter");
  await p.keyboard.insertText("One more thing.");
  await edit("second");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Enter");
  await p.keyboard.insertText("third");
  await edit("Last line of the first section.", "");
  await p.keyboard.press("Backspace");
  found = await changes(await exportWord());
  ok(
    "new paragraphs stand in their place",
    found.now.at(-1).includes("One more thing.") &&
      found.now.findIndex((s) => s.includes(">third<")) === found.now.findIndex((s) => s.includes(">second<")) + 1,
  );
  ok("a new entry belongs to the list of the file", found.added.find((s) => s.includes(">third<")).includes('<w:numId w:val="7"/>'));
  ok(
    "the page setup of a removed paragraph stays",
    !found.now.some((s) => s.includes("Last line")) && found.now.some((s) => s.includes('<w:cols w:num="2"/>')),
  );

  await edit("Page two", "Page three");
  found = await changes(await exportWord());
  const pages = found.added.filter((s) => s.includes(">Page "));
  ok(
    "a paragraph with a page break in it becomes two when one half is changed",
    pages.length === 2 && pages[1].includes("<w:pageBreakBefore/>") && pages[1].includes("three"),
    pages.join(),
  );

  // 5. a table
  await edit("Music fades in", "Music fades out");
  await p.evaluate(() => {
    const { editor } = window.__stp;
    let end = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "tableCell" || node.type.name === "tableHeader") end = pos + 2;
    });
    editor.chain().focus().setTextSelection(end).insertContent("Silence").addRowAfter().run();
  });
  found = await changes(await exportWord());
  const table = found.added.find((s) => s.startsWith("<w:tbl>")) ?? "";
  ok(
    "a table keeps its style and rows",
    table.includes('<w:tblCaption w:val="Plan"/>') && table.split('<w:trHeight w:val="333"/>').length === 5,
    table,
  );
  ok(
    "text goes into its cells",
    table.includes("Music fades ") && table.includes("out") && />Silence<\/w:t><\/w:r><\/w:p><\/w:tc>/.test(table),
    table,
  );

  // 6. what the file has no example for: a heading, bold text, a clip, a comment, the title
  await p.fill("#docTitle", "The Old Harbour");
  await edit("One more thing.");
  await p.selectOption("#styleSelect", "2");
  await edit("The end of the show.");
  await p.keyboard.press("ArrowRight");
  await p.evaluate((rec) => {
    const clip = { type: "clip", attrs: { source: `${rec}/x.wav`, name: "x.wav", start: 6, end: 8, text: "I was scared.", speaker: "Jonas" } };
    window.__stp.editor.commands.insertContentAt(window.__stp.editor.state.doc.content.size, { type: "paragraph", content: [clip] });
  }, process.env.REC);
  await edit("radio");
  await p.click("#commentBtn");
  await p.keyboard.type("Which one?");
  await p.keyboard.press("Control+Enter");
  await p.waitForTimeout(100);
  written = await exportWord();
  found = await changes(written);
  const styles = await written.part("word/styles.xml");
  ok(
    "the title of the script is the one in the file",
    />The (<\/w:t>.*)?Old /.test(found.now[0]) && found.now[0].includes('w:val="Titel"'),
    found.now[0],
  );
  ok(
    "a heading has the file's own style",
    found.now.some((s) => s.includes("One more thing.") && s.includes('<w:pStyle w:val="berschrift1"/>')) && !styles.includes('"Heading1"'),
  );
  ok(
    "a clip is set apart as in every export",
    found.now.at(-3).includes('"ClipLabel"') && found.now.at(-2).includes("I was scared.") && styles.includes('w:styleId="ClipText"'),
  );
  ok(
    "a comment stands at its words",
    /<w:commentRangeStart[^>]*\/><w:r>.*?>radio<\/w:t><\/w:r><w:commentRangeEnd/.test(found.now[2]) &&
      (await written.part("word/comments.xml")).includes("Which one?"),
    found.now[2],
  );

  ok("the new document has the name of the script", written.name === "The Old Harbour.docx", written.name);
  await p.fill("#docTitle", "Script");
  const { name } = await exportWord();
  ok("and never the one of the imported file", name === "Script (Papercut).docx", name);

  // 7. and back: the changed file can be imported and edited again
  const html = () => p.evaluate(() => window.__stp.editor.getText());
  const wanted = await html();
  await open({ ...file, buffer: written.buffer });
  const again = await html();
  ok(
    "the exported file reads like the script",
    ["loud", "third", "Silence", "One more thing.", "I was scared."].every((s) => again.includes(s)) && !again.includes("quiet"),
    wanted === again ? "" : again,
  );
  ok("and is the original of the next one", (await exportWord()).buffer.equals(written.buffer));
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
