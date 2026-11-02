const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31536e6],
  ["month", 2592e6],
  ["week", 6048e5],
  ["day", 864e5],
  ["hour", 36e5],
  ["minute", 6e4],
];
const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function timeAgo(date: Date | string | null | undefined, now = Date.now()) {
  if (!date) return "";
  const diff = new Date(date).getTime() - now;
  for (const [unit, ms] of UNITS) if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
  return "just now";
}

export const dateTime = (date: Date | string) =>
  new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(date));

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

// Today's date (YYYY-MM-DD) where the business is, not where the server is.
// APP_TIMEZONE becomes a Company setting with onboarding.
export const todayISO = (timeZone = process.env.APP_TIMEZONE || "America/Chicago", now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export const shortDate = (d: string | null | undefined) =>
  d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
