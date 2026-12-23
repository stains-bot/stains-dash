import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

export type Group = { title: string; icon: string; tabs: [id: string, label: string][] };

/** The page list, folded into groups. One group is open at a time so the list stays short. */
function Groups({ groups, active, onPick }: { groups: Group[]; active: string; onPick?: () => void }) {
  const current = groups.find((g) => g.tabs.some(([id]) => id === active))?.title ?? "";
  const [open, setOpen] = useState(current);
  useEffect(() => setOpen(current), [current, active]);

  return (
    <nav className="side-nav" aria-label="Server pages">
      {groups.map((g) => (
        <div key={g.title} className={`side-group${open === g.title ? " open" : ""}`}>
          <button type="button" className={g.title === current ? "on" : undefined} aria-expanded={open === g.title} onClick={() => setOpen(open === g.title ? "" : g.title)}>
            <Icon name={g.icon} />{g.title}
            <svg className="chev" viewBox="0 0 24 24" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
          </button>
          <div className="side-fold">
            <div>
              {g.tabs.map(([id, label]) => (
                <a key={id} href={`#${id}`} className={id === active ? "on" : undefined} aria-current={id === active ? "page" : undefined} onClick={onPick}><Icon name={id} />{label}</a>
              ))}
            </div>
          </div>
        </div>
      ))}
    </nav>
  );
}

/** Left sidebar on wide screens, and a drawer that slides in from the left on small ones. */
export function Sidebar({ name, icon, groups, active }: { name: string; icon: ReactNode; groups: Group[]; active: string }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const page = groups.flatMap((g) => g.tabs).find(([id]) => id === active);
  const close = () => drawer.current?.close();

  // the drawer must not stay open behind the sidebar when a tablet is rotated
  useEffect(() => {
    const wide = matchMedia("(min-width: 961px)");
    const onChange = () => wide.matches && drawer.current?.close();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  const head = (
    <>
      <a className="back" href="/">← All servers</a>
      <div className="side-server"><span className="top-icon">{icon}</span><b>{name}</b></div>
    </>
  );
  return (
    <>
      <aside className="side"><div>{head}<Groups groups={groups} active={active} /></div></aside>
      <div className="side-bar">
        <button type="button" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          <span className="sr-only">Open menu, current page: </span>{page?.[1]}
        </button>
        <span className="top-icon">{icon}</span>
      </div>
      {/* a click on the dialog element itself is a click outside the drawer */}
      <dialog ref={drawer} className="drawer" aria-label="Menu" onClick={(e) => e.target === e.currentTarget && close()}>
        <div>
          <button type="button" className="drawer-x" aria-label="Close menu" onClick={close}><svg viewBox="0 0 24 24" aria-hidden><path d="m6 6 12 12M18 6 6 18" /></svg></button>
          {head}<Groups groups={groups} active={active} onPick={close} />
        </div>
      </dialog>
    </>
  );
}
