// Client-safe (no db import): used by the cost form and the costs library.
export const COST_KINDS = ["freelancer", "editor", "vendor", "other"] as const;
export type CostKind = (typeof COST_KINDS)[number];
