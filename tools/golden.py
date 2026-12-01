#!/usr/bin/env python3
"""Guard for the UI redesign: the website must keep producing the paper's numbers.

    python tools/golden.py --save   # record API output for the six Table 10 scenarios
    python tools/golden.py          # compare current API output with the record

Only the presentation layer may change, so any difference here is a bug.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import app  # noqa: E402

GOLDEN = os.path.join(HERE, "golden_api.json")
BASE = {"days": 1500}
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
