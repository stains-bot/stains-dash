import { botCan, guildAccess } from "../server/access.js";
import { pool, rows } from "../server/db.js";
import { asBot, DiscordError } from "../server/discord.js";
import { HttpError, json, sameOrigin } from "../server/http.js";
import { assignableRoles, has, P } from "../server/perms.js";

type Access = Awaited<ReturnType<typeof guildAccess>>;
type T = "channel" | "role" | "emoji" | "user" | "text" | "long" | "int" | "bool" | "choice";
type Field = { name: string; label: string; type: T; req?: boolean; min?: number; max?: number; opts?: string[]; def?: string | number; lower?: boolean; word?: boolean;
  /** permissions the bot needs in the chosen channel, and how to call them */
  needs?: [bigint, string];
  /** a role that is only pinged, not given out, so it can be any role */
  ping?: boolean;
  /** the bot stores 0 for "whole server" */
  zero?: boolean;
  /** this choice adds one row for each of the other choices */
  all?: string;
};
type Spec = {
  label: string; group: string; desc: string; perm: "guild" | "roles" | "owner"; table: string;
  mode: "row" | "update" | "list"; fields: Field[]; key?: string[]; stamp?: string; clearable?: boolean;
  /** the bot keeps this in memory, so a change can wait for its next restart */
  stale?: boolean;
  /** extra SQL for the update half of a row upsert */
  onUpdate?: string;
  /** last check before saving, may adjust the values */
  prepare?: (a: Access, v: Record<string, unknown>) => void | Promise<void>;
};

// Every table and column the dashboard may touch is listed here. Nothing from the browser picks a table or column.
const ch = (name: string, label: string, req = false): Field => ({ name, label, type: "channel", req });
const ro = (name: string, label: string, req = false): Field => ({ name, label, type: "role", req });
const bo = (name: string, label: string): Field => ({ name, label, type: "bool" });
const nu = (name: string, label: string, min: number, max: number, def: number): Field => ({ name, label, type: "int", req: true, min, max, def });
const how = (name: string, label: string): Field => ({ name, label, type: "choice", req: true, opts: ["ban", "stripstaff"], def: "ban" });
const uid = (): Field => ({ name: "user_id", label: "User ID", type: "user", req: true });

/** The bot acts for them, so they need the power they're handing out. Same rule as the bot's command. */
function punishment(a: Access, v: Record<string, unknown>) {
  const [flag, name] = { timeout: [P.MODERATE_MEMBERS, "Timeout Members"], kick: [P.KICK_MEMBERS, "Kick Members"], ban: [P.BAN_MEMBERS, "Ban Members"] }[v.action as "timeout" | "kick" | "ban"] as [bigint, string];
  if (!has(a.perms, flag)) throw bad(`You need the ${name} permission for that.`);
  if (!has(a.botPerms, flag)) throw bad(`The bot needs the ${name} permission for that.`);
  if (v.action !== "timeout") { v.duration = null; return; }
  const d = String(v.duration ?? "1h").toLowerCase();
  const m = /^(\d{1,7})([smhd])$/.exec(d);
  const seconds = m ? Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[m[2] as "s" | "m" | "h" | "d"] : 0;
  if (seconds < 1 || seconds > 28 * 86400) throw bad("Timeout length should look like 30m, 12h or 7d, up to 28d.");
  v.duration = d;
}

async function reactLimit(a: Access) {
  const [{ n }] = await rows<{ n: number }>("SELECT ((SELECT count(*) FROM autoreacts WHERE guild_id = $1) + (SELECT count(*) FROM autoreact_users WHERE guild_id = $1))::int AS n", [a.guildId]);
  if (n >= 50) throw bad("You can only have 50 autoreacts.");
}

// commands the bot never lets a server turn off
const PROTECTED = ["disablecommand", "enablecommand", "disabledcommands", "help", "prefix", "setup", "setmute", "customize", "fakepermissions", "antinuke", "alias"];
function commandName(_a: Access, v: Record<string, unknown>) {
  const name = String(v.command).replace(/\s+/g, " ").replace(/^(config|utils) /, "");
  if (!/^[a-z0-9_-]+( [a-z0-9_-]+)*$/.test(name)) throw bad("Type just the command's name, without the prefix.");
  if (PROTECTED.includes(name.split(" ")[0])) throw bad(`${name} is a core command and can't be disabled.`);
  v.command = name;
}

