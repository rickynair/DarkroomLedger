"use client";
import { useState } from "react";

const FILES = [
  { name: "invoices", label: "Invoices" },
  { name: "payments", label: "Payments received" },
  { name: "expenses", label: "Expenses and costs" },
  { name: "summary", label: "Month-by-month summary" },
];

export function AccountantExports({ years }: { years: number[] }) {
  const [year, setYear] = useState(years[0]);
  return (
    <div className="grid gap-3">
      <div>
        <label className="label" htmlFor="acct-year">Year</label>
        <select id="acct-year" className="select" value={year} onChange={(e) => setYear(Number(e.target.value))} data-testid="acct-year">
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      <a href={`/settings/export/year-end.zip?year=${year}`} download className="btn w-full sm:w-fit min-h-11" data-testid="acct-yearend">Download year-end pack (zip)</a>
      <p className="text-xs text-muted">One zip: the four spreadsheets below, a PDF of each invoice and a receipt for each payment in {year}.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {FILES.map((f) => (
          <a key={f.name} href={`/settings/export/${f.name}.csv?year=${year}`} download className="btn btn-ghost justify-start" data-testid={`acct-${f.name}`}>
            {f.label}
          </a>
        ))}
      </div>
    </div>
  );
}
