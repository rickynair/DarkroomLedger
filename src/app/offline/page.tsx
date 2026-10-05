import { Logo } from "@/components/Logo";
import { APP_NAME } from "@/lib/brand";

export const metadata = { title: `Offline — ${APP_NAME}` };

export default function OfflinePage() {
  return (
    <div className="flex-1 flex items-center justify-center px-4 py-10">
      <div className="card w-full max-w-sm space-y-3 text-center">
        <div className="flex justify-center"><Logo size={48} /></div>
        <h1 className="text-xl font-bold">You&apos;re offline</h1>
        <p className="text-sm text-muted">You&apos;re offline — reconnect to see your latest data.</p>
      </div>
    </div>
  );
}
