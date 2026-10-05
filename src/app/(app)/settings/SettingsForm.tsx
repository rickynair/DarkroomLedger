"use client";
import { useActionState, useState } from "react";
import { saveSettings } from "./actions";

export type Profile = {
  name: string; registration_no: string; address: string; phone: string; email: string; logo_data: string | null;
  bank_name: string; bank_account_name: string; bank_account_no: string; payment_notes: string;
  duitnow_id: string; payment_reference_prefix: string; duitnow_qr_len: number | null;
};

export function SettingsForm({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState(saveSettings, null);
  const fe = state?.fieldErrors ?? {};
  const [vals, setVals] = useState<Record<string, string>>(() => ({
    name: profile.name, registration_no: profile.registration_no, address: profile.address, phone: profile.phone, email: profile.email,
    bank_name: profile.bank_name, bank_account_name: profile.bank_account_name,
    bank_account_no: profile.bank_account_no, payment_notes: profile.payment_notes,
    duitnow_id: profile.duitnow_id, payment_reference_prefix: profile.payment_reference_prefix,
  }));
  const [preview, setPreview] = useState<string | null>(profile.logo_data);
  const [removed, setRemoved] = useState(false);
  const [clientErr, setClientErr] = useState("");
  const [qrPreview, setQrPreview] = useState<string | null>(profile.duitnow_qr_len ? `/duitnow-qr?v=${profile.duitnow_qr_len}` : null);
  const [qrRemoved, setQrRemoved] = useState(false);
  const [qrErr, setQrErr] = useState("");

  const field = (key: keyof Profile, label: string, o: { type?: string; textarea?: boolean; auto?: string } = {}) => {
    const id = `settings-${key.replace(/_/g, "-")}`;
    const common = {
      id, name: key, value: vals[key] ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setVals((p) => ({ ...p, [key]: e.target.value })), "data-testid": id, autoComplete: o.auto,
      "aria-invalid": fe[key] ? true : undefined, "aria-describedby": fe[key] ? `${id}-err` : undefined,
    };
    return (
      <div>
        <label htmlFor={id} className="label">{label}</label>
        {o.textarea ? <textarea {...common} rows={3} className="textarea" /> : <input {...common} type={o.type ?? "text"} className="input" />}
        {fe[key] && <p id={`${id}-err`} role="alert" className="text-bad text-sm mt-1">{fe[key]}</p>}
      </div>
    );
  };

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setClientErr("");
    if (!f) { setPreview(profile.logo_data); return; }
    if (f.size > 500 * 1024) { setClientErr("Logo must be 500KB or smaller."); e.target.value = ""; return; }
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) { setClientErr("Logo must be a PNG, JPEG or WebP image."); e.target.value = ""; return; }
    setRemoved(false);
    const rd = new FileReader();
    rd.onload = () => setPreview(String(rd.result));
    rd.readAsDataURL(f);
  }

  function onQr(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setQrErr("");
    if (!f) { setQrPreview(profile.duitnow_qr_len ? `/duitnow-qr?v=${profile.duitnow_qr_len}` : null); return; }
    if (f.size > 500 * 1024) { setQrErr("QR image must be 500KB or smaller."); e.target.value = ""; return; }
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) { setQrErr("QR image must be a PNG, JPEG or WebP image."); e.target.value = ""; return; }
    setQrRemoved(false);
    const rd = new FileReader();
    rd.onload = () => setQrPreview(String(rd.result));
    rd.readAsDataURL(f);
  }

  return (
    <form action={action} className="grid gap-4">
      {state?.ok && <p role="status" data-testid="settings-saved" className="card text-ok text-sm">Settings saved.</p>}
      {state?.error && <p role="alert" data-testid="settings-error" className="card text-bad text-sm">{state.error}</p>}

      <section className="card grid gap-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Business profile</h2>
        <div className="md:col-span-2">{field("name", "Business name", { auto: "organization" })}</div>
        <div className="md:col-span-2">{field("registration_no", "Business registration no. (SSM)")}</div>
        <div className="md:col-span-2">{field("address", "Address", { textarea: true })}</div>
        {field("phone", "Phone", { type: "tel" })}
        {field("email", "Email", { type: "email" })}
      </section>

      <section className="card grid gap-3">
        <h2 className="font-semibold">Logo</h2>
        <div className="flex items-start gap-4 flex-wrap">
          <div className="size-24 shrink-0 rounded-lg border border-line bg-surface2 grid place-items-center overflow-hidden">
            {preview && !removed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Logo preview" data-testid="settings-logo-preview" className="max-h-full max-w-full object-contain" />
            ) : <span className="text-xs text-muted">No logo</span>}
          </div>
          <div className="grid gap-2 min-w-0 flex-1 basis-56">
            <label htmlFor="settings-logo" className="label !mb-0">Upload logo (PNG, JPEG or WebP, max 500KB)</label>
            <input id="settings-logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp"
              data-testid="settings-logo" onChange={onFile} className="text-sm min-h-11 w-full max-w-full min-w-0 file:mr-3 file:min-h-11 file:px-3 file:rounded-lg file:border file:border-line file:bg-transparent file:text-fg" />
            {(profile.logo_data || preview) && (
              <label className="flex items-center gap-2 min-h-11 text-sm">
                <input type="checkbox" data-testid="settings-logo-remove" className="size-5" checked={removed}
                  onChange={(e) => setRemoved(e.target.checked)} />
                Remove logo
              </label>
            )}
          </div>
        </div>
        {removed && <input type="hidden" name="remove_logo" value="1" />}
        {(clientErr || fe.logo) && <p role="alert" data-testid="settings-logo-error" className="text-bad text-sm">{clientErr || fe.logo}</p>}
      </section>

      <section className="card grid gap-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Bank details</h2>
        {field("bank_name", "Bank name")}
        {field("bank_account_name", "Account name")}
        {field("bank_account_no", "Account number")}
        <div className="md:col-span-2">{field("payment_notes", "Payment notes", { textarea: true })}</div>
      </section>

      <section className="card grid gap-4 md:grid-cols-2" aria-labelledby="set-duitnow">
        <div className="md:col-span-2">
          <h2 id="set-duitnow" className="font-semibold">Pay-by-DuitNow</h2>
          <p className="text-xs text-muted">Shown on unpaid invoice PDFs and in WhatsApp reminders so clients can pay in one scan.</p>
        </div>
        {field("duitnow_id", "DuitNow ID (phone, NRIC or business reg. no.)")}
        {field("payment_reference_prefix", "Payment reference prefix (optional)")}
        <div className="md:col-span-2 flex items-start gap-4 flex-wrap">
          <div className="size-24 shrink-0 rounded-lg border border-line bg-surface2 grid place-items-center overflow-hidden">
            {qrPreview && !qrRemoved ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrPreview} alt="DuitNow QR preview" data-testid="settings-qr-preview" className="max-h-full max-w-full object-contain" />
            ) : <span className="text-xs text-muted">No QR</span>}
          </div>
          <div className="grid gap-2 min-w-0 flex-1 basis-56">
            <label htmlFor="settings-duitnow-qr" className="label !mb-0">Upload your DuitNow QR (PNG, JPEG or WebP, max 500KB)</label>
            <input id="settings-duitnow-qr" name="duitnow_qr" type="file" accept="image/png,image/jpeg,image/webp"
              data-testid="settings-duitnow-qr" onChange={onQr} className="text-sm min-h-11 w-full max-w-full min-w-0 file:mr-3 file:min-h-11 file:px-3 file:rounded-lg file:border file:border-line file:bg-transparent file:text-fg" />
            {(profile.duitnow_qr_len || qrPreview) && (
              <label className="flex items-center gap-2 min-h-11 text-sm">
                <input type="checkbox" data-testid="settings-qr-remove" className="size-5" checked={qrRemoved}
                  onChange={(e) => setQrRemoved(e.target.checked)} />
                Remove QR
              </label>
            )}
          </div>
        </div>
        {qrRemoved && <input type="hidden" name="remove_duitnow_qr" value="1" />}
        {(qrErr || fe.duitnow_qr) && <p role="alert" data-testid="settings-qr-error" className="md:col-span-2 text-bad text-sm">{qrErr || fe.duitnow_qr}</p>}
      </section>

      <div className="action-bar flex sm:justify-end">
        <button type="submit" disabled={pending} data-testid="settings-save" className="btn w-full sm:w-auto">
          {pending ? "Saving…" : "Save settings"}
        </button>
      </div>
    </form>
  );
}
