// Shared by the browser tests: PASS/FAIL lines, the browser, and the clips in the open script.
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const JSZip = require("jszip");

let failed = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? `  · ${extra}` : ""}`);
  if (!cond) failed++;
};
const skip = (name, why) => console.log(`SKIP  ${name}  · ${why}`);

/** Opens the app; `errors` collects everything the page throws. */
async function openApp(options = {}) {
  const browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, ...options });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(process.env.STP_URL || "http://127.0.0.1:8790/");
  await page.waitForTimeout(1000);
  return { browser, page, errors };
}

const clips = (page) =>
  page.evaluate(() => {
    const found = [];
    window.__stp.editor.state.doc.descendants((n, pos) => {
      if (n.type.name === "clip") found.push({ pos, ...n.attrs });
    });
    return found;
  });

/** Puts the cursor at the "start" or "end" of the script. The editor takes the focus a moment later, keys pressed before are lost. */
async function cursorAt(page, place) {
  await page.evaluate((to) => window.__stp.editor.commands.focus(to), place);
  await page.waitForFunction(() => window.__stp.editor.view.hasFocus());
}

const NAMESPACES = [
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"',
].join(" ");

/** A small Word file for the import: the paragraphs and styles in Word's own XML, and other parts by their path. */
async function word(paragraphs, styles = "", parts = {}) {
  const main = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const zip = new JSZip();
  zip.file("word/document.xml", `<w:document ${NAMESPACES}><w:body>${paragraphs}</w:body></w:document>`);
  zip.file("word/styles.xml", `<w:styles xmlns:w="${main}">${styles}</w:styles>`);
  for (const [path, content] of Object.entries(parts)) {
    if (content === null) zip.remove(path);
    else zip.file(path, content);
  }
  return { name: "script.docx", mimeType: "application/octet-stream", buffer: await zip.generateAsync({ type: "nodebuffer" }) };
}

/** Ends the run: a crash counts as a failure, too. */
function run(test) {
  test()
    .catch((e) => ok("test runs to the end", false, e.stack))
    .finally(() => {
      console.log(failed ? `${failed} failed` : "all passed");
      process.exit(failed ? 1 : 0);
    });
}

module.exports = { ok, skip, openApp, clips, cursorAt, word, NAMESPACES, run };
