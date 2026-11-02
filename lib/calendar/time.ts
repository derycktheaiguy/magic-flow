// Wall-clock time in the business time zone <-> UTC instants, without a date
// library. Calendar math works on "YYYY-MM-DD" day strings in that zone.

export const businessZone = () => process.env.APP_TIMEZONE || "America/Chicago";

function parts(d: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(f.find((p) => p.type === t)?.value);
  return {
    y: get("year"),
    m: get("month"),
    d: get("day"),
    h: get("hour"),
    min: get("minute"),
    s: get("second"),
  };
}

// How far the zone is ahead of UTC at an instant, in ms.
function offset(at: Date, timeZone: string) {
  const p = parts(at, timeZone);
  return (
    Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) -
    Math.floor(at.getTime() / 1000) * 1000
  );
}

// "2026-11-02T09:30" (or "2026-11-02") read as wall time in the zone -> instant.
export function zonedToUtc(local: string, timeZone = businessZone()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(local);
  if (!m) throw new Error(`Bad local time: ${local}`);
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  let utc = guess - offset(new Date(guess), timeZone);
  // Second pass settles times next to a daylight-saving change.
  utc = guess - offset(new Date(utc), timeZone);
  return new Date(utc);
}

const pad = (n: number) => String(n).padStart(2, "0");

// Instant -> { day: "2026-11-02", time: "09:30" } in the zone.
export function utcToZoned(at: Date, timeZone = businessZone()) {
  const p = parts(at, timeZone);
  return {
    day: `${p.y}-${pad(p.m)}-${pad(p.d)}`,
    time: `${pad(p.h)}:${pad(p.min)}`,
  };
}

export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const weekday = (day: string) =>
  new Date(`${day}T12:00:00Z`).getUTCDay();
export const startOfWeek = (day: string) => addDays(day, -weekday(day)); // Sunday
export const startOfMonth = (day: string) => `${day.slice(0, 7)}-01`;
export function addMonths(day: string, n: number) {
  const d = new Date(`${startOfMonth(day)}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

// The 6-week grid a month view shows, Sunday first.
export function monthGrid(day: string) {
  const first = startOfWeek(startOfMonth(day));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

export const isDay = (v: string | undefined): v is string =>
  !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export const fmtTime = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ""}${h < 12 ? "am" : "pm"}`;
};
