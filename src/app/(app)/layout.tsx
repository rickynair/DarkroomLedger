import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { BottomBar, NavEffects, Sidebar } from "@/components/Nav";
import { ToastProvider } from "@/components/ui/Toast";
import { SearchButton } from "@/components/search/SearchButton";
import { QuickAdd } from "@/components/QuickAdd";
import { Icon, ICON } from "@/components/icons";
import { AssistantHeaderButton, AssistantLauncher } from "@/components/assistant/AssistantLauncher";
import { assistantConfigured } from "@/lib/assistant/llm";
import { APP_NAME } from "@/lib/brand";
import { queryOne } from "@/lib/db";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const biz = await queryOne<{ name: string }>("select name from business_profile where id = 1");
  return (
    <ToastProvider>
      <a href="#content" className="sr-only focus:not-sr-only focus:!fixed focus:top-2 focus:left-2 focus:z-50 focus:!px-4 focus:!py-3 focus:bg-surface focus:border focus:border-line focus:rounded-lg text-sm font-semibold">Skip to content</a>
      <div className="flex-1 flex">
        <Sidebar name={biz?.name?.trim() || APP_NAME} />
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="group/top sticky top-0 z-30 bg-bg border-b border-line">
            <div className="px-4 h-14 flex items-center justify-end gap-2 md:gap-4">
              <Link href="/" aria-label={APP_NAME} className="flex items-center gap-2 min-w-0 min-h-11 mr-auto md:hidden">
                <Logo />
                <span className="font-bold text-sm truncate max-[430px]:group-has-[[data-testid=quick-add]]/top:hidden">{APP_NAME}</span>
              </Link>
              <SearchButton />
              <AssistantHeaderButton />
              <Link href="/settings" aria-label="Settings" data-testid="settings-gear" className="min-h-11 min-w-11 shrink-0 grid place-items-center rounded-lg text-muted hover:text-fg hover:bg-surface2"><Icon d={ICON.settings} /></Link>
              <QuickAdd />
            </div>
          </header>
          <main id="content" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 md:px-6 py-5 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-10 flex-1 outline-none">{children}</main>
        </div>
      </div>
      <BottomBar />
      <NavEffects />
      <AssistantLauncher enabled={assistantConfigured()} />
    </ToastProvider>
  );
}
