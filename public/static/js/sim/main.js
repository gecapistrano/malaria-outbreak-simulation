// Simulator page: settings -> /api/simulate -> village, stat boxes, charts and record.
// Results are revealed progressively: nothing before the first play, then everything up to the
// current day of the timeline (playing or scrubbed). All numbers come from malaria_model.py.

import { simulate, rememberParams } from "../common/api.js";
import { createChart } from "../common/charts.js";
import { fmt } from "../common/format.js";
import { bindControls, readParams, isReady } from "./controls.js";
import { createKpis } from "./kpis.js";
import { renderTable, highlightRow, downloadCsv } from "./table.js";
import { createTimeline } from "./timeline.js";

const $ = (s) => document.querySelector(s);

const timeline = createTimeline({
  range: $("#tl_day"), play: $("#tl_play"), out: $("#tl_out"),
  speed: $("#tl_speed"), season: $("#tl_season"), status: $("#tl_status"),
});
const seek = (day) => timeline.seek(day);
const humans = createChart($("#c_humans"), { onSeek: seek, digits: 0, height: 230 });
const mosq = createChart($("#c_mosq"), { onSeek: seek, digits: 0, height: 230 });
const kpis = createKpis($("#kpis"));

let village = null, last = null, lastWhole = -1;

/** Everything that follows the clock. */
function follow(day, { animate = false } = {}) {
  const started = timeline.started;
  humans.setReveal(started ? day : 0);
  mosq.setReveal(started ? day : 0);
  humans.setCursor(started ? day : null);
  mosq.setCursor(started ? day : null);
  highlightRow($("#tbl"), day, started);
  kpis.show(day, { started, animate: animate || !timeline.playing });
  if (village) village.setDay(day);
  const whole = Math.round(day);
  if (whole !== lastWhole) {
    lastWhole = whole;
    const when = style === "night" ? "at night" : "at dusk";
    $("#photo_caption").innerHTML = started
      ? `<b>Fig. 2.</b> The village ${when}, day ${whole.toLocaleString()}.`
      : `<b>Fig. 2.</b> The village ${when}. Press play to start.`;
  }
}
timeline.on((day) => follow(day));
timeline.onStart(() => { lastWhole = -1; });

let running = false, queued = false, timer = 0;

// ---------- the 3D village: "Night" (realistic, default) or "Classic" ----------
// Each style is loaded only when chosen (dynamic import), so the page opens fast.
// Optional: if WebGL or a module fails, the charts and figures still work.
let style = "night", introDone = false;
try { style = localStorage.getItem("malaria.style") || "night"; } catch (_) { /* storage blocked */ }
const styleSel = $("#style_sel");
styleSel.value = style;
async function mountVillage() {
  const stage = $("#stage");
  if (village && village.dispose) village.dispose();
  village = null;
  stage.hidden = false;
  try {
    if (style === "night") {
      const { createNightVillage } = await import("../village-night/night.js");
      village = createNightVillage(stage);
    } else {
      const { createVillage } = await import("../village-classic/village.js");
      village = createVillage(stage);
    }
  } catch (err) { console.warn("3D village unavailable:", err); }
  if (!village) { stage.hidden = true; return; }
  if (last) { village.setData(last); village.setDay(timeline.day); } else village.setData(null);
  lastWhole = -1;
  armIntro();
}
/** The Night style plays its cinematic intro the first time Play is pressed. */
function armIntro() {
  timeline.setGate(village && village.hasIntro && !introDone
    ? () => { introDone = true; return village.playIntro(last ? last.params.net_coverage : 0); }
    : null);
}
styleSel.addEventListener("change", () => {
  style = styleSel.value;
  try { localStorage.setItem("malaria.style", style); } catch (_) { /* ignore */ }
  mountVillage();
});
mountVillage();

function render(d) {
  if (village) village.setData(d);
  const se = d.series;
  kpis.setData(d);
  const hs = [{ key: "H", values: se.H }, { key: "S", values: se.S }, { key: "I", values: se.I }];
  if (d.params.relapse) hs.push({ key: "R", values: se.R });
  humans.update(se.t, hs);
  mosq.update(se.t, [{ key: "Hm", values: se.Hm }, { key: "Im", values: se.Im }]);
  renderTable($("#tbl"), d, $("#tbl_every").value);
  lastWhole = -1;
  timeline.setData(d); // emits the current day -> follow()
  follow(timeline.day, { animate: true });
  if (deepDay !== null && !deepDone) { deepDone = true; timeline.seek(deepDay); }
  $("#limit_note").innerHTML = d.limited_steps > 0
    ? `With the standard settings each sickness lasts about one day.<span class="tech"> (Outflow limited on ${fmt(d.limited_steps, 0)} of ${fmt(d.params.days, 0)} steps because γ + ι + δ + d &gt; 1.)</span> Change it under “More settings”.`
    : "";
}

const HINT = "Choose a situation or set the parameters to start.";

/** Back to "nothing chosen yet": no run, nothing to play, every result empty. */
function clearRun() {
  last = null;
  timeline.reset();
  kpis.clear(HINT);
  humans.setReveal(0); mosq.setReveal(0);
  humans.setCursor(null); mosq.setCursor(null);
  $("#tbl").innerHTML = `<tbody><tr class="waiting"><td colspan="99">${HINT}</td></tr></tbody>`;
  if (village) village.setData(null);
  $("#photo_caption").innerHTML = "<b>Fig. 2.</b> The village at dusk. Choose a situation to begin.";
  $("#limit_note").textContent = "";
  lastWhole = -1;
}

/** Lock or unlock play, and tell the user what is still missing. */
function onState(ready, miss) {
  timeline.setEnabled(ready);
  $("#gate_msg").hidden = ready;
  const todo = $("#todo");
  todo.classList.toggle("done", ready);
  todo.innerHTML = ready
    ? "All set. Press play to watch the village."
    : `Still to choose: ${miss.map((m) => `<b>${m}</b>`).join(", ")}. Or pick a situation above.`;
  if (!ready) clearRun();
}

async function run() {
  clearTimeout(timer);
  if (!isReady()) return; // locked until a situation or every main setting is chosen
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
  onState,
});

// Deep links for the presentation: /?preset=nets&day=591 opens that scenario at that day.
const qs = new URLSearchParams(location.search);
const deepDay = qs.has("day") && Number.isFinite(+qs.get("day")) ? +qs.get("day") : null;
let deepDone = false;
const deepPreset = document.querySelector(`[data-preset="${CSS.escape(qs.get("preset") || "")}"]`);

$("#csv").addEventListener("click", () => last && downloadCsv(last));
$("#tbl_every").addEventListener("change", (e) => {
  if (!last) return;
  renderTable($("#tbl"), last, e.target.value);
  highlightRow($("#tbl"), timeline.day, timeline.started);
});

// Nothing runs until the user picks a situation or sets the main parameters
// (a deep link with ?preset=... counts as picking that situation).
if (deepPreset) deepPreset.click();
