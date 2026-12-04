#!/usr/bin/env python3
"""
Malaria Outbreak Simulation - web server (Flask)
------------------------------------------------
Serves the website and a small JSON API. All the science lives in malaria_model.py
(the same code used for the paper); this file only turns web requests into model
calls and model results into JSON.

    pip install -r requirements.txt
    python app.py            -> open http://127.0.0.1:5000

Pages (HTML files in templates/)
    GET  /                 the simulator (index.html)
    GET  /model            "How it works" (model.html)
    GET  /findings         answers to the paper's research questions (findings.html)
    GET  /verify           the 11 verification checks (verify.html)
    GET  /about            team and sources (about.html)

API (called by the JavaScript in public/static/js/common/api.js)
    POST /api/simulate     run one simulation; body = settings as JSON
    GET  /api/sensitivity  sweep one setting (?param=beta|iota|gamma|mb|md)
    GET  /api/findings     everything the Findings page shows (computed once, cached)
    GET  /api/verify       run the 11 verification tests

Deployment: Vercel finds the `app` object below automatically (no vercel.json needed)
and serves public/static/ from its CDN.

Adding a page: create templates/<name>.html that extends base.html, add a route below,
and add a link in the nav in templates/base.html.
"""
import functools
import math
import os
from dataclasses import replace, fields

import numpy as np
from flask import Flask, jsonify, render_template, request

import malaria_model as mm

# Static files live in public/static so Vercel serves them straight from its CDN at /static/...
# (fast, cached). Locally Flask serves the same folder at the same URLs.
app = Flask(__name__, static_folder="public/static", static_url_path="/static")
# Reload templates when index.html changes, even with debug mode off.
app.config["TEMPLATES_AUTO_RELOAD"] = True

# Limits keep the public demo fast and the inputs inside the model's bounds.
LIMITS = {
    "days": (10, 5000), "beta": (0.0, 1.0), "iota": (0.0, 0.5),
    "gamma": (0.005, 1.0), "mb": (0.0, 0.1), "md": (0.0, 0.1),
    "H0": (1, 100000), "S0": (0, 100000), "Hm0": (1, 1000000),
    "Im0": (0, 1000000), "net_coverage": (0.0, 1.0),
    "p_relapse": (0.0, 1.0), "relapse_rate": (0.0, 1.0),
}
# Names of every numeric setting the model accepts (read from the Params dataclass).
NUMERIC = {f.name for f in fields(mm.Params) if f.type in ("float", "int")}


def params_from(data: dict) -> mm.Params:
    """Build model settings from user input (JSON body or query string).

    Starts from the paper's defaults and only overrides keys it recognises. Numbers are
    clamped to LIMITS, so bad or extreme input can never crash or slow the server.
    Unknown keys and values that are not numbers are ignored.
    """
    p = mm.Params()
    for key, val in data.items():
        if key in ("relapse", "seasonal"):
            on = val is True or str(val).strip().lower() in ("1", "true", "on", "yes")
            p = replace(p, **{key: on})
        elif key == "net_type" and val in mm.NET_COST:
            p = replace(p, net_type=val)
        elif key in NUMERIC or key in LIMITS:
            try:
                v = float(val)
            except (TypeError, ValueError):
                continue
            if not math.isfinite(v):
                continue
            lo, hi = LIMITS.get(key, (-1e12, 1e12))
            v = min(max(v, lo), hi)
            p = replace(p, **{key: int(v) if key == "days" else v})
    return p


def downsample(res: dict, max_points: int = 800) -> dict:
    """Keep at most `max_points` evenly spaced days of each time series.

    A 5,000-day run would otherwise send 5,000 points per line to the browser; 800 is
    more than enough for a smooth chart and keeps the response small.
    """
    n = len(res["t"])
    idx = np.unique(np.linspace(0, n - 1, min(n, max_points)).round().astype(int))
    keys = ("t", "H", "S", "I", "R", "N", "Hm", "Im", "M", "cum_infections",
            "cum_malaria_deaths")
    return {k: np.round(res[k][idx], 4).tolist() for k in keys}


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    """The simulator. The paper's default settings are passed to the template."""
    return render_template("index.html", defaults=mm.Params().__dict__)


# Documentation pages (presentation only; all numbers come from the API).
@app.route("/model")
def model():
    return render_template("model.html")


@app.route("/findings")
def findings():
    return render_template("findings.html")


@app.route("/verify")
def verify():
    return render_template("verify.html")


@app.route("/about")
def about():
    return render_template("about.html")


# ---------------------------------------------------------------------------
# JSON API
# ---------------------------------------------------------------------------
@app.post("/api/simulate")
def api_simulate():
    """Run one simulation.

    Returns the time series for the charts and the 3D village ("series"), the summary
    numbers for the stat boxes ("summary"), R0, the bed-net cost and ~11 table rows.
    """
    p = params_from(request.get_json(force=True, silent=True) or {})
    res = mm.simulate(p)
    s = mm.summarize(res)
    out = {
        "series": downsample(res),
        "summary": s,
        "R0": mm.basic_reproduction_number(p),
        "growth_rate": mm.early_growth_rate(p),
        "effective_beta": mm.effective_bite_rate(p),
        "net_cost": mm.net_cost(p) if p.net_coverage > 0 else 0.0,
        "limited_steps": res["limited_steps"],
        "params": {k: v for k, v in p.__dict__.items()},
    }
    # table rows at ~10 evenly spaced days
    rows = []
    for d in np.linspace(0, p.days, 11):
        i = int(np.argmin(np.abs(res["t"] - d)))
        rows.append({"day": round(float(res["t"][i])),
                     **{k: round(float(res[k][i]), 1)
                        for k in ("H", "S", "I", "R", "N", "Hm", "Im")}})
    out["table"] = rows
    return jsonify(out)


