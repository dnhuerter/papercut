// The clips ("pills") in the script: drag in, play, trim, cut, move, undo, reload.
// Run it with `npm run test:e2e`, which prepares the recordings folder (REC): the demo
// episode's audio in Interviews/ and a six-second Gong.wav without a transcript.
const path = require("node:path");
const { ok, openApp, clips: readClips, run } = require("./lib.cjs");
const REC = process.env.REC;
const SCRIPT = path.resolve(__dirname, "../examples/demo/signal-and-noise-ep1.md");
const INTERVIEW = `${REC}/Interviews/Interview_Jonas_Reed.wav`;

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const clips = () => readClips(p);
  const pause = (ms) => p.waitForTimeout(ms);
  const clearClips = () =>
    p.evaluate(() => {
      const { state, view } = window.__stp.editor;
      const at = [];
      state.doc.descendants((n, pos) => {
        if (n.type.name === "clip") at.push(pos);
      });
      const tr = state.tr;
      at.reverse().forEach((x) => tr.delete(x, x + 1));
      view.dispatch(tr);
    });
  const mid = (b) => [b.x + b.width / 2, b.y + b.height / 2];
  const isOpen = (pill) => pill.evaluate((e) => e.classList.contains("open"));
  /** Presses at the first point and drags through the others. */
  const drag = async (from, ...to) => {
    await p.mouse.move(...from);
    await p.mouse.down();
    for (const point of to) await p.mouse.move(...point, { steps: 10 });
  };
  /** Selects words from the first to the last one with the mouse. */
  const selectWords = async (words, first, last) => {
    await words.nth(last).evaluate((word) => word.scrollIntoView({ block: "center" }));
    const a = await words.nth(first).boundingBox(),
      z = await words.nth(last).boundingBox();
    await drag([a.x + 1, a.y + a.height / 2], [z.x + z.width - 1, z.y + z.height / 2]);
    await p.mouse.up();
  };
  const paragraph = async (n) => {
    const text = p.locator(".prose > p").nth(n);
    await text.scrollIntoViewIfNeeded();
    const b = await text.boundingBox();
    return [b.x + 60, b.y + b.height / 2];
  };
  const openFolder = async (...names) => {
    if (await p.locator('.crumb[data-path=""]').count()) await p.click('.crumb[data-path=""]');
    let dir = REC;
    await p.click(`tr[data-dir="${dir}"]`);
    for (const n of names) {
      dir += `/${n}`;
      await p.click(`tr[data-dir="${dir}"]`);
    }
  };

  // import: audio marks in the script become pills
  await p.setInputFiles("#importInput", SCRIPT);
  await p.waitForSelector(".prose .audioPill");
  ok("import turns audio marks into pills", (await clips()).length === 7, String((await clips()).length));
  await clearClips();

  // 1. transcript selection -> drag into the script -> pill; Space plays only it
  await p.click("#recordingsBtn");
  await openFolder("Interviews");
  await p.click(`tr[data-file="${INTERVIEW}"]`);
  await p.waitForSelector(".para");
  await pause(500);
  const spoken = p.locator("#transcript [data-i]");
  await selectWords(spoken, 3, 7);
  ok("transcript selection", /5 words/.test(await p.textContent("#selInfo")));
  const grab = mid(await spoken.nth(5).boundingBox());
  await drag(grab, [grab[0] - 80, grab[1] + 40], await paragraph(1));
  ok(
    "drag shows ghost and drop caret",
    await p.evaluate(() => !!document.querySelector(".audioDragGhost") && document.querySelector(".audioDropCaret")?.style.display === "block"),
  );
  await p.mouse.up();
  await pause(400);
  let c = await clips();
  ok("drop creates a pill", c.length === 1 && c[0].text === "the night shift at the", JSON.stringify(c.map((x) => x.text)));
  ok("dropped pill is selected", await p.evaluate(() => window.__stp.editor.state.selection.node?.type.name === "clip"));
  await pause(400); // the panel marks used passages a moment after an edit
  ok("transcript marks the used words", (await p.locator("#transcript .used").count()) === 5);
  await p.keyboard.press("Space");
  await p.waitForSelector(".wordPlaying");
  const reds = await p.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = "var(--accent)";
    const red = getComputedStyle(probe).color;
    probe.remove();
    const marked = [...document.querySelectorAll(".audioPill.playing, .audioPill.playing *")];
    return marked
      .filter((el) => ["color", "backgroundColor", "borderTopColor"].some((k) => getComputedStyle(el)[k] === red))
      .map((el) => el.className);
  });
  const wordInk = await p.evaluate(() => getComputedStyle(document.querySelector(".wordPlaying")).webkitTextFillColor);
  ok("the playing word is dark on light grey", wordInk === "rgb(22, 22, 20)", wordInk);
  ok("nothing in a playing clip is red", !reds.length, reds.join());
  ok("Space plays the pill", (await p.locator(".audioPill.playing").count()) === 1 && (await p.locator(".wordPlaying").count()) === 1);
  await p.keyboard.press("Space");
  await pause(200);
  ok("Space stops", (await p.locator(".audioPill.playing").count()) === 0);
  await p.keyboard.press("ControlOrMeta+z");
  ok("undo removes the dropped pill", (await clips()).length === 0);

  // 2. whole file row -> pill; an edge drag trims it and keeps the name
  await openFolder();
  await p.locator('tr[data-file$="Gong.wav"]').waitFor();
  const row = mid(await p.locator('tr[data-file$="Gong.wav"]').boundingBox());
  await drag(row, [row[0] - 40, row[1] + 40]);
  await pause(250);
  await p.mouse.move(...(await paragraph(2)), { steps: 15 });
  await p.mouse.up();
  await pause(300);
  c = await clips();
  ok(
    "file row drop creates a sound pill",
    c.length === 1 && c[0].text === "♪ Gong" && c[0].start === 0 && Math.abs(c[0].end - 6) < 0.05,
    JSON.stringify(c.map((x) => [x.text, x.start, x.end])),
  );
  const gong = p.locator(".prose .audioPill").filter({ hasText: "Gong" });
  const edge = async (pill, side) => mid(await pill.locator(`.edge[data-edge="${side}"]`).boundingBox());
  let e = await edge(gong, "end");
  await drag(e, [e[0] - 30, e[1]]);
  await pause(300);
  ok("edge drag opens the waveform", await isOpen(gong));
  await p.mouse.up();
  await pause(400);
  c = await clips();
  ok("edge drag trims the end, keeps the name", c[0].end < 5.9 && c[0].text === "♪ Gong", JSON.stringify([c[0].text, c[0].end]));
  ok("panel closes after an edge drag", !(await isOpen(gong)));

  // 3. a click on an edge opens the panel; a click outside closes it
  await p.mouse.click(...(await edge(gong, "start")));
  await pause(700);
  ok("edge click opens the panel", await isOpen(gong));
  ok("no preview controls", (await gong.locator(".cutPreview").count()) === 0);
  await p.mouse.click(...(await paragraph(0)));
  ok("outside click closes the panel", !(await isOpen(gong)));
  await clearClips();

  // 4. transcript pill: extend, cut words, move both edges of the cut
  await p.evaluate((source) => {
    window.__stp.editor
      .chain()
      .focus("end")
      .insertContent([
        {
          type: "clip",
          attrs: {
            source,
            name: "x",
            start: 6.647,
            end: 8.045,
            text: "I knew every hum of",
            speaker: null,
            segments: null,
            meta: { id: "t4" },
          },
        },
      ])
      .run();
  }, INTERVIEW);
  await pause(600);
  const pill = p.locator('.audioPill[data-block="t4"]'),
    words = pill.locator(".inlineWord");
  await pill.scrollIntoViewIfNeeded();
  ok("pill shows its transcript words", (await words.count()) === 5, String(await words.count()));
  e = await edge(pill, "end");
  await drag(e, [e[0] + 100, e[1]]);
  await p.mouse.up();
  await pause(400);
  c = await clips();
  const before = await words.count();
  ok("edge drag extends the end, adds words", c[0].end > 8.9 && before === 7, `${c[0].end} ${before}`);
  await selectWords(words, 1, 2);
  await p.keyboard.press("Backspace");
  await pause(300);
  c = await clips();
  ok(
    "Backspace cuts the selected words",
    (await words.count()) === before - 2 && (await pill.locator(".cutGap").count()) === 1 && c[0].segments.length === 2,
    (await words.allTextContents()).join(" "),
  );
  await pill.locator(".cutGap").click();
  await pause(700);
  ok("⋮ opens the cut panel with both sides", (await isOpen(pill)) && (await pill.locator(".innerEdges").isVisible()));

  const cut = async () => (await clips())[0].segments.map((s) => [s.start, s.end]);
  const scrubTo = async (side, dx) => {
    const b = await pill.locator(`[data-inner="${side}"]`).boundingBox();
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    await drag([x, y], [x + dx, y]);
    await p.mouse.up();
    await pause(300);
  };
  const s0 = await cut();
  await p.evaluate(() => {
    const { start } = AudioBufferSourceNode.prototype;
    window.__sounds = 0;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.__sounds++;
      return start.apply(this, args);
    };
  });
  await scrubTo("end", -2);
  const sounds = () => p.evaluate(() => window.__sounds);
  const scrubbed = await sounds();
  await pause(500);
  ok("scrubbing is heard and ends when the mouse is released", scrubbed > 0 && (await sounds()) === scrubbed, String(scrubbed));
  const s1 = await cut();
  ok("end before the cut changes", s1[0][1] < s0[0][1] && s1[1][0] === s0[1][0], JSON.stringify([s0, s1]));
  ok("panel stays open in cut mode", await isOpen(pill));
  await pill.locator('[data-inner="start"]').click();
  await pause(600);
  await scrubTo("start", 3);
  const s2 = await cut();
  ok("start after the cut changes", s2[1][0] > s1[1][0] && s2[0][1] === s1[0][1], JSON.stringify([s1, s2]));
  await words.nth(3).click();
  ok("a click into the clip's own words closes the panel", !(await isOpen(pill)));
  ok("and puts the cursor there", (await pill.locator(".audioSeekCaret").count()) === 1);
  await pause(400);
  await p.mouse.click(...(await edge(pill, "start")));
  await pause(700);
  await pill.locator(".cutBody").click({ position: { x: 20, y: 5 } });
  ok("a click inside the panel keeps it open", await isOpen(pill));
  await pill.locator(".cutGap").click();
  ok("⋮ switches the open panel to the cut", (await isOpen(pill)) && (await pill.locator(".innerEdges").isVisible()));
  const box = await pill.boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + 2);
  ok("a click on the clip beside its words closes the panel", !(await isOpen(pill)));
  const isSelected = () => pill.evaluate((e) => e.classList.contains("ProseMirror-selectednode"));
  ok("and selects the clip", await isSelected());
  await words.nth(2).click();
  const seek = [await pill.getAttribute("data-seek-start"), await words.nth(2).getAttribute("data-start")];
  ok("a click on a word of the selected clip puts the cursor there", seek[0] === seek[1] && !(await isSelected()), seek.join());
  await p.mouse.click(box.x + box.width / 2, box.y + 2);
  await selectWords(words, 1, 2);
  const chosen = await p.evaluate(() => String(getSelection()).trim());
  ok("words of the selected clip can be selected", chosen === "hum of", chosen);
  await p.mouse.click(...(await paragraph(0)));

  // 5. click a word, Space plays from there
  await words.nth(3).click();
  const from = Number(await pill.getAttribute("data-seek-start"));
  await p.keyboard.press("Space");
  await p.waitForSelector(".wordPlaying");
  ok(
    "Space after a word click plays from there",
    from > s2[1][0] && Number(await p.locator(".wordPlaying").first().getAttribute("data-start")) >= from,
    String(from),
  );
  await p.keyboard.press("Space");
  await pause(200);

  await words.nth(2).click();
  const wordStart = Number(await pill.getAttribute("data-seek-start"));
  await p.click("#readPlay");
  await p.waitForSelector(".wordPlaying");
  ok("the play button starts at the word in the clip", Number(await p.locator(".wordPlaying").first().getAttribute("data-start")) === wordStart);
  await p.click("#readPlay");
  // 6. drag selected words out of a pill into the text -> second pill
  const count = await words.count();
  await selectWords(words, 3, 4);
  const from6 = mid(await words.nth(3).boundingBox());
  const text6 = p.locator(".prose > p").filter({ hasText: "still talk about that silence" });
  const to6 = await text6.boundingBox();
  await drag(from6, [from6[0] + 20, from6[1] - 30], [to6.x + 80, to6.y + 10]);
  await p.mouse.up();
  await pause(400);
  ok(
    "dragging selected words makes a second pill",
    (await clips()).length === 2 && (await words.count()) === count - 2,
    `${(await clips()).length} ${await words.count()}`,
  );
  await p.keyboard.press("ControlOrMeta+z");
  await pause(200);
  ok("undo restores the word drag", (await clips()).length === 1 && (await words.count()) === count);

  // 7. undo from inside a pill
  await words.first().click();
  await p.keyboard.press("ControlOrMeta+z");
  await pause(200);
  ok("undo from inside a pill works", JSON.stringify(await cut()) === JSON.stringify(s1), JSON.stringify(await cut()));

  // 8. everything is still there after a reload
  await pause(1500);
  await p.reload();
  await p.waitForSelector('.audioPill[data-block="t4"]');
  ok("pills persist after a reload", JSON.stringify(await cut()) === JSON.stringify(s1));
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
