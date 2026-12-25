// The light and the dark look: the switch, that it is remembered, readable text colours, and white paper in print.
const { ok, openApp, run } = require("./lib.cjs");

/** Contrast between two colours, as WCAG counts it (4.5 is enough for small text). Read from the painted pixel. */
const contrast = (page, selector) =>
  page.evaluate((s) => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const light = (color) => {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data]
        .slice(0, 3)
        .map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const el = document.querySelector(s);
    const own = getComputedStyle(el);
    const behind =
      own.backgroundColor === "rgba(0, 0, 0, 0)" ? getComputedStyle(document.querySelector(".sheet")).backgroundColor : own.backgroundColor;
    const [a, b] = [light(own.webkitTextFillColor), light(behind)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }, selector);

run(async () => {
  const { page: p, errors } = await openApp({ colorScheme: "dark" });
  const look = () => p.evaluate(() => document.documentElement.dataset.theme);
  const background = (selector) => p.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundColor, selector);
  ok("starts like the Mac", (await look()) === "dark");
  await p.emulateMedia({ colorScheme: "light" });
  const follows = await p
    .waitForFunction(() => document.documentElement.dataset.theme === "light", null, { timeout: 5000 })
    .then(
      () => true,
      () => false,
    );
  ok("follows the Mac until a look is picked", follows);
  const lightPage = await background("body");

  await p.click("#themeBtn");
  ok("the button switches to dark", (await look()) === "dark" && (await background("body")) !== lightPage);
  ok("the button says where it leads", /light/.test(await p.getAttribute("#themeBtn", "aria-label")));
  await p.waitForTimeout(1000); // saving waits for a pause
  await p.reload();
  await p.waitForTimeout(1000);
  ok("the picked look stays after a reload", (await look()) === "dark");

  await p.click("#newScript");
  const html =
    '<p><span class="a" style="color: #2f4f7f">Ink blue</span></p><p><span style="color: #000080">Navy</span></p>' +
    '<p><span style="background-color: yellow">Marked</span></p>';
  await p.evaluate((h) => window.__stp.editor.commands.setContent(h), html);
  for (const [name, selector] of [
    ["ink blue", ".prose p:nth-child(1) span"],
    ["Word's navy", ".prose p:nth-child(2) span"],
    ["highlighted text", ".prose p:nth-child(3) span"],
  ]) {
    const value = await contrast(p, selector);
    ok(`${name} is readable on a dark page`, value >= 4.5, value.toFixed(1));
  }
  ok("the script keeps its colours", /#2f4f7f|rgb\(47, 79, 127\)/.test(await p.evaluate(() => window.__stp.editor.getHTML())));

  await p.emulateMedia({ media: "print" });
  const ink = await p.evaluate(() => getComputedStyle(document.querySelector(".prose")).color);
  ok("print is dark text on white", ink === "rgb(28, 28, 30)", ink);
  await p.emulateMedia({ media: "screen" });
  await p.click("#themeBtn");
  ok("and back to light", (await look()) === "light" && (await background("body")) === lightPage);
  ok("no errors in the page", errors.length === 0, errors.join(" | "));
});
