import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { currentTheme } from "@/lib/theme";
import { logoutAction } from "@/components/nav-actions";
import { SettingsForm, type Profile } from "./SettingsForm";
import { ThemePicker } from "./ThemePicker";
import { PasswordForm } from "./PasswordForm";
import { LogoutAllButton } from "./LogoutAllButton";
import { NumberingForm } from "./NumberingForm";
import { DepositDefaultsForm } from "./DepositDefaultsForm";
import { getDepositDefaults } from "@/lib/deposit";
import { query } from "@/lib/db";
import { BackupExtras } from "./BackupExtras";
import { AccountantCard } from "./AccountantCard";
import { GoogleCalendarCard } from "./GoogleCalendarCard";
import { EnquiryLinkCard } from "./EnquiryLinkCard";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ gcal?: string; advanced?: string }> }) {
  const { gcal, advanced } = await searchParams;
  const session = await requireSession();
  const theme = await currentTheme();
  const deposit = await getDepositDefaults();
  const counters = await query<{ key: string; value: number }>("select key, value from counters where key in ('invoice','quote')");
  const next = (k: string) => (counters.find((c) => c.key === k)?.value ?? 0) + 1;
  const profile = (await queryOne<Profile>(
    `select name, registration_no, address, phone, email, logo_data, bank_name, bank_account_name, bank_account_no, payment_notes,
            duitnow_id, payment_reference_prefix, length(duitnow_qr_data) as duitnow_qr_len
     from business_profile where id = 1`,
  )) ?? {
    name: "", registration_no: "", address: "", phone: "", email: "", logo_data: null,
    bank_name: "", bank_account_name: "", bank_account_no: "", payment_notes: "",
    duitnow_id: "", payment_reference_prefix: "", duitnow_qr_len: null,
  };
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">Settings</h1>

      <SettingsForm profile={profile} />

      <GoogleCalendarCard flash={gcal} />

      <section className="card grid gap-3" aria-labelledby="set-more">
        <h2 id="set-more" className="font-semibold">Backups</h2>
        <a href="/settings/backup" className="btn btn-ghost justify-start" data-testid="settings-backup" download>Download my data (backup)</a>
        <p className="text-xs text-muted">The backup is a JSON file with all your business data: clients, documents, payments, bookings, costs, expenses and freelance jobs. It does not include passwords.</p>
        <BackupExtras />
      </section>

      <details className="grid gap-4" open={!!advanced} data-testid="settings-advanced">
        <summary className="card cursor-pointer min-h-11 flex items-center font-semibold">Advanced</summary>
        <div className="grid gap-4 mt-4">
      <section className="card grid gap-3" aria-labelledby="set-theme">
        <h2 id="set-theme" className="font-semibold">Theme</h2>
        <ThemePicker initial={theme} />
      </section>
      <section className="card grid gap-3" aria-labelledby="set-account">
        <h2 id="set-account" className="font-semibold">Account</h2>
        <p className="text-sm text-muted">Signed in as <span className="text-fg" data-testid="settings-account-email">{session.email}</span></p>
        <details>
          <summary className="cursor-pointer min-h-11 flex items-center text-sm" data-testid="settings-password-toggle">Change password</summary>
          <div className="pt-2"><PasswordForm /></div>
        </details>
        <form action={logoutAction}>
          <button type="submit" className="btn btn-ghost w-full sm:w-auto text-badtext" data-testid="settings-logout">Log out</button>
        </form>
        <LogoutAllButton />
      </section>
      <section className="card grid gap-3" aria-labelledby="set-deposit">
        <h2 id="set-deposit" className="font-semibold">Defaults</h2>
        <DepositDefaultsForm percent={deposit.percent} termsDays={deposit.termsDays} />
      </section>
      <section className="card grid gap-3" aria-labelledby="set-num">
        <h2 id="set-num" className="font-semibold">Invoice &amp; quote numbers</h2>
        <NumberingForm nextInvoice={next("invoice")} nextQuote={next("quote")} />
      </section>
      <EnquiryLinkCard />

      <section className="card grid gap-3" aria-labelledby="set-docs">
        <h2 id="set-docs" className="font-semibold">Documents &amp; records</h2>
        <Link href="/catalog/terms" className="btn btn-ghost justify-start" data-testid="settings-terms">Edit terms &amp; conditions</Link>
        <Link href="/settings/activity" className="btn btn-ghost justify-start" data-testid="settings-activity">Activity log</Link>
        <Link href="/gigs/fix" className="btn btn-ghost justify-start" data-testid="settings-gigs-fix">Tidy up freelance roles &amp; photo status</Link>
      </section>
      <AccountantCard />
        </div>
      </details>
    </div>
  );
}
