import type { ReactNode } from "react";
import { Icon } from "./icons";

export const initials = (name: string) => name.split(/\s+/).map((w) => [...w][0] ?? "").join("").slice(0, 3).toUpperCase();

export const Badge = ({ on }: { on: boolean }) => <span className={`badge ${on ? "on" : ""}`}>{on ? "Active" : "Off"}</span>;

export type Tab = { href: string; label: string; icon: string; on: boolean };

/** The coloured header on every page: title, the mascot, and folder tabs that open onto the page below. */
export function Band({ title, icon, back, tabs, label, tall, children }: {
  title: string; icon?: ReactNode; back?: boolean; tabs?: Tab[]; label?: string; tall?: boolean; children?: ReactNode;
}) {
  return (
    <header className={`band${tall ? " tall" : ""}${tabs ? " has-tabs" : ""}`}>
      <img className="mascot" src="/mascot.webp" alt="" width="353" height="400" draggable={false} />
      <div className="band-text">
        {back && <a className="back" href="/">← All servers</a>}
        <div className="band-title">{icon}<h1>{title}</h1></div>
        {children}
      </div>
      {tabs && (
        <nav className="folders" aria-label={label}>
          {tabs.map((t) => (
            <a key={t.href} href={t.href} className={t.on ? "on" : undefined} aria-current={t.on ? "true" : undefined}><Icon name={t.icon} />{t.label}</a>
          ))}
        </nav>
      )}
    </header>
  );
}

/** One settings page: heading beside the content, or above it when the content needs the full width. */
export function Page({ title, desc, badge, wide, children }: { title: string; desc: string; badge?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`page${wide ? " wide" : ""}`}>
      <div className="page-head">
        <h2>{title}</h2>
        <p>{desc}</p>
        {badge !== undefined && <Badge on={badge} />}
      </div>
      <div className="stack">{children}</div>
    </div>
  );
}
