// The two looks: dark, which is the default, and light, both in the colours of avmapper. Their colours are in style/base.css.
import { drawOverview } from "./recordings/overview";
import { state } from "./script/session";
import { save } from "./store";
import { $ } from "./util";

const isDark = () => state.theme !== "light";

export function initTheme() {
  $("#themeBtn").addEventListener("click", () => {
    state.theme = isDark() ? "light" : "dark";
    applyTheme();
    save(state);
  });
  applyTheme();
}

/** Shows the look of the saved state. */
export function applyTheme() {
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const label = dark ? "Switch to the light look" : "Switch to the dark look";
  $("#themeBtn").dataset.label = label;
  $("#themeBtn").title = label;
  $("#themeBtn").ariaLabel = label;
  drawOverview(); // a canvas keeps its old colours
}
