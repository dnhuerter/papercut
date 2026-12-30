// The transcript search while typing: exact hits first, below them the passages that are similar in meaning.
// Run it with `npm run test:e2e meaning.cjs`. A stand-in replaces the language model (meaning_stand_in.py).
const { ok, openApp, run } = require("./lib.cjs");

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const text = (selector) => p.locator(selector).first().textContent();
  const type = (words) => p.locator("#srcFilter").pressSequentially(words, { delay: 40 });
  const similar = (words) => p.waitForFunction((w) => document.querySelector("#similarHits:not([aria-busy]) .tText")?.textContent.includes(w), words);

  await p.keyboard.press("Control+j");
  await p.click(`tr[data-dir="${process.env.REC}"]`);
  await p.waitForSelector("#queueInfo");
  await p.click("#srcFilter");
  ok("nothing to choose before searching", (await p.locator("#srcBody .searchRow button").count()) === 0);

  // a word that was said, and a passage that means the same
  await type("quiet");
  await similar("silence");
  ok("exact hits come first", /signal went quiet/.test(await text("#exactHits .tText")), await text("#exactHits .tText"));
  ok("exact hits are counted", /^1 exact hit in 1 of 2/.test(await text("#exactHits .tCount")), await text("#exactHits .tCount"));
  const below = await p.locator("#similarHits .tText").allTextContents();
  ok("similar ones follow, without the exact ones", below.length === 1 && !/quiet/.test(below[0]), below.join(" | "));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  // a word that was never said
  await p.fill("#srcFilter", "Angst");
  await p.waitForFunction(() => /^Not said/.test(document.querySelector("#similarHits:not([aria-busy]) .tCount")?.textContent));
  ok("finds the moment in other words", /Were you scared\?/.test(await text("#similarHits .tText")), await text("#similarHits .tText"));
  ok("only similar ones if nobody said it", (await p.locator("#exactHits .tHit").count()) === 0);

  // more exact hits than fit above the similar ones
  await p.fill("#srcFilter", "th");
  await p.click("#allExact");
  const all = await p.locator("#exactHits .tHit").count();
  ok("all exact hits on request", all > 5 && (await text("#exactHits .tCount")).startsWith(`${all} exact`), String(all));

  // open a similar one
  await p.fill("#srcFilter", "Nachbarn");
  await similar("Neighbours");
  await p.click(".tHit >> text=Neighbours");
  await p.waitForSelector("#transcript .now");
  ok("a hit opens the recording at its passage", (await text("#transcript .now")) === "We", await text("#transcript .now"));

  await p.click("#srcBack");
  // an answer that comes late does not replace the newer one
  await p.click("#srcFilter");
  let late;
  const arrived = new Promise((resolve) => (late = resolve));
  await p.route("**/api/meaning?*q=Angst", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.continue();
    late();
  });
  const asked = p.waitForRequest("**/api/meaning?*q=Angst");
  await p.fill("#srcFilter", "Angst");
  await asked;
  await p.fill("#srcFilter", "Nachbarn");
  await similar("Neighbours");
  await arrived;
  await p.waitForTimeout(300);
  ok("the newest question wins", /Neighbours/.test(await text("#similarHits .tText")));
  await p.fill("#srcFilter", "");
  await p.waitForSelector("tr[data-file]");
  ok("an empty field restores the list", (await text("#similarHits")) === "");

  // without the language model the exact hits still come
  await p.click('.crumb[data-path]:not([data-path=""])');
  await p.click("#srcFilter");
  await p.route("**/api/meaning", (route) => route.fulfill({ status: 409, json: { error: "No <model>" } }));
  await p.fill("#srcFilter", "quiet");
  await p.waitForSelector("#similarHits .hint");
  ok("a missing model is explained", (await text("#similarHits .hint")) === "No <model>");
  ok("exact hits need no model", (await p.locator("#exactHits .tHit").count()) === 1);
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
