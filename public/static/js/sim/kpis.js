// "Today's figures": newspaper stat boxes in plain words that follow the simulation clock.
// Before the first play every result shows "—". While playing (or scrubbing) each box shows
// the value up to the current day; on the last day it shows the final values from the model's
// summary. "How fast it spreads" and the net cost depend only on the settings, so they show at once.

import { fmt, interp, bracket } from "../common/format.js";
import { countTo } from "../common/motion.js";

const whole = (v) => (v > 0 && v < 1 ? "<1" : fmt(Math.round(v), 0));
const CARDS = [
  { id: "r0", show: (v) => fmt(v, 1) },
  { id: "peak", show: whole },
  { id: "immune", show: whole },
  { id: "inf", show: whole },
  { id: "deaths", show: whole },
  { id: "mosq", show: (v) => fmt(Math.round(v), 0) + "%" },
  { id: "cost", show: (v) => "$" + fmt(Math.round(v), 0) },
];
const WAIT = "Press play to see the results.";

function others(r0) {
  const n = Math.max(1, Math.round(r0));
  return r0 < 1 ? "less than 1 other" : `about ${n} other${n === 1 ? "" : "s"}`;
}

export function createKpis(host) {
  host.innerHTML = CARDS.map((c) => `
    <div class="kpi ${c.id}" id="k_${c.id}">
      <div class="lbl">${{ r0: "How fast it spreads", peak: "Most sick at once", immune: "Immune", inf: "Times someone got sick", deaths: "Deaths from malaria", mosq: "Mosquitoes carrying malaria", cost: "Cost of bed nets" }[c.id]}</div>
      <div class="val"><span class="num">–</span><small class="unit"></small></div>
      <div class="sub"></div>
      ${c.id === "r0" ? '<span class="badge"></span>' : ""}
    </div>`).join("");
  const els = {};
  for (const c of CARDS) {
    const card = host.querySelector("#k_" + c.id);
    els[c.id] = { card, lbl: card.querySelector(".lbl"), num: card.querySelector(".num"), unit: card.querySelector(".unit"), sub: card.querySelector(".sub"), badge: card.querySelector(".badge"), c };
  }
  let d = null, peakIdx = null;

  function put(id, value, { label, sub, unit = "", animate }) {
    const e = els[id];
    e.lbl.innerHTML = label;
    e.unit.textContent = unit;
    e.sub.innerHTML = sub;
    e.num.classList.remove("wait");
    if (animate) countTo(e.num, value, e.c.show, 450);
    else { if (e.num._cancel) e.num._cancel(); e.num._value = value; e.num.textContent = e.c.show(value); }
  }
  function waiting(id, label) {
    const e = els[id];
    if (e.num._cancel) e.num._cancel();
    e.num._value = undefined;
    e.lbl.innerHTML = label; e.unit.textContent = ""; e.sub.textContent = WAIT;
    e.num.textContent = "—"; e.num.classList.add("wait");
  }

  /** New run: settings-only cards update immediately. */
  function setData(data) {
    d = data;
    // running maximum of the sick curve, for "most sick at once so far"
    const S = d.series.S;
    peakIdx = new Int32Array(S.length);
    for (let i = 1; i < S.length; i++) peakIdx[i] = S[i] > S[peakIdx[i - 1]] ? i : peakIdx[i - 1];
    const up = d.R0 > 1;
    put("r0", d.R0, {
      label: "How fast it spreads <em>· expected</em>",
      sub: `Each sick person leads to ${others(d.R0)} getting sick.<span class="tech"><br>R₀ = ${fmt(d.R0, 2)} · effective β = ${fmt(d.effective_beta, 3)}</span>`,
      animate: true,
    });
    els.r0.card.classList.toggle("up", up);
    els.r0.card.classList.toggle("down", !up);
    els.r0.badge.textContent = up ? "Outbreak grows" : "Dies out";
    const p = d.params, nets = p.net_coverage > 0;
    els.cost.card.hidden = !nets;
    if (nets) {
      const n = Math.round(d.net_cost / (p.net_type === "treated" ? 3.5 : 2.5));
      put("cost", d.net_cost, { label: "Cost of bed nets", sub: `${fmt(n, 0)} ${p.net_type === "treated" ? "treated" : "plain"} nets for ${Math.round(p.net_coverage * 100)}% of people`, animate: true });
    }
  }

  /** Results up to `day`. started=false shows the "press play" state. */
  function show(day, { started, animate = false }) {
    if (!d) return;
    if (!started) {
      waiting("peak", "Most sick at once");
      waiting("immune", "Immune");
      waiting("inf", "Times someone got sick");
      waiting("deaths", "Deaths from malaria");
      waiting("mosq", "Mosquitoes carrying malaria");
      return;
    }
    const s = d.summary, se = d.series, end = day >= d.params.days - 1e-6;
    const soFar = end ? "" : " <em>· so far</em>";
    // most sick at once (exact from the model on the last day)
    let peak, peakDay;
    // once the clock has passed the model's peak, use its exact value (the browser only
    // receives a thinned-out series for long runs)
    if (end || day >= s.peak_day) { peak = s.peak_sick; peakDay = s.peak_day; }
    else {
      const i = bracket(se.t, day), k = peakIdx[i], now = interp(se.t, se.S, day);
      if (now > se.S[k]) { peak = now; peakDay = day; } else { peak = se.S[k]; peakDay = se.t[k]; }
    }
    put("peak", peak, { label: "Most sick at once" + soFar, sub: `on day ${fmt(Math.round(peakDay), 0)}<span class="tech"> · exact ${fmt(peak, 1)}</span>`, unit: " people", animate });
    const I = end ? s.final_immune : interp(se.t, se.I, day);
    const N = end ? s.final_population : interp(se.t, se.N, day);
    put("immune", I, { label: end ? "Immune at the end" : "Immune <em>· now</em>", sub: `of ${fmt(Math.round(N), 0)} people on day ${fmt(Math.round(day), 0)}`, animate });
    const inf = end ? s.cum_infections : interp(se.t, se.cum_infections, day);
    put("inf", inf, { label: "Times someone got sick" + soFar, sub: `in ${fmt(Math.round(day), 0)} days. One person can get sick more than once.`, animate });
    const dead = end ? s.cum_malaria_deaths : interp(se.t, se.cum_malaria_deaths, day);
    put("deaths", dead, { label: "Deaths from malaria" + soFar, sub: `in ${fmt(Math.round(day), 0)} days<span class="tech"> · exact ${fmt(dead, 2)}</span>`, animate });
    const Im = end ? s.final_infected_mosq : interp(se.t, se.Im, day);
    const M = end ? s.final_mosquitoes : interp(se.t, se.M, day);
    put("mosq", M > 0 ? (100 * Im) / M : 0, { label: "Mosquitoes carrying malaria" + (end ? "" : " <em>· now</em>"), sub: `${fmt(Math.round(Im), 0)} of ${fmt(Math.round(M), 0)} mosquitoes`, animate });
  }

  /** No run yet: every box empty, with a hint instead of numbers. */
  function clear(hint) {
    d = null;
    waiting("r0", "How fast it spreads");
    els.r0.sub.textContent = hint;
    els.r0.card.classList.remove("up", "down");
    els.r0.badge.textContent = "";
    els.cost.card.hidden = true;
    ["peak", "immune", "inf", "deaths", "mosq"].forEach((id) => { waiting(id, els[id].lbl.textContent.replace(/ ·.*$/, "") || ""); els[id].sub.textContent = hint; });
  }

  return { setData, show, clear };
}
