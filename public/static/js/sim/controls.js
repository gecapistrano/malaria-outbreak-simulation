// The settings form: read/write values, plain-language value labels, "default" ticks,
// per-setting reset, scenario presets and the "show technical terms" switch.
// Default values and presets are the paper's (Table 2 and the Table 10 scenarios).
//
// To add a new setting:
//   1. add the input (with a matching id) to templates/index.html,
//   2. add its default to DEFAULTS and send it in readParams() below,
//   3. accept it in app.py (params_from / LIMITS) and use it in malaria_model.py (Params).
// DEFAULTS must match the Params class in malaria_model.py.

const $ = (s) => document.querySelector(s);
const DAILY_MALARIA_DEATH = 0.00016123; // delta in malaria_model.py

export const DEFAULTS = {
  days: 200, beta: 0.24, iota: 0.01, sickdays: 1, mb: 0.01, md: 0.011,
  nets: 0, net_type: "treated", relapse: false, seasonal: false,
};

// The situation buttons ("Basic 200 days", "Relapse", ...). Missing keys use DEFAULTS.
export const PRESETS = {
  base200: {},
  base1500: { days: 1500 },
  relapse: { days: 1500, relapse: true },
  season: { days: 1500, seasonal: true },
  nets: { days: 1500, nets: 0.6 },
  all: { days: 1500, relapse: true, seasonal: true, nets: 0.6 },
};

/** Parameters in the shape /api/simulate expects. */
export function readParams() {
  const sd = +$("#sickdays").value;
  return {
    days: +$("#days").value,
    beta: +$("#beta").value,
    iota: +$("#iota").value,
    gamma: sd === 1 ? 1 - DAILY_MALARIA_DEATH : 1 / sd,
    mb: +$("#mb").value,
    md: +$("#md").value,
    net_coverage: +$("#nets").value,
    net_type: $("#net_type").value,
    relapse: $("#relapse").checked,
    seasonal: $("#seasonal").checked,
  };
}

export function setControls(v) {
  for (const [k, val] of Object.entries(v)) {
    const el = document.getElementById(k);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = !!val; else el.value = val;
  }
  syncLabels();
}

/** Value as a person would say it, compared with the default. */
function relative(id) {
  const el = document.getElementById(id), v = +el.value, d = +DEFAULTS[id];
  if (Math.abs(v - d) < 1e-9) return "normal";
  if (d === 0) return v === 0 ? "none" : "";
  const r = v / d;
  if (r === 0) return "none";
  if (r < 1) return r <= 0.55 ? `${Math.round(100 - 100 * r)}% less` : `${Math.round(100 - 100 * r)}% less`;
  return r >= 1.95 ? `${(Math.round(r * 10) / 10).toLocaleString()}× normal` : `${Math.round(100 * r - 100)}% more`;
}

export function syncLabels() {
  const set = (id, text) => { const o = document.getElementById("o_" + id); if (o) o.textContent = text; };
  const days = +$("#days").value;
  set("days", days >= 365 ? `${days.toLocaleString()} (${(days / 365).toFixed(1)} yrs)` : days.toLocaleString());
  set("beta", relative("beta"));
  set("iota", relative("iota"));
  set("nets", Math.round(+$("#nets").value * 100) + "%");
  set("sickdays", $("#sickdays").value === "1" ? "1 day" : $("#sickdays").value + " days");
  set("mb", relative("mb"));
  set("md", relative("md"));
  syncChoices();
  // technical values next to the plain ones
  document.querySelectorAll(".ctrl[data-default]").forEach((c) => {
    const input = c.querySelector("input[type=range]");
    const changed = Math.abs(+input.value - +c.dataset.default) > 1e-9;
    c.querySelector(".reset-one").classList.toggle("changed", changed);
    const o = c.querySelector("output");
    if (document.body.classList.contains("show-tech") && ["beta", "iota", "mb", "md"].includes(input.id)) o.textContent += ` · ${(+input.value).toFixed(3)}`;
  });
}

