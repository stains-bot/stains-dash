import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "./api";
import { Icon } from "./icons";
import "./home.css";

type Guild = {
  id: string; name: string; icon: string | null; banner: string | null;
  role: "owner" | "admin" | null; members: number | null;
};
type Data = { name: string; guilds: Guild[] };

const initials = (name: string) => name.split(/\s+/).map((w) => [...w][0] ?? "").join("").slice(0, 2).toUpperCase();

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
    const message = blockedAtLogin ? "You are blacklisted and can't use the dashboard." : error?.status === 401 ? "Log in with Discord to manage your servers." : error?.message;
    return (
      <div className="narrow">
        <div className="page-title"><h1>stains dashboard</h1></div>
        <p className="lead" style={{ marginTop: -12 }}>{message}</p>
        {!denied && <a className="btn" href="/api/auth/login">Log in with Discord</a>}
        {denied && !blockedAtLogin && <form method="post" action="/api/auth/logout"><button className="btn btn-outline">Log out</button></form>}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="narrow">
        <div className="page-title"><h1>Your servers</h1></div>
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="skel" />)}
      </div>
    );
  }

  return (
    <div className="narrow">
      <div className="page-title">
        <div>
          <h1>Your servers</h1>
          <p>Signed in as <b>{data.name}</b></p>
        </div>
        <form method="post" action="/api/auth/logout"><button className="btn btn-outline">Log out</button></form>
      </div>

      {data.guilds.length > 6 && (
        <input className="search" type="text" placeholder="Search servers" aria-label="Search servers" value={query} onChange={(e) => setQuery(e.target.value)} />
      )}

      {shown.length > 0 && (
        <ul className="srv-list">
          {shown.map((g) => (
            <li key={g.id}>
              <a className="srv" href={`/?server=${g.id}`}>
                <div className="srv-icon">{g.icon ? <img src={g.icon} alt="" loading="lazy" /> : initials(g.name)}</div>
                <div className="srv-text">
                  <div className="srv-name">{g.name}</div>
                  {g.members !== null && <div className="srv-meta">{g.members.toLocaleString()} {g.members === 1 ? "member" : "members"}</div>}
                </div>
                {g.role && <span className="srv-role">{g.role === "owner" ? "Owner" : "Administrator"}</span>}
                <Icon name="chevron" />
              </a>
            </li>
          ))}
        </ul>
      )}

      {data.guilds.length === 0 && <p className="none">No servers found where you can manage stains.</p>}
      {data.guilds.length > 0 && shown.length === 0 && <p className="none">No servers match “{query}”.</p>}
    </div>
  );
}
