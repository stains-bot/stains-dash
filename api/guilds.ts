import { asUser, botGuildIds, type PartialGuild } from "../server/discord.js";
import { currentSession, HttpError, json } from "../server/http.js";
import { has, P } from "../server/perms.js";

const cdn = (kind: "icons" | "banners", id: string, hash?: string | null, size = 128) =>
  hash ? `https://cdn.discordapp.com/${kind}/${id}/${hash}.png?size=${size}` : null;

export function GET(req: Request) {
  return json(async () => {
    const session = currentSession(req);
    if (!session) throw new HttpError(401, "Log in first.");

    const [mine, botIds] = await Promise.all([
      asUser<PartialGuild[]>(session.token, "/users/@me/guilds"),
      botGuildIds(),
    ]);
    const guilds = mine.filter((g) => {
      const perms = BigInt(g.permissions ?? "0");
      return botIds.has(g.id) && (g.owner || [P.ADMINISTRATOR, P.MANAGE_GUILD, P.MANAGE_ROLES, P.MANAGE_MESSAGES].some((f) => has(perms, f)));
    });
    return {
      name: session.name,
      guilds: guilds
        .map((g) => ({
          id: g.id, name: g.name, owner: Boolean(g.owner),
          icon: cdn("icons", g.id, g.icon), banner: cdn("banners", g.id, g.banner, 480),
        }))
        // servers you own first, then the rest, each group alphabetical
        .sort((a, b) => Number(b.owner) - Number(a.owner) || a.name.localeCompare(b.name)),
    };
  });
}
