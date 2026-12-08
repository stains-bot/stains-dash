import { currentSession } from "../lib/current";
import { asUser, botGuildIds, type PartialGuild } from "../lib/discord";
import { has, P } from "../lib/perms";

export default async function Home() {
  const session = await currentSession();
  if (!session) {
    return (
      <>
        <h1>stains dashboard</h1>
        <p className="dim">Log in to manage your servers.</p>
        <a className="button" href="/api/auth/login">Log in with Discord</a>
      </>
    );
  }

  const [mine, botIds] = await Promise.all([
    asUser<PartialGuild[]>(session.token, "/users/@me/guilds"),
    botGuildIds(),
  ]);
  const manageable = mine.filter((g) => {
    const perms = BigInt(g.permissions ?? "0");
    return botIds.has(g.id) && (g.owner || [P.ADMINISTRATOR, P.MANAGE_GUILD, P.MANAGE_ROLES, P.MANAGE_MESSAGES].some((f) => has(perms, f)));
  });

  return (
    <>
      <h1>Your servers</h1>
      <p className="dim">Signed in as {session.name}</p>
      {manageable.map((g) => <a key={g.id} className="server" href={`/g/${g.id}`}>{g.name}</a>)}
      {manageable.length === 0 && <p>No servers found where you can manage stains.</p>}
      <form method="post" action="/api/auth/logout"><button>Log out</button></form>
    </>
  );
}
