import type { Cost, Data, Entry } from "./types";

export type Filters = {
  from: string;
  to: string;
  clientId?: number;
  categoryId?: number;
  kind?: Entry["kind"];
};

export type Totals = {
  revenue: number;
  paid: number;
  estimate: number;
  costs: number;
  profit: number;
  count: number;
  free: number;
};

export const metrics = {
  revenue: "Przychód",
  paid: "Rozliczeniowe",
  estimate: "Estymacje",
  costs: "Koszty",
  profit: "Wynik",
  count: "Liczba zadań",
  free: "Liczba darmowych zadań",
};
export type Metric = keyof typeof metrics;
export type Breakdown = Totals & { monthly: Map<string, Totals> };
export function isCount(metric: Metric) {
  return metric === "count" || metric === "free";
}

function monthFor(group: Breakdown, date: string) {
  const key = date.slice(0, 7);
  let month = group.monthly.get(key);
  if (!month) {
    month = emptyTotals();
    group.monthly.set(key, month);
  }
  return month;
}

const kinds = { paid: "Rozliczeniowe", estimate: "Estymacja", free: "Darmowe" };

function emptyTotals(): Totals {
  return {
    revenue: 0,
    paid: 0,
    estimate: 0,
    count: 0,
    free: 0,
    costs: 0,
    profit: 0,
  };
}

function addEntry(group: Totals, entry: Entry) {
  group.count++;
  if (entry.kind === "free") {
    group.free++;
    return;
  }
  group[entry.kind] += entry.amount;
  group.revenue += entry.amount;
  group.profit += entry.amount;
}

function addCost(group: Totals, amount: number) {
  group.costs += amount;
  group.profit -= amount;
}

function validDate(date: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}

function byDate(
  a: { date: string; id: number },
  b: { date: string; id: number },
) {
  return a.date.localeCompare(b.date) || a.id - b.id;
}

// The original day is the anchor even after a shorter month, e.g. 31 Jan → 28 Feb → 31 Mar.
function occurrences(cost: Cost, from: string, to: string): Cost[] {
  if (!cost.monthly || !cost.clientId || cost.entryId) {
    return cost.date >= from && cost.date <= to ? [cost] : [];
  }
  const start = cost.date > from ? cost.date : from;
  const end = cost.endDate && cost.endDate < to ? cost.endDate : to;
  if (start > end) return [];
  const cursor = new Date(start.slice(0, 7) + "-01");
  const anchor = Number(cost.date.slice(8));
  const through = Date.parse(end);
  const rows: Cost[] = [];
  while (cursor.getTime() <= through) {
    const month = cursor.toISOString().slice(0, 7);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    const lastDay = new Date(cursor.getTime() - 86400000).getUTCDate();
    const date =
      month + "-" + String(Math.min(anchor, lastDay)).padStart(2, "0");
    if (date >= start && date <= end) rows.push({ ...cost, date });
  }
  return rows;
}

