"use server";
import { redirect } from "next/navigation";
import { guildAccess } from "../../../lib/access";
import { exists, pool, rows } from "../../../lib/db";
import { asBot, DiscordError } from "../../../lib/discord";
import { assignableRoles } from "../../../lib/perms";

// Every action re-checks access. Form values are never trusted.
const JOIN_PING_FREE = 3;
const JOIN_PING_PREMIUM = 5;

const field = (f: FormData, name: string) => String(f.get(name) ?? "");

function done(guildId: string, kind: "ok" | "err", message: string): never {
  redirect(`/g/${guildId}?${kind}=${encodeURIComponent(message)}`);
}

async function need(f: FormData, perm: "guild" | "roles" | "messages") {
  const access = await guildAccess(field(f, "guild"));
  if (!access.can[perm]) done(access.guildId, "err", "You don't have permission for that.");
  return access;
}

export async function setPrefix(f: FormData) {
  const { guildId } = await need(f, "guild");
  const prefix = field(f, "prefix");
  if ([...prefix].length > 8 || !prefix.trim()) done(guildId, "err", "Prefix must be 1 to 8 characters and not just spaces.");
  await pool.query(
    "INSERT INTO guild_prefixes (guild_id, prefix) VALUES ($1, $2) ON CONFLICT (guild_id) DO UPDATE SET prefix = $2",
    [guildId, prefix],
  );
  done(guildId, "ok", "Prefix saved.");
}

export async function resetPrefix(f: FormData) {
  const { guildId } = await need(f, "guild");
  await pool.query("DELETE FROM guild_prefixes WHERE guild_id = $1", [guildId]);
  done(guildId, "ok", "Prefix reset.");
}

export async function setJoinPing(f: FormData) {
  const { guildId } = await need(f, "guild");
  const enabled = field(f, "enabled") === "true";
  await pool.query(
    "INSERT INTO join_ping_config (guild_id, enabled) VALUES ($1, $2) ON CONFLICT (guild_id) DO UPDATE SET enabled = $2",
    [guildId, enabled],
  );
  done(guildId, "ok", enabled ? "Join ping enabled." : "Join ping disabled.");
}

export async function addJoinPingChannel(f: FormData) {
  const { guildId, session, channels, textChannels } = await need(f, "guild");
  const channel = field(f, "channel");
  if (!textChannels.some((c) => c.id === channel)) done(guildId, "err", "Pick a channel.");
  if (!(await exists("SELECT 1 FROM join_ping_config WHERE guild_id = $1 AND enabled", [guildId])))
    done(guildId, "err", "Enable join ping first.");

  const saved = await rows<{ channel_id: string }>("SELECT channel_id FROM join_ping_channels WHERE guild_id = $1", [guildId]);
  // deleted channels don't use up a slot
  const current = saved.filter((r) => channels.some((c) => c.id === r.channel_id));
  const premium = await exists("SELECT 1 FROM premium_users WHERE user_id = $1", [session.userId]);
  const limit = premium ? JOIN_PING_PREMIUM : JOIN_PING_FREE;
  if (current.length >= limit) done(guildId, "err", `You can only have ${limit} join ping channels.`);

  await pool.query("INSERT INTO join_ping_channels (guild_id, channel_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [guildId, channel]);
  done(guildId, "ok", "Channel added.");
}

export async function removeJoinPingChannel(f: FormData) {
  const { guildId } = await need(f, "guild");
  await pool.query("DELETE FROM join_ping_channels WHERE guild_id = $1 AND channel_id = $2", [guildId, BigInt(field(f, "channel")).toString()]);
  done(guildId, "ok", "Channel removed.");
}

export async function saveHoneypot(f: FormData) {
  const { guildId, textChannels } = await need(f, "guild");
  const enabled = field(f, "enabled") === "on";
  const channel = field(f, "channel") || null;
  if (channel && !textChannels.some((c) => c.id === channel)) done(guildId, "err", "Pick a channel.");

  const [old] = await rows<{ channel_id: string | null }>("SELECT channel_id FROM honeypot_config WHERE guild_id = $1", [guildId]);
  if (channel && channel !== old?.channel_id && field(f, "confirm") !== "on")
    done(guildId, "err", "Tick the confirmation box to change the honeypot channel.");

  await pool.query(
    "INSERT INTO honeypot_config (guild_id, enabled, channel_id) VALUES ($1, $2, $3) " +
      "ON CONFLICT (guild_id) DO UPDATE SET enabled = $2, channel_id = $3",
    [guildId, enabled, channel],
  );
  done(guildId, "ok", "Honeypot saved.");
}

export async function addAutorole(f: FormData) {
  const { guildId, guild, roles, member, bot } = await need(f, "roles");
  const role = field(f, "role");
  const type = field(f, "type") === "bot" ? "bot" : "human";
  if (!assignableRoles(guildId, guild.owner_id, roles, member, bot).some((r) => r.id === role))
    done(guildId, "err", "That role must be below both your top role and the bot's.");
  await pool.query("INSERT INTO autoroles (guild_id, role_id, type) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [guildId, role, type]);
  done(guildId, "ok", "Autorole added.");
}

export async function removeAutorole(f: FormData) {
  const { guildId } = await need(f, "roles");
  await pool.query("DELETE FROM autoroles WHERE guild_id = $1 AND role_id = $2 AND type = $3", [
    guildId, BigInt(field(f, "role")).toString(), field(f, "type") === "bot" ? "bot" : "human",
  ]);
  done(guildId, "ok", "Autorole removed.");
}

async function deleteMessage(channelId: string, messageId: string | null) {
  if (!messageId) return;
  try {
    await asBot(`/channels/${channelId}/messages/${messageId}`, { method: "DELETE" });
  } catch (e) {
    if (!(e instanceof DiscordError)) throw e; // already gone or no access: ignore, like the bot does
  }
}

export async function setSticky(f: FormData) {
  const { guildId, stickyChannels } = await need(f, "messages");
  const channel = field(f, "channel");
  const content = field(f, "content").replace(/\r\n/g, "\n").trim();
  if (!stickyChannels.some((c) => c.id === channel)) done(guildId, "err", "Pick a channel.");
  if (!content || [...content].length > 2000) done(guildId, "err", "Sticky must be 1 to 2000 characters.");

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
    if (e instanceof DiscordError) done(guildId, "err", "The bot needs Send Messages and Embed Links in that channel.");
    throw e;
  }

  await pool.query(
    "INSERT INTO sticky_messages (channel_id, guild_id, content, message_id) VALUES ($1, $2, $3, $4) " +
      "ON CONFLICT (channel_id) DO UPDATE SET content = $3, message_id = $4",
    [channel, guildId, content, sent.id],
  );
  await deleteMessage(channel, old?.message_id ?? null);
  done(guildId, "ok", "Sticky saved.");
}

export async function removeSticky(f: FormData) {
  const { guildId, channels, stickyChannels } = await need(f, "messages");
  const channel = BigInt(field(f, "channel")).toString();
  // a channel that still exists must be one the user can moderate
  if (channels.some((c) => c.id === channel) && !stickyChannels.some((c) => c.id === channel))
    done(guildId, "err", "You don't have permission in that channel.");
  const [old] = await rows<{ message_id: string | null }>(
    "DELETE FROM sticky_messages WHERE channel_id = $1 AND guild_id = $2 RETURNING message_id", [channel, guildId],
  );
  if (old) await deleteMessage(channel, old.message_id);
  done(guildId, "ok", "Sticky removed.");
}
