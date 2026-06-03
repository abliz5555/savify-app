export const CURRENCIES = ["AED", "USD", "EUR", "GBP", "SAR", "QAR", "BHD", "KWD"];

const CURRENCY_SYMBOLS: Record<string, string> = {
  AED: "AED", USD: "$", EUR: "€", GBP: "£",
  SAR: "SAR", QAR: "QAR", BHD: "BHD", KWD: "KWD",
};

export function formatCurrency(amount: number | string | null | undefined, currency = "AED"): string {
  const sym = CURRENCY_SYMBOLS[currency] ?? currency;
  const n = Number(amount);
  const abs = Math.abs(Number.isFinite(n) ? n : 0);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sym} ${formatted}`;
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

export function formatShortDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short", day: "numeric",
  });
}

export function todayISO(): string {
  return new Date().toISOString().split("T")[0]!;
}

export const EXPENSE_CATEGORIES = [
  "Food & Dining", "Transportation", "Housing", "Entertainment",
  "Healthcare", "Shopping", "Education", "Travel", "Utilities", "Other",
];

export const INCOME_CATEGORIES = ["Salary", "Freelance", "Investment", "Gift", "Other"];

export const ALL_CATEGORIES = [...new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES])];
