// Simulator page: controls -> /api/simulate -> KPIs, timeline, morphing charts, table.

import { simulate, rememberParams } from "../common/api.js";
import { createChart } from "../common/charts.js";
import { fmt } from "../common/format.js";
import { bindControls, readParams } from "./controls.js";
import { renderKpis } from "./kpis.js";
import { renderTable, highlightRow, downloadCsv } from "./table.js";
import { createTimeline } from "./timeline.js";

const $ = (s) => document.querySelector(s);

const timeline = createTimeline({
  range: $("#tl_day"), play: $("#tl_play"), out: $("#tl_out"),
  speed: $("#tl_speed"), season: $("#tl_season"), status: $("#tl_status"),
});
const seek = (day) => timeline.seek(day);
const humans = createChart($("#c_humans"), { onSeek: seek });
const mosq = createChart($("#c_mosq"), { onSeek: seek });

timeline.on((day) => {
  humans.setCursor(day);
  mosq.setCursor(day);
  highlightRow($("#tbl"), day);
});

let last = null, running = false, queued = false, timer = 0, prevDays = null;

function render(d) {
  const se = d.series;
  renderKpis($("#kpis"), d);
  const hs = [{ key: "H", values: se.H }, { key: "S", values: se.S }, { key: "I", values: se.I }];
  if (d.params.relapse) hs.push({ key: "R", values: se.R });
  humans.update(se.t, hs);
  mosq.update(se.t, [{ key: "Hm", values: se.Hm }, { key: "Im", values: se.Im }]);
  renderTable($("#tbl"), d);
  // a new run length jumps the clock to the end; other edits keep the current day
  timeline.setData(d, { toEnd: prevDays !== null && prevDays !== d.params.days });
  prevDays = d.params.days;
  $("#limit_note").textContent = d.limited_steps > 0
    ? `Illness lasts one day at the textbook recovery rate (outflow limited on ${fmt(d.limited_steps, 0)} of ${fmt(d.params.days, 0)} steps). Raise "Days sick" under Advanced for longer illnesses.`
    : "";
}

async function run() {
  clearTimeout(timer);
  if (running) { queued = true; return; }
  running = true;
  document.body.classList.add("busy");
  try {
    const p = readParams();
    last = await simulate(p);
    rememberParams(p);
    render(last);
  } catch (err) {
    $("#limit_note").textContent = "Could not reach the simulation server. Is python app.py running?";
    console.error(err);
  } finally {
    running = false;
    document.body.classList.remove("busy");
    if (queued) { queued = false; run(); }
  }
}

bindControls({
  onEdit: () => { clearTimeout(timer); timer = setTimeout(run, 250); },
  onApply: run,
});

$("#csv").addEventListener("click", () => last && downloadCsv(last));
$("#tbl_more").addEventListener("click", (e) => {
  const all = $("#tbl").classList.toggle("all");
  e.currentTarget.setAttribute("aria-expanded", all ? "true" : "false");
  e.currentTarget.textContent = all ? "Show fewer rows" : "Show all rows";
});

run();
