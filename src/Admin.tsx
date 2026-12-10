import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Card } from "./Card";
import { Icon } from "./icons";
import { Confirm, Heading } from "./Server";
import "./features.css";
import "./admin.css";

type Person = { user_id: string; name: string | null; reason?: string | null; ts?: string };
type Guild = { guild_id: string; name: string | null; reason?: string | null; note?: string | null; added_by?: string; ts?: string };
type Data = {
  counts?: Record<string, number>; top?: { name: string; uses: string }[];
  codes?: { code: string; used: boolean }[]; users?: Person[]; guilds?: Guild[];
};

const TABS: [id: string, label: string, icon: string, desc: string][] = [
  ["overview", "Overview", "overview", "Bot-wide numbers at a glance."],
  ["codes", "Premium codes", "f-tickets", "Generate redeem codes and see which are still unused."],
  ["premium", "Premium users", "f-starboard", "Everyone who currently has premium."],
  ["blacklist", "Blacklist", "f-lockdown", "Users and servers blocked from the bot and the dashboard."],
  ["whitelist", "Whitelist", "f-antinuke_whitelist", "Servers allowed to use the bot."],
];

const day = (ts?: string) => (ts ? new Date(Number(ts) * 1000).toLocaleDateString(undefined, { dateStyle: "medium" }) : "");
const Field = ({ name, label, ...rest }: { name: string; label: string; placeholder?: string; type?: string; min?: number; max?: number; defaultValue?: number }) => (
  <label className="field">{label}<input type={rest.type ?? "text"} name={name} required={name.endsWith("_id") || name === "count"} autoComplete="off" {...rest} /></label>
);

