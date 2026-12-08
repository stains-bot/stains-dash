import { NextRequest, NextResponse } from "next/server";
import { asUser } from "../../../../lib/discord";
import { seal, SESSION_COOKIE, SESSION_SECONDS } from "../../../../lib/session";

export async function GET(req: NextRequest) {
  const home = new URL("/", process.env.BASE_URL);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (!code || !state || state !== req.cookies.get("oauth_state")?.value) return NextResponse.redirect(home);

  const tokenRes = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID!,
      client_secret: process.env.DISCORD_CLIENT_SECRET!,
      grant_type: "authorization_code",
      code,
      redirect_uri: `${process.env.BASE_URL}/api/auth/callback`,
    }),
    cache: "no-store",
  });
  if (!tokenRes.ok) return NextResponse.redirect(home);
  const { access_token } = (await tokenRes.json()) as { access_token: string };
  const user = await asUser<{ id: string; username: string }>(access_token, "/users/@me");

  const res = NextResponse.redirect(home);
  res.cookies.delete("oauth_state");
  res.cookies.set(
    SESSION_COOKIE,
    seal({ userId: user.id, name: user.username, token: access_token, exp: Date.now() + SESSION_SECONDS * 1000 }),
    { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: SESSION_SECONDS, path: "/" },
  );
  return res;
}
