import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Card } from "./Card";
import { Extra } from "./Extras";
import { Feature } from "./Features";
import { Icon } from "./icons";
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
type Submit = (e: FormEvent<HTMLFormElement>) => void;
type FeatureMeta = { id: string; label: string; group: string };

const options = (list: Item[]) => list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;


const Badge = ({ on }: { on: boolean }) => <span className={`badge ${on ? "on" : ""}`}>{on ? "Active" : "Off"}</span>;
export const Heading = ({ title, desc, badge }: { title: string; desc: string; badge?: boolean }) => (
  <div className="page-head">
    <h2>{title}{badge !== undefined && <Badge on={badge} />}</h2>
    <p>{desc}</p>
  </div>
);

/** Turns a submitted form into { name: value }, with checkboxes as true/false. */
function values(form: HTMLFormElement) {
  const out: Record<string, string | boolean> = {};
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (el.name) out[el.name] = el.type === "checkbox" ? el.checked : el.value;
  }
  return out;
}

/** Destructive button: the first click arms it, the second confirms. */
export function Confirm({ onConfirm, label = "Remove" }: { onConfirm: () => void; label?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className={`btn btn-outline ${armed ? "danger" : ""}`} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? "Confirm?" : label}
    </button>
  );
}

function Toggle({ name, checked, defaultChecked, onChange, label }: {
  name?: string; checked?: boolean; defaultChecked?: boolean; onChange?: (v: boolean) => void; label: string;
}) {
  return (
    <label className="toggle">
      <input type="checkbox" name={name} checked={checked} defaultChecked={defaultChecked} onChange={(e) => onChange?.(e.target.checked)} />
      <span />{label}
    </label>
  );
}

/** Sticky form with a live preview of the embed the bot will post. */
function StickyForm({ channels, onSubmit }: { channels: Item[]; onSubmit: Submit }) {
  const [text, setText] = useState("");
  return (
    <form onSubmit={onSubmit}>
      <select name="channel" required>{options(channels)}</select>
      <textarea name="content" maxLength={2000} required value={text} onChange={(e) => setText(e.target.value)} placeholder="Message to keep at the bottom" />
      <span className="dim count">{text.length}/2000</span>
      {text.trim() && (
        <>
          <span className="preview-label">Preview</span>
          <div className="embed">{text}<small>sticky message</small></div>
        </>
      )}
      <button className="btn">Set sticky</button>
    </form>
  );
}

const EXTRA_TABS = ["welcome", "modlog", "reactionroles", "stats"];