const FEATURES: Record<string, Spec> = {
  antinuke: {
    label: "Antinuke", group: "Moderation", perm: "owner", table: "antinuke_config", mode: "row",
    desc: "Punishes members who ban, kick or delete channels and roles too fast. Server owner only.",
    fields: [bo("enabled", "Enabled"), nu("ban_threshold", "Bans before action", 1, 20, 3), how("ban_do", "On mass bans"),
      nu("kick_threshold", "Kicks before action", 1, 20, 3), how("kick_do", "On mass kicks"),
      nu("channel_threshold", "Channel deletes before action", 1, 20, 3), how("channel_do", "On mass channel deletes"),
      nu("role_threshold", "Role deletes before action", 1, 20, 3), how("role_do", "On mass role deletes"),
      how("botadd_do", "On bot added"), how("vanity_do", "On vanity change"), nu("heat_window", "Heat window (seconds)", 10, 3600, 60)],
  },
  antinuke_whitelist: { label: "Antinuke whitelist", group: "Moderation", perm: "owner", table: "antinuke_whitelist", mode: "list", key: ["user_id"], stamp: "added_by", desc: "Members the antinuke ignores. Server owner only.", fields: [uid()] },
  antinuke_admins: { label: "Antinuke admins", group: "Moderation", perm: "owner", table: "antinuke_admins", mode: "list", key: ["user_id"], stamp: "added_by", desc: "Members allowed to change antinuke settings in Discord. Server owner only.", fields: [uid()] },
  mod_settings: {
    label: "Mod settings", group: "Moderation", perm: "guild", table: "mod_settings", mode: "row", desc: "Jail, mute roles and the moderation log channel.",
    fields: [ro("jail_role_id", "Jail role"), ch("jail_channel_id", "Jail channel"), ch("log_channel_id", "Mod log channel"), ro("imute_role_id", "Image mute role"), ro("rmute_role_id", "Reaction mute role")],
  },
  levels: {
    label: "Levels", stale: true, group: "Engagement", perm: "guild", table: "level_settings", mode: "row", desc: "XP and level-up announcements.",
    fields: [bo("enabled", "Enabled"), ch("channel_id", "Level-up channel"), { name: "message", label: "Level-up message", type: "long" }],
  },
  level_rewards: { label: "Level rewards", group: "Engagement", perm: "roles", table: "level_rewards", mode: "list", key: ["level"], desc: "Roles given when a member reaches a level.", fields: [nu("level", "Level", 1, 1000, 5), ro("role_id", "Role", true)] },
  starboard: {
    label: "Starboard", stale: true, group: "Engagement", perm: "guild", table: "starboards", mode: "row", clearable: true, desc: "Reposts popular messages to a channel.",
    fields: [ch("channel_id", "Channel", true), nu("threshold", "Reactions needed", 1, 50, 3), { name: "emoji", label: "Emoji", type: "text", req: true, max: 64, def: "⭐" }],
  },
  autoresponders: {
    label: "Autoresponders", stale: true, group: "Automation", perm: "guild", table: "autoresponders", mode: "list", key: ["word"], desc: "Automatic replies to trigger words.",
    fields: [{ name: "word", label: "Trigger", type: "text", req: true, max: 100, lower: true }, { name: "response", label: "Response", type: "long", req: true }],
  },
  aliases: {
    label: "Aliases", group: "General", perm: "guild", table: "aliases", mode: "list", key: ["alias"], desc: "Custom shortcuts for commands.",
    fields: [{ name: "alias", label: "Alias", type: "text", req: true, max: 32, lower: true, word: true }, { name: "command", label: "Command", type: "text", req: true, max: 200 }],
  },
  imgonly: { label: "Image-only channels", stale: true, group: "Automation", perm: "guild", table: "imgonly_channels", mode: "list", key: ["channel_id"], desc: "Channels where only images are allowed.", fields: [ch("channel_id", "Channel", true)] },
  tickets: {
    label: "Ticket settings", group: "Automation", perm: "guild", table: "ticket_config", mode: "update", desc: "Tweak tickets. The panel itself is created with the bot's ticket setup command first.",
    fields: [ch("log_channel_id", "Log channel"), bo("transcripts", "Send transcripts"), bo("allow_multiple", "Allow multiple tickets per member"), bo("autoclose_enabled", "Auto-close inactive tickets"), nu("autoclose_minutes", "Auto-close after (minutes)", 5, 43200, 1440)],
  },
  stats_tracking: { label: "Stats tracking", stale: true, group: "General", perm: "guild", table: "server_stats_config", mode: "row", desc: "Records server activity for the stats commands.", fields: [bo("enabled", "Enabled")] },
  warn_punishments: {
    label: "Warning punishments", group: "Moderation", perm: "guild", table: "warn_punishments", mode: "list", key: ["warns"], prepare: punishment,
    desc: "What happens when a member reaches a number of warnings. Durations look like 30m, 12h or 7d and only apply to timeouts.",
    fields: [nu("warns", "Warnings", 1, 50, 3), { name: "action", label: "Punishment", type: "choice", req: true, opts: ["timeout", "kick", "ban"], def: "timeout" }, { name: "duration", label: "Timeout length", type: "text", max: 10, def: "1h" }],
  },
  logging: {
    label: "Log channels", stale: true, group: "Moderation", perm: "guild", table: "log_channels", mode: "list", key: ["channel_id", "event"], desc: "Where the bot logs what happens in your server.",
    fields: [{ ...ch("channel_id", "Channel", true), needs: [P.SEND_MESSAGES | P.EMBED_LINKS | P.MANAGE_WEBHOOKS, "Send Messages, Embed Links and Manage Webhooks"] },
      { name: "event", label: "Event", type: "choice", req: true, all: "everything", def: "everything", opts: ["everything", "messages", "members", "roles", "channels", "invites", "emojis", "voice"] }],
  },
  log_ignores: { label: "Ignored in logs", stale: true, group: "Moderation", perm: "guild", table: "log_ignores", mode: "list", key: ["target_id"], desc: "Members and channels the logs skip.", fields: [{ name: "target_id", label: "Member or channel ID", type: "user", req: true }] },
  autoreacts: {
    label: "Autoreacts", stale: true, group: "Automation", perm: "guild", table: "autoreacts", mode: "list", key: ["word", "emoji"], prepare: reactLimit, desc: "Reacts to messages that contain a word. For a server emoji, type its name like :pepe:",
    fields: [{ name: "word", label: "Trigger", type: "text", req: true, max: 100, lower: true }, { name: "emoji", label: "Emoji", type: "emoji", req: true }],
  },
  autoreact_users: { label: "Member autoreacts", stale: true, group: "Automation", perm: "guild", table: "autoreact_users", mode: "list", key: ["user_id", "emoji"], prepare: reactLimit, desc: "Reacts to every message from a member.", fields: [uid(), { name: "emoji", label: "Emoji", type: "emoji", req: true }] },
  disabled_commands: {
    label: "Disabled commands", stale: true, group: "General", perm: "guild", table: "disabled_commands", mode: "list", key: ["command", "channel_id"], prepare: commandName,
    desc: "Commands nobody can use, in one channel or the whole server. Use the full name from the commands page, not a shortcut.",
    fields: [{ name: "command", label: "Command", type: "text", req: true, max: 60, lower: true }, { ...ch("channel_id", "Channel (empty for the whole server)"), zero: true }],
  },
  counting: {
    label: "Counting", group: "Engagement", perm: "guild", table: "counting_config", mode: "row", clearable: true, desc: "A channel where members count up together. Moving it to another channel starts again at 1.",
    fields: [ch("channel_id", "Channel", true)],
    onUpdate: "current_count = CASE WHEN counting_config.channel_id = EXCLUDED.channel_id THEN counting_config.current_count ELSE 0 END, last_user_id = CASE WHEN counting_config.channel_id = EXCLUDED.channel_id THEN counting_config.last_user_id END",
  },
  bump: {
    label: "Bump reminders", group: "Engagement", perm: "guild", table: "bump_reminders", mode: "row", clearable: true, desc: "Reminds your server two hours after every Disboard bump. {role} in the message pings the role.",
    fields: [{ ...ch("channel_id", "Channel", true), needs: [P.SEND_MESSAGES, "Send Messages"] }, { ...ro("role_id", "Role to ping"), ping: true }, { name: "message", label: "Message (empty for the default)", type: "long", max: 500 }],
  },
  invite_tracker: {
    label: "Invite tracker", stale: true, group: "Engagement", perm: "guild", table: "invite_tracker_config", mode: "row", desc: "Counts who invited each new member. Accounts newer than the minimum age don't count.",
    fields: [bo("enabled", "Enabled"), { ...ch("channel_id", "Log channel"), needs: [P.SEND_MESSAGES, "Send Messages"] }, nu("min_age_days", "Minimum account age (days, 0 for off)", 0, 365, 7)],
    prepare: (a, v) => { if (v.enabled && !has(a.botPerms, P.MANAGE_GUILD)) throw bad("The bot needs the Manage Server permission to see invites."); },
  },
  invite_rewards: { label: "Invite rewards", group: "Engagement", perm: "roles", table: "invite_rewards", mode: "list", key: ["invites"], desc: "Roles given for inviting people. Members who already have enough invites get theirs the next time their count changes.", fields: [nu("invites", "Invites", 1, 100000, 5), ro("role_id", "Role", true)] },
};

