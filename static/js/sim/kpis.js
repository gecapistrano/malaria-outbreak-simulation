// "Today's figures": newspaper stat boxes in plain words. People and mosquitoes are
// whole numbers; the technical name and exact value appear only with "Show technical terms".

import { fmt } from "../common/format.js";
import { countTo } from "../common/motion.js";

const whole = (v) => (v > 0 && v < 1 ? "<1" : fmt(Math.round(v), 0));
const CARDS = [
  { id: "r0", label: "How fast it spreads", show: (v) => fmt(v, 1) },
  { id: "peak", label: "Most sick at once", show: whole },
  { id: "immune", label: "Immune at the end", show: whole },
  { id: "inf", label: "Times someone got sick", show: whole },
  { id: "deaths", label: "Deaths from malaria", show: whole },
  { id: "mosq", label: "Mosquitoes carrying malaria", show: (v) => fmt(Math.round(v), 0) + "%" },
  { id: "cost", label: "Cost of bed nets", show: (v) => "$" + fmt(Math.round(v), 0) },
];

let built = false;
const els = {};

function build(host) {
  host.innerHTML = CARDS.map((c) => `
    <div class="kpi ${c.id}" id="k_${c.id}">
      <div class="lbl">${c.label}</div>
      <div class="val"><span class="num">–</span><small class="unit"></small></div>
      <div class="sub"></div>
      ${c.id === "r0" ? '<span class="badge"></span>' : ""}
    </div>`).join("");
  for (const c of CARDS) {
    const card = host.querySelector("#k_" + c.id);
    els[c.id] = { card, num: card.querySelector(".num"), unit: card.querySelector(".unit"), sub: card.querySelector(".sub"), badge: card.querySelector(".badge"), c };
  }
  built = true;
}

/** "about 2 others" from R0 (rounded, never "about 0"). */
function others(r0) {
  const n = Math.max(1, Math.round(r0));
  return r0 < 1 ? "less than 1 other" : `about ${n} other${n === 1 ? "" : "s"}`;
}

export function renderKpis(host, d) {
  if (!built) build(host);
  const s = d.summary, p = d.params;
  const show = (id, value, sub, unit = "") => {
    const e = els[id];
    countTo(e.num, value, e.c.show);
    e.unit.textContent = unit;
    e.sub.innerHTML = sub;
  };
  const up = d.R0 > 1;
  show("r0", d.R0,
    `Each sick person leads to ${others(d.R0)} getting sick.<span class="tech"><br>R₀ = ${fmt(d.R0, 2)} · effective β = ${fmt(d.effective_beta, 3)}</span>`);
  els.r0.card.classList.toggle("up", up);
  els.r0.card.classList.toggle("down", !up);
  els.r0.badge.textContent = up ? "Outbreak grows" : "Dies out";

  show("peak", s.peak_sick, `on day ${fmt(s.peak_day, 0)}<span class="tech"> · exact ${fmt(s.peak_sick, 1)}</span>`, " people");
  show("immune", s.final_immune, `of ${fmt(Math.round(s.final_population), 0)} people on the last day`);
  show("inf", s.cum_infections, `in ${fmt(s.final_day, 0)} days. One person can get sick more than once.`);
  show("deaths", s.cum_malaria_deaths, `in ${fmt(s.final_day, 0)} days<span class="tech"> · exact ${fmt(s.cum_malaria_deaths, 2)}</span>`);
  show("mosq", 100 * s.infected_mosq_fraction,
    `${fmt(Math.round(s.final_infected_mosq), 0)} of ${fmt(Math.round(s.final_mosquitoes), 0)} mosquitoes on the last day`);
  const nets = p.net_coverage > 0;
  els.cost.card.hidden = !nets;
  if (nets) {
    const n = Math.round(d.net_cost / (p.net_type === "treated" ? 3.5 : 2.5));
    show("cost", d.net_cost, `${fmt(n, 0)} ${p.net_type === "treated" ? "treated" : "plain"} nets for ${Math.round(p.net_coverage * 100)}% of people`);
  }
}
