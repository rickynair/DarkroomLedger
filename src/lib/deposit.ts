import { query } from "./db";
import type { DepositDefaults } from "./depositSchedule";

export const DEFAULT_DEPOSIT: DepositDefaults = { percent: 30, termsDays: 7 };

export async function getDepositDefaults(): Promise<DepositDefaults> {
  const r = await query<{ p: number; t: number }>(
    "select default_deposit_percent p, default_payment_terms_days t from business_profile where id = 1",
  );
  return r[0] ? { percent: r[0].p, termsDays: r[0].t } : DEFAULT_DEPOSIT;
}
