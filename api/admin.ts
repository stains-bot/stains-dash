import { randomInt } from "node:crypto";
import { pool, rows } from "../server/db.js";
import { asBot } from "../server/discord.js";
import { currentSession, HttpError, json, sameOrigin } from "../server/http.js";
import { isOwner } from "../server/owner.js";

type Row = Record<string, unknown>;
const bad = (m: string) => new HttpError(400, m);

// no look-alike characters (0/O, 1/I)
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const makeCode = () => `STAINS-${part()}-${part()}-${part()}`;

function gate(req: Request) {
  const s = currentSession(req);
  if (!s) throw new HttpError(401, "Log in first.");
  if (!isOwner(s.userId)) throw new HttpError(403, "This page is for the bot owner.");
  return s;
}

const names = new Map<string, string>();
/** Best-effort display names for IDs. Anything Discord can't resolve just stays an ID. */
async function resolve(kind: "users" | "guilds", ids: string[]) {
  await Promise.allSettled(
    ids.filter((i) => !names.has(`${kind}:${i}`)).slice(0, 40).map(async (i) => {
      const o = await asBot<{ username?: string; name?: string }>(`/${kind}/${i}`);
      names.set(`${kind}:${i}`, o.username ?? o.name ?? "");
    }),
  );
  return (id: string) => names.get(`${kind}:${id}`) || null;
}

const WHEN = "extract(epoch from %c)::bigint AS ts";
const when = (col: string) => WHEN.replace("%c", col);

export function GET(req: Request) {
  return json(async () => {
    gate(req);
    const section = new URL(req.url, process.env.BASE_URL).searchParams.get("section");

    switch (section) {
      case "overview": {
        const [counts] = await rows<Row>(
          "SELECT (SELECT count(*) FROM premium_users)::int AS premium, (SELECT count(*) FROM premium_codes WHERE NOT used)::int AS codes_unused, " +
            "(SELECT count(*) FROM premium_codes WHERE used)::int AS codes_used, (SELECT count(*) FROM blacklisted_users)::int AS bl_users, " +
            "(SELECT count(*) FROM blacklisted_guilds)::int AS bl_guilds, (SELECT count(*) FROM guild_whitelist)::int AS whitelisted",
        );
        const top = await rows<Row>("SELECT name, uses::text AS uses FROM command_usage ORDER BY uses DESC LIMIT 8");
        return { counts, top };
      }
      case "codes":
        return { codes: await rows<Row>("SELECT code, used FROM premium_codes ORDER BY used, code LIMIT 500") };
      case "premium": {
        const list = await rows<{ user_id: string }>("SELECT user_id FROM premium_users LIMIT 500");
        const name = await resolve("users", list.map((r) => r.user_id));
        return { users: list.map((r) => ({ ...r, name: name(r.user_id) })) };
      }
      case "blacklist": {
        const users = await rows<{ user_id: string }>(`SELECT user_id, reason, ${when("blacklisted_at")} FROM blacklisted_users ORDER BY blacklisted_at DESC LIMIT 500`);
        const guilds = await rows<{ guild_id: string }>(`SELECT guild_id, reason, ${when("blacklisted_at")} FROM blacklisted_guilds ORDER BY blacklisted_at DESC LIMIT 500`);
        const [uName, gName] = await Promise.all([resolve("users", users.map((r) => r.user_id)), resolve("guilds", guilds.map((r) => r.guild_id))]);
        return { users: users.map((r) => ({ ...r, name: uName(r.user_id) })), guilds: guilds.map((r) => ({ ...r, name: gName(r.guild_id) })) };
      }
      case "whitelist": {
        const list = await rows<{ guild_id: string }>(`SELECT guild_id, added_by, note, ${when("added_at")} FROM guild_whitelist ORDER BY added_at DESC LIMIT 500`);
        const name = await resolve("guilds", list.map((r) => r.guild_id));
        return { guilds: list.map((r) => ({ ...r, name: name(r.guild_id) })) };
      }
    }
    throw bad("Unknown section.");
  });
}

export function POST(req: Request) {
  return json(async () => {
    sameOrigin(req);
    const session = gate(req);
    const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const s = (k: string) => String(b[k] ?? "");
    const id = (k: string) => {
      if (!/^\d{15,22}$/.test(s(k).trim())) throw bad("That doesn't look like a Discord ID.");
      return s(k).trim();
    };
    const text = (k: string, max: number) => {
      const v = s(k).trim();
      if ([...v].length > max) throw bad(`Keep it under ${max} characters.`);
      return v || null;
    };

    switch (s("action")) {
      case "generateCodes": {
        const n = Number(s("count"));
        if (!Number.isInteger(n) || n < 1 || n > 50) throw bad("Generate between 1 and 50 codes at a time.");
        const codes = Array.from({ length: n }, makeCode);
        await pool.query("INSERT INTO premium_codes (code, used) SELECT c, false FROM unnest($1::text[]) AS c ON CONFLICT DO NOTHING", [codes]);
        return { message: `Generated ${n} code${n === 1 ? "" : "s"}.`, codes };
      }
      case "deleteCode": {
        if (!/^[A-Za-z0-9-]{4,64}$/.test(s("code"))) throw bad("Invalid code.");
        await pool.query("DELETE FROM premium_codes WHERE code = $1", [s("code")]);
        return { message: "Code deleted." };
      }
      case "grantPremium":
        await pool.query("INSERT INTO premium_users (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [id("user_id")]);
        return { message: "Premium granted." };
      case "revokePremium":
        await pool.query("DELETE FROM premium_users WHERE user_id = $1", [id("user_id")]);
        return { message: "Premium revoked." };
      case "blacklistUser": {
        if (id("user_id") === session.userId) throw bad("You can't blacklist yourself.");
        await pool.query("INSERT INTO blacklisted_users (user_id, reason) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET reason = EXCLUDED.reason", [id("user_id"), text("reason", 500)]);
        return { message: "User blacklisted." };
      }
      case "unblacklistUser":
        await pool.query("DELETE FROM blacklisted_users WHERE user_id = $1", [id("user_id")]);
        return { message: "User unblacklisted." };
      case "blacklistGuild":
        await pool.query("INSERT INTO blacklisted_guilds (guild_id, reason) VALUES ($1, $2) ON CONFLICT (guild_id) DO UPDATE SET reason = EXCLUDED.reason", [id("guild_id"), text("reason", 500)]);
        return { message: "Server blacklisted." };
      case "unblacklistGuild":
        await pool.query("DELETE FROM blacklisted_guilds WHERE guild_id = $1", [id("guild_id")]);
        return { message: "Server unblacklisted." };
      case "whitelistGuild":
        await pool.query("INSERT INTO guild_whitelist (guild_id, added_by, note) VALUES ($1, $2, $3) ON CONFLICT (guild_id) DO UPDATE SET note = EXCLUDED.note", [id("guild_id"), session.userId, text("note", 200)]);
        return { message: "Server whitelisted." };
      case "unwhitelistGuild":
        await pool.query("DELETE FROM guild_whitelist WHERE guild_id = $1", [id("guild_id")]);
        return { message: "Server removed from the whitelist." };
    }
    throw bad("Unknown action.");
  });
}
