const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const pct = (x: number | null, digits = 0) => (x === null ? "n/a" : `${(x * 100).toFixed(digits)}%`);
export const hrs = (x: number | null) => (x === null ? "n/a" : x >= 48 ? `${(x / 24).toFixed(1)} d` : `${x.toFixed(0)} h`);
export const num = (x: number | null, digits = 1) => (x === null ? "n/a" : x.toFixed(digits));

export function day(ts: number): string {
  const d = new Date(ts);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function stamp(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${day(ts)} ${hh}:${mm}`;
}