/** Highlight the segmented choice (or net card) that matches each exact value. */
function syncChoices() {
  document.querySelectorAll(".seg[data-for]").forEach((seg) => {
    const id = seg.dataset.for, v = +document.getElementById(id).value, picked = chosen.has(id);
    let any = !picked; // an unchosen setting is "empty", not "custom"
    seg.classList.toggle("unset", !picked);
    seg.querySelectorAll("button").forEach((b) => {
      const on = picked && Math.abs(+b.dataset.value - v) < 1e-9;
      any = any || on;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.title = document.body.classList.contains("show-tech") ? `value ${b.dataset.value}` : "";
    });
    seg.classList.toggle("custom", !any); // a fine-tuned value between the choices
  });
  const nt = $("#net_type").value, ntPicked = chosen.has("net_type");
  document.querySelectorAll(".net-card").forEach((b) => b.setAttribute("aria-pressed", ntPicked && b.dataset.value === nt ? "true" : "false"));
}

function placeTicks() {
  document.querySelectorAll(".ctrl[data-default]").forEach((c) => {
    const input = c.querySelector("input[type=range]");
    const pct = (+c.dataset.default - +input.min) / (+input.max - +input.min);
    c.querySelector(".track").style.setProperty("--pct", Math.max(0, Math.min(1, pct)));
  });
}

function markPreset(name) {
  document.querySelectorAll("[data-preset]").forEach((b) => {
    const on = b.dataset.preset === name;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

// ---------------------------------------------------------------------------
// Nothing is pre-selected. The simulation can run once the user has either picked a
// situation or chosen every main setting. "More settings" are optional and keep the
// paper's normal values until changed; the two switches are plain on/off answers.
// ---------------------------------------------------------------------------
const MAIN = { days: "Days to watch", beta: "How often mosquitoes bite", iota: "How fast people become immune", nets: "Homes with bed nets", net_type: "Type of net" };
const chosen = new Set();
let notify = () => {};

/** Settings still missing before the simulation can run (empty = ready). */
export function missing() {
  const need = ["days", "beta", "iota", "nets"];
  if (+$("#nets").value > 0) need.push("net_type");
  return need.filter((k) => !chosen.has(k)).map((k) => MAIN[k]);
}
export const isReady = () => missing().length === 0;

function choose(id) { if (id) chosen.add(id); }

/**
 * onEdit(): a control was moved (caller debounces the run).
 * onApply(): a preset was chosen (caller runs at once).
 * onState(ready, missing): readiness changed or may have changed.
 */
export function bindControls({ onEdit, onApply, onState = () => {} }) {
  notify = () => onState(isReady(), missing());
  document.querySelectorAll("#controls input:not(#tech_toggle), #controls select").forEach((el) => {
    const h = () => { choose(el.id); markPreset(null); syncLabels(); notify(); onEdit(); };
    el.addEventListener("input", h);
    el.addEventListener("change", h);
  });
  // segmented choices and net cards write into the exact inputs (one source of truth)
  document.querySelectorAll(".seg[data-for] button").forEach((b) => {
    b.addEventListener("click", () => {
      const input = document.getElementById(b.parentElement.dataset.for);
      input.value = b.dataset.value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });
  document.querySelectorAll(".net-card").forEach((b) => {
    b.addEventListener("click", () => {
      const sel = $("#net_type");
      choose("net_type");
      sel.value = b.dataset.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });
  document.querySelectorAll(".reset-one").forEach((b) => {
    b.addEventListener("click", () => {
      const id = b.dataset.reset;
      choose(id);
      setControls({ [id]: DEFAULTS[id] });
      markPreset(null);
      notify();
      onEdit();
    });
  });
  document.querySelectorAll("[data-preset]").forEach((b) => {
    b.addEventListener("click", () => {
      Object.keys(DEFAULTS).forEach(choose); // a situation sets every parameter
      setControls({ ...DEFAULTS, ...PRESETS[b.dataset.preset] });
      markPreset(b.dataset.preset);
      notify();
      onApply();
    });
  });
  $("#reset").addEventListener("click", () => {
    // back to the empty state: nothing chosen, no situation, nothing to play
    chosen.clear();
    setControls(DEFAULTS);
    markPreset(null);
    notify();
    onApply();
  });
  const tech = $("#tech_toggle");
  if (tech) {
    try { tech.checked = localStorage.getItem("malaria.tech") === "1"; } catch (_) { /* storage blocked */ }
    const apply = () => {
      document.body.classList.toggle("show-tech", tech.checked);
      try { localStorage.setItem("malaria.tech", tech.checked ? "1" : "0"); } catch (_) { /* ignore */ }
      syncLabels();
    };
    tech.addEventListener("change", apply);
    apply();
  }
  placeTicks();
  setControls(DEFAULTS);
  markPreset(null);
  notify();
}
