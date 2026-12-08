const API = "https://discord.com/api/v10";

export class DiscordError extends Error {
  constructor(public status: number) {
    super(`Discord API error ${status}`);
  }
}

async function call<T>(auth: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + path, {
      method: init.method ?? "GET",
      headers: { Authorization: auth, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    if (res.status === 429 && attempt === 0) {
      const { retry_after } = (await res.json()) as { retry_after: number };
      await new Promise((r) => setTimeout(r, Math.min(retry_after, 3) * 1000));
      continue;
    }
    if (!res.ok) throw new DiscordError(res.status);
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
}

export const asBot = <T>(path: string, init?: { method?: string; body?: unknown }) =>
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
