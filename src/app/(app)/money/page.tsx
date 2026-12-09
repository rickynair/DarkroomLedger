import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { DocList } from "../invoices/DocList";
import { EarningsView } from "./EarningsView";

type SP = { tab?: string; q?: string; status?: string; view?: string; m?: string; y?: string; mode?: string };

const TABS = [
  { k: "earnings", label: "Earnings", testid: "money-tab-earnings" },
  { k: "invoices", label: "Invoices", testid: "doc-tab-invoice" },
  { k: "quotes", label: "Quotes", testid: "doc-tab-quote" },
] as const;

/** Money = earnings + invoices + quotes, one tab each. Old /earnings, /invoices and /quotes list URLs redirect here. */
export default async function MoneyPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const tab = sp.tab === "invoices" || sp.tab === "quotes" ? sp.tab : "earnings";
  return (
    <div className="grid gap-4 min-w-0">
      <h1 className="page-title">Money</h1>
      <div role="tablist" aria-label="Money" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface2 border border-line">
        {TABS.map((t) => (
          <Link key={t.k} role="tab" aria-selected={tab === t.k} href={`/money?tab=${t.k}`} data-testid={t.testid}
            className={`min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${tab === t.k ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-muted"}`}>{t.label}</Link>
        ))}
      </div>
      {tab === "earnings" ? <EarningsView sp={sp} />
        : <DocList type={tab === "invoices" ? "invoice" : "quote"} q={sp.q?.trim() ?? ""} status={sp.status?.trim() ?? ""} />}
    </div>
  );
}
