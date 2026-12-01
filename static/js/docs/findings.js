// Findings: the paper's four research questions answered live from /api/findings, which uses
// the model's own simulate(), scenarios() and bed_net_study(). Plus the interactive sweep (RQ3).

import { sensitivity, recallParams } from "../common/api.js";
import { createChart } from "../common/charts.js";
import { fmt } from "../common/format.js";
import { countTo } from "../common/motion.js";

const $ = (s) => document.querySelector(s);
const setK = (k, v, fmtFn) => document.querySelectorAll(`[data-k="${k}"]`).forEach((el) => {
  if (el.classList.contains("fact-n")) countTo(el, v, fmtFn, 1100); else el.textContent = fmtFn(v);
});
const n0 = (v) => fmt(Math.round(v), 0);
const pct0 = (v) => fmt(v, 0) + "%";

const NAMES = {
  "Basic model": ["Normal village", "base1500"],
  "+ Relapse": ["Sickness comes back", "relapse"],
  "+ Seasonality": ["Rainy & dry seasons", "season"],
  "+ Treated nets (60%)": ["Treated nets for 6 in 10", "nets"],
  "+ Untreated nets (60%)": ["Plain nets for 6 in 10", null],
  "All extensions": ["Everything together", "all"],
};

async function load() {
  const r = await fetch("/api/findings");
  if (!r.ok) throw new Error("findings " + r.status);
  const d = await r.json();

  // ---------- Q1 ----------
  setK("q1_100", d.q1.day100.S, n0);
  setK("q1_200", d.q1.day200.S, n0);
  setK("q1_200i", d.q1.day200.I, n0);
  setK("q1_cross", d.q1.mosq_cross_day, (v) => "Day " + n0(v));
  const s1 = d.q1.series;
  createChart($("#f_q1"), { height: 190, digits: 0 }).update(s1.t, [
    { key: "S", values: s1.S }, { key: "Im", values: s1.Im },
  ]);

  // ---------- Q2 ----------
  const s = d.q2.summary;
  setK("q2_peak", s.peak_sick, n0);
  setK("q2_peakday", s.peak_day, n0);
  setK("q2_cross", d.q2.immune_cross_day, (v) => "Day " + n0(v));
  setK("q2_imm", s.final_immune, n0);
  setK("q2_pop", s.final_population, n0);
  const s2 = d.q2.series;
  createChart($("#f_q2"), { height: 190, digits: 0 }).update(s2.t, [
    { key: "H", values: s2.H }, { key: "S", values: s2.S }, { key: "I", values: s2.I },
  ]);

  // ---------- Q3 ----------
  setK("q3_bc", d.beta_c, (v) => fmt(v, 2));
  const lo = d.q3.iota_low.cum_infections, hi = d.q3.iota_high.cum_infections;
  setK("q3_cut", 100 * (1 - hi / lo), pct0);
  const a = d.q3.md_low.cum_infections, b = d.q3.md_high.cum_infections;
  setK("q3_md", (100 * Math.abs(b - a)) / a, (v) => fmt(v, 2) + "%");

  // ---------- Q4: scenarios (Table 10) ----------
  const base = d.scenarios[0];
  $("#scen_tbl").innerHTML =
    "<thead><tr><th scope='col'>Situation</th><th>Spreads<span class='tech'> (R₀)</span></th><th>Most sick at once</th><th>On day</th><th>Times someone got sick</th><th>vs normal</th><th>Deaths</th></tr></thead><tbody>" +
    d.scenarios.map((r) => {
      const [name, preset] = NAMES[r.scenario] || [r.scenario, null];
      const diff = Math.round(100 * (r.cum_infections / base.cum_infections - 1));
      const link = preset ? `<a href="/?skiphero=1&preset=${preset}">${name}</a>` : name;
      return `<tr><td>${link}</td><td>${fmt(r.R0, 2)}</td><td>${n0(r.peak_sick)}</td><td>${n0(r.peak_day)}</td><td>${n0(r.cum_infections)}</td>` +
        `<td class="${diff < 0 ? "good" : ""}">${r === base ? "–" : (diff > 0 ? "+" : "") + diff + "%"}</td><td>${n0(r.cum_malaria_deaths)}</td></tr>`;
    }).join("") + "</tbody>";

  // ---------- Q4: bed-net cost (Table 11) ----------
  const rows = d.nets.filter((r) => r.coverage > 0);
  $("#nets_tbl").innerHTML =
    "<thead><tr><th scope='col'>Nets</th><th>Homes covered</th><th>Cost</th><th>Infections avoided</th><th>Cost per infection avoided</th><th>Spreads<span class='tech'> (R₀)</span></th></tr></thead><tbody>" +
    rows.map((r) => `<tr class="${r.net_type}"><td>${r.net_type === "treated" ? "<b class='blue'>Treated</b>" : "Plain"}</td><td>${Math.round(r.coverage * 100)}%</td>` +
      `<td>$${fmt(r.cost_usd, 0)}</td><td>${n0(r.infections_averted)}</td><td>$${fmt(r.cost_per_infection_averted, 2)}</td>` +
      `<td class="${r.R0 > 1 ? "red" : "good"}">${fmt(r.R0, 2)}</td></tr>`).join("") + "</tbody>";
  const t60 = d.nets.find((r) => r.net_type === "treated" && Math.abs(r.coverage - 0.6) < 1e-9);
  const u60 = d.nets.find((r) => r.net_type === "untreated" && Math.abs(r.coverage - 0.6) < 1e-9);
  const t100 = d.nets.find((r) => r.net_type === "treated" && Math.abs(r.coverage - 1) < 1e-9);
  $("#nets_take").innerHTML =
    `<b class="blue">Treated nets</b> cost more per net but avoid far more infections: <mark>$${fmt(t60.cost_per_infection_averted, 2)}</mark> vs $${fmt(u60.cost_per_infection_averted, 2)} per infection avoided at 60%. ` +
    `Even nets for <span class="caps">everyone</span> leave the spread at <b class="red">${fmt(t100.R0, 2)}</b>, still above 1.`;

  // ---------- validation (Table 12) ----------
  const v = d.validation;
  $("#val_tbl").innerHTML =
    "<thead><tr><th scope='col'>Measure</th><th>Our model</th><th>Ghana (observed)</th><th>Verdict</th></tr></thead><tbody>" +
    `<tr><td>Share of people sick</td><td>${fmt(v.prevalence_pct, 1)}%</td><td>8.6% (children, 2022); 4.3% urban – 12.8% rural</td><td><span class="verdict ok">Right size</span></td></tr>` +
    `<tr><td>New cases per 1,000 people a year</td><td>${n0(v.incidence_per_1000_yr)}</td><td>about 160 (2020–2021)</td><td><span class="verdict bad">Far too high</span></td></tr>` +
    `<tr><td>Malaria deaths per 100,000 a year</td><td>${n0(v.mortality_per_100k_yr)}</td><td>about 37 (2021)</td><td><span class="verdict bad">Too high</span></td></tr>` +
    "</tbody>";
  $("#load_note").hidden = true;
}

