// Loads the in-browser generator when the reader reaches for the playground, or when the page is idle.
let started = false;
const load = () => {
  if (started) return;
  started = true;
  import("/playground.js");
};
const demo = document.getElementById("demo");
for (const type of ["focusin", "pointerdown", "pointerenter"]) demo.addEventListener(type, load, { once: true });
if ("requestIdleCallback" in window) requestIdleCallback(load, { timeout: 4000 });
else setTimeout(load, 2000);
