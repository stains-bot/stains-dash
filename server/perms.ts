// Discord permission maths. Pure functions, no I/O.
export const P = {
  KICK_MEMBERS: 1n << 1n,
  BAN_MEMBERS: 1n << 2n,
  ADMINISTRATOR: 1n << 3n,
  MANAGE_CHANNELS: 1n << 4n,
  MANAGE_GUILD: 1n << 5n,
  VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n,
  EMBED_LINKS: 1n << 14n,
  MANAGE_ROLES: 1n << 28n,
  MANAGE_WEBHOOKS: 1n << 29n,
  MODERATE_MEMBERS: 1n << 40n,
} as const;

const ALL = (1n << 64n) - 1n;

export type Role = { id: string; name: string; position: number; permissions: string; managed: boolean };
export type Overwrite = { id: string; type: number; allow: string; deny: string };
export type Member = { user: { id: string }; roles: string[]; communication_disabled_until?: string | null };

export const has = (perms: bigint, flag: bigint) => (perms & flag) === flag;

export function guildPermissions(guildId: string, ownerId: string, roles: Role[], member: Member): bigint {
  if (member.user.id === ownerId) return ALL;
  let perms = 0n;
  for (const r of roles) if (r.id === guildId || member.roles.includes(r.id)) perms |= BigInt(r.permissions);
  return has(perms, P.ADMINISTRATOR) ? ALL : perms;
}

export function channelPermissions(base: bigint, guildId: string, member: Member, overwrites: Overwrite[]): bigint {
  if (base === ALL) return ALL;
  let perms = base;
  const apply = (deny: bigint, allow: bigint) => { perms = (perms & ~deny) | allow; };

  const everyone = overwrites.find((o) => o.id === guildId);
  if (everyone) apply(BigInt(everyone.deny), BigInt(everyone.allow));

  let deny = 0n;
  let allow = 0n;
  for (const o of overwrites) {
    if (o.type === 0 && o.id !== guildId && member.roles.includes(o.id)) {
      deny |= BigInt(o.deny);
      allow |= BigInt(o.allow);
    }
  }
  apply(deny, allow);

  const own = overwrites.find((o) => o.type === 1 && o.id === member.user.id);
  if (own) apply(BigInt(own.deny), BigInt(own.allow));
  return perms;
}

/** Same ordering as discord.py: higher position wins, on a tie the older (smaller) id wins. */
export function isAbove(a: Role, b: Role): boolean {
  if (a.position !== b.position) return a.position > b.position;
  return BigInt(a.id) < BigInt(b.id);
}

export function topRole(guildId: string, roles: Role[], member: Member): Role {
  let top = roles.find((r) => r.id === guildId)!;
  for (const r of roles) if (member.roles.includes(r.id) && isAbove(r, top)) top = r;
  return top;
}

/**
 * Roles that may be set as autoroles. Stricter than the bot command on purpose:
 * the role must be below the bot AND below the person adding it (owner excepted).
 */
export function assignableRoles(guildId: string, ownerId: string, roles: Role[], user: Member, bot: Member): Role[] {
  const botTop = topRole(guildId, roles, bot);
  const userTop = topRole(guildId, roles, user);
  return roles.filter(
    (r) => r.id !== guildId && !r.managed && isAbove(botTop, r) && (user.user.id === ownerId || isAbove(userTop, r)),
  );
}
