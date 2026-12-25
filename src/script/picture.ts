// Pictures in the text. They are saved inside the script. One that would have to be loaded from the web is
// left out: opening a script never asks another computer for anything.
import Image from "@tiptap/extension-image";

export const Picture = Image.extend({
  parseHTML: () => [{ tag: 'img[src^="data:image/"]' }],
  renderHTML({ HTMLAttributes: a }) {
    const shape = a.width && a.height ? { style: `aspect-ratio: ${a.width} / ${a.height}` } : {}; // Word can stretch a picture
    return ["img", { ...a, ...shape }];
  },
}).configure({ inline: true });