const spec = (id: string) => (Object.prototype.hasOwnProperty.call(FEATURES, id) ? FEATURES[id] : undefined);
const allowed = (a: Access, s: Spec) => (s.perm === "owner" ? a.guild.owner_id === a.session.userId : a.can[s.perm]);
const bad = (m: string) => new HttpError(400, m);

/** Roles this person may have the bot give out: below both their own top role and the bot's, as with autoroles. */
const grantable = (a: Access) => new Set(assignableRoles(a.guildId, a.guild.owner_id, a.roles, a.member, a.bot).map((r) => r.id));

/** `saved` is the value already stored, so a form can be saved without touching a role set by someone higher up. */
function clean(f: Field, raw: unknown, a: Access, saved?: unknown): unknown {
  const s = typeof raw === "string" ? raw.trim() : raw;
  if (f.type === "bool") return s === true || s === "true";
  if (f.zero && (!s || s === "0")) return "0";
  if (s === undefined || s === null || s === "") {
    if (f.req) throw bad(`${f.label} is required.`);
    return null;
  }
  switch (f.type) {
    case "channel":
      if (!a.textChannels.some((c) => c.id === s)) throw bad(`Pick a valid channel for ${f.label}.`);
      if (f.needs && !botCan(a, String(s), f.needs[0])) throw bad(`The bot needs ${f.needs[1]} in that channel.`);
      return s;
    case "emoji": {
      const t = String(s);
      const named = /^:?(\w{2,32}):?$/.exec(t)?.[1] ?? /^<a?:\w+:(\d+)>$/.exec(t)?.[1];
      const own = named && a.guild.emojis?.find((e) => e.id === named || e.name === named);
      if (own) return `<${own.animated ? "a" : ""}:${own.name}:${own.id}>`;
      if (named || t.length > 8 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(t)) throw bad("Use a normal emoji, or the name of one from this server like :pepe:");
      return t;
    }
    case "role": if (f.ping) { if (!a.roles.some((r) => r.id === s && r.id !== a.guildId)) throw bad("Pick a valid role."); return s; }
      if (s !== saved && !grantable(a).has(String(s))) throw bad(`${f.label} must be below both your top role and the bot's.`); return s;
    case "user": if (!/^\d{15,22}$/.test(String(s))) throw bad(`${f.label} must be a Discord ID.`); return String(s);
    case "int": {
      const n = Number(s);
      if (!Number.isInteger(n) || n < (f.min ?? 0) || n > (f.max ?? 1e9)) throw bad(`${f.label} must be ${f.min} to ${f.max}.`);
      return n;
    }
    case "choice": if (!f.opts?.includes(String(s))) throw bad(`Invalid value for ${f.label}.`); return s;
    default: {
      const t = String(s);
      if ([...t].length > (f.max ?? (f.type === "long" ? 2000 : 200))) throw bad(`${f.label} is too long.`);
      return t;
    }
  }
}

