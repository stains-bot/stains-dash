import { assertDashboardAccess } from "../server/blacklist.js";
import { asUser, botGuildIds, type PartialGuild } from "../server/discord.js";
import { currentSession, HttpError, json } from "../server/http.js";
import { isOwner } from "../server/owner.js";
import { has, P } from "../server/perms.js";

type CountedGuild = PartialGuild & { approximate_member_count?: number };

const cdn = (kind: "icons" | "banners", id: string, hash?: string | null, size = 128) =>
  hash ? `https://cdn.discordapp.com/${kind}/${id}/${hash}.png?size=${size}` : null;

const RANK = { owner: 0, admin: 1 } as const;

export function GET(req: Request) {
  return json(async () => {
    const session = currentSession(req);
    if (!session) throw new HttpError(401, "Log in first.");
    await assertDashboardAccess(session.userId);

    const [mine, botIds] = await Promise.all([
      asUser<CountedGuild[]>(session.token, "/users/@me/guilds?with_counts=true"),
      botGuildIds(),
    ]);
    const guilds = mine.filter((g) => {
      const perms = BigInt(g.permissions ?? "0");
      return botIds.has(g.id) && (g.owner || [P.ADMINISTRATOR, P.MANAGE_GUILD, P.MANAGE_ROLES, P.MANAGE_MESSAGES].some((f) => has(perms, f)));
    });
    const rank = (role: "owner" | "admin" | null) => (role ? RANK[role] : 2);
    return {
      name: session.name,
      admin: isOwner(session.userId), // shows the link to the owner panel; the panel itself re-checks on the server
      guilds: guilds
        .map((g) => ({
          id: g.id, name: g.name, owner: Boolean(g.owner),
          role: g.owner ? ("owner" as const) : has(BigInt(g.permissions ?? "0"), P.ADMINISTRATOR) ? ("admin" as const) : null,
          members: g.approximate_member_count ?? null,
          icon: cdn("icons", g.id, g.icon), banner: cdn("banners", g.id, g.banner, 480),
        }))
        // owned servers first, then admin, then the rest; biggest server first within each group
        .sort((a, b) => rank(a.role) - rank(b.role) || (b.members ?? -1) - (a.members ?? -1) || a.name.localeCompare(b.name)),
    };
  });
}
