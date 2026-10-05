import { config } from "dotenv";
import { Client } from "pg";

config({ path: ".env.local" });
config();

type Pkg = [name: string, price: number, inclusions: string[], description?: string];
type Unit = [name: string, price: number, unit: string, description?: string];
type Addon = [name: string, price: number, description?: string];
type Cat = { pkgs: Pkg[]; units: Unit[]; addons: Addon[] };

const travel: Addon = ["Outstation / travel charge", 300, "Per trip outside Klang Valley; accommodation extra"];
const express: Addon = ["Express delivery", 250, "Edited photos delivered within 3 working days"];

const DATA: Record<string, Cat> = {
  product: {
    pkgs: [
      ["Starter Product Pack", 600, ["Up to 10 products", "White background shots", "30 edited photos", "Online gallery delivery"]],
      ["Brand Pack", 1500, ["Up to 30 products", "White background + lifestyle styling", "90 edited photos", "Basic props provided", "Online gallery delivery"]],
      ["Catalogue Pro", 3200, ["Up to 80 products", "White background + lifestyle shots", "Flat-lay and detail shots", "240 edited photos", "Half-day studio session"]],
    ],
    units: [
      ["Product shot", 45, "per product", "Single product, white background"],
      ["Additional edited photo", 15, "per edited photo"],
    ],
    addons: [["Model / hand model", 250, "Per session, model fee excluded"], ["Creative props & styling", 200], express, travel],
  },
  wedding: {
    pkgs: [
      ["Silver Wedding", 2800, ["6 hours coverage", "1 photographer", "250 edited photos", "Online gallery", "USB drive"]],
      ["Gold Wedding", 4800, ["8 hours coverage", "2 photographers", "400 edited photos", "20-page photo album", "Online gallery", "Prints (20 x 5R)"]],
      ["Platinum Wedding", 7800, ["Full day coverage (10 hours)", "2 photographers", "600 edited photos", "30-page premium album", "Parent albums (2)", "Framed enlargement", "Online gallery", "USB drive"]],
    ],
    units: [
      ["Extra edited photo", 12, "per edited photo"],
      ["Additional coverage", 350, "per hour"],
    ],
    addons: [["Extra hour", 350], ["Second photographer", 600], ["Drone coverage", 500], ["Album upgrade", 450, "Upgrade to premium 30-page album"], express, travel],
  },
  "pre-wedding": {
    pkgs: [
      ["Pre-Wedding Classic", 1500, ["1 location", "3 hours shoot", "1 photographer", "40 edited photos", "Online gallery"]],
      ["Pre-Wedding Deluxe", 2800, ["2 locations", "5 hours shoot", "1 photographer + assistant", "80 edited photos", "Photo album", "Prints (10 x 8R)"]],
      ["Pre-Wedding Premium", 4500, ["3 locations", "Full day shoot", "2 photographers", "120 edited photos", "Premium album", "Framed enlargement", "Hair & makeup coordination"]],
    ],
    units: [
      ["Additional edited photo", 15, "per edited photo"],
      ["Additional shoot time", 300, "per hour"],
    ],
    addons: [["Extra location", 400], ["Drone shots", 450], ["Outfit change", 100, "Per additional change"], express, travel],
  },
  engagement: {
    pkgs: [
      ["Engagement Mini", 1200, ["3 hours coverage", "1 photographer", "150 edited photos", "Online gallery"]],
      ["Engagement Classic", 2200, ["5 hours coverage", "2 photographers", "250 edited photos", "Photo album", "Prints (10 x 5R)", "Online gallery"]],
      ["Engagement Premium", 3500, ["Full ceremony coverage (8 hours)", "2 photographers", "350 edited photos", "Premium album", "Parent albums (2)", "Online gallery"]],
    ],
    units: [
      ["Extra edited photo", 12, "per edited photo"],
      ["Additional coverage", 300, "per hour"],
    ],
    addons: [["Extra hour", 300], ["Second photographer", 500], ["Drone coverage", 450], ["Album upgrade", 400], express, travel],
  },
  dance: {
    pkgs: [
      ["Solo Performer", 500, ["1 performer", "2 hours coverage", "40 edited photos", "Online gallery"]],
      ["Group Performance", 1400, ["Up to 8 performers", "4 hours coverage", "120 edited photos", "Group & individual shots", "Online gallery"]],
      ["Recital / Showcase", 3000, ["Full event coverage (6 hours)", "2 photographers", "300 edited photos", "Rehearsal + stage shots", "Online gallery", "Prints (20 x 5R)"]],
    ],
    units: [
      ["Individual portrait", 80, "per performer", "Costume portrait session"],
      ["Additional edited photo", 10, "per edited photo"],
    ],
    addons: [["Extra hour", 250], ["Backstage coverage", 300], ["Photo prints set", 150], express, travel],
  },
  corporate: {
    pkgs: [
      ["Half-day Event Coverage", 1800, ["4 hours coverage", "1 photographer", "150 edited photos", "Online gallery", "5 working days delivery"]],
      ["Full-day Conference", 3800, ["8 hours coverage", "2 photographers", "400 edited photos", "Speaker, audience and networking shots", "Online gallery"]],
      ["Corporate Headshots / Portrait Day", 2200, ["Up to 4 hours on-site studio setup", "Up to 25 staff headshots", "1 retouched photo per person", "Online gallery"]],
    ],
    units: [
      ["Headshot", 90, "per headshot", "Retouched professional portrait"],
      ["Additional edited photo", 12, "per edited photo"],
      ["Additional coverage", 350, "per hour"],
    ],
    addons: [["Extra hour", 350], ["Second photographer", 600], ["Same-day express edits", 400, "20 edited photos delivered within the event day"], ["Videography teaser", 1200, "60-second highlight reel"], travel],
  },
  award: {
    pkgs: [
      ["Awards Night Standard", 2800, ["5 hours coverage", "1 photographer", "250 edited photos", "Stage and winner shots", "Online gallery"]],
      ["Gala Premium", 5500, ["7 hours coverage", "2 photographers", "450 edited photos", "Red-carpet arrivals", "Stage and winner shots", "Table group shots", "Online gallery", "Prints (20 x 5R)"]],
      ["Highlights Express", 1500, ["2 hours coverage", "1 photographer", "80 edited photos", "Key moments and winners", "Delivery within 48 hours"]],
    ],
    units: [
      ["Table portrait", 40, "per table", "Group photo per table"],
      ["Additional edited photo", 12, "per edited photo"],
    ],
    addons: [["Second photographer", 600], ["Same-night photo slideshow", 500, "Slideshow screened during the event"], ["Photo prints set", 200], travel],
  },
};

