// The settings form: read/write values, plain-language value labels, "default" ticks,
// per-setting reset, scenario presets and the "show technical terms" switch.
// Values and presets are the same as the original page (classic.html).

const $ = (s) => document.querySelector(s);
const DAILY_MALARIA_DEATH = 0.00016123; // delta in malaria_model.py

export const DEFAULTS = {
  days: 200, beta: 0.24, iota: 0.01, sickdays: 1, mb: 0.01, md: 0.011,
  nets: 0, net_type: "treated", relapse: false, seasonal: false,
};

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
    const v = +document.getElementById(seg.dataset.for).value;
    let any = false;
    seg.querySelectorAll("button").forEach((b) => {
      const on = Math.abs(+b.dataset.value - v) < 1e-9;
      any = any || on;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.title = document.body.classList.contains("show-tech") ? `value ${b.dataset.value}` : "";
    });
    seg.classList.toggle("custom", !any); // a fine-tuned value between the choices
  });
  const nt = $("#net_type").value;
  document.querySelectorAll(".net-card").forEach((b) => b.setAttribute("aria-pressed", b.dataset.value === nt ? "true" : "false"));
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

/**
 * onEdit(): a control was moved (caller debounces the run).
 * onApply(): a preset or Reset was chosen (caller runs at once).
 */
export function bindControls({ onEdit, onApply }) {
  document.querySelectorAll("#controls input:not(#tech_toggle), #controls select").forEach((el) => {
    const h = () => { markPreset(null); syncLabels(); onEdit(); };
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
      sel.value = b.dataset.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });
  document.querySelectorAll(".reset-one").forEach((b) => {
    b.addEventListener("click", () => {
      const id = b.dataset.reset;
      setControls({ [id]: DEFAULTS[id] });
      markPreset(null);
      onEdit();
    });
  });
  document.querySelectorAll("[data-preset]").forEach((b) => {
    b.addEventListener("click", () => {
      setControls({ ...DEFAULTS, ...PRESETS[b.dataset.preset] });
      markPreset(b.dataset.preset);
      onApply();
    });
  });
  $("#reset").addEventListener("click", () => {
    setControls(DEFAULTS);
    markPreset("base200");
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
  markPreset("base200");
}
