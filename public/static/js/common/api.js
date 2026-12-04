// Thin wrappers around the Flask JSON endpoints (documented at the top of app.py).
// Every page talks to the server only through this file.

export async function simulate(params) {
  const r = await fetch("/api/simulate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!r.ok) throw new Error(`simulate failed: ${r.status}`);
  return r.json();
}

export async function sensitivity(param, params = {}) {
  const q = new URLSearchParams({ param });
  for (const [k, v] of Object.entries(params)) {
    if (v === false || v === undefined || v === null) continue; // server treats presence as "on"
    q.set(k, String(v));
  }
  const r = await fetch("/api/sensitivity?" + q);
  if (!r.ok) throw new Error(`sensitivity failed: ${r.status}`);
  return r.json();
}

export async function verify() {
  const r = await fetch("/api/verify");
  if (!r.ok) throw new Error(`verify failed: ${r.status}`);
  return r.json();
}

// Last simulator settings, so the Findings page can optionally reuse them.
const KEY = "malaria.lastParams";
export function rememberParams(p) {
  try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch (_) { /* storage may be blocked */ }
}
export function recallParams() {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (_) { return null; }
}
