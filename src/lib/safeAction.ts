import { unstable_rethrow } from "next/navigation";

// The reply can be lost after the job was saved, so don't invite a blind retry.
export const OFFLINE = "Couldn't confirm the save. What you typed is still here. Check your connection, then check your list before saving again.";

/** Wraps a form action so a dropped connection becomes an error on the form instead of the error page (which loses what was typed).
 *  Redirects still go through. */
export function keepForm<S extends { error?: string } | null>(action: (prev: S, fd: FormData) => Promise<S>) {
  return async (prev: S, fd: FormData): Promise<S> => {
    try { return await action(prev, fd); } catch (e) {
      unstable_rethrow(e);
      return { error: OFFLINE } as S;
    }
  };
}
