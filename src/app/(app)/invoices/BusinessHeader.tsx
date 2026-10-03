import { queryOne } from "@/lib/db";

/** Business name + SSM registration number, shown on invoice/quote detail pages. */
export async function BusinessHeader() {
  const b = await queryOne<{ name: string; registration_no: string }>(
    "select name, registration_no from business_profile where id = 1",
  );
  const reg = b?.registration_no?.trim();
  if (!b || (!b.name.trim() && !reg)) return null;
  return (
    <div className="text-sm" data-testid="business-header">
      {b.name.trim() && <div className="font-semibold">{b.name}</div>}
      {reg && <div className="text-muted">Reg. no. <span data-testid="business-registration-no">{reg}</span></div>}
    </div>
  );
}
