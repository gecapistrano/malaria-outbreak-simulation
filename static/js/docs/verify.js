// Verification page: runs the 11 tests of malaria_model.verify() on the server.

import { verify } from "../common/api.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

async function run() {
  const btn = $("#run_verify");
  btn.disabled = true; btn.textContent = "Running…";
  $("#verify_status").textContent = "Running the tests on the server…";
  try {
    const d = await verify();
    const passed = d.tests.filter((t) => t.passed).length;
    $("#verify_status").innerHTML = d.all_passed
      ? `<span class="pass">All ${d.tests.length} tests passed</span>`
      : `<span class="fail">${d.tests.length - passed} of ${d.tests.length} tests failed</span>`;
    $("#verify_list").innerHTML = d.tests.map((t) => {
      const [id, ...rest] = t.test.split(" ");
      return `<details class="vt"><summary><span class="id">${esc(id)}</span><span>${esc(rest.join(" "))}</span>` +
        `<span class="status-pill ${t.passed ? "pass" : "fail"}">${t.passed ? "PASS" : "FAIL"}</span></summary>` +
        `<p class="detail">${esc(t.detail)}</p></details>`;
    }).join("");
  } catch (err) {
    console.error(err);
    $("#verify_status").innerHTML = `<span class="fail">Could not reach the server. Is python app.py running?</span>`;
  } finally {
    btn.disabled = false; btn.textContent = "Run all 11 tests again";
  }
}

$("#run_verify").addEventListener("click", run);
