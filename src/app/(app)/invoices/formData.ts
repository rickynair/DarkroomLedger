import { getCatalogForCategory, getTerms, listAllCategories, listCategories } from "@/lib/catalog";
import { clientLabel, listClients } from "@/lib/clients";
import { listBookingOptions } from "@/lib/bookings";

export type CatChip = { id: number; kind: "package" | "unit" | "addon"; name: string; price: number; unitLabel: string | null; inclusions: string[] };
export type CatalogMap = Record<number, { terms: string; chips: CatChip[] }>;

export async function loadFormData(keepCategoryId?: number | null) {
  const [clients, activeCats, bookings] = await Promise.all([listClients("", "all"), listCategories(), listBookingOptions()]);
  const categories = [...activeCats];
  if (keepCategoryId && !categories.some((c) => c.id === keepCategoryId)) {
    const kept = (await listAllCategories()).find((c) => c.id === keepCategoryId);
    if (kept) categories.push(kept);
  }
  const catalogs: CatalogMap = {};
  await Promise.all(
    categories.map(async (c) => {
      const [cat, terms] = await Promise.all([getCatalogForCategory(c.id), getTerms(c.id)]);
      const chips = [...cat.packages, ...cat.units, ...cat.addons].map((i) => ({
        id: i.id, kind: i.kind, name: i.name, price: i.price, unitLabel: i.unit_label, inclusions: i.inclusions,
      }));
      catalogs[c.id] = { terms, chips };
    }),
  );
  return {
    clients: clients.map((c) => ({ id: c.id, label: clientLabel(c), kind: c.kind ?? "own" })),
    categories: categories.map((c) => ({ id: c.id, name: c.name })),
    bookings,
    catalogs,
  };
}

import { addDaysStr, todayStr, type DocumentFull } from "@/lib/documents";
import type { FormInitial } from "./DocumentForm";

export function blankInitial(type: "invoice" | "quote", clientId: number | null = null): FormInitial {
  const today = todayStr();
  return {
    clientId, categoryId: null, bookingId: null, issueDate: today, dueDate: addDaysStr(today, type === "invoice" ? 14 : 30),
    events: [], items: [], discountType: "percent", discountValue: "0", taxEnabled: false, taxRate: "0",
    notes: "", termsText: "", stages: [],
  };
}

export function docToInitial(d: DocumentFull): FormInitial {
  return {
    clientId: d.clientId, categoryId: d.categoryId, bookingId: d.bookingId, issueDate: d.issueDate, dueDate: d.dueDate ?? "",
    events: d.events.map((e) => ({ label: e.label, eventDate: e.eventDate, startTime: e.startTime ?? "", endTime: e.endTime ?? "", venue: e.venue })),
    items: d.items.map((i) => ({ description: i.description, qty: String(i.qty), rate: String(i.rate), inclusions: i.inclusions, catalogItemId: i.catalogItemId, customised: i.customised })),
    discountType: d.discountType, discountValue: String(d.discountValue), taxEnabled: d.taxEnabled, taxRate: String(d.taxRate),
    notes: d.notes, termsText: d.termsText,
    stages: d.stages.map((s) => ({ id: s.id, label: s.label, amountType: s.amountType, amountValue: String(s.amountValue), dueDate: s.dueDate ?? "", settled: s.outstanding <= 0 && d.storedStatus !== "draft" })),
  };
}
