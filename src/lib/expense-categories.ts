// Kept free of server imports so client components can use it.
export const EXPENSE_CATEGORIES = ["Gear", "Travel", "Software", "Marketing", "Studio/Rent", "Props", "Insurance", "Printing/Albums", "Other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
