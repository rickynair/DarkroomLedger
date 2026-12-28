import { createHmac, timingSafeEqual } from "node:crypto";

/** Unguessable link token for one document: HMAC of its id with AUTH_SECRET. No database column, nothing to rotate. */
export function shareToken(docId: number): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`share:${docId}`).digest("base64url").slice(0, 32);
}

export function verifyShareToken(docId: number, token: string): boolean {
  try {
    const a = Buffer.from(shareToken(docId)), b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch { return false; }
}

/** Page the client opens (no login): summary, payment details and, for a sent quote, "Accept quote". */
export const sharePath = (docId: number) => `/view/${docId}/${shareToken(docId)}`;

/** The same document as a bare PDF (no login). */
export const sharePdfPath = (docId: number) => `/share/${docId}/${shareToken(docId)}`;
