import { guildAccess } from "../server/access.js";
import { domain, FILTERS, type Kind, limitOf, LIMITS, newRule, PREFIX, type Rule, trigger } from "../server/automod.js";
import { pool, rows } from "../server/db.js";
import { asBot, DiscordError } from "../server/discord.js";
import { HttpError, json, sameOrigin } from "../server/http.js";
import { resolve } from "../server/names.js";
import { has, P } from "../server/perms.js";

type Access = Awaited<ReturnType<typeof guildAccess>>;
const bad = (m: string) => new HttpError(400, m);
const guard = (ok: boolean) => {
  if (!ok) throw new HttpError(403, "You don't have permission for that.");
};

type Giveaway = {
  message_id: string; channel_id: string; host_id: string; prize: string; description: string | null; winner_count: number; ts: string; ended: boolean;
  entries: number; winners: string[]; req_role: string | null; req_messages: number | null; req_vc_seconds: number | null; req_in_vc: boolean; req_invites: number | null;
};
const GIVEAWAY =
  "message_id, channel_id, host_id, prize, description, winner_count, extract(epoch from ends_at)::bigint AS ts, ended, cardinality(entries) AS entries, " +
  "winners, req_role, req_messages, req_vc_seconds, req_in_vc, req_invites";

/** The same embed the bot shows on a running giveaway. */
function giveawayEmbed(g: Giveaway, host: string) {
  const req = [
    g.req_role && `<@&${g.req_role}>`, g.req_messages && `${g.req_messages} messages sent`,
    g.req_vc_seconds && `${Math.floor(g.req_vc_seconds / 60)} minutes in voice`, g.req_in_vc && "be in a voice channel",
    g.req_invites && `${g.req_invites} invite${g.req_invites === 1 ? "" : "s"}`,
  ].filter(Boolean).join(", ");
  const lines = [g.description, req && `Requirement: ${req}`, `Ends at: <t:${g.ts}:f> (<t:${g.ts}:R>)`, `Hosted by: ${host}`, `Winners: ${g.winner_count}`];
  return { title: g.prize, description: lines.filter(Boolean).join("\n") };
}

const mine = async (a: Access) =>
  (await asBot<Rule[]>(`/guilds/${a.guildId}/auto-moderation/rules`)).filter((r) => r.name.startsWith(PREFIX));

/** Turns Discord's refusal into something the person can act on. */
async function automod<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    if (e instanceof DiscordError && e.status === 403) throw bad("The bot needs the Manage Server permission.");
    if (e instanceof DiscordError && e.status === 400) throw bad(e.text ? `Discord said no: ${e.text}` : "Discord rejected that filter.");
    throw e;
  }
}

const lines = (v: unknown) => [...new Set(String(v ?? "").split("\n").map((x) => x.trim().toLowerCase()).filter(Boolean))];

