#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
===============================================================================
 MALARIA TRANSMISSION MODEL
 Computational Science Final Project
 Topic: "Malaria Model: Model aspects of malaria transmission and examine how
         selected parameters affect the simulated system."
-------------------------------------------------------------------------------
 Reference model: Gordon, S. I. & Guilfoos, B. (2017). Introduction to Modeling
 and Simulation with MATLAB and Python, Chapter 14 (Malaria project), which uses
 the "Mathematical Modeling for Malaria Control" materials (Computational
 Modeling Day / XSEDE).

 SYSTEM
   Humans (villagers):  H = healthy (susceptible), S = sick (infected),
                        I = immune,  R = in remission (only if relapse is on)
   Mosquitoes:          Hm = healthy (uninfected), Im = infected

 BASIC MODEL (difference equations, time step dt in days; default dt = 1 day)
   N = H + S + I (+ R)               M = Hm + Im
   births          = b * N           mosquito births    = mb * M
   healthy deaths  = d * H           healthy mosq dies  = md * Hm
   new infections  = beta * H * Im/M mosquito infection = beta * Hm * S/(N+1)
   sick deaths     = (delta + d) * S infected mosq dies = md * Im
   immune deaths   = d * I
   recoveries      = gamma * S
   gain immunity   = iota * S

   H(t+dt)  = H  + dt*(births + recoveries - healthy deaths - new infections)
   S(t+dt)  = S  + dt*(new infections - recoveries - gain immunity - sick deaths)
   I(t+dt)  = I  + dt*(gain immunity - immune deaths)
   Hm(t+dt) = Hm + dt*(mosquito births - healthy mosq dies - mosquito infection)
   Im(t+dt) = Im + dt*(mosquito infection - infected mosq dies)

 ADDITIONAL COMPONENTS (relax initial assumptions; each can be switched on)
   1. Relapse      : a fraction of recovered villagers keep dormant parasites
                     (remission compartment R) and later relapse to sick.
   2. Seasonality  : mosquito birth/death rates vary over a 365-day cycle
                     (corrected, non-negative form of the textbook formula).
   3. Bed nets     : insecticide-treated / untreated nets reduce bites on
                     covered villagers, with a simple cost calculation.

 HOW TO RUN
   python malaria_model.py              # full study -> ./output (figures, CSV,
                                        #               verification report)
   python malaria_model.py --days 365 --beta 0.3 --iota 0.02   # single run
   python malaria_model.py --help

 Requirements: Python 3.9+, numpy, matplotlib (scipy optional - used only for
 the RK45 cross-check in the verification step).

 NOTES FOR DEVELOPERS
   * The website (app.py) imports this file directly, so every number on the site
     comes from here. Change the science here, never in the JavaScript.
   * Default values live in the Params class below. The simulator's sliders have
     their own copy of the defaults in public/static/js/sim/controls.js (DEFAULTS),
     so update both if you change one.
   * After any change, run `python malaria_model.py --verify` (11 checks) and
     `python tests/check_golden.py` (website still matches the paper).
===============================================================================
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
from dataclasses import dataclass, asdict, replace, field
from typing import Dict, List, Optional

import numpy as np

# ----------------------------------------------------------------------------
# 1. PARAMETERS
# ----------------------------------------------------------------------------
# Default values are those given in the project materials (Chapter 14).
DAILY_MALARIA_DEATH = 0.00016123          # delta (annual 0.0588486)


@dataclass
class Params:
    """All model inputs. Rates are per day unless stated otherwise."""
    # --- initial conditions ---
    H0: float = 499.0          # healthy villagers
    S0: float = 1.0            # sick villagers
    I0: float = 0.0            # immune villagers
    R0_rem: float = 0.0        # villagers in remission (relapse extension)
    Hm0: float = 1000.0        # healthy mosquitoes
    Im0: float = 0.0           # infected mosquitoes

    # --- human rates ---
    b: float = 0.000092        # birth rate (annual 0.03358)
    d: float = 0.00001945      # natural death rate (annual 0.0071)
    delta: float = DAILY_MALARIA_DEATH      # malaria-induced death rate
    gamma: float = 1.0 - DAILY_MALARIA_DEATH  # recovery rate (= 1 - delta)
    iota: float = 0.01         # immunity rate (sick -> immune)

    # --- mosquito rates ---
    mb: float = 0.01           # mosquito birth rate
    md: float = 0.011          # mosquito death rate
    beta: float = 0.24         # mosquito bite (transmission) rate

    # --- simulation control ---
    days: int = 200            # length of the simulation
    dt: float = 1.0            # time step (days)

    # --- extension 1: relapse ---
    relapse: bool = False
    p_relapse: float = 0.17    # fraction of recoveries that enter remission
    relapse_rate: float = 1.0 / 60.0   # remission -> sick (mean 60 days)

    # --- extension 2: seasonality ---
    seasonal: bool = False
    mb_max: float = 0.02       # peak mosquito birth rate
    md_max: float = 0.022      # peak mosquito death rate
    season_phase: float = 1.0  # phase shift (radians), as in the textbook

    # --- extension 3: bed nets ---
    net_coverage: float = 0.0  # fraction of villagers sleeping under nets
    net_type: str = "treated"  # "treated" (ITN) or "untreated"


# Net data from the project materials: ITNs cut uncomplicated malaria episodes
# by 50% vs. no nets and by 39% vs. untreated nets; each net covers 2 people.
NET_COST = {"treated": 3.50, "untreated": 2.50}       # US$ per net
NET_EFFICACY = {"treated": 0.50,                       # vs. no net
                "untreated": 1.0 - 0.50 / 0.61}        # ~0.18, derived
