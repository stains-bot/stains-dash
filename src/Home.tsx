import { useEffect, useState } from "react";
import { api, ApiError } from "./api";
import { spotlight } from "./Card";

type Data = { name: string; guilds: { id: string; name: string }[] };

export function Home() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    api<Data>("/api/guilds").then(setData, setError);
  }, []);

  if (error) {
    return (
      <div className="head">
        <h1><span className="text-grad">stains</span> dashboard</h1>
        <p className="dim">{error.status === 401 ? "Log in to manage your servers." : error.message}</p>
        <a className="btn" href="/api/auth/login">Log in with Discord</a>
      </div>
    );
  }
  if (!data) return <p className="head dim">Loading…</p>;

  return (
    <>
      <div className="head">
        <h1>Your <span className="text-grad">servers</span></h1>
        <p className="dim">Signed in as {data.name}</p>
        <form method="post" action="/api/auth/logout" style={{ justifyContent: "center" }}><button className="btn btn-outline">Log out</button></form>
      </div>
      <div className="grid">
        {data.guilds.map((g) => <a key={g.id} className="card server" onMouseMove={spotlight} href={`/?server=${g.id}`}>{g.name}</a>)}
      </div>
      {data.guilds.length === 0 && <p className="head">No servers found where you can manage stains.</p>}
    </>
  );
}
