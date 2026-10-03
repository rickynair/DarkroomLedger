/** Today in Malaysia time (Asia/Kuala_Lumpur) as YYYY-MM-DD. */
export function todayKL(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
}
