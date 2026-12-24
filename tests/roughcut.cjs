// Rough cut export end to end with the demo episode.
// Run it with `npm run test:e2e`, which starts a separate service with temporary data.
// By hand: node tests/roughcut.cjs   (STP_URL=http://127.0.0.1:8790/ PLAYWRIGHT=... CHROME=... SHOT=out.png)
const path = require("node:path");
const fs = require("node:fs");
const { ok, skip, openApp, run } = require("./lib.cjs");
const AUDIO = path.resolve(__dirname, "../examples/demo/audio");

run(async () => {
  const { page: p, errors } = await openApp({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: process.env.SHOT ? 2 : 1 });

  // a fresh script: text, a clip with an inner cut, text, a second recording, a passage used twice
  await p.evaluate(() => document.querySelector("#newScript").click());
  await p.waitForTimeout(300);
  const iv = `${AUDIO}/Interview_Jonas_Reed.wav`,
    vp = `${AUDIO}/Voxpop_Market.wav`;
  const clip = (source, name, start, end, text, segments = null, speaker = null) => ({
    type: "clip",
    attrs: { source, name, start, end, text, speaker, segments, meta: { id: Math.random().toString(36).slice(2) } },
  });
  await p.evaluate(
    ({ c1, c2, c3 }) => {
      window.__stp.editor.commands.setContent({
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Cold open" }] },
          { type: "paragraph", content: [{ type: "text", text: "Welcome to Signal and Noise. Tonight: the night the signal went quiet." }] },
          { type: "paragraph", content: [c1] },
          { type: "paragraph", content: [{ type: "text", text: "Down at the market, people still talk about it. " }, c2] },
          { type: "paragraph", content: [{ type: "text", text: "Once more: " }, c3] },
        ],
      });
    },
    {
      c1: clip(iv, "Interview_Jonas_Reed.wav", 4.6, 8.2, "Nineteen, to be exact.", [
        { start: 4.6, end: 6.0 },
        { start: 6.5, end: 8.2 },
      ]),
      c2: clip(vp, "Voxpop_Market.wav", 0.5, 5.0, "At the market"),
      c3: clip(iv, "Interview_Jonas_Reed.wav", 5.0, 7.0, "to be exact"),
    },
  );
  await p.waitForTimeout(300);

  await p.click("#exportBtn");
  await p.waitForTimeout(200);
  ok("menu offers the rough cut", await p.locator('[data-export="aaf"]').isVisible());
  await p.click('[data-export="aaf"]');
  await p.waitForSelector(".rcSheet");
  await p.waitForFunction(() => /ready|failed/.test(document.querySelector("#rcTitle")?.textContent || ""), null, { timeout: 60000 });
  const title = await p.textContent("#rcTitle");
  ok("export finishes", /ready/.test(title), `${title} ${(await p.textContent(".rcBody")).slice(0, 200)}`);
  const text = await p.textContent(".rcBody");
  ok("summary counts 3 clips and 2 tracks", /3 clips · 2 tracks/.test(text), text.slice(0, 80));
  ok("flags the passage used twice", /Used twice: clip 1 and clip 3/.test(text));
  ok("tracks are in sync", /exactly \d+ samples/.test(text));
  // Without pyaaf2 the export still writes tracks, mix and cut list and says the AAF is missing.
  const noAaf = /No AAF written/.test(text);
  if (noAaf) skip("AAF written", "pyaaf2 is not installed for the export");
  else ok("AAF written", /\.aaf/.test(text));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  const exportsDir = await p.evaluate(async () => {
    const h = await (await fetch("/api/health")).json();
    return h.exports || `${h.home}/exports`;
  });
  const dirs = fs
    .readdirSync(exportsDir)
    .map((d) => path.join(exportsDir, d))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  const latest = dirs[0];
  const files = fs.readdirSync(latest);
  ok(
    noAaf ? "folder holds mix, cut list, tracks" : "folder holds AAF, mix, cut list, tracks",
    (noAaf || files.some((f) => f.endsWith(".aaf"))) &&
      files.some((f) => f.endsWith("Mix.wav")) &&
      files.includes("Cut list.txt") &&
      files.includes("Tracks"),
    files.join(", "),
  );
  ok("no leftovers", !files.some((f) => f.startsWith(".")), files.join(", "));
  const cut = fs.readFileSync(path.join(latest, "Cut list.txt"), "utf8");
  ok("heading is not spoken", !/Cold open/.test(cut));
  ok("script text becomes a gap", /\[script\] Welcome to Signal and Noise/.test(cut));
  await p.keyboard.press("Escape");
  ok("Escape closes the sheet", (await p.locator(".rcSheet").count()) === 0);
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
