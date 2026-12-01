// KPI cards. Built once; afterwards the numbers count to their new values.

import { fmt } from "../common/format.js";
import { countTo } from "../common/motion.js";

const CARDS = [
  { id: "r0", label: "R₀", d: 2 },
  { id: "peak", label: "Peak sick", d: 1 },
  { id: "immune", label: "Immune at end", d: 1 },
  { id: "inf", label: "Infections", d: 0 },
  { id: "deaths", label: "Malaria deaths", d: 2 },
  { id: "mosq", label: "Infected mosquitoes", d: 1, suffix: "%" },
  { id: "cost", label: "Bed-net cost", d: 2, prefix: "$" },
];

let built = false;
const els = {};

function build(host) {
  host.innerHTML = CARDS.map((c) => `
    <div class="kpi ${c.id}" id="k_${c.id}">
      <div class="lbl">${c.label}</div>
      <div class="val"><span class="num">–</span></div>
      <div class="sub"></div>
    </div>`).join("");
  for (const c of CARDS) {
    const card = host.querySelector("#k_" + c.id);
    els[c.id] = { card, num: card.querySelector(".num"), sub: card.querySelector(".sub"), c };
  }
  els.r0.sub.outerHTML = `<div class="sub"></div><span class="badge"></span>`;
  els.r0.sub = els.r0.card.querySelector(".sub");
  els.r0.badge = els.r0.card.querySelector(".badge");
  built = true;
}

export function renderKpis(host, d) {
  if (!built) build(host);
  const s = d.summary;
  const show = (id, value, sub) => {
    const e = els[id], c = e.c;
    countTo(e.num, value, (v) => (c.prefix || "") + fmt(v, c.d) + (c.suffix || ""));
    e.sub.textContent = sub;
  };
  show("r0", d.R0, `effective β ${fmt(d.effective_beta, 3)}`);
  const up = d.R0 > 1;
  els.r0.card.classList.toggle("up", up);
  els.r0.card.classList.toggle("down", !up);
  els.r0.badge.textContent = up ? "Outbreak grows" : "Dies out";
  els.r0.badge.title = up ? "R₀ above 1: each case causes more than one new case" : "R₀ below 1: the infection dies out";
  show("peak", s.peak_sick, `on day ${fmt(s.peak_day, 0)}`);
  show("immune", s.final_immune, `of ${fmt(s.final_population, 1)} villagers`);
  show("inf", s.cum_infections, `over ${fmt(s.final_day, 0)} days`);
  show("deaths", s.cum_malaria_deaths, "cumulative");
  show("mosq", 100 * s.infected_mosq_fraction, `${fmt(s.final_infected_mosq, 0)} of ${fmt(s.final_mosquitoes, 0)} at end`);
  const nets = d.params.net_coverage > 0;
  els.cost.card.hidden = !nets;
  if (nets) show("cost", d.net_cost, `${Math.round(d.params.net_coverage * 100)}% ${d.params.net_type} nets`);
}
