/** What the client should put as the transfer reference so the owner can match it: optional prefix + invoice number. */
export function paymentReference(prefix: string | null | undefined, number: string): string {
  return `${(prefix ?? "").trim()}${number}`;
}