// Keep all arithmetic in grosze. Company overhead is never allocated to a client.
export function report(data: Data, filters: Filters) {
  const { from, to, categoryId, clientId, kind } = filters;
  const valid = validDate(from) && validDate(to) && from <= to;
  const totals = emptyTotals();
  const months = new Map<string, Totals & { month: string }>();
  if (valid) {
    const cursor = new Date(from.slice(0, 7) + "-01");
    const end = Date.parse(to);
    while (cursor.getTime() <= end) {
      const month = cursor.toISOString().slice(0, 7);
      months.set(month, { month, ...emptyTotals() });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }
  const clients = new Map(
    data.clients
      .filter((c) => !clientId || c.id === clientId)
      .map((c) => [
        c.id,
        {
          ...c,
          ...emptyTotals(),
          monthly: new Map<string, Totals>(),
          categoryIds: [] as number[],
        },
      ]),
  );
  const categories = new Map(
    data.categories
      .filter((c) => !categoryId || c.id === categoryId)
      .map((c) => [
        c.id,
        {
          ...c,
          ...emptyTotals(),
          monthly: new Map<string, Totals>(),
        },
      ]),
  );
  const inRange = (row: { date: string; categoryId: number }) =>
    valid &&
    row.date >= from &&
    row.date <= to &&
    categories.has(row.categoryId);
  const entries = data.entries
    .filter(
      (entry) =>
        inRange(entry) &&
        clients.has(entry.clientId) &&
        (!kind || entry.kind === kind),
    )
    .sort(byDate);
  const matchingTasks = kind ? new Set(entries.map((e) => e.id)) : null;
  const costs = data.costs
    .filter(
      (c) =>
        valid &&
        categories.has(c.categoryId) &&
        (!clientId || c.clientId === clientId) &&
        (!matchingTasks || (c.entryId != null && matchingTasks.has(c.entryId))),
    )
    .flatMap((c) => occurrences(c, from, to))
    .sort(byDate);

  for (const entry of entries) {
    const client = clients.get(entry.clientId)!;
    if (!client.categoryIds.includes(entry.categoryId))
      client.categoryIds.push(entry.categoryId);
    addEntry(totals, entry);
    addEntry(client, entry);
    const category = categories.get(entry.categoryId)!;
    addEntry(category, entry);
    addEntry(monthFor(category, entry.date), entry);
    addEntry(monthFor(client, entry.date), entry);
    addEntry(months.get(entry.date.slice(0, 7))!, entry);
  }
  for (const cost of costs) {
    addCost(totals, cost.amount);
    const client = cost.clientId != null && clients.get(cost.clientId);
    if (client) {
      if (!client.categoryIds.includes(cost.categoryId))
        client.categoryIds.push(cost.categoryId);
      addCost(client, cost.amount);
      addCost(monthFor(client, cost.date), cost.amount);
    }
    const category = categories.get(cost.categoryId)!;
    addCost(category, cost.amount);
    addCost(monthFor(category, cost.date), cost.amount);
    addCost(months.get(cost.date.slice(0, 7))!, cost.amount);
  }

  return {
    totals,
    entries,
    costs,
    includeCosts: true,
    months: Array.from(months.values()),
    clients: Array.from(clients.values()).sort(
      (a, b) =>
        b.revenue - a.revenue ||
        b.count - a.count ||
        a.name.localeCompare(b.name, "pl"),
    ),
    categories: Array.from(categories.values()),
  };
}

const pln = new Intl.NumberFormat("pl-PL", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const displayDate = (date: string) => date.split("-").reverse().join(".");
const monthFormat = new Intl.DateTimeFormat("pl-PL", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

type Cell = string | number | { grosze: number };
type Section = { title: string; columns: string[]; rows: Cell[][] };
const amount = (grosze: number) => ({ grosze });

// CSV and print share the same rows, filters and totals.
function exportData(
  data: Data,
  filters: Filters,
  metric?: Metric,
  limit = Infinity,
) {
  if (
    !validDate(filters.from) ||
    !validDate(filters.to) ||
    filters.from > filters.to
  )
    throw new Error("Wybierz prawidłowy zakres dat.");
  const result = report(data, filters);
  const { clients, categories, entries, costs, months, totals } = result;
  const names = new Map(clients.map((c) => [c.id, c.name]));
  const codes = new Map(categories.map((c) => [c.id, c.code]));
  const tasks = new Map(data.entries.map((e) => [e.id, e.taskCode]));
  const activeClients = clients.filter((c) => c.count || c.costs);
  const period = displayDate(filters.from) + " – " + displayDate(filters.to);
  const scope = [
    filters.clientId
      ? names.get(filters.clientId) || "Nieznany klient"
      : "Wszyscy klienci",
    filters.categoryId
      ? codes.get(filters.categoryId) || "Nieznana kategoria"
      : "Wszystkie kategorie",
    filters.kind ? kinds[filters.kind] : "Wszystkie typy",
  ].join("   /   ");
  const notes = ["Wszystkie kwoty podano w PLN."];
  if (!filters.kind)
    notes.push("Przychód obejmuje pozycje rozliczeniowe i estymacje.");
  notes.push(
    filters.kind
      ? "Wynik uwzględnia wyłącznie koszty przypisane do wybranych zadań."
      : filters.clientId
        ? "Wynik uwzględnia koszty klienta i jego zadań."
        : "Wynik łączny uwzględnia koszty ogólne, klientów i zadań. Wyniki klientów pomijają koszty ogólne.",
  );
  const gaps = months.filter((m) => m.revenue > 0 && !m.costs);
  if (gaps.length) {
    const periods = gaps
      .map((m) => m.month.split("-").reverse().join("."))
      .join(", ");
    notes.push(
      `Wynik za ${periods} obejmuje wyłącznie przychód. Brak kosztów w wybranym zakresie.`,
    );
  }

  function summary(
    title: string,
    label: string,
    groups: [string, Totals][],
  ): Section {
    return {
      title,
      columns: [
        label,
        "Zadania",
        "Darmowe",
        "Rozliczeniowe",
        "Estymacje",
        "Przychód",
        "Koszty",
        "Wynik",
      ],
      rows: groups.map(([name, row]) => [
        name,
        row.count,
        row.free,
        amount(row.paid),
        amount(row.estimate),
        amount(row.revenue),
        amount(row.costs),
        amount(row.profit),
      ]),
    };
  }

  const sections: Section[] = [
    summary("Podsumowanie", "Zakres", [["Łącznie", totals]]),
    summary(
      "Miesiące",
      "Miesiąc",
      months.map((m) => [monthFormat.format(new Date(m.month + "-01")), m]),
    ),
    summary(
      "Kategorie",
      "Kategoria",
      categories
        .filter((c) => c.count || c.costs)
        .map((c) => [c.code + " · " + c.name, c]),
    ),
    summary(
      "Klienci",
      "Klient",
      activeClients.map((c) => [c.name, c]),
    ),
    {
      title: "Zadania",
      columns: [
        "Data",
        "ID zadania",
        "Klient",
        "Kategoria",
        "Zadanie",
        "Typ",
        "Autor",
        "Kwota",
      ],
      rows: entries.map((e) => [
        displayDate(e.date),
        e.taskCode,
        names.get(e.clientId)!,
        codes.get(e.categoryId)!,
        e.title,
        kinds[e.kind],
        e.author,
        amount(e.kind === "free" ? 0 : e.amount),
      ]),
    },
    {
      title: "Koszty",
      columns: [
        "Data",
        "Kategoria",
        "Źródło",
        "Klient",
        "ID zadania",
        "Koszt",
        "Cykl",
        "Kwota",
      ],
      rows: costs.map((c) => [
        displayDate(c.date),
        codes.get(c.categoryId) === "TOOLS" ? "TOOL" : codes.get(c.categoryId)!,
        c.entryId ? "Zadanie" : c.clientId ? "Klient" : "Ogólny",
        c.clientId ? (names.get(c.clientId) ?? "—") : "—",
        c.entryId ? (tasks.get(c.entryId) ?? "—") : "—",
        c.title,
        c.monthly && c.clientId && !c.entryId ? "Miesięcznie" : "Jednorazowo",
        amount(c.amount),
      ]),
    },
  ];
  if (metric) {
    const value = (n: number): Cell => (isCount(metric) ? n : amount(n));
    const addGrid = (label: string, rows: [string, Breakdown][]) => {
      // Limit printed columns to a readable number on A4, while keeping CSV in one piece.
      for (let offset = 0; offset < months.length; offset += limit) {
        const part = months.slice(offset, offset + limit);
        const series = (name: string, row: Breakdown): Cell[] => [
          name,
          ...part.map((m) => {
            const item = row.monthly.get(m.month);
            return item ? value(item[metric]) : "";
          }),
          value(row[metric]),
        ];
        sections.push({
          title: label + " · " + metrics[metric] + " miesiąc po miesiącu",
          columns: [
            label === "Klienci" ? "Klient" : "Kategoria",
            ...part.map((m) => m.month),
            "Cały okres",
          ],
          rows: [
            ...rows.map(([name, row]) => series(name, row)),
            [
              "Razem",
              ...part.map((m) =>
                value(
                  rows.reduce(
                    (total, [, row]) =>
                      total + (row.monthly.get(m.month)?.[metric] ?? 0),
                    0,
                  ),
                ),
              ),
              value(rows.reduce((total, [, row]) => total + row[metric], 0)),
            ],
          ],
        });
      }
    };
    addGrid(
      "Kategorie",
      categories.filter((c) => c.count || c.costs).map((c) => [c.code, c]),
    );
    addGrid(
      "Klienci",
      activeClients.map((c) => [c.name, c]),
    );
  }
  return { period, scope, notes, sections };
}

function csvCell(value: Cell) {
  if (typeof value === "number") return String(value);
  if (typeof value === "object")
    return (value.grosze / 100).toFixed(2).replace(".", ",");
  // Quote delimiters and protect spreadsheet readers from formula-like client input.
  const clean = value.replace(/[\u0000-\u001f]/g, " ");
  const prefix = /^[\s\u200B-\u200F]*[=+@\-＝＋＠－]/u.test(clean) ? "'" : "";
  return '"' + prefix + clean.replaceAll('"', '""') + '"';
}

export function exportCsv(data: Data, filters: Filters, metric?: Metric): void {
  const { period, scope, notes, sections } = exportData(data, filters, metric);
  const rows: Cell[][] = [
    ["Creanso · Raport projektów"],
    [period],
    [scope],
    ...notes.map((n) => [n]),
  ];
  for (const section of sections) {
    rows.push([], [section.title], section.columns);
    if (!section.rows.length) rows.push(["Brak pozycji"]);
    for (const row of section.rows) rows.push(row);
  }
  const csv =
    rows.map((row) => row.map(csvCell).join(";")).join("\r\n") + "\r\n";
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `creanso-raport-${filters.from}_${filters.to}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeText(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function printCell(value: Cell) {
  if (typeof value === "string") return "<td>" + escapeText(value) + "</td>";
  const label =
    typeof value === "number" ? String(value) : pln.format(value.grosze / 100);
  return '<td class="num">' + label + "</td>";
}

export function printReport(
  data: Data,
  filters: Filters,
  metric?: Metric,
): void {
  const { period, scope, notes, sections } = exportData(
    data,
    filters,
    metric,
    6,
  );
  const tables = sections
    .map(({ title, columns, rows }) => {
      const headers = columns
        .map((c) => "<th>" + escapeText(c) + "</th>")
        .join("");
      const body = rows
        .map((row) => "<tr>" + row.map(printCell).join("") + "</tr>")
        .join("");
      return `<section><h2>${escapeText(title)}</h2>
      <table><thead><tr>${headers}</tr></thead>
      <tbody>${body || '<tr><td colspan="' + columns.length + '">Brak pozycji</td></tr>'}</tbody></table>
    </section>`;
    })
    .join("");
  const popup = window.open("about:blank", "_blank");
  if (!popup)
    throw new Error(
      "Zezwól na wyskakujące okna, aby wydrukować raport lub zapisać go jako PDF.",
    );
  popup.opener = null;
  popup.document.open();
  popup.document
    .write(`<!doctype html><html lang="pl"><head><meta charset="utf-8">
    <title>Creanso · Raport projektów · ${period}</title>
    <style>
      @page { size: A4 landscape; margin: 14mm 13mm; }
      * { box-sizing: border-box; }
      body { margin: 0; color: #1d1d1f; font: 10pt/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif; }
      header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2pt solid #ff5100; padding-bottom: 9pt; }
      header img { width: 110pt; filter: brightness(0); }
      h1 { font-size: 15pt; margin: 0; } h2 { font-size: 12pt; margin: 17pt 0 5pt; break-after: avoid; }
      p { color: #4b4945; margin: 7pt 0; overflow-wrap: anywhere; }
      p + p { font-size: 9pt; }
      table { width: 100%; border-collapse: collapse; font-size: 9pt; }
      th, td { padding: 5pt; text-align: left; vertical-align: top; border-bottom: .6pt solid #e5e3df; overflow-wrap: anywhere; }
      th { font-size: 8pt; color: #494743; background: #f5f5f7; white-space: nowrap; }
      tr { break-inside: avoid; }
      td.num, section:nth-of-type(-n+4) th:not(:first-child), th:last-child { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
      section:first-of-type td { color: #b23700; font-size: 11pt; font-weight: bold; }
      section:nth-of-type(5) td:nth-child(-n+2), section:nth-of-type(6) td:is(:first-child,:nth-child(5)) { white-space: nowrap; }
      @media screen { body { max-width: 1200px; margin: 30px auto; padding: 0 24px; } }
    </style></head>
    <body><header><img src="/creanso-logo-white.svg" alt="Creanso"><h1>Raport projektów · ${period}</h1></header>
    <p>${escapeText(scope)}</p><p>${escapeText(notes.join(" "))}</p>${tables}</body></html>`);
  popup.document.close();
  popup.focus();
  popup.print();
}