export function Admin() {
  const [tab, setTab] = useState(() => location.hash.slice(1) || "overview");
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  const [filter, setFilter] = useState<"active" | "used" | "all">("active");
  const active = TABS.find((t) => t[0] === tab) ?? TABS[0];
  const section = active[0];

  useEffect(() => {
    const onHash = () => setTab(location.hash.slice(1) || "overview");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const load = useCallback(() => api<Data>(`/api/admin?section=${section}`).then(setD, (e: Error) => setNotice({ ok: false, text: e.message })), [section]);
  useEffect(() => { setD(null); load(); }, [load]);

  async function act(action: string, fields: object = {}) {
    setBusy(true);
    try {
      const r = await api<{ message: string; codes?: string[] }>("/api/admin", { ...fields, action });
      if (r.codes) setFresh(r.codes);
      setNotice({ ok: true, text: r.message });
      await load();
      return true;
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const submit = (action: string) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    act(action, Object.fromEntries(new FormData(form))).then((ok) => ok && form.reset());
  };

  const tile = (label: string, value: number | undefined, sub?: string) => (
    <div className="card stat" key={label}><div className="label">{label}</div><div className="value">{(value ?? 0).toLocaleString()}</div>{sub && <p className="sub">{sub}</p>}</div>
  );
  const guildRow = (g: Guild, remove: () => void) => (
    <li key={g.guild_id}>
      <span className="who">{g.name ?? "Unknown server"}<small className="mono">{g.guild_id}</small>{(g.reason || g.note) && <small>{g.reason ?? g.note}</small>}<small>{day(g.ts)}{g.added_by ? ` · added by ${g.added_by}` : ""}</small></span>
      <Confirm onConfirm={remove} label="Remove" />
    </li>
  );

  const c = d?.counts ?? {};
  const codes = (d?.codes ?? []).filter((x) => filter === "all" || (filter === "active") === !x.used);

  return (
    <>
      <p className="crumb"><a className="back" href="/">← All servers</a></p>
      {notice && <div className={`toast ${notice.ok ? "ok" : "err"}`} role="status">{notice.text}</div>}
      <div className="head head-server"><h1 className="text-grad">Owner panel</h1></div>
      <div className="pills">
        <nav className="pill sub" aria-label="Owner sections">
          {TABS.map(([id, label, icon]) => (
            <a key={id} href={`#${id}`} className={`pill-item${id === section ? " on" : ""}`} aria-current={id === section ? "page" : undefined}><Icon name={icon} />{label}</a>
          ))}
        </nav>
      </div>

      <div className="layout">
        <section className="panel">
          <Heading title={active[1]} desc={active[3]} />
          {!d ? <div className="skel" /> : (
            <fieldset disabled={busy}>
              {section === "overview" && (
                <div className="stack">
                  <div className="grid">
                    {tile("Premium users", c.premium)}
                    {tile("Active codes", c.codes_unused, "unused")}
                    {tile("Redeemed codes", c.codes_used)}
                    {tile("Blacklisted users", c.bl_users)}
                    {tile("Blacklisted servers", c.bl_guilds)}
                    {tile("Whitelisted servers", c.whitelisted)}
                  </div>
                  <Card>
                    <h2>Most used commands</h2>
                    <ul>{d.top?.map((t) => <li key={t.name}><span>{t.name}</span><span className="dim">{Number(t.uses).toLocaleString()}</span></li>)}</ul>
                    {!d.top?.length && <p className="empty">No command usage recorded yet.</p>}
                  </Card>
                </div>
              )}

              {section === "codes" && (
                <div className="stack">
                  <Card>
                    <h2>Generate codes</h2>
                    <form className="fields" onSubmit={submit("generateCodes")} style={{ marginTop: 8 }}>
                      <Field name="count" label="How many (1 to 50)" type="number" min={1} max={50} defaultValue={1} />
                      <button className="btn">Generate</button>
                    </form>
                    {fresh.length > 0 && (
                      <>
                        <div className="codebox">{fresh.map((x) => <span key={x}>{x}</span>)}</div>
                        <div className="seg"><button type="button" className="btn btn-outline" onClick={() => navigator.clipboard?.writeText(fresh.join("\n")).then(() => setNotice({ ok: true, text: "Copied." }))}>Copy all</button></div>
                      </>
                    )}
                  </Card>
                  <Card>
                    <div className="seg" style={{ marginTop: 0 }}>
                      {(["active", "used", "all"] as const).map((f) => <button key={f} type="button" className={`btn ${filter === f ? "" : "btn-outline"}`} onClick={() => setFilter(f)}>{f === "active" ? "Active" : f === "used" ? "Redeemed" : "All"}</button>)}
                    </div>
                    <ul>
                      {codes.map((x) => (
                        <li key={x.code}>
                          <span className="mono">{x.code}</span>
                          <span className="row-actions"><span className={`badge ${x.used ? "" : "on"}`}>{x.used ? "Redeemed" : "Active"}</span><Confirm onConfirm={() => act("deleteCode", { code: x.code })} label="Delete" /></span>
                        </li>
                      ))}
                    </ul>
                    {!codes.length && <p className="empty">No codes here.</p>}
                  </Card>
                </div>
              )}

              {section === "premium" && (
                <Card>
                  <ul>
                    {d.users?.map((u) => (
                      <li key={u.user_id}><span className="who">{u.name ?? "Unknown user"}<small className="mono">{u.user_id}</small></span><Confirm onConfirm={() => act("revokePremium", { user_id: u.user_id })} label="Revoke" /></li>
                    ))}
                  </ul>
                  {!d.users?.length && <p className="empty">Nobody has premium yet.</p>}
                  <form className="fields" onSubmit={submit("grantPremium")}>
                    <Field name="user_id" label="User ID" placeholder="Discord user ID" />
                    <button className="btn">Grant premium</button>
                  </form>
                </Card>
              )}

              {section === "blacklist" && (
                <div className="stack">
                  <Card>
                    <h2>Users</h2>
                    <ul>
                      {d.users?.map((u) => (
                        <li key={u.user_id}><span className="who">{u.name ?? "Unknown user"}<small className="mono">{u.user_id}</small>{u.reason && <small>{u.reason}</small>}<small>{day(u.ts)}</small></span><Confirm onConfirm={() => act("unblacklistUser", { user_id: u.user_id })} label="Unblacklist" /></li>
                      ))}
                    </ul>
                    {!d.users?.length && <p className="empty">No blacklisted users.</p>}
                    <form className="fields" onSubmit={submit("blacklistUser")}>
                      <Field name="user_id" label="User ID" placeholder="Discord user ID" />
                      <Field name="reason" label="Reason (optional)" />
                      <button className="btn">Blacklist user</button>
                    </form>
                  </Card>
                  <Card>
                    <h2>Servers</h2>
                    <ul>{d.guilds?.map((g) => guildRow(g, () => act("unblacklistGuild", { guild_id: g.guild_id })))}</ul>
                    {!d.guilds?.length && <p className="empty">No blacklisted servers.</p>}
                    <form className="fields" onSubmit={submit("blacklistGuild")}>
                      <Field name="guild_id" label="Server ID" placeholder="Discord server ID" />
                      <Field name="reason" label="Reason (optional)" />
                      <button className="btn">Blacklist server</button>
                    </form>
                  </Card>
                </div>
              )}

              {section === "whitelist" && (
                <Card>
                  <ul>{d.guilds?.map((g) => guildRow(g, () => act("unwhitelistGuild", { guild_id: g.guild_id })))}</ul>
                  {!d.guilds?.length && <p className="empty">No whitelisted servers.</p>}
                  <form className="fields" onSubmit={submit("whitelistGuild")}>
                    <Field name="guild_id" label="Server ID" placeholder="Discord server ID" />
                    <Field name="note" label="Note (optional)" />
                    <button className="btn">Whitelist server</button>
                  </form>
                </Card>
              )}
            </fieldset>
          )}
        </section>
      </div>
    </>
  );
}