/** Runs the feature's own last check on the cleaned values. */
async function ready(s: Spec, a: Access, v: unknown[]) {
  const named = Object.fromEntries(s.fields.map((f, i) => [f.name, v[i]]));
  await s.prepare?.(a, named);
  return s.fields.map((f) => named[f.name]);
}

export function GET(req: Request) {
  return json(async () => {
    const q = new URL(req.url, process.env.BASE_URL).searchParams;
    const a = await guildAccess(req, q.get("id") ?? "");
    const fid = q.get("f");
    if (!fid) {
      return { features: Object.entries(FEATURES).filter(([, s]) => allowed(a, s)).map(([id, s]) => ({ id, label: s.label, group: s.group })) };
    }
    const s = spec(fid);
    if (!s || !allowed(a, s)) throw new HttpError(403, "You don't have permission for that.");
    const data = await rows<Record<string, unknown>>(`SELECT ${s.fields.map((f) => f.name).join(", ")} FROM ${s.table} WHERE guild_id = $1 LIMIT 200`, [a.guildId]);
    const ok = grantable(a);
    return {
      label: s.label, desc: s.desc, mode: s.mode, fields: s.fields.map(({ needs: _, ...f }) => f), clearable: s.clearable ?? false, stale: s.stale ?? false,
      row: s.mode === "list" ? null : (data[0] ?? null), items: s.mode === "list" ? data : [],
      options: {
        // channels that are saved but can't be picked (hidden, or a forum) are only sent for their name
        channels: a.channels.filter((c) => a.textChannels.includes(c) || data.some((d) => Object.values(d).includes(c.id))).map((c) => ({ id: c.id, name: c.name, ok: a.textChannels.includes(c) })),
        roles: a.roles.filter((r) => r.id !== a.guildId).map((r) => ({ id: r.id, name: r.name, ok: ok.has(r.id) })),
      },
    };
  });
}

