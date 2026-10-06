"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import type { Client, ClientKind } from "@/lib/clients";
import type { ClientState } from "./actions";

type Props = {
  action: (s: ClientState, fd: FormData) => Promise<ClientState>;
  client?: Client;
  kind?: ClientKind;
  next?: string;
};

export function ClientForm({ action, client, kind = client?.kind ?? "own", next }: Props) {
  const freelance = kind === "freelance";
  const [state, formAction, pending] = useActionState(action, null);
  const fe = state?.fieldErrors ?? {};
  const [vals, setVals] = useState<Record<string, string>>(() => ({
    name: client?.name ?? "", name2: client?.name2 ?? "", company: client?.company ?? "",
    email: client?.email ?? "", phone: client?.phone ?? "", address: client?.address ?? "",
    contact_person: client?.contact_person ?? "", notes: client?.notes ?? "",
  }));
  const field = (key: keyof Client, label: string, opts: { type?: string; required?: boolean; textarea?: boolean; auto?: string } = {}) => {
    const id = `client-${key}`;
    const common = {
      id, name: key, value: vals[key] ?? "",
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setVals((p) => ({ ...p, [key]: e.target.value })),
      "data-testid": id, "aria-invalid": fe[key] ? true : undefined,
      "aria-describedby": fe[key] ? `${id}-err` : undefined, autoComplete: opts.auto,
    };
    return (
      <div>
        <label htmlFor={id} className="label">{label}{opts.required && " *"}</label>
        {opts.textarea ? (
          <textarea {...common} rows={3} className="textarea" />
        ) : (
          <input {...common} type={opts.type ?? "text"} required={opts.required} className="input" />
        )}
        {fe[key] && <p id={`${id}-err`} role="alert" className="text-bad text-sm mt-1">{fe[key]}</p>}
      </div>
    );
  };
  return (
    <form action={formAction} className="card grid gap-4 md:grid-cols-2">
      {state?.error && (
        <p role="alert" data-testid="client-error" className="md:col-span-2 text-bad text-sm">{state.error}</p>
      )}
      <input type="hidden" name="kind" value={kind} />
      {next && <input type="hidden" name="next" value={next} />}
      {freelance ? (
        <>
          {field("name", "Name or company that hires me", { required: true })}
          {field("contact_person", "Contact person")}
          {field("phone", "Phone", { type: "tel" })}
          {field("email", "Email", { type: "email", auto: "off" })}
          <div className="md:col-span-2">{field("notes", "Notes (optional)", { textarea: true })}</div>
        </>
      ) : (
        <>
          {field("name", "Name", { required: true })}
          {field("name2", "Second name (couples)")}
          {field("company", "Company")}
          {field("email", "Email", { type: "email", auto: "off" })}
          {field("phone", "Phone", { type: "tel" })}
          <div className="md:col-span-2">{field("address", "Address", { textarea: true })}</div>
        </>
      )}
      <div className="md:col-span-2 flex flex-row gap-2 sm:justify-end">
        <Link href={freelance ? "/clients?kind=freelance" : "/clients"} className="btn btn-ghost">Cancel</Link>
        <button type="submit" disabled={pending} data-testid="client-save" className="btn flex-1 sm:flex-none">
          {pending ? "Saving…" : client ? "Save changes" : "Add client"}
        </button>
      </div>
    </form>
  );
}
