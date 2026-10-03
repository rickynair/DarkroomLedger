import { requireSession } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { SettingsForm, type Profile } from "./SettingsForm";

export default async function SettingsPage() {
  await requireSession();
  const profile = (await queryOne<Profile>(
    `select name, registration_no, address, phone, email, logo_data, bank_name, bank_account_name, bank_account_no, payment_notes
     from business_profile where id = 1`,
  )) ?? {
    name: "", registration_no: "", address: "", phone: "", email: "", logo_data: null,
    bank_name: "", bank_account_name: "", bank_account_no: "", payment_notes: "",
  };
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">Settings</h1>
      <SettingsForm profile={profile} />
    </div>
  );
}
