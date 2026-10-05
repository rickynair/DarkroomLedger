export const ALBUM_STATUSES = ["none", "designing", "proof_sent", "approved", "printing", "ready", "collected"] as const;
export type AlbumStatus = (typeof ALBUM_STATUSES)[number];
export const ALBUM_LABELS: Record<AlbumStatus, string> = {
  none: "Not started", designing: "Designing", proof_sent: "Proof sent", approved: "Approved", printing: "Printing", ready: "Ready", collected: "Collected",
};
