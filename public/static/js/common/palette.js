// Group styles, read once from the CSS tokens (never inside an animation loop).
// Colour + line style (+ hatching for sick), so lines are distinguishable without colour.
// Reads from <body> so page themes (body.paper) can override the tokens.

const css = getComputedStyle(document.body);
const v = (name) => css.getPropertyValue(name).trim();

export const COLORS = {
  H: v("--c-h"), S: v("--c-s"), I: v("--c-i"), R: v("--c-r"),
  Hm: v("--c-hm"), Im: v("--c-im"),
  grid: v("--line"), axis: v("--line-2"), text: v("--muted"), surface: v("--bg") || v("--surface"),
};

export const STYLE = {
  H:  { label: "Healthy",              color: COLORS.H,  width: 2,   dash: "" },
  S:  { label: "Sick",                 color: COLORS.S,  width: 3,   dash: "", fill: "hatch" },
  I:  { label: "Immune",               color: COLORS.I,  width: 2.2, dash: "8 5" },
  R:  { label: "May fall sick again",  color: COLORS.R,  width: 2,   dash: "2 4" },
  Hm: { label: "Without malaria",      color: COLORS.Hm, width: 2,   dash: "" },
  Im: { label: "Carrying malaria",     color: COLORS.Im, width: 2.6, dash: "8 5", fill: "hatch" },
};
