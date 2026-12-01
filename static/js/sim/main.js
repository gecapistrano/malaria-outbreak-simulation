// Simulator page: controls -> /api/simulate -> stat boxes, summary sentence, village,
// morphing charts and the day-by-day record. All numbers come from malaria_model.py.

import { simulate, rememberParams } from "../common/api.js";
import { createChart } from "../common/charts.js";
import { fmt } from "../common/format.js";
import { bindControls, readParams } from "./controls.js";
import { renderKpis } from "./kpis.js";
import { renderTable, highlightRow, downloadCsv } from "./table.js";
import { createTimeline } from "./timeline.js";
import { summarySentence } from "./summary.js";

const $ = (s) => document.querySelector(s);

const timeline = createTimeline({
  range: $("#tl_day"), play: $("#tl_play"), out: $("#tl_out"),
  speed: $("#tl_speed"), season: $("#tl_season"), status: $("#tl_status"),
});
const seek = (day) => timeline.seek(day);
const humans = createChart($("#c_humans"), { onSeek: seek, digits: 0 });
const mosq = createChart($("#c_mosq"), { onSeek: seek, digits: 0 });

let village = null, last = null, lastWhole = -1;
timeline.on((day) => {
  humans.setCursor(day);
  mosq.setCursor(day);
  highlightRow($("#tbl"), day);
  if (village) village.setDay(day);
  // plain-language sentence and photo caption change once per whole day
  const whole = Math.round(day);
  if (last && whole !== lastWhole) {
    lastWhole = whole;
    $("#summary").innerHTML = summarySentence(last, day);
    $("#photo_caption").innerHTML = `<b>Fig. 2.</b> The village at dusk, day ${whole.toLocaleString()}.`;
  }
});

let running = false, queued = false, timer = 0, prevDays = null, first = true;

// The 3D village is optional: if WebGL or the module fails, the charts still work.
import("../three/village.js")
  .then(({ createVillage }) => {
    const stage = $("#stage");
    stage.hidden = false;
    village = createVillage(stage);
    if (!village) { stage.hidden = true; return; }
    if (last) { village.setData(last); village.setDay(timeline.day); }
  })
  .catch((err) => console.warn("3D village unavailable:", err));

function render(d) {
  if (village) village.setData(d);
  const se = d.series;
  renderKpis($("#kpis"), d);
  const hs = [{ key: "H", values: se.H }, { key: "S", values: se.S }, { key: "I", values: se.I }];
  if (d.params.relapse) hs.push({ key: "R", values: se.R });
  humans.update(se.t, hs);
  mosq.update(se.t, [{ key: "Hm", values: se.Hm }, { key: "Im", values: se.Im }]);
  renderTable($("#tbl"), d, $("#tbl_every").value);
  lastWhole = -1;
  // a new run length jumps the clock to the end; other edits keep the current day
  timeline.setData(d, { toEnd: prevDays !== null && prevDays !== d.params.days });
  prevDays = d.params.days;
  // first visit: watch the outbreak unfold from day 0 (not with reduced motion),
  // unless a deep link asked for a specific day (/?preset=all&day=500)
  if (first) {
    first = false;
    if (deepDay !== null) timeline.seek(deepDay);
    else if (timeline.canAutoplay()) {
      // start the outbreak when the village first scrolls into view, not behind the hero
      timeline.seek(0);
      const io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) { io.disconnect(); timeline.play(); }
      }, { threshold: 0.35 });
      io.observe($("#timeline"));
    }
  }
  $("#limit_note").innerHTML = d.limited_steps > 0
    ? `With the standard settings each sickness lasts about one day.<span class="tech"> (Outflow limited on ${fmt(d.limited_steps, 0)} of ${fmt(d.params.days, 0)} steps because γ + ι + δ + d &gt; 1.)</span> Change it under “More settings”.`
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
    $("#limit_note").textContent = "Could not reach the simulation. Is python app.py running?";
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

// Deep links for the presentation: /?preset=nets&day=591 opens that scenario at that day.
const qs = new URLSearchParams(location.search);
const deepDay = qs.has("day") && Number.isFinite(+qs.get("day")) ? +qs.get("day") : null;
const deepPreset = document.querySelector(`[data-preset="${CSS.escape(qs.get("preset") || "")}"]`);

$("#csv").addEventListener("click", () => last && downloadCsv(last));
$("#tbl_every").addEventListener("change", (e) => {
  if (!last) return;
  renderTable($("#tbl"), last, e.target.value);
  highlightRow($("#tbl"), timeline.day);
});
$("#print_filter").addEventListener("change", (e) => $("#stage").classList.toggle("print", e.target.checked));

if (deepPreset) deepPreset.click(); else run();
