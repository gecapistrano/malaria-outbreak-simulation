#!/usr/bin/env python3
"""
Malaria Model - demo web site (Flask)
-------------------------------------
Runs the SAME model code as the paper (malaria_model.py) behind a small web page.

    pip install -r requirements.txt
    python app.py            -> open http://127.0.0.1:5000

Endpoints
    GET  /                 the demo page (templates/index.html)
    POST /api/simulate     run one simulation, returns JSON time series + summary
    GET  /api/sensitivity  sweep one parameter (beta, iota, gamma, mb, md)
    GET  /api/verify       run the 11 verification tests
"""
import math
import os
from dataclasses import replace, fields

import numpy as np
from flask import Flask, jsonify, render_template, request

import malaria_model as mm

app = Flask(__name__)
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
NUMERIC = {f.name for f in fields(mm.Params) if f.type in ("float", "int")}


def params_from(data: dict) -> mm.Params:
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
    n = len(res["t"])
    idx = np.unique(np.linspace(0, n - 1, min(n, max_points)).round().astype(int))
    keys = ("t", "H", "S", "I", "R", "N", "Hm", "Im", "M", "cum_infections",
            "cum_malaria_deaths")
    return {k: np.round(res[k][idx], 4).tolist() for k in keys}


@app.route("/")
def index():
    return render_template("index.html", defaults=mm.Params().__dict__)


@app.route("/classic")
def classic():
    """The original single-page demo, kept unchanged as a fallback."""
    return render_template("classic.html", defaults=mm.Params().__dict__)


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


@app.post("/api/simulate")
def api_simulate():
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


@app.get("/api/verify")
def api_verify():
    tests = mm.verify(verbose=False)
    return jsonify({"tests": tests, "all_passed": all(t["passed"] for t in tests)})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)
