import { exists } from "./db.js";
import { HttpError } from "./http.js";

export const isBlacklisted = (userId: string) =>
  exists("SELECT 1 FROM blacklisted_users WHERE user_id = $1", [userId]);

/** Throws a 403 for users on the bot's blacklist. */
export async function assertNotBlacklisted(userId: string) {
  if (await isBlacklisted(userId)) throw new HttpError(403, "You are blacklisted and can't use the dashboard.");
}
