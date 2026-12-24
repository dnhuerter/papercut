// Menus and the toast message.
import { $, esc } from "./util";

export function toggleMenu(menu: HTMLElement, btn: HTMLElement) {
  const open = menu.hidden;
  closeMenus();
  menu.hidden = !open;
  btn.setAttribute("aria-expanded", String(open));
}
export function closeMenus() {
  document.querySelectorAll<HTMLElement>(".menu").forEach((m) => (m.hidden = true));
  document.querySelectorAll("[aria-expanded]").forEach((b) => b.setAttribute("aria-expanded", "false"));
}
export function initMenus() {
  document.addEventListener("mousedown", (e) => {
    if (!(e.target as HTMLElement).closest(".menu,.menuWrap,[data-menu]")) closeMenus();
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && closeMenus());
}

let toastTimer: number | undefined;
export function toast(msg: string, action?: string, fn?: () => void) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ""}`;
  t.hidden = false;
  t.querySelector("button")?.addEventListener("click", () => {
    fn?.();
    t.hidden = true;
  });
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), action ? 6000 : Math.max(3000, msg.length * 55));
}
