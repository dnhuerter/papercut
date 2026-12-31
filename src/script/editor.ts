// One editor for everything: script text and audio pills (Tiptap on ProseMirror).
import { Editor, Mark, mergeAttributes } from "@tiptap/core";
import CharacterCount from "@tiptap/extension-character-count";
import Placeholder from "@tiptap/extension-placeholder";
import TextAlign from "@tiptap/extension-text-align";
import { BackgroundColor, Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { WritingAroundClips } from "./clip/around";
import { CaretBesideClips } from "./clip/caret";
import { Clip } from "./clip/node";
import { Indent } from "./indent";
import { WordKeys } from "./keys";
import { PageBreak } from "./pages/break";
import { Pages } from "./pages/view";
import { Picture } from "./picture";
import { ReadingPlace } from "./read/place";
import { SpeakerRole } from "./roles/correct";
import { RoleMargin } from "./roles/margin";
import { Tables } from "./table";
import { Hyperlink, WebLinks } from "./web/view";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    comment: {
      setComment: (id: string) => ReturnType;
      unsetCommentById: (id: string) => ReturnType;
    };
  }
}

/** Comment anchor: a mark carrying the comment id. Text edits remap it automatically. */
const CommentMark = Mark.create({
  name: "comment",
  inclusive: false,
  excludes: "",
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-comment"),
        renderHTML: (a) => ({ "data-comment": a.id }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-comment]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes({ class: "commentAnchor" }, HTMLAttributes), 0];
  },
  addCommands() {
    return {
      setComment:
        (id) =>
        ({ commands }) =>
          commands.setMark(this.name, { id }),
      unsetCommentById:
        (id) =>
        ({ tr, state, dispatch }) => {
          const type = state.schema.marks.comment;
          state.doc.descendants((node, pos) => {
            node.marks.forEach((m) => {
              if (m.type === type && m.attrs.id === id) tr.removeMark(pos, pos + node.nodeSize, m);
            });
          });
          if (dispatch) dispatch(tr);
          return true;
        },
    };
  },
});

export function createEditor(el: HTMLElement, onUpdate: () => void, onSelection: () => void) {
  return new Editor({
    element: el,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        link: false, // Hyperlink takes its place
        codeBlock: false,
        code: false,
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TextStyle,
      Color,
      BackgroundColor,
      FontFamily,
      FontSize,
      Placeholder.configure({ placeholder: "Start writing, or drop a script file here…" }),
      CharacterCount,
      CommentMark,
      Hyperlink,
      WebLinks,
      Clip,
      Picture,
      ...Tables,
      WritingAroundClips,
      CaretBesideClips,
      Indent,
      WordKeys,
      PageBreak,
      Pages,
      SpeakerRole,
      RoleMargin,
      ReadingPlace,
    ],
    editorProps: {
      attributes: { class: "prose", spellcheck: "true" },
    },
    onUpdate,
    onTransaction: onSelection,
  });
}
