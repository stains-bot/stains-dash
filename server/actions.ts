import type { guildAccess } from "./access.js";
import { exists, pool, rows } from "./db.js";
import { asBot, DiscordError } from "./discord.js";
import { HttpError } from "./http.js";
import { assignableRoles } from "./perms.js";

// Every action re-checks access. Form values are never trusted.
const JOIN_PING_FREE = 3;
const JOIN_PING_PREMIUM = 5;

export type Fields = Record<string, unknown>;
const field = (f: Fields, name: string) => String(f[name] ?? "");

type Access = Awaited<ReturnType<typeof guildAccess>>;

/** Ends an action with an error the page shows to the user. */
function fail(message: string): never {
  throw new HttpError(400, message);
}

function need(access: Access, perm: "guild" | "roles" | "messages"): Access {
  if (!access.can[perm]) throw new HttpError(403, "You don't have permission for that.");
  return access;
}

function id(f: Fields, name: string): string {
  const value = field(f, name);
  if (!/^\d{1,22}$/.test(value)) fail("Invalid id.");
  return value;
}

async function setPrefix(a: Access, f: Fields) {
  const { guildId } = need(a, "guild");
  const prefix = field(f, "prefix");
  if ([...prefix].length > 8 || !prefix.trim()) fail("Prefix must be 1 to 8 characters and not just spaces.");
  await pool.query(
    "INSERT INTO guild_prefixes (guild_id, prefix) VALUES ($1, $2) ON CONFLICT (guild_id) DO UPDATE SET prefix = $2",
    [guildId, prefix],
  );
  return "Prefix saved.";
}

async function resetPrefix(a: Access) {
  const { guildId } = need(a, "guild");
  await pool.query("DELETE FROM guild_prefixes WHERE guild_id = $1", [guildId]);
  return "Prefix reset.";
}

async function setJoinPing(a: Access, f: Fields) {
  const { guildId } = need(a, "guild");
  const enabled = f.enabled === true;
  await pool.query(
    "INSERT INTO join_ping_config (guild_id, enabled) VALUES ($1, $2) ON CONFLICT (guild_id) DO UPDATE SET enabled = $2",
    [guildId, enabled],
  );
  return enabled ? "Join ping enabled." : "Join ping disabled.";
}

