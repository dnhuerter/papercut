// Writing around clips: the cursor beside, between and inside them, typing, Enter, Backspace,
// selecting across them, copy and paste. Scripts are written as [["text", "A"]]: paragraphs of
// texts and clips, where a capital letter is a clip with that id.
const { ok, openApp, run } = require("./lib.cjs");
const SOURCE = `${process.env.REC}/Interviews/Interview_Jonas_Reed.wav`;

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const settle = () => p.waitForTimeout(80);
  const write = async (...paragraphs) => {
    await p.evaluate(
      ({ paragraphs, source }) => {
        const segments = [
          { start: 6.647, end: 7.1 },
          { start: 7.3, end: 8.045 },
        ];
        const attrs = { source, name: "x", start: 6.647, end: 8.045, text: "I knew every hum of", speaker: null };
        const node = (t) =>
          /^[A-Z]$/.test(t)
            ? { type: "clip", attrs: { ...attrs, segments: t === "C" ? segments : null, meta: { id: t } } }
            : { type: "text", text: t };
        const content = paragraphs.map((c) => ({ type: "paragraph", content: c.map(node) }));
        window.__stp.editor.commands.setContent({ type: "doc", content });
      },
      { paragraphs, source: SOURCE },
    );
    await p.waitForFunction(() => [...document.querySelectorAll(".audioPill")].every((c) => c.querySelector(".inlineWord")));
  };
  /** The script in the same short form, with | for the cursor and <> around a selection. */
  const read = () =>
    p.evaluate(() => {
      const { doc, selection } = window.__stp.editor.state;
      const { from, to, empty } = selection;
      const marks = empty ? { [from]: "|" } : { [from]: "<", [to]: ">" };
      const mark = (pos) => marks[pos] || "";
      const lines = [];
      doc.forEach((block, offset) => {
        let line = mark(offset + 1);
        block.forEach((n, at) => {
          const units = n.isText ? [...n.text] : [n.attrs.meta?.id ?? "?"];
          units.forEach((unit, i) => (line += unit + mark(offset + 1 + at + i + 1)));
        });
        lines.push(line);
      });
      return lines.join(" / ");
    });
  const cursor = async (from, to = from) => {
    await p.evaluate(([from, to]) => window.__stp.editor.chain().focus().setTextSelection({ from, to }).run(), [from, to]);
    await p.waitForFunction(() => window.__stp.editor.view.hasFocus());
    await settle();
  };
  const press = async (...keys) => {
    for (const key of keys) await p.keyboard.press(key);
    await settle();
  };
  const type = async (text) => {
    await p.keyboard.type(text);
    await settle();
  };
  const expect = async (name, wanted) => {
    const found = await read();
    ok(name, found === wanted, found === wanted ? "" : `wanted ${wanted}, found ${found}`);
  };
  const word = (n) => p.locator(".inlineWord").nth(n);
  const pillBox = (n = 0) => p.locator(".audioPill").nth(n).boundingBox();
  const inPill = () => p.evaluate(() => document.querySelector(".audioPill")?.dataset.seekStart ?? null);

  await p.click("#emptyNew");

  // 1. beside and between clips
  await write(["A"]);
  await cursor(1);
  await type("hi ");
  await expect("typing before a clip", "hi |A");
  await write(["A", "B"]);
  await cursor(2);
  await type("and");
  await expect("typing between two clips", "Aand|B");
  await write(["A", "B"]);
  await cursor(2);
  await press("Enter");
  await expect("Enter between two clips", "A / |B");
  const [a, b] = [await pillBox(0), await pillBox(1)];
  ok("clips start flush with the text", a.x === b.x);

  // 2. a selected clip is never overwritten
  await write(["ab", "A", "cd"]);
  await cursor(3);
  await press("ArrowRight");
  await expect("arrow selects the clip", "ab<A>cd");
  await type("x");
  await expect("typing goes on after a selected clip", "abAx|cd");
  await cursor(3);
  await press("ArrowRight", "Enter");
  await expect("Enter after a selected clip", "abA / |xcd");

  // 3. Backspace and Delete select first
  await write(["ab", "A", "cd"]);
  await cursor(4);
  await press("Backspace");
  await expect("Backspace selects the clip", "ab<A>cd");
  await press("Backspace");
  await expect("Backspace again deletes it", "ab|cd");
  await write(["ab", "A", "cd"]);
  await cursor(3);
  await press("Delete");
  await expect("Delete selects the clip", "ab<A>cd");
  await write(["ab", "A", "cd"]);
  await cursor(6);
  // from the second one on these are key repeats
  for (let i = 0; i < 8; i++) await p.keyboard.down("Backspace");
  await p.keyboard.up("Backspace");
  await settle();
  await expect("holding Backspace stops at a clip", "ab<A>");

  // 4. from inside a clip
  await write(["ab", "A", "cd"], ["ef"]);
  await word(1).click();
  const first = await inPill();
  await press("ArrowRight");
  ok("arrows walk through the words", Number(await inPill()) > Number(first));
  await press("ArrowLeft", "ArrowLeft", "ArrowLeft");
  await expect("left out of the clip", "ab|Acd / ef");
  await word(4).click();
  await press("ArrowRight");
  await expect("right out of the clip", "abA|cd / ef");
  ok("the cursor in the clip is gone", (await inPill()) === null && (await p.locator(".audioSeekCaret").count()) === 0);
  await word(2).click();
  await press("ArrowDown");
  await expect("down out of a one-line clip", "abA|cd / ef");
  await word(2).click();
  await type("so ");
  await expect("typing inside a clip continues after it", "abAso |cd / ef");
  await word(2).click();
  await press("Enter");
  await expect("Enter inside a clip starts a paragraph after it", "abA / |so cd / ef");

  // deleting from inside a clip
  await write(["ab", "A", "cd"], ["ef"]);
  await word(2).click();
  await press("Backspace");
  await expect("Backspace in the words selects the clip", "ab<A>cd / ef");
  await press("Backspace");
  await expect("and deletes it with the next press", "ab|cd / ef");
  await write(["ab", "A", "cd"], ["ef"]);
  await word(2).click();
  await press("ControlOrMeta+a");
  await expect("⌘A in the words selects the clip", "ab<A>cd / ef");
  await press("ControlOrMeta+a");
  const isAll = await p.evaluate(() => window.__stp.editor.state.selection.toJSON().type === "all");
  ok("and then the script", isAll);
  await word(2).click();
  await press("Backspace");
  await expect("a click on the words ends that, so Backspace takes only the clip", "ab<A>cd / ef");
  await write(["ab", "A", "cd"], ["ef"]);
  await word(2).click();
  await p.evaluate(() => {
    const words = document.querySelectorAll(".inlineWord");
    const last = words[words.length - 1].firstChild;
    document.getSelection().setBaseAndExtent(words[0].firstChild, 0, last, last.length);
  });
  await press("Backspace");
  await expect("Backspace with all words selected deletes the clip", "ab|cd / ef");
  await press("ControlOrMeta+z");
  ok("undo brings the clip back", (await p.locator(".audioPill").count()) === 1);

  // 5. mouse: beside a clip, on its border, and selecting across it
  await write(["A"], ["text"]);
  let box = await pillBox();
  await p.mouse.click(box.x - 20, box.y + box.height / 2);
  await expect("click on the margin puts the cursor before the clip", "|A / text");
  await p.mouse.click(box.x + box.width + 80, box.y + box.height / 2);
  await expect("click behind the clip puts the cursor after it", "A| / text");
  await p.mouse.click(box.x + box.width / 2, box.y + 2);
  await settle();
  await expect("click on the border selects the clip", "<A> / text");
  await write(["hello ", "A", " more"]);
  box = await pillBox();
  const start = await word(2).boundingBox();
  await p.mouse.move(start.x + 3, start.y + 8);
  await p.mouse.down();
  await p.mouse.move(box.x - 25, start.y + 8, { steps: 8 });
  await p.mouse.up();
  await settle();
  ok("selecting from inside a clip into the text takes the clip along", /^h.*<.*A> more$/.test(await read()), await read());
  ok("a clip in the selection is marked", (await p.locator(".audioPill.inSelection").count()) === 1);
  await press("Backspace");
  ok("and is deleted with it", (await p.locator(".audioPill").count()) === 0);
  await press("ControlOrMeta+z");
  ok("undo brings it back", (await p.locator(".audioPill").count()) === 1);

  // 6. copy and paste keeps the clip whole, with its cuts
  await write(["ab", "C", "d"]);
  await cursor(3);
  await press("ArrowRight", "ControlOrMeta+c", "ControlOrMeta+v");
  await expect("pasting on a selected clip goes after it", "abCC|d");
  const cuts = await p.evaluate(() => {
    const found = [];
    window.__stp.editor.state.doc.descendants((n) => void (n.type.name === "clip" && found.push(JSON.stringify(n.attrs))));
    return found;
  });
  ok("the copy is the same clip", cuts.length === 2 && cuts[0] === cuts[1], cuts[1]);

  // 7. dragging a clip's border moves it
  await write(["A"], ["first words"], ["last"]);
  box = await pillBox();
  const target = await p.locator(".prose > p").nth(1).boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + 2);
  await p.mouse.down();
  await p.mouse.move(target.x + 1, target.y + target.height / 2, { steps: 8 });
  await p.mouse.up();
  await settle();
  await expect("dragging the border moves the clip", " / <A>first words / last");
  ok("no page errors", errors.length === 0, errors.join(" | "));
});
