// A pending save belongs to one window. Never replace another window's draft.
import type { State } from "./store";
import { toast } from "./ui";

const prefix = "papercut.pending.";
export const draft = crypto.randomUUID().replaceAll("-", "");
const key = prefix + draft;

export function remember(name: string, text: string | null) {
  try {
    if (text === null) localStorage.removeItem(name);
    else localStorage.setItem(name, text);
    return true;
  } catch {
    return false;
  }
}

export const pending = (text: string | null) => remember(key, text);

/** A browser may have closed before the last request arrived. Offer the copy, never silently merge it. */
export function offerDrafts(saved: State | null) {
  try {
    const names = Object.keys(localStorage).filter((k) => k.startsWith(prefix));
    const current = JSON.stringify(saved);
    const copies: string[] = [];
    for (const name of names) {
      const text = localStorage.getItem(name);
      if (text === current) remember(name, null);
      else if (text) copies.push(text);
    }
    if (!copies.length) return;
    toast("Another window has unconfirmed edits.", "Download copies", () => {
      for (const [i, text] of copies.entries()) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
        a.download = `Papercut-recovery-${i + 1}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    });
  } catch {
    // Storage may be disabled. The service can still save.
  }
}
