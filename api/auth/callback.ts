import { BLACKLIST_REDIRECT, isBlacklisted } from "../../server/blacklist.js";
import { asUser } from "../../server/discord.js";
import { cookie, readCookie, redirectTo } from "../../server/http.js";
import { seal, SESSION_COOKIE, SESSION_SECONDS } from "../../server/session.js";

export async function GET(req: Request) {
  const home = `${process.env.BASE_URL}/`;
  const params = new URL(req.url, process.env.BASE_URL).searchParams;
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || state !== readCookie(req, "oauth_state")) return redirectTo(home);

  const tokenRes = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID!,
      client_secret: process.env.DISCORD_CLIENT_SECRET!,
      grant_type: "authorization_code",
      code,
      redirect_uri: `${process.env.BASE_URL}/api/auth/callback`,
    }),
  });
  if (!tokenRes.ok) return redirectTo(home);
  const { access_token } = (await tokenRes.json()) as { access_token: string };
  const user = await asUser<{ id: string; username: string }>(access_token, "/users/@me");

  // blacklisted users never get a session, they go back to the main site
  if (await isBlacklisted(user.id)) return redirectTo(BLACKLIST_REDIRECT, [cookie("oauth_state", "", 0)]);

  const session = seal({ userId: user.id, name: user.username, token: access_token, exp: Date.now() + SESSION_SECONDS * 1000 });
  return redirectTo(home, [cookie("oauth_state", "", 0), cookie(SESSION_COOKIE, session, SESSION_SECONDS)]);
}
