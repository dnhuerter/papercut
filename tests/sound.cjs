// The sound output rests while nothing plays, and wakes up for the next clip. macOS takes the sound from an app
// that is silent in the background; only an output that starts again gets it back. Run: npm run test:e2e sound.cjs
const { ok, openApp, run } = require("./lib.cjs");
const CLIP = { source: `${process.env.REC}/Gong.wav`, name: "Gong.wav", start: 0, end: 1, text: "Gong", speaker: null, segments: null, meta: null };

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(8000);
  await p.evaluate(() => {
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor() {
        super();
        window.output = this;
      }
    };
  });
  const until = (state) => p.waitForFunction((state) => window.output?.state === state, state);
  const button = (label) => p.locator(`#readPlay[aria-label="${label}"]`).waitFor();

  await p.click("#emptyNew");
  await p.evaluate((clip) => window.__stp.editor.commands.setContent(`<p><span data-clip='${JSON.stringify(clip)}'></span></p>`), CLIP);
  const play = async () => {
    await p.evaluate(() => window.__stp.editor.commands.setTextSelection(1));
    await p.click("#readPlay");
  };
  await play();
  await button("Stop");
  await until("running");
  await button("Play");
  await until("suspended");
  ok("the output rests after the last sound", true);

  const before = await p.evaluate(() => window.output.currentTime);
  await play();
  await until("running");
  // a page in the background draws no pictures
  await p.evaluate(() => (window.requestAnimationFrame = () => 0));
  await button("Play");
  ok("the next clip plays to its end, also in the background", (await p.evaluate(() => window.output.currentTime)) - before >= 1);
  await until("suspended");
  ok("and the output rests again", true);
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