export function Server({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [features, setFeatures] = useState<FeatureMeta[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState(() => location.hash.slice(1));
  // sidebar folders the person opened or closed by hand; groups not listed follow the default
  const [folders, setFolders] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem("side-folders") ?? "{}");
    } catch {
      return {};
    }
  });

  const toggleFolder = (title: string, isOpen: boolean) =>
    setFolders((prev) => {
      const next = { ...prev, [title]: !isOpen };
      try {
        localStorage.setItem("side-folders", JSON.stringify(next));
      } catch {
        /* storage unavailable: the choice just won't persist */
      }
      return next;
    });

  // the selected tab lives in the URL hash, so it survives a refresh and can be linked
  useEffect(() => {
    const onHash = () => setTab(location.hash.slice(1));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // on phones the sidebar is a sideways-scrolling row: keep the current page in view
  const loaded = data !== null;
  useEffect(() => {
    if (!loaded || !matchMedia("(max-width: 760px)").matches) return;
    document.querySelector<HTMLElement>('.side a[aria-current="page"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [tab, loaded]);

  // notices show as a toast that clears itself
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const notify = useCallback((ok: boolean, text: string) => setNotice({ ok, text }), []);

  const load = useCallback(async () => {
    setData(await api<Data>(`/api/guild?id=${encodeURIComponent(id)}`));
    setVersion((v) => v + 1); // reset form fields to the saved values
  }, [id]);

  useEffect(() => {
    load().catch((e: Error) => notify(false, e.message));
  }, [load, notify]);

  // the server decides which extra feature tabs this person may see
  useEffect(() => {
    api<{ features: FeatureMeta[] }>(`/api/features?id=${encodeURIComponent(id)}`).then((r) => setFeatures(r.features), () => undefined);
  }, [id]);

  async function run(action: string, fields: object = {}) {
    setBusy(true);
    try {
      const { message } = await api<{ message: string }>("/api/guild", { ...fields, action, guild: id });
      notify(true, message);
      await load();
    } catch (e) {
      notify(false, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function createHoneypot() {
    setBusy(true);
    try {
      const { message } = await api<{ message: string }>("/api/features", { action: "createHoneypot", guild: id });
      notify(true, message);
      await load();
    } catch (e) {
      notify(false, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const submit = (action: string): Submit => (e) => {
    e.preventDefault();
    run(action, values(e.currentTarget));
  };

  const crumbs = (name?: string) => (
    <div className="crumbs">
      <a href="/">Servers</a>
      <span className="sep" aria-hidden>/</span>
      {name ? <h1>{name}</h1> : <span className="dim">Loading</span>}
    </div>
  );
  const toast = notice && <div className={`toast ${notice.ok ? "ok" : "err"}`} role="status">{notice.text}</div>;
  if (!data) {
    return (
      <>
        {crumbs()}{toast}
        {!notice && <><div className="skel" /><div className="skel" /><div className="skel" /></>}
      </>
    );
  }

  const { can } = data;
  const groups = [
    { title: "General", tabs: [["overview", "Overview", true], ["stats", "Server stats", can.guild], ["prefix", "Prefix", can.guild]] },
    { title: "Moderation", tabs: [["honeypot", "Honeypot", can.guild], ["modlog", "Mod log", can.guild]] },
    {
      title: "Automation",
      tabs: [["joinping", "Join ping", can.guild], ["welcome", "Welcome & boost", can.guild], ["autoroles", "Autoroles", can.roles], ["reactionroles", "Reaction roles", can.roles], ["stickies", "Sticky messages", can.messages]],
    },
  ]
    .map((g) => ({ title: g.title, tabs: g.tabs.filter((t) => t[2]) as [string, string, boolean][] }))
    .filter((g) => g.tabs.length);
  for (const f of features) {
    const t: [string, string, boolean] = [`f-${f.id}`, f.label, true];
    const g = groups.find((x) => x.title === f.group);
    if (g) g.tabs.push(t);
    else groups.push({ title: f.group, tabs: [t] });
  }
  const active = groups.some((g) => g.tabs.some((t) => t[0] === tab)) ? tab : "overview";

  const humans = data.autoroles.filter((r) => r.type === "human").length;
  const potChannel = data.options.honeypotChannels.find((c) => c.id === data.honeypot.channel_id);

  // setup progress: one entry per feature this person can manage
  const setup = [
    can.guild && { tab: "joinping", label: "Join ping with a channel", done: data.joinPing.enabled && data.joinPing.channels.length > 0 },
    can.guild && { tab: "honeypot", label: "Honeypot enabled with a channel", done: data.honeypot.enabled && !!data.honeypot.channel_id },
    can.roles && { tab: "autoroles", label: "At least one autorole", done: data.autoroles.length > 0 },
    can.messages && { tab: "stickies", label: "At least one sticky message", done: data.stickies.length > 0 },
  ].filter(Boolean) as { tab: string; label: string; done: boolean }[];
  const doneCount = setup.filter((s) => s.done).length;

  return (
    <>
      {crumbs(data.name)}
      {toast}
      <div className="layout">
        <nav className="side" aria-label="Server settings">
          {groups.map((g) => {
            // a group is open by default only while it holds the current page
            const isOpen = folders[g.title] ?? g.tabs.some((t) => t[0] === active);
            const bodyId = `side-${g.title.toLowerCase().replace(/\W+/g, "-")}`;
            return (
              <div key={g.title} className={`group ${isOpen ? "open" : ""}`}>
                <button type="button" className="group-head" aria-expanded={isOpen} aria-controls={bodyId} onClick={() => toggleFolder(g.title, isOpen)}>
                  <Icon name="chevron" />{g.title}
                </button>
                <div className="group-body" id={bodyId}>
                  {g.tabs.map(([tid, label]) => (
                    <a key={tid} href={`#${tid}`} aria-current={tid === active ? "page" : undefined}><Icon name={tid} />{label}</a>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <section className="panel">
          {EXTRA_TABS.includes(active) && <Extra key={active} tab={active} guild={id} notify={notify} />}
          {active.startsWith("f-") && <Feature key={active} id={active.slice(2)} guild={id} notify={notify} />}
          <fieldset disabled={busy} key={version}>
            {active === "overview" && (
              <>
                <Heading title="Overview" desc="A snapshot of how stains is set up in this server." />
                <Card flush>
                  {can.guild && (
                    <>
                      <a className="rowlink" href="#prefix"><div><div className="name">Prefix</div><div className="sub">What members type before a command</div></div><code className="val">{data.prefix}</code><Icon name="chevron" /></a>
                      <a className="rowlink" href="#joinping"><div><div className="name">Join ping</div><div className="sub">{plural(data.joinPing.channels.length, "channel")} pinged</div></div><span className="val"><Badge on={data.joinPing.enabled} /></span><Icon name="chevron" /></a>
                      <a className="rowlink" href="#honeypot"><div><div className="name">Honeypot</div><div className="sub">{plural(data.honeypot.actions, "softban")}, {plural(data.honeypot.bans, "ban")}</div></div><span className="val"><Badge on={data.honeypot.enabled} /></span><Icon name="chevron" /></a>
                    </>
                  )}
                  {can.roles && <a className="rowlink" href="#autoroles"><div><div className="name">Autoroles</div><div className="sub">{humans} for humans, {data.autoroles.length - humans} for bots</div></div><span className="val">{data.autoroles.length}</span><Icon name="chevron" /></a>}
                  {can.messages && <a className="rowlink" href="#stickies"><div><div className="name">Sticky messages</div><div className="sub">{data.stickies.length ? "Kept at the bottom of their channels" : "None set"}</div></div><span className="val">{data.stickies.length}</span><Icon name="chevron" /></a>}
                </Card>
                {setup.length > 0 && (
                  <Card>
                    <h2>Setup</h2>
                    <p className="dim" style={{ margin: 0 }}>{doneCount} of {setup.length} features set up</p>
                    <div className="progress"><div style={{ width: `${(doneCount / setup.length) * 100}%` }} /></div>
                    <ul className="checklist">
                      {setup.map((s) => (
                        <li key={s.tab} className={s.done ? "done" : ""}>
                          <a href={`#${s.tab}`}><i className="dot">{s.done && <Icon name="check" />}</i><span>{s.label}</span></a>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
              </>
            )}

            {active === "prefix" && (
              <>
                <Heading title="Prefix" desc="The character(s) members type before a command." />
                <Card>
                  <form onSubmit={submit("setPrefix")}>
                    <input type="text" name="prefix" maxLength={8} required defaultValue={data.prefix} />
                    <button className="btn">Save</button>
                    <button className="btn btn-outline" type="button" onClick={() => run("resetPrefix")}>Reset to default</button>
                  </form>
                </Card>
              </>
            )}

            {active === "joinping" && (
              <>
                <Heading title="Join ping" desc="Ghost pings new members in the channels you choose." badge={data.joinPing.enabled} />
                <Card>
                  <div className="setting">
                    <Toggle checked={data.joinPing.enabled} onChange={(v) => run("setJoinPing", { enabled: v })} label={data.joinPing.enabled ? "Enabled" : "Disabled"} />
                  </div>
                  <ul>
                    {data.joinPing.channels.map((c) => (
                      <li key={c.id}>#{c.name}<Confirm onConfirm={() => run("removeJoinPingChannel", { channel: c.id })} /></li>
                    ))}
                  </ul>
                  {!data.joinPing.channels.length && <p className="empty">No channels yet. Add one below.</p>}
                  <form onSubmit={submit("addJoinPingChannel")}>
                    <select name="channel" required>{options(data.options.channels)}</select>
                    <button className="btn">Add channel</button>
                  </form>
                </Card>
              </>
            )}

            {active === "honeypot" && (
              <>
                <Heading title="Honeypot" desc="Anyone who posts in the honeypot channel gets punished automatically." badge={data.honeypot.enabled} />
                <dl className="figures">
                  <div><dt>Softbans</dt><dd>{data.honeypot.actions}</dd></div>
                  <div><dt>Bans</dt><dd>{data.honeypot.bans}</dd></div>
                  <div><dt>Channel</dt><dd>{potChannel ? `#${potChannel.name}` : "None"}</dd></div>
                </dl>
                <Card>
                  <h2>Create a honeypot channel</h2>
                  <p className="dim">Makes a #honeypot channel that everyone can post in, turns the honeypot on and points it at the new channel. The bot needs the Manage Channels permission.</p>
                  <button type="button" className="btn" onClick={createHoneypot}>Create channel</button>
                </Card>
                <Card>
                  <h2>Use an existing channel</h2>
                  <form onSubmit={submit("saveHoneypot")} style={{ marginTop: 12 }}>
                    <Toggle name="enabled" defaultChecked={data.honeypot.enabled} label="Enabled" />
                    <select name="channel" defaultValue={data.honeypot.channel_id ?? ""}>
                      <option value="">No channel</option>
                      {options(data.options.honeypotChannels)}
                    </select>
                    <label><input type="checkbox" name="confirm" /> I understand posting in a new honeypot channel gets members punished</label>
                    <button className="btn">Save changes</button>
                  </form>
                </Card>
              </>
            )}

            {active === "autoroles" && (
              <>
                <Heading title="Autoroles" desc="Roles given automatically when someone joins." />
                <Card>
                  <ul>
                    {data.autoroles.map((r) => (
                      <li key={`${r.id}-${r.type}`}>
                        <span>@{r.name}<span className="tag">{r.type}s</span></span>
                        <Confirm onConfirm={() => run("removeAutorole", { role: r.id, type: r.type })} />
                      </li>
                    ))}
                  </ul>
                  {!data.autoroles.length && <p className="empty">No autoroles yet. Add one below.</p>}
                  <form onSubmit={submit("addAutorole")}>
                    <select name="role" required>{options(data.options.roles)}</select>
                    <select name="type"><option value="human">for humans</option><option value="bot">for bots</option></select>
                    <button className="btn">Add autorole</button>
                  </form>
                </Card>
              </>
            )}

            {active === "stickies" && (
              <>
                <Heading title="Sticky messages" desc="Messages the bot keeps at the bottom of a channel." />
                <Card>
                  <ul>
                    {data.stickies.map((s) => (
                      <li key={s.id}>
                        <span><b>#{s.name}</b><br /><span className="dim">{s.content.slice(0, 80)}{s.content.length > 80 ? "…" : ""}</span></span>
                        <Confirm onConfirm={() => run("removeSticky", { channel: s.id })} />
                      </li>
                    ))}
                  </ul>
                  {!data.stickies.length && <p className="empty">No sticky messages yet.</p>}
                  <StickyForm channels={data.options.stickyChannels} onSubmit={submit("setSticky")} />
                </Card>
              </>
            )}
          </fieldset>
        </section>
      </div>
    </>
  );
}
