import type { ReactNode } from "react";

/** A bordered panel. `flush` removes the padding for panels made of full-width rows or tables. */
export function Card({ children, flush }: { children: ReactNode; flush?: boolean }) {
  return <section className={flush ? "card flush" : "card"}>{children}</section>;
}