async function addJoinPingChannel(a: Access, f: Fields) {
  const { guildId, session, channels, textChannels } = need(a, "guild");
  const channel = field(f, "channel");
  if (!textChannels.some((c) => c.id === channel)) fail("Pick a channel.");
  if (!(await exists("SELECT 1 FROM join_ping_config WHERE guild_id = $1 AND enabled", [guildId])))
    fail("Enable join ping first.");

  const saved = await rows<{ channel_id: string }>("SELECT channel_id FROM join_ping_channels WHERE guild_id = $1", [guildId]);
  // deleted channels don't use up a slot
  const current = saved.filter((r) => channels.some((c) => c.id === r.channel_id));
  const premium = await exists("SELECT 1 FROM premium_users WHERE user_id = $1", [session.userId]);
  const limit = premium ? JOIN_PING_PREMIUM : JOIN_PING_FREE;
  if (current.length >= limit) fail(`You can only have ${limit} join ping channels.`);

  await pool.query("INSERT INTO join_ping_channels (guild_id, channel_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [guildId, channel]);
  return "Channel added.";
}

async function removeJoinPingChannel(a: Access, f: Fields) {
  const { guildId } = need(a, "guild");
  await pool.query("DELETE FROM join_ping_channels WHERE guild_id = $1 AND channel_id = $2", [guildId, id(f, "channel")]);
  return "Channel removed.";
}

async function saveHoneypot(a: Access, f: Fields) {
  const { guildId, textChannels } = need(a, "guild");
  const enabled = f.enabled === true;
  const channel = field(f, "channel") || null;
  if (channel && !textChannels.some((c) => c.id === channel)) fail("Pick a channel.");

  const [old] = await rows<{ channel_id: string | null }>("SELECT channel_id FROM honeypot_config WHERE guild_id = $1", [guildId]);
  if (channel && channel !== old?.channel_id && f.confirm !== true)
    fail("Tick the confirmation box to change the honeypot channel.");

  await pool.query(
    "INSERT INTO honeypot_config (guild_id, enabled, channel_id) VALUES ($1, $2, $3) " +
      "ON CONFLICT (guild_id) DO UPDATE SET enabled = $2, channel_id = $3",
    [guildId, enabled, channel],
  );
  return "Honeypot saved.";
}

async function addAutorole(a: Access, f: Fields) {
  const { guildId, guild, roles, member, bot } = need(a, "roles");
  const role = field(f, "role");
  const type = field(f, "type") === "bot" ? "bot" : "human";
  if (!assignableRoles(guildId, guild.owner_id, roles, member, bot).some((r) => r.id === role))
    fail("That role must be below both your top role and the bot's.");
  await pool.query("INSERT INTO autoroles (guild_id, role_id, type) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [guildId, role, type]);
  return "Autorole added.";
}

async function removeAutorole(a: Access, f: Fields) {
  const { guildId } = need(a, "roles");
  await pool.query("DELETE FROM autoroles WHERE guild_id = $1 AND role_id = $2 AND type = $3", [
    guildId, id(f, "role"), field(f, "type") === "bot" ? "bot" : "human",
  ]);
  return "Autorole removed.";
}

async function deleteMessage(channelId: string, messageId: string | null) {
  if (!messageId) return;
  try {
    await asBot(`/channels/${channelId}/messages/${messageId}`, { method: "DELETE" });
  } catch (e) {
    if (!(e instanceof DiscordError)) throw e; // already gone or no access: ignore, like the bot does
  }
}

async function setSticky(a: Access, f: Fields) {
  const { guildId, stickyChannels } = need(a, "messages");
  const channel = field(f, "channel");
  const content = field(f, "content").replace(/\r\n/g, "\n").trim();
  if (!stickyChannels.some((c) => c.id === channel)) fail("Pick a channel.");
  if (!content || [...content].length > 2000) fail("Sticky must be 1 to 2000 characters.");

  const [old] = await rows<{ message_id: string | null }>(
    "SELECT message_id FROM sticky_messages WHERE channel_id = $1 AND guild_id = $2", [channel, guildId],
  );

  let sent: { id: string };
  try {
    // same embed the bot uses
    sent = await asBot<{ id: string }>(`/channels/${channel}/messages`, {
      method: "POST",
      body: { embeds: [{ color: 0x4a577f, description: content, footer: { text: "sticky message" } }] },
    });
  } catch (e) {
    if (e instanceof DiscordError) fail("The bot needs Send Messages and Embed Links in that channel.");
    throw e;
  }

  await pool.query(
    "INSERT INTO sticky_messages (channel_id, guild_id, content, message_id) VALUES ($1, $2, $3, $4) " +
      "ON CONFLICT (channel_id) DO UPDATE SET content = $3, message_id = $4",
    [channel, guildId, content, sent.id],
  );
  await deleteMessage(channel, old?.message_id ?? null);
  return "Sticky saved.";
}

async function removeSticky(a: Access, f: Fields) {
  const { guildId, channels, stickyChannels } = need(a, "messages");
  const channel = id(f, "channel");
  // a channel that still exists must be one the user can moderate
  if (channels.some((c) => c.id === channel) && !stickyChannels.some((c) => c.id === channel))
    fail("You don't have permission in that channel.");
  const [old] = await rows<{ message_id: string | null }>(
    "DELETE FROM sticky_messages WHERE channel_id = $1 AND guild_id = $2 RETURNING message_id", [channel, guildId],
  );
  if (old) await deleteMessage(channel, old.message_id);
  return "Sticky removed.";
}

export const actions: Record<string, (a: Access, f: Fields) => Promise<string>> = {
  setPrefix, resetPrefix, setJoinPing, addJoinPingChannel, removeJoinPingChannel,
  saveHoneypot, addAutorole, removeAutorole, setSticky, removeSticky,
};