PEOPLE_PER_NET = 2


def net_cost(p: Params, population: Optional[float] = None) -> float:
    """Cost (US$) of supplying nets to the covered part of the village."""
    pop = (p.H0 + p.S0 + p.I0 + p.R0_rem) if population is None else population
    nets = math.ceil(p.net_coverage * pop / PEOPLE_PER_NET)
    return nets * NET_COST[p.net_type]


# ----------------------------------------------------------------------------
# 2. MODEL FUNCTIONS
# ----------------------------------------------------------------------------
def mosquito_rates(p: Params, t: float):
    """Mosquito birth and death rates at time t (days).

    Textbook seasonal form is  rate = cos(2*pi*t/365 + 1) * max / 2, which goes
    negative for half of the year. We use the corrected, non-negative form
        rate(t) = max/2 * (1 + cos(2*pi*t/365 + phase))
    whose yearly average (0.01 and 0.011) equals the constant base rates.
    """
    if not p.seasonal:
        return p.mb, p.md
    c = 1.0 + math.cos(2.0 * math.pi * t / 365.0 + p.season_phase)
    return 0.5 * p.mb_max * c, 0.5 * p.md_max * c


def effective_bite_rate(p: Params) -> float:
    """Bite rate on humans after bed-net protection."""
    eff = NET_EFFICACY.get(p.net_type, 0.0)
    return p.beta * (1.0 - p.net_coverage * eff)


def flows(p: Params, state: np.ndarray, t: float) -> Dict[str, float]:
    """All flow rates (people or mosquitoes per day) for the current state."""
    H, S, I, R, Hm, Im = state
    N = H + S + I + R
    M = Hm + Im
    mb, md = mosquito_rates(p, t)
    beta = effective_bite_rate(p)

    f = {}
    f["births"] = p.b * N
    f["healthy_dies"] = p.d * H
    f["infected"] = beta * H * (Im / M) if M > 0 else 0.0
    f["sick_dies_malaria"] = p.delta * S
    f["sick_dies_natural"] = p.d * S
    f["immune_dies"] = p.d * I
    f["recover"] = p.gamma * S
    f["immune"] = p.iota * S
    # relapse extension: part of the recoveries go to remission instead of H
    if p.relapse:
        f["to_remission"] = p.p_relapse * f["recover"]
        f["relapse"] = p.relapse_rate * R
        f["remission_dies"] = p.d * R
    else:
        f["to_remission"] = f["relapse"] = f["remission_dies"] = 0.0
    f["mosq_births"] = mb * M
    f["healthy_mosq_dies"] = md * Hm
    f["mosq_infection"] = beta * Hm * S / (N + 1.0)
    f["infected_mosq_dies"] = md * Im
    return f


# Outflows of each compartment (used to keep the discrete model physical).
OUTFLOWS = {
    0: ["healthy_dies", "infected"],
    1: ["recover", "immune", "sick_dies_malaria", "sick_dies_natural"],
    2: ["immune_dies"],
    3: ["relapse", "remission_dies"],
    4: ["healthy_mosq_dies", "mosq_infection"],
    5: ["infected_mosq_dies"],
}
OUT_SOURCE = {k: c for c, ks in OUTFLOWS.items() for k in ks}


def step(p: Params, state: np.ndarray, t: float, stats: dict) -> (np.ndarray, dict):
    """Advance one time step with the forward-Euler difference equations.

    With the textbook value gamma = 1 - delta the total daily outflow fraction
    of the sick class is gamma + iota + delta + d = 1.010 > 1, i.e. the
    equations ask for more people to leave than exist. When this happens the
    outflows of that compartment are scaled down proportionally so that no
    compartment becomes negative and population is still conserved exactly.
    """
    f = flows(p, state, t)
    dt = p.dt
    # limit outflows so that no compartment is emptied below zero
    for c, keys in OUTFLOWS.items():
        total = sum(f[k] for k in keys) * dt
        if total > state[c] and total > 0:
            scale = state[c] / total
            for k in keys:
                f[k] *= scale
            stats["limited_steps"] += 1

    H, S, I, R, Hm, Im = state
    rec_to_H = f["recover"] - f["to_remission"]
    new = np.array([
        H + dt * (f["births"] + rec_to_H - f["healthy_dies"] - f["infected"]),
        S + dt * (f["infected"] + f["relapse"] - f["recover"] - f["immune"]
                  - f["sick_dies_malaria"] - f["sick_dies_natural"]),
        I + dt * (f["immune"] - f["immune_dies"]),
        R + dt * (f["to_remission"] - f["relapse"] - f["remission_dies"]),
        Hm + dt * (f["mosq_births"] - f["healthy_mosq_dies"] - f["mosq_infection"]),
        Im + dt * (f["mosq_infection"] - f["infected_mosq_dies"]),
    ])
    # tiny negative values can only come from round-off
    new[new < 0] = 0.0
    return new, f


