import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Card } from "./Card";
import { Extra } from "./Extras";
import { Feature } from "./Features";
import { Icon } from "./icons";
import { Badge, Band, initials, Page } from "./Page";

type Item = { id: string; name: string };
type Data = {
  name: string;
  icon: string | null;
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

// one icon per folder tab; unknown folders fall back to the sliders icon
const GROUP_ICONS: Record<string, string> = { General: "overview", Moderation: "honeypot", Automation: "feature", Security: "f-antinuke", Engagement: "f-levels" };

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

  // the selected tab lives in the URL hash, so it survives a refresh and can be linked
  useEffect(() => {
    const onHash = () => setTab(location.hash.slice(1));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // keep the current folder and page visible when the tabs have to scroll sideways
  useEffect(() => {
    document.querySelectorAll(".folders .on, .subtabs .on").forEach((el) => el.scrollIntoView({ inline: "center", block: "nearest" }));
  }, [tab, data, features]);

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

  const toast = notice && <div className={`toast ${notice.ok ? "ok" : "err"}`} role="status">{notice.text}</div>;
  if (!data) {
    return (
      <>
        {toast}
        <Band title={notice ? "Couldn't open this server" : "Loading…"} back />
        {!notice && <div className="content"><div className="skel" /></div>}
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
  const activeGroup = groups.find((g) => g.tabs.some((t) => t[0] === active)) ?? groups[0];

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
      {toast}
      <Band
        title={data.name} back label="Folders"
        icon={<span className="band-icon">{data.icon ? <img src={data.icon} alt="" /> : initials(data.name)}</span>}
        tabs={groups.map((g) => ({ href: `#${g.tabs[0][0]}`, label: g.title, icon: GROUP_ICONS[g.title] ?? "feature", on: g === activeGroup }))}
      />

      <div className="content">
        {activeGroup.tabs.length > 1 && (
          <nav className="subtabs" aria-label={`${activeGroup.title} pages`}>
            {activeGroup.tabs.map(([tid, label]) => (
              <a key={tid} href={`#${tid}`} className={tid === active ? "on" : undefined} aria-current={tid === active ? "page" : undefined}><Icon name={tid} />{label}</a>
            ))}
          </nav>
        )}

        <section>
          {EXTRA_TABS.includes(active) && <Extra key={active} tab={active} guild={id} notify={notify} />}
          {active.startsWith("f-") && <Feature key={active} id={active.slice(2)} guild={id} notify={notify} />}
          <fieldset disabled={busy} key={version}>
            {active === "overview" && (
              <div className="bento">
                <h2 className="sr-only">Overview</h2>
                {can.guild && (
                  <>
                    <a className="tile" href="#prefix"><h3>Prefix</h3><div className={`glyph${data.prefix.length > 3 ? " long" : ""}`}>{data.prefix}</div><p>Typed before every command</p></a>
                    <a className="tile lead" href="#honeypot">
                      <h3>Honeypot <Badge on={data.honeypot.enabled} /></h3>
                      <div className="pair">
                        <div><b>{data.honeypot.actions.toLocaleString()}</b>{data.honeypot.actions === 1 ? "softban" : "softbans"}</div>
                        <div><b>{data.honeypot.bans.toLocaleString()}</b>{data.honeypot.bans === 1 ? "ban" : "bans"}</div>
                      </div>
                      <p>{potChannel ? `Watching #${potChannel.name}` : "No channel chosen yet"}</p>
                    </a>
                    <a className="tile" href="#joinping">
                      <h3>Join ping <Badge on={data.joinPing.enabled} /></h3>
                      <div className="num">{data.joinPing.channels.length}</div>
                      <p>{data.joinPing.channels.length ? data.joinPing.channels.map((c) => `#${c.name}`).join(", ") : "No channels yet"}</p>
                    </a>
                  </>
                )}
                {can.roles && <a className="tile" href="#autoroles"><h3>Autoroles</h3><div className="num">{data.autoroles.length}</div><p>{humans} for humans, {data.autoroles.length - humans} for bots</p></a>}
                {can.messages && <a className="tile" href="#stickies"><h3>Sticky messages</h3><div className="num">{data.stickies.length}</div><p>{data.stickies.length ? data.stickies.map((x) => `#${x.name}`).join(", ") : "None set"}</p></a>}
                {setup.length > 0 && (
                  <div className="tile setup">
                    <h3>Setup <span>{doneCount} of {setup.length} done</span></h3>
                    <ul className="checklist">
                      {setup.map((x) => (
                        <li key={x.tab} className={x.done ? "done" : ""}><a href={`#${x.tab}`}><i className="dot" />{x.label}<span className="sr-only">{x.done ? " (done)" : " (not done)"}</span></a></li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {active === "prefix" && (
              <Page title="Prefix" desc="The character(s) members type before a command.">
                <Card>
                  <form onSubmit={submit("setPrefix")}>
                    <input type="text" name="prefix" maxLength={8} required defaultValue={data.prefix} />
                    <button className="btn">Save</button>
                    <button className="btn btn-outline" type="button" onClick={() => run("resetPrefix")}>Reset to default</button>
                  </form>
                </Card>
              </Page>
            )}

            {active === "joinping" && (
              <Page title="Join ping" desc="Ghost pings new members in the channels you choose." badge={data.joinPing.enabled}>
                <Card>
                  <div className="setting">
                    <Toggle checked={data.joinPing.enabled} onChange={(v) => run("setJoinPing", { enabled: v })} label={data.joinPing.enabled ? "Enabled" : "Disabled"} />
                  </div>
                  <hr className="divider" />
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
              </Page>
            )}

            {active === "honeypot" && (
              <Page title="Honeypot" desc="Anyone who posts in the honeypot channel gets punished automatically." badge={data.honeypot.enabled}>
                <div className="stats">
                  <div className="stat"><div className="label">Softbans</div><div className="value">{data.honeypot.actions}</div></div>
                  <div className="stat"><div className="label">Bans</div><div className="value">{data.honeypot.bans}</div></div>
                  <div className="stat"><div className="label">Channel</div><div className="value">{potChannel ? `#${potChannel.name}` : "None"}</div></div>
                </div>
                <Card>
                    <h2>Quick setup</h2>
                    <p className="dim">Creates a #honeypot channel everyone can post in, turns the honeypot on and points it at the new channel. The bot needs the Manage Channels permission.</p>
                    <button type="button" className="btn" onClick={createHoneypot}>Create honeypot channel</button>
                </Card>
                <Card>
                  <h2>Use an existing channel</h2>
                  <form onSubmit={submit("saveHoneypot")}>
                    <Toggle name="enabled" defaultChecked={data.honeypot.enabled} label="Enabled" />
                    <select name="channel" defaultValue={data.honeypot.channel_id ?? ""}>
                      <option value="">No channel</option>
                      {options(data.options.honeypotChannels)}
                    </select>
                    <label><input type="checkbox" name="confirm" /> I understand posting in a new honeypot channel gets members punished</label>
                    <button className="btn">Save changes</button>
                  </form>
                </Card>
              </Page>
            )}

            {active === "autoroles" && (
              <Page title="Autoroles" desc="Roles given automatically when someone joins.">
                <Card>
                  <ul>
                    {data.autoroles.map((r) => (
                      <li key={`${r.id}-${r.type}`}>
                        <span>@{r.name} <span className="badge">{r.type}s</span></span>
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
              </Page>
            )}

            {active === "stickies" && (
              <Page title="Sticky messages" desc="Messages the bot keeps at the bottom of a channel.">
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
              </Page>
            )}
          </fieldset>
        </section>
      </div>
    </>
  );
}
