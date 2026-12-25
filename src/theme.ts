// The two looks: light in graphite, dark in copper. Their colours are in style/base.css.
import { drawOverview } from "./recordings/overview";
import { state } from "./script/session";
import { save } from "./store";
import { $ } from "./util";

const system = window.matchMedia("(prefers-color-scheme: dark)");

/** The look the user picked; until then the one of the Mac. */
const isDark = () => (state.theme ? state.theme === "dark" : system.matches);

export function initTheme() {
  $("#themeBtn").addEventListener("click", () => {
    state.theme = isDark() ? "light" : "dark";
    applyTheme();
    save(state);
  });
  system.addEventListener("change", applyTheme);
  applyTheme();
}

/** Shows the look of the saved state. */
export function applyTheme() {
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const label = dark ? "Switch to the light look" : "Switch to the dark look";
  $("#themeBtn").dataset.label = label;
  $("#themeBtn").ariaLabel = label;
  drawOverview(); // a canvas keeps its old colours
}
