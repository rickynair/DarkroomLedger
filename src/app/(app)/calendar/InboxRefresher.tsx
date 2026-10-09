"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Refreshes the saved "N entries to add" count in the background (Home never waits for Google), then re-renders. */
export function InboxRefresher() {
  const router = useRouter();
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/api/google/pending", { signal: ctl.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j) router.refresh(); })
      .catch(() => {});
    return () => ctl.abort();
  }, [router]);
  return null;
}
