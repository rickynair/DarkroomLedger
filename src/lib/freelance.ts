/** Freelance section rules. Pure (no database), so the server list and the client buttons share them. */
import type { NextStep } from "./nextstep";

export type Stage = "upcoming" | "waiting" | "completed";
export const STAGES: Stage[] = ["upcoming", "waiting", "completed"];
export const STAGE_LABEL: Record<Stage, string> = { upcoming: "Upcoming", waiting: "Waiting", completed: "Completed" };

export type StageInput = { done: boolean; shootDate: string | null; photos: boolean; paid: boolean };

/** Shot already: ticked Done, or the date has passed (today in Malaysia is not past). */
export const isOver = (g: Pick<StageInput, "done" | "shootDate">, today: string) => g.done || (!!g.shootDate && g.shootDate < today);

/** A past job that is unpaid or still owes photos is Waiting even when nobody tapped Done; never Upcoming. */
export function stageOf(g: StageInput, today: string): Stage {
  if (!isOver(g, today)) return "upcoming";
  return g.photos && g.paid ? "completed" : "waiting";
}

/** Upcoming soonest first, waiting oldest first, completed newest first; undated last. */
export function compareJobs(a: { stage: Stage; date: string | null; id: number }, b: { stage: Stage; date: string | null; id: number }): number {
  if (a.stage !== b.stage) return STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage);
  if (!a.date || !b.date) return a.date ? -1 : b.date ? 1 : a.id - b.id;
  const dir = a.stage === "completed" ? -1 : 1;
  return dir * (a.date.localeCompare(b.date) || a.id - b.id);
}

export const defaultJobName = (who: string, location: string) =>
  (who && location ? `${who} · ${location}` : who ? `${who} shoot` : location || "Freelance job").slice(0, 200);

/** Whether the job name says more than "who" and "location" already do. */
export function nameAdds(name: string, who: string, location: string): boolean {
  const n = name.trim().toLowerCase();
  return !!n && ![who, location, defaultJobName(who, location), `${who} shoot`].some((x) => x.trim().toLowerCase() === n);
}

/** A real YYYY-MM-DD from the address bar, else "". */
export const dateParam = (v: string | string[] | undefined) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v) ? v : "";

/** "Sat 13 Mar"; the year is added when it is not this year. */
export function dayLabel(date: string, today: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC", ...(date.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }),
  }).replace(",", "");
}

export const shortDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export type Filter = "unpaid" | "handover" | "paid";
export type ListQuery = { tab?: string; status?: string; q?: string; ym?: string; filter?: string; view?: string; saved?: string; deleted?: string; cal?: string; gig?: string };

/** Reads the list's address, including old ?status= links. `tab` null = show every stage. */
export function readQuery(sp: ListQuery) {
  const old = sp.status === "Upcoming" ? "upcoming" : sp.status === "To invoice" || sp.status === "Awaiting payment" ? "waiting" : null;
  const given = STAGES.find((s) => s === sp.tab) ?? old;
  const q = sp.q?.trim() ?? "";
  const ym = /^(19|2\d)\d\d-(0[1-9]|1[0-2])$/.test(sp.ym ?? "") ? sp.ym! : "";
  const filter: Filter | "" = sp.filter === "unpaid" || sp.filter === "handover" || sp.filter === "paid" ? sp.filter : sp.status === "Paid" ? "paid" : "";
  const view = sp.view === "rows" ? "rows" : "";
  const filtered = !!(q || ym || filter);
  const tab: Stage | null = given ?? (filtered ? null : "upcoming");
  const href = (o: { tab?: Stage | null; view?: string; clear?: boolean; path?: string } = {}) => {
    const p = new URLSearchParams();
    const t = o.tab !== undefined ? o.tab : given;
    const v = o.view ?? view;
    if (!o.clear) {
      if (t) p.set("tab", t);
      if (q) p.set("q", q);
      if (ym) p.set("ym", ym);
      if (filter) p.set("filter", filter);
    }
    if (v) p.set("view", v);
    return `${o.path ?? "/freelance"}${p.size ? `?${p}` : ""}`;
  };
  return { tab, given, q, ym, filter, view, filtered, href };
}

/** What a job's buttons need. Plain data, passed from the server to the client. */
export type JobView = {
  id: number; name: string; who: string; location: string; date: string | null; amount: number;
  done: boolean; doneAt: string | null; photos: boolean; paid: boolean; paidDate: string | null;
  /** A sent invoice exists: its payments are the money record, not the job's own paid flag. */
  linked: boolean;
  /** Invoices that still have a balance. Paid can be tapped here only when there is exactly one. */
  openCount: number;
  invoice: { id: number; number: string; status: string; total: number } | null;
  step: NextStep | null;
  /** False = no freelance client and no name to make one from. */
  canInvoice: boolean;
  client: string;
  /** WhatsApp link (mobile) or call link, when there is a number to use. */
  reach: { kind: "whatsapp" | "call"; href: string } | null;
  lines: { description: string; amount: number }[];
  total: number;
};
