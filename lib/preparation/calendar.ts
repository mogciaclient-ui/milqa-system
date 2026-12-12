export function japanDay(now: number) {
  return new Date(now).toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
}
function parseMonth(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error("Invalid month");
  return month.split("-").map(Number);
}
export function shiftMonth(month: string, offset: number) {
  const [year, m] = parseMonth(month);
  if (!Number.isInteger(offset)) throw Error("Invalid month offset");
  const d = new Date(Date.UTC(year, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export function calendarCells(month: string): (string | null)[] {
  const [year, m] = parseMonth(month);
  const first = new Date(Date.UTC(year, m - 1, 1)).getUTCDay(),
    length = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return [
    ...Array<string | null>(first).fill(null),
    ...Array.from(
      { length },
      (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
    ),
  ];
}
