import { randomBytes } from "node:crypto";
import { cookie, redirectTo } from "../../server/http.js";

export function GET() {
  const state = randomBytes(16).toString("hex");
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID!,
    redirect_uri: `${process.env.BASE_URL}/api/auth/callback`,
    response_type: "code",
    scope: "identify guilds guilds.join",
    state,
  }).toString();
  return redirectTo(url.toString(), [cookie("oauth_state", state, 600)]);
}
