// Results table (11 rows from the API) with a "show all" toggle, the row nearest to
// the timeline day highlighted, and CSV download of the full series.

import { fmt } from "../common/format.js";

const NAMES = { day: "Day", H: "Healthy", S: "Sick", I: "Immune", R: "Remission", N: "Villagers", Hm: "Healthy mosq.", Im: "Infected mosq." };
const VISIBLE = 6;
let rows = [];

export function renderTable(tbl, d) {
  const cols = ["day", "H", "S", "I"].concat(d.params.relapse ? ["R"] : []).concat(["N", "Hm", "Im"]);
  rows = d.table.map((r) => r.day);
  // show the first rows and the last one, so the end state is always visible
  tbl.innerHTML =
    "<thead><tr>" + cols.map((c) => `<th scope="col">${NAMES[c]}</th>`).join("") + "</tr></thead><tbody>" +
    d.table.map((r, i) => {
      const extra = i >= VISIBLE - 1 && i < d.table.length - 1;
      return `<tr data-day="${r.day}"${extra ? ' class="extra"' : ""}>` +
        cols.map((c) => `<td>${c === "day" ? r[c] : fmt(r[c], 1)}</td>`).join("") + "</tr>";
    }).join("") + "</tbody>";
}

export function highlightRow(tbl, day) {
  if (!rows.length) return;
  let best = 0;
  rows.forEach((r, i) => { if (Math.abs(r - day) < Math.abs(rows[best] - day)) best = i; });
  tbl.querySelectorAll("tbody tr").forEach((tr, i) => tr.classList.toggle("now", i === best));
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
