// Compartment styles, read once from the CSS tokens (never inside an animation loop).
// Colour + dash pattern + width, so lines are distinguishable without colour.

const css = getComputedStyle(document.documentElement);
const v = (name) => css.getPropertyValue(name).trim();

export const COLORS = {
  H: v("--c-h"), S: v("--c-s"), I: v("--c-i"), R: v("--c-r"),
  Hm: v("--c-hm"), Im: v("--c-im"),
  grid: v("--line"), axis: v("--line-2"), text: v("--muted"), surface: v("--surface"),
};

export const STYLE = {
  H:  { label: "Healthy",             color: COLORS.H,  width: 2,   dash: "" },
  S:  { label: "Sick",                color: COLORS.S,  width: 3,   dash: "" },
  I:  { label: "Immune",              color: COLORS.I,  width: 2,   dash: "7 5" },
  R:  { label: "Remission",           color: COLORS.R,  width: 2,   dash: "2 4" },
  Hm: { label: "Healthy mosquitoes",  color: COLORS.Hm, width: 2,   dash: "" },
  Im: { label: "Infected mosquitoes", color: COLORS.Im, width: 2.5, dash: "7 5" },
};
