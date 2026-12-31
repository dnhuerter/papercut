// The table read: host lines with the AI voice and clips in order, stopping and going on, and what is left out.
// A stand-in replaces the voice (voice_stand_in.py). The rules themselves are in unit/read.cjs.
const { ok, openApp, run } = require("./lib.cjs");

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(8000);
  const clip = (source, start, end, speaker) =>
    `<span data-clip='${JSON.stringify({ source: `${process.env.REC}/${source}`, name: source, start, end, text: source, speaker })}'></span>`;
  const jonas = clip("Interviews/Interview_Jonas_Reed.wav", 1, 1.6, "Jonas");
  const gong = clip("Gong.wav", 0, 0.5, null);
  const now = () => p.locator("#readNow").textContent();
  const playing = () => p.locator('#readPlay[aria-label="Stop"]').count();
  const until = (text) => p.waitForFunction((t) => document.querySelector("#readNow").textContent === t, text);
  const text = () => p.evaluate(() => window.__stp.editor.getText());
  const beside = async (words, side = "left") => {
    const line = await p.locator(".prose p, .prose h2", { hasText: words }).first().boundingBox();
    const page = await p.locator("#page").boundingBox();
    return [side === "left" ? page.x + 8 : page.x + page.width - 30, line.y + 10];
  };
  const clickBeside = async (words, side) => p.mouse.click(...(await beside(words, side)));
  const cursorIn = (words) =>
    p.evaluate((w) => {
      const { editor } = window.__stp;
      editor.state.doc.descendants((n, pos) => void (n.isText && n.text.includes(w) && editor.commands.setTextSelection(pos)));
    }, words);

  const asked = [];
  p.on("request", (r) => r.method() === "POST" && r.url().endsWith("/api/voice") && asked.push(r.postDataJSON()));
  /** Everything the bar shows and every line that is marked, in order. */
  await p.evaluate(() => {
    window.heard = [];
    const look = () => {
      const marked = document.querySelector(".audioPill.playing") ? "pill" : document.querySelector(".reading")?.textContent;
      const shown = [document.querySelector("#readNow").textContent, marked].filter(Boolean).join(" > ");
      if (shown && window.heard.at(-1) !== shown) window.heard.push(shown);
      requestAnimationFrame(look);
    };
    look();
  });
  const heard = () =>
    p.evaluate(async () => {
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); // what just changed is noted with the next picture
      return window.heard.splice(0);
    });

  // 1. the whole script in order
  await p.click("#emptyNew");
  await p.evaluate(
    (html) => window.__stp.editor.commands.setContent(html),
    `<h2>Part 1</h2><p>MOD: Guten Abend.</p><p>O-Ton Jonas: ${jonas}</p><p>[SFX: rain]</p><p>MOD: Signal and Noise.</p><p>${gong}</p>` +
      "<p>O-Ton Mira: Es war dunkel.</p><p>MOD: Gute Nacht.</p>",
  );
  await cursorIn("Part 1");
  await p.click("#readPlay");
  await until("Stopped");
  const order = (await heard()).join(" | ");
  const wanted =
    "Getting ready … | AI voice > MOD: Guten Abend. | Clip · Jonas > pill | AI voice > MOD: Signal and Noise. | Clip · Gong.wav > pill | AI voice > MOD: Gute Nacht. | Stopped";
  ok("host lines and clips play in order", order === wanted, order === wanted ? "" : order);
  ok("labels are not spoken", asked.map((a) => a.text).join() === "Guten Abend.,Signal and Noise.,Gute Nacht.", JSON.stringify(asked));
  ok(
    "the male voice speaks first",
    asked.every((a) => a.voice === "m22"),
  );
  ok("each line in its language", asked.map((a) => a.language).join() === "de,en,de", JSON.stringify(asked));
  ok("nothing stays marked", (await p.locator(".reading, .playing").count()) === 0);
  await p.click("#rolesBtn");
  ok("a missing clip has its own excerpt", (await p.textContent("#rolesMenu [data-pos]")).includes("Missing clipO-Ton Mira"));
  await p.keyboard.press("Escape");

  // 2. the voice, and how it says names
  await p.click("#readMore");
  ok("only the two voice choices", (await p.locator("#readMenu button").count()) === 2 && !(await p.locator("#readMenu select, #readLeft").count()));
  await p.click('#readMenu [data-voice-id="f01"]');
  ok("no pronunciation box", !(await p.locator("#readWords").count()));
  await p.keyboard.press("Escape");
  asked.length = 0;
  await cursorIn("Signal and");
  await p.click("#readPlay");
  await until("AI voice");
  ok("starts at the line of the cursor", (await p.locator(".reading").textContent()) === "MOD: Signal and Noise.");
  const look = await p.locator(".reading").evaluate((line) => {
    const { backgroundColor, boxShadow } = getComputedStyle(line);
    return `${backgroundColor} ${boxShadow}`;
  });
  ok("the line that plays gets no box", look === "rgba(0, 0, 0, 0) none", look);
  ok("uses the chosen voice", asked[0].text === "Signal and Noise." && asked[0].voice === "f01", JSON.stringify(asked[0]));

  // 3. stopping, going on, editing
  await until("Clip · Gong.wav");
  await p.locator(".prose").press("Space");
  await until("Stopped");
  ok("Space stops it and writes nothing", !(await p.evaluate(() => window.__stp.editor.getText().includes("  "))));
  await heard();
  await p.click("#readPlay");
  await until("Clip · Gong.wav");
  ok(
    "returns to the cursor",
    (await heard()).some((h) => h.startsWith("AI voice")),
  );
  await p.evaluate(() => window.__stp.editor.commands.insertContentAt(0, "<p>MOD: Neu.</p>"));
  await until("AI voice");
  ok("an edit while it plays does not shift the mark", (await p.locator(".reading").textContent()) === "MOD: Gute Nacht.");
  await until("Stopped");

  // 4. guesses
  await p.evaluate(() =>
    window.__stp.editor.commands.setContent("<p>MOD: Guten Abend.</p><p>Well, honestly, I mean, I was just, you know, really scared.</p>"),
  );

  await cursorIn("MOD");
  asked.length = 0;
  await p.click("#readPlay");
  await until("AI voice");
  await until("Stopped");
  ok("and not spoken", asked.length === 1 && asked[0].text === "Guten Abend.", JSON.stringify(asked));
  await p.click("#rolesBtn");
  await p.click("#rolesMenu [data-pos]");
  ok("a click goes to it", await p.evaluate(() => window.__stp.editor.state.selection.$from.parent.textContent.startsWith("Well")));
  await p.keyboard.press("Control+j");
  await p.click("#readMore");
  await p.waitForTimeout(400);
  const fits = await p.evaluate(() => {
    const column = document.querySelector("#workspace").getBoundingClientRect();
    return ["#readPlay", "#readMore", "#readMenu"].every((part) => {
      const { left, right } = document.querySelector(part).getBoundingClientRect();
      return left >= column.left && right <= column.right;
    });
  });
  ok("the controls fit beside the recordings", fits);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+j");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  // 5. what goes wrong is shown, after what is ready has been heard
  await p.evaluate(
    (html) => window.__stp.editor.commands.setContent(html),
    `<p>MOD: Guten Abend.</p><p>${clip("Missing.wav", 0, 1, null)}</p><p>MOD: Gute Nacht.</p>`,
  );
  await cursorIn("Abend");
  await heard();
  await p.click("#readPlay");
  await p.waitForSelector("#toast:not([hidden])");
  ok("a missing recording ends it after the line before", (await heard()).includes("AI voice > MOD: Guten Abend."));
  ok(
    "and says so",
    (await now()) === "Stopped" && /not found: Missing\.wav/.test(await p.locator("#toast").textContent()),
    await p.locator("#toast").textContent(),
  );
  await p.evaluate(() => window.__stp.editor.commands.setContent("<p>The station was in the valley.</p>"));
  await p.click("#readPlay");
  ok("without a host line it says what to do", (await p.locator("#toast").textContent()).includes("MOD:"));

  // 6. leaving
  await p.evaluate(() => window.__stp.editor.commands.setContent(`<p>MOD: ${"Guten Abend. ".repeat(40)}</p>`));
  await cursorIn("Guten Abend");
  await p.click("#readPlay");
  await until("AI voice");
  await p.click("#newScript");
  await until("");
  ok("another script stops it", !(await playing()));

  // 7. a click beside a line and Space, without losing Space for writing
  const script = "<p>MOD: Guten Abend.</p><ul><li><p>MOD: Signal and Noise.</p></li></ul><p>MOD: Gute Nacht.</p><p>MOD: Bis morgen.</p>";
  await p.evaluate((html) => window.__stp.editor.commands.setContent(html), script);
  const before = await text();
  await p.mouse.move(...(await beside("Gute Nacht")));
  ok("the margin shows where a click would start", await p.locator("#readHint").isVisible());
  await clickBeside("Gute Nacht");
  await until("AI voice");
  ok("one click beside a line plays from there", (await p.locator(".reading").textContent()) === "MOD: Gute Nacht.");
  ok("without a text beside the button", (await p.locator("#readNow").boundingBox()).width <= 1);
  await p.mouse.move(...(await beside("Guten Abend")));
  ok("the margin then offers to stop", (await p.locator("#readHint rect").count()) === 1 && (await p.locator("#readHint").isVisible()));
  await clickBeside("Guten Abend");
  await until("Stopped");
  ok("another click stops", !(await playing()));
  await p.waitForSelector("#readMark:not([hidden])"); // drawn with the next picture
  await p.keyboard.press("Space");
  await until("AI voice");
  ok("Space goes on there", (await p.locator(".reading").textContent()) === "MOD: Gute Nacht.");
  await p.keyboard.press("Space");
  await until("Stopped");
  ok("and Space stops", !(await playing()));
  await clickBeside("Signal and", "right");
  await until("AI voice");
  ok("the margin on the right plays, too", (await p.locator(".reading").textContent()) === "MOD: Signal and Noise.");
  await p.keyboard.press("Space");
  await until("Stopped");
  ok("Space wrote nothing", (await text()) === before);
  await p.locator(".prose p", { hasText: "Bis morgen" }).click();
  await p.waitForSelector("#readMark", { state: "hidden" });
  ok("a click into the text takes the mark away", true);
  await p.keyboard.press(process.platform === "darwin" ? "Meta+ArrowRight" : "End");
  await p.keyboard.press("Space");
  ok("there Space is a space again", (await text()) === `${before} ` && !(await playing()));
  await p.keyboard.press("ArrowUp");
  await cursorIn("Bis morgen");
  await p.click("#readPlay");
  await until("AI voice");
  ok("the button starts at the line of the cursor", (await p.locator(".reading").textContent()) === "MOD: Bis morgen. ");
  await until("Stopped");
  await clickBeside("Gute Nacht");
  await until("AI voice");
  await p.keyboard.press("Space");
  await until("Stopped");
  await p.evaluate(() => window.__stp.editor.commands.insertContentAt(0, "<p>MOD: Neu.</p>", { updateSelection: false }));
  await p.keyboard.press("Space");
  await until("AI voice");
  ok("the mark moves along with an edit", (await p.locator(".reading").textContent()) === "MOD: Gute Nacht.");
  await p.keyboard.press("Space");
  await until("Stopped");
  await p.click("#readMark");
  await until("AI voice");
  ok("a click on the mark plays, too", (await p.locator(".reading").textContent()) === "MOD: Gute Nacht.");
  await p.click("#readPlay");
  await until("Stopped");

  // beside a clip, too; close to the text a click still puts the cursor there
  await p.evaluate((html) => window.__stp.editor.commands.setContent(html), `<p>MOD: Guten Abend.</p><p>${gong}</p><p>MOD: Gute Nacht.</p>`);
  const isWriting = () =>
    p.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      return window.__stp.editor.isFocused && document.querySelector("#readMark").hidden;
    });
  await p.locator(".prose p").last().click();
  await heard();
  await clickBeside("Gong");
  await until("AI voice");
  ok("a click beside a clip starts with it, and not to write", !(await p.evaluate(() => window.__stp.editor.isFocused)));
  ok("so the clip is heard first", (await heard()).find((h) => /^(Clip|AI)/.test(h))?.startsWith("Clip"));
  await until("Stopped");
  const prose = await p.locator(".prose").boundingBox();
  const clipLine = await p.locator(".prose p").nth(1).boundingBox();
  await p.mouse.click(prose.x - 10, clipLine.y + 10);
  ok("a click close to the text is for writing", await isWriting());

  // 8. one button for everything that sounds in the script, and Space stays with the recordings after a click there
  await p.evaluate((html) => window.__stp.editor.commands.setContent(html), `<p>${clip("Gong.wav", 0, 5, null)}</p><p>MOD: Gute Nacht.</p>`);
  await p.locator(".pillLabel").first().click();
  await p.keyboard.press("Space");
  await p.waitForSelector('#readPlay[aria-label="Stop"]');
  await p.click("#readPlay");
  ok("the button also stops a single clip", !(await playing()) && !(await p.locator(".audioPill.playing").count()));
  await clickBeside("Gute Nacht");
  await until("AI voice");
  await clickBeside("Gute Nacht");
  await until("Stopped");
  await p.keyboard.press("Control+j");
  await p.click("#srcBody", { position: { x: 5, y: 5 } });
  await p.keyboard.press("Space");
  await p.waitForTimeout(200);
  ok("after a click in the recordings Space leaves the script alone", !(await playing()));
  await p.keyboard.press("Control+j");
  // 9. A quick pair plays from the cursor. Neither pair leaves a space.
  await p.evaluate(() => {
    const { editor } = window.__stp;
    editor.commands.setContent("<p>MOD: Guten Abend.</p><p>MOD: Gute Nacht.</p>");
    editor.commands.setTextSelection(12);
    editor.view.focus();
  });
  const doc = () => p.evaluate(() => JSON.stringify(window.__stp.editor.getJSON()));
  const saved = await doc();
  const pair = async () => {
    await p.keyboard.press("Space");
    await p.keyboard.press("Space");
  };
  asked.length = 0;
  await pair();
  await until("AI voice");
  ok("double Space starts at the word", asked[0]?.text === "Abend.", JSON.stringify(asked));
  await pair();
  await until("Stopped");
  ok(
    "double Space stops without typing or shifting the cursor",
    !(await playing()) && (await doc()) === saved && (await p.evaluate(() => window.__stp.editor.state.selection.from === 12)),
  );
  await p.evaluate(() => window.__stp.editor.commands.setTextSelection({ from: 6, to: 15 }));
  await pair();
  await until("AI voice");
  await pair();
  await until("Stopped");
  ok("double Space preserves the selected passage", (await doc()) === saved);
  await p.evaluate(() => window.__stp.editor.commands.setTextSelection(12));
  await p.keyboard.type("X Y Z");
  ok("ordinary spaces between words work", (await text()).includes("X Y Z") && !(await playing()));
  await p.evaluate((html) => window.__stp.editor.commands.setContent(html), `<p>${gong}</p><p>MOD: Gute Nacht.</p>`);
  await p.locator(".pillLabel").first().click();
  await pair();
  await until("Clip · Gong.wav");
  await until("AI voice");
  ok("double Space on a clip continues into the script", !!(await playing()));
  await pair();
  await until("Stopped");
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