def simulate(p: Params) -> Dict[str, np.ndarray]:
    """Run the model and return the time series of every compartment.

    Returned keys: t, H, S, I, R, N, Hm, Im, M, cum_infections,
    cum_malaria_deaths, plus 'limited_steps' (count of outflow limiting).
    """
    n_steps = int(round(p.days / p.dt))
    out = np.zeros((n_steps + 1, 6))
    cum_inf = np.zeros(n_steps + 1)
    cum_dead = np.zeros(n_steps + 1)
    cum_births = np.zeros(n_steps + 1)
    cum_nat = np.zeros(n_steps + 1)
    state = np.array([p.H0, p.S0, p.I0, p.R0_rem, p.Hm0, p.Im0], dtype=float)
    out[0] = state
    stats = {"limited_steps": 0}
    for k in range(n_steps):
        t = k * p.dt
        state, f = step(p, state, t, stats)
        out[k + 1] = state
        cum_inf[k + 1] = cum_inf[k] + p.dt * f["infected"]
        cum_dead[k + 1] = cum_dead[k] + p.dt * f["sick_dies_malaria"]
        cum_births[k + 1] = cum_births[k] + p.dt * f["births"]
        cum_nat[k + 1] = cum_nat[k] + p.dt * (
            f["healthy_dies"] + f["sick_dies_natural"] + f["immune_dies"]
            + f["remission_dies"])
    t = np.arange(n_steps + 1) * p.dt
    res = {"t": t, "H": out[:, 0], "S": out[:, 1], "I": out[:, 2],
           "R": out[:, 3], "Hm": out[:, 4], "Im": out[:, 5]}
    res["N"] = res["H"] + res["S"] + res["I"] + res["R"]
    res["M"] = res["Hm"] + res["Im"]
    res["cum_infections"] = cum_inf
    res["cum_malaria_deaths"] = cum_dead
    res["cum_births"] = cum_births
    res["cum_natural_deaths"] = cum_nat
    res["limited_steps"] = stats["limited_steps"]
    return res


def summarize(res: Dict[str, np.ndarray]) -> Dict[str, float]:
    """Key indicators of one run (used in tables, website and paper)."""
    k = int(np.argmax(res["S"]))
    return {
        "final_day": float(res["t"][-1]),
        "final_healthy": float(res["H"][-1]),
        "final_sick": float(res["S"][-1]),
        "final_immune": float(res["I"][-1]),
        "final_remission": float(res["R"][-1]),
        "final_population": float(res["N"][-1]),
        "peak_sick": float(res["S"][k]),
        "peak_day": float(res["t"][k]),
        "final_infected_mosq": float(res["Im"][-1]),
        "final_mosquitoes": float(res["M"][-1]),
        "infected_mosq_fraction": float(res["Im"][-1] / res["M"][-1])
        if res["M"][-1] > 0 else 0.0,
        "cum_infections": float(res["cum_infections"][-1]),
        "cum_malaria_deaths": float(res["cum_malaria_deaths"][-1]),
    }


def basic_reproduction_number(p: Params) -> float:
    """Basic reproduction number R0 at the disease-free start.

    Human infection depends on the infected FRACTION of mosquitoes y = Im/M.
    Because every new mosquito is born healthy, y obeys
        dy/dt = beta*(1-y)*S/(N+1) - mb*y
    (the mosquito death rate md cancels out). Linearising S and y around the
    disease-free state gives the next-generation matrix, whose spectral radius is
        R0 = sqrt( beta*H0/mb  *  beta/((N0+1)*(gamma+iota+delta+d)) ).
    """
    N0 = p.H0 + p.S0 + p.I0 + p.R0_rem
    beta = effective_bite_rate(p)
    k = p.gamma + p.iota + p.delta + p.d          # rate of leaving "sick"
    mb = p.mb                                     # dilution of infected fraction
    return math.sqrt((beta * p.H0 / mb) * (beta / ((N0 + 1.0) * k)))


def early_growth_rate(p: Params) -> float:
    """Dominant eigenvalue of the linearised (S, y) system = early epidemic
    growth rate per day (continuous-time model)."""
    N0 = p.H0 + p.S0 + p.I0 + p.R0_rem
    beta = effective_bite_rate(p)
    k = p.gamma + p.iota + p.delta + p.d
    J = np.array([[-k, beta * p.H0], [beta / (N0 + 1.0), -p.mb]])
    return float(np.max(np.linalg.eigvals(J).real))


