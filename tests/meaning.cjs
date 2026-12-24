// Search by meaning: from the words to the meaning, reading the transcripts, and opening a hit.
// Run it with `npm run test:e2e meaning.cjs`. A stand-in replaces the language model (meaning_stand_in.py).
const { ok, openApp, run } = require("./lib.cjs");

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const text = (selector) => p.locator(selector).first().textContent();
  const pressed = () => p.locator('#searchModes [aria-pressed="true"]').textContent();

  await p.keyboard.press("Control+j");
  await p.click(`tr[data-dir="${process.env.REC}"]`);
  await p.waitForSelector("#queueInfo");
  await p.click("#searchRecBtn");
  ok("search starts with exact words", (await pressed()) === "Exact words", await pressed());

  // the word was never said
  await p.fill("#tSearch", "Angst");
  await p.click("#tryMeaning");
  await p.waitForSelector(".tHit .tTime");
  ok("no exact hit leads to the search by meaning", (await pressed()) === "Meaning", await pressed());
  ok("finds the moment in other words", /Were you scared\?/.test(await text(".tHit .tText")), await text(".tHit .tText"));
  ok("says how much was searched", /from 2 transcribed/.test(await text(".tCount")), await text(".tCount"));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  // a new question, then the exact words again
  await p.fill("#tSearch", "Nachbarn");
  await p.waitForFunction(() => /Neighbours/.test(document.querySelector(".tHit .tText")?.textContent || ""));
  ok("the next question gets its own answer", true);
  await p.click('[data-mode="words"]');
  await p.waitForSelector("#tryMeaning");
  ok("back to exact words", /^0 hits/.test(await text(".tCount")), await text(".tCount"));

  // open a hit
  await p.click('[data-mode="meaning"]');
  await p.click(".tHit >> text=Neighbours");
  await p.waitForSelector("#transcript .now");
  ok("a hit opens the recording at its passage", (await text("#transcript .now")) === "We", await text("#transcript .now"));

  // what goes wrong is shown
  await p.click("#searchRecBtn");
  await p.route("**/api/meaning", (route) => route.fulfill({ status: 409, json: { error: "No <model>" } }));
  await p.fill("#tSearch", "Angst");
  await p.waitForSelector("#tHits .hint");
  ok("a missing model is explained", (await text("#tHits .hint")) === "No <model>");
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
