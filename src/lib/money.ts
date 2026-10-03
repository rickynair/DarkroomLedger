export const rm = (n: number | string | null | undefined) =>
  "RM " +
  Number(n ?? 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export type DiscountType = "percent" | "amount";

export type TotalsInput = {
  items: { qty: number | string; rate: number | string }[];
  discountType: DiscountType;
  discountValue: number | string;
  taxEnabled: boolean;
  taxRate: number | string;
};

/** Single source of truth for document maths (UI, server and PDF all use this). */
export function computeTotals(i: TotalsInput) {
  const subtotal = round2(i.items.reduce((s, it) => s + Number(it.qty) * Number(it.rate), 0));
  const dv = Number(i.discountValue) || 0;
  const discount = round2(
    Math.min(subtotal, i.discountType === "percent" ? (subtotal * dv) / 100 : dv),
  );
  const afterDiscount = round2(subtotal - discount);
  const tax = i.taxEnabled ? round2((afterDiscount * (Number(i.taxRate) || 0)) / 100) : 0;
  return { subtotal, discount, afterDiscount, tax, total: round2(afterDiscount + tax) };
}

export type StageInput = { amount_type: "percent" | "amount"; amount_value: number | string };

export function stageAmount(total: number, s: StageInput) {
  const v = Number(s.amount_value) || 0;
  return round2(s.amount_type === "percent" ? (total * v) / 100 : v);
}