export function GET(req: Request) {
  return json(async () => {
    const q = new URL(req.url, process.env.BASE_URL).searchParams;
    const a = await guildAccess(req, q.get("id") ?? "");
    const chan = (id: string) => a.channels.find((c) => c.id === id)?.name ?? "deleted-channel";

    switch (q.get("tab")) {
      case "warnings": {
        guard(a.can.mod);
        const list = await rows<{ case_id: string; user_id: string; mod_id: string; reason: string; ts: string }>(
          "SELECT case_id, user_id, mod_id, reason, extract(epoch from created_at)::bigint AS ts FROM mod_warnings WHERE guild_id = $1 ORDER BY case_id DESC LIMIT 100", [a.guildId],
        );
        const name = await resolve("users", list.flatMap((w) => [w.user_id, w.mod_id]));
        return { warnings: list.map((w) => ({ ...w, user: name(w.user_id), mod: name(w.mod_id) })) };
      }
      case "invites": {
        guard(a.can.guild);
        // same counting as the bot's leaderboard: fake joins and self-invites don't count
        const top = await rows<{ inviter_id: string; active: number; gone: number }>(
          "SELECT inviter_id, (count(*) FILTER (WHERE left_at IS NULL))::int AS active, count(left_at)::int AS gone FROM invite_joins " +
            "WHERE guild_id = $1 AND NOT fake AND inviter_id IS NOT NULL AND user_id <> inviter_id GROUP BY inviter_id ORDER BY active DESC, gone, inviter_id LIMIT 25", [a.guildId],
        );
        const name = await resolve("users", top.map((t) => t.inviter_id));
        return { invites: top.map((t) => ({ ...t, name: name(t.inviter_id) })) };
      }
      case "giveaways": {
        guard(a.can.giveaways);
        const list = await rows<Giveaway>(
          `(SELECT ${GIVEAWAY} FROM giveaways WHERE guild_id = $1 AND NOT ended ORDER BY ends_at LIMIT 50) UNION ALL ` +
            `(SELECT ${GIVEAWAY} FROM giveaways WHERE guild_id = $1 AND ended ORDER BY ends_at DESC LIMIT 10)`, [a.guildId],
        );
        const name = await resolve("users", list.flatMap((g) => g.winners.slice(0, 5)));
        return {
          giveaways: list.map((g) => ({
            id: g.message_id, channel_id: g.channel_id, channel: chan(g.channel_id), prize: g.prize, description: g.description ?? "",
            winner_count: g.winner_count, ts: g.ts, ended: g.ended, entries: g.entries, winners: g.winners.map((w) => name(w) ?? w),
          })),
        };
      }
      case "filters": {
        guard(a.can.filters);
        if (!has(a.botPerms, P.MANAGE_GUILD)) throw bad("The bot needs the Manage Server permission to use filters.");
        const [rules, exempt] = await Promise.all([
          automod(mine(a)), rows<{ target_id: string }>("SELECT target_id FROM filter_global_exempts WHERE guild_id = $1", [a.guildId]),
        ]);
        const rule = (kind: string) => rules.find((r) => r.name === PREFIX + kind);
        const words = rule("words")?.trigger_metadata;
        return {
          filters: FILTERS.map((kind) => ({ kind, on: Boolean(rule(kind)?.enabled), limit: limitOf(kind, rule(kind)), range: LIMITS[kind] ?? null })),
          words: words?.keyword_filter ?? [], allowed: words?.allow_list ?? [], regex: words?.regex_patterns?.length ?? 0,
          domains: (rule("links")?.trigger_metadata.allow_list ?? []).map((d) => d.replace(/^\*|\*$/g, "")),
          exempt: exempt.map(({ target_id: id }) => {
            const role = a.roles.find((r) => r.id === id);
            return { id, name: role ? `@${role.name}` : `#${chan(id)}` };
          }),
          channels: a.textChannels.map((c) => ({ id: c.id, name: c.name })),
          roles: a.roles.filter((r) => r.id !== a.guildId).map((r) => ({ id: r.id, name: r.name })),
        };
      }
    }
    throw bad("Unknown tab.");
  });
}

