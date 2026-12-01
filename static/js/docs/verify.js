// Verification: runs malaria_model.verify() (the 11 checks of Table 6) and explains each in plain words.

import { verify } from "../common/api.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

// Plain meaning of each check, keyed by its id in malaria_model.verify()
const PLAIN = {
  T1: ["The first day matches a calculation done by hand.", "Checks the arithmetic."],
  T2: ["With no sick people and no infected mosquitoes, nobody ever gets sick.", "No malaria appears from nowhere."],
  T3: ["Without malaria, the population grows exactly as the math predicts.", "Births and deaths are right."],
  T4: ["People and mosquitoes are never created or lost by mistake.", "Every person is accounted for."],
  T5: ["No group ever drops below zero, even with extreme settings.", "The numbers stay possible."],
  T6: ["If mosquitoes never bite, nobody gets infected.", "Biting is the only way in."],
  T7: ["An outbreak happens only when the spread number is above 1.", "The tipping point is where theory says."],
  T7b: ["The outbreak grows at the speed theory predicts.", "Speed matches the math."],
  T7c: ["Changing how fast mosquitoes die does not change how many people get sick.", "Confirms a key finding."],
  T8: ["Seasonal mosquito numbers stay realistic and average out over a year.", "Seasons behave."],
  T9: ["Smaller time steps give more accurate answers, as they should.", "The method converges."],
};

async function run() {
  const btn = $("#run_verify"), stamp = $("#verify_stamp");
  btn.disabled = true; btn.textContent = "Checking…";
  stamp.className = "verdict-big"; stamp.innerHTML = `<span class="vb-n">…</span><span class="vb-t">checking</span>`;
  try {
    const d = await verify();
    const passed = d.tests.filter((t) => t.passed).length;
    stamp.classList.add(d.all_passed ? "ok" : "bad");
    stamp.innerHTML = `<span class="vb-n">${passed} / ${d.tests.length}</span><span class="vb-t">${d.all_passed ? "checks passed" : "checks failed"}</span>`;
    $("#verify_list").innerHTML = d.tests.map((t) => {
      const [id, ...rest] = t.test.split(" ");
      const [plain, gist] = PLAIN[id] || [rest.join(" "), ""];
      return `<li class="check ${t.passed ? "ok" : "bad"}">
        <span class="ck-id">${esc(id)}</span>
        <div class="ck-body">
          <p class="ck-plain">${esc(plain)} <em class="ck-gist">${esc(gist)}</em></p>
          <p class="tech ck-tech"><b>${esc(rest.join(" "))}.</b> ${esc(t.detail)}</p>
        </div>
        <span class="status-pill ${t.passed ? "pass" : "fail"}">${t.passed ? "Pass" : "Fail"}</span>
      </li>`;
    }).join("");
  } catch (err) {
    console.error(err);
    stamp.classList.add("bad");
    stamp.innerHTML = `<span class="vb-n">!</span><span class="vb-t">server not reachable</span>`;
  } finally {
    btn.disabled = false; btn.textContent = "Run the 11 checks again";
  }
}

// "Show technical terms" (shared preference with the simulator)
const tech = $("#tech_toggle");
try { tech.checked = localStorage.getItem("malaria.tech") === "1"; } catch (_) { /* storage blocked */ }
const applyTech = () => {
  document.body.classList.toggle("show-tech", tech.checked);
  try { localStorage.setItem("malaria.tech", tech.checked ? "1" : "0"); } catch (_) { /* ignore */ }
};
tech.addEventListener("change", applyTech);
applyTech();

$("#run_verify").addEventListener("click", run);
run();
