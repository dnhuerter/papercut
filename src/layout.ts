// The window: side panels, the formatting bar that folds away, and their shortcuts.
import { toggleSources } from "./recordings/panel";
import { initZoom } from "./script/pages/scale";
import { initReview } from "./script/roles/review";
import { state } from "./script/session";
import { save } from "./store";
import { $ } from "./util";

export function initLayout() {
  $("#sidebarBtn").addEventListener("click", toggleSidebar);
  $("#formatToggle").addEventListener("click", toggleFormatbar);
  initReview(toggleRoles);
  document.addEventListener("keydown", (e) => {
    if (!e.metaKey && !e.ctrlKey) return;
    if (e.key === "\\") {
      e.preventDefault();
      toggleSidebar();
    } else if (e.altKey && e.code === "KeyF") {
      e.preventDefault();
      toggleFormatbar();
    }
  });
  // The formatting bar folds up by its own height, which depends on how it wraps.
  const bar = $("#formatbar");
  new ResizeObserver(() => document.documentElement.style.setProperty("--fbH", `${bar.offsetHeight}px`)).observe(bar);
  initZoom();
  initPeek();
  initBackgroundClick();
}

/** Shows the panels the way the saved state says. */
export function applyLayout() {
  $("#sidebarBtn").classList.toggle("on", state.sidebar);
  $("#sidebarBtn").setAttribute("aria-pressed", String(state.sidebar));
  const formatbar = state.formatbar !== false;
  document.body.classList.toggle("noSidebar", !state.sidebar);
  document.body.classList.toggle("noFormat", !formatbar);
  $("#formatToggle").setAttribute("aria-pressed", String(formatbar));
  $("#formatToggle").classList.toggle("on", formatbar);
  $("#roles").hidden = state.roles === false;
  $("#rolesBtn").setAttribute("aria-pressed", String(state.roles !== false));
  $("#rolesBtn").classList.toggle("on", state.roles !== false);
}

function toggleSidebar() {
  state.sidebar = !state.sidebar;
  applyLayout();
  save(state);
}

function toggleFormatbar() {
  state.formatbar = state.formatbar === false;
  applyLayout();
  save(state);
}

function toggleRoles() {
  state.roles = state.roles === false;
  applyLayout();
  save(state);
}

const recordingsOpen = () => document.body.classList.contains("srcOpen");

/**
 * Resting at the right edge of the window peeks the recordings panel. A soft shade shows the zone
 * while the pointer is in it. A peeked panel slides back when the pointer leaves it and the buttons
 * beside it, unless you clicked there (then it stays open).
 */
function initPeek() {
  const parts = [$("#sources"), $(".cornerCol.right")];
  const zone = document.createElement("div");
  zone.className = "edgeZone";
  zone.setAttribute("aria-hidden", "true");
  document.body.append(zone);
  let timer = 0;
  let peeking = false;
  zone.addEventListener("pointerenter", (e) => {
    if (e.buttons || recordingsOpen()) return;
    zone.classList.add("hot");
    timer = window.setTimeout(() => {
      zone.classList.remove("hot");
      if (recordingsOpen()) return;
      peeking = true;
      toggleSources(true);
    }, 350);
  });
  zone.addEventListener("pointerleave", () => {
    clearTimeout(timer);
    zone.classList.remove("hot");
  });
  for (const part of parts) {
    part.addEventListener("pointerdown", () => (peeking = false));
    part.addEventListener("pointerenter", () => clearTimeout(timer));
    part.addEventListener("pointerleave", (e) => {
      if (!peeking || e.buttons) return;
      timer = window.setTimeout(() => {
        if (!peeking || parts.some((p) => p.matches(":hover"))) return;
        peeking = false;
        toggleSources(false);
      }, 450);
    });
  }
}

/**
 * A click on the empty space around the page and its contents closes the recordings panel. Only a real click there
 * counts, not the end of a drag or text selection that started elsewhere.
 */
function initBackgroundClick() {
  const onBackground = (e: Event) => !(e.target as HTMLElement).closest(".page, .comments, .contents");
  let pressed = false;
  $("#scroller").addEventListener("pointerdown", (e) => (pressed = onBackground(e)));
  $("#scroller").addEventListener("click", (e) => {
    if (pressed && onBackground(e) && window.getSelection()?.isCollapsed && recordingsOpen()) toggleSources(false);
  });
}
