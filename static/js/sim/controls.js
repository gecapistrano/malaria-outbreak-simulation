// Sidebar controls: read/write values, live labels, scenario presets.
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

export function syncLabels() {
  const set = (id, text) => { const o = document.getElementById("o_" + id); if (o) o.textContent = text; };
  set("days", (+$("#days").value).toLocaleString());
  set("beta", (+$("#beta").value).toFixed(2));
  set("iota", (+$("#iota").value).toFixed(3));
  set("sickdays", $("#sickdays").value === "1" ? "1 (textbook)" : $("#sickdays").value);
  set("mb", (+$("#mb").value).toFixed(3));
  set("md", (+$("#md").value).toFixed(3));
  set("nets", Math.round(+$("#nets").value * 100) + "%");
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
  document.querySelectorAll("#controls input, #controls select").forEach((el) => {
    const h = () => { markPreset(null); syncLabels(); onEdit(); };
    el.addEventListener("input", h);
    el.addEventListener("change", h);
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
  setControls(DEFAULTS);
  markPreset("base200");
}
