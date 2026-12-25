// The layout of a script from Word: fonts and sizes, tables, pictures, headers and footers, on screen and on paper.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const zlib = require("node:zlib");
const { ok, openApp, word, NAMESPACES, run } = require("./lib.cjs");

const text = (words, look = "") => `<w:r><w:rPr>${look}</w:rPr><w:t xml:space="preserve">${words}</w:t></w:r>`;
const paragraph = (runs, look = "") => `<w:p><w:pPr>${look}</w:pPr>${runs}</w:p>`;
const cell = (words, settings = "") => `<w:tc><w:tcPr>${settings}</w:tcPr>${paragraph(text(words))}</w:tc>`;
const table = (widths, ...rows) =>
  `<w:tbl><w:tblPr><w:tblStyle w:val="Grid"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows
    .map((r) => `<w:tr>${r}</w:tr>`)
    .join("")}</w:tbl>`;
const TAB = "<w:r><w:tab/></w:r>";
const field = (code, shown) =>
  `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${text(shown)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;

/** A PNG in one colour. */
function png(width, height, color) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(width).fill(Buffer.from(color)))]);
  const pixels = zlib.deflateSync(Buffer.concat(Array(height).fill(row)));
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), chunk("IDAT", pixels), chunk("IEND", Buffer.alloc(0))]);
}

const picture = (id, width, height, crop = "") =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="${width * 9525}" cy="${height * 9525}"/><wp:docPr id="1" name="p" descr="A &quot;red&quot; field"/><a:graphic><a:graphicData uri="x"><pic:pic><pic:blipFill><a:blip r:embed="${id}"/>${crop}</pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const links = (targets) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Object.entries(targets)
    .map(
      ([id, target]) =>
        `<Relationship Id="${id}" Type="${RELATIONSHIPS}/${target.replace(/^media.*/, "image").replace(/\d*\.\w+$/, "")}" Target="${target}"/>`,
    )
    .join("")}</Relationships>`;
