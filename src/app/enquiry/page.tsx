import type { Metadata } from "next";
import { query } from "@/lib/db";
import { Logo } from "@/components/Logo";
import { EnquiryForm } from "./EnquiryForm";

export const metadata: Metadata = { title: "Enquiry", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function EnquiryPage() {
  const [biz, cats] = await Promise.all([
    query<{ name: string }>("select name from business_profile where id = 1"),
    query<{ name: string }>("select name from categories where active order by sort, id"),
  ]);
  return (
    <div className="flex-1 flex items-start justify-center px-4 py-10">
      <div className="w-full max-w-md grid gap-6">
        <div className="parallax-head flex flex-col items-center gap-2" style={{ "--parallax": "20px" } as React.CSSProperties}>
          <Logo size={48} />
          <h1 className="text-xl font-bold">{biz[0]?.name || "Photography enquiry"}</h1>
          <p className="text-sm text-muted text-center">Tell us about your event and we&apos;ll get back to you.</p>
        </div>
        <EnquiryForm types={cats.map((c) => c.name)} />
      </div>
    </div>
  );
}
