/** A single plain-text line. Commit on Enter or blur, cancel on Escape. */
export function renameInline(label: HTMLElement, save: (name: string) => void) {
  const before = label.textContent ?? "";
  label.contentEditable = "plaintext-only";
  label.focus();
  document.getSelection()?.selectAllChildren(label);
  label.onkeydown = (e) => {
    if (e.isComposing || !["Enter", "Escape"].includes(e.key)) return;
    e.preventDefault();
    if (e.key === "Escape") label.textContent = before;
    label.blur();
  };
  label.onblur = () => {
    label.onblur = label.onkeydown = null;
    label.removeAttribute("contenteditable");
    const next = label.textContent?.replace(/[\r\n]+/g, " ").trim() || before;
    label.textContent = next;
    if (next !== before) save(next);
  };
}
