import { useEffect, useState } from "react";
import { api, ApiError } from "./api";

type Data = { name: string; guilds: { id: string; name: string }[] };

export function Home() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    api<Data>("/api/guilds").then(setData, setError);
  }, []);

  if (error) {
    return (
      <>
        <h1>stains dashboard</h1>
        <p className="dim">{error.status === 401 ? "Log in to manage your servers." : error.message}</p>
        <a className="button" href="/api/auth/login">Log in with Discord</a>
      </>
    );
  }
  if (!data) return <p className="dim">Loading…</p>;

  return (
    <>
      <h1>Your servers</h1>
      <p className="dim">Signed in as {data.name}</p>
      {data.guilds.map((g) => <a key={g.id} className="server" href={`/?server=${g.id}`}>{g.name}</a>)}
      {data.guilds.length === 0 && <p>No servers found where you can manage stains.</p>}
      <form method="post" action="/api/auth/logout"><button>Log out</button></form>
    </>
  );
}
