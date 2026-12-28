export const CURRENCY_SYMBOL = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || "$";
export const BUSINESS_NAME =
  process.env.NEXT_PUBLIC_BUSINESS_NAME || "Apex Trade ERP";

export function formatMoney(cents: number): string {
  const value = (cents / 100).toFixed(2);
  return `${CURRENCY_SYMBOL}${Number(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/[^\d+]/g, "");
  if (!digits) return "";
  return digits.startsWith("+") ? digits : `+${digits}`;
}

export function getTaxRate(): number {
  const parsed = Number(process.env.TAX_RATE_PERCENT ?? "8");
  return Number.isFinite(parsed) && parsed >= 0 ? parsed / 100 : 0.08;
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
