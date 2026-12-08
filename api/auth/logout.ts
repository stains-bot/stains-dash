import { cookie, redirectTo, sameOrigin } from "../../server/http.js";
import { SESSION_COOKIE } from "../../server/session.js";

export function POST(req: Request) {
  try {
    sameOrigin(req);
  } catch {
    return new Response(null, { status: 403 });
  }
  return redirectTo(`${process.env.BASE_URL}/`, [cookie(SESSION_COOKIE, "", 0)], 303);
}