/** Starter extras for every active category (by category + name, so safe to re-run). Mirrors db/migrations/2026-10-v1.9-deposit-delivery.sql. */
const EXTRAS: [name: string, desc: string, price: number, unit: string | null, sort: number][] = [
  ["Overtime (per hour)", "Coverage beyond the booked hours", 100, "per hour", 90],
  ["Travel (outstation)", "Set the amount per trip", 0, null, 91],
  ["Extra edited photos (per photo)", "", 12, "per photo", 92],
  ["Rush delivery", "Faster turnaround on edited photos", 250, null, 93],
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing");
  const local = /localhost|127\.0\.0\.1/.test(url);
  const c = new Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
  await c.connect();
  try {
    const cats = (await c.query("select id, slug from categories")).rows as { id: number; slug: string }[];
    await c.query("begin");
    let n = 0;
    for (const cat of cats) {
      const d = DATA[cat.slug];
      if (!d) continue;
      // the starter extras (seeded for every category) do not count as "has items"
      const has = Number((await c.query("select count(*) from catalog_items where category_id=$1 and name <> all($2::text[])", [cat.id, EXTRAS.map((x) => x[0])])).rows[0].count);
      if (has > 0) continue; // never touch categories that already have items
      const ins = async (kind: string, name: string, price: number, desc: string, unit: string | null, inc: string[], sort: number) => {
        await c.query(
          `insert into catalog_items (category_id, kind, name, description, price, unit_label, inclusions, sort)
           values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
          [cat.id, kind, name, desc, price, unit, JSON.stringify(inc), sort],
        );
        n++;
      };
      for (const [i, p] of d.pkgs.entries()) await ins("package", p[0], p[1], p[3] ?? "", null, p[2], i);
      for (const [i, u] of d.units.entries()) await ins("unit", u[0], u[1], u[3] ?? "", u[2], [], i);
      for (const [i, a] of d.addons.entries()) await ins("addon", a[0], a[1], a[2] ?? "", null, [], i);
    }
    const active = (await c.query("select id from categories where active")).rows as { id: number }[];
    for (const cat of active)
      for (const [name, desc, price, unit, sort] of EXTRAS) {
        const r = await c.query(
          `insert into catalog_items (category_id, kind, name, description, price, unit_label, inclusions, sort)
           select $1,'addon',$2,$3,$4,$5,'[]'::jsonb,$6
           where not exists (select 1 from catalog_items where category_id = $1 and name = $2)`,
          [cat.id, name, desc, price, unit, sort],
        );
        n += r.rowCount ?? 0;
      }
    await c.query("commit");
    console.log(n ? `Seeded ${n} catalog items.` : "Nothing to seed: every sample category already has items.");
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