@app.get("/api/sensitivity")
def api_sensitivity():
    """Run the model once per preset value of one setting (used by the Findings page).

    Any other query parameters (e.g. ?days=1500) change the base settings of every run.
    """
    name = request.args.get("param", "beta")
    presets = {
        "beta": [0.06, 0.09, 0.12, 0.15, 0.18, 0.24, 0.30, 0.36, 0.42, 0.48],
        "iota": [0.001, 0.0025, 0.005, 0.0075, 0.01, 0.02, 0.03, 0.05, 0.075, 0.1],
        "gamma": [1 - mm.DAILY_MALARIA_DEATH, 0.5, 1 / 3, 1 / 7, 1 / 14, 1 / 28],
        "mb": [0.005, 0.0075, 0.01, 0.0125, 0.015, 0.02, 0.03],
        "md": [0.005, 0.0075, 0.011, 0.015, 0.02, 0.03],
    }
    if name not in presets:
        return jsonify({"error": "unknown parameter"}), 400
    base = params_from({k: v for k, v in request.args.items() if k != "param"})
    rows = []
    for v in presets[name]:
        q = replace(base, **{name: v})
        s = mm.summarize(mm.simulate(q))
        rows.append({"value": v, "R0": mm.basic_reproduction_number(q),
                     "peak_sick": s["peak_sick"], "peak_day": s["peak_day"],
                     "final_healthy": s["final_healthy"],
                     "final_immune": s["final_immune"],
                     "cum_infections": s["cum_infections"],
                     "deaths": s["cum_malaria_deaths"]})
    return jsonify({"param": name, "rows": rows})


@functools.lru_cache(maxsize=1)
def _findings():
    """Everything the Findings page shows, computed with the paper's own functions
    (scenarios(), bed_net_study(), simulate(), summarize()) at full resolution.
    Read-only and deterministic, so it is computed once and cached."""
    base = mm.Params()
    r200 = mm.simulate(replace(base, days=200))
    r1500 = mm.simulate(replace(base, days=1500))
    s1500 = mm.summarize(r1500)
    R0 = mm.basic_reproduction_number(base)
    first = lambda mask: float(r[0]) if (r := np.flatnonzero(mask)).size else None  # noqa: E731

    def at(res, day):
        i = int(np.argmin(np.abs(res["t"] - day)))
        return {k: float(res[k][i]) for k in ("H", "S", "I", "N", "Hm", "Im", "M")}

    def small(res, keys, n=160):
        idx = np.unique(np.linspace(0, len(res["t"]) - 1, n).round().astype(int))
        return {k: np.round(res[k][idx], 3).tolist() for k in ("t", *keys)}

    # RQ3: the same parameter values as Tables 7-9 of the paper
    io_lo = mm.summarize(mm.simulate(replace(base, iota=0.001, days=1500)))
    io_hi = mm.summarize(mm.simulate(replace(base, iota=0.1, days=1500)))
    md_lo = mm.summarize(mm.simulate(replace(base, md=0.005, days=1500)))
    md_hi = mm.summarize(mm.simulate(replace(base, md=0.03, days=1500)))

    # RQ4: Table 10 scenarios
    sc = mm.scenarios(1500)
    scen = []
    for name, p in sc.items():
        s = mm.summarize(mm.simulate(p))
        scen.append({"scenario": name, "R0": mm.basic_reproduction_number(p), **s})

    # Validation against Ghana (Section 6.4, Table 12): same formulas as the paper's study
    years, pop = 1500 / 365, 525.0
    validation = {
        "prevalence_pct": 100 * float(np.mean(r1500["S"])) / pop,
        "incidence_per_1000_yr": s1500["cum_infections"] / years / pop * 1000,
        "mortality_per_100k_yr": s1500["cum_malaria_deaths"] / years / pop * 1e5,
    }
    return {
        "R0": R0,
        "beta_c": base.beta / R0,
        "q1": {"day100": at(r200, 100), "day200": at(r200, 200),
               "mosq_cross_day": first(r200["Im"] > r200["Hm"]),
               "series": small(r200, ("S", "I", "Im", "Hm"))},
        "q2": {"summary": s1500, "immune_cross_day": first(r1500["I"] > r1500["H"]),
               "series": small(r1500, ("H", "S", "I"))},
        "q3": {"iota_low": io_lo, "iota_high": io_hi, "md_low": md_lo, "md_high": md_hi},
        "scenarios": scen,
        "nets": mm.bed_net_study(1500),
        "validation": validation,
    }


def _json_safe(x):
    """NaN/inf are not valid JSON for browsers: send them as null."""
    if isinstance(x, float) and not math.isfinite(x):
        return None
    if isinstance(x, dict):
        return {k: _json_safe(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [_json_safe(v) for v in x]
    return x


@app.get("/api/findings")
def api_findings():
    return jsonify(_json_safe(_findings()))


@app.get("/api/verify")
def api_verify():
    """Run the model's 11 self-checks (Table 6 of the paper) and report pass/fail."""
    tests = mm.verify(verbose=False)
    return jsonify({"tests": tests, "all_passed": all(t["passed"] for t in tests)})


# Local development server. (On Vercel this block does not run.)
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)
