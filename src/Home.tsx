import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "./api";
import { spotlight } from "./Card";
import "./home.css";
import "./badges.css";

type Guild = {
  id: string; name: string; icon: string | null; banner: string | null;
  role: "owner" | "admin" | null; members: number | null;
};
type Data = { name: string; guilds: Guild[] };

const initials = (name: string) => name.split(/\s+/).map((w) => [...w][0] ?? "").join("").slice(0, 3).toUpperCase();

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
      <div className="head">
        <h1><span className="text-grad">stains</span> dashboard</h1>
        <p className="dim">{message}</p>
        {!denied && <a className="btn" href="/api/auth/login">Log in with Discord</a>}
        {denied && !blockedAtLogin && <form method="post" action="/api/auth/logout" style={{ justifyContent: "center" }}><button className="btn btn-outline">Log out</button></form>}
      </div>
    );
  }
  if (!data) {
    return (
      <>
        <div className="head"><h1>Your <span className="text-grad">servers</span></h1></div>
        <div className="srv-grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skel" style={{ height: 190 }} />)}</div>
      </>
    );
  }

  return (
    <>
      <div className="head">
        <h1>Your <span className="text-grad">servers</span></h1>
        <p><span className="who">Signed in as <b>{data.name}</b></span></p>
        <form method="post" action="/api/auth/logout" style={{ justifyContent: "center" }}><button className="btn btn-outline">Log out</button></form>
      </div>

      {data.guilds.length > 6 && (
        <input className="search" type="text" placeholder="Search servers…" value={query} onChange={(e) => setQuery(e.target.value)} />
      )}

      <div className="srv-grid">
        {shown.map((g) => (
          <a key={g.id} className="card srv" onMouseMove={spotlight} href={`/?server=${g.id}`}>
            <div className="srv-banner" style={g.banner ? { backgroundImage: `url(${g.banner})` } : undefined}>
              {g.role && <span className={`srv-tag ${g.role}`}>{g.role === "owner" ? "Owner" : "Administrator"}</span>}
            </div>
            <div className="srv-body">
              <div className="srv-icon">{g.icon ? <img src={g.icon} alt="" loading="lazy" /> : initials(g.name)}</div>
              <div className="srv-name">{g.name}</div>
              {g.members !== null && (
                <div className="srv-meta">
                  <svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></svg>
                  {g.members.toLocaleString()} {g.members === 1 ? "member" : "members"}
                </div>
              )}
              <div className="srv-cta">Manage server →</div>
            </div>
          </a>
        ))}
      </div>

      {data.guilds.length === 0 && <p className="head">No servers found where you can manage stains.</p>}
      {data.guilds.length > 0 && shown.length === 0 && <p className="head dim">No servers match “{query}”.</p>}
    </>
  );
}