const TYPES = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="wmf" ContentType="image/x-wmf"/></Types>`;

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  let scripts = 0;
  const open = async (...file) => {
    await p.setInputFiles("#importInput", await word(...file));
    await p.waitForFunction((n) => document.querySelectorAll(".treeItem").length === n, ++scripts);
    await p.waitForTimeout(150);
  };
  const html = () => p.evaluate(() => window.__stp.editor.getHTML());
  const same = (name, found, wanted) => ok(name, found === wanted, found === wanted ? "" : `wanted ${wanted}, found ${found}`);
  const pdf = async () => (await p.pdf({ preferCSSPageSize: true })).toString("latin1");
  const pdfPages = async () => (await pdf()).match(/\/Type\s*\/Page\b/g).length;

  /** The words on every page of the PDF. */
  const printed = async () => {
    const input = await p.pdf({ preferCSSPageSize: true });
    return execFileSync("pdftotext", ["-layout", "-", "-"], { input, encoding: "utf8" }).split("\f").slice(0, -1);
  };

  // 1. fonts and sizes: from the text, its style, the document, and the theme
  const defaults =
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi"/><w:sz w:val="23"/></w:rPr></w:rPrDefault></w:docDefaults>';
  const normal = '<w:style w:type="paragraph" w:default="1" w:styleId="N"><w:name w:val="Normal"/><w:rPr><w:sz w:val="22"/></w:rPr></w:style>';
  const heading =
    '<w:style w:type="paragraph" w:styleId="H"><w:name w:val="heading 1"/><w:rPr><w:rFonts w:ascii="Georgia"/><w:color w:val="FF0000"/><w:sz w:val="36"/></w:rPr></w:style>';
  const fonts = {
    "word/theme/theme1.xml":
      '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:theme>',
    "word/fontTable.xml": `<w:fonts ${NAMESPACES}><w:font w:name="Georgia"><w:family w:val="roman"/></w:font></w:fonts>`,
  };
  await open(
    paragraph(text("a") + text("b", '<w:rFonts w:ascii="Georgia"/><w:sz w:val="40"/>')) + paragraph(text("Part"), '<w:pStyle w:val="H"/>'),
    defaults + normal + heading,
    fonts,
  );
  same(
    "fonts and sizes",
    await html(),
    '<p><span style="font-family: Calibri, sans-serif; font-size: 11pt;">a</span><span style="font-family: Georgia, serif; font-size: 20pt;">b</span></p><h2><span style="font-family: Georgia, serif; font-size: 18pt;">Part</span></h2><p></p>',
  );
  await open(paragraph(text("a", '<w:sz w:val="23"/>')));
  await p.evaluate(() => window.__stp.editor.commands.setTextSelection(2));
  same("the bar shows a size that is not in its list", await p.inputValue("#sizeSelect"), "11.5");
  await open(paragraph(`<w:r><w:rPr><w:sz w:val="40"/></w:rPr><w:t>one</w:t><w:br w:type="page"/><w:t>two</w:t></w:r>`));
  same(
    "text after a page break keeps its size",
    await html(),
    '<p><span style="font-size: 20pt;">one</span></p><p style="break-before: page;"><span style="font-size: 20pt;">two</span></p>',
  );

  // 2. tables
  await open(
    table(
      [3000, 1500, 4500],
      cell("Who", '<w:shd w:val="clear" w:fill="D9EAD3"/>') + cell("What", '<w:gridSpan w:val="2"/>'),
      cell("MOD", '<w:vMerge w:val="restart"/>') + cell("1") + cell("2"),
      cell("", "<w:vMerge/>") + cell("3") + cell("4"),
    ),
  );
  const plain = (await html()).replace(/<colgroup>.*<\/colgroup>/, "");
  same(
    "a table with merged cells, widths and colours",
    plain,
    '<table style="width: 600px;"><tbody><tr><td colwidth="200" style="background-color: rgb(217, 234, 211);"><p>Who</p></td><td colspan="2" colwidth="100,300"><p>What</p></td></tr>' +
      '<tr><td rowspan="2" colwidth="200"><p>MOD</p></td><td colwidth="100"><p>1</p></td><td colwidth="300"><p>2</p></td></tr>' +
      '<tr><td colwidth="100"><p>3</p></td><td colwidth="300"><p>4</p></td></tr></tbody></table><p></p>',
  );
  await p.locator(".prose td p").first().click();
  await p.keyboard.press("Tab");
  await p.keyboard.press("Control+Enter");
  await p.keyboard.type("X");
  ok(
    "Tab goes to the next cell, a page never ends inside of one",
    (await p.locator(".prose td").nth(1).textContent()).includes("X") && (await html()).split("break-before").length === 1,
  );
  await p.locator(".prose td p").nth(3).click();
  await p.keyboard.press("ArrowUp");
  ok(
    "up from the second row stays in the table",
    await p.evaluate(() => window.__stp.editor.isActive("table") && document.activeElement.id !== "docTitle"),
  );

  await open(table([3000], cell("alone")), "", { "word/styles.xml": null });
  ok("a table in a file without styles, as other programs write it", (await html()).includes("<p>alone</p></td>"), await html());

  // a table over several pages, that starts at different heights
  const row = (i) =>
    cell(`MOD ${i}:`, i % 5 === 1 ? '<w:vMerge w:val="restart"/>' : i % 5 === 2 ? "<w:vMerge/>" : "") +
    cell("The harbour is quiet tonight. ".repeat(1 + (i % 4)));
  const differing = [];
  for (let lines = 0; lines < 6; lines++) {
    await open(
      paragraph(text("Line")).repeat(lines * 3 + 1) + table([2000, 7000], ...Array.from({ length: 40 }, (_, i) => row(i))) + paragraph(text("End")),
    );
    const { sheets, outside } = await p.evaluate(() => {
      const boxes = [...document.querySelectorAll(".sheet")].map((s) => s.getBoundingClientRect());
      const rows = [...document.querySelectorAll(".prose tr:not(.pageSpace)")].map((r) => r.getBoundingClientRect());
      const fits = (r) => boxes.some((s) => r.top > s.top + 84 && r.bottom < s.bottom - 92);
      return { sheets: boxes.length, outside: rows.filter((r) => !fits(r)).length };
    });
    const print = await pdfPages();
    if (sheets < 2 || outside || print !== sheets) differing.push(`${sheets} pages, ${print} in print, ${outside} rows outside`);
  }
  ok("pages end between the rows of a table, on screen and in print", differing.length === 0, differing.join("; "));
  const labels = await p.evaluate(() =>
    [...document.querySelectorAll("#roles .role")].map((r) => Number.parseFloat(r.style.top)).sort((a, b) => a - b),
  );
  ok("the names in the margin do not cover each other", labels.length > 20 && labels.every((y, i) => !i || y - labels[i - 1] >= 15));

  // 3. pictures
  const media = {
    "word/media/red.png": png(3000, 1500, [200, 30, 30]),
    "word/media/old.wmf": "not a picture",
    "word/_rels/document.xml.rels": links({ red: "media/red.png", old: "media/old.wmf" }),
    "[Content_Types].xml": TYPES,
  };
  await open(
    paragraph(picture("red", 300, 200)) +
      paragraph(text("Title"), '<w:pStyle w:val="T"/>') +
      paragraph(picture("red", 1204, 300, '<a:srcRect l="50000"/>') + picture("old", 9, 9)),
    '<w:style w:type="paragraph" w:styleId="T"><w:name w:val="Title"/></w:style>',
    media,
  );
  const pictures = await p.evaluate(() =>
    [...document.querySelectorAll(".prose img[src]")].map((i) => [i.offsetWidth, i.offsetHeight, i.naturalWidth, i.alt].join(" ")).join(" | "),
  );
  same("pictures have the size from Word, and are saved no larger than needed", pictures, '300 200 800 A "red" field | 602 150 1204 A "red" field');
  same("a picture above the title", await p.textContent("#docTitle"), "Title");
  ok("a picture that browsers can't show leaves a note", (await html()).includes('[Picture: A "red" field]'), await html());
  await p.evaluate(() => window.__stp.editor.commands.setContent('<p>a<img src="https://example.com/x.png">b</p>'));
  same("pictures are never loaded from the web", await html(), "<p>ab</p>");

  // 4. headers and footers
  const edge = (kind, content) => `<w:${kind} ${NAMESPACES}>${content}</w:${kind}>`;
  const running = {
    "word/header1.xml": edge(
      "hdr",
      paragraph(text("Harbour &lt;b&gt;") + TAB + text("Episode 1") + TAB + text("Draft", '<w:color w:val="C00000"/>')) + paragraph(""),
    ),
    "word/header2.xml": edge("hdr", paragraph(picture("logo", 100, 50))),
    "word/footer1.xml": edge(
      "ftr",
      paragraph(
        TAB + text("Page ") + field("PAGE", "7") + text(" of ") + field("NUMPAGES \\* MERGEFORMAT", "9"),
        '<w:tabs><w:tab w:val="right" w:pos="9000"/></w:tabs>',
      ),
    ),
    "word/_rels/header2.xml.rels": links({ logo: "media/red.png" }),
    "word/_rels/document.xml.rels": links({ h1: "header1.xml", h2: "header2.xml", f1: "footer1.xml" }),
    "word/media/red.png": media["word/media/red.png"],
    "[Content_Types].xml": TYPES,
  };
  const section =
    '<w:sectPr><w:headerReference w:type="default" r:id="h1"/><w:headerReference w:type="first" r:id="h2"/><w:footerReference w:type="default" r:id="f1"/><w:footerReference w:type="first" r:id="f1"/><w:titlePg/></w:sectPr>';
  await open(paragraph(`${text("one")}<w:r><w:br w:type="page"/></w:r>${text("two")}`) + section, "", running);
  const sides = (sheet, kind) =>
    p.evaluate(([n, k]) => [...document.querySelectorAll(`.sheet:nth-child(${n}) .${k} > div`)].map((el) => el.textContent).join("|"), [sheet, kind]);
  same("the header with its three places", await sides(2, "header"), "Harbour <b>|Episode 1|Draft");
  same("page numbers in the footer", [await sides(1, "footer"), await sides(2, "footer")].join(), "||Page 1 of 2,||Page 2 of 2");
  ok("the first page has its own header", (await p.locator(".sheet").first().locator(".header img").count()) === 1);
  const before = [await sides(2, "header"), await sides(2, "footer")].join();
  await p.click("#exportBtn");
  const [file] = await Promise.all([p.waitForEvent("download"), p.click('[data-export="docx"]')]);
  await p.setInputFiles("#importInput", { name: "again.docx", mimeType: "", buffer: fs.readFileSync(await file.path()) });
  await p.waitForFunction((n) => document.querySelectorAll(".treeItem").length === n, ++scripts);
  await p.waitForTimeout(150);
  same("header and footer survive export and import", [await sides(2, "header"), await sides(2, "footer")].join(), before);
  ok("so does the header of the first page", (await p.locator(".sheet").first().locator(".header img").count()) === 1);
  ok("the page is numbered once", (await p.locator(".sheet .label").count()) === 0);
  const paper = await printed();
  ok(
    "print has them, too",
    paper.length === 2 && paper[0].includes("Page 1 of 2") && /Harbour <b>\s+Episode 1\s+Draft[\s\S]*two[\s\S]*Page 2 of 2/.test(paper[1]),
    paper.join(" / "),
  );
  await p.click("#newScript");
  await p.waitForTimeout(100);
  ok("another script has none of it", (await p.locator(".running").count()) === 0);
  await p.waitForTimeout(700);
  await p.reload();
  await p.locator(".treeItem", { hasText: "script" }).nth(1).click();
  await p.waitForSelector(".running.footer");
  ok("they are saved with the script", (await sides(2, "footer")).endsWith("Page 2 of 2"));
  const long = Array.from({ length: 60 }, (_, i) => paragraph(text(`Line ${i} ${"and some more words ".repeat(i % 23)}`))).join("");
  const rows = table([9000], ...Array.from({ length: 50 }, (_, i) => cell(`Row ${i} ${"of the table ".repeat(i % 9)}`)));
  scripts = await p.locator(".treeItem").count();
  await open(long + rows + long + section.replace("<w:titlePg/>", ""), "", running);
  const count = await p.locator(".sheet").count();
  const everyPage = await printed();
  const wrong = everyPage.filter((page, i) => !new RegExp(`^\\s*Harbour <b>[\\s\\S]*Page ${i + 1} of ${count}\\s*$`).test(page));
  ok(
    "print has them at the top and bottom of every page",
    everyPage.length === count && !wrong.length,
    `${count} pages, ${everyPage.length} in print. ${wrong[0] ?? ""}`,
  );
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
