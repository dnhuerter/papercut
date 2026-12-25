// Tables, as they come from Word. Where a page can end in one is in pages/measure.ts.
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";

const background = {
  default: null,
  parseHTML: (el: HTMLElement) => el.style.backgroundColor || null,
  renderHTML: (a: Record<string, unknown>) => (a.background ? { style: `background-color: ${a.background}` } : {}),
};

export const Tables = [
  Table.configure({ View: null }), // plain rows, so that the space above a page can stand between them
  TableRow,
  TableCell.extend({
    addAttributes() {
      return { ...this.parent?.(), background };
    },
  }),
  TableHeader.extend({
    addAttributes() {
      return { ...this.parent?.(), background };
    },
  }),
];
