"use server";
import { requireSession } from "@/lib/auth";
import { searchAll, type SearchGroup } from "@/lib/search";

export async function searchAction(q: string): Promise<SearchGroup[]> {
  await requireSession();
  return searchAll(typeof q === "string" ? q : "");
}
