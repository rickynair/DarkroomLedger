import { setQuoteStatus } from "./documents";

/** STAND-IN for slice A's shared accept function; replaced at merge. Throws DocError. */
export async function acceptQuote(docId: number, by: "owner" | "client"): Promise<void> {
  void by;
  await setQuoteStatus(docId, "accepted");
}
