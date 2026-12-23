import { SESSION_COOKIE, unseal } from "./session.js";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
}

export function cookie(name: string, value: string, maxAge: number): string {
  const secure = process.env.BASE_URL?.startsWith("https:") ? "; Secure" : "";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function currentSession(req: Request) {
  const value = readCookie(req, SESSION_COOKIE);
  return value ? unseal(value) : null;
}

/** Blocks cross-site requests: browsers always send Origin on POST. */
export function sameOrigin(req: Request) {
  if (req.headers.get("origin") !== new URL(process.env.BASE_URL!).origin) throw new HttpError(403, "Bad origin.");
}

export function redirectTo(location: string, cookies: string[] = [], status = 302): Response {
  const headers = new Headers({ Location: location });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status, headers });
}

export async function json(work: () => Promise<unknown>): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await work(), { headers });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status, headers });
    console.error(e);
    // Postgres: 42501 = no permission on the table, 42P01 = the table doesn't exist
    const code = (e as { code?: string } | null)?.code;
    const setup = code === "42501" ? "The dashboard isn't allowed to use this part of the database yet. The bot owner needs to run grants.sql."
      : code === "42P01" ? "The bot hasn't set this feature up yet. The bot owner needs to update and restart the bot, then run grants.sql." : "";
    if (setup) return Response.json({ error: setup }, { status: 503, headers });
    return Response.json({ error: "Something went wrong." }, { status: 500, headers });
  }
}
