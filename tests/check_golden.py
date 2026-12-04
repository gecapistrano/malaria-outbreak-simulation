#!/usr/bin/env python3
"""Regression check: the website must keep producing the exact numbers in the paper.

How it works
    It calls the website's own API (/api/simulate, /api/sensitivity, /api/verify) for the
    paper's scenarios (Table 10) and compares every number with a saved copy in
    tests/golden_api.json ("golden snapshot").

Usage (from the project folder)
    python tests/check_golden.py          # compare: prints IDENTICAL or DIFFERENT
    python tests/check_golden.py --save   # overwrite the snapshot with the current output

When to use it
    Run it after ANY change. Changing the look of the site (HTML, CSS, JavaScript) should
    never change a number, so DIFFERENT after a design change means something broke.
    Only use --save when you changed the model on purpose (for example new default values
    in malaria_model.py) and you have checked that the new numbers are correct.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))  # so "import app" finds app.py in the project folder
import app  # noqa: E402

GOLDEN = os.path.join(HERE, "golden_api.json")
BASE = {"days": 1500}
# Each entry is the JSON body sent to /api/simulate (missing keys use the model defaults).
SCENARIOS = {
    "basic_200": {"days": 200},
    "basic_1500": BASE,
    "relapse": {**BASE, "relapse": True},
    "seasonal": {**BASE, "seasonal": True},
    "nets_treated_60": {**BASE, "net_coverage": 0.6, "net_type": "treated"},
    "nets_untreated_60": {**BASE, "net_coverage": 0.6, "net_type": "untreated"},
    "all": {**BASE, "relapse": True, "seasonal": True, "net_coverage": 0.6},
}


def collect():
    c = app.app.test_client()
    out = {k: c.post("/api/simulate", json=v).get_json() for k, v in SCENARIOS.items()}
    out["sens_beta"] = c.get("/api/sensitivity?param=beta&days=1500").get_json()
    out["verify_all_passed"] = c.get("/api/verify").get_json()["all_passed"]
    return out


if __name__ == "__main__":
    now = collect()
    if "--save" in sys.argv:
        with open(GOLDEN, "w") as fh:
            json.dump(now, fh, sort_keys=True)
        print(f"saved {GOLDEN}")
        sys.exit(0)
    with open(GOLDEN) as fh:
        ref = json.load(fh)
    # round-trip through JSON so both sides have identical types
    now = json.loads(json.dumps(now, sort_keys=True))
    bad = [k for k in ref if ref[k] != now.get(k)]
    print("IDENTICAL to golden snapshot" if not bad else f"DIFFERENT: {bad}")
    sys.exit(1 if bad else 0)
