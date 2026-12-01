# Video Recording Script: Sample Simulation (about 5–6 minutes)

The project guide asks for a video that (1) shows the program being run, (2) shows the output, and (3) briefly explains what the simulation demonstrates and how to read the results. Record your screen with OBS Studio (free), the Windows Game Bar (`Win + G`), or QuickTime on a Mac (*File → New Screen Recording*).

**Before recording:** activate the virtual environment, delete the `output/` folder, and close other windows. Increase the terminal font size so the text is readable.

---

### Part 1: Run the Python program (about 1.5 min)

**Show:** the terminal in the project folder.

**Type:** `python malaria_model.py`

**Say:**
> "This is our malaria model from Chapter 14. It splits a village of 500 people into healthy, sick and immune villagers, and 1,000 mosquitoes into healthy and infected. Each day the program updates these groups with difference equations.
> First the program checks itself. All 11 verification tests pass. For example, the first step matches our hand calculation, people and mosquitoes are conserved exactly, and the simulated growth rate matches the theory within 0.2 percent.
> Next it prints the 1,500-day table. One sick person starts the outbreak. Sick villagers peak at about 67 around day 250. By day 1,500, 411 of the 550 villagers are immune."

**Show:** open the `output/` folder and then `fig_run_1500.png`.

> "These are the graphs it saved. On the left, the healthy villagers in blue fall while the immune villagers in green rise; they cross at day 604. On the right, the infected mosquitoes in orange peak and then decline."

### Part 2: The demo website (about 3 min)

**Type:** `python app.py`, then open http://127.0.0.1:5000

1. **Click "Basic, 200 days".**
   > "For 200 days almost nothing seems to happen, then the outbreak takes off. R₀ is 2.38, which is above 1, so the infection grows."
2. **Click "Basic, 1,500 days".** Hover over the villager graph.
   > "Over the longer run we see the whole epidemic wave and how immunity ends it."
3. **Drag the bite rate slider down to 0.09.**
   > "If mosquitoes bite less often, R₀ drops below 1 and the infection dies out. This is the threshold."
   Then drag it back to 0.24.
4. **Drag the immunity rate slider up to 0.05.**
   > "A higher immunity rate does not change R₀ much, but the epidemic ends much sooner and infections fall."
   Click **Reset to textbook values**, then set the days to 1,500.
5. **Drag the mosquito death rate slider.**
   > "An interesting result: the mosquito death rate has no effect on humans in this model. Infection depends on the fraction of mosquitoes that are infected, and deaths remove healthy and infected mosquitoes equally."
6. **Click "+ Treated nets 60%".**
   > "Treated nets for 60 percent of villagers cost $525. They lower R₀ to 1.67, delay the peak and cut infections by about a third."
7. **Open the "Parameter sensitivity" tab**, choose **Bite rate β**, and click **Run sweep**.
   > "Each point here is a full simulation. The peak number sick rises with the bite rate once it passes the threshold."
8. **Open the "Verification" tab** and click **Run all 11 tests**.

### Part 3: How to read the results (about 1 min)

> "To read the results: R₀ above 1 means the outbreak grows. The bite rate decides whether and how fast an outbreak happens, and the immunity rate decides how long it lasts. When we compared the model with data from Ghana, the share of sick people was about right, around 5 percent in the model against 8.6 percent measured in children, but the number of cases was too high. That is because each illness in the textbook model lasts only one day. That is the main thing we would improve next."

---

**Suggested roles:** one member runs the computer while another narrates, or split the narration by Part.
