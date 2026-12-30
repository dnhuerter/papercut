// Line icons.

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
  speakers: '<circle cx="7" cy="7" r="2.8"/><path d="M2 16.5a5 5 0 0 1 10 0M13 4.8a3 3 0 0 1 0 4.4M15.2 3a5.6 5.6 0 0 1 0 8"/>',
  play: '<path d="M6.5 4v12l9-6z"/>',
  stop: '<rect x="5" y="5" width="10" height="10" rx="1"/>',
  right: '<path d="M2 10h16M12 4l6 6-6 6"/>',
  up: '<path d="M4 16 16 4M7 4h9v9"/>',
  back: '<path d="m12 5-5 5 5 5"/>',
  home: '<path d="M3 9.5 10 3.5l7 6M5 8v8.5h10V8"/>',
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
  contrast: '<circle cx="10" cy="10" r="6.5"/><path d="M10 3.5a6.5 6.5 0 0 1 0 13z" fill="currentColor"/>',
  close: '<path d="m5 5 10 10M15 5 5 15"/>',
};

export function icon(name: string, size = 18): string {
  return `<svg class="line" viewBox="0 0 20 20" style="width:${size}px;height:${size}px" aria-hidden="true">${ICONS[name]}</svg>`;
}
