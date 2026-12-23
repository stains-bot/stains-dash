import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Card } from "./Card";
import { Page } from "./Page";
import { Confirm } from "./Server";

type Opt = { id: string; name: string; ok?: boolean };
type Field = { name: string; label: string; type: string; req?: boolean; min?: number; max?: number; opts?: string[]; def?: string | number; ping?: boolean; zero?: boolean };
type Data = {
  label: string; desc: string; mode: "row" | "update" | "list"; fields: Field[]; clearable: boolean; stale: boolean;
  row: Record<string, unknown> | null; items: Record<string, unknown>[]; options: { channels: Opt[]; roles: Opt[] };
};

function read(form: HTMLFormElement) {
  const out: Record<string, unknown> = {};
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (el.name) out[el.name] = el.type === "checkbox" ? el.checked : el.value;
  }
  return out;
}

function Input({ f, value, o }: { f: Field; value: unknown; o: Data["options"] }) {
  const v = String(value ?? f.def ?? "");
  if (f.type === "bool") {
    return <label className="toggle"><input type="checkbox" name={f.name} defaultChecked={Boolean(value)} /><span />{f.label}</label>;
  }
  let control;
  if (f.type === "channel" || f.type === "role" || f.type === "choice") {
    const list = f.type === "channel" ? o.channels.filter((c) => c.ok !== false || c.id === v) : f.type === "role" ? o.roles.filter((r) => f.ping || r.ok || r.id === v) : (f.opts ?? []).map((x) => ({ id: x, name: x }));
    control = (
      <select name={f.name} defaultValue={v} required={f.req}>
        {f.req ? <option value="" disabled>Choose…</option> : <option value="">None</option>}
        {list.map((x) => <option key={x.id} value={x.id}>{f.type === "channel" ? "#" : f.type === "role" ? "@" : ""}{x.name}</option>)}
      </select>
    );
  } else if (f.type === "int") control = <input type="number" name={f.name} min={f.min} max={f.max} defaultValue={v} required />;
  else if (f.type === "long") control = <textarea name={f.name} maxLength={f.max ?? 2000} defaultValue={v} required={f.req} />;
  else control = <input type="text" name={f.name} maxLength={f.max ?? 200} defaultValue={v} required={f.req} />;
  return <label className={`field ${f.type === "long" ? "wide" : ""}`}>{f.label}{control}</label>;
}

export function Feature({ id, guild, notify }: { id: string; guild: string; notify: (ok: boolean, text: string) => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const load = useCallback(
    () => api<Data>(`/api/features?id=${encodeURIComponent(guild)}&f=${id}`).then((x) => { setD(x); setVersion((n) => n + 1); }, (e: Error) => notify(false, e.message)),
    [guild, id, notify],
  );
  useEffect(() => { setD(null); load(); }, [guild, id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(action: string, fields: object = {}) {
    setBusy(true);
    try {
      const { message } = await api<{ message: string }>("/api/features", { values: fields, action, guild, f: id });
      notify(true, message);
      await load();
    } catch (e) {
      notify(false, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const submit = (action: string) => (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); act(action, read(e.currentTarget)); };

  if (!d) return <div className="skel" />;
  const show = (f: Field, val: unknown) => {
    if (f.zero && String(val) === "0") return "whole server";
    if (f.type === "channel") return `#${d.options.channels.find((c) => c.id === val)?.name ?? "unknown-channel"}`;
    if (f.type === "role") return `@${d.options.roles.find((r) => r.id === val)?.name ?? "deleted-role"}`;
    if (f.type === "user") {
      const channel = d.options.channels.find((c) => c.id === val);
      return channel ? `#${channel.name}` : `<@${val}>`;
    }
    if (f.type === "emoji") return String(val).replace(/^<a?(:\w+:)\d+>$/, "$1");
    return String(val ?? "");
  };

  return (
    <fieldset disabled={busy} key={version}>
      <Page icon={`f-${id}`} title={d.label} desc={d.desc}>
        {d.stale && <p className="note">Changes here are saved right away, but the bot may not use them until it restarts.</p>}
        <Card>
          {d.mode === "list" ? (
            <>
              <ul>
                {d.items.map((it, i) => (
                  <li key={i}><span>{d.fields.map((f) => show(f, it[f.name])).filter(Boolean).join(" → ")}</span><Confirm onConfirm={() => act("removeItem", it)} /></li>
                ))}
              </ul>
              {!d.items.length && <p className="empty">Nothing here yet.</p>}
              <form className="fields" onSubmit={submit("addItem")}>
                {d.fields.map((f) => <Input key={f.name} f={f} value={undefined} o={d.options} />)}
                <button className="btn">Add</button>
              </form>
            </>
          ) : (
            <form className="fields" onSubmit={submit("saveRow")}>
              {d.fields.map((f) => <Input key={f.name} f={f} value={d.row?.[f.name]} o={d.options} />)}
              <button className="btn">Save</button>
              {d.clearable && d.row && <Confirm label="Remove" onConfirm={() => act("clearRow")} />}
            </form>
          )}
        </Card>
      </Page>
    </fieldset>
  );
}