/**
 * The bot's own honeypot message (HoneypotView in the bot's Configuration cog), as a Components V2 payload.
 * The button keeps the bot's persistent custom_id, so the bot answers clicks on it and refreshes its
 * "Actions: N" label exactly as it does on a message it posted itself.
 */
const HONEYPOT_BUTTON_ID = "e29fe88cadd4459ab0b62d3b3081a308";
const IS_COMPONENTS_V2 = 1 << 15;
const honeypotMessage = (actions: number) => ({
  flags: IS_COMPONENTS_V2,
  components: [
    {
      type: 17, // container
      components: [
        { type: 10, content: "## DO NOT SEND MESSAGES IN THIS CHANNEL" }, // text display
        { type: 10, content: "This channel is used to catch spam bots. Any messages sent here will result in **a softban**." },
        { type: 1, components: [{ type: 2, style: 2, label: `Actions: ${actions}`, custom_id: HONEYPOT_BUTTON_ID }] }, // action row with the button
      ],
    },
  ],
});

export function POST(req: Request) {
  return json(async () => {
    sameOrigin(req);
    const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const a = await guildAccess(req, String(b.guild ?? ""));
    const action = String(b.action ?? "");

    if (action === "createHoneypot") {
      if (!a.can.guild) throw new HttpError(403, "You don't have permission for that.");
      let channel: { id: string };
      try {
        channel = await asBot<{ id: string }>(`/guilds/${a.guildId}/channels`, {
          method: "POST",
          body: { name: "honeypot", type: 0, topic: "Do not send messages here. Anyone who does is punished automatically.", permission_overwrites: [{ id: a.guildId, type: 0, allow: "3072" }] },
        });
      } catch (e) {
        if (e instanceof DiscordError && e.status === 403) throw bad("The bot needs the Manage Channels permission.");
        throw e;
      }
      // like the bot's own setup command, the button shows every punishment so far (softbans + bans)
      const [counts] = await rows<{ actions: number; bans: number }>("SELECT actions, bans FROM honeypot_config WHERE guild_id = $1", [a.guildId]);
      await pool.query(
        "INSERT INTO honeypot_config (guild_id, enabled, channel_id) VALUES ($1, true, $2) ON CONFLICT (guild_id) DO UPDATE SET enabled = true, channel_id = $2",
        [a.guildId, channel.id],
      );
      try {
        await asBot(`/channels/${channel.id}/messages`, { method: "POST", body: honeypotMessage((counts?.actions ?? 0) + (counts?.bans ?? 0)) });
      } catch {
        return { message: "Honeypot channel created and enabled, but the bot couldn't post its message there." };
      }
      return { message: "Honeypot channel created and enabled." };
    }

    const s = spec(String(b.f ?? ""));
    if (!s || !allowed(a, s)) throw new HttpError(403, "You don't have permission for that.");
    // kept apart from the request itself, because a setting can also be called "action"
    const values = (b.values && typeof b.values === "object" ? b.values : {}) as Record<string, unknown>;
    const key = s.key ?? [];
    const cols = s.fields.map((f) => f.name);
    const ph = (n: number, from = 2) => Array.from({ length: n }, (_, i) => `$${i + from}`).join(", ");

    switch (action) {
      case "saveRow": {
        if (s.mode === "list") break;
        const [saved] = await rows<Record<string, unknown>>(`SELECT ${cols.join(", ")} FROM ${s.table} WHERE guild_id = $1`, [a.guildId]);
        const v = await ready(s, a, s.fields.map((f) => clean(f, values[f.name], a, saved?.[f.name])));
        if (s.mode === "update") {
          const r = await pool.query(`UPDATE ${s.table} SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")} WHERE guild_id = $1`, [a.guildId, ...v]);
          if (!r.rowCount) throw new HttpError(409, "Set this up with the bot in Discord first, then edit it here.");
        } else {
          await pool.query(
            `INSERT INTO ${s.table} (guild_id, ${cols.join(", ")}) VALUES ($1, ${ph(cols.length)}) ON CONFLICT (guild_id) DO UPDATE SET ${[...cols.map((c) => `${c} = EXCLUDED.${c}`), ...(s.onUpdate ? [s.onUpdate] : [])].join(", ")}`,
            [a.guildId, ...v],
          );
        }
        return { message: `${s.label} saved.` };
      }
      case "clearRow": {
        if (!s.clearable) break;
        await pool.query(`DELETE FROM ${s.table} WHERE guild_id = $1`, [a.guildId]);
        return { message: `${s.label} removed.` };
      }
      case "addItem": {
        if (s.mode !== "list") break;
        const v = await ready(s, a, s.fields.map((f) => {
          const value = clean(f, values[f.name], a);
          if (f.word && /\s/.test(String(value))) throw bad(`${f.label} must be one word.`);
          return f.lower ? String(value).toLowerCase() : value; // the bot matches these in lowercase
        }));
        const all = s.stamp ? [...cols, s.stamp] : cols;
        const rest = cols.filter((c) => !key.includes(c));
        const many = s.fields.findIndex((f) => f.all && f.all === v[s.fields.indexOf(f)]);
        const sets = many < 0 ? [v] : s.fields[many].opts!.filter((o) => o !== s.fields[many].all).map((o) => v.map((x, i) => (i === many ? o : x)));
        for (const set of sets) await pool.query(
          `INSERT INTO ${s.table} (guild_id, ${all.join(", ")}) VALUES ($1, ${ph(all.length)}) ON CONFLICT ` +
            (rest.length ? `(guild_id, ${key.join(", ")}) DO UPDATE SET ${rest.map((c) => `${c} = EXCLUDED.${c}`).join(", ")}` : "DO NOTHING"),
          [a.guildId, ...set, ...(s.stamp ? [a.session.userId] : [])],
        );
        return { message: "Added." };
      }
      case "removeItem": {
        if (s.mode !== "list") break;
        // deleted channels and roles must stay removable, so keys only need to look like IDs
        const kf = s.fields.filter((f) => key.includes(f.name));
        const kv = kf.map((f) => clean({ ...f, req: true, type: ["channel", "role"].includes(f.type) ? "user" : f.type === "emoji" ? "text" : f.type }, values[f.name], a));
        await pool.query(`DELETE FROM ${s.table} WHERE guild_id = $1 AND ${kf.map((f, i) => `${f.name} = $${i + 2}`).join(" AND ")}`, [a.guildId, ...kv]);
        return { message: "Removed." };
      }
    }
    throw new HttpError(400, "Unknown action.");
  });
}
