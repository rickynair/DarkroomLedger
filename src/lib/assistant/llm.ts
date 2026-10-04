import Anthropic from "@anthropic-ai/sdk";
import type { ToolDef } from "./tools";

export type Block = { type: string; [k: string]: unknown };
export type LlmMessage = { role: "user" | "assistant"; content: string | Block[] };
export type LlmTurn = {
  stopReason: string | null;
  content: Block[];
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens: number };
  model: string;
};
export interface Llm {
  readonly name: string;
  turn(a: { system: string; tools: ToolDef[]; messages: LlmMessage[]; maxTokens: number }): Promise<LlmTurn>;
}

export const DEFAULT_MODEL = "claude-opus-5-5";
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** True when the assistant can run: a real API key, or the deterministic mock. */
export function assistantConfigured(): boolean {
  return process.env.ASSISTANT_MOCK === "1" || !!process.env.ANTHROPIC_API_KEY;
}

type RawClient = { messages: { create(p: Record<string, unknown>): Promise<unknown> }; beta: { messages: { create(p: Record<string, unknown>): Promise<unknown> } } };
type RawMessage = { stop_reason?: string | null; content?: Block[]; model?: string; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number } };

/** Real implementation backed by the Anthropic SDK (client injectable for tests). */
export function createAnthropicLlm(client: unknown, opts: { model?: string; fallbacks?: boolean } = {}): Llm {
  const c = client as RawClient;
  const model = opts.model ?? process.env.ASSISTANT_MODEL ?? DEFAULT_MODEL;
  const useFallbacks = opts.fallbacks ?? process.env.ASSISTANT_FALLBACKS !== "off";
  return {
    name: model,
    async turn({ system, tools, messages, maxTokens }) {
      // Opus 5.5: no `thinking` (always on), no forced tool_choice, strict tools, medium effort.
      const params: Record<string, unknown> = {
        model, max_tokens: maxTokens, system, messages,
        tools: tools.map((t) => ({ ...t, strict: true })),
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
      };
      let res: unknown;
      if (useFallbacks) {
        try {
          res = await c.beta.messages.create({ ...params, betas: [FALLBACK_BETA], fallbacks: "default" });
        } catch (e) {
          const err = e as { status?: number; message?: string };
          if (err.status === 400 && /fallback|beta/i.test(err.message ?? "")) res = await c.messages.create(params);
          else throw e;
        }
      } else res = await c.messages.create(params);
      const m = res as RawMessage;
      return {
        stopReason: m.stop_reason ?? null, content: m.content ?? [], model: m.model ?? model,
        usage: { inputTokens: m.usage?.input_tokens ?? 0, outputTokens: m.usage?.output_tokens ?? 0, cacheReadTokens: m.usage?.cache_read_input_tokens ?? 0 },
      };
    },
  };
}

export function createLlm(): Llm {
  if (process.env.ASSISTANT_MOCK === "1") return createMockLlm();
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
  return createAnthropicLlm(new Anthropic());
}

/* ------------------------------ deterministic mock ------------------------------ */

type Trace = { name: string; input: Record<string, unknown>; result: Record<string, unknown> };

function lastUserText(messages: LlmMessage[]): { index: number; text: string } {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user" && typeof m.content === "string") return { index: i, text: m.content };
  }
  return { index: 0, text: "" };
}

function trace(messages: LlmMessage[], from: number): Trace[] {
  const out: Trace[] = [];
  const pending = new Map<string, { name: string; input: Record<string, unknown> }>();
  for (const m of messages.slice(from + 1)) {
    if (typeof m.content === "string") continue;
    for (const b of m.content) {
      if (b.type === "tool_use") pending.set(String(b.id), { name: String(b.name), input: (b.input ?? {}) as Record<string, unknown> });
      if (b.type === "tool_result") {
        const p = pending.get(String(b.tool_use_id));
        let result: Record<string, unknown> = {};
        try { result = JSON.parse(String(b.content)); } catch { /* ignore */ }
        if (p) out.push({ ...p, result });
      }
    }
  }
  return out;
}

const mk = (content: Block[], stop = "tool_use"): LlmTurn => ({ stopReason: stop, content, model: "mock", usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 } });
const text = (t: string) => mk([{ type: "text", text: t }], "end_turn");
const call = (name: string, input: Record<string, unknown>) => mk([{ type: "tool_use", id: `mock_${name}_${Math.random().toString(36).slice(2, 8)}`, name, input }]);

