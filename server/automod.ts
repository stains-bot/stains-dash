// The bot's filters are Discord AutoMod rules named "stains: <kind>". Everything here matches the bot's Moderation
// cog, so filters can be changed from Discord and from the dashboard interchangeably.
export const PREFIX = "stains: ";
export const FILTERS = ["invites", "links", "spam", "massmention", "emoji", "spoilers"] as const;
export type Kind = (typeof FILTERS)[number];
/** [lowest, highest, default] for the filters that take a limit. */
export const LIMITS: Partial<Record<Kind, [number, number, number]>> = { massmention: [1, 50, 5], emoji: [1, 30, 10] };

export type Meta = { keyword_filter?: string[]; regex_patterns?: string[]; allow_list?: string[]; mention_total_limit?: number };
export type Rule = { id: string; name: string; enabled: boolean; trigger_metadata: Meta; exempt_roles: string[]; exempt_channels: string[] };

const EMOJI = String.raw`(?:<a?:\w+:\d+>|[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}\x{1F1E6}-\x{1F1FF}])`;
const KEYWORD = 1;

export function trigger(kind: Kind, limit?: number): { trigger_type: number; trigger_metadata?: Meta } {
  switch (kind) {
    case "spam": return { trigger_type: 3 };
    case "massmention": return { trigger_type: 5, trigger_metadata: { mention_total_limit: limit ?? 5 } };
    case "emoji": return { trigger_type: KEYWORD, trigger_metadata: { regex_patterns: [`(?s)(?:.*?${EMOJI}){${(limit ?? 10) + 1}}`] } };
    case "spoilers": return { trigger_type: KEYWORD, trigger_metadata: { regex_patterns: [String.raw`(?s)\|\|.+?\|\|`] } };
    case "invites": return { trigger_type: KEYWORD, trigger_metadata: { keyword_filter: ["*discord.gg/*", "*discord.com/invite/*", "*discordapp.com/invite/*"] } };
    case "links": return { trigger_type: KEYWORD, trigger_metadata: { keyword_filter: ["*http://*", "*https://*"] } };
  }
}

export function limitOf(kind: Kind, rule?: Rule): number | null {
  if (!rule || !LIMITS[kind]) return null;
  if (kind === "massmention") return rule.trigger_metadata.mention_total_limit ?? null;
  const n = /\{(\d+)\}$/.exec(rule.trigger_metadata.regex_patterns?.[0] ?? "");
  return n ? Number(n[1]) - 1 : null;
}

export const newRule = (kind: string, t: { trigger_type: number; trigger_metadata?: Meta }, roles: string[], channels: string[]) => ({
  name: PREFIX + kind, event_type: 1, ...t, enabled: true, exempt_roles: roles, exempt_channels: channels,
  actions: [{ type: 1, metadata: { custom_message: "blocked by automod" } }],
});

/** "https://www.youtube.com/watch" becomes "*youtube.com*", like the bot stores allowed domains. */
export function domain(raw: string): string | null {
  try {
    const host = new URL(raw.includes("//") ? raw : `https://${raw}`).hostname.replace(/^www\./, "");
    return host.includes(".") ? `*${host}*` : null;
  } catch {
    return null;
  }
}
