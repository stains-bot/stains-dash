import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Card } from "./Card";
import { When } from "./Extras";
import { Page } from "./Page";
import { Confirm } from "./Server";

type Opt = { id: string; name: string };
type Giveaway = { id: string; channel_id: string; channel: string; prize: string; description: string; winner_count: number; ts: string; ended: boolean; entries: number; winners: string[] };
type Filter = { kind: string; on: boolean; limit: number | null; range: [number, number, number] | null };
type Data = {
  warnings?: { case_id: string; user_id: string; mod_id: string; user: string | null; mod: string | null; reason: string; ts: string }[];
  invites?: { inviter_id: string; name: string | null; active: number; gone: number }[];
  giveaways?: Giveaway[];
  filters?: Filter[]; words?: string[]; allowed?: string[]; regex?: number; domains?: string[]; exempt?: Opt[]; channels?: Opt[]; roles?: Opt[];
};

const HEAD: Record<string, [string, string]> = {
  warnings: ["Warnings", "The 100 most recent warnings. Removing one also lowers that member's count."],
  invites: ["Invite leaderboard", "Members who brought in the most people. Fake joins don't count."],
  giveaways: ["Giveaways", "Edit running giveaways or end them early. New ones are started with the bot's command in Discord."],
  filters: ["Filters", "Messages that match are blocked before anyone sees them, using Discord's AutoMod."],
};
const FILTER_TEXT: Record<string, [string, string]> = {
  invites: ["Invites", "Links to other Discord servers"],
  links: ["Links", "Any link, apart from the domains you allow"],
  spam: ["Spam", "Messages Discord thinks are spam"],
  massmention: ["Mass mentions", "Too many mentions in one message"],
  emoji: ["Emojis", "Too many emojis in one message"],
  spoilers: ["Spoilers", "Text hidden behind a spoiler"],
};

