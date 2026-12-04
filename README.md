# Malaria Outbreak Simulation

**An interactive website that shows how malaria spreads through a village, and what slows it down.**

One sick person arrives in a village of 500 people and 1,000 mosquitoes. You pick a situation, press **Play**, and watch the outbreak grow, peak and fade, day by day, in a 3D village, on live charts and in a day-by-day table. Then you can try bed nets, rainy and dry seasons, or relapse, and see how the outbreak changes.

**Live site:** https://malaria-outbreak-simulation.vercel.app

> Computational Science Final Project · De La Salle University – Dasmariñas (DLSU-D), College of Information and Computer Studies · BCS44
> Based on the malaria model in Gordon & Guilfoos (2017), *Introduction to Modeling and Simulation with MATLAB and Python*, Chapter 14.

---

## Table of contents

1. [What this project is about](#what-this-project-is-about)
2. [What you can do on the site](#what-you-can-do-on-the-site)
3. [What we found](#what-we-found)
4. [How the model works](#how-the-model-works-in-plain-words)
5. [Built with](#built-with)
6. [How to run it on your computer](#how-to-run-it-on-your-computer)
7. [Project structure](#project-structure)
8. [How to make changes safely](#how-to-make-changes-safely)
9. [Deploying](#deploying)
10. [Future improvements](#future-improvements)
11. [Team](#team)
12. [Credits](#credits)
13. [License](#license)

---

## What this project is about

Malaria spreads in a loop: a **mosquito bites a sick person** and picks up the parasite, then **bites a healthy person** and passes it on. Because of this loop, it is hard to guess how an outbreak will behave just by thinking about it.

This project turns a published math model of that loop into something anyone can play with:

- A **Python program** (`malaria_model.py`) that simulates the village day by day. It was used to write our research paper and checks itself with **11 automatic tests**.
- A **website** that runs that same Python program, so every number on screen comes from the real model and not from a copy written in JavaScript.

**Who it is for:** students, teachers and anyone curious about how diseases spread. You don't need to know the math.

## What you can do on the site

| Page | What it does |
|---|---|
| **Simulator** (home page) | A vintage-newspaper front page, then the simulator. Choose a situation from the paper, change settings in plain words ("bites per day", "bed nets for 6 in 10 people"), and press Play. A **3D night-time village** shows villagers getting sick, resting and recovering while mosquitoes swarm, alongside live charts, stat boxes and a day-by-day table you can download as CSV. |
| **How it works** | The infection loop, the groups of people and mosquitoes, R₀ (how fast it spreads) and the equations, explained simply. |
| **Findings** | The paper's four research questions, answered live by the model, plus a bed-net cost comparison and a check against real data from Ghana. |
| **Verification** | Runs the model's 11 self-checks live and explains what each one proves. |
| **About** | The team, sources and credits. |

**Highlights**

- 3D village built with three.js: moonlit huts, animated villagers, a mosquito swarm, bed nets, rain and seasons, plus a short cinematic intro the first time you press Play.
- Two visual styles: **Night** (realistic) and **Classic** (light, for slower computers). Quality adjusts itself automatically.
- Works **offline**: every library and font is bundled with the project, with no CDN needed.
- Accessible: keyboard controls, screen-reader labels, colour-blind-safe colours, and respect for "reduce motion" settings.

## What we found

With the paper's default settings (one sick person, 1,000 mosquitoes):

- **R₀ ≈ 2.4**: on average, one case leads to about 2.4 new cases, so the outbreak grows.
- The number of sick villagers **peaks at about 67 people around day 247**. After about 4 years, **411 of the ~550 villagers are immune**.
- **Treated bed nets for 60% of the village** bring R₀ down to about **1.7**, cut the peak to **about 36 sick people**, and push the peak back to **day 591**, which buys time for treatment.
- Treated nets work much better than untreated ones (untreated nets at 60% only lower the peak to about 57).

All of these numbers are computed live on the **Findings** page.

## How the model works (in plain words)

Every simulated day, the program counts how many people and mosquitoes are in each group:

- **People:** healthy → sick → immune (and, if relapse is turned on, "in remission", which means they can get sick again later).
- **Mosquitoes:** healthy → infected.

It then moves people and mosquitoes between groups using simple rules: how often mosquitoes bite, how fast people recover, how many are born and die. These rules are called **difference equations**. Three optional extras make it more realistic:

1. **Relapse:** some people who recover keep parasites hidden and fall sick again.
2. **Seasons:** more mosquitoes in the wet season, fewer in the dry season.
3. **Bed nets:** fewer bites for people who sleep under a net, with the cost of buying the nets.

The full equations are at the top of `malaria_model.py` and on the site's **How it works** page.

## Built with

| Part | Technology |
|---|---|
| Model | Python, NumPy (SciPy for one verification check, Matplotlib for the paper's graphs) |
| Web server and API | Flask |
| Pages | HTML (Jinja templates), CSS, plain JavaScript modules (no build step) |
| 3D village | three.js (WebGL), with 3D models from Poly Haven and Quaternius (free, CC0) |
| Animations | GSAP and Lenis smooth scrolling |
| Hosting | Vercel |

## How to run it on your computer

**You need:** Python 3.10 or newer ([download](https://www.python.org/downloads/)).

**1. Get the code**

```bash
git clone https://github.com/gecapistrano/malaria-outbreak-simulation.git
cd malaria-outbreak-simulation
```

**2. Create a virtual environment and install the packages**

```bash
python -m venv venv

# Windows
venv\Scripts\activate
# macOS / Linux
source venv/bin/activate

pip install -r requirements.txt
```

**3. Start the website**

```bash
python app.py
```

Open **http://127.0.0.1:5000** in your browser. Press `Ctrl + C` in the terminal to stop it.

**Run the model without the website** (this makes the paper's tables and graphs):

```bash
python malaria_model.py              # full study: CSV tables + PNG graphs in the output/ folder
python malaria_model.py --verify     # only the 11 self-checks
python malaria_model.py --days 365 --beta 0.3 --nets 0.6   # one custom run
python malaria_model.py --help       # every option
```

**Handy links while testing**

- `http://127.0.0.1:5000/?skiphero=1`: skip the landing page and go straight to the simulator.
- `http://127.0.0.1:5000/?quality=low`: force the light 3D quality.

## Project structure

```
malaria-outbreak-simulation/
├── app.py                  Web server: the pages and the JSON API (/api/simulate, /api/findings, ...)
├── malaria_model.py        The model itself: equations, R₀, 11 self-checks, experiments, graphs
├── requirements.txt        Python packages to install
├── .python-version         Python version used on Vercel
│
├── templates/              HTML pages (Jinja)
│   ├── base.html             shared layout: menu and footer
│   ├── index.html            the simulator (home page)
│   ├── model.html            How it works
│   ├── findings.html         Findings
│   ├── verify.html           Verification
│   ├── about.html            About
│   └── partials/hero.html    the newspaper landing illustration
│
├── public/static/          Everything the browser downloads (served from Vercel's CDN)
│   ├── css/                  tokens.css (colours, sizes) → base.css → paper.css (newspaper look) + per-page files
│   ├── js/
│   │   ├── common/           shared helpers: API calls, charts, number formatting, animation
│   │   ├── sim/              the simulator: settings, play/pause timeline, stat boxes, table
│   │   ├── village-night/    the realistic 3D village (default style)
│   │   ├── village-classic/  the light 3D village (Classic style)
│   │   ├── hero/             landing-page mosquito illustration and pointer swarm
│   │   └── docs/             scripts for the Findings and Verification pages
│   ├── assets/               3D models, textures, characters and sky (all CC0)
│   ├── img/                  favicons
│   └── vendor/               bundled libraries and fonts (three.js, GSAP, Lenis)
│
├── tests/
│   ├── check_golden.py       checks that the website still gives the paper's exact numbers
│   └── golden_api.json       the saved "correct" numbers
│
├── scripts/demo-video/     records a demo video of the live site (Playwright)
└── docs/CREDITS.md         every third-party asset, its author and its license
```

**How a simulation travels through the code**

1. You change a setting → `js/sim/controls.js` reads the form.
2. `js/common/api.js` sends it to the server → `app.py` (`/api/simulate`).
3. `app.py` runs `malaria_model.simulate()` and sends the results back as JSON.
4. `js/sim/main.js` hands the results to the charts, stat boxes, table and 3D village.
5. `js/sim/timeline.js` is the clock: when you press Play, it tells all of them which day to show.

## How to make changes safely

- **Change the science only in `malaria_model.py`.** The website never does its own math.
- **After any change, run both checks:**

  ```bash
  python malaria_model.py --verify    # the model's 11 self-checks must all PASS
  python tests/check_golden.py        # must print IDENTICAL
  ```

  If you changed only the look of the site (HTML, CSS, JavaScript) and the second check says `DIFFERENT`, something broke. If you changed the model **on purpose**, check the new numbers, then save them with `python tests/check_golden.py --save`.
- **Changing a default value?** Update it in both `malaria_model.py` (the `Params` class) and `public/static/js/sim/controls.js` (`DEFAULTS`).
- **Changing colours or fonts?** Start with `public/static/css/tokens.css`; everything else uses those values.
- **Adding a 3D model or library?** Put it under `public/static/assets/` or `public/static/vendor/` and add a line to `docs/CREDITS.md`.
- Most files start with a short comment explaining what they do and how they connect to the rest.

## Deploying

The site is hosted on **Vercel**, which detects the Flask app in `app.py` automatically (no extra configuration file needed) and serves `public/static/` from its CDN.

1. Import the GitHub repository in Vercel (or run `vercel` with the Vercel CLI).
2. Every push to `main` deploys a new version.

`.vercelignore` keeps tests, docs and scripts out of the deployment so it stays small.

## Future improvements

Ideas for anyone who wants to continue the project:

**Model**
- Add **age groups** (children under 5 are most at risk) and **treatment with medicine**.
- Model **several villages** connected by travel, so malaria can spread between them.
- Add **drug resistance**, **vaccines** (e.g. RTS,S / R21) and **indoor spraying** as new interventions.
- Fit the parameters to **real data** from the Philippines or other countries instead of using textbook values.
- Add **randomness** (a stochastic model) so each run is a little different, as in real life.

**Website**
- **Compare two runs side by side** (for example "no nets" vs "60% nets") on the same chart.
- **Share a run with a link** that saves all the settings in the URL.
- **Download results as PNG/PDF** reports, not just CSV.
- A **Filipino (Tagalog) translation** and other languages.
- A guided **"lesson mode"** for classrooms, with questions and answers.

**Engineering**
- Add **automated tests in CI** (GitHub Actions) that run `--verify` and `check_golden.py` on every push.
- Add **unit tests** (pytest) for the API and **browser tests** (Playwright) for the pages.
- Compress the 3D models further (e.g. Draco/meshopt) to make the first load faster on mobile data.
- Cache simulation results for repeated settings to make the server faster.

## Team

| Member | Role |
|---|---|
| **Jose Uriel V. Ricafrente** | Conceptual model, Python implementation and verification tests |
| **Gem Erien A. Capistrano** | Simulations, sensitivity analysis, tables and graphs; website UI/UX and development |
| **Justine Nicol D. Lagajino** | Problem statement, validation data, conclusion and references; first demo website and video |

## Credits

- **Model:** Gordon, S. I. & Guilfoos, B. (2017). *Introduction to Modeling and Simulation with MATLAB and Python*, Chapter 14.
- **Libraries:** three.js (MIT), GSAP (GreenSock standard license), Lenis (MIT).
- **Fonts:** Playfair Display and VT323 (SIL Open Font License).
- **3D assets:** Poly Haven and Quaternius (CC0, public domain).

The full list with authors and links is in [`docs/CREDITS.md`](docs/CREDITS.md).

## License

The project's own code is released under the [MIT License](LICENSE): you may use, change and share it, as long as you keep the copyright notice. Third-party libraries, fonts and 3D assets keep their own licenses, listed in [`docs/CREDITS.md`](docs/CREDITS.md).
