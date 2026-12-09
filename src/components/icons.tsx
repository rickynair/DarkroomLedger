export const ICON = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  bookings: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  earnings: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  invoices: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  quotes: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5",
  clients: "M16 20v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M10 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM20 20v-2a4 4 0 00-3-3.9",
  ownProject: "M3 7h18v13H3zM8 7V4h8v3M3 13h18",
  freelance: "M4 8h4l2-3h4l2 3h4v12H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z",
  services: "M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4",
  settings: "M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 .5-1.5-1L15 4H9l-.5 2.5-1.5 1L5 7l-2 4 2 1v1l-2 1 2 4 2-.5 1.5 1L9 20h6l.5-2.5 1.5-1 2 .5 2-4-2-1z",
  logout: "M9 4H5v16h4M16 8l4 4-4 4M20 12H9",
  plus: "M12 5v14M5 12h14",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  money: "M3 6h18v12H3zM12 15a3 3 0 100-6 3 3 0 000 6zM7 9v.01M17 15v.01",
  expense: "M3 7h15a3 3 0 013 3v8a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 7l11-3v3M16 14h2",
  todo: "M4 12l5 5L20 6",
  bell: "M6 17V11a6 6 0 1112 0v6l1.5 2h-15zM10 21a2 2 0 004 0",
  target: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 16a4 4 0 100-8 4 4 0 000 8zM12 12h.01",
  up: "M7 17L17 7M9 7h8v8",
  down: "M7 7l10 10M17 9v8H9",
};

export const Icon = ({ d, size = 22 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
