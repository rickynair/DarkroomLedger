import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { Nav } from "@/components/Nav";
import { QuickAdd } from "@/components/QuickAdd";
import { Icon, ICON } from "@/components/icons";
import { AssistantHeaderButton, AssistantLauncher } from "@/components/assistant/AssistantLauncher";
import { assistantConfigured } from "@/lib/assistant/llm";
import { APP_NAME, TAGLINE } from "@/lib/brand";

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
          <Link href="/settings" aria-label="Settings" data-testid="settings-gear" className="min-h-11 min-w-11 grid place-items-center rounded-lg text-muted hover:text-fg hover:bg-surface2"><Icon d={ICON.settings} /></Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-5 pb-32 md:pb-8 flex-1">{children}</main>
      <Nav variant="bottom" />
      <QuickAdd />
      <AssistantLauncher enabled={assistantConfigured()} />
    </>
  );
}