# ----------------------------------------------------------------------------
# 3. VERIFICATION
# ----------------------------------------------------------------------------
def verify(verbose: bool = True) -> List[Dict[str, object]]:
    """Checks that the code gives correct results within the model bounds."""
    tests = []

    def add(name, passed, detail):
        tests.append({"test": name, "passed": bool(passed), "detail": detail})

    base = Params()

    # T1 - hand calculation of the first step
    r = simulate(replace(base, days=1))
    N0, M0 = 500.0, 1000.0
    H1 = 499 + base.b * N0 + 1.0 * base.gamma - base.d * 499 - 0.0
    S1_raw = 1 + 0 - (base.gamma + base.iota + base.delta + base.d) * 1
    Hm1 = 1000 + base.mb * M0 - base.md * 1000 - base.beta * 1000 * 1 / 501
    Im1 = 0 + base.beta * 1000 * 1 / 501
    # the sick outflow (1.010 per day) is limited to the 1 sick person
    add("T1 first step equals hand calculation",
        abs(r["Hm"][1] - Hm1) < 1e-9 and abs(r["Im"][1] - Im1) < 1e-9
        and r["S"][1] >= 0 and S1_raw < 0,
        f"Hm(1)={r['Hm'][1]:.6f} (hand {Hm1:.6f}), Im(1)={r['Im'][1]:.6f} "
        f"(hand {Im1:.6f}); unlimited S(1) would be {S1_raw:.5f} < 0, "
        f"limited S(1)={r['S'][1]:.5f}")

    # T2 - disease-free system stays disease-free
    p = replace(base, H0=500, S0=0, Im0=0, days=1500)
    r = simulate(p)
    add("T2 no infection without sick people or infected mosquitoes",
        r["S"].max() == 0 and r["Im"].max() == 0 and r["I"].max() == 0,
        f"max S={r['S'].max()}, max Im={r['Im'].max()}")

    # T3 - analytic population growth in the disease-free system
    k = np.arange(len(r["t"]))
    N_exact = 500 * (1 + base.b - base.d) ** k
    M_exact = 1000 * (1 + base.mb - base.md) ** k
    errN = np.max(np.abs(r["N"] - N_exact))
    errM = np.max(np.abs(r["M"] - M_exact))
    add("T3 disease-free totals follow N0(1+b-d)^t and M0(1+mb-md)^t",
        errN < 1e-8 and errM < 1e-8,
        f"max |N-exact|={errN:.2e}, max |M-exact|={errM:.2e}")

    # T4 - conservation: total change = births - deaths, every step
    p = replace(base, days=1500)
    r = simulate(p)
    M_exact = 1000 * (1 + base.mb - base.md) ** np.arange(len(r["t"]))
    errM = np.max(np.abs(r["M"] - M_exact))
    dN = np.diff(r["N"])
    expect = (np.diff(r["cum_births"]) - np.diff(r["cum_natural_deaths"])
              - np.diff(r["cum_malaria_deaths"]))
    errC = np.max(np.abs(dN - expect))
    add("T4 conservation of humans and mosquitoes (with disease)",
        errC < 1e-8 and errM < 1e-8,
        f"max human balance error={errC:.2e}, max mosquito error={errM:.2e}")

    # T5 - non-negativity / bounds in every scenario
    ok = True
    for q in [base, replace(base, relapse=True), replace(base, seasonal=True),
              replace(base, net_coverage=1.0), replace(base, beta=1.0, iota=0.0)]:
        rr = simulate(replace(q, days=1500))
        for key in ("H", "S", "I", "R", "Hm", "Im"):
            ok &= bool(rr[key].min() >= 0)
        ok &= bool(np.all(rr["Im"] <= rr["M"] + 1e-9))
    add("T5 all compartments stay non-negative and Im <= M", ok,
        "checked base, relapse, seasonal, nets, extreme-bite runs (1500 d)")

    # T6 - no bites -> no transmission
    r = simulate(replace(base, beta=0.0, days=1500))
    add("T6 bite rate 0 gives no new infections",
        r["cum_infections"][-1] == 0 and r["Im"].max() == 0,
        f"cumulative infections={r['cum_infections'][-1]}")

    # T7 - threshold behaviour around R0 = 1
    R0 = basic_reproduction_number(base)
    beta_c = base.beta / R0
    lo = simulate(replace(base, beta=0.8 * beta_c, days=1500))
    hi = simulate(replace(base, beta=1.25 * beta_c, days=1500))
    add("T7 epidemic only when R0 > 1",
        lo["S"].max() <= 1.0 + 1e-9 and hi["S"].max() > 1.0,
        f"R0(base)={R0:.3f}, critical beta={beta_c:.4f}; "
        f"peak S at 0.8*beta_c={lo['S'].max():.3f}, "
        f"at 1.25*beta_c={hi['S'].max():.3f}")

    # T7b - early growth rate equals the eigenvalue of the linearised model
    lam = early_growth_rate(base)
    rr = simulate(replace(base, dt=0.01, days=60))
    i1, i2 = int(30 / 0.01), int(60 / 0.01)
    sim_lam = math.log(rr["S"][i2] / rr["S"][i1]) / 30.0
    add("T7b early growth rate matches linear-stability eigenvalue",
        abs(sim_lam - lam) / lam < 0.03,
        f"eigenvalue={lam:.5f}/day, simulated (days 30-60)={sim_lam:.5f}/day")

    # T7c - md has no effect on human outcomes (only on mosquito numbers)
    a1 = summarize(simulate(replace(base, md=0.005, days=1500)))
    a2 = summarize(simulate(replace(base, md=0.03, days=1500)))
    add("T7c human results independent of mosquito death rate (structural)",
        abs(a1["cum_infections"] - a2["cum_infections"]) / a1["cum_infections"] < 0.01,
        f"cum. infections md=0.005: {a1['cum_infections']:.1f}, "
        f"md=0.03: {a2['cum_infections']:.1f}; total mosquitoes "
        f"{a1['final_mosquitoes']:.0f} vs {a2['final_mosquitoes']:.0f}")

    # T8 - seasonal rates are non-negative and average to the base rates
    ps = replace(base, seasonal=True)
    t = np.arange(0, 365, 0.01)
    rates = np.array([mosquito_rates(ps, x) for x in t])
    add("T8 seasonal mosquito rates >= 0 with yearly mean = base rates",
        rates.min() >= 0 and abs(rates[:, 0].mean() - 0.01) < 1e-4
        and abs(rates[:, 1].mean() - 0.011) < 1e-4,
        f"min={rates.min():.2e}, mean birth={rates[:,0].mean():.5f}, "
        f"mean death={rates[:,1].mean():.5f}")

    # T9 - time-step convergence (continuous model, realistic gamma)
    pc = replace(base, gamma=1 / 14, days=365)
    ref = rk45_reference(pc)
    errs = {}
    for dt in (1.0, 0.5, 0.1, 0.01):
        rr = simulate(replace(pc, dt=dt))
        errs[dt] = abs(rr["S"][-1] - ref["S"][-1]) if ref else float("nan")
    if ref:
        conv = errs[0.01] < errs[0.1] < errs[1.0]
        add("T9 Euler converges to RK45 solution as dt -> 0",
            conv, ", ".join(f"dt={k}: |S-S_rk45|={v:.4f}" for k, v in errs.items()))
    else:
        add("T9 Euler converges to RK45 solution as dt -> 0", True,
            "scipy not installed - skipped")

    if verbose:
        print("\nVERIFICATION TESTS")
        print("-" * 78)
        for x in tests:
            print(f"[{'PASS' if x['passed'] else 'FAIL'}] {x['test']}")
            print(f"       {x['detail']}")
        print("-" * 78)
    return tests


