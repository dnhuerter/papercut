// Line icons, the app logo and the pictures above the folder lists.

/** Hairline icons in the current text colour, on a 20 x 20 grid. */
const ICONS: Record<string, string> = {
  sidebar: '<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><path d="M7.5 3.5v13"/>',
  search: '<circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.8 3.8"/>',
  undo: '<path d="M7 5 3.5 8.5 7 12"/><path d="M3.5 8.5H12a4.5 4.5 0 0 1 0 9H9"/>',
  redo: '<path d="m13 5 3.5 3.5L13 12"/><path d="M16.5 8.5H8a4.5 4.5 0 0 0 0 9h3"/>',
  alignleft: '<path d="M3 4h14M3 8h9M3 12h14M3 16h9"/>',
  aligncenter: '<path d="M3 4h14M5.5 8h9M3 12h14M5.5 16h9"/>',
  alignright: '<path d="M3 4h14M8 8h9M3 12h14M8 16h9"/>',
  alignjustify: '<path d="M3 4h14M3 8h14M3 12h14M3 16h14"/>',
  bullets:
    '<path d="M7.5 5h9.5M7.5 10h9.5M7.5 15h9.5"/><circle cx="3.5" cy="5" r=".9"/><circle cx="3.5" cy="10" r=".9"/><circle cx="3.5" cy="15" r=".9"/>',
  numbers: '<path d="M8 5h9M8 10h9M8 15h9"/><path d="M3 3.5h1.2v3.5M2.8 7h2.4M2.8 12.2c.3-.6 2.2-.8 2.2.4 0 1-2.2 1.4-2.2 2.4h2.3"/>',
  pageBreak: '<path d="M4.5 7V3.5h11V7M4.5 13v3.5h11V13M2.5 10h2.5M7.5 10h5M15 10h2.5"/>',
  comment: '<path d="M4 4.5h12a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 16 14H9l-4 3v-3H4a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 4 4.5z"/>',
  chevron: '<path d="m7 8 3 3 3-3"/>',
  folder: '<path d="M2.5 6V15a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V7.5A1.5 1.5 0 0 0 16 6H9.5L8 4H4A1.5 1.5 0 0 0 2.5 5.5z"/>',
  doc: '<path d="M5.5 2.5h6l3.5 3.5v10a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 16V4a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M11.5 2.5V6H15"/>',
  more: '<circle cx="5" cy="10" r=".9"/><circle cx="10" cy="10" r=".9"/><circle cx="15" cy="10" r=".9"/>',
  download: '<path d="M10 3v9.5M6.5 9 10 12.5 13.5 9M3.5 12.5v4h13v-4"/>',
  upload: '<path d="M10 12.5V3M6.5 6.5 10 3l3.5 3.5M3.5 12.5v4h13v-4"/>',
  wave: '<path d="M3 10h1.5M6 7v6M8.5 4.5v11M11 7.5v5M13.5 5.5v9M16 9v2"/>',
  folderPlus:
    '<path d="M2.5 6V15a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V7.5A1.5 1.5 0 0 0 16 6H9.5L8 4H4A1.5 1.5 0 0 0 2.5 5.5zM10 9v5M7.5 11.5h5"/>',
  expand: '<path d="M12 3.5h4.5V8M8 16.5H3.5V12M16.5 3.5 11 9M3.5 16.5 9 11"/>',
  close: '<path d="m5 5 10 10M15 5 5 15"/>',
};

export function icon(name: string, size = 18): string {
  return `<svg class="line" viewBox="0 0 20 20" style="width:${size}px;height:${size}px" aria-hidden="true">${ICONS[name]}</svg>`;
}

/**
 * Black-and-white picture for a folder (assets/scans/bw-N.png, local placeholders). A folder always
 * keeps its picture; the empty key (all recordings) gets the first. A missing file removes the block.
 */
const PICTURES = 5;
export function photo(key: string): string {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const n = key ? 2 + (h % (PICTURES - 1)) : 1; // root keeps the board photo, folders get the others
  return `<figure class="photo"><img src="/scans/bw-${n}.png" alt="" onerror="this.closest('figure').remove()"></figure>`;
}

/** The app logo: two letters on a square, like avmapper's, in ScriptToPod's blue. Same drawing as assets/logo.svg. */
const LOGO = `<path d="M353 642Q313 642 281 630Q249 617 230 593Q211 568 208 533H287Q289 557 306 570Q322 583 351 583Q379 583 395 572Q411 561 411 544Q411 529 400 520Q388 511 367 507L311 496Q264 486 240 462Q216 438 216 401Q216 371 232 348Q248 326 278 313Q308 300 348 300Q388 300 418 314Q448 327 466 351Q483 376 484 409H409Q409 388 393 374Q376 359 350 359Q324 359 310 371Q295 382 295 398Q295 413 306 422Q318 431 338 435L397 448Q446 458 469 480Q492 502 492 538Q492 570 474 593Q456 616 425 629Q393 642 353 642ZM497 764V307H575V353H576Q586 335 601 324Q616 312 635 307Q654 301 675 301Q717 301 749 322Q780 344 798 382Q816 420 816 471Q816 521 798 560Q781 598 749 620Q717 641 674 641Q653 641 635 635Q616 629 602 616Q587 604 577 585H576V764ZM655 575Q680 575 697 563Q715 551 725 527Q735 504 735 471Q735 437 725 414Q715 391 697 379Q680 367 655 367Q630 367 611 379Q593 392 582 416Q572 439 572 471Q572 502 582 526Q593 549 611 562Q630 575 655 575Z" fill="var(--surface)"/>`;
/** Cropped to the square itself; the outer margin is only needed for the icon file. */
export const logo = (size = 26) =>
  `<svg class="logo" viewBox="74 74 876 876" style="width:${size}px;height:${size}px" aria-hidden="true"><rect x="74" y="74" width="876" height="876" rx="192" fill="var(--accent)"/>${LOGO}</svg>`;
