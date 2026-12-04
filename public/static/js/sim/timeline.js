// Shared simulation clock. Play / pause / scrub / speed; every listener (charts, table,
// and the 3D village) receives the same fractional day, e.g. 12.4 = 40% of the way into day 13.
// Keys: Space = play/pause (on the scrubber or play button), ←/→ = 1 day, Shift+←/→ = 30 days.

import { stateAt, roundParts, seasonAt, fmt } from "../common/format.js";
import { reducedMotion } from "../common/motion.js";

export function createTimeline({ range, play, out, speed, season, status }) {
  const listeners = [], startFns = [];
  let gate = null;
  let started = false;
  const start = () => { if (!started) { started = true; startFns.forEach((fn) => fn()); } };
  let data = null, day = 0, playing = false, raf = 0, last = 0, lastStatus = 0;

  const emit = () => listeners.forEach((fn) => fn(day, data));

  function writeStatus(force = false) {
    if (!data) return;
    const now = performance.now();
    if (!force && now - lastStatus < 1000) return; // screen readers: at most once a second
    lastStatus = now;
    const st = stateAt(data.series, day);
    const rel = data.params.relapse;
    const [h, s, i, r] = roundParts(rel ? [st.H, st.S, st.I, st.R] : [st.H, st.S, st.I, 0]);
    status.innerHTML =
      `<b>Day ${Math.round(day)}:</b> <span class="h">${h} healthy</span>, <span class="s">${s} sick</span>, ` +
      `<span class="i">${i} immune</span>${rel ? `, <span class="r">${r} in remission</span>` : ""}` +
      ` · ${fmt(st.Im, 0)} of ${fmt(st.M, 0)} mosquitoes infected`;
  }

  function setDay(d, { force = false } = {}) {
    if (!data) return;
    day = Math.max(0, Math.min(data.params.days, d));
    range.value = Math.round(day);
    out.textContent = Math.round(day).toLocaleString();
    if (data.params.seasonal) { season.hidden = false; season.textContent = seasonAt(day); } else season.hidden = true;
    writeStatus(force);
    emit();
  }

  function frame(now) {
    if (!playing) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    setDay(day + dt * +speed.value);
    if (day >= data.params.days) { pause(); writeStatus(true); return; }
    raf = requestAnimationFrame(frame);
  }

  function startPlay() {
    if (!data) return;
    start();
    // a one-off "gate" (the Night village intro) runs before the clock starts
    if (gate) {
      const g = gate; gate = null;
      play.disabled = true;
      Promise.resolve().then(g).catch((err) => console.warn(err)).finally(() => { play.disabled = false; startPlay(); });
      return;
    }
    if (day >= data.params.days) setDay(0, { force: true });
    playing = true;
    play.setAttribute("aria-pressed", "true");
    play.setAttribute("aria-label", "Pause");
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function pause() {
    playing = false;
    cancelAnimationFrame(raf);
    play.setAttribute("aria-pressed", "false");
    play.setAttribute("aria-label", "Play");
  }
  const toggle = () => (playing ? pause() : startPlay());

  play.addEventListener("click", toggle);
  range.addEventListener("input", () => { pause(); start(); setDay(+range.value, { force: true }); });
  range.addEventListener("keydown", (e) => {
    if (e.key === " ") { e.preventDefault(); toggle(); }
    else if (e.shiftKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault(); pause(); start();
      setDay(day + (e.key === "ArrowRight" ? 30 : -30), { force: true });
    }
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });

  return {
    on(fn) { listeners.push(fn); },
    /** New simulation result: start at day 0 the first time; afterwards keep the current day. */
    setData(d) {
      const first = !data;
      data = d;
      range.max = d.params.days;
      if (first) day = 0;
      else if (day > d.params.days) day = d.params.days;
      setDay(day, { force: true });
    },
    /** fn() (may return a promise) runs once, the next time Play is pressed, before the clock starts. */
    setGate(fn) { gate = fn; },
    /** fn() runs the first time the user plays or scrubs. */
    onStart(fn) { startFns.push(fn); },
    /** Lock or unlock playing and scrubbing (locked until the settings are ready). */
    setEnabled(on) {
      if (!on) pause();
      play.disabled = !on; range.disabled = !on; speed.disabled = !on;
    },
    /** Forget the current run: next data starts again at day 0 with nothing revealed. */
    reset() {
      pause(); data = null; started = false; day = 0;
      range.value = 0; out.textContent = "0"; season.hidden = true; status.textContent = "";
    },
    seek(d, { user = true } = {}) { pause(); if (user) start(); setDay(d, { force: true }); },
    get started() { return started; },
    play() { if (!playing) startPlay(); },
    get day() { return day; },
    get playing() { return playing; },
    canAutoplay: () => !reducedMotion(),
  };
}
