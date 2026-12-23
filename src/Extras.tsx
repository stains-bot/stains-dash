import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { api } from "./api";
import { Card } from "./Card";
import { Page } from "./Page";
import { Confirm } from "./Server";

type Opt = { id: string; name: string };
type Msg = Opt & { message: string };
type Data = {
  welcome?: Msg[]; goodbye?: Msg[]; boost?: Msg[]; channels?: Opt[];
  cases?: { case_id: number; user_id: string; mod_id: string; action: string; reason: string; ts: string }[];
  items?: { channel_id: string; message_id: string; emoji: string; channel: string; role: string }[];
  cases_total?: number; tickets?: number; levelled?: number;
  perDay?: { day: string; n: number }[]; events?: { event: string; n: number }[];
};
type Notify = (ok: boolean, text: string) => void;

const HEAD: Record<string, [string, string]> = {
  welcome: ["Welcome, goodbye & boost", "Messages the bot sends when someone joins, leaves or boosts the server."],
  modlog: ["Moderation log", "The 50 most recent moderation cases."],
  reactionroles: ["Reaction roles", "Roles members get by reacting to a message."],
  stats: ["Server stats", "Activity from the last 14 days."],
};

const RELATIVE = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]];
function ago(ms: number) {
  const s = Math.round((ms - Date.now()) / 1000);
  for (const [unit, sec] of UNITS) if (Math.abs(s) >= sec) return RELATIVE.format(Math.round(s / sec), unit);
  return RELATIVE.format(s, "second");
}

