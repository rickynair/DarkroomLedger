import { requireSession } from "@/lib/auth";
import { queryOne } from "@/lib/db";

export const dynamic = "force-dynamic";

/** The owner's uploaded DuitNow QR as an image (settings preview). */
export async function GET() {
  await requireSession();
  const r = await queryOne<{ duitnow_qr_data: string | null }>("select duitnow_qr_data from business_profile where id = 1");
  const m = r?.duitnow_qr_data?.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  if (!m) return new Response(null, { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "content-type": m[1], "cache-control": "private, max-age=31536000, immutable" },
  });
}
