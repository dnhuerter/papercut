// Import from a link: paste it, watch the progress, find the recording in the folder.
// A small web server in this file stands in for the internet. Run: npm run test:e2e links.cjs
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { ok, skip, openApp, run } = require("./lib.cjs");
const REC = process.env.REC;
const TALK = fs.readFileSync(path.resolve(__dirname, "../examples/demo/audio/Voxpop_Market.wav"));

const installed = (program, flag) => {
  try {
    execFileSync(program, [flag], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

/** Serves /talk.wav, the second half only after `finish()`, so the test can look at a running import. */
async function serveTalk() {
  let finish;
  const finished = new Promise((r) => (finish = r));
  const server = http.createServer(async (request, response) => {
    if (request.url !== "/talk.wav") return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": TALK.length });
    const half = TALK.length >> 1;
    response.write(TALK.subarray(0, half));
    await finished;
    response.end(TALK.subarray(half));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}`, finish };
}

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(10000);
  const status = () => p.locator("#linkStatus");
  const paste = async (link) => {
    await p.fill("#linkInput", link);
    await p.keyboard.press("Enter");
  };

  await p.keyboard.press("Control+j");
  await p.click(`tr[data-dir="${REC}"]`);
  await p.click("#linkBtn");
  ok("the button opens the field, ready to paste", await p.evaluate(() => document.activeElement?.id === "linkInput"));
  await paste("not a link");
  await status().filter({ hasText: "not a web link" }).waitFor();
  ok("something else than a link is refused", true);

  if (!installed("yt-dlp", "--version") || !installed("ffmpeg", "-version")) return skip("import", "yt-dlp or ffmpeg is not installed");
  const web = await serveTalk();

  await paste(`${web.url}/missing.wav`);
  await status().filter({ hasText: "404" }).waitFor();
  ok("a failure says why and keeps the link", (await p.inputValue("#linkInput")).endsWith("/missing.wav"), await status().textContent());

  await paste(`${web.url}/talk.wav`);
  await status()
    .filter({ hasText: /Downloading \d/ })
    .waitFor();
  ok("progress is shown", await p.isDisabled("#linkInput"), await status().textContent());
  await p.click('tr[data-dir$="/Interviews"]');
  await p.waitForSelector('tr[data-file$="Voxpop_Market.wav"]');
  ok("another folder shows no import", await p.isHidden("#linkForm"));
  await p.click(`tr[data-dir="${REC}"]`);
  await status()
    .filter({ hasText: /Downloading \d/ })
    .waitFor();
  ok("the import is still there after coming back", true);

  web.finish();
  await p.waitForSelector(`tr[data-file="${REC}/talk.wav"]`);
  ok("the recording appears in the folder", true);
  ok("the message names it", /Imported talk\.wav/.test(await p.textContent("#toast")), await p.textContent("#toast"));
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
