import type { Entry, Client, Cost, Category, User } from "./types";
// Preserve custom category colours. Only the original seed palette follows the theme.
export function categoryColor({
  code,
  color,
}: Pick<Category, "code" | "color">) {
  switch (code + ":" + color.toUpperCase()) {
    case "MRK:#345BFF":
      return "#ff5100";
    case "DEV:#8854E6":
      return "#272523";
    case "TOOL:#13B7A2":
    case "TOOLS:#13B7A2":
      return "#f6ac54";
    default:
      return color;
  }
}
export const kinds: Record<Entry["kind"], string> = {
  paid: "Rozliczeniowe",
  free: "Darmowe",
  estimate: "Estymacja",
};
export const months =
  "Styczeń Luty Marzec Kwiecień Maj Czerwiec Lipiec Sierpień Wrzesień Październik Listopad Grudzień".split(
    " ",
  );
export const quarters = ["I", "II", "III", "IV"];
export type Period = { from: string; to: string; stepDays?: number };
export const standardTerms = "14 dni";
export const paymentLabel = (client: Client) =>
  client.paymentTerms || standardTerms + " (domyślnie)";
export type Modal =
  | { type: "archiveClient" | "restoreClient" | "deleteClient"; item: Client }
  | { type: "notes"; item: Entry }
  | { type: "entry"; item?: Entry; clientId?: number }
  | { type: "client"; item?: Client }
  | {
      type: "cost";
      company?: boolean;
      item?: Cost;
      clientId?: number;
      entryId?: number;
    }
  | { type: "category"; item?: Category }
  | { type: "user" | "password" }
  | { type: "toggleUser" | "userSpelling"; item: User }
  | { type: "deleteEntry"; item: Entry }
  | { type: "deleteCost"; item: Cost };
export type Open = (m: Modal) => void;
export const datePL = (date: string) => date.split("-").reverse().join(".");
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(
    new Date(),
  );
export function monthRange(year: number, start: number, count = 1): Period {
  const end = new Date(Date.UTC(year, start + count - 1, 0));
  return {
    from: year + "-" + String(start).padStart(2, "0") + "-01",
    to: end.toISOString().slice(0, 10),
  };
}
// Shift whole calendar months as units. For a partial month keep the inclusive
// day count even if the next window happens to cover a full February.
export function adjacentPeriod(
  period: Period,
  direction: -1 | 1,
): Period | null {
  const { from, to, stepDays } = period;
  const first = new Date(from + "T00:00:00Z");
  const last = new Date(to + "T00:00:00Z");
  const year = first.getUTCFullYear(),
    month = first.getUTCMonth();
  const count =
    (last.getUTCFullYear() - year) * 12 + last.getUTCMonth() - month + 1;
  if (
    !stepDays &&
    first.getUTCDate() === 1 &&
    monthRange(year, month + 1, count).to === to
  ) {
    const start = year * 12 + month + direction * count;
    if (start < 1900 * 12 || start + count > 10000 * 12) return null;
    return monthRange(Math.floor(start / 12), (start % 12) + 1, count);
  }
  const day = 86400000;
  const days = stepDays ?? (last.getTime() - first.getTime()) / day + 1;
  const start = new Date(first.getTime() + direction * days * day);
  const end = new Date(last.getTime() + direction * days * day);
  if (start.getUTCFullYear() < 1900 || end.getUTCFullYear() > 9999) return null;
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
    stepDays: days,
  };
}
export function periodLabel({ from, to }: Period) {
  const y = Number(from.slice(0, 4)),
    m = Number(from.slice(5, 7));
  for (const n of [12, 3, 1]) {
    const p = monthRange(y, m, n);
    if (p.from === from && p.to === to && (m - 1) % n === 0)
      return n === 12
        ? "Cały rok " + y
        : (n === 1 ? months[m - 1] : quarters[(m - 1) / 3] + " kwartał") +
            " " +
            y;
  }
  return datePL(from) + " – " + datePL(to);
}
const fmt = [0, 2].map(
  (n) =>
    new Intl.NumberFormat("pl-PL", {
      minimumFractionDigits: n,
      maximumFractionDigits: n,
      useGrouping: "always",
    }),
);
export function money(value: number | null, signed = false) {
  if (value === null) return "—";
  return (
    (signed && value > 0 ? "+" : "") +
    fmt[value % 100 === 0 ? 0 : 1].format(value / 100) +
    " zł"
  );
}
export const norm = (s: string) =>
  s
    .toLocaleLowerCase("pl")
    .replaceAll("ł", "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
export const shortMonth = (s: string) =>
  months[Number(s.slice(5, 7)) - 1].slice(0, 3) + " " + s.slice(0, 4);
export const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "pl");
export function topics(n: number) {
  return n === 1
    ? "zadanie"
    : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)
      ? "zadania"
      : "zadań";
}
export function asCents(input: string) {
  const s = input.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s) || Number(s) <= 0)
    throw new Error("Podaj dodatnią kwotę z dokładnością do grosza.");
  return Math.round(Number(s) * 100);
}
