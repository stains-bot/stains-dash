import type { ReactNode } from "react";
import { Icon } from "./icons";

export const initials = (name: string) => name.split(/\s+/).map((w) => [...w][0] ?? "").join("").slice(0, 3).toUpperCase();

export const Badge = ({ on }: { on: boolean }) => <span className={`badge ${on ? "on" : ""}`}>{on ? "On" : "Off"}</span>;

export type Tab = { href: string; label: string; icon: string; on: boolean };

/** Rounded tab bar, the same as the one on the website's commands page. */
export function Tabs({ tabs, label, small }: { tabs: Tab[]; label: string; small?: boolean }) {
  return (
    <nav className={`tabs${small ? " small" : ""}`} aria-label={label}>
      {tabs.map((t) => (
        <a key={t.href} href={t.href} className={t.on ? "on" : undefined} aria-current={t.on ? "page" : undefined}><Icon name={t.icon} />{t.label}</a>
      ))}
    </nav>
  );
}

/** Curved line that separates the header from the page, from the website. */
export const Arc = () => (
  <svg className="arc" viewBox="0 0 1500 120" preserveAspectRatio="none" fill="none" aria-hidden>
    <defs>
      <linearGradient id="arc-line"><stop offset="0" stopColor="#aab2cc" stopOpacity="0" /><stop offset=".5" stopColor="#aab2cc" stopOpacity=".5" /><stop offset="1" stopColor="#aab2cc" stopOpacity="0" /></linearGradient>
      <linearGradient id="arc-fill" x2="0" y2="1"><stop offset="0" stopColor="#4a577f" stopOpacity=".16" /><stop offset="1" stopColor="#4a577f" stopOpacity="0" /></linearGradient>
    </defs>
    <path d="M0 120 Q750 -70 1500 120 Z" fill="url(#arc-fill)" />
    <path d="M0 120 Q750 -70 1500 120" stroke="url(#arc-line)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
  </svg>
);

/** Header of the server and owner pages. */
export function Top({ title, icon, children }: { title: string; icon?: ReactNode; children?: ReactNode }) {
  return (
    <header className="top">
      <a className="back" href="/">← All servers</a>
      <div className="top-title">{icon}<h1 className="text-grad">{title}</h1></div>
      {children}
    </header>
  );
}

/** One settings page: round icon badge, two-tone title and description above the content. */
export function Page({ icon, title, desc, badge, wide, children }: { icon: string; title: string; desc: string; badge?: boolean; wide?: boolean; children: ReactNode }) {
  const cut = title.lastIndexOf(" ") + 1;
  return (
    <div className={`page${wide ? " wide" : ""}`}>
      <div className="page-head">
        <span className="icon-circle"><Icon name={icon} /></span>
        <h2>{title.slice(0, cut)}<span className="text-grad">{title.slice(cut)}</span></h2>
        <p>{desc}</p>
        {badge !== undefined && <Badge on={badge} />}
      </div>
      <div className="stack">{children}</div>
    </div>
  );
}
