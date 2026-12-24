// What the formatting bar offers.

/** Text colors, plus a neutral default. */
export const COLORS: [string, string][] = [
  ["Default", ""],
  ["Graphite", "#5e5d59"],
  ["Clay", "#c96442"],
  ["Rust", "#9a4a2f"],
  ["Ochre", "#b0812b"],
  ["Deep teal", "#22645e"],
  ["Teal", "#398d80"],
  ["Sage", "#80b6a2"],
  ["Burgundy", "#8b3e60"],
  ["Rose", "#bd6387"],
  ["Violet", "#6c56a8"],
  ["Ink blue", "#2f4f7f"],
];

export const FONT_SIZES = [9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48];

export const PARAGRAPH_STYLES: [string, string][] = [
  ["p", "Normal text"],
  ["1", "Title"],
  ["2", "Heading 1"],
  ["3", "Heading 2"],
  ["4", "Heading 3"],
];

/** Size shown for headings without an explicit size, by level. */
export const HEADING_SIZES: Record<number, number> = { 1: 24, 2: 18, 3: 14, 4: 10 };
export const BODY_SIZE = 12;

export const ALIGNMENTS = ["left", "center", "right", "justify"];
