// Quotes with a link get their clip without a click. A small web server stands in for the internet
// and whisper_stand_in.py for Whisper. Run: npm run test:e2e linked.cjs
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { ok, skip, openApp, clips, cursorAt, run } = require("./lib.cjs");
const TALK = fs.readFileSync(path.resolve(__dirname, "../examples/demo/audio/Interview_Jonas_Reed.wav"));
const CONFIG = path.join(path.dirname(process.env.REC), "data", "config.json");
const SAID = "It was the most peaceful silence I have ever heard.";

const installed = (program, flag) => {
  try {
    execFileSync(program, [flag], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

async function serve() {
  const web = { downloads: 0 };
  web.finished = new Promise((r) => (web.finish = r));
  const server = http.createServer(async (request, response) => {
    if (request.url === "/article") return response.writeHead(200, { "Content-Type": "text/html" }).end("<p>Only text</p>");
    if (request.method === "GET") web.downloads++;
    if (request.method === "GET" && request.url === "/slow.wav") await web.finished;
    response.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": TALK.length });
    response.end(request.method === "GET" ? TALK : undefined);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  web.url = `http://127.0.0.1:${server.address().port}`;
  return web;
}

run(async () => {
  if (!installed("yt-dlp", "--version") || !installed("ffmpeg", "-version")) return skip("links", "yt-dlp or ffmpeg is not installed");
  fs.writeFileSync(CONFIG, JSON.stringify({ ...JSON.parse(fs.readFileSync(CONFIG)), whisperPython: path.join(__dirname, "whisper_stand_in.py") }));
  const web = await serve();
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(15000);
  const write = (html) => p.evaluate((c) => window.__stp.editor.commands.setContent(c), html);
  const untilClips = (n) => p.waitForFunction((n) => document.querySelectorAll(".prose .audioPill").length === n, n);
  const paragraphs = () => p.evaluate(() => window.__stp.editor.getJSON().content.map((n) => n.content?.map((c) => c.type).join("+") ?? ""));

  await p.click("#emptyNew");
  await write(
    `<p>MOD: More in this article: ${web.url}/article</p><p>O-Ton Jonas: ${SAID} <a href="${web.url}/talk.wav">Link</a></p><p>MOD: Good night.</p>`,
  );
  await untilClips(1);
  const [clip] = await clips(p);
  ok("the clip has the words of the recording", clip.text.toLowerCase().includes("most peaceful silence") && clip.end > clip.start, clip.text);
  ok(
    "it takes the place of the words, and the label and link stay",
    (await paragraphs()).join() === "text,text+text,clip,text",
    (await paragraphs()).join(),
  );
  const label1 = await p.locator(".prose > p").nth(1).textContent();
  ok("nothing else is left of the line", label1 === "O-Ton Jonas: Link", label1);
  ok("the message names the recording", /Inserted a quote from talk\.wav/.test(await p.textContent("#toast")));
  const played = await p.evaluate((path) => fetch(`/api/audio?${new URLSearchParams({ path })}`).then((r) => r.ok), clip.source);
  ok("its sound can be played", played);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  const first = web.downloads;
  await p.keyboard.press("Escape");
  await p.evaluate(() => window.__stp.editor.commands.undo());
  await p.waitForTimeout(2500);
  ok("undo takes the clip away, and it stays away", (await clips(p)).length === 0);
  ok("and brings the words back", (await p.textContent(".prose")).includes(SAID));

  // typed by hand: nothing happens before the line is finished
  await cursorAt(p, "end");
  await p.keyboard.press("Enter");
  await p.keyboard.type(`O-Ton Jonas: ${web.url}/talk.wav I walked up to the roof`);
  await p.waitForTimeout(2500);
  ok("a line that is being written waits", (await clips(p)).length === 0);
  await p.keyboard.type(" with a torch.");
  await p.keyboard.press("Enter");
  await untilClips(1);
  ok("and gets its clip when the cursor leaves it", /torch/.test((await clips(p))[0].text));
  ok("the same link is downloaded once", web.downloads === first, String(web.downloads));

  // the cursor often stays where the link was pasted
  const pasted = "I knew every hum of that building";
  await write(`<p>O-Ton ( ${web.url}/talk.wav)</p><p><em>„${pasted}"</em></p><p>MOD: Good night.</p>`);
  await p.evaluate(() => window.__stp.editor.commands.focus(12));
  await p.waitForFunction(() => document.querySelector(".prose .audioPill")?.textContent.includes("hum of"));
  ok("a line with the cursor gets its clip when nothing is written for a while", await p.evaluate(() => window.__stp.editor.isFocused));

  await write(`<p>O-Ton Jonas: These words were never said by anyone here. ${web.url}/talk.wav</p><p>MOD: Good night.</p>`);
  await p.locator("#toast", { hasText: "not in the recording" }).waitFor();
  ok("words that were not said get no clip, and a message", (await clips(p)).length === 0);
  await write(`<p>O-Ton Jonas: ${SAID} ${web.url}/article</p><p>MOD: Good night.</p>`);
  await p.locator("#toast", { hasText: "no recording behind" }).waitFor();
  ok("a link without a recording says so", true);

  // the words are not written yet: all of the recording, and later their passage
  const other = `<p></p><p><span data-clip='${JSON.stringify({ ...clip, text: "Another clip", meta: null })}'></span></p>`;
  const label = `<p>O-Ton (<a href="${web.url}/talk.wav?t=5)">${web.url}/talk.wav?t=5)</a></p>`;
  await write(`${label}${other}<p>MOD: Good night.</p>`);
  await untilClips(2);
  const [whole] = await clips(p);
  ok("a label with a link gets all of the recording, from the time in the link", whole.start === 5 && whole.end > 25, `${whole.start}-${whole.end}`);
  ok("its bubble shows the name", whole.text === "♪ talk" && (await paragraphs())[1] === "clip", whole.text);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace(".png", "-whole.png") });
  const end = await p.evaluate(() => window.__stp.editor.state.doc.firstChild.nodeSize - 1);
  await p.evaluate((end) => window.__stp.editor.chain().focus(end).run(), end);
  await p.keyboard.press("Enter");
  await p.keyboard.type("It was the most peaceful silence I have ever heard.");
  await p.evaluate(() => window.__stp.editor.commands.focus("end"));
  await p.waitForFunction(() => /peaceful/.test(document.querySelector(".prose .audioPill")?.textContent));
  ok(
    "the passage takes its place when the words are written",
    (await paragraphs()).slice(0, 2).join() === "text+text,clip" && (await clips(p)).length === 2,
  );

  // the words are the user's: they only go when the clip has them all
  const differs = "I knew every single hum of that old building";
  await write(`<p>O-Ton Jonas (${web.url}/talk.wav?a):</p><p>${differs}</p><p>MOD: Good night.</p>`);
  await p.locator("#toast", { hasText: "Your text stays" }).waitFor();
  ok("words that differ stay above the clip", (await p.textContent(".prose")).includes(differs) && (await clips(p)).length === 1);

  await write(`<p>O-Ton Jonas: <a href="${web.url}/talk.wav?b">${SAID}</a></p><p>MOD: Good night.</p>`);
  await untilClips(1);
  ok("words that are the link stay, or it would be lost", (await p.textContent(".prose")).includes(`Jonas: ${SAID}`));

  // a download takes a while, and the user goes on in another script
  await write(`<p>O-Ton ( ${web.url}/slow.wav)</p><p><em>„${pasted}"</em></p>`);
  await p.waitForFunction(() => /Quote from link/.test(document.querySelector("#pageMeta").textContent));
  const id = await p.evaluate(() => document.querySelector(".treeItem.active").dataset.script);
  await p.click("#newScript");
  web.finish();
  await p.waitForFunction(() => !/Quote from link/.test(document.querySelector("#pageMeta").textContent));
  ok("another script stays as it is", (await clips(p)).length === 0);
  await p.click(`[data-script="${id}"]`);
  await p.waitForFunction(() => document.querySelector(".prose .audioPill")?.textContent.includes("hum of"));
  ok("the clip is there when the first script is opened again", true);
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
