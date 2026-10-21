import { config } from "dotenv";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import bcrypt from "bcryptjs";

config({ path: ".env.local" });
config();

const TERMS: Record<string, string> = {
  common: `1. A non-refundable booking deposit is required to secure your date. The date is only reserved once the deposit is received.
2. The balance must be settled by the due dates in the payment schedule. Final photos are released after full payment.
3. Edited photos are delivered through a private online gallery within the delivery timeline stated for the package.
4. Rescheduling is allowed once with at least 14 days' notice, subject to availability. Late changes may incur additional charges.
5. Outstation travel, accommodation and parking charges are billed separately unless stated in the package.`,
  wedding: `1. A non-refundable booking deposit is required to secure your wedding date.
2. The 2nd payment and balance must be settled by the dates in the payment schedule. The balance is due at least 7 days before the wedding.
3. Edited photos are delivered within 6-8 weeks after the event. Express delivery is available as an add-on.
4. Rescheduling is allowed once with at least 30 days' notice, subject to availability.
5. Coverage beyond the contracted hours is charged per additional hour.
6. Outstation travel and accommodation are billed separately.`,
  product: `1. A 50% non-refundable deposit confirms the shoot date.
2. Products must be delivered to the studio/venue clean and ready to shoot.
3. Edited photos are delivered within 5-7 working days after the shoot.
4. Reshoots due to client changes are charged at the standard rate.`,
};

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing");
  const local = /localhost|127\.0\.0\.1/.test(url);
  const c = new Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
  await c.connect();
  await c.query(readFileSync("db/schema.sql", "utf8"));

  // default terms per category (only if empty)
  const cats = (await c.query("select id, slug from categories")).rows;
  for (const cat of cats) {
    await c.query("insert into terms (category_id, body) values ($1,$2) on conflict do nothing", [
      cat.id,
      TERMS[cat.slug] ?? TERMS.common,
    ]);
  }

  // business defaults (only fill blanks, never overwrite what the owner entered). Set BUSINESS_REG_NO / BUSINESS_EMAIL to seed them.
  const regNo = process.env.BUSINESS_REG_NO ?? "";
  const bizEmail = process.env.BUSINESS_EMAIL ?? process.env.OWNER_EMAIL ?? "";
  await c.query(
    `update business_profile set
       registration_no = case when registration_no = '' then $1 else registration_no end,
       email = case when email = '' then $2 else email end
     where id = 1`,
    [regNo, bizEmail],
  );

  // owner login
  const email = process.env.OWNER_EMAIL?.toLowerCase();
  const password = process.env.OWNER_PASSWORD;
  if (email && password) {
    const hash = await bcrypt.hash(password, 10);
    await c.query(
      `insert into users (email, password_hash) values ($1,$2)
       on conflict (email) do update set password_hash = excluded.password_hash`,
      [email, hash],
    );
    console.log("Owner login ready:", email);
  } else {
    console.log("OWNER_EMAIL / OWNER_PASSWORD not set; skipped owner creation.");
  }
  await c.end();
  console.log("Migration complete.");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
