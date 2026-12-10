import { useEffect, useState } from "react";
import "./backtotop.css";

const getY = () =>
  Math.max(
    window.scrollY,
    document.documentElement.scrollTop,
    document.body.scrollTop,
    document.getElementById("root")?.scrollTop ?? 0,
  );

/** Same button as the website: appears after scrolling down 300px and smooth-scrolls back to the top. */
export function BackToTop() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(getY() > 300);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", onScroll, { capture: true });
  }, []);

  const toTop = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const opts: ScrollToOptions = { top: 0, left: 0, behavior: reduce ? "auto" : "smooth" };
    window.scrollTo(opts);
    document.documentElement.scrollTo(opts);
    document.body.scrollTo(opts);
    document.getElementById("root")?.scrollTo(opts);
  };

  return (
    <button type="button" className={`btt${show ? " show" : ""}`} onClick={toTop} aria-label="Back to top" tabIndex={show ? 0 : -1}>
      <svg viewBox="0 0 24 24" aria-hidden><path d="m5 12 7-7 7 7" /><path d="M12 19V5" /></svg>
    </button>
  );
}
