// The single gate for every page and action: who is this, and what may they do in this server?
import { redirect } from "next/navigation";
import { currentSession } from "./current";
import { exists } from "./db";
import { asBot, DiscordError } from "./discord";
import { channelPermissions, guildPermissions, has, P, type Member, type Overwrite, type Role } from "./perms";

export type Channel = { id: string; name: string; type: number; position: number; permission_overwrites?: Overwrite[] };

export async function guildAccess(guildId: string) {
  const session = await currentSession();
  if (!session) redirect("/");
  if (!/^\d{15,22}$/.test(guildId)) redirect("/");

  if (
    (await exists("SELECT 1 FROM blacklisted_users WHERE user_id = $1", [session.userId])) ||
    (await exists("SELECT 1 FROM blacklisted_guilds WHERE guild_id = $1", [guildId]))
  ) redirect("/");

  let data;
  try {
    data = await Promise.all([
      asBot<{ name: string; owner_id: string }>(`/guilds/${guildId}`),
      asBot<Role[]>(`/guilds/${guildId}/roles`),
      asBot<Member>(`/guilds/${guildId}/members/${session.userId}`),
      asBot<Member>(`/guilds/${guildId}/members/${process.env.DISCORD_CLIENT_ID}`),
      asBot<Channel[]>(`/guilds/${guildId}/channels`),
    ]);
  } catch (e) {
    // bot not in the server, or user not a member
    if (e instanceof DiscordError && (e.status === 403 || e.status === 404)) redirect("/");
    throw e;
  }
  const [guild, roles, member, bot, channels] = data;

  const timedOut = Date.parse(member.communication_disabled_until ?? "") > Date.now();
  const perms = guildPermissions(guildId, guild.owner_id, roles, member);
  const can = {
    guild: !timedOut && has(perms, P.MANAGE_GUILD),
    roles: !timedOut && has(perms, P.MANAGE_ROLES),
    messages: !timedOut && has(perms, P.MANAGE_MESSAGES),
  };
  if (!can.guild && !can.roles && !can.messages) redirect("/");

  // text and announcement channels the user can actually see
  const textChannels = channels
    .filter((c) => c.type === 0 || c.type === 5)
    .filter((c) => has(channelPermissions(perms, guildId, member, c.permission_overwrites ?? []), P.VIEW_CHANNEL))
    .sort((a, b) => a.position - b.position);

  const stickyChannels = textChannels.filter((c) =>
    has(channelPermissions(perms, guildId, member, c.permission_overwrites ?? []), P.MANAGE_MESSAGES),
  );

  return { session, guildId, guild, roles, member, bot, channels, textChannels, stickyChannels, can };
}