// ---------- interactive sweep (RQ3) ----------
const c1 = createChart($("#c_sens1"), { markers: true, height: 240, digits: 0 });
const c2 = createChart($("#c_sens2"), { markers: true, height: 240, digits: 0 });

async function runSweep() {
  const name = $("#sens_param").value;
  let base = {};
  if ($("#sens_mine").checked) { const mine = recallParams(); if (mine) base = { ...mine }; }
  base.days = 1500;
  const btn = $("#run_sens");
  btn.disabled = true; btn.textContent = "Running…";
  try {
    const d = await sensitivity(name, base);
    const x = d.rows.map((r) => (name === "gamma" ? 1 / r.value : r.value));
    const label = name === "gamma" ? "Days sick" : $("#sens_param").selectedOptions[0].text;
    const xf = (v) => (name === "gamma" ? fmt(v, 0) : v < 0.01 ? v.toFixed(4) : v.toFixed(3));
    const ax = { xlabel: label, xfmt: xf };
    c1.update(x, [{ key: "S", label: "Most sick", values: d.rows.map((r) => r.peak_sick) }], ax);
    c2.update(x, [
      { key: "H", label: "Healthy", values: d.rows.map((r) => r.final_healthy) },
      { key: "I", label: "Immune", values: d.rows.map((r) => r.final_immune) },
    ], ax);
    $("#sens_tbl").innerHTML =
      `<thead><tr><th scope="col">${label}</th><th>Spreads (R₀)</th><th>Most sick</th><th>On day</th><th>Healthy after 4 yrs</th><th>Immune after 4 yrs</th><th>Times sick</th><th>Deaths</th></tr></thead><tbody>` +
      d.rows.map((r, i) => `<tr><td>${xf(x[i])}</td><td>${fmt(r.R0, 2)}</td><td>${fmt(r.peak_sick)}</td><td>${fmt(r.peak_day, 0)}</td><td>${fmt(r.final_healthy)}</td><td>${fmt(r.final_immune)}</td><td>${fmt(r.cum_infections, 0)}</td><td>${fmt(r.deaths, 2)}</td></tr>`).join("") +
      "</tbody>";
  } catch (err) {
    console.error(err);
    $("#sens_tbl").innerHTML = `<tbody><tr><td>Could not run. Is python app.py running?</td></tr></tbody>`;
  } finally {
    btn.disabled = false; btn.textContent = "Run";
  }
}

$("#run_sens").addEventListener("click", runSweep);
$("#sens_param").addEventListener("change", runSweep);
if (!recallParams()) { $("#sens_mine").disabled = true; $("#sens_mine").parentElement.title = "Run the simulator first"; }

load().catch((err) => { console.error(err); $("#load_note").textContent = "Could not reach the model. Is python app.py running?"; });
runSweep();
