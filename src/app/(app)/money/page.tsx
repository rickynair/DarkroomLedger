import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { DocList } from "../invoices/DocList";
import { EarningsView } from "./EarningsView";
import { yearProgress } from "@/lib/earnings";
import { GoalCard } from "@/components/dashboard/HomeCharts";
import { Icon, ICON } from "@/components/icons";
import { TargetForm } from "../TargetForm";
import { AccountantCard } from "../settings/AccountantCard";
import { dashboardData } from "@/lib/dashboard";
import { AgeingBars, BigAmount } from "@/components/dashboard/HomeCharts";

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
  const [goal, dash] = tab === "earnings" ? await Promise.all([yearProgress(), dashboardData()]) : [null, null];
  return (
    <div className="grid gap-4 min-w-0">
      <h1 className="page-title">Money</h1>
      <div role="tablist" aria-label="Money" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface2 border border-line">
        {TABS.map((t) => (
          <Link key={t.k} role="tab" aria-selected={tab === t.k} href={`/money?tab=${t.k}`} data-testid={t.testid}
            className={`min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${tab === t.k ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-muted"}`}>{t.label}</Link>
        ))}
      </div>
      {goal && (
        <details className="card" data-testid="home-goal">
          <summary className="font-semibold cursor-pointer min-h-11 flex items-center">Yearly goal</summary>
          <div className="grid gap-3 mt-2"><GoalCard {...goal} icon={<Icon d={ICON.target} />} /><TargetForm current={goal.target} /></div>
        </details>
      )}
      {dash && (
        <details className="card" data-testid="money-ageing-activity">
          <summary className="font-semibold cursor-pointer min-h-11 flex items-center">Unpaid by age &amp; recent activity</summary>
          <div className="grid gap-3 mt-2">
            <AgeingBars buckets={dash.ageing} />
            <ul className="grid gap-2 list-none p-0 m-0" data-testid="home-activity">
              {dash.activity.length === 0 && <li className="text-sm text-muted">No payments or expenses yet.</li>}
              {dash.activity.map((a, i) => (
                <li key={i}>
                  <Link href={a.href} className="flex items-center gap-3 min-h-11 hover:bg-surface2 rounded-lg" data-testid={`activity-${a.kind}`}>
                    <span className="grid min-w-0 grow"><span className="font-semibold truncate">{a.title}</span><span className="text-xs text-muted truncate">{a.sub}</span></span>
                    <span className={`font-bold shrink-0 ${a.kind === "in" ? "text-ok" : ""}`}>{a.kind === "in" ? "+" : "\u2212"}<BigAmount value={a.amount} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </details>
      )}
      {tab === "earnings" ? <EarningsView sp={sp} />
        : <DocList type={tab === "invoices" ? "invoice" : "quote"} q={sp.q?.trim() ?? ""} status={sp.status?.trim() ?? ""} />}
      {tab === "earnings" && <AccountantCard />}
    </div>
  );
}
