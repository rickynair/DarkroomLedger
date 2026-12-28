// Rule-based parser for a pasted WhatsApp enquiry / job offer. No AI call, no cost, runs in the browser. Pure.
export type ParsedMessage = {
  title: string; date: string; startTime: string; endTime: string; location: string; amount: string; phone: string; notes: string;
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : "";
};

/** First date in the text. Understands "15 Jan 2027", "15th January", "Jan 15, 2027", "15/1/2027", "15-01-27". A missing year means the next time that date comes round after `today`. */
export function findDate(text: string, today: string): string {
  const ty = Number(today.slice(0, 4));
  const withYear = (m: number, d: number, y?: number) => {
    if (y !== undefined) return iso(y < 100 ? 2000 + y : y, m, d);
    const a = iso(ty, m, d);
    return a && a >= today ? a : iso(ty + 1, m, d);
  };
  const mon = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
  let m = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/]+${mon}\\.?(?:[\\s,\\-/]+(\\d{4}))?\\b`, "i"));
  if (m) return withYear(MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, Number(m[1]), m[3] ? Number(m[3]) : undefined);
  m = text.match(new RegExp(`\\b${mon}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, "i"));
  if (m) return withYear(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, Number(m[2]), m[3] ? Number(m[3]) : undefined);
  m = text.match(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})\b/);
  if (m) return withYear(Number(m[2]), Number(m[1]), Number(m[3]));
  m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  return "";
}

const to24 = (h: number, mi: number, ap: string | undefined, fallbackPm: boolean) => {
  let hh = h;
  const pm = ap ? /p/i.test(ap) : fallbackPm;
  if (pm && hh < 12) hh += 12;
  if (!pm && hh === 12) hh = 0;
  return `${pad(hh)}:${pad(mi)}`;
};

/** "10am-2pm", "3pm", "10.30 am to 1.30 pm", "1500hrs". Returns 24h HH:MM, end may be empty. */
export function findTimes(text: string): { start: string; end: string } {
  const range = text.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|—|to|until|till)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i);
  if (range) {
    const endPm = /p/i.test(range[6]);
    const startAp = range[3] ?? range[6];
    let s = to24(Number(range[1]), Number(range[2] ?? 0), startAp, endPm);
    const e = to24(Number(range[4]), Number(range[5] ?? 0), range[6], endPm);
    if (!range[3] && s > e) s = to24(Number(range[1]), Number(range[2] ?? 0), "am", false);
    return { start: s, end: e };
  }
  const one = text.match(/\b(?:at\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i);
  if (one) return { start: to24(Number(one[1]), Number(one[2] ?? 0), one[3], false), end: "" };
  const h = text.match(/\b([01]\d|2[0-3])([0-5]\d)\s*(?:hrs|h)\b/i);
  if (h) return { start: `${h[1]}:${h[2]}`, end: "" };
  return { start: "", end: "" };
}

/** Amount after RM / MYR, or before "ringgit". "RM 1,200", "RM800.50", "rm 1.2k" (k = thousand). */
export function findAmount(text: string): string {
  const m = text.match(/\b(?:rm|myr)\s*([0-9][0-9,]*(?:\.\d{1,2})?)\s*(k\b)?/i) ?? text.match(/\b([0-9][0-9,]*(?:\.\d{1,2})?)\s*(k\b)?\s*(?:ringgit|myr)\b/i);
  if (!m) return "";
  let n = Number(m[1].replace(/,/g, ""));
  if (m[2]) n *= 1000;
  return Number.isFinite(n) && n > 0 ? String(Math.round(n * 100) / 100) : "";
}

/** First Malaysian-looking mobile number. */
export function findPhone(text: string): string {
  const m = text.match(/(?:\+?60|0)\s*1\d(?:[\s-]?\d){7,8}/);
  return m ? m[0].replace(/\s+/g, " ").trim() : "";
}

/** "Venue: X", "Location - X", "at X" (when X looks like a place, not a time). */
export function findLocation(text: string): string {
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*[*_>\-•]*\s*(?:venue|location|loc|place|lokasi|tempat)\s*[:：\-–]\s*(.+)$/i);
    if (m) return m[1].replace(/[*_]/g, "").trim().slice(0, 300);
  }
  const at = text.match(/\b(?:at|@|di)\s+((?:the\s+)?[A-Z][^\n,.;]{2,60})/);
  if (at && !/^\d/.test(at[1]) && !/\b(am|pm)\b/i.test(at[1])) return at[1].trim();
  return "";
}

/** Job title: "Name - type" from labelled lines, else the first short line of the message. */
function findTitle(text: string): string {
  const get = (re: RegExp) => text.match(re)?.[1].replace(/[*_]/g, "").trim() ?? "";
  const name = get(/^\s*(?:(?:hi|hello|hai)[!,.\s]*)?[*_>\-•]*\s*(?:name|nama|client)\s*[:：\-–]\s*(.+)$/im);
  const kind = get(/^\s*[*_>\-•]*\s*(?:event|type|occasion|package|job|shoot|jenis)\s*[:：\-–]\s*(.+)$/im);
  if (name || kind) return [name, kind].filter(Boolean).join(" - ").slice(0, 200);
  const first = text.split(/\r?\n/).map((l) => l.replace(/^\[[^\]]*\]\s*[^:]{1,40}:\s*/, "").trim()).find((l) => l.length > 2 && !/^(hi|hello|hai|salam|assalamualaikum)\b[\s,!.]*$/i.test(l));
  return (first ?? "").replace(/^(hi|hello|hai)[,\s]+/i, "").slice(0, 80);
}

export function parseMessage(text: string, today: string): ParsedMessage {
  const t = text.replace(/ /g, " ");
  const times = findTimes(t);
  return {
    title: findTitle(t), date: findDate(t, today), startTime: times.start, endTime: times.end,
    location: findLocation(t), amount: findAmount(t), phone: findPhone(t), notes: t.trim().slice(0, 3900),
  };
}

/** The pasted-message fields carried in the URL (from the paste box). Anything malformed is ignored. */
export function readPm(raw?: string): ParsedMessage | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    const str = (k: string, n: number) => (typeof o[k] === "string" ? o[k].slice(0, n) : "");
    return { title: str("title", 200), date: /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : "", startTime: /^\d{2}:\d{2}$/.test(o.startTime) ? o.startTime : "", endTime: /^\d{2}:\d{2}$/.test(o.endTime) ? o.endTime : "", location: str("location", 300), amount: /^\d+(\.\d+)?$/.test(o.amount) ? o.amount : "", phone: str("phone", 40), notes: str("notes", 3900) };
  } catch { return null; }
}
