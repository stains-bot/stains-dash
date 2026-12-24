import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

export type Group = { title: string; color: string; tabs: [id: string, label: string][] };

const Chevron = () => <svg className="chev" viewBox="0 0 24 24" aria-hidden><path d="m9 6 6 6-6 6" /></svg>;

/** The server card and every page, in groups like a phone's settings app. Groups can be folded. */
function Menu({ name, icon, groups, active, onPick }: { name: string; icon: ReactNode; groups: Group[]; active: string; onPick?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [closed, setClosed] = useState<string[]>([]);

  // a page opened from a link or the overview may sit in a folded group
  const current = groups.find((g) => g.tabs.some(([id]) => id === active))?.title;
  useEffect(() => setClosed((list) => list.filter((t) => t !== current)), [active, current]);
  const folded = closed.includes(current ?? "");
  // braces matter: newer browsers return a promise here, and React would try to call it as a cleanup
  useEffect(() => { root.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }, [active, groups.length, folded]);

  return (
    <div ref={root}>
      <p className="side-title">Settings</p>
      <a className="side-server" href="/"><span className="top-icon">{icon}</span><span><b>{name}</b><small>Switch server</small></span><Chevron /></a>
      <nav aria-label="Server pages">
        {groups.map((g) => {
          const open = !closed.includes(g.title);
          return (
            <div key={g.title} className={`side-group${open ? " open" : ""}`}>
              <button type="button" aria-expanded={open} onClick={() => setClosed(open ? [...closed, g.title] : closed.filter((t) => t !== g.title))}>{g.title}<Chevron /></button>
              {open && (
                <div className="side-list">
                  {g.tabs.map(([id, label]) => (
                    <a key={id} href={`#${id}`} className={id === active ? "on" : undefined} aria-current={id === active ? "page" : undefined} onClick={onPick}>
                      <span style={{ background: g.color }}><Icon name={id} /></span>{label}<Chevron />
                    </a>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );
}

/** Left sidebar on wide screens, and a drawer that slides in from the left on small ones. */
export function Sidebar(props: { name: string; icon: ReactNode; groups: Group[]; active: string }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const page = props.groups.flatMap((g) => g.tabs).find(([id]) => id === props.active);
  const close = () => drawer.current?.close();
  const show = () => {
    drawer.current?.showModal();
    drawer.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  };

  // the drawer must not stay open behind the sidebar when a tablet is rotated
  useEffect(() => {
    const wide = matchMedia("(min-width: 1025px)");
    const onChange = () => wide.matches && drawer.current?.close();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <>
      <aside className="side"><Menu {...props} /></aside>
      <div className="side-bar">
        <button type="button" aria-haspopup="dialog" onClick={show}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          <span className="sr-only">Open menu, current page: </span>{page?.[1]}
        </button>
        <span className="top-icon">{props.icon}</span>
      </div>
      {/* a click on the dialog element itself is a click outside the drawer */}
      <dialog ref={drawer} className="drawer" aria-label="Menu" onClick={(e) => e.target === e.currentTarget && close()}>
        <div>
          <button type="button" className="drawer-x" aria-label="Close menu" onClick={close}><svg viewBox="0 0 24 24" aria-hidden><path d="m6 6 12 12M18 6 6 18" /></svg></button>
          <Menu {...props} onPick={close} />
        </div>
      </dialog>
    </>
  );
}
