// Findings page: key findings computed live from /api/simulate, plus the sensitivity sweep.

import { simulate, sensitivity, recallParams } from "../common/api.js";
import { createChart } from "../common/charts.js";
import { fmt, interp } from "../common/format.js";
import { countTo } from "../common/motion.js";

const $ = (s) => document.querySelector(s);

function big(id, value, d, { prefix = "", suffix = "", small = "" } = {}) {
  const host = $(id);
  host.innerHTML = `${prefix}<span class="num">0</span>${suffix}${small ? ` <small>${small}</small>` : ""}`;
  countTo(host.querySelector(".num"), value, (v) => fmt(v, d), 1200);
}

async function keyFindings() {
  try {
    const D = 1500;
    const [base, nets, mdLo, mdHi] = await Promise.all([
      simulate({ days: D }),
      simulate({ days: D, net_coverage: 0.6, net_type: "treated" }),
      simulate({ days: D, md: 0.005 }),
      simulate({ days: D, md: 0.03 }),
    ]);
    const s = base.summary;

    const se = base.series;
    big("#f_peak", s.peak_sick, 1, { small: "sick" });
    const nAtPeak = interp(se.t, se.N, s.peak_day);
    $("#f_peak_t").textContent =
      `On day ${fmt(s.peak_day, 0)} (${fmt((100 * s.peak_sick) / nAtPeak, 1)}% of the village). R₀ = ${fmt(base.R0, 2)}, above the epidemic threshold of 1.`;

    big("#f_imm", s.final_immune, 1, { small: `of ${fmt(s.final_population, 1)}` });
    // first whole day on which immune > healthy (series is downsampled, so interpolate the crossing)
    const k = se.t.findIndex((t, i) => se.I[i] > se.H[i]);
    let cross = se.t[k];
    if (k > 0) {
      const d0 = se.I[k - 1] - se.H[k - 1], d1 = se.I[k] - se.H[k];
      cross = Math.ceil(se.t[k - 1] + ((se.t[k] - se.t[k - 1]) * d0) / (d0 - d1));
    }
    $("#f_imm_t").textContent =
      `Immune villagers on day 1,500. They overtake healthy villagers on day ${fmt(cross, 0)}.`;

    const cut = 100 * (1 - nets.summary.cum_infections / s.cum_infections);
    big("#f_nets", cut, 0, { prefix: "−", suffix: "%", small: "infections" });
    $("#f_nets_t").textContent =
      `${fmt(nets.summary.cum_infections, 0)} vs ${fmt(s.cum_infections, 0)} infections for $${fmt(nets.net_cost, 0)} of nets. R₀ falls to ${fmt(nets.R0, 2)}: still above 1.`;

    const a = mdLo.summary, b = mdHi.summary;
    const diff = (100 * Math.abs(b.cum_infections - a.cum_infections)) / a.cum_infections;
    big("#f_md", diff, 2, { suffix: "%", small: "change" });
    const mosq = (n) => (n >= 1e6 ? `${fmt(n / 1e6, 2)} million` : n < 1 ? "fewer than 1" : fmt(n, 0));
    $("#f_md_t").textContent =
      `${fmt(a.cum_infections, 0)} vs ${fmt(b.cum_infections, 0)} infections, even though the mosquito population ends at ${mosq(a.final_mosquitoes)} vs ${mosq(b.final_mosquitoes)}. Only the infected fraction matters.`;
  } catch (err) {
    console.error(err);
    $("#f_peak_t").textContent = "Could not reach the simulation server. Is python app.py running?";
  }
}

const c1 = createChart($("#c_sens1"), { markers: true, height: 260 });
const c2 = createChart($("#c_sens2"), { markers: true, height: 260 });

async function runSweep() {
  const name = $("#sens_param").value;
  let base = {};
  if ($("#sens_mine").checked) {
    const mine = recallParams();
    if (mine) base = { ...mine };
  }
  base.days = 1500;
  const btn = $("#run_sens");
  btn.disabled = true; btn.textContent = "Running…";
  try {
    const d = await sensitivity(name, base);
    const x = d.rows.map((r) => (name === "gamma" ? 1 / r.value : r.value));
    const label = name === "gamma" ? "Days sick (1/γ)" : $("#sens_param").selectedOptions[0].text;
    const xf = (v) => (name === "gamma" ? fmt(v, 0) : v < 0.01 ? v.toFixed(4) : v.toFixed(3));
    const ax = { xlabel: label, xfmt: xf };
    c1.update(x, [{ key: "S", label: "Peak sick", values: d.rows.map((r) => r.peak_sick) }], ax);
    c2.update(x, [
      { key: "H", label: "Healthy", values: d.rows.map((r) => r.final_healthy) },
      { key: "I", label: "Immune", values: d.rows.map((r) => r.final_immune) },
    ], ax);
    $("#sens_tbl").innerHTML =
      `<thead><tr><th scope="col">${label}</th><th>R₀</th><th>Peak sick</th><th>Peak day</th><th>Healthy (end)</th><th>Immune (end)</th><th>Infections</th><th>Malaria deaths</th></tr></thead><tbody>` +
      d.rows.map((r, i) => `<tr><td>${xf(x[i])}</td><td>${fmt(r.R0, 2)}</td><td>${fmt(r.peak_sick)}</td><td>${fmt(r.peak_day, 0)}</td><td>${fmt(r.final_healthy)}</td><td>${fmt(r.final_immune)}</td><td>${fmt(r.cum_infections, 0)}</td><td>${fmt(r.deaths, 2)}</td></tr>`).join("") +
      "</tbody>";
  } catch (err) {
    console.error(err);
    $("#sens_tbl").innerHTML = `<tbody><tr><td>Sweep failed. Is python app.py running?</td></tr></tbody>`;
  } finally {
    btn.disabled = false; btn.textContent = "Run sweep";
  }
}

$("#run_sens").addEventListener("click", runSweep);
$("#sens_param").addEventListener("change", runSweep);
if (!recallParams()) { $("#sens_mine").disabled = true; $("#sens_mine").parentElement.title = "Run the simulator first"; }

keyFindings();
runSweep();
