# Malaria Outbreak Simulation

**An interactive human–mosquito malaria model.** One sick person arrives in a village of 500 people and 1,000 mosquitoes. Choose a situation, press play, and watch an outbreak grow, peak and fade, and see what bed nets, seasons and relapse change.

Computational Science Final Project · DLSU-D CICS · BCS44
Model: Gordon & Guilfoos (2017), *Introduction to Modeling and Simulation with MATLAB and Python*, Chapter 14.

**Live site:** _see the link in the repository's About section_

---

## What's on the site

| Page | What it does |
|---|---|
| **Simulator** (home) | Vintage-newspaper landing page, then the simulator: situations from the paper (Table 10), plain-language settings, a 3D village that follows the simulation day by day, live figures, charts and a day-by-day record with CSV download. |
| **How it works** | The transmission loop, the groups (healthy / sick / immune / remission; healthy / infected mosquitoes), R₀ and the difference equations. |
| **Findings** | The paper's four research questions answered live by the same code, plus the bed-net cost table and the comparison with Ghana's data. |
| **Verification** | Runs the model's 11 verification checks live and explains each in plain words. |
| **About** | The team, sources and credits. |

Every number on the site comes from `malaria_model.py`, the same program used for the paper.

## Run it on your laptop

Requires Python 3.10+.

```bash
python -m venv venv
venv\Scripts\activate            # Windows   (macOS/Linux: source venv/bin/activate)
pip install -r requirements.txt
python app.py                    # open http://127.0.0.1:5000
```

The site works offline: all libraries and fonts are bundled in `public/static/vendor/`.

Run the model by itself (for the paper's tables and graphs):

```bash
python malaria_model.py            # full study -> output/ (CSV tables, PNG graphs)
python malaria_model.py --verify   # only the 11 verification checks
python malaria_model.py --help     # all options
```

## Project layout

| Path | Contents |
|---|---|
| `malaria_model.py` | The model: difference equations, R₀, verification tests, experiments, tables and graphs |
| `app.py` | Flask app: pages and JSON API (`/api/simulate`, `/api/sensitivity`, `/api/findings`, `/api/verify`) |
| `templates/` | Page templates (newspaper design system in `public/static/css/paper.css`) |
| `public/static/js/` | Simulator, charts, 3D village (three.js), landing animation (GSAP) |
| `public/static/vendor/` | Bundled libraries and fonts (see `public/static/vendor/VENDOR.md`) |
| `tools/golden.py` | Guard that the website still reproduces the paper's numbers exactly |
| `ASSETS.md` | Third-party assets with authors and licenses |

## Team

- **Jose Uriel V. Ricafrente**: conceptual model, Python implementation and verification tests
- **Gem Erien A. Capistrano**: simulations, sensitivity analysis, tables and graphs; website UI/UX
- **Justine Nicol D. Lagajino**: problem statement, validation data, conclusion and references; first demo website and video

## Credits

Libraries: three.js (MIT), GSAP (GreenSock standard license), Lenis (MIT). Fonts: Playfair Display and VT323 (SIL OFL). 3D assets: Poly Haven and Quaternius (CC0). Full list in [`ASSETS.md`](ASSETS.md).
