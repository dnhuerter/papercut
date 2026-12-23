// Small editorial marks for folders and recordings: one muted shape with a fine grid,
// slightly hand-drawn. Shape and colour follow from a seed, so each item keeps its own.

/** Muted accents: moss, sage, slate blue, clay, dusty rose. */
export const PALETTE = ["#5b7356", "#9a9a7f", "#8fa3b8", "#c08b7c", "#cfaeb0"];
const INK = "#2b2a27";

let n = 0;
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Kind = "half" | "slab" | "dot" | "wave" | "lines" | "page" | "pageIn" | "pageOut" | "slabPlus" | "type";
const kinds: Kind[] = ["half", "slab", "dot", "wave"];
export type TileStyle = "field" | "line";

/**
 * An SVG mark. "field": a pale paper square with one gridded shape.
 * "line": no background, a hairline frame, the shape small and offset.
 */
export function tile(seed: string, size = 32, style: TileStyle = "field", kind?: Kind, color?: string): string {
  const h = hash(seed);
  const k = kind ?? kinds[h % kinds.length];
  const c = color ?? PALETTE[(h >>> 4) % PALETTE.length];
  const id = `t${++n}`;
  const defs = `<pattern id="${id}p" width="3.2" height="3.2" patternUnits="userSpaceOnUse"><path d="M3.2 0H0V3.2" fill="none" stroke="${INK}" stroke-opacity=".22" stroke-width=".25"/></pattern>`;
  const shape = (fill: string) => {
    if (k === "half") return `<path d="M50 26a24 24 0 0 0 0 48z" fill="${fill}"/>`;
    if (k === "slab") return `<rect x="30" y="38" width="40" height="26" fill="${fill}"/>`;
    if (k === "dot") return `<circle cx="50" cy="50" r="17" fill="${fill}"/>`;
    if (k === "page") return `<path d="M34 24h22l10 10v42H34z" fill="${fill}"/>`;
    if (k === "pageIn" || k === "pageOut") {
      // block centred, the arrow meets its middle
      const arrow = k === "pageIn" ? "M50 16v44m-11-11 11 11 11-11" : "M50 60V16m-11 11 11-11 11 11";
      return `<path d="M30 40h40v40H30z" fill="${fill}"/><path d="${arrow}" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    if (k === "slabPlus") return `<rect x="26" y="46" width="48" height="28" fill="${fill}"/><path d="M50 18v20M40 28h20" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;
    if (k === "type") return `<rect x="28" y="62" width="44" height="10" fill="${fill}"/><text x="50" y="56" text-anchor="middle" font-family="Georgia, serif" font-size="34" font-weight="600" fill="${INK}">Aa</text>`;
    if (k === "lines") return `<g fill="${fill}"><rect x="28" y="32" width="44" height="8"/><rect x="28" y="46" width="34" height="8"/><rect x="28" y="60" width="40" height="8"/></g>`;
    return `<path d="M28 58c8-14 14-14 22 0s14 14 22 0" fill="none" stroke="${fill}" stroke-width="5" stroke-linecap="round"/>`;
  };
  const textured = k === "wave" || k === "type" ? shape(c) : shape(c) + shape(`url(#${id}p)`);
  const ground =
    style === "field"
      ? `<rect width="100" height="100" fill="#e7e3d8"/><rect x=".5" y=".5" width="99" height="99" fill="none" stroke="${INK}" stroke-opacity=".12"/>`
      : `<rect x="1" y="1" width="98" height="98" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="1.2"/><path d="M1 82h98" stroke="${INK}" stroke-opacity=".2" stroke-width="1"/>`;
  return `<svg class="tile" viewBox="0 0 100 100" style="width:${size}px;height:${size}px" aria-hidden="true"><defs>${defs}</defs>${ground}${textured}</svg>`;
}

/**
 * One system of marks for the whole app. The shape says what a thing is, the colour
 * says which one: areas have a fixed colour, folders and recordings get theirs from the name.
 *   scripts = page (clay) · contents/chapters = lines (sage) · recordings = half (slate)
 *   search = wave (moss) · markers = dot (rose) · folder/project = slab · recording = half
 */
export type Area = "scripts" | "contents" | "chapters" | "recordings" | "search" | "markers" | "import" | "export" | "format" | "openFolder";
const AREA: Record<Area, [Kind, string]> = {
  scripts: ["page", PALETTE[3]],
  contents: ["lines", PALETTE[1]],
  chapters: ["lines", PALETTE[1]],
  recordings: ["half", PALETTE[2]],
  search: ["wave", PALETTE[0]],
  markers: ["dot", PALETTE[4]],
  import: ["pageIn", PALETTE[3]],
  export: ["pageOut", PALETTE[3]],
  format: ["type", PALETTE[3]],
  openFolder: ["slabPlus", PALETTE[2]],
};
export const mark = (area: Area, size = 16) => tile(area, size, "field", AREA[area][0], AREA[area][1]);
export const folderMark = (_path: string, size = 16) => glyph("folder", size);
export const recordingMark = (_path: string, size = 16) => glyph("wave", size);
export const appMark = (size = 26) => tile("ScriptToPod", size, "field", "wave", PALETTE[3]);

/**
 * Small glyphs for buttons and fields, drawn like the marks: one muted shape with the
 * grid texture plus a few ink strokes, slightly hand-drawn. They replace stock icons.
 */
const G: Record<string, (c: string) => string> = {
  sidebar: (c) => `<rect x="16" y="20" width="26" height="60" fill="${c}"/>${INKR("M16 20h68v60H16z")}`,
  search: (c) => `<circle cx="44" cy="44" r="22" fill="${c}"/>${INKS("M60 60l20 20")}`,
  undo: (c) => `<rect x="44" y="52" width="38" height="26" fill="${c}"/>${INKS("M72 62c0-22-36-26-48-6m0 0v-16m0 16h16")}`,
  redo: (c) => `<rect x="18" y="52" width="38" height="26" fill="${c}"/>${INKS("M28 62c0-22 36-26 48-6m0 0v-16m0 16H60")}`,
  alignleft: (c) => bars(c, [[18, 64], [18, 44], [18, 60], [18, 38]]),
  aligncenter: (c) => bars(c, [[18, 64], [28, 44], [18, 64], [30, 40]]),
  alignright: (c) => bars(c, [[18, 64], [38, 44], [22, 60], [44, 38]]),
  alignjustify: (c) => bars(c, [[18, 64], [18, 64], [18, 64], [18, 64]]),
  bullets: (c) => `<g fill="${c}"><circle cx="24" cy="28" r="7"/><circle cx="24" cy="50" r="7"/><circle cx="24" cy="72" r="7"/></g>${INKS("M40 28h42M40 50h42M40 72h42", 4)}`,
  numbers: (c) => `<g fill="${c}"><rect x="16" y="21" width="14" height="14"/><rect x="16" y="43" width="14" height="14"/><rect x="16" y="65" width="14" height="14"/></g>${INKS("M40 28h42M40 50h42M40 72h42", 4)}`,
  comment: (c) => `<path d="M16 22h68v42H44L28 80V64H16z" fill="${c}"/>`,
  chevron: (c) => `<path d="M28 38h44L50 66z" fill="${c}"/>`,
  folder: (c) => `<rect x="18" y="34" width="64" height="40" fill="${c}"/>`,
  doc: (c) => `<path d="M28 16h30l16 16v54H28z" fill="${c}"/>`,
  more: (c) => `<g fill="${c}"><circle cx="24" cy="50" r="9"/><circle cx="50" cy="50" r="9"/><circle cx="76" cy="50" r="9"/></g>`,
  download: (c) => `<rect x="30" y="40" width="40" height="40" fill="${c}"/>${INKS("M50 16v44m-11-11 11 11 11-11", 5)}`,
  expand: (c) => `<rect x="30" y="30" width="40" height="40" fill="${c}"/>${INKS("M58 18h24v24M42 82H18V58")}`,
  upload: (c) => `<rect x="30" y="40" width="40" height="40" fill="${c}"/>${INKS("M50 60V16m-11 11 11-11 11 11", 5)}`,
  wave: (c) => `<g fill="${c}"><rect x="16" y="42" width="9" height="16"/><rect x="32" y="26" width="9" height="48"/><rect x="48" y="16" width="9" height="68"/><rect x="64" y="32" width="9" height="36"/><rect x="80" y="44" width="6" height="12"/></g>`,
  folderPlus: (c) => `<rect x="14" y="30" width="60" height="44" fill="${c}"/>${INKS("M74 50v28M60 64h28", 5)}`,
  type: (c) => `<rect x="18" y="70" width="64" height="10" fill="${c}"/><text x="50" y="60" text-anchor="middle" font-family="Inter Variable, sans-serif" font-weight="600" font-size="46" fill="${INK}">Aa</text>`,
  close: (c) => `<circle cx="50" cy="50" r="22" fill="${c}"/>${INKS("M28 28l44 44M72 28 28 72")}`,
};
function INKS(d: string, w = 6) { return `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`; }
function INKR(d: string) { return `<path d="${d}" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`; }
function bars(c: string, b: [number, number][]) { return `<g fill="${c}">${b.map(([x, w], i) => `<rect x="${x}" y="${20 + i * 18}" width="${w}" height="10"/>`).join("")}</g>`; }

const GLYPH_COLOR: Record<string, string> = {
  sidebar: PALETTE[1], search: PALETTE[0], undo: PALETTE[3], redo: PALETTE[3], comment: PALETTE[4],
  chevron: PALETTE[3], folder: PALETTE[1], doc: PALETTE[3], more: PALETTE[1], download: PALETTE[3],
  expand: PALETTE[2], close: PALETTE[4], upload: PALETTE[3], wave: PALETTE[2], folderPlus: PALETTE[2], type: PALETTE[3], bullets: PALETTE[1], numbers: PALETTE[1],
};
// Plain line icons (currentColor, hairline weight), like the reference: quiet and monochrome.
const L: Record<string, string> = {
  sidebar: '<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><path d="M7.5 3.5v13"/>',
  search: '<circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.8 3.8"/>',
  undo: '<path d="M7 5 3.5 8.5 7 12"/><path d="M3.5 8.5H12a4.5 4.5 0 0 1 0 9H9"/>',
  redo: '<path d="m13 5 3.5 3.5L13 12"/><path d="M16.5 8.5H8a4.5 4.5 0 0 0 0 9h3"/>',
  alignleft: '<path d="M3 4h14M3 8h9M3 12h14M3 16h9"/>',
  aligncenter: '<path d="M3 4h14M5.5 8h9M3 12h14M5.5 16h9"/>',
  alignright: '<path d="M3 4h14M8 8h9M3 12h14M8 16h9"/>',
  alignjustify: '<path d="M3 4h14M3 8h14M3 12h14M3 16h14"/>',
  bullets: '<path d="M7.5 5h9.5M7.5 10h9.5M7.5 15h9.5"/><circle cx="3.5" cy="5" r=".9"/><circle cx="3.5" cy="10" r=".9"/><circle cx="3.5" cy="15" r=".9"/>',
  numbers: '<path d="M8 5h9M8 10h9M8 15h9"/><path d="M3 3.5h1.2v3.5M2.8 7h2.4M2.8 12.2c.3-.6 2.2-.8 2.2.4 0 1-2.2 1.4-2.2 2.4h2.3"/>',
  comment: '<path d="M4 4.5h12a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 16 14H9l-4 3v-3H4a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 4 4.5z"/>',
  chevron: '<path d="m7 8 3 3 3-3"/>',
  folder: '<path d="M2.5 6V15a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V7.5A1.5 1.5 0 0 0 16 6H9.5L8 4H4A1.5 1.5 0 0 0 2.5 5.5z"/>',
  doc: '<path d="M5.5 2.5h6l3.5 3.5v10a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 16V4a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M11.5 2.5V6H15"/>',
  more: '<circle cx="5" cy="10" r=".9"/><circle cx="10" cy="10" r=".9"/><circle cx="15" cy="10" r=".9"/>',
  download: '<path d="M10 3v9.5M6.5 9 10 12.5 13.5 9M3.5 12.5v4h13v-4"/>',
  upload: '<path d="M10 12.5V3M6.5 6.5 10 3l3.5 3.5M3.5 12.5v4h13v-4"/>',
  wave: '<path d="M3 10h1.5M6 7v6M8.5 4.5v11M11 7.5v5M13.5 5.5v9M16 9v2"/>',
  folderPlus: '<path d="M2.5 6V15a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V7.5A1.5 1.5 0 0 0 16 6H9.5L8 4H4A1.5 1.5 0 0 0 2.5 5.5zM10 9v5M7.5 11.5h5"/>',
  expand: '<path d="M12 3.5h4.5V8M8 16.5H3.5V12M16.5 3.5 11 9M3.5 16.5 9 11"/>',
  close: '<path d="m5 5 10 10M15 5 5 15"/>',
};
export function glyph(name: string, size = 18): string {
  if (name === "type") return `<span class="aa">Aa</span>`;
  const d = L[name];
  return d ? `<svg class="line" viewBox="0 0 20 20" style="width:${size}px;height:${size}px" aria-hidden="true">${d}</svg>` : "";
}

// Speakers: one fixed colour each, from the muted palette. SPEAKER_00 → first colour, and so on;
// named speakers (e.g. from script roles) get a stable colour from their name.
export const SPEAKERS = ["#8fa3b8", "#5b7356", "#b39a5e", "#cfaeb0", "#7d7f9e", "#9a9a7f"]; // unknown speakers stay neutral (see .audioPill)
export function speakerColor(id: string | null | undefined): string | null {
  if (!id) return null;
  const m = /^SPEAKER_(\d+)$/.exec(id);
  if (m) return SPEAKERS[Number(m[1]) % SPEAKERS.length];
  let h = 0;
  for (const c of id.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SPEAKERS[h % SPEAKERS.length];
}

/**
 * The black-and-white board photo with flat colour dabs on a few parts (a knob, two chips).
 * The dabs sit in the photo's own coordinates, so they stay on their parts at any size.
 */
/** B/W photo variants with pink dabs baked in (assets/scans/bw-N.png, local placeholders).
 *  Each key (folder path) always gets the same picture, so a folder keeps its look and
 *  switching folders brings a different one. The empty key (root) gets the first. */
const BW_COUNT = 5;
export function photo(cls = "", key = ""): string {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const n = key ? 2 + (h % (BW_COUNT - 1)) : 1; // root keeps the board photo, folders get the others
  return `<figure class="photo baked ${cls}" data-bw="${n}"><img src="/scans/bw-${n}.png" alt="" onerror="this.closest('figure').remove()"></figure>`;
}

/** The app logo: two letters on a square, like avmapper's, in ScriptToPod's blue. Same drawing as assets/logo.svg. */
const LOGO = `<path d="M353 642Q313 642 281 630Q249 617 230 593Q211 568 208 533H287Q289 557 306 570Q322 583 351 583Q379 583 395 572Q411 561 411 544Q411 529 400 520Q388 511 367 507L311 496Q264 486 240 462Q216 438 216 401Q216 371 232 348Q248 326 278 313Q308 300 348 300Q388 300 418 314Q448 327 466 351Q483 376 484 409H409Q409 388 393 374Q376 359 350 359Q324 359 310 371Q295 382 295 398Q295 413 306 422Q318 431 338 435L397 448Q446 458 469 480Q492 502 492 538Q492 570 474 593Q456 616 425 629Q393 642 353 642ZM497 764V307H575V353H576Q586 335 601 324Q616 312 635 307Q654 301 675 301Q717 301 749 322Q780 344 798 382Q816 420 816 471Q816 521 798 560Q781 598 749 620Q717 641 674 641Q653 641 635 635Q616 629 602 616Q587 604 577 585H576V764ZM655 575Q680 575 697 563Q715 551 725 527Q735 504 735 471Q735 437 725 414Q715 391 697 379Q680 367 655 367Q630 367 611 379Q593 392 582 416Q572 439 572 471Q572 502 582 526Q593 549 611 562Q630 575 655 575Z" fill="var(--surface)"/>`;
/** Cropped to the square itself; the outer margin is only needed for the icon file. */
export const logo = (size = 26) =>
  `<svg class="logo" viewBox="74 74 876 876" style="width:${size}px;height:${size}px" aria-hidden="true"><rect x="74" y="74" width="876" height="876" rx="192" fill="var(--accent)"/>${LOGO}</svg>`;