/** Relative time with the full date on hover, like a Discord timestamp. */
export function When({ ts }: { ts: string }) {
  const [pos, setPos] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const ms = Number(ts) * 1000;
  const show = (e: { currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const below = r.top < 56; // no room above, so open downwards
    setPos({ x: r.left + r.width / 2, y: below ? r.bottom : r.top, below });
  };
  return (
    <time className="when" dateTime={new Date(ms).toISOString()} tabIndex={0} onMouseEnter={show} onMouseLeave={() => setPos(null)} onFocus={show} onBlur={() => setPos(null)}>
      {ago(ms)}
      {pos && <span className={`tip${pos.below ? " below" : ""}`} role="tooltip" style={{ left: pos.x, top: pos.y }}>{new Date(ms).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}</span>}
    </time>
  );
}

export function Extra({ tab, guild, notify }: { tab: string; guild: string; notify: Notify }) {
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => api<Data>(`/api/extras?id=${encodeURIComponent(guild)}&tab=${tab}`).then(setD, (e: Error) => notify(false, e.message)),
    [guild, tab, notify],
  );
  useEffect(() => { setD(null); load(); }, [tab, guild]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(action: string, fields: object = {}) {
    setBusy(true);
    try {
      const { message } = await api<{ message: string }>("/api/extras", { ...fields, action, guild });
      notify(true, message);
      await load();
    } catch (e) {
      notify(false, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const [title, desc] = HEAD[tab];
  const wide = tab === "modlog" || tab === "stats";
  if (!d) return <Page icon={tab} title={title} desc={desc} wide={wide}><div className="skel" /></Page>;

  const messages = (kind: "welcome" | "goodbye" | "boost", name: string, items: Msg[]) => {
    const save = (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      act("saveMessage", { kind, ...Object.fromEntries(new FormData(e.currentTarget)) });
    };
    return (
      <Card>
        <h2>{name}</h2>
        <ul>
          {items.map((m) => (
            <li key={m.id}>
              <span><b>#{m.name}</b><br /><span className="dim">{m.message.slice(0, 120)}{m.message.length > 120 ? "…" : ""}</span></span>
              <Confirm onConfirm={() => act("removeMessage", { kind, channel: m.id })} />
            </li>
          ))}
        </ul>
        {!items.length && <p className="empty">None set.</p>}
        <form onSubmit={save}>
          <select name="channel" required>{d.channels?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <textarea name="message" maxLength={2000} required placeholder="Message text" />
          <button className="btn">Save</button>
        </form>
      </Card>
    );
  };

  const days = d.perDay ?? [];
  const max = Math.max(1, ...days.map((p) => p.n));
  const total = days.reduce((sum, p) => sum + p.n, 0);
  const peak = days.reduce((best, p) => (p.n > best.n ? p : best), { day: "", n: 0 });
  const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
  const tile = (label: string, value: number | string, sub?: string) => (
    <div className="stat" key={label}><div className="label">{label}</div><div className="value">{value}</div>{sub && <p className="sub">{sub}</p>}</div>
  );

  return (
    <fieldset disabled={busy}>
      <Page icon={tab} title={title} desc={desc} wide={wide}>
        {tab === "welcome" && (
          <>
            {messages("welcome", "Welcome messages", d.welcome ?? [])}
            {messages("goodbye", "Goodbye messages", d.goodbye ?? [])}
            {messages("boost", "Boost messages", d.boost ?? [])}
          </>
        )}

        {tab === "modlog" && (
          <Card>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Case</th><th>Action</th><th>User</th><th>Moderator</th><th>Reason</th><th>When</th></tr></thead>
                <tbody>
                  {d.cases?.map((c) => (
                    <tr key={c.case_id}>
                      <td>#{c.case_id}</td><td><span className="badge">{c.action}</span></td>
                      <td className="mono">{c.user_id}</td><td className="mono">{c.mod_id}</td>
                      <td>{c.reason}</td><td className="dim"><When ts={c.ts} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!d.cases?.length && <p className="empty">No moderation cases yet.</p>}
          </Card>
        )}

        {tab === "reactionroles" && (
          <Card>
            <ul>
              {d.items?.map((r) => (
                <li key={`${r.message_id}-${r.emoji}`}>
                  <span>{r.emoji} → <b>@{r.role}</b><br /><a className="back" href={`https://discord.com/channels/${guild}/${r.channel_id}/${r.message_id}`} target="_blank" rel="noreferrer">#{r.channel} · jump to message</a></span>
                  <Confirm onConfirm={() => act("removeReactionRole", { message: r.message_id, emoji: r.emoji })} />
                </li>
              ))}
            </ul>
            {!d.items?.length && <p className="empty">No reaction roles yet.</p>}
            <p className="dim">New reaction roles are created with the bot's command in Discord.</p>
          </Card>
        )}

        {tab === "stats" && (
          <>
            <div className="stats">
              {tile("Mod cases", d.cases_total ?? 0)}
              {tile("Open tickets", d.tickets ?? 0)}
              {tile("Ranked members", d.levelled ?? 0, "with XP")}
              {d.events?.map((e) => tile(e.event.charAt(0).toUpperCase() + e.event.slice(1), e.n, "last 14 days"))}
            </div>
            <Card>
              <h2>Messages per day</h2>
              {total > 0 ? (
                <>
                  <p className="dim chart-sum">{total.toLocaleString()} {total === 1 ? "message" : "messages"} in 14 days · busiest day {peak.day} with {peak.n.toLocaleString()}</p>
                  <div className="bars">
                    {days.map((p, i) => {
                      const [month, num] = p.day.split(" ");
                      // the month is shown at the start of the chart and on the 1st (hidden on phones, where it would collide)
                      const showMonth = num !== undefined && (i === 0 || num === "1");
                      return (
                        <div key={p.day} className={`bar${p.n === 0 ? " zero" : ""}`} title={`${p.day}: ${plural(p.n, "message")}`}>
                          <div className="col" style={{ "--h": `${(p.n / max) * 100}%` } as CSSProperties}>
                            {p.n > 0 && <b>{p.n.toLocaleString()}</b>}
                            <i />
                          </div>
                          <span>{showMonth && <em>{month} </em>}{num ?? month}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : <p className="empty">No messages in the last 14 days.</p>}
            </Card>
          </>
        )}
      </Page>
    </fieldset>
  );
}
