import { asBot } from "./discord.js";

const names = new Map<string, string>();

/** Best-effort display names for IDs. Anything Discord can't resolve just stays an ID. */
export async function resolve(kind: "users" | "guilds", ids: string[]) {
  await Promise.allSettled(
    [...new Set(ids)].filter((i) => !names.has(`${kind}:${i}`)).slice(0, 40).map(async (i) => {
      const o = await asBot<{ username?: string; name?: string }>(`/${kind}/${i}`);
      names.set(`${kind}:${i}`, o.username ?? o.name ?? "");
    }),
  );
  return (id: string) => names.get(`${kind}:${id}`) || null;
}
