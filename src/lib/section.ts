import type { JobKind } from "./jobs";

/** Remembers the last section visited, so /jobs can open it. Written by the browser (see NavEffects), read by /jobs. */
export const SECTION_COOKIE = "dl_section";

export type Query = Record<string, string | string[] | undefined>;

/** `path` with the incoming query string kept, minus the `omit` keys. */
export function withQuery(path: string, sp: Query, omit: string[] = []): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (v === undefined || omit.includes(k)) continue;
    for (const x of [v].flat()) p.append(k, x);
  }
  return p.size ? `${path}${path.includes("?") ? "&" : "?"}${p}` : path;
}

export const newJobHref = (kind: JobKind) => `/jobs/new?kind=${kind}`;
