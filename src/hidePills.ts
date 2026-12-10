import "./pillsHide.css";

// Hide the pills when the page scrolls down, show them again when it scrolls up or reaches the top.
// The pills are found on every scroll because the server page only renders them after its data loads.
let lastY = window.scrollY;
let queued = false;

function update() {
  queued = false;
  const y = Math.max(window.scrollY, 0); // iOS rubber-banding can report negative values
  const pills = document.querySelector(".pills");
  const delta = y - lastY;
  if (y < 80) {
    pills?.classList.remove("hide");
    lastY = y;
  } else if (delta > 6) {
    pills?.classList.add("hide");
    lastY = y;
  } else if (delta < -6) {
    pills?.classList.remove("hide");
    lastY = y;
  }
}

window.addEventListener(
  "scroll",
  () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  },
  { passive: true },
);
