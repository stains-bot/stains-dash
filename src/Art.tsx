import type { ReactNode } from "react";
import { Icon } from "./icons";

// Small illustrations in the website's card style, drawn from the server's real settings.

export const Tile = ({ icon, glyph }: { icon?: string; glyph?: string }) => <span className="tile">{icon ? <Icon name={icon} /> : glyph}</span>;

// chip positions in a 400x240 box, by number of chips
const SPOTS: [number, number][][] = [
  [],
  [[200, 200]],
  [[80, 55], [320, 185]],
  [[80, 50], [320, 50], [200, 200]],
  [[80, 50], [320, 50], [80, 190], [320, 190]],
];

/** Round icon joined by dotted lines to a chip per saved item (up to four). */
export function Diagram({ icon, glyph, items, empty }: { icon: string; glyph: string; items: string[]; empty: string }) {
  const shown = items.length > 4 ? [...items.slice(0, 3), `+${items.length - 3} more`] : items;
  const spots = SPOTS[shown.length || 1];
  return (
    <div className="diagram">
      <svg viewBox="0 0 400 240" aria-hidden>{spots.map(([x, y]) => <path key={`${x}-${y}`} d={`M200 120H${x}V${y}`} />)}</svg>
      <span className="icon-circle"><Icon name={icon} /></span>
      {(shown.length ? shown : [empty]).map((label, i) => (
        <span key={i} className={`chip${shown.length ? "" : " ghost"}`} style={{ left: `${spots[i][0] / 4}%`, top: `${spots[i][1] / 2.4}%` }}>
          <Tile glyph={!shown.length || label.startsWith("+") ? "+" : glyph} /><span>{label}</span>
        </span>
      ))}
    </div>
  );
}

/** The honeypot shield from the website. */
export const Shield = ({ on }: { on: boolean }) => (
  <svg className={`shield${on ? "" : " off"}`} viewBox="0 0 260 220" aria-hidden>
    <defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#cfe0ff" /><stop offset="1" stopColor="#14306b" /></linearGradient></defs>
    <path d="M20 40H240M20 190H240M60 8V212M200 8V212" stroke="#fff" strokeOpacity=".16" strokeDasharray="2 4" fill="none" />
    <path d="M130 22 192 44V112C192 150 164 176 130 190 96 176 68 150 68 112V44Z" fill="url(#sg)" stroke="#10203f" strokeWidth="8" strokeLinejoin="round" />
    <circle cx="130" cy="96" r="14" fill="none" stroke="#0a1426" strokeWidth="6" />
    <path d="M130 110V152M130 130H144M130 146H142" stroke="#0a1426" strokeWidth="6" strokeLinecap="round" fill="none" />
  </svg>
);

/** Panel of rows, like the website's giveaway cards. */
export const Rows = ({ children }: { children: ReactNode }) => <div className="rows">{children}</div>;