async function filters(a: Access, action: string, b: Record<string, unknown>) {
  guard(a.can.filters);
  const base = `/guilds/${a.guildId}/auto-moderation/rules`;
  const reason = `dashboard: ${a.session.name}`;
  const rules = await automod(mine(a));
  const rule = (kind: string) => rules.find((r) => r.name === PREFIX + kind);
  const edit = (r: Rule, body: object) => automod(asBot(`${base}/${r.id}`, { method: "PATCH", body, reason }));
  const drop = (r: Rule) => automod(asBot(`${base}/${r.id}`, { method: "DELETE", reason }));
  const exempt = async () => (await rows<{ target_id: string }>("SELECT target_id FROM filter_global_exempts WHERE guild_id = $1", [a.guildId])).map((r) => r.target_id);
  const create = async (kind: string, t: Parameters<typeof newRule>[1]) => {
    const ids = await exempt();
    const body = newRule(kind, t, ids.filter((i) => a.roles.some((r) => r.id === i)), ids.filter((i) => a.channels.some((c) => c.id === i)));
    await automod(asBot(base, { method: "POST", body, reason }));
  };

  switch (action) {
    case "setFilter": {
      const kind = FILTERS.find((k) => k === b.kind) as Kind | undefined;
      if (!kind) throw bad("Unknown filter.");
      const r = rule(kind);
      if (b.on !== true) {
        if (r) await drop(r);
        return "Filter turned off.";
      }
      const range = LIMITS[kind];
      const limit = range ? Number(b.limit) : undefined;
      if (range && (!Number.isInteger(limit) || limit! < range[0] || limit! > range[1])) throw bad(`The limit must be ${range[0]} to ${range[1]}.`);
      // an existing rule keeps its exemptions and, for links, its allowed domains
      if (r) await edit(r, range ? { enabled: true, trigger_metadata: trigger(kind, limit).trigger_metadata } : { enabled: true });
      else await create(kind, trigger(kind, limit));
      return r && range ? "Limit saved." : "Filter turned on.";
    }
    case "saveWords": {
      const words = lines(b.words);
      const allowed = lines(b.allowed);
      if (words.length > 1000 || allowed.length > 100) throw bad("You can have up to 1000 blocked words and 100 allowed words.");
      if ([...words, ...allowed].some((w) => [...w].length > 60)) throw bad("Words can be up to 60 characters.");
      const r = rule("words");
      const regex = r?.trigger_metadata.regex_patterns ?? [];
      if (!words.length && !regex.length) {
        if (allowed.length) throw bad("Add a blocked word first. Allowed words are exceptions to it.");
        if (r) await drop(r);
        return "Word filter cleared.";
      }
      const trigger_metadata = { keyword_filter: words, regex_patterns: regex, allow_list: allowed };
      if (r) await edit(r, { trigger_metadata });
      else await create("words", { trigger_type: 1, trigger_metadata });
      return "Words saved.";
    }
    case "saveDomains": {
      const r = rule("links");
      if (!r) throw bad("Turn the links filter on first.");
      const list = lines(b.domains).map((d) => {
        const clean = domain(d);
        if (!clean) throw bad(`"${d.slice(0, 60)}" isn't a valid domain.`);
        return clean;
      });
      if (list.length > 100) throw bad("You can allow up to 100 domains.");
      await edit(r, { trigger_metadata: { ...r.trigger_metadata, allow_list: [...new Set(list)] } });
      return "Allowed domains saved.";
    }
    case "exempt":
    case "unexempt": {
      const id = String(b.target ?? "");
      const add = action === "exempt";
      if (!/^\d{15,22}$/.test(id)) throw bad("Pick a role or channel.");
      const isRole = a.roles.some((r) => r.id === id && r.id !== a.guildId);
      if (add && !isRole && !a.textChannels.some((c) => c.id === id)) throw bad("Pick a role or channel.");
      const key = isRole ? "exempt_roles" : "exempt_channels";
      for (const r of rules) {
        if (r[key].includes(id) !== add) await edit(r, { [key]: add ? [...r[key], id] : r[key].filter((x) => x !== id) });
      }
      // saved last, so a refusal from Discord doesn't leave it looking done
      await pool.query(
        add ? "INSERT INTO filter_global_exempts (guild_id, target_id) SELECT $1::bigint, $2::bigint WHERE NOT EXISTS (SELECT 1 FROM filter_global_exempts WHERE guild_id = $1 AND target_id = $2)"
          : "DELETE FROM filter_global_exempts WHERE guild_id = $1 AND target_id = $2", [a.guildId, id],
      );
      return add ? "Exemption added." : "Exemption removed.";
    }
  }
  return null;
}

