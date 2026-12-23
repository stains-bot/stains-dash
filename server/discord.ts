const API = "https://discord.com/api/v10";

export class DiscordError extends Error {
  /** text is Discord's own explanation, when it gave one */
  constructor(public status: number, public text = "") {
    super(`Discord API error ${status}`);
  }
}

/** Digs the readable messages out of Discord's nested error format. */
function explain(e: unknown): string {
  const found: string[] = [];
  const walk = (x: unknown, key = "") => {
    if (key === "message" && typeof x === "string") found.push(x);
    else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) walk(v, k);
  };
  walk((e as { errors?: unknown } | null)?.errors);
  if (!found.length) walk(e);
  return found.slice(0, 2).join(" ").slice(0, 300);
}

type Init = { method?: string; body?: unknown; reason?: string };

async function call<T>(auth: string, path: string, init: Init = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + path, {
      method: init.method ?? "GET",
      headers: { Authorization: auth, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.reason ? { "X-Audit-Log-Reason": encodeURIComponent(init.reason) } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    if (res.status === 429 && attempt === 0) {
      const { retry_after } = (await res.json()) as { retry_after: number };
      await new Promise((r) => setTimeout(r, Math.min(retry_after, 3) * 1000));
      continue;
    }
    if (!res.ok) throw new DiscordError(res.status, explain(await res.json().catch(() => null)));
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
}

export const asBot = <T>(path: string, init?: Init) =>
  call<T>(`Bot ${process.env.DISCORD_BOT_TOKEN}`, path, init);

export const asUser = <T>(token: string, path: string) => call<T>(`Bearer ${token}`, path);

export type PartialGuild = {
  id: string; name: string; owner?: boolean; permissions?: string;
  icon?: string | null; banner?: string | null;
};

let botCache: { at: number; ids: Set<string> } | null = null;

export async function botGuildIds(): Promise<Set<string>> {
  if (botCache && Date.now() - botCache.at < 60_000) return botCache.ids;
  const ids = new Set<string>();
  let after = "0";
  for (;;) {
    const page = await asBot<PartialGuild[]>(`/users/@me/guilds?limit=200&after=${after}`);
    page.forEach((g) => ids.add(g.id));
    if (page.length < 200) break;
    after = page[page.length - 1].id;
  }
  botCache = { at: Date.now(), ids };
  return ids;
}
