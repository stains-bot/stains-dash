import type { MouseEvent, ReactNode } from "react";

/** Moves the hover spotlight to the cursor, like the website's SpotlightCard. */
export function spotlight(e: MouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
}

export function Card({ children }: { children: ReactNode }) {
  return <section className="card" onMouseMove={spotlight}>{children}</section>;
}