/** Deterministic stand-in for tests: understands a few simple phrases and uses the real tools. */
export function createMockLlm(): Llm {
  return {
    name: "mock",
    async turn({ messages }) {
      const { index, text: raw } = lastUserText(messages);
      const today = /Today is (\d{4}-\d{2}-\d{2})/.exec(raw)?.[1] ?? new Date().toISOString().slice(0, 10);
      const msg = raw.includes("\n\n") ? raw.slice(raw.indexOf("\n\n") + 2).trim() : raw.trim();
      const t = trace(messages, index);
      const last = t[t.length - 1];
      const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

      const inv = /^(invoice|quote)\s+(.+?)\s+for\s+(.+?)(?:\s+on\s+(\d{4}-\d{2}-\d{2}|today|tomorrow))?\s*$/i.exec(msg);
      const paid = /^(.+?)\s+paid\s+(?:RM\s*)?([\d.,]+)/i.exec(msg);

      if (/outstanding|owed|owe me/i.test(msg)) {
        if (!last) return call("summary", {});
        const r = last.result as { outstanding_total_all_time?: number; outstanding_due_in_month?: number };
        return text(`Outstanding in total: RM ${(r.outstanding_total_all_time ?? 0).toFixed(2)}. Due this month: RM ${(r.outstanding_due_in_month ?? 0).toFixed(2)}.`);
      }

      if (inv || paid) {
        const clientQ = (inv ? inv[2] : paid![1]).trim();
        if (!t.length) return call("find_clients", { query: clientQ });
        const fc = t.find((x) => x.name === "find_clients")!;
        const clients = (fc.result.clients ?? []) as { id: number; display_name: string }[];
        if (clients.length === 0) return text(`I couldn't find a client matching "${clientQ}". Who is it, or should I add a new client?`);
        if (clients.length > 1) return text(`Which client do you mean? ${clients.map((c) => c.display_name).join("; ")}`);
        const client = clients[0];

        if (paid) {
          const amount = Number(paid[2].replace(/,/g, ""));
          const fd = t.find((x) => x.name === "find_documents");
          if (!fd) return call("find_documents", { query: client.display_name, type: "invoice" });
          const docs = ((fd.result.documents ?? []) as { id: number; balance: number }[]).filter((d) => d.balance > 0);
          if (!docs.length) return text(`${client.display_name} has no unpaid invoices.`);
          if (last.name === "propose_payment") return text(`I couldn't prepare that: ${JSON.stringify(last.result.errors)}`);
          return call("propose_payment", { document_id: docs[0].id, amount, paid_date: today });
        }

        const docType = inv![1].toLowerCase();
        const want = inv![3].trim().toLowerCase();
        const when = inv![4];
        const date = when ? (when === "today" ? today : when === "tomorrow" ? addDays(today, 1) : when) : null;
        if (last.name === "propose_document") return text(`I couldn't prepare that: ${JSON.stringify(last.result.errors)}`);
        const lc = t.find((x) => x.name === "list_categories");
        if (!lc) return call("list_categories", {});
        const cats = (lc.result.categories ?? []) as { id: number; name: string }[];
        const fetched = t.filter((x) => x.name === "get_catalog");
        for (const f of fetched) {
          const all = [...((f.result.packages ?? []) as Item[]), ...((f.result.units ?? []) as Item[]), ...((f.result.addons ?? []) as Item[])];
          const hit = all.find((i) => i.name.toLowerCase().includes(want) || want.includes(i.name.toLowerCase()));
          if (hit) {
            return call("propose_document", {
              doc_type: docType, client_id: client.id, category_id: Number(f.result.category_id),
              events: date ? [{ label: "Event", date }] : [],
              items: [{ catalog_item_id: hit.id, description: hit.name, qty: 1, rate: hit.price, customised: false }],
            });
          }
        }
        const next = cats.find((c) => !fetched.some((f) => Number(f.result.category_id) === c.id));
        if (next) return call("get_catalog", { category_id: next.id });
        return text(`I couldn't find "${inv![3]}" in the catalog. What price should I use for it?`);
      }
      return text("Mock assistant: try \"invoice <client> for <package> on 2026-12-01\" or \"<client> paid RM 500\".");
    },
  };
}
type Item = { id: number; name: string; price: number };

