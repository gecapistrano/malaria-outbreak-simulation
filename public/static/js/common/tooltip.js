// Info tooltips are pure CSS (hover / keyboard focus). This only adds "Esc closes the
// open tooltip" and a tap-to-toggle on touch screens.
(() => {
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const el = document.activeElement;
    const wrap = el && el.closest && el.closest(".info-wrap");
    if (wrap) wrap.classList.add("dismissed");
  });
  document.addEventListener("focusin", (e) => {
    const wrap = e.target.closest && e.target.closest(".info-wrap");
    document.querySelectorAll(".info-wrap.dismissed").forEach((w) => { if (w !== wrap) w.classList.remove("dismissed"); });
  });
  document.addEventListener("mouseover", (e) => {
    const wrap = e.target.closest && e.target.closest(".info-wrap.dismissed");
    if (wrap) wrap.classList.remove("dismissed");
  });
})();
