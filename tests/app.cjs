// Everything around the clips: writing, comments, scripts and folders, browsing recordings,
// searching and markers. Run it with `npm run test:e2e`.
const fs = require("node:fs");
const path = require("node:path");
const { ok, openApp, run } = require("./lib.cjs");
const REC = process.env.REC;
const SCRIPT = path.resolve(__dirname, "../examples/demo/signal-and-noise-ep1.docx");

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const count = (selector) => p.locator(selector).count();
  const text = (selector) => p.locator(selector).first().textContent();
  const has = (name) => p.evaluate((c) => document.body.classList.contains(c), name);
  /** Waits until a condition in the page holds. */
  const until = (name, check, arg) =>
    p.waitForFunction(check, arg).then(
      () => ok(name, true),
      () => ok(name, false),
    );

  /** Deep folders with long names, more than the path has room for. */
  async function longPath() {
    const names = [
      "Podcasts and other shows",
      "Signal and Noise",
      "Season 1 with extras",
      "Episode 1 - The night shift",
      "Material from the station",
    ];
    fs.mkdirSync(path.join(REC, ...names), { recursive: true });
    await p.click(".projRow");
    for (const name of names) await p.click(`tr[data-name="${name.toLowerCase()}"]`);
    await p.waitForFunction((name) => document.querySelector(".crumb.cur")?.textContent === name, names.at(-1));
    const cut = () => p.$$eval("#srcCrumbs .crumb", (all) => all.filter((c) => c.offsetWidth && c.scrollWidth > c.clientWidth + 1).length);
    ok("a long path keeps its names readable", (await cut()) === 0 && (await p.isVisible("#crumbDots")));
    await p.click("#crumbDots");
    ok("the menu holds the folders above", (await text("#crumbMenu button")) === "★ recordings", await text("#crumbMenu button"));
    await p.click("#srcFull");
    await until("with more room the path is whole", () => !document.querySelector("#crumbDots"));
    await p.click("#srcFull");
    await p.click("#crumbDots");
    await p.click("#crumbMenu button >> nth=1");
    await until("the menu leads to a folder above", () => document.querySelector(".crumb.cur")?.textContent === "Podcasts and other shows");
    await p.click('.crumb[data-path=""]');
    await p.click(".projRow");
    await p.waitForFunction(() => /transcribed/.test(document.querySelector("#queueInfo")?.textContent || ""));
    fs.rmSync(path.join(REC, names[0]), { recursive: true });
  }

  // writing
  await p.click("#emptyNew");
  await p.keyboard.type("My script");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".prose.ProseMirror-focused");
  await p.keyboard.type("Hello there");
  await p.keyboard.press("Shift+Home");
  await p.click('[data-cmd="bold"]');
  ok("bold from the toolbar", (await text(".prose strong")) === "Hello there");
  await p.selectOption("#styleSelect", "2");
  ok("heading shows in the outline", (await text("#outline .t")) === "Hello there");
  ok("word count", /^4 words/.test(await text("#stats")), await text("#stats"));

  // comments
  await p.click("#commentBtn");
  await p.keyboard.type("Louder?");
  await p.keyboard.press("Enter");
  ok("comment is saved", (await text(".commentBody")) === "Louder?" && (await count(".commentAnchor")) === 1);
  await p.click('[data-act="resolve"]');
  ok("comment is resolved", (await count(".commentCard.resolved")) === 1);
  await p.click('[data-act="delete"]');
  ok("comment is deleted with its anchor", (await count(".commentCard")) === 0 && (await count(".commentAnchor")) === 0);

  // quitting the Mac app
  await p.locator(".prose").press(process.platform === "darwin" ? "Meta+ArrowRight" : "End");
  await p.keyboard.type("!");
  const quit = await p.evaluate(() => window.scripttopod.leave());
  const onDisk = await p.evaluate(async () => JSON.stringify(await (await fetch("/api/state")).json()));
  ok("quitting saves the last word first", quit.saved && !quit.busy && onDisk.includes("Hello there!"), JSON.stringify(quit));

  // scripts and folders
  await p.click("#newFolder");
  await p.keyboard.type("Season 1");
  await p.keyboard.press("Enter");
  ok("folder is named", (await text(".folderRow .name")) === "Season 1");
  await p.click(".treeItem .more");
  await p.click('[data-ctx="move"]:not([data-to=""])');
  ok("script moves into the folder", (await count(".folder .treeItem")) === 1);
  await p.click(".treeItem .more");
  await p.click('[data-ctx="duplicate"]');
  ok("script is duplicated", (await count(".treeItem")) === 2);
  await p.click(".treeItem .more");
  await p.click('[data-ctx="delete"]');
  ok("script is deleted", (await count(".treeItem")) === 1);
  await p.click("#toast button");
  ok("deleting can be undone", (await count(".treeItem")) === 2);
  await p.setInputFiles("#importInput", SCRIPT);
  await p.waitForSelector(".audioPill");
  ok("Word import keeps headings", (await count("#outline li")) === 5, String(await count("#outline li")));
  await p.fill("#search", "signal");
  ok("search filters the scripts", (await count(".treeItem")) === 1);
  await p.fill("#search", "");
  const [file] = await Promise.all([p.waitForEvent("download"), p.click("#exportBtn").then(() => p.click('[data-export="txt"]'))]);
  ok("plain text export", /\.txt$/.test(file.suggestedFilename()), file.suggestedFilename());

  // browsing recordings
  /** Where the buttons at both edges are, once the panels stand still. */
  const buttons = async () => {
    await p.waitForTimeout(400);
    return p.$$eval(".corner", (all) => all.map((b) => `${b.getBoundingClientRect().x},${b.getBoundingClientRect().y}`).join(" "));
  };
  const bothClosed = await p.click("#sidebarBtn").then(buttons);
  await p.keyboard.press("Control+j");
  ok("recordings panel opens", await has("srcOpen"));
  const recordingsOpen = await buttons();
  const bothOpen = await p.click("#sidebarBtn").then(buttons);
  ok("buttons stay in place when the panels open", recordingsOpen === bothClosed && bothOpen === bothClosed, `${bothClosed} / ${bothOpen}`);
  const covered = await p.$$eval(
    ".corner",
    (all) =>
      all.filter((b) => {
        const box = b.getBoundingClientRect();
        return !b.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      }).length,
  );
  ok("open panels leave the buttons free", covered === 0);
  await p.click(`tr[data-dir="${REC}"]`);
  await until("folder shows its transcripts", () => /2 of 3 transcribed/.test(document.querySelector("#queueInfo")?.textContent || ""));
  await p.click("#pinBtn");
  await until("folder becomes a project", () => /Project/.test(document.querySelector("#pinBtn.on")?.textContent || ""));
  await p.fill("#srcFilter", "gong");
  ok(
    "filter hides other rows",
    !(await p.locator('tr[data-name="interviews"]').isVisible()) && (await p.locator('tr[data-name="gong.wav"]').isVisible()),
  );
  ok("the filter hides a heading without rows", !(await p.locator(".groupHead", { hasText: "Folders" }).isVisible()));
  await p.fill("#srcFilter", "nothing like this");
  ok("the filter hides nonmatching names", !(await p.locator("tr[data-name]:visible").count()));
  await p.click('.crumb[data-path=""]');
  await p.click(".projRow");
  await p.click(`tr[data-file="${REC}/Gong.wav"]`);
  await until("a file without a transcript says so", () => /No transcript yet/.test(document.querySelector("#transcript")?.textContent || ""));

  await p.click("#srcBack");
  await until("back leads to the folder and marks the recording", () => document.querySelector("tr.cameFrom")?.dataset.name === "gong.wav");
  await p.click("#srcBack");
  await until("back leads on to the start and marks the project", () => document.querySelector("tr.cameFrom")?.matches(".projRow"));
  ok("the start has no back button", await p.isHidden("#srcBack"));
  await longPath();

  // counting the recordings below a folder can take long, so it ends when the user goes on
  await p.route("**/api/queue?*", () => {}); // never answers
  const leaving = [
    ["a recording", () => p.click(`tr[data-file="${REC}/Gong.wav"]`)],

    ["another folder", () => p.click('.crumb[data-path=""]')],
  ];
  for (const [place, leave] of leaving) {
    const counting = p.waitForRequest("**/api/queue?*");
    await p.click('.crumb[data-path=""]');
    await p.click(".projRow");
    const request = await counting;
    const ended = p.waitForEvent("requestfailed", { predicate: (r) => r === request, timeout: 2000 });
    await leave();
    await ended.then(
      () => ok(`counting ends on the way to ${place}`, true),
      () => ok(`counting ends on the way to ${place}`, false),
    );
  }
  await p.unroute("**/api/queue?*");

  // searching all transcripts

  ok("one search field", !(await count("#searchRecBtn")));
  await p.fill("#srcFilter", "every hum");
  await p.waitForSelector(".tHit .tTime");
  ok("search finds what was said", /1 exact hit in 1 of 2/.test(await text(".tCount")), await text(".tCount"));
  await p.click(".tHit");
  await until("a hit opens the recording at that word", () => document.querySelector("#transcript .now")?.textContent === "every");

  // one recording: search, markers, playback, full view
  await p.fill("#recSearch", "the night");
  ok("search inside the transcript", /^\d\/\d$/.test(await text("#hitCount")) && (await count("#transcript .hit")) >= 2, await text("#hitCount"));
  ok(
    "the word at the playhead is grey, not red",
    await p.evaluate(() => {
      const [r, g, b] = getComputedStyle(document.querySelector("#transcript .now")).backgroundColor.match(/\d+/g).map(Number);
      return Math.max(r, g, b) - Math.min(r, g, b) < 20;
    }),
  );
  ok("no chapters, and no room taken without markers", !(await count(".chapters")) && !(await p.isVisible("#markers")));
  await p.click("#markBtn");
  await p.keyboard.type("Good line");
  ok("marker action above waveform", (await p.isVisible(".recHead #markBtn")) && !(await count(".player #markBtn")));
  ok("marker with a note", (await p.inputValue(".mNote")) === "Good line");
  await p.click("#playBtn");
  await until("recording plays", () => document.querySelector("#playBtn.playing") && document.querySelector("#tNow").textContent !== "00:00:00");
  await p.click("#playBtn");
  const before = errors.length;
  await p.evaluate(() => {
    const button = document.querySelector("#playBtn");
    document.querySelector("#transcript [data-i]").click(); // after a jump the sound has to load first
    for (let i = 0; i < 4; i++) button.click();
  });
  await p.waitForTimeout(300);
  ok("play and pause faster than the sound loads", !(await count("#playBtn.playing")) && errors.length === before, errors.slice(before).join(" | "));
  await p.keyboard.press("Control+Shift+j");
  ok("full view", await has("srcFull"));
  await p.keyboard.press("Control+Shift+j");
  await p.click(".crumb >> text=Interviews");
  ok(
    "breadcrumb leads back to the folder",
    (await p
      .locator("tr[data-file]")
      .first()
      .waitFor()
      .then(() => count("tr[data-file]"))) === 2,
  );

  // single files from the Mac's dialog; the dialog itself only exists on a Mac, so its answer is made up here
  const elsewhere = path.join(path.dirname(REC), "elsewhere");
  const takes = ["Take 1.wav", "Take 2.wav"].map((name) => path.join(elsewhere, name));
  fs.mkdirSync(elsewhere);
  for (const take of takes) fs.copyFileSync(path.join(REC, "Gong.wav"), take);
  const pick = async (files) => {
    const config = path.join(path.dirname(REC), "data", "config.json");
    fs.writeFileSync(config, JSON.stringify({ ...JSON.parse(fs.readFileSync(config, "utf8")), recordings: files }));
    await p.route("**/api/pick-recordings", (r) => r.fulfill({ json: { folders: [], files } }), { times: 1 });
    await p.click("#addRecBtn");
  };
  await pick(takes.slice(0, 1));
  await until("one picked file opens", () => /Take 1/.test(document.querySelector(".recHead h2")?.textContent || ""));
  await p.click('.crumb[data-path=""]');
  await p.waitForSelector("#openBtn");
  await pick(takes);
  await until("several picked files are listed", () => document.querySelectorAll("tr[data-file]").length === 2);
  await p.click(`tr[data-file="${takes[0]}"] .unlist`);
  await until("a picked file can be taken off the list", () => document.querySelectorAll("tr[data-file]").length === 1);
  ok("the file itself stays", fs.existsSync(takes[0]));
  await p.click(`tr[data-dir="${REC}"]`);
  await p.click('tr[data-name="interviews"]');

  // everything is still there after a reload
  await p.waitForTimeout(1200);
  await p.reload();
  await p.waitForSelector(".treeItem");
  ok("scripts, folder and project persist", (await count(".treeItem")) === 3 && (await count(".folder")) === 1);
  await p.click(`tr[data-file$="Interview_Jonas_Reed.wav"]`);
  await p.waitForSelector(".mNote");
  ok("marker persists", (await p.inputValue(".mNote")) === "Good line");
  // a folder from the Finder or another app
  const demo = await p.evaluate(async () => `${(await (await fetch("/api/health")).json()).home}/examples/demo`);
  await p.evaluate((path) => window.scripttopod.showFolder(path), demo);
  await p.waitForSelector("#pinBtn");
  ok("a folder from outside opens the panel", (await count("body.srcOpen")) === 1 && (await p.locator("#srcBody h2").getAttribute("title")) === demo);
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
