"use client";

/** Native month input that searches as soon as a month is picked. Without JavaScript the Search button does it. */
export function MonthPicker({ value }: { value: string }) {
  return (
    <div className="min-w-0">
      <label htmlFor="own-month" className="label">Month</label>
      <input key={value} id="own-month" name="ym" type="month" defaultValue={value} data-testid="own-month" className="input !px-2"
        onChange={(e) => e.currentTarget.form?.requestSubmit()} />
    </div>
  );
}
