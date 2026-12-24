// Fast or accurate: the switch for the Whisper model. Run it with `npm run test:e2e speed.cjs`.
// The browser answers for a Mac with Apple silicon, so it runs anywhere.
const { ok, openApp, run } = require("./lib.cjs");

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const speed = { chosen: "fast", models: { fast: { model: "small", gpu: false }, accurate: { model: "small", gpu: false } } };
  await p.route("**/api/health", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ json: { ...(await response.json()), whisper: true, speed } });
  });
  await p.route("**/api/speed", (route) => {
    speed.chosen = route.request().postDataJSON().speed;
    return route.fulfill({ json: speed });
  });
  const openFolder = async () => {
    await p.reload();
    await p.waitForTimeout(1000);
    if (await p.locator("#queueInfo").count()) return; // the app opens where it was
    await p.keyboard.press("Control+j");
    await p.click(`tr[data-dir="${process.env.REC}"]`);
    await p.waitForSelector("#queueInfo");
  };
  const chosen = () => p.locator('[data-speed][aria-pressed="true"]').textContent();

  await openFolder();
  ok("no switch when both use the same model", (await p.locator("[data-speed]").count()) === 0);

  Object.assign(speed.models, { fast: { model: "large-v3-turbo", gpu: true }, accurate: { model: "large-v3", gpu: true } });
  await openFolder();
  ok("starts with fast", (await chosen()) === "Fast", await chosen());
  const title = await p.getAttribute('[data-speed="accurate"]', "title");
  ok("says which model and where", /large-v3 on the graphics chip/.test(title), title);
  await p.click('[data-speed="accurate"]');
  await p.waitForSelector('[data-speed="accurate"].on');
  ok("the service gets the choice", speed.chosen === "accurate");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  await p.click(`tr[data-file="${process.env.REC}/Gong.wav"]`);
  await p.waitForSelector("#transcribeBtn");
  ok("a single recording has the same switch", (await chosen()) === "Accurate", await chosen());
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace(".png", "-2.png") });
  ok("no errors in the page", errors.length === 0, errors.join(" | "));
});
