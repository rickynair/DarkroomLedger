/** Shape the PDF renderer needs. The route adapts the documents lib output to this. */
export type PdfBusiness = {
  name: string;
  registration_no: string;
  address: string;
  phone: string;
  email: string;
  logo_data: string | null;
  /** Logo size in PDF points (fitted into a 170x48 box, aspect ratio kept). Set by getBusiness(). */
  logo_w?: number;
  logo_h?: number;
  bank_name: string;
  bank_account_name: string;
  bank_account_no: string;
  payment_notes: string;
  duitnow_id?: string;
  /** Plain RGBA PNG data URL (set by getBusiness()), drawn square at ~90pt. */
  duitnow_qr_data?: string | null;
  payment_reference_prefix?: string;
};

export type PdfDocument = {
  doc_type: "invoice" | "quote";
  number: string;
  status_label: string;
  issue_date: string;
  due_date: string | null;
  notes: string;
  terms_text: string;
  client: {
    display_name: string;
    company: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
  } | null;
  category_name: string | null;
  events: { label: string; event_date: string; start_time: string | null; end_time: string | null; venue: string }[];
  items: { description: string; qty: number; rate: number; inclusions: string[] }[];
  totals: { subtotal: number; discount: number; tax: number; total: number };
  discount_label: string; // e.g. "Discount (10%)"
  tax_label: string; // e.g. "SST (6%)"
  stages: { id: number; label: string; amount: number; due_date: string | null; paid: number; outstanding: number }[];
  payments: { paid_date: string; amount: number; method: string; note: string }[];
  paid: number;
  balance: number;
  /** Credits / adjustments (amount = credited amount). */
  adjustments?: { date: string; reason: string; amount: number }[];
  credited?: number;
  is_void?: boolean;
  void_reason?: string | null;
  /** "INV-0001" when this invoice revises / is an add-on to another. */
  revises_number?: string | null;
  parent_number?: string | null;
  /** When set, render a single-stage invoice for this stage id. */
  stageId?: number | null;
};
