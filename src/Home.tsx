import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import { Tile } from "./Art";
import { spotlight } from "./Card";
import { Icon } from "./icons";
import { Arc, initials } from "./Page";

type Guild = {
  id: string; name: string; icon: string | null; banner: string | null;
  role: "owner" | "admin" | null; members: number | null;
};
type Data = { name: string; admin?: boolean; guilds: Guild[] };

/** Same layout as the website's hero: text on the left, floating chips on the right, here around the mascot. */
function Hero({ title, chips = [], tall, children }: { title: ReactNode; chips?: [icon: string, label: string][]; tall?: boolean; children: ReactNode }) {
  return (
    <header className={`hero${tall ? " tall" : ""}`}>
      <div className="hero-text"><h1>{title}</h1>{children}</div>
      <div className="hero-art" aria-hidden>
        <img src="/mascot-fade.webp" alt="" width="353" height="400" draggable={false} />
        {chips.map(([icon, label]) => <span key={label} className="chip"><Tile icon={icon} />{label}</span>)}
      </div>
    </header>
  );
}

export function Home() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [query, setQuery] = useState("");
  // the login callback sends blacklisted users back here with this flag
  const blockedAtLogin = new URLSearchParams(location.search).has("blacklisted");

  useEffect(() => {
    if (!blockedAtLogin) api<Data>("/api/guilds").then(setData, setError);
  }, [blockedAtLogin]);

  const shown = useMemo(
    () => data?.guilds.filter((g) => g.name.toLowerCase().includes(query.trim().toLowerCase())) ?? [],
    [data, query],
  );

  if (blockedAtLogin || error) {
    const denied = blockedAtLogin || error?.status === 403;
    const message = blockedAtLogin ? "You are blacklisted and can't use the dashboard." : error?.status === 401 ? "Log in to manage your servers." : error?.message;
    return (
      <Hero tall title={<><span className="text-grad">stains</span> dashboard</>} chips={[["honeypot", "moderation"], ["f-antinuke", "antinuke"], ["f-levels", "levels"]]}>
        <p>{message}</p>
        {!denied && <div className="actions"><a className="pill" href="/api/auth/login">Log in with Discord</a></div>}
        {denied && !blockedAtLogin && <form method="post" action="/api/auth/logout"><button className="pill">Log out</button></form>}
      </Hero>
    );
  }

  const members = data?.guilds.reduce((sum, g) => sum + (g.members ?? 0), 0) ?? 0;
  const owned = data?.guilds.filter((g) => g.role === "owner").length ?? 0;
  const chips: [string, string][] = data?.guilds.length
    ? [["overview", `${data.guilds.length} ${data.guilds.length === 1 ? "server" : "servers"}`], ["members", `${members.toLocaleString()} members`], ["f-starboard", `${owned} owned`]]
    : [];

  return (
    <>
      <Hero title={<>Your <span className="text-grad">servers</span></>} chips={chips}>
        {data ? <p>Signed in as <b>{data.name}</b></p> : <p>Loading…</p>}
        {data && (
          <form className="actions" method="post" action="/api/auth/logout">
            {data.admin && <a className="pill" href="/?admin=1">Owner panel</a>}
            <button className="pill">Log out</button>
          </form>
        )}
      </Hero>
      <Arc />

      <div className="content">
        {!data && <div className="srv-grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skel srv-skel" />)}</div>}

        {data && data.guilds.length > 6 && (
          <input className="search" type="text" aria-label="Search servers" placeholder="Search servers…" value={query} onChange={(e) => setQuery(e.target.value)} />
        )}

        <div className="srv-grid">
          {shown.map((g) => (
            <a key={g.id} className="card srv" onMouseMove={spotlight} href={`/?server=${g.id}`}>
              {/* no banner: fall back to the server's own icon, enlarged and blurred */}
              <div className="srv-banner">
                {(g.banner || g.icon) && <img className={g.banner ? "" : "blur"} src={g.banner ?? g.icon ?? ""} alt="" loading="lazy" />}
              </div>
              <div className="srv-icon">{g.icon ? <img src={g.icon} alt="" loading="lazy" /> : initials(g.name)}</div>
              <div className="srv-body">
                <div className="srv-name">{g.name}</div>
                <div className="srv-meta">
                  {g.members !== null && <span><Icon name="members" />{g.members.toLocaleString()} {g.members === 1 ? "member" : "members"}</span>}
                  {g.role && <span className={`srv-role ${g.role}`}>{g.role === "owner" ? "Owner" : "Administrator"}</span>}
                </div>
              </div>
            </a>
          ))}
        </div>

        {data?.guilds.length === 0 && <p className="empty">No servers found where you can manage stains.</p>}
        {data && data.guilds.length > 0 && shown.length === 0 && <p className="empty">No servers match “{query}”.</p>}
      </div>
    </>
  );
}
