import { query, queryOne } from "../db";
import { todayKL } from "../dates";
import { SYSTEM_PROMPT } from "./prompt";
import { ALL_TOOLS, PROPOSE_NAMES, runReadTool } from "./tools";
import { proposeFromTool, type ProposalSummary } from "./proposals";
import type { Block, Llm, LlmMessage } from "./llm";

export const MAX_INPUT_CHARS = 1000;
export const MAX_ITERATIONS = 6;
export const MAX_TOKENS = 4000;
export const MAX_REQUESTS_PER_HOUR = 30;
const MAX_HISTORY = 10;

export type HistoryTurn = { role: "user" | "assistant"; text: string };
export type AskResult =
  | { type: "text"; text: string }
  | { type: "card"; proposalId: string; summary: ProposalSummary; text: string; historyText: string }
  | { type: "error"; error: string };

export async function rateLimited(userId: number): Promise<boolean> {
  const r = await queryOne<{ c: string }>(
    "select count(*)::text c from assistant_usage where user_id = $1 and model <> 'mock' and created_at > now() - interval '1 hour'", [userId]);
  return Number(r?.c ?? 0) >= MAX_REQUESTS_PER_HOUR;
}

async function logUsage(userId: number, model: string, u: { input: number; output: number; cache: number }) {
  if (model === "mock") return;
  await query("insert into assistant_usage (user_id, model, input_tokens, output_tokens, cache_read_tokens) values ($1,$2,$3,$4,$5)", [userId, model, u.input, u.output, u.cache]);
}

/** Compact plain-text rendering of a proposal, kept in the chat history so follow-ups work. */
export function summaryToText(s: ProposalSummary): string {
  if (s.kind === "document") {
    const lines = [`Proposed ${s.docType} for ${s.client.name}${s.client.isNew ? " (new client)" : ""}, ${s.category ?? "no category"}.`];
    if (s.events.length) lines.push("Events: " + s.events.map((e) => `${e.label || "Event"} ${e.date}`).join("; ") + ".");
    lines.push("Items: " + s.items.map((i) => `${i.description} ${i.qty} x RM ${i.rate.toFixed(2)}`).join("; ") + ".");
    if (s.discount.value) lines.push(`Discount ${s.discount.value}${s.discount.type === "percent" ? "%" : " RM"}.`);
    if (s.tax.enabled) lines.push(`Tax ${s.tax.rate}%.`);
    lines.push(`Total RM ${s.total.toFixed(2)}.`);
    if (s.stages.length) lines.push("Stages: " + s.stages.map((x) => `${x.label} ${x.amountValue}${x.amountType === "percent" ? "%" : " RM"} due ${x.dueDate}`).join("; ") + ".");
    return lines.join(" ");
  }
  return s.title + ".";
}

const textOf = (content: Block[]) => content.filter((b) => b.type === "text").map((b) => String(b.text ?? "")).join("\n").trim();

export async function runAssistant(o: { userId: number; history: HistoryTurn[]; message: string; llm: Llm; today?: string }): Promise<AskResult> {
  const message = (o.message ?? "").trim();
  if (!message) return { type: "error", error: "Type a request first." };
  if (message.length > MAX_INPUT_CHARS) return { type: "error", error: `Please keep your request under ${MAX_INPUT_CHARS} characters.` };
  if (await rateLimited(o.userId)) return { type: "error", error: "You've reached the limit of 30 assistant requests per hour. Please try again a little later." };

  const today = o.today ?? todayKL();
  const weekday = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  const header = `Today is ${today} (${weekday}) in Asia/Kuala_Lumpur.`;

  let hist = (o.history ?? []).filter((h) => (h.role === "user" || h.role === "assistant") && typeof h.text === "string" && h.text.trim()).slice(-MAX_HISTORY);
  while (hist.length && hist[0].role !== "user") hist = hist.slice(1);
  const turns: LlmMessage[] = hist.map((h) => ({ role: h.role, content: h.text.slice(0, 2000) }));
  turns.push({ role: "user", content: message });
  turns[0] = { role: "user", content: `${header}\n\n${typeof turns[0].content === "string" ? turns[0].content : ""}` };
  // merge consecutive same-role turns defensively
  const messages: LlmMessage[] = [];
  for (const t of turns) {
    const prev = messages[messages.length - 1];
    if (prev && prev.role === t.role && typeof prev.content === "string" && typeof t.content === "string") prev.content += "\n" + t.content;
    else messages.push({ ...t });
  }

  const usage = { input: 0, output: 0, cache: 0 };
  let model = o.llm.name;
  try {
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const turn = await o.llm.turn({ system: SYSTEM_PROMPT, tools: ALL_TOOLS, messages, maxTokens: MAX_TOKENS });
      model = turn.model || model;
      usage.input += turn.usage.inputTokens; usage.output += turn.usage.outputTokens; usage.cache += turn.usage.cacheReadTokens;

      if (turn.stopReason === "refusal")
        return { type: "text", text: "Sorry, I can't help with that request. Try rephrasing it, or use the pages in the app directly." };
      if (turn.stopReason === "max_tokens")
        return { type: "error", error: "That request was too big to work out. Please try a shorter, simpler one." };

      const uses = turn.content.filter((b) => b.type === "tool_use");
      if (!uses.length) {
        const t = textOf(turn.content);
        return { type: "text", text: t || "I'm not sure what you need. Could you say it another way?" };
      }

      const results: Block[] = [];
      let card: { id: string; summary: ProposalSummary } | null = null;
      for (const u of uses) {
        const name = String(u.name);
        const input = u.input && typeof u.input === "object" ? u.input : null;
        let content: unknown;
        let isError = false;
        if (!input) { content = { ok: false, errors: ["Tool input was not a valid object."] }; isError = true; }
        else if (PROPOSE_NAMES.has(name)) {
          const r = await proposeFromTool(o.userId, name, input);
          if (r.ok) { card = { id: r.proposalId, summary: r.summary }; content = { ok: true, proposal_id: r.proposalId }; }
          else { content = { ok: false, errors: r.errors }; isError = true; }
        } else {
          try { content = await runReadTool(name, input); } catch (e) { content = { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "Tool failed" }; isError = true; }
        }
        results.push({ type: "tool_result", tool_use_id: String(u.id), content: JSON.stringify(content), ...(isError ? { is_error: true } : {}) });
      }
      if (card) return { type: "card", proposalId: card.id, summary: card.summary, text: textOf(turn.content), historyText: summaryToText(card.summary) };
      messages.push({ role: "assistant", content: turn.content });
      messages.push({ role: "user", content: results });
    }
    return { type: "error", error: "That took too many steps. Please try a simpler request." };
  } catch (e) {
    console.error("assistant error", e instanceof Error ? e.message : e);
    return { type: "error", error: "Ask Darkroom hit a problem. Please try again in a moment." };
  } finally {
    await logUsage(o.userId, model, usage).catch(() => {});
  }
}