def rk45_reference(p: Params):
    """Solve the continuous-time version with SciPy's RK45 (for verification)."""
    try:
        from scipy.integrate import solve_ivp
    except ImportError:
        return None

    def rhs(t, y):
        f = flows(p, y, t)
        rec_to_H = f["recover"] - f["to_remission"]
        return [f["births"] + rec_to_H - f["healthy_dies"] - f["infected"],
                f["infected"] + f["relapse"] - f["recover"] - f["immune"]
                - f["sick_dies_malaria"] - f["sick_dies_natural"],
                f["immune"] - f["immune_dies"],
                f["to_remission"] - f["relapse"] - f["remission_dies"],
                f["mosq_births"] - f["healthy_mosq_dies"] - f["mosq_infection"],
                f["mosq_infection"] - f["infected_mosq_dies"]]

    y0 = [p.H0, p.S0, p.I0, p.R0_rem, p.Hm0, p.Im0]
    sol = solve_ivp(rhs, (0, p.days), y0, method="RK45", rtol=1e-9, atol=1e-9,
                    t_eval=np.arange(0, p.days + 1))
    return {"t": sol.t, "H": sol.y[0], "S": sol.y[1], "I": sol.y[2],
            "R": sol.y[3], "Hm": sol.y[4], "Im": sol.y[5]}


# ----------------------------------------------------------------------------
# 4. EXPERIMENTS (research questions)
# ----------------------------------------------------------------------------
REPORT_DAYS_200 = [0, 25, 50, 75, 100, 125, 150, 175, 200]
REPORT_DAYS_1500 = [0, 100, 200, 300, 500, 750, 1000, 1250, 1500]


def table_at_days(res, days) -> List[Dict[str, float]]:
    rows = []
    for dday in days:
        i = int(np.argmin(np.abs(res["t"] - dday)))
        rows.append({"day": int(dday), "healthy": res["H"][i], "sick": res["S"][i],
                     "immune": res["I"][i], "total_humans": res["N"][i],
                     "healthy_mosq": res["Hm"][i], "infected_mosq": res["Im"][i],
                     "total_mosq": res["M"][i]})
    return rows


def sensitivity_1d(base: Params, name: str, values, days=1500):
    rows = []
    for v in values:
        s = summarize(simulate(replace(base, **{name: v}, days=days)))
        s[name] = v
        s["R0"] = basic_reproduction_number(replace(base, **{name: v}))
        rows.append(s)
    return rows


def sensitivity_2d(base: Params, iotas, betas, days=1500, metric="final_healthy"):
    grid = np.zeros((len(iotas), len(betas)))
    for i, io in enumerate(iotas):
        for j, be in enumerate(betas):
            grid[i, j] = summarize(simulate(replace(base, iota=io, beta=be,
                                                    days=days)))[metric]
    return grid


def elasticity(base: Params, names, days=1500, change=0.10):
    """Relative change in outputs for a +/-10% change of each parameter."""
    ref = summarize(simulate(replace(base, days=days)))
    rows = []
    for nm in names:
        v = getattr(base, nm)
        up = summarize(simulate(replace(base, **{nm: v * (1 + change)}, days=days)))
        dn = summarize(simulate(replace(base, **{nm: v * (1 - change)}, days=days)))
        row = {"parameter": nm, "value": v}
        for m in ("peak_sick", "cum_infections", "final_immune", "final_population"):
            row[m + "_up"] = 100 * (up[m] - ref[m]) / ref[m]
            row[m + "_down"] = 100 * (dn[m] - ref[m]) / ref[m]
        rows.append(row)
    return rows


def scenarios(days=1500) -> Dict[str, Params]:
    base = Params(days=days)
    return {
        "Basic model": base,
        "+ Relapse": replace(base, relapse=True),
        "+ Seasonality": replace(base, seasonal=True),
        "+ Treated nets (60%)": replace(base, net_coverage=0.6, net_type="treated"),
        "+ Untreated nets (60%)": replace(base, net_coverage=0.6, net_type="untreated"),
        "All extensions": replace(base, relapse=True, seasonal=True,
                                  net_coverage=0.6, net_type="treated"),
    }


def bed_net_study(days=1500):
    base = Params(days=days)
    ref = summarize(simulate(base))
    rows = []
    for typ in ("treated", "untreated"):
        for cov in (0.0, 0.2, 0.4, 0.6, 0.8, 1.0):
            p = replace(base, net_coverage=cov, net_type=typ)
            s = summarize(simulate(p))
            cost = net_cost(p)
            averted = ref["cum_infections"] - s["cum_infections"]
            rows.append({"net_type": typ, "coverage": cov, "cost_usd": cost,
                         "cum_infections": s["cum_infections"],
                         "infections_averted": averted,
                         "cost_per_infection_averted":
                             cost / averted if averted > 1e-9 else float("nan"),
                         "peak_sick": s["peak_sick"],
                         "malaria_deaths": s["cum_malaria_deaths"],
                         "R0": basic_reproduction_number(p)})
    return rows


# ----------------------------------------------------------------------------
# 5. OUTPUT (tables and graphs)
# ----------------------------------------------------------------------------
COLORS = {"H": "#257de0", "S": "#f47230", "I": "#00b894", "R": "#f2a600",
          "Hm": "#257de0", "Im": "#f47230", "N": "#191919"}
