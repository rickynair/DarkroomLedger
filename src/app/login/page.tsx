import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { THEME_COOKIE, isTheme } from "@/lib/themes";
import { queryOne } from "@/lib/db";
import { createSession, getSession } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { APP_NAME, TAGLINE } from "@/lib/brand";
import { attemptKeys, clearFailures, lockedMinutes, recordFailure } from "@/lib/throttle";

// Compared against when the email is unknown, so response time doesn't reveal whether an account exists.
const DUMMY_HASH = "$2b$10$9dZuSCjDLD.iR9ucvqmiJeBnSOVhK7nRz22TSLN4kengB9x.yrn1S";

async function login(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const keys = await attemptKeys(email);
  const locked = await lockedMinutes(keys);
  if (locked) redirect(`/login?error=locked&mins=${locked}`);
  const user = await queryOne<{ id: number; email: string; password_hash: string; theme?: string }>(
    "select * from users where email = $1",
    [email],
  );
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) {
    await recordFailure(keys);
    const nowLocked = await lockedMinutes(keys);
    redirect(nowLocked ? `/login?error=locked&mins=${nowLocked}` : "/login?error=1");
  }
  await clearFailures(keys);
  await createSession(user.id, user.email);
  if (isTheme(user.theme)) (await cookies()).set(THEME_COOKIE, user.theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  redirect("/");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; mins?: string }> }) {
  if (await getSession()) redirect("/");
  const { error, mins } = await searchParams;
  const m = Math.min(Math.max(Math.floor(Number(mins)) || 1, 1), 15);
  return (
    <div className="flex-1 flex items-center justify-center px-4 py-10">
      <form action={login} className="card w-full max-w-sm space-y-4">
        <div className="flex flex-col items-center gap-2 pb-2">
          <Logo size={48} />
          <h1 className="text-xl font-bold">{APP_NAME}</h1>
          <p className="text-sm text-amber">{TAGLINE}</p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-bad">
            {error === "locked" ? `Too many attempts. Try again in ${m} minute${m === 1 ? "" : "s"}.` : "Incorrect email or password."}
          </p>
        )}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required autoComplete="username" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" className="input" />
        </div>
        <button className="btn w-full" type="submit">Sign in</button>
      </form>
    </div>
  );
}
