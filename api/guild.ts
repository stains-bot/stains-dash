import { guildAccess } from "../server/access.js";
import { actions, type Fields } from "../server/actions.js";
import { rows } from "../server/db.js";
import { HttpError, json, sameOrigin } from "../server/http.js";
import { assignableRoles } from "../server/perms.js";

export function GET(req: Request) {
  return json(async () => {
    const id = new URL(req.url, process.env.BASE_URL).searchParams.get("id") ?? "";
    const a = await guildAccess(req, id);

    // only send each section's data to people allowed to manage it
    const read = <T>(allowed: boolean, sql: string) => (allowed ? rows<T>(sql, [id]) : Promise.resolve([] as T[]));
    const [prefix, ping, pingChannels, honeypot, autoroles, stickies] = await Promise.all([
      read<{ prefix: string }>(a.can.guild, "SELECT prefix FROM guild_prefixes WHERE guild_id = $1"),
      read<{ enabled: boolean }>(a.can.guild, "SELECT enabled FROM join_ping_config WHERE guild_id = $1"),
      read<{ channel_id: string }>(a.can.guild, "SELECT channel_id FROM join_ping_channels WHERE guild_id = $1"),
      read<{ enabled: boolean; channel_id: string | null; actions: number; bans: number }>(a.can.guild, "SELECT enabled, channel_id, actions, bans FROM honeypot_config WHERE guild_id = $1"),
      read<{ role_id: string; type: string }>(a.can.roles, "SELECT role_id, type FROM autoroles WHERE guild_id = $1"),
      read<{ channel_id: string; content: string }>(a.can.messages, "SELECT channel_id, content FROM sticky_messages WHERE guild_id = $1"),
    ]);

    const channelName = (c: string) => a.channels.find((x) => x.id === c)?.name ?? "deleted-channel";
    const roleName = (r: string) => a.roles.find((x) => x.id === r)?.name ?? "deleted-role";
    const slim = (list: { id: string; name: string }[]) => list.map((x) => ({ id: x.id, name: x.name }));

    // keep the saved honeypot channel selectable, so saving doesn't clear it
    const pot = honeypot[0] ?? { enabled: false, channel_id: null, actions: 0, bans: 0 };
    const potChannels = slim(a.textChannels);
    if (pot.channel_id && !potChannels.some((c) => c.id === pot.channel_id)) {
      potChannels.push({ id: pot.channel_id, name: channelName(pot.channel_id) });
    }

    return {
      name: a.guild.name,
      icon: a.guild.icon ? `https://cdn.discordapp.com/icons/${id}/${a.guild.icon}.png?size=128` : null,
      can: a.can,
      prefix: prefix[0]?.prefix ?? process.env.PREFIX ?? ",",
      joinPing: {
        enabled: ping[0]?.enabled ?? false,
        channels: pingChannels.map((r) => ({ id: r.channel_id, name: channelName(r.channel_id) })),
      },
      honeypot: pot,
      autoroles: autoroles.map((r) => ({ id: r.role_id, type: r.type, name: roleName(r.role_id) })),
      stickies: stickies.map((s) => ({ id: s.channel_id, name: channelName(s.channel_id), content: s.content })),
      options: {
        channels: a.can.guild ? slim(a.textChannels) : [],
        honeypotChannels: a.can.guild ? potChannels : [],
        stickyChannels: slim(a.stickyChannels),
        roles: a.can.roles ? slim(assignableRoles(id, a.guild.owner_id, a.roles, a.member, a.bot)) : [],
      },
    };
  });
}

export function POST(req: Request) {
  return json(async () => {
    sameOrigin(req);
    const body = (await req.json().catch(() => null)) as Fields | null;
    const name = String(body?.action ?? "");
    if (!body || !Object.hasOwn(actions, name)) throw new HttpError(400, "Unknown action.");
    // every request re-checks access, nothing from the browser is trusted
    const access = await guildAccess(req, String(body.guild ?? ""));
    return { message: await actions[name](access, body) };
  });
}
