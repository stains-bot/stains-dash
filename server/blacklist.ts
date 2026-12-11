import { exists } from "./db.js";
import { asBot, DiscordError } from "./discord.js";
import { HttpError } from "./http.js";

/** Where blacklisted users are sent. */
export const BLACKLIST_REDIRECT = "https://discord.gg/stainsbot";

/** The dashboard is only for members of the support server who hold one of these roles. */
const SUPPORT_GUILD_ID = "1580941816952262775";
const ALLOWED_ROLES = ["1580955954550280240", "1580955888594985061", "1580955920949846062"];

export const isBlacklisted = (userId: string) =>
  exists("SELECT 1 FROM blacklisted_users WHERE user_id = $1", [userId]);

/** Throws a 403 for users on the bot's blacklist (src/api.ts redirects the browser on this message). */
export async function assertNotBlacklisted(userId: string) {
  if (await isBlacklisted(userId)) throw new HttpError(403, "You are blacklisted and can't use the dashboard.");
}

// role lookups are cached for a minute so every request doesn't hit Discord
const cache = new Map<string, { ok: boolean; at: number }>();

async function hasAllowedRole(userId: string) {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < 60_000) return hit.ok;
  let ok = false;
  try {
    const member = await asBot<{ roles: string[] }>(`/guilds/${SUPPORT_GUILD_ID}/members/${userId}`);
    ok = member.roles.some((r) => ALLOWED_ROLES.includes(r));
  } catch (e) {
    if (!(e instanceof DiscordError && e.status === 404)) throw e; // 404 = not in the support server; anything else fails closed
  }
  cache.set(userId, { ok, at: Date.now() });
  return ok;
}

/** Blacklist check plus the required support-server role. */
export async function assertDashboardAccess(userId: string) {
  await assertNotBlacklisted(userId);
  if (!(await hasAllowedRole(userId))) throw new HttpError(403, "You don't have access to the dashboard.");
}
