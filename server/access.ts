// The single gate for every page and action: who is this, and what may they do in this server?
import { assertNotBlacklisted } from "./blacklist.js";
import { exists } from "./db.js";
import { asBot, DiscordError } from "./discord.js";
import { currentSession, HttpError } from "./http.js";
import { channelPermissions, guildPermissions, has, P, type Member, type Overwrite, type Role } from "./perms.js";

export type Channel = { id: string; name: string; type: number; position: number; permission_overwrites?: Overwrite[] };

export async function guildAccess(req: Request, guildId: string) {
  const session = currentSession(req);
  if (!session) throw new HttpError(401, "Log in first.");
  const denied = new HttpError(403, "You can't manage that server.");
  if (!/^\d{15,22}$/.test(guildId)) throw denied;

  await assertNotBlacklisted(session.userId);
  if (await exists("SELECT 1 FROM blacklisted_guilds WHERE guild_id = $1", [guildId])) throw denied;

  let data;
  try {
    data = await Promise.all([
      asBot<{ name: string; owner_id: string; icon: string | null; emojis?: { id: string; name: string; animated?: boolean }[] }>(`/guilds/${guildId}`),
      asBot<Role[]>(`/guilds/${guildId}/roles`),
      asBot<Member>(`/guilds/${guildId}/members/${session.userId}`),
      asBot<Member>(`/guilds/${guildId}/members/${process.env.DISCORD_CLIENT_ID}`),
      asBot<Channel[]>(`/guilds/${guildId}/channels`),
    ]);
  } catch (e) {
    // bot not in the server, or user not a member
    if (e instanceof DiscordError && (e.status === 403 || e.status === 404)) throw denied;
    throw e;
  }
  const [guild, roles, member, bot, channels] = data;

  const timedOut = Date.parse(member.communication_disabled_until ?? "") > Date.now();
  const perms = guildPermissions(guildId, guild.owner_id, roles, member);
  const botPerms = guildPermissions(guildId, guild.owner_id, roles, bot);
  const can = {
    guild: !timedOut && has(perms, P.MANAGE_GUILD),
    roles: !timedOut && has(perms, P.MANAGE_ROLES),
    messages: !timedOut && has(perms, P.MANAGE_MESSAGES),
    mod: !timedOut && has(perms, P.MODERATE_MEMBERS),
    // the same permissions the bot asks for on these commands
    filters: !timedOut && has(perms, P.MANAGE_GUILD | P.MANAGE_CHANNELS),
    giveaways: !timedOut && has(perms, P.MANAGE_CHANNELS | P.MANAGE_MESSAGES),
  };
  if (!can.guild && !can.roles && !can.messages) throw denied;

  // text and announcement channels the user can actually see
  const textChannels = channels
    .filter((c) => c.type === 0 || c.type === 5)
    .filter((c) => has(channelPermissions(perms, guildId, member, c.permission_overwrites ?? []), P.VIEW_CHANNEL))
    .sort((a, b) => a.position - b.position);

  const stickyChannels = textChannels.filter((c) =>
    has(channelPermissions(perms, guildId, member, c.permission_overwrites ?? []), P.MANAGE_MESSAGES),
  );

  return { session, guildId, guild, roles, member, bot, channels, textChannels, stickyChannels, can, perms, botPerms };
}

/** Whether the bot itself has these permissions in a channel. */
export function botCan(a: Awaited<ReturnType<typeof guildAccess>>, channelId: string, flags: bigint) {
  const c = a.channels.find((x) => x.id === channelId);
  return Boolean(c) && has(channelPermissions(a.botPerms, a.guildId, a.bot, c!.permission_overwrites ?? []), flags | P.VIEW_CHANNEL);
}
