import { guildAccess } from "../../../lib/access";
import { rows } from "../../../lib/db";
import { assignableRoles } from "../../../lib/perms";
import * as act from "./actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> };

export default async function Server({ params, searchParams }: Props) {
  const { id } = await params;
  const { ok, err } = await searchParams;
  const a = await guildAccess(id);

  const [prefix, ping, pingChannels, honeypot, autoroles, stickies] = await Promise.all([
    rows<{ prefix: string }>("SELECT prefix FROM guild_prefixes WHERE guild_id = $1", [id]),
    rows<{ enabled: boolean }>("SELECT enabled FROM join_ping_config WHERE guild_id = $1", [id]),
    rows<{ channel_id: string }>("SELECT channel_id FROM join_ping_channels WHERE guild_id = $1", [id]),
    rows<{ enabled: boolean; channel_id: string | null; actions: number; bans: number }>("SELECT * FROM honeypot_config WHERE guild_id = $1", [id]),
    rows<{ role_id: string; type: string }>("SELECT role_id, type FROM autoroles WHERE guild_id = $1", [id]),
    rows<{ channel_id: string; content: string }>("SELECT channel_id, content FROM sticky_messages WHERE guild_id = $1", [id]),
  ]);

  const guild = <input type="hidden" name="guild" value={id} />;
  const channelName = (c: string) => "#" + (a.channels.find((x) => x.id === c)?.name ?? "deleted-channel");
  const roleName = (r: string) => "@" + (a.roles.find((x) => x.id === r)?.name ?? "deleted-role");
  const options = (list: { id: string; name: string }[]) => list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>);
  const pingOn = ping[0]?.enabled ?? false;
  const pot = honeypot[0];
  // keep the saved channel selectable even if this user can't see it, so saving doesn't clear it
  const potChannels = [...a.textChannels];
  if (pot?.channel_id && !potChannels.some((c) => c.id === pot.channel_id)) {
    const saved = a.channels.find((c) => c.id === pot.channel_id);
    if (saved) potChannels.push(saved);
  }

  return (
    <>
      <p><a href="/">← All servers</a></p>
      <h1>{a.guild.name}</h1>
      {ok && <div className="notice ok">{ok}</div>}
      {err && <div className="notice err">{err}</div>}

      {a.can.guild && (
        <>
          <section>
            <h2>Prefix</h2>
            <form action={act.setPrefix}>
              {guild}
              <input type="text" name="prefix" maxLength={8} required defaultValue={prefix[0]?.prefix ?? process.env.PREFIX ?? ","} />
              <button>Save</button>
              <button formAction={act.resetPrefix} formNoValidate>Reset</button>
            </form>
          </section>

          <section>
            <h2>Join ping</h2>
            <p className="dim">Ghost pings new members. Currently {pingOn ? "on" : "off"}.</p>
            <form action={act.setJoinPing}>
              {guild}
              <input type="hidden" name="enabled" value={String(!pingOn)} />
              <button>{pingOn ? "Disable" : "Enable"}</button>
            </form>
            <ul>
              {pingChannels.map((r) => (
                <li key={r.channel_id}>
                  {channelName(r.channel_id)}
                  <form action={act.removeJoinPingChannel}>{guild}<input type="hidden" name="channel" value={r.channel_id} /><button>Remove</button></form>
                </li>
              ))}
            </ul>
            <form action={act.addJoinPingChannel}>
              {guild}
              <select name="channel" required>{options(a.textChannels)}</select>
              <button>Add channel</button>
            </form>
          </section>

          <section>
            <h2>Honeypot</h2>
            <p className="dim">Anyone who posts in this channel gets punished. Softbans: {pot?.actions ?? 0}, bans: {pot?.bans ?? 0}.</p>
            <form action={act.saveHoneypot} key={`${pot?.enabled}-${pot?.channel_id}`}>
              {guild}
              <label><input type="checkbox" name="enabled" defaultChecked={pot?.enabled ?? false} /> Enabled</label>
              <select name="channel" defaultValue={pot?.channel_id ?? ""}>
                <option value="">No channel</option>
                {options(potChannels)}
              </select>
              <label><input type="checkbox" name="confirm" /> I understand posting in a new honeypot channel gets members punished</label>
              <button>Save</button>
            </form>
          </section>
        </>
      )}

      {a.can.roles && (
        <section>
          <h2>Autoroles</h2>
          <ul>
            {autoroles.map((r) => (
              <li key={`${r.role_id}-${r.type}`}>
                {roleName(r.role_id)} ({r.type}s)
                <form action={act.removeAutorole}>
                  {guild}<input type="hidden" name="role" value={r.role_id} /><input type="hidden" name="type" value={r.type} />
                  <button>Remove</button>
                </form>
              </li>
            ))}
          </ul>
          <form action={act.addAutorole}>
            {guild}
            <select name="role" required>{options(assignableRoles(id, a.guild.owner_id, a.roles, a.member, a.bot))}</select>
            <select name="type"><option value="human">for humans</option><option value="bot">for bots</option></select>
            <button>Add</button>
          </form>
        </section>
      )}

      {a.can.messages && (
        <section>
          <h2>Sticky messages</h2>
          <ul>
            {stickies.map((s) => (
              <li key={s.channel_id}>
                <span>{channelName(s.channel_id)}: {s.content.slice(0, 80)}</span>
                <form action={act.removeSticky}>{guild}<input type="hidden" name="channel" value={s.channel_id} /><button>Remove</button></form>
              </li>
            ))}
          </ul>
          <form action={act.setSticky}>
            {guild}
            <select name="channel" required>{options(a.stickyChannels)}</select>
            <textarea name="content" maxLength={2000} required placeholder="Message to keep at the bottom" />
            <button>Set sticky</button>
          </form>
        </section>
      )}
    </>
  );
}
