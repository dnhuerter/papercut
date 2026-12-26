// Zooming and moving the waveform of a recording: pinch, swipe, click, keys.
const { ok, openApp, run } = require("./lib.cjs");
const FOLDER = `${process.env.REC}/Interviews`;

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const seconds = (time) => time.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  const now = async () => seconds(await p.textContent("#tNow"));
  const wave = p.locator("#overview");
  const frame = () => p.waitForTimeout(100);
  const at = async (share) => {
    const box = await wave.boundingBox();
    return [box.x + 1 + (box.width - 2) * share, box.y + box.height / 2];
  };
  /** The times at both edges, as the tooltip shows them. */
  const range = async () => {
    const times = [];
    for (const share of [0, 1]) {
      await p.mouse.move(...(await at(share)));
      times.push(seconds(await wave.getAttribute("title")));
    }
    await p.mouse.move(...(await at(0.5)));
    return times;
  };
  /** A pinch in Chromium is a wheel with Ctrl. */
  const wheel = async (deltaX, deltaY, ctrlKey = false) => {
    await wave.dispatchEvent("wheel", { deltaX, deltaY, ctrlKey, bubbles: true, cancelable: true });
    await frame();
  };
  /** Safari and the Mac app report a pinch with events of their own. */
  const pinch = async (...scales) => {
    await wave.evaluate((el, scales) => {
      const send = (type, scale) => {
        const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale });
        el.dispatchEvent(e);
        return e.defaultPrevented;
      };
      send("gesturestart", 1);
      window.pagePinched = !scales.map((s) => send("gesturechange", s)).every(Boolean);
      send("gestureend", scales.at(-1));
    }, scales);
    await frame();
  };
  const show = JSON.stringify;

  await p.click("#emptyNew");
  await p.click("#recordingsBtn");
  await p.click(`tr[data-dir="${process.env.REC}"]`);
  await p.click(`tr[data-dir="${FOLDER}"]`);
  await p.click(`tr[data-file="${FOLDER}/Interview_Jonas_Reed.wav"]`);
  await p.waitForSelector("#transcript [data-i]");
  await p.waitForTimeout(500);
  const [, length] = await range();
  ok("the whole recording is shown first", (await range())[0] === 0 && length > 20 && (await p.isHidden("#ovAll")), String(length));

  // pinch
  await p.mouse.click(...(await at(0.5)));
  const middle = await now();
  let readAll = () => {};
  await p.route("**/api/peaks/fine?*", async (route) => {
    if (!route.request().url().includes("from=")) await new Promise((done) => (readAll = done)); // a long recording takes a while
    await route.continue();
  });
  const part = p.waitForResponse("**/api/peaks/fine?*from=*");
  await wheel(0, -100, true);
  ok("the first zoom loads what is on screen", (await part).ok());
  const whole = p.waitForResponse("**/api/peaks/fine?*");
  readAll();
  ok("the rest follows", (await whole).ok());
  const closer = await range();
  ok("a pinch zooms in around the playhead", closer[0] > 0 && closer[1] < length && closer[0] <= middle && closer[1] >= middle, show(closer));
  ok("the playhead stays where it is", (await now()) === middle);
  const before = closer[1] - closer[0];
  await pinch(1.1, 1.3);
  const closest = await range();
  ok("a pinch in the Mac app zooms, too, and not the page", closest[1] - closest[0] < before && !(await p.evaluate("pagePinched")), show(closest));

  // swipe
  await wheel(150, 0);
  const right = await range();
  ok("a swipe moves the waveform", right[0] > closest[0] && Math.abs(right[1] - right[0] - (closest[1] - closest[0])) <= 1, show(right));
  ok("a swipe leaves the playhead", (await now()) === middle);
  await wheel(100000, 0);
  ok("a swipe ends at the end", (await range())[1] === length, show(await range()));

  // click
  await p.mouse.click(...(await at(0)));
  const clicked = await now();
  const end = await range();
  ok("a click jumps to the time under the pointer", clicked === end[0] && clicked > middle, `${clicked} of ${show(end)}`);

  // jumping elsewhere, playing
  await p.locator("#transcript [data-i]").first().click();
  await frame();
  const start = await range();
  ok("a jump outside brings the waveform along", start[0] === 0 && start[1] < length, show(start));
  await wheel(100000, 0);
  await p.click("#playBtn");
  await p.waitForFunction(() => document.querySelector("#playBtn.playing"));
  await p.waitForTimeout(400);
  ok("playing brings the playhead back", (await range())[0] === 0, show(await range()));
  await wheel(100000, 0);
  await p.waitForTimeout(300);
  ok("a swipe while it plays stays there", (await range())[1] === length, show(await range()));
  await p.click("#playBtn");

  // all of it again
  if (process.env.SHOT) await wave.screenshot({ path: `${process.env.SHOT}/zoomed.png` });
  await p.click("#ovAll");
  await frame();
  ok("“Show all” ends the zoom", (await range()).join() === `0,${length}` && (await p.isHidden("#ovAll")));
  await p.locator("#transcript").focus();
  await p.keyboard.press("+");
  await frame();
  ok("+ zooms in", await p.isVisible("#ovAll"));
  await p.keyboard.press("0");
  await frame();
  ok("0 shows everything", await p.isHidden("#ovAll"));
  const still = await now();
  await wheel(200, 0);
  ok("without zoom a swipe moves the playhead", (await now()) > still, `${still} to ${await now()}`);
  ok("no errors in the page", errors.length === 0, errors.join(" | "));
});
