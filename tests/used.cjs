// Passages that are already in a script: grey in the transcript and the waveform, in both looks. So is a selection, only stronger.
const fs = require("node:fs");
const path = require("node:path");
const { ok, openApp, run } = require("./lib.cjs");
const FOLDER = `${process.env.REC}/Interviews`;
const SCRIPT = fs.readFileSync(path.resolve(__dirname, "../examples/demo/signal-and-noise-ep1.md"), "utf8").replaceAll("examples/demo/audio", FOLDER); // the clips point to the test's own recordings
const RED = 12; // how far red is above green: the greys stay below, the lightest red is above

/** How red the first used word, its underline, and the waveform's background at one word are. */
const redness = (page, wordInWave) =>
  page.evaluate((index) => {
    const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const above = ([r, g]) => r - g;
    const painted = (color) => {
      paint.fillStyle = getComputedStyle(document.body).backgroundColor;
      paint.fillRect(0, 0, 1, 1);
      paint.fillStyle = color;
      paint.fillRect(0, 0, 1, 1);
      return above(paint.getImageData(0, 0, 1, 1).data);
    };
    const word = getComputedStyle(document.querySelector("#transcript .used"));
    const wave = document.getElementById("ovCanvas");
    const words = document.querySelectorAll("#transcript [data-i]").length;
    const x = Math.round((wave.width * (index + 0.5)) / words);
    const pixel = wave.getContext("2d").getImageData(x, 2, 1, 1).data;
    return {
      word: painted(word.backgroundColor),
      line: painted(word.boxShadow.match(/^\S+\(.*?\)/)[0]),
      wave: painted(`rgb(${pixel[0]} ${pixel[1]} ${pixel[2]} / ${pixel[3] / 255})`),
      drawn: pixel[3] > 0,
    };
  }, wordInWave);

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  await p.setInputFiles("#importInput", { name: "demo.md", mimeType: "text/markdown", buffer: Buffer.from(SCRIPT) });
  await p.waitForSelector(".prose .audioPill");
  await p.click("#recordingsBtn");
  await p.click(`tr[data-dir="${process.env.REC}"]`);
  await p.click(`tr[data-dir="${FOLDER}"]`);
  await p.click(`tr[data-file="${FOLDER}/Interview_Jonas_Reed.wav"]`);
  await p.waitForSelector("#transcript .used");
  await p.waitForTimeout(500);

  for (const look of ["dark", "light"]) {
    const { word, line, wave, drawn } = await redness(p, 5);
    const values = JSON.stringify({ word, line, wave });
    ok(`${look}: used words are grey`, word < RED && line < RED, values);
    ok(`${look}: used passages in the waveform are grey`, drawn && wave < RED, values);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${look}.png` });
    await p.click("#themeBtn");
    await p.waitForTimeout(400);
  }

  const words = p.locator("#transcript [data-i]");
  const brightness = () =>
    p.evaluate(() => {
      const wave = document.getElementById("ovCanvas");
      const x = Math.round((wave.width * 5.5) / document.querySelectorAll("#transcript [data-i]").length);
      return wave.getContext("2d").getImageData(x, 2, 1, 1).data[3]; // how strong the band is
    });
  const before = await brightness();
  const [first, last] = [await words.nth(0).boundingBox(), await words.nth(10).boundingBox()];
  await p.mouse.move(first.x + 1, first.y + first.height / 2);
  await p.mouse.down();
  await p.mouse.move(last.x + last.width - 1, last.y + last.height / 2, { steps: 10 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  const { wave } = await redness(p, 5);
  ok("a selection on a used passage is grey, too", wave < RED, String(wave));
  ok("and stands out from it", (await brightness()) !== before);
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/selected.png` });
  ok("no errors in the page", errors.length === 0, errors.join(" | "));
});
