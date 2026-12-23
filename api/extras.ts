import { botCan, guildAccess } from "../server/access.js";
import { pool, rows } from "../server/db.js";
import { HttpError, json, sameOrigin } from "../server/http.js";
import { P } from "../server/perms.js";

type Msg = { channel_id: string; message: string };
type Row = Record<string, unknown>;
const TABLES = { welcome: "welcome_messages", goodbye: "goodbye_messages", boost: "boost_messages" } as const;
const guard = (ok: boolean) => {
  if (!ok) throw new HttpError(403, "You don't have permission for that.");
};

export function GET(req: Request) {
  return json(async () => {
    const q = new URL(req.url, process.env.BASE_URL).searchParams;
    const id = q.get("id") ?? "";
    const a = await guildAccess(req, id);
    const chan = (c: string) => a.channels.find((x) => x.id === c)?.name ?? "deleted-channel";

    switch (q.get("tab")) {
      case "welcome": {
        guard(a.can.guild);
        const [welcome, goodbye, boost] = await Promise.all(
          Object.values(TABLES).map((t) => rows<Msg>(`SELECT channel_id, message FROM ${t} WHERE guild_id = $1`, [id])),
        );
        const fmt = (l: Msg[]) => l.map((m) => ({ id: m.channel_id, name: chan(m.channel_id), message: m.message }));
        return { welcome: fmt(welcome), goodbye: fmt(goodbye), boost: fmt(boost), channels: a.textChannels.map((c) => ({ id: c.id, name: c.name })) };
      }
      case "modlog": {
        guard(a.can.guild);
        // ts is a unix timestamp in seconds, so the browser can show it in the viewer's own timezone
        const cases = await rows<Row>(
          "SELECT case_id, user_id, mod_id, action, reason, extract(epoch from created_at)::bigint AS ts " +
            "FROM mod_cases WHERE guild_id = $1 ORDER BY case_id DESC LIMIT 50", [id],
        );
        return { cases };
      }
      case "reactionroles": {
        guard(a.can.roles);
        const list = await rows<{ channel_id: string; message_id: string; emoji: string; role_id: string }>(
          "SELECT channel_id, message_id, emoji, role_id FROM reaction_roles WHERE guild_id = $1 ORDER BY message_id", [id],
        );
        return {
          items: list.map((r) => ({
            ...r, channel: chan(r.channel_id), role: a.roles.find((x) => x.id === r.role_id)?.name ?? "deleted-role",
          })),
        };
      }
      case "stats": {
        guard(a.can.guild);
        const count = async (sql: string) => (await rows<{ n: number }>(sql, [id]))[0]?.n ?? 0;
        const [casesTotal, tickets, levelled, perDay, events] = await Promise.all([
          count("SELECT count(*)::int AS n FROM mod_cases WHERE guild_id = $1"),
          count("SELECT count(*)::int AS n FROM tickets WHERE guild_id = $1 AND status = 'open'"),
          count("SELECT count(*)::int AS n FROM levels WHERE guild_id = $1"),
          // one row for each of the last 14 days, zero for quiet days, so the chart always has the same shape
          rows<Row>(
            "SELECT to_char(g.d, 'Mon FMDD') AS day, coalesce(x.n, 0)::int AS n " +
              "FROM (SELECT (current_date - s)::date AS d FROM generate_series(13, 0, -1) AS s) g " +
              "LEFT JOIN (SELECT created_at::date AS d, count(*)::int AS n FROM message_log " +
              "WHERE guild_id = $1 AND created_at >= current_date - 13 GROUP BY 1) x ON x.d = g.d ORDER BY g.d", [id],
          ),
          rows<Row>(
            "SELECT event, count(*)::int AS n FROM member_log WHERE guild_id = $1 AND created_at > now() - interval '14 days' GROUP BY event ORDER BY n DESC", [id],
          ),
        ]);
        return { cases_total: casesTotal, tickets, levelled, perDay, events };
      }
    }
    throw new HttpError(400, "Unknown tab.");
  });
}

export function POST(req: Request) {
  return json(async () => {
    sameOrigin(req);
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    // every request re-checks access, nothing from the browser is trusted
    const a = await guildAccess(req, String(b?.guild ?? ""));
    const s = (k: string) => String(b?.[k] ?? "");
    const snowflake = (k: string) => {
      if (!/^\d{1,22}$/.test(s(k))) throw new HttpError(400, "Invalid id.");
      return s(k);
    };
    const table = TABLES[s("kind") as keyof typeof TABLES];

    switch (s("action")) {
      case "saveMessage": {
        guard(a.can.guild);
        if (!table) throw new HttpError(400, "Unknown message type.");
        const message = s("message").replace(/\r\n/g, "\n").trim();
        if (!a.textChannels.some((c) => c.id === s("channel"))) throw new HttpError(400, "Pick a channel.");
        if (!message || [...message].length > 2000) throw new HttpError(400, "Message must be 1 to 2000 characters.");
        if (!botCan(a, s("channel"), P.SEND_MESSAGES | P.EMBED_LINKS)) throw new HttpError(400, "The bot needs Send Messages and Embed Links in that channel.");
        await pool.query(
          `INSERT INTO ${table} (guild_id, channel_id, message) VALUES ($1, $2, $3) ON CONFLICT (guild_id, channel_id) DO UPDATE SET message = $3`,
          [a.guildId, s("channel"), message],
        );
        return { message: "Message saved." };
      }
      case "removeMessage": {
        guard(a.can.guild);
        if (!table) throw new HttpError(400, "Unknown message type.");
        await pool.query(`DELETE FROM ${table} WHERE guild_id = $1 AND channel_id = $2`, [a.guildId, snowflake("channel")]);
        return { message: "Message removed." };
      }
      case "removeReactionRole": {
        guard(a.can.roles);
        await pool.query("DELETE FROM reaction_roles WHERE guild_id = $1 AND message_id = $2 AND emoji = $3", [
          a.guildId, snowflake("message"), s("emoji"),
        ]);
        return { message: "Reaction role removed." };
      }
    }
    throw new HttpError(400, "Unknown action.");
  });
}
