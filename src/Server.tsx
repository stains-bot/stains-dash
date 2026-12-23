import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api } from "./api";
import { Card, spotlight } from "./Card";
import { Extra } from "./Extras";
import { Feature } from "./Features";
import { Diagram, Rows, Shield, Tile } from "./Art";
import { Tool } from "./Tools";
import { Arc, Badge, initials, Page, Tabs, Top } from "./Page";

type Item = { id: string; name: string };
type Data = {
  name: string;
  icon: string | null;
  can: Record<"guild" | "roles" | "messages" | "mod" | "filters" | "giveaways", boolean>;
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

// one icon per folder; unknown folders fall back to the sliders icon
const GROUP_ICONS: Record<string, string> = { General: "overview", Moderation: "honeypot", Automation: "feature", Security: "f-antinuke", Engagement: "f-levels", Messages: "stickies", Commands: "f-aliases", Logging: "f-logging" };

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

/** Overview card with an illustration, linking to its settings page. */
function Feat({ tab, title, desc, on, size, children }: { tab: string; title: string; desc: string; on?: boolean; size: string; children: ReactNode }) {
  return (
    <a className={`card feat ${size}`} href={`#${tab}`} onMouseMove={spotlight}>
      <h3>{title}{on !== undefined && <Badge on={on} />}</h3>
      <p>{desc}</p>
      <div className="art">{children}</div>
    </a>
  );
}

const EXTRA_TABS = ["welcome", "modlog", "reactionroles", "stats"];
const TOOL_TABS = ["warnings", "filters", "giveaways", "invites"];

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
    document.querySelectorAll(".tabs .on").forEach((el) => el.scrollIntoView({ inline: "center", block: "nearest" }));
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
        <Top title={notice ? "Couldn't open this server" : "Loading…"} />
        {!notice && <div className="content"><div className="skel" /></div>}
      </>
    );
  }

  const { can } = data;
  const groups = [
    { title: "General", tabs: [["overview", "Overview", true], ["stats", "Server stats", can.guild], ["prefix", "Prefix", can.guild]] },
    { title: "Moderation", tabs: [["honeypot", "Honeypot", can.guild], ["filters", "Filters", can.filters], ["warnings", "Warnings", can.mod], ["modlog", "Mod log", can.guild]] },
    {
      title: "Automation",
      tabs: [["joinping", "Join ping", can.guild], ["welcome", "Welcome & goodbye", can.guild], ["autoroles", "Autoroles", can.roles], ["reactionroles", "Reaction roles", can.roles]],
    },
    { title: "Messages", tabs: [["stickies", "Sticky messages", can.messages]] },
    { title: "Engagement", tabs: [["giveaways", "Giveaways", can.giveaways], ["invites", "Invite leaderboard", can.guild]] },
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

  const potChannel = data.options.honeypotChannels.find((c) => c.id === data.honeypot.channel_id);

  return (
    <>
      {toast}
      <Top title={data.name} icon={<span className="top-icon">{data.icon ? <img src={data.icon} alt="" /> : initials(data.name)}</span>}>
        <Tabs label="Folders" tabs={groups.map((g) => ({ href: `#${g.tabs[0][0]}`, label: g.title, icon: GROUP_ICONS[g.title] ?? "feature", on: g === activeGroup }))} />
        {activeGroup.tabs.length > 1 && (
          <Tabs small label={`${activeGroup.title} pages`} tabs={activeGroup.tabs.map(([tid, label]) => ({ href: `#${tid}`, label, icon: tid, on: tid === active }))} />
        )}
      </Top>
      <Arc />

      <div className="content">
        <section>
          {EXTRA_TABS.includes(active) && <Extra key={active} tab={active} guild={id} notify={notify} />}
          {TOOL_TABS.includes(active) && <Tool key={active} tab={active} guild={id} notify={notify} />}
          {active.startsWith("f-") && <Feature key={active} id={active.slice(2)} guild={id} notify={notify} />}
          <fieldset disabled={busy} key={version}>
            {active === "overview" && (
              <div className="feats">
                <h2 className="sr-only">Overview</h2>
                {can.guild && (
                  <div className="feat-row">
                    <Feat tab="honeypot" size="s4" title="Honeypot" on={data.honeypot.enabled} desc={potChannel ? `Watching #${potChannel.name} for spam bots and raiders.` : "Pick a channel to start catching spam bots."}>
                      <Shield on={data.honeypot.enabled} />
                      <div className="counts">
                        <div><b>{data.honeypot.actions.toLocaleString()}</b>{data.honeypot.actions === 1 ? "softban" : "softbans"}</div>
                        <div><b>{data.honeypot.bans.toLocaleString()}</b>{data.honeypot.bans === 1 ? "ban" : "bans"}</div>
                      </div>
                    </Feat>
                    <Feat tab="joinping" size="s8" title="Join ping" on={data.joinPing.enabled} desc="New members get pinged in these channels.">
                      <Diagram icon="joinping" glyph="#" items={data.joinPing.channels.map((c) => c.name)} empty="Add a channel" />
                    </Feat>
                  </div>
                )}
                <div className="feat-row">
                  {can.roles && (
                    <Feat tab="autoroles" size="s5" title="Autoroles" desc="Given to members and bots as soon as they join.">
                      <Diagram icon="autoroles" glyph="@" items={data.autoroles.map((r) => r.name)} empty="Add a role" />
                    </Feat>
                  )}
                  {can.messages && (
                    <Feat tab="stickies" size="s4" title="Sticky messages" desc="Kept at the bottom of their channel.">
                      <Rows>
                        {data.stickies.slice(0, 3).map((x) => <div key={x.id} className="row"><Tile icon="stickies" /><span><b>#{x.name}</b>{x.content}</span></div>)}
                        {data.stickies.length > 3 && <div className="row more">+{data.stickies.length - 3} more</div>}
                        {!data.stickies.length && <div className="row ghost"><Tile glyph="+" /><span><b>Add a message</b>None set yet</span></div>}
                      </Rows>
                    </Feat>
                  )}
                  {can.guild && (
                    <Feat tab="prefix" size="s3" title="Prefix" desc="Typed before every command.">
                      <div className="keys"><kbd>{data.prefix}</kbd><span>help</span></div>
                    </Feat>
                  )}
                </div>
              </div>
            )}

            {active === "prefix" && (
              <Page icon="prefix" title="Prefix" desc="The character(s) members type before a command.">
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
              <Page icon="joinping" title="Join ping" desc="Ghost pings new members in the channels you choose." badge={data.joinPing.enabled}>
                <Card>
                  <div className="setting">
                    <Toggle checked={data.joinPing.enabled} onChange={(v) => run("setJoinPing", { enabled: v })} label={data.joinPing.enabled ? "Enabled" : "Disabled"} />
                  </div>
                  <hr className="divider" />
                  <ul>
                    {data.joinPing.channels.map((c) => (
                      <li key={c.id}><span className="item"><Tile glyph="#" />{c.name}</span><Confirm onConfirm={() => run("removeJoinPingChannel", { channel: c.id })} /></li>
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
              <Page icon="honeypot" title="Honeypot" desc="Anyone who posts in the honeypot channel gets punished automatically." badge={data.honeypot.enabled}>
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
              <Page icon="autoroles" title="Autoroles" desc="Roles given automatically when someone joins.">
                <Card>
                  <ul>
                    {data.autoroles.map((r) => (
                      <li key={`${r.id}-${r.type}`}>
                        <span className="item"><Tile glyph="@" />{r.name}<span className="badge">{r.type}s</span></span>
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
              <Page icon="stickies" title="Sticky messages" desc="Messages the bot keeps at the bottom of a channel.">
                <Card>
                  <ul>
                    {data.stickies.map((s) => (
                      <li key={s.id}>
                        <span className="item"><Tile icon="stickies" /><span><b>#{s.name}</b><br /><span className="dim">{s.content.slice(0, 80)}{s.content.length > 80 ? "…" : ""}</span></span></span>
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
