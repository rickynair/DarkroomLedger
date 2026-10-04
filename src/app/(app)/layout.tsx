import Link from "next/link";
import { requireSession, destroySession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { Nav } from "@/components/Nav";
import { AssistantHeaderButton, AssistantLauncher } from "@/components/assistant/AssistantLauncher";
import { assistantConfigured } from "@/lib/assistant/llm";
import { APP_NAME, TAGLINE } from "@/lib/brand";

async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return (
    <>
      <header className="sticky top-0 z-20 bg-bg/95 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-5xl px-4 h-14 flex items-center gap-4">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <Logo />
            <span className="leading-tight">
              <span className="block font-bold text-sm">{APP_NAME}</span>
              <span className="block text-[10px] text-muted">{TAGLINE}</span>
            </span>
          </Link>
          <div className="flex-1"><Nav variant="top" /></div>
          <AssistantHeaderButton />
          <form action={logout}><button className="text-xs text-muted hover:text-fg min-h-11 px-2">Log out</button></form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-5 pb-24 md:pb-8 flex-1">{children}</main>
      <Nav variant="bottom" />
      <AssistantLauncher enabled={assistantConfigured()} />
    </>
  );
}
