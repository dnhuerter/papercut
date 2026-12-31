// The rules for page breaks. The paper here has room for 10 lines of 10 px; no browser needed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { paginate } = require("../../src/script/pages/model.ts");

const PAPER = { width: 100, height: 140, top: 20, bottom: 20, gap: 10 };
const LINE = 10;

/** Blocks below each other, starting where the text of page 1 does. A position is 100 per block plus the line. */
function script(...parts) {
  let top = PAPER.top;
  return parts.map((part, i) => {
    const { heights = Array(part.lines ?? part).fill(LINE), heading = false, pageBreak = false } = part;
    const lines = [];
    for (const [n, height] of heights.entries()) {
      lines.push({ pos: 100 * i + n, top });
      top += height;
    }
    return { ...lines[0], bottom: top, heading, pageBreak, lines: () => (heading ? [lines[0]] : lines) };
  });
}
const starts = (...parts) => paginate(script(...parts), PAPER).starts.map((s) => s.pos);

test("text that fits stays on one page", () => {
  assert.deepEqual(paginate(script(4, 6), PAPER), { sheets: [{ top: 0, height: 140 }], starts: [] });
});

test("a paragraph goes on at the top of the next page", () => {
  const { sheets, starts } = paginate(script(5, 9), PAPER);
  assert.deepEqual(starts, [{ pos: 105, space: 50 }]); // bottom margin, gap and top margin
  assert.deepEqual(sheets[1], { top: 150, height: 140 });
});

test("a long paragraph fills several pages", () => {
  assert.deepEqual(starts(35), [10, 20, 30]);
});

test("one line of a paragraph never stands alone", () => {
  assert.deepEqual(starts(9, 4), [100], "first line at the end of a page");
  assert.deepEqual(starts(6, 5), [103], "last line at the top of a page");
  assert.deepEqual(starts(8, 3), [100], "neither, so three lines move together");
});

test("headings stay with the text below", () => {
  const heading = { lines: 1, heading: true };
  assert.deepEqual(starts(8, heading, 5), [100]);
  assert.deepEqual(starts(7, heading, heading, 5), [100]);
  assert.deepEqual(starts(7, heading, 5), [202], "two lines below a heading are enough");
});

test("a page break by hand starts a page, also right at the beginning", () => {
  assert.deepEqual(starts(2, { lines: 3, pageBreak: true }, 9), [100, 207]);
  assert.deepEqual(starts({ lines: 1, pageBreak: true }), [0]);
});

test("a clip moves as a whole, and a page grows for one that is higher", () => {
  assert.deepEqual(starts(5, { heights: [60] }), [100]);
  assert.deepEqual(starts(1, { heights: [60, 60] }), [101], "a clip may stand alone in its paragraph");
  const { sheets, starts: found } = paginate(script(5, { heights: [150] }, 2), PAPER);
  assert.deepEqual(
    found.map((s) => s.pos),
    [100, 200],
  );
  assert.deepEqual(sheets[1], { top: 150, height: 190 });
  assert.equal(sheets[2].top, 350);
});

test("a clip that is higher than a page, in the middle of text, comes to an end", () => {
  assert.deepEqual(starts({ heights: [10, 150, 10] }), [1, 2]);
  assert.deepEqual(starts({ heights: [150, 10, 10] }), [1]);
});

test("a line in the middle of a clip opens a page, and says where in the clip it is", () => {
  const [clip] = script(14);
  const lines = clip.lines().map((line, i) => (i ? { ...line, pos: 0, inside: i } : line));
  assert.deepEqual(paginate([{ ...clip, lines: () => lines }], PAPER).starts, [{ pos: 0, space: 50, inside: 10 }]);
});
