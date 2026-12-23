import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "./api";
import { Icon } from "./icons";
import { Band, initials } from "./Page";

type Guild = {
  id: string; name: string; icon: string | null; banner: string | null;
  role: "owner" | "admin" | null; members: number | null;
};
type Data = { name: string; admin?: boolean; guilds: Guild[] };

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
      <Band title="stains dashboard" tall>
        <p>{message}</p>
        {!denied && <div className="actions"><a className="btn dark" href="/api/auth/login">Log in with Discord</a></div>}
        {denied && !blockedAtLogin && <form method="post" action="/api/auth/logout"><button className="btn dark">Log out</button></form>}
      </Band>
    );
  }

  return (
    <>
      <Band title="Your servers">
        {data ? <p>Signed in as <b>{data.name}</b></p> : <p>Loading…</p>}
        {data && (
          <form className="actions" method="post" action="/api/auth/logout">
            {data.admin && <a className="btn dark" href="/?admin=1">Owner panel</a>}
            <button className="btn line">Log out</button>
          </form>
        )}
      </Band>

      <div className="content">
        {!data && <div className="srv-grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skel srv-skel" />)}</div>}

        {data && data.guilds.length > 6 && (
          <input className="search" type="text" aria-label="Search servers" placeholder="Search servers…" value={query} onChange={(e) => setQuery(e.target.value)} />
        )}

        <div className="srv-grid">
          {shown.map((g) => (
            <a key={g.id} className="srv" href={`/?server=${g.id}`}>
              {/* no banner: fall back to the server's own icon, enlarged and blurred */}
              <div className={`srv-banner tone-${Number(g.id.slice(-2)) % 4}`}>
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