LABELS = {"H": "Healthy", "S": "Sick", "I": "Immune", "R": "Remission",
          "Hm": "Healthy mosquitoes", "Im": "Infected mosquitoes"}


def _style(ax, title, xlabel="Day", ylabel="Count"):
    ax.set_title(title, fontsize=10, loc="left", color="#191919")
    ax.set_xlabel(xlabel, fontsize=9, color="#666666")
    ax.set_ylabel(ylabel, fontsize=9, color="#666666")
    ax.grid(True, color="#e6e6e6", linewidth=0.6)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    for s in ("left", "bottom"):
        ax.spines[s].set_color("#bbbbbb")
    ax.tick_params(colors="#666666", labelsize=8)


def plot_run(res, title, path, show_R=False):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(1, 2, figsize=(9, 3.2))
    keys = ["H", "S", "I"] + (["R"] if show_R else [])
    for k in keys:
        axes[0].plot(res["t"], res[k], color=COLORS[k], lw=1.8, label=LABELS[k])
    _style(axes[0], f"{title}: villagers")
    axes[0].legend(frameon=False, fontsize=8)
    for k in ("Hm", "Im"):
        axes[1].plot(res["t"], res[k], color=COLORS[k], lw=1.8, label=LABELS[k])
    _style(axes[1], f"{title}: mosquitoes")
    axes[1].legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(path, dpi=200)
    plt.close(fig)


