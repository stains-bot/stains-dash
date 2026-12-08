import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Card } from "./Card";
import "./sidebar.css";

type Item = { id: string; name: string };
type Data = {
  name: string;
  can: { guild: boolean; roles: boolean; messages: boolean };
  prefix: string;
  joinPing: { enabled: boolean; channels: Item[] };
  honeypot: { enabled: boolean; channel_id: string | null; actions: number; bans: number };
  autoroles: (Item & { type: string })[];
  stickies: (Item & { content: string })[];
  options: { channels: Item[]; honeypotChannels: Item[]; stickyChannels: Item[]; roles: Item[] };
};

type Stat = { tab: string; label: string; value: string; sub?: string };

const options = (list: Item[]) => list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Turns a submitted form into { name: value }, with checkboxes as true/false. */
function values(form: HTMLFormElement) {
  const out: Record<string, string | boolean> = {};
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (el.name) out[el.name] = el.type === "checkbox" ? el.checked : el.value;
  }
  return out;
}

export function Server({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState(() => location.hash.slice(1));

  // the selected tab lives in the URL hash, so it survives a refresh and can be linked
  useEffect(() => {
    const onHash = () => setTab(location.hash.slice(1));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const load = useCallback(async () => {
    setData(await api<Data>(`/api/guild?id=${encodeURIComponent(id)}`));
    setVersion((v) => v + 1); // reset form fields to the saved values
  }, [id]);

  useEffect(() => {
    load().catch((e: Error) => setNotice({ ok: false, text: e.message }));
  }, [load]);

  async function run(action: string, fields: object = {}) {
    setBusy(true);
    try {
      const { message } = await api<{ message: string }>("/api/guild", { ...fields, action, guild: id });
      setNotice({ ok: true, text: message });
      await load();
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const submit = (action: string) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(action, values(e.currentTarget));
  };

  const back = <p><a className="back" href="/">← All servers</a></p>;
  const banner = notice && <div className={`notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>;
  if (!data) return <>{back}{banner ?? <p className="dim">Loading…</p>}</>;

  // only list the tabs this person is allowed to use
  const tabs = [
    { id: "overview", label: "Overview", show: true },
    { id: "prefix", label: "Prefix", show: data.can.guild },
    { id: "joinping", label: "Join ping", show: data.can.guild },
    { id: "honeypot", label: "Honeypot", show: data.can.guild },
    { id: "autoroles", label: "Autoroles", show: data.can.roles },
    { id: "stickies", label: "Sticky messages", show: data.can.messages },
  ].filter((t) => t.show);
  const active = tabs.find((t) => t.id === tab)?.id ?? "overview";

  const humans = data.autoroles.filter((r) => r.type === "human").length;
  const stats = [
    data.can.guild && { tab: "prefix", label: "Prefix", value: data.prefix },
    data.can.guild && {
      tab: "joinping", label: "Join ping", value: data.joinPing.enabled ? "On" : "Off",
      sub: plural(data.joinPing.channels.length, "channel"),
    },
    data.can.guild && {
      tab: "honeypot", label: "Honeypot", value: data.honeypot.enabled ? "On" : "Off",
      sub: `${plural(data.honeypot.actions, "softban")} · ${plural(data.honeypot.bans, "ban")}`,
    },
    data.can.roles && {
      tab: "autoroles", label: "Autoroles", value: String(data.autoroles.length),
      sub: `${humans} for humans · ${data.autoroles.length - humans} for bots`,
    },
    data.can.messages && {
      tab: "stickies", label: "Sticky messages", value: String(data.stickies.length),
      sub: data.stickies.length ? "active channels" : "none set",
    },
  ].filter((s): s is Stat => Boolean(s));

  return (
    <>
      {back}
      <div className="head"><h1 className="text-grad">{data.name}</h1></div>
      <div className="layout">
        <nav className="side" aria-label="Server settings">
          {tabs.map((t) => (
            <a key={t.id} href={`#${t.id}`} aria-current={t.id === active ? "page" : undefined}>{t.label}</a>
          ))}
        </nav>

        <section className="panel">
          {banner}
          <fieldset disabled={busy} key={version}>
            {active === "overview" && (
              <div className="grid">
                {stats.map((s) => (
                  <a key={s.tab} className="card stat" href={`#${s.tab}`}>
                    <div className="label">{s.label}</div>
                    <div className="value">{s.value}</div>
                    {s.sub && <p className="sub">{s.sub}</p>}
                  </a>
                ))}
                {!stats.length && <Card><p className="dim">You don't have permission to manage anything on this server.</p></Card>}
              </div>
            )}

            {active === "prefix" && (
              <Card>
                <h2>Prefix</h2>
                <form onSubmit={submit("setPrefix")}>
                  <input type="text" name="prefix" maxLength={8} required defaultValue={data.prefix} />
                  <button className="btn">Save</button>
                  <button className="btn btn-outline" type="button" onClick={() => run("resetPrefix")}>Reset</button>
                </form>
              </Card>
            )}

            {active === "joinping" && (
              <Card>
                <h2>Join ping</h2>
                <p className="dim">Ghost pings new members. Currently {data.joinPing.enabled ? "on" : "off"}.</p>
                <button className="btn" onClick={() => run("setJoinPing", { enabled: !data.joinPing.enabled })}>
                  {data.joinPing.enabled ? "Disable" : "Enable"}
                </button>
                <ul>
                  {data.joinPing.channels.map((c) => (
                    <li key={c.id}>
                      #{c.name}
                      <button className="btn btn-outline" onClick={() => run("removeJoinPingChannel", { channel: c.id })}>Remove</button>
                    </li>
                  ))}
                </ul>
                <form onSubmit={submit("addJoinPingChannel")}>
                  <select name="channel" required>{options(data.options.channels)}</select>
                  <button className="btn">Add channel</button>
                </form>
              </Card>
            )}

            {active === "honeypot" && (
              <Card>
                <h2>Honeypot</h2>
                <p className="dim">Anyone who posts in this channel gets punished. Softbans: {data.honeypot.actions}, bans: {data.honeypot.bans}.</p>
                <form onSubmit={submit("saveHoneypot")}>
                  <label><input type="checkbox" name="enabled" defaultChecked={data.honeypot.enabled} /> Enabled</label>
                  <select name="channel" defaultValue={data.honeypot.channel_id ?? ""}>
                    <option value="">No channel</option>
                    {options(data.options.honeypotChannels)}
                  </select>
                  <label><input type="checkbox" name="confirm" /> I understand posting in a new honeypot channel gets members punished</label>
                  <button className="btn">Save</button>
                </form>
              </Card>
            )}

            {active === "autoroles" && (
              <Card>
                <h2>Autoroles</h2>
                <ul>
                  {data.autoroles.map((r) => (
                    <li key={`${r.id}-${r.type}`}>
                      @{r.name} ({r.type}s)
                      <button className="btn btn-outline" onClick={() => run("removeAutorole", { role: r.id, type: r.type })}>Remove</button>
                    </li>
                  ))}
                </ul>
                <form onSubmit={submit("addAutorole")}>
                  <select name="role" required>{options(data.options.roles)}</select>
                  <select name="type"><option value="human">for humans</option><option value="bot">for bots</option></select>
                  <button className="btn">Add</button>
                </form>
              </Card>
            )}

            {active === "stickies" && (
              <Card>
                <h2>Sticky messages</h2>
                <ul>
                  {data.stickies.map((s) => (
                    <li key={s.id}>
                      <span>#{s.name}: {s.content.slice(0, 80)}</span>
                      <button className="btn btn-outline" onClick={() => run("removeSticky", { channel: s.id })}>Remove</button>
                    </li>
                  ))}
                </ul>
                <form onSubmit={submit("setSticky")}>
                  <select name="channel" required>{options(data.options.stickyChannels)}</select>
                  <textarea name="content" maxLength={2000} required placeholder="Message to keep at the bottom" />
                  <button className="btn">Set sticky</button>
                </form>
              </Card>
            )}
          </fieldset>
        </section>
      </div>
    </>
  );
}
