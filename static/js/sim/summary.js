// One plain sentence that explains what is happening on the current day, e.g.
// "Day 171: The outbreak is still growing. 27 people are sick, and about 1 in 4 mosquitoes carry malaria."

import { stateAt, interp } from "../common/format.js";

function mosquitoShare(f) {
  if (f < 0.005) return "almost no mosquitoes carry malaria";
  if (f >= 0.9) return "nearly all mosquitoes carry malaria";
  if (f >= 0.6) return `about ${Math.round(f * 10)} in 10 mosquitoes carry malaria`;
  if (f >= 0.45) return "about half of the mosquitoes carry malaria";
  const n = Math.round(1 / f);
  return `about 1 in ${n} mosquitoes ${n === 1 ? "carries" : "carry"} malaria`;
}

export function summarySentence(d, day) {
  const se = d.series, st = stateAt(se, day);
  const sick = Math.round(st.S), peakDay = d.summary.peak_day;
  const before = interp(se.t, se.S, Math.max(0, day - 7));
  const fM = st.M > 0 ? st.Im / st.M : 0;
  let phase;
  if (day < 1) phase = "One sick person has just arrived in the village.";
  else if (sick < 1 && st.Im < 1) phase = "Malaria has died out.";
  else if (Math.abs(day - peakDay) <= Math.max(3, d.params.days * 0.01)) phase = '<span class="red">This is the worst day of the outbreak.</span>';
  else if (st.S > before * 1.02) phase = day < peakDay && sick < 5 ? "Malaria is spreading quietly." : '<span class="red">The outbreak is still growing.</span>';
  else if (st.S < before * 0.98) phase = "The outbreak is slowing down.";
  else phase = "The outbreak is holding steady.";
  const people = sick === 1 ? "1 person is sick" : `${sick < 1 ? "No one" : sick.toLocaleString()} ${sick < 1 ? "is" : "people are"} sick`;
  return `<b>Day ${Math.round(day).toLocaleString()}:</b> ${phase} ${people}, and ${mosquitoShare(fM)}.`;
}
