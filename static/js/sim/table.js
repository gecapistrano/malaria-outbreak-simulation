// The ledger: day-by-day record in newspaper style. Built from the full time series so the
// user can choose "show every N days"; the worst day (most sick) is always included and
// stamped. On screen everything is rounded to whole people; the CSV keeps exact values.

import { fmt, stateAt } from "../common/format.js";

const ICON = {
  person: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="6.5" r="3.2"/><path d="M5.5 21v-4.5a6.5 6.5 0 0 1 13 0V21z"/></svg>',
  mosquito: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="9" cy="13" rx="3" ry="2"/><path d="M11.5 13.5l9 1.5M6.2 12.3L2 10M8 11c-1-3-3.5-5-6-5M10 11c1.5-3.5 5-5 8-4M7.5 15l-2.5 5M10 15l0 5M12 14.5l3 5"/></svg>',
  day: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/></svg>',
};
const COLS = [
  { key: "H", cls: "h", name: "Healthy", icon: ICON.person, group: "people" },
  { key: "S", cls: "s", name: "Sick", icon: ICON.person, group: "people" },
  { key: "I", cls: "i", name: "Immune", icon: ICON.person, group: "people" },
  { key: "R", cls: "r", name: "May fall sick again", icon: ICON.person, group: "people", relapseOnly: true },
  { key: "N", cls: "n", name: "All people", icon: ICON.person, group: "total" },
  { key: "Hm", cls: "hm", name: "Mosquitoes, no malaria", icon: ICON.mosquito, group: "mosq" },
  { key: "Im", cls: "im", name: "Mosquitoes with malaria", icon: ICON.mosquito, group: "mosq" },
];

let days = [];

function pickDays(d, every) {
  const total = d.params.days;
  const step = every === "auto" ? Math.max(1, niceStep(total / 12)) : +every;
  const set = new Set();
  for (let t = 0; t <= total; t += step) set.add(t);
  set.add(total);
  set.add(Math.round(d.summary.peak_day));
  return [...set].sort((a, b) => a - b);
}
function niceStep(raw) {
  for (const s of [5, 10, 20, 25, 50, 100, 125, 150, 200, 250, 500]) if (s >= raw) return s;
  return 500;
}

export function renderTable(tbl, d, every = "auto") {
  const cols = COLS.filter((c) => !c.relapseOnly || d.params.relapse);
  days = pickDays(d, every);
  const peakDay = Math.round(d.summary.peak_day);
  const rows = days.map((t) => ({ t, st: stateAt(d.series, t) }));
  // bar scales: people columns share the village size, mosquito columns share the swarm size
  const maxPeople = Math.max(...rows.map((r) => r.st.N));
  const maxMosq = Math.max(...rows.map((r) => r.st.M));
  const head = `<thead><tr><th scope="col" class="day">${ICON.day}<span>Day</span></th>` +
    cols.map((c) => `<th scope="col" class="${c.cls}">${c.icon}<span>${c.name}</span></th>`).join("") + "</tr></thead>";
  const body = rows.map(({ t, st }) => {
    const worst = t === peakDay;
    const cells = cols.map((c) => {
      const v = Math.round(c.key === "S" && worst ? d.summary.peak_sick : st[c.key]);
      if (c.group === "total") return `<td><span class="cell"><b>${fmt(v, 0)}</b><span></span></span></td>`;
      const max = c.group === "mosq" ? maxMosq : maxPeople;
      const pct = max > 0 ? Math.min(100, (100 * v) / max) : 0;
      return `<td><span class="cell ${c.cls}"><b>${fmt(v, 0)}</b><span class="bar ${c.cls}"><i style="width:${pct.toFixed(1)}%"></i></span></span></td>`;
    }).join("");
    return `<tr data-day="${t}"${worst ? ' class="worst"' : ""}><td class="day">${t}${worst ? '<span class="worst-stamp">Worst day</span>' : ""}</td>${cells}</tr>`;
  }).join("");
  tbl.innerHTML = head + "<tbody>" + body + "</tbody>";
}

/** Show only the rows up to `day` (none before the first play) and mark the latest one. */
export function highlightRow(tbl, day, started = true) {
  if (!days.length) return;
  const rows = tbl.querySelectorAll("tbody tr[data-day]");
  let latest = -1;
  rows.forEach((tr, i) => {
    const future = !started || days[i] > day + 1e-6;
    tr.classList.toggle("future", future);
    if (!future) latest = i;
  });
  rows.forEach((tr, i) => tr.classList.toggle("now", i === latest));
  let wait = tbl.querySelector("tr.waiting");
  if (latest < 0 && !wait) {
    wait = document.createElement("tr");
    wait.className = "waiting";
    wait.innerHTML = `<td colspan="99">Press play: the record fills in day by day.</td>`;
    tbl.querySelector("tbody").prepend(wait);
  } else if (latest >= 0 && wait) wait.remove();
}

export function downloadCsv(d) {
  const se = d.series;
  const head = "day,healthy,sick,immune,remission,villagers,healthy_mosq,infected_mosq\n";
  const body = se.t.map((t, i) => [t, se.H[i], se.S[i], se.I[i], se.R[i], se.N[i], se.Hm[i], se.Im[i]].join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([head + body], { type: "text/csv" }));
  a.download = "malaria_simulation.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