async function giveaways(a: Access, action: string, b: Record<string, unknown>) {
  guard(a.can.giveaways);
  const id = String(b.giveaway ?? "");
  if (!/^\d{15,22}$/.test(id)) throw bad("Invalid giveaway.");
  const over = bad("That giveaway already ended.");

  if (action === "endGiveaway") {
    // the bot looks for finished giveaways every 20 seconds, then draws and announces the winners itself
    const r = await pool.query("UPDATE giveaways SET ends_at = now() WHERE message_id = $1 AND guild_id = $2 AND NOT ended", [id, a.guildId]);
    if (!r.rowCount) throw over;
    return "Ending now. The bot picks the winners within 20 seconds.";
  }

  const prize = String(b.prize ?? "").trim();
  const description = String(b.description ?? "").replace(/\r\n/g, "\n").trim();
  const winners = Number(b.winners);
  if (!prize || [...prize].length > 256) throw bad("Prize must be 1 to 256 characters.");
  if ([...description].length > 2000) throw bad("Description can be up to 2000 characters.");
  if (!Number.isInteger(winners) || winners < 1 || winners > 100) throw bad("Winners must be 1 to 100.");
  const time = String(b.time ?? "").toLowerCase().replace(/\s/g, "");
  let seconds: number | null = null;
  if (time) {
    if (!/^(\d{1,6}[dhms])+$/.test(time)) throw bad("Time left should look like 1h30m or 2d.");
    const unit = { d: 86400, h: 3600, m: 60, s: 1 };
    seconds = [...time.matchAll(/(\d+)([dhms])/g)].reduce((sum, [, n, u]) => sum + Number(n) * unit[u as keyof typeof unit], 0);
    if (seconds < 1 || seconds > 366 * 86400) throw bad("Time left must be between 1 second and a year.");
  }
  const [g] = await rows<Giveaway>(
    `UPDATE giveaways SET prize = $3, description = $4, winner_count = $5, ends_at = coalesce(now() + make_interval(secs => $6::int), ends_at) WHERE message_id = $1 AND guild_id = $2 AND NOT ended RETURNING ${GIVEAWAY}`,
    [id, a.guildId, prize, description || null, winners, seconds],
  );
  if (!g) throw over;
  try {
    const host = await asBot<{ nick?: string | null; user: { username: string; global_name?: string | null } }>(`/guilds/${a.guildId}/members/${g.host_id}`)
      .then((m) => m.nick ?? m.user.global_name ?? m.user.username, () => g.host_id);
    await asBot(`/channels/${g.channel_id}/messages/${id}`, { method: "PATCH", body: { embeds: [giveawayEmbed(g, host)] } });
  } catch (e) {
    if (!(e instanceof DiscordError)) throw e;
    return "Giveaway saved, but its message in Discord couldn't be updated.";
  }
  return "Giveaway saved.";
}

export function POST(req: Request) {
  return json(async () => {
    sameOrigin(req);
    const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const a = await guildAccess(req, String(b.guild ?? ""));
    const action = String(b.action ?? "");
    let message: string | null = null;
    switch (action) {
      case "setFilter": case "saveWords": case "saveDomains": case "exempt": case "unexempt":
        message = await filters(a, action, b); break;
      case "endGiveaway": case "saveGiveaway":
        message = await giveaways(a, action, b); break;
      case "removeWarning": {
        guard(a.can.mod);
        const id = String(b.case ?? "");
        if (!/^\d{1,18}$/.test(id)) throw bad("Invalid case.");
        const [w] = await rows<{ user_id: string }>("SELECT user_id FROM mod_warnings WHERE guild_id = $1 AND case_id = $2", [a.guildId, id]);
        if (!w) throw bad("That warning is already gone.");
        // same rule as the bot: moderators can't wipe their own record
        if (w.user_id === a.session.userId && a.guild.owner_id !== a.session.userId) throw new HttpError(403, "You can't remove your own warnings.");
        await pool.query("DELETE FROM mod_warnings WHERE guild_id = $1 AND case_id = $2", [a.guildId, id]);
        message = `Warning #${id} removed.`;
      }
    }
    if (message === null) throw bad("Unknown action.");
    return { message };
  });
}
