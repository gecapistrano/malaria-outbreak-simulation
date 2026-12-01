# Malaria Model: Simulation Program and Demo Website

Computational Science Final Project. Topic: *"Malaria Model: Model aspects of malaria transmission and examine how selected parameters affect the simulated system."*
Based on Gordon & Guilfoos (2017), *Introduction to Modeling and Simulation with MATLAB and Python*, Chapter 14.

## What's in this folder

| File | What it is |
|---|---|
| `malaria_model.py` | **The Python program (submission B).** Model, verification tests, experiments, tables and graphs. |
| `app.py` | The demo website (Flask). It imports `malaria_model.py`, so the site runs the same code as the paper. |
| `templates/index.html` | The web page: sliders, charts, tables, sensitivity sweep, live verification. |
| `requirements.txt` | Python packages needed. |
| `Procfile`, `render.yaml` | Settings for putting the site online (Render or similar hosts). |
| `VIDEO_SCRIPT.md` | Step-by-step script for the required video recording (submission C). |
| `output/` | Created when you run the program: CSV tables and PNG graphs used in the paper. |

---

## 1. Set up once (any laptop)

1. Install **Python 3.10 or newer** from https://www.python.org/downloads/ (on Windows, tick **"Add Python to PATH"** during installation).
2. Open a terminal **in this folder**. On Windows, open the folder in File Explorer, type `cmd` in the address bar and press Enter. On a Mac, right-click the folder and choose *New Terminal at Folder*.
3. Create a virtual environment and install the packages:

   **Windows**
   ```
   python -m venv venv
   venv\Scripts\activate
   pip install -r requirements.txt
   ```
   **macOS / Linux**
   ```
   python3 -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   ```

## 2. Run the Python program (for the paper)

```
python malaria_model.py
```
This takes about 6 seconds. It prints the 11 verification tests (all should say `PASS`) and the 1,500-day table, then writes every table (`.csv`) and graph (`.png`) to the `output/` folder.

Other ways to run it:
```
python malaria_model.py --verify                          # only the verification tests
python malaria_model.py --days 365 --beta 0.3 --iota 0.02 # one custom run
python malaria_model.py --days 1500 --nets 0.6 --net-type treated --relapse --seasonal
python malaria_model.py --help                            # all options
```

## 3. Run the demo website on your laptop (recommended for the presentation)

```
python app.py
```
Then open **http://127.0.0.1:5000** in a browser. Stop the site with `Ctrl + C`.

Running locally is the most reliable option for the presentation: it needs no internet connection, because the page uses no external libraries.

What the site has:
- **Simulation tab:** scenario buttons (Basic 200 days, Basic 1,500 days, + Relapse, + Seasonality, + Treated nets, All extensions); sliders for bite rate, immunity rate, illness duration, mosquito birth and death rates, run length and bed-net coverage. It shows R₀, peak sick, immune, infections, deaths and net cost, plus live graphs (hover to read values), a results table and a CSV download.
- **Parameter sensitivity tab:** sweeps one parameter (β, ι, γ, m_b, m_d) and plots the peak number sick and the villagers at the end.
- **Verification tab:** runs the 11 tests from the paper live.
- **About tab:** the equations and how to read the results.

## 4. Put the website online (optional, free)

### Option A: Render (easiest, uses GitHub)
1. Create a free GitHub account and a new repository. Upload everything in this folder **except** `venv/` and `output/`.
2. Create a free account at https://render.com and choose **New → Blueprint** (or **New → Web Service**). Connect your GitHub repository.
3. Render reads `render.yaml` automatically. If you chose *Web Service* instead, enter:
   - Build command: `pip install -r requirements.txt`
   - Start command: `gunicorn app:app --bind 0.0.0.0:$PORT --workers 2 --timeout 120`
4. Wait for the build to finish (2–4 minutes). Render gives you a link like `https://malaria-model-demo.onrender.com`.

> Free Render sites go to sleep when nobody uses them, and the first visit then takes about a minute. Open the link a few minutes before you present.

### Option B: PythonAnywhere (no GitHub needed)
1. Create a free account at https://www.pythonanywhere.com.
2. On the **Files** tab, upload `app.py`, `malaria_model.py`, `requirements.txt`, and `templates/index.html` (inside a folder named `templates`).
3. Open a **Bash console** and run `pip install --user flask numpy matplotlib scipy`.
4. On the **Web** tab: *Add a new web app → Manual configuration → Python 3.x*. Open the **WSGI configuration file** link and replace its contents with:
   ```python
   import sys
   sys.path.insert(0, "/home/YOUR_USERNAME")        # the folder where you uploaded app.py
   from app import app as application
   ```
5. Click **Reload**. The site is at `https://YOUR_USERNAME.pythonanywhere.com`.

## 5. Troubleshooting

| Problem | Fix |
|---|---|
| `python` is not recognized | Reinstall Python and tick "Add Python to PATH", or use `py` instead of `python` on Windows. |
| `ModuleNotFoundError: flask` | Activate the virtual environment first (step 1.3), then `pip install -r requirements.txt`. |
| Port 5000 already in use (common on macOS) | Run `PORT=5050 python app.py` (macOS/Linux) or `set PORT=5050 && python app.py` (Windows) and open http://127.0.0.1:5050. |
| Concept map not created | Install Graphviz (https://graphviz.org/download/). The program still saves `output/fig_concept_map.dot`, which you can paste into https://dreampuf.github.io/GraphvizOnline. |
| Verification T9 says "skipped" | SciPy is not installed; run `pip install scipy`. |
