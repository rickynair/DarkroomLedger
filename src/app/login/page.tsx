import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { THEME_COOKIE, isTheme } from "@/lib/themes";
import { queryOne } from "@/lib/db";
import { createSession, getSession } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { APP_NAME, TAGLINE } from "@/lib/brand";

async function login(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const user = await queryOne<{ id: number; email: string; password_hash: string; theme?: string }>(
    "select * from users where email = $1",
    [email],
  );
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    redirect("/login?error=1");
  }
  await createSession(user.id, user.email);
  if (isTheme(user.theme)) (await cookies()).set(THEME_COOKIE, user.theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  redirect("/");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getSession()) redirect("/");
  const { error } = await searchParams;
  return (
    <div className="flex-1 flex items-center justify-center px-4 py-10">
      <form action={login} className="card w-full max-w-sm space-y-4">
        <div className="flex flex-col items-center gap-2 pb-2">
          <Logo size={48} />
          <h1 className="text-xl font-bold">{APP_NAME}</h1>
          <p className="text-sm text-amber">{TAGLINE}</p>
        </div>
        {error && <p role="alert" className="text-sm text-bad">Incorrect email or password.</p>}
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