def plot_sensitivity(rows, name, label, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(1, 2, figsize=(9, 3.0))
    x = [r[name] for r in rows]
    axes[0].plot(x, [r["peak_sick"] for r in rows], "-o", color=COLORS["S"],
                 lw=1.8, ms=5, label="Peak sick")
    _style(axes[0], f"Peak number sick vs. {label}", xlabel=label, ylabel="People")
    axes[1].plot(x, [r["final_healthy"] for r in rows], "-o", color=COLORS["H"],
                 lw=1.8, ms=5, label="Healthy")
    axes[1].plot(x, [r["final_immune"] for r in rows], "-s", color=COLORS["I"],
                 lw=1.8, ms=5, label="Immune")
    _style(axes[1], f"Villagers at day 1500 vs. {label}", xlabel=label,
           ylabel="People")
    axes[1].legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(path, dpi=200)
    plt.close(fig)


def plot_heatmap(grid, iotas, betas, path, title):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.colors import LinearSegmentedColormap
    cmap = LinearSegmentedColormap.from_list(
        "blue", ["#cce3fd", "#84b9f3", "#338ced", "#2370cd", "#0e3d7e"])
    fig, ax = plt.subplots(figsize=(5.6, 3.8))
    im = ax.imshow(grid, origin="lower", aspect="auto", cmap=cmap)
    ax.set_xticks(range(len(betas)), [f"{b:.2f}" for b in betas])
    ax.set_yticks(range(len(iotas)), [f"{i:g}" for i in iotas])
    for i in range(grid.shape[0]):
        for j in range(grid.shape[1]):
            v = grid[i, j]
            ax.text(j, i, f"{v:.0f}", ha="center", va="center", fontsize=7,
                    color="white" if v > grid.max() * 0.55 else "#191919")
    _style(ax, title, xlabel="Bite rate (beta)", ylabel="Immunity rate (iota)")
    ax.grid(False)
    cb = fig.colorbar(im, ax=ax)
    cb.ax.tick_params(labelsize=8)
    fig.tight_layout()
    fig.savefig(path, dpi=200)
    plt.close(fig)


def plot_scenarios(results, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    pal = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2"]
    fig, axes = plt.subplots(1, 2, figsize=(9, 3.2))
    for (name, res), c in zip(results.items(), pal):
        axes[0].plot(res["t"], res["S"], color=c, lw=1.6, label=name)
        axes[1].plot(res["t"], res["cum_infections"], color=c, lw=1.6, label=name)
    _style(axes[0], "Sick villagers by scenario", ylabel="People")
    _style(axes[1], "Cumulative infections by scenario", ylabel="Infections")
    axes[1].legend(frameon=False, fontsize=7, loc="upper left")
    fig.tight_layout()
    fig.savefig(path, dpi=200)
    plt.close(fig)


def plot_verification(p: Params, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    ref = rk45_reference(p)
    fig, ax = plt.subplots(figsize=(5.6, 3.2))
    pal = {1.0: "#f47230", 0.5: "#f2a600", 0.1: "#00b894"}
    if ref:
        ax.plot(ref["t"], ref["S"], color="#191919", lw=2.4, label="RK45 (reference)")
    for dt, c in pal.items():
        r = simulate(replace(p, dt=dt))
        ax.plot(r["t"], r["S"], "--", color=c, lw=1.4, label=f"Euler dt={dt}")
    _style(ax, "Sick villagers: Euler vs. RK45 (gamma = 1/14)", ylabel="People")
    ax.legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(path, dpi=200)
    plt.close(fig)


def plot_elasticity(rows, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    rows = sorted(rows, key=lambda r: abs(r["cum_infections_up"]) +
                  abs(r["cum_infections_down"]))
    fig, ax = plt.subplots(figsize=(5.6, 3.2))
    y = np.arange(len(rows))
    ax.barh(y - 0.18, [r["cum_infections_up"] for r in rows], 0.34,
            color="#257de0", label="+10% parameter")
    ax.barh(y + 0.18, [r["cum_infections_down"] for r in rows], 0.34,
            color="#f47230", label="-10% parameter")
    ax.set_yticks(y, [r["parameter"] for r in rows])
    ax.axvline(0, color="#999999", lw=0.8)
    _style(ax, "Change in cumulative infections (1500 d)",
           xlabel="% change from basic run", ylabel="")
    ax.legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(path, dpi=200)
    plt.close(fig)


CONCEPT_MAP_DOT = r"""
digraph malaria {
  graph [rankdir=LR, fontname="Helvetica", fontsize=17, nodesep=0.25,
         ranksep=0.55, pad=0.15, newrank=true];
  node  [shape=box, style="rounded,filled", fillcolor=white, penwidth=2,
         fontname="Helvetica", fontsize=19, margin="0.14,0.06"];
  edge  [fontname="Helvetica", fontsize=15, color="#555555", arrowsize=0.8];

  subgraph cluster_h { label="HUMANS (villagers)"; labeljust=l; color="#bbbbbb"; style=rounded;
    srcH [shape=point, width=0.05, color="#555555"];
    H [label="Healthy  H", color="#257de0"];
    S [label="Sick  S", color="#f47230"];
    I [label="Immune  I", color="#00b894"];
    R [label="Remission  R\n(extension)", color="#f2a600", style="rounded,dashed"];
    dH [shape=plaintext, label="death", fontsize=15]; dS [shape=plaintext, label="death", fontsize=15];
    dI [shape=plaintext, label="death", fontsize=15];
  }
  subgraph cluster_m { label="MOSQUITOES"; labeljust=l; color="#bbbbbb"; style=rounded;
    srcM [shape=point, width=0.05, color="#555555"];
    Hm [label="Healthy  Hm", color="#257de0"];
    Im [label="Infected  Im", color="#f47230"];
    dHm [shape=plaintext, label="death", fontsize=15]; dIm [shape=plaintext, label="death", fontsize=15];
  }
  ctrl [shape=note, style=filled, fillcolor="#f5f5f5", color="#bbbbbb",
        fontsize=15, label="Controls / extensions\n- bed nets lower beta\n- seasonality varies mb, md"];

  srcH -> H [label="births  b*N"];
  H -> S  [label="infection  beta*H*Im/M"];
  S -> H  [label="recovery  gamma*S"];
  S -> I  [label="immunity  iota*S"];
  S -> R  [label="p_rel of recoveries", style=dashed];
  R -> S  [label="relapse  rho*R", style=dashed];
  H -> dH [label="d*H"]; S -> dS [label="(delta+d)*S"]; I -> dI [label="d*I"];

  srcM -> Hm [label="births  mb*M"];
  Hm -> Im [label="infection  beta*Hm*S/(N+1)"];
  Hm -> dHm [label="md*Hm"]; Im -> dIm [label="md*Im"];

  Im -> H [style=dashed, color="#f47230", fontcolor="#c0561e", constraint=false,
           label="infected bites\ninfect humans"];
  S -> Hm [style=dashed, color="#f47230", fontcolor="#c0561e", constraint=false,
           label="bites on the sick\ninfect mosquitoes"];
  ctrl -> Hm [style=dotted, arrowhead=none, color="#999999"];
  {rank=same; srcH; srcM;}
  {rank=same; H; Hm;}
  {rank=same; S; Im;}
}
"""


def plot_concept_map(path):
    """Concept map (stock-and-flow diagram) drawn with Graphviz, if installed."""
    import shutil
    import subprocess
    dot_path = os.path.splitext(path)[0] + ".dot"
    with open(dot_path, "w") as fh:
        fh.write(CONCEPT_MAP_DOT)
    if shutil.which("dot"):
        fmt = os.path.splitext(path)[1].lstrip(".") or "png"
        subprocess.run(["dot", f"-T{fmt}", "-Gdpi=220", dot_path, "-o", path],
                       check=False)
    else:
        print("Graphviz not installed: concept map saved as", dot_path,
              "(open it at https://dreampuf.github.io/GraphvizOnline)")


def write_csv(rows, path):
    if not rows:
        return
    with open(path, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        w.writeheader()
        for r in rows:
            w.writerow({k: (round(v, 6) if isinstance(v, float) else v)
                        for k, v in r.items()})


# ----------------------------------------------------------------------------
# 6. MAIN PROGRAM
# ----------------------------------------------------------------------------
def full_study(outdir="output"):
    os.makedirs(outdir, exist_ok=True)
    print("=" * 78)
    print(" MALARIA TRANSMISSION MODEL - full study")
    print("=" * 78)
    base = Params()
    print(f"Basic reproduction number R0 = {basic_reproduction_number(base):.3f}")

    tests = verify()
    with open(os.path.join(outdir, "verification.json"), "w") as fh:
        json.dump(tests, fh, indent=2)

    # Q1: 200-day run
    r200 = simulate(replace(base, days=200))
    t200 = table_at_days(r200, REPORT_DAYS_200)
    write_csv(t200, os.path.join(outdir, "table_200_days.csv"))
    plot_run(r200, "200-day run", os.path.join(outdir, "fig_run_200.png"))

    # Q2: 1500-day run
    r1500 = simulate(replace(base, days=1500))
    t1500 = table_at_days(r1500, REPORT_DAYS_1500)
    write_csv(t1500, os.path.join(outdir, "table_1500_days.csv"))
    plot_run(r1500, "1500-day run", os.path.join(outdir, "fig_run_1500.png"))

    print("\nBASIC MODEL, 1500 DAYS")
    print(f"{'day':>5} {'healthy':>9} {'sick':>8} {'immune':>8} {'total':>8}"
          f" {'H mosq':>8} {'I mosq':>8}")
    for row in t1500:
        print(f"{row['day']:>5} {row['healthy']:9.1f} {row['sick']:8.1f} "
              f"{row['immune']:8.1f} {row['total_humans']:8.1f} "
              f"{row['healthy_mosq']:8.1f} {row['infected_mosq']:8.1f}")

    # Q3: sensitivity to immunity rate and bite rate
    iotas = [0.001, 0.0025, 0.005, 0.01, 0.02, 0.05, 0.1]
    betas = [0.06, 0.12, 0.18, 0.24, 0.30, 0.36, 0.48]
    s_iota = sensitivity_1d(base, "iota", iotas)
    s_beta = sensitivity_1d(base, "beta", betas)
    write_csv(s_iota, os.path.join(outdir, "sensitivity_immunity.csv"))
    write_csv(s_beta, os.path.join(outdir, "sensitivity_bite.csv"))
    plot_sensitivity(s_iota, "iota", "immunity rate",
                     os.path.join(outdir, "fig_sens_immunity.png"))
    plot_sensitivity(s_beta, "beta", "bite rate",
                     os.path.join(outdir, "fig_sens_bite.png"))
    gammas = [1 - DAILY_MALARIA_DEATH, 1 / 3, 1 / 7, 1 / 14, 1 / 28]
    s_gamma = sensitivity_1d(base, "gamma", gammas)
    for r_ in s_gamma:
        r_["sick_days"] = 1.0 / r_["gamma"]
        r_["annual_incidence_per_1000"] = (r_["cum_infections"] /
                                          (1500 / 365) / 525.0 * 1000)
        r_["mean_prevalence_pct"] = 100 * float(np.mean(simulate(
            replace(base, gamma=r_["gamma"], days=1500))["S"]) / 525.0)
    write_csv(s_gamma, os.path.join(outdir, "sensitivity_recovery.csv"))
    grid = sensitivity_2d(base, iotas, betas, metric="final_healthy")
    np.savetxt(os.path.join(outdir, "grid_final_healthy.csv"), grid,
               delimiter=",", fmt="%.3f")
    plot_heatmap(grid, iotas, betas, os.path.join(outdir, "fig_heatmap.png"),
                 "Healthy villagers at day 1500")
    el = elasticity(base, ["beta", "iota", "mb", "md", "delta", "b"])
    write_csv(el, os.path.join(outdir, "elasticity.csv"))
    plot_elasticity(el, os.path.join(outdir, "fig_elasticity.png"))

    # Extensions
    sc = scenarios()
    sc_res = {k: simulate(v) for k, v in sc.items()}
    rows = []
    for k, res in sc_res.items():
        s = summarize(res)
        s = {"scenario": k, **s, "R0": basic_reproduction_number(sc[k])}
        rows.append(s)
    write_csv(rows, os.path.join(outdir, "scenarios.csv"))
    plot_scenarios(sc_res, os.path.join(outdir, "fig_scenarios.png"))
    plot_run(sc_res["+ Relapse"], "Relapse", os.path.join(outdir, "fig_relapse.png"),
             show_R=True)
    plot_run(sc_res["+ Seasonality"], "Seasonality",
             os.path.join(outdir, "fig_seasonal.png"))
    nets = bed_net_study()
    write_csv(nets, os.path.join(outdir, "bed_nets.csv"))

    # Verification figure and concept map
    plot_verification(replace(base, gamma=1 / 14, days=365),
                      os.path.join(outdir, "fig_verification.png"))
    plot_concept_map(os.path.join(outdir, "fig_concept_map.png"))

    print(f"\nAll tables (.csv) and graphs (.png) written to ./{outdir}/")
    return tests


def main():
    ap = argparse.ArgumentParser(description="Malaria transmission model")
    ap.add_argument("--days", type=int, help="run a single simulation of N days")
    ap.add_argument("--beta", type=float, help="mosquito bite rate")
    ap.add_argument("--iota", type=float, help="immunity rate")
    ap.add_argument("--gamma", type=float, help="recovery rate")
    ap.add_argument("--md", type=float, help="mosquito death rate")
    ap.add_argument("--relapse", action="store_true", help="enable relapse")
    ap.add_argument("--seasonal", action="store_true", help="enable seasonality")
    ap.add_argument("--nets", type=float, default=0.0,
                    help="bed-net coverage 0..1")
    ap.add_argument("--net-type", default="treated", choices=["treated", "untreated"])
    ap.add_argument("--verify", action="store_true", help="only run verification")
    ap.add_argument("--out", default="output", help="output folder")
    a = ap.parse_args()

    if a.verify:
        tests = verify()
        raise SystemExit(0 if all(t["passed"] for t in tests) else 1)
    if a.days is None:
        full_study(a.out)
        return
    p = Params(days=a.days, relapse=a.relapse, seasonal=a.seasonal,
               net_coverage=a.nets, net_type=a.net_type)
    for k in ("beta", "iota", "gamma", "md"):
        if getattr(a, k) is not None:
            setattr(p, k, getattr(a, k))
    res = simulate(p)
    os.makedirs(a.out, exist_ok=True)
    plot_run(res, f"{a.days}-day run", os.path.join(a.out, "single_run.png"),
             show_R=a.relapse)
    print(f"R0 = {basic_reproduction_number(p):.3f}")
    for k, v in summarize(res).items():
        print(f"{k:>24}: {v:,.3f}")
    if p.net_coverage > 0:
        print(f"{'bed-net cost (US$)':>24}: {net_cost(p):,.2f}")
    print(f"Graph saved to {os.path.join(a.out, 'single_run.png')}")


if __name__ == "__main__":
    main()