export function Tool({ tab, guild, notify }: { tab: string; guild: string; notify: (ok: boolean, text: string) => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const load = useCallback(
    () => api<Data>(`/api/tools?id=${encodeURIComponent(guild)}&tab=${tab}`).then((x) => { setD(x); setVersion((n) => n + 1); }, (e: Error) => setError(e.message)),
    [guild, tab],
  );
  useEffect(() => { load(); }, [load]);

  async function act(action: string, fields: object = {}) {
    setBusy(true);
    try {
      const { message } = await api<{ message: string }>("/api/tools", { ...fields, action, guild });
      notify(true, message);
      await load();
    } catch (e) {
      notify(false, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const submit = (action: string, extra: object = {}) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    act(action, { ...Object.fromEntries(new FormData(e.currentTarget)), ...extra });
  };

  const [title, desc] = HEAD[tab];
  const wide = tab === "warnings";
  if (!d) return <Page icon={tab} title={title} desc={desc} wide={wide}>{error ? <Card><p className="empty">{error}</p></Card> : <div className="skel" />}</Page>;

  const running = d.giveaways?.filter((g) => !g.ended) ?? [];
  const ended = d.giveaways?.filter((g) => g.ended) ?? [];
  const jump = (g: Giveaway) => <a className="back" href={`https://discord.com/channels/${guild}/${g.channel_id}/${g.id}`} target="_blank" rel="noreferrer">#{g.channel} · jump to message</a>;

  return (
    <fieldset disabled={busy} key={version}>
      <Page icon={tab} title={title} desc={desc} wide={wide}>
        {tab === "warnings" && (
          <Card>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Case</th><th>Member</th><th>Moderator</th><th>When</th><th>Reason</th><th /></tr></thead>
                <tbody>
                  {d.warnings?.map((w) => (
                    <tr key={w.case_id}>
                      <td>#{w.case_id}</td><td className={w.user ? "" : "mono"} title={w.user_id}>{w.user ?? w.user_id}</td><td className="mono" title={w.mod_id}>{w.mod ?? w.mod_id}</td>
                      <td className="dim"><When ts={w.ts} /></td><td>{w.reason}</td>
                      <td><Confirm onConfirm={() => act("removeWarning", { case: w.case_id })} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!d.warnings?.length && <p className="empty">Nobody has any warnings.</p>}
          </Card>
        )}

        {tab === "invites" && (
          <Card>
            <ol className="ranks">
              {d.invites?.map((m, i) => (
                <li key={m.inviter_id}>
                  <span className="rank">{i + 1}</span>
                  <span className="who">{m.name ?? m.inviter_id}{m.gone > 0 && <small>{m.gone.toLocaleString()} left again</small>}</span>
                  <b>{m.active.toLocaleString()}</b>
                </li>
              ))}
            </ol>
            {!d.invites?.length && <p className="empty">Nobody has invited anyone yet. Joins only count while the invite tracker is on.</p>}
          </Card>
        )}

        {tab === "giveaways" && (
          <>
            {!running.length && <Card><p className="empty">No giveaways are running.</p></Card>}
            {running.map((g) => (
              <Card key={g.id}>
                <h2>{g.prize}</h2>
                <p className="dim">{g.entries.toLocaleString()} {g.entries === 1 ? "entry" : "entries"} · ends <When ts={g.ts} /> · {jump(g)}</p>
                <form className="fields" onSubmit={submit("saveGiveaway", { giveaway: g.id })}>
                  <label className="field">Prize<input type="text" name="prize" maxLength={256} required defaultValue={g.prize} /></label>
                  <label className="field">Winners<input type="number" name="winners" min={1} max={100} required defaultValue={g.winner_count} /></label>
                  <label className="field wide">Description<textarea name="description" maxLength={2000} defaultValue={g.description} /></label>
                  <label className="field wide">New time left (empty to keep it)<input type="text" name="time" maxLength={30} placeholder="1h30m" /></label>
                  <button className="btn">Save</button>
                  <Confirm label="End now" onConfirm={() => act("endGiveaway", { giveaway: g.id })} />
                </form>
              </Card>
            ))}
            {ended.length > 0 && (
              <Card>
                <h2>Recently ended</h2>
                <ul>
                  {ended.map((g) => (
                    <li key={g.id}><span><b>{g.prize}</b><br /><span className="dim">{g.winners.length ? `Won by ${g.winners.join(", ")}` : "No winner"} · {jump(g)}</span></span></li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}

        {tab === "filters" && (
          <>
            <Card>
              <ul>
                {d.filters?.map((f) => (
                  <li key={f.kind}>
                    <span><b>{FILTER_TEXT[f.kind][0]}</b><br /><span className="dim">{FILTER_TEXT[f.kind][1]}</span></span>
                    <form className="filter" onSubmit={(e) => { e.preventDefault(); act("setFilter", { kind: f.kind, on: true, limit: Number(new FormData(e.currentTarget).get("limit")) }); }}>
                      {f.range && f.on && (
                        <>
                          <label>Most allowed <input type="number" name="limit" min={f.range[0]} max={f.range[1]} required defaultValue={f.limit ?? f.range[2]} /></label>
                          <button className="btn btn-outline">Save</button>
                        </>
                      )}
                      <label className="toggle">
                        <input type="checkbox" checked={f.on} aria-label={FILTER_TEXT[f.kind][0]} onChange={(e) => act("setFilter", { kind: f.kind, on: e.target.checked, limit: f.range?.[2] })} /><span />
                      </label>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <h2>Words</h2>
              <p className="dim">One per line. Put * around a word to also match it inside longer words, like *word*.</p>
              <form className="fields" onSubmit={submit("saveWords")}>
                <label className="field">Blocked words<textarea name="words" rows={6} defaultValue={d.words?.join("\n")} /></label>
                <label className="field">Always allowed<textarea name="allowed" rows={6} defaultValue={d.allowed?.join("\n")} /></label>
                {Boolean(d.regex) && <p className="dim">{d.regex} regex {d.regex === 1 ? "pattern is" : "patterns are"} also active. Those are managed with the bot's command.</p>}
                <button className="btn">Save words</button>
              </form>
            </Card>
            {d.filters?.find((f) => f.kind === "links")?.on && (
              <Card>
                <h2>Allowed domains</h2>
                <p className="dim">Links to these sites get through the links filter. One per line.</p>
                <form onSubmit={submit("saveDomains")}>
                  <textarea name="domains" rows={4} aria-label="Allowed domains" defaultValue={d.domains?.join("\n")} placeholder="youtube.com" />
                  <button className="btn">Save domains</button>
                </form>
              </Card>
            )}
            <Card>
              <h2>Exempt from every filter</h2>
              <ul>{d.exempt?.map((x) => <li key={x.id}><span>{x.name}</span><Confirm onConfirm={() => act("unexempt", { target: x.id })} /></li>)}</ul>
              {!d.exempt?.length && <p className="empty">Nothing is exempt.</p>}
              <form onSubmit={submit("exempt")}>
                <select name="target" required defaultValue="" aria-label="Role or channel">
                  <option value="" disabled>Role or channel…</option>
                  <optgroup label="Roles">{d.roles?.map((r) => <option key={r.id} value={r.id}>@{r.name}</option>)}</optgroup>
                  <optgroup label="Channels">{d.channels?.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</optgroup>
                </select>
                <button className="btn">Add</button>
              </form>
            </Card>
          </>
        )}
      </Page>
    </fieldset>
  );
}
