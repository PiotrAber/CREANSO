import test from "node:test";
import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { report, exportCsv, printReport } from "../lib/reports.ts";

const range = { from: "2027-12-28", to: "2028-02-29" };
const sample = {
  clients: [
    { id: 8, name: "Próbka A", notes: "Poufna notatka" },
    { id: 9, name: "Próbka B" },
  ],
  categories: [
    { id: 1, code: "MRK", name: "Marketing" },
    { id: 2, code: "TEST", name: "Inna" },
  ],
  entries: [
    {
      id: 1,
      taskCode: "PA0001",
      date: range.to,
      title: "Test",
      notes: [{ body: "Poufna notatka w zadaniu" }],
      kind: "paid",
      amount: 1505,
      clientId: 8,
      categoryId: 1,
      author: "A",
    },
    {
      id: 2,
      taskCode: "PA0002",
      date: range.from,
      title: "Test 2",
      kind: "estimate",
      amount: 203,
      clientId: 8,
      categoryId: 2,
      author: "B",
    },
    {
      id: 3,
      taskCode: "PB0001",
      date: range.from,
      title: "Test 3",
      kind: "free",
      amount: 0,
      clientId: 9,
      categoryId: 2,
      author: "A",
    },
    {
      id: 4,
      taskCode: "PA0003",
      date: "2027-12-27",
      title: "Poza",
      kind: "paid",
      amount: 1000,
      clientId: 8,
      categoryId: 1,
      author: "A",
    },
  ],
  costs: [
    {
      id: 1,
      date: range.from,
      categoryId: 1,
      amount: 2011,
      title: "Administracja",
      notes: "Poufna notatka w koszcie",
      clientId: null,
      entryId: null,
      monthly: false,
      endDate: null,
    },
    {
      id: 2,
      date: "2028-03-01",
      categoryId: 2,
      amount: 301,
      title: "Sprzęt",
      notes: "",
      clientId: null,
      entryId: null,
      monthly: false,
      endDate: null,
    },
  ],
};

test("inclusive dates, empty months, separate estimates and revenue in integer grosze", () => {
  const { totals, months, clients, categories, entries } = report(
    sample,
    range,
  );
  assert.deepEqual(totals, {
    revenue: 1708,
    paid: 1505,
    estimate: 203,
    count: 3,
    free: 1,
    costs: 2011,
    profit: -303,
  });
  assert.deepEqual(
    months.map((m) => [m.month, m.profit]),
    [
      ["2027-12", -1808],
      ["2028-01", 0],
      ["2028-02", 1505],
    ],
  );
  assert.deepEqual(
    entries.map((e) => e.id),
    [2, 3, 1],
  );
  assert.deepEqual(
    clients.map((c) => [c.id, c.revenue, c.profit]),
    [
      [8, 1708, 1708],
      [9, 0, 0],
    ],
  );
  assert.deepEqual(
    categories.map((c) => [c.id, c.profit, c.free]),
    [
      [1, -506, 0],
      [2, 203, 1],
    ],
  );
  assert.equal(sample.entries[0].id, 1);
});

test("general costs never count towards clients or selected types of tasks", () => {
  const selected = report(sample, { ...range, categoryId: 1 });
  assert.equal(selected.totals.profit, -506);
  assert.deepEqual(
    selected.entries.map((e) => e.id),
    [1],
  );
  for (const extra of [
    { clientId: 8 },
    { kind: "paid" },
    { clientId: 9, categoryId: 2, kind: "free" },
  ]) {
    const r = report(sample, { ...range, ...extra });
    assert.equal(r.includeCosts, true);
    assert.equal(r.costs.length, 0);
    for (const group of [
      r.totals,
      ...r.months,
      ...r.categories,
      ...r.clients,
    ]) {
      assert.equal(group.costs, 0);
      assert.equal(group.profit, group.revenue);
    }
  }
});

function withCosts() {
  const data = structuredClone(sample);
  data.clients.push({ id: 10, name: "Próbka C" });
  data.categories.push(
    { id: 3, code: "TOOLS", name: "Narzędzia AI" },
    { id: 4, code: "OFFICE", name: "Biuro" },
  );
  const fixed = {
    id: 3,
    categoryId: 3,
    clientId: 10,
    entryId: null,
    monthly: true,
    title: "Licencja",
    amount: 125,
    notes: "Poufna notatka w licencji",
    date: "2027-10-31",
    endDate: "2028-03-31",
  };
  data.costs.push(
    fixed,
    {
      ...fixed,
      id: 4,
      title: "Projekt",
      clientId: 8,
      entryId: 1,
      categoryId: 1,
      date: range.to,
      amount: 403,
      monthly: false,
    },
    {
      ...fixed,
      id: 5,
      title: "Materiały",
      clientId: 9,
      entryId: 3,
      categoryId: 2,
      date: range.from,
      amount: 30,
      monthly: false,
    },
    {
      ...fixed,
      id: 6,
      title: "Najem",
      clientId: null,
      categoryId: 4,
      date: range.from,
      amount: 50,
      monthly: false,
    },
    {
      ...fixed,
      id: 7,
      title: "Opłata",
      clientId: 8,
      date: range.from,
      amount: 200,
      monthly: false,
    },
  );
  return data;
}

test("monthly occurrence anchor survives leap years, partial ranges, inclusive end and open schedules", () => {
  const data = withCosts();
  const dates = (from, to) =>
    report(data, { from, to, clientId: 10 }).costs.map((c) => c.date);
  assert.deepEqual(dates("2027-12-01", "2028-05-01"), [
    "2027-12-31",
    "2028-01-31",
    "2028-02-29",
    "2028-03-31",
  ]);
  assert.deepEqual(dates("2028-02-29", "2028-02-29"), ["2028-02-29"]);
  assert.deepEqual(dates("2028-01-31", "2028-02-28"), ["2028-01-31"]);
  assert.deepEqual(dates("2027-10-01", "2027-10-30"), []);
  const source = data.costs.find((c) => c.id === 3);
  assert.equal(source.date, "2027-10-31");
  source.endDate = "2028-03-30";
  assert.deepEqual(dates("2028-03-01", "2028-03-31"), []);
  source.endDate = null;
  assert.deepEqual(dates("2029-02-01", "2029-03-31"), [
    "2029-02-28",
    "2029-03-31",
  ]);
  source.date = "2029-01-30";
  assert.deepEqual(dates("2029-02-01", "2029-03-31"), [
    "2029-02-28",
    "2029-03-30",
  ]);
  for (const c of data.costs) c.monthly = true;
  const all = report(data, { ...range, to: "2028-05-31" });
  for (const id of [1, 4, 5, 6])
    assert.equal(all.costs.filter((c) => c.id === id).length, 1);
});

test("direct task and fixed costs count once, including clients with costs only", () => {
  const data = withCosts();
  const r = report(data, range);
  assert.equal(r.totals.costs, 2011 + 375 + 403 + 30 + 50 + 200);
  assert.equal(r.totals.profit, 1708 - r.totals.costs);
  assert.deepEqual(
    r.months.map((m) => m.costs),
    [2416, 125, 528],
  );
  assert.deepEqual(
    r.categories.map((c) => c.costs),
    [2414, 30, 575, 50],
  );
  assert.deepEqual(
    r.clients.map((c) => [c.id, c.costs, c.profit]),
    [
      [8, 603, 1105],
      [9, 30, -30],
      [10, 375, -375],
    ],
  );
  const fixedOnly = r.clients.find((c) => c.id === 10);
  assert.equal(fixedOnly.count, 0);
  assert.deepEqual(fixedOnly.categoryIds, [3]);
  assert.equal(fixedOnly.monthly.get("2028-01").profit, -125);
  for (const row of [...r.clients, ...r.categories])
    for (const key of ["costs", "profit"])
      assert.equal(
        [...row.monthly.values()].reduce((s, m) => s + m[key], 0),
        row[key],
      );
  for (const [filters, amount] of [
    [{ kind: "free" }, 30],
    [{ kind: "estimate" }, 0],
    [{ kind: "paid" }, 403],
    [{ kind: "paid", clientId: 9 }, 0],
    [{ clientId: 8 }, 603],
    [{ categoryId: 3 }, 575],
    [{ categoryId: 3, clientId: 8 }, 200],
    [{ categoryId: 4 }, 50],
    [{ categoryId: 4, clientId: 8 }, 0],
  ]) {
    const selection = report(data, { ...range, ...filters });
    assert.equal(selection.totals.costs, amount);
    assert.equal(
      selection.costs.reduce((sum, c) => sum + c.amount, 0),
      amount,
    );
  }
});

test("invalid or reversed ranges cannot be exported", () => {
  for (const from of ["", "2027-02-29", "2028-03-01"]) {
    const filters = { ...range, from };
    assert.equal(report(sample, filters).months.length, 0);
    assert.throws(() => exportCsv(sample, filters), /dat/);
    assert.throws(() => printReport(sample, filters), /dat/);
  }
});

test("CSV encoded for Polish spreadsheets, neutralizes formulas and includes only relevant data", async (t) => {
  let download;
  globalThis.document = {
    body: { appendChild() {} },
    createElement: () => ({
      click() {
        download = resolveObjectURL(this.href);
      },
      remove() {},
    }),
  };
  t.after(() => {
    delete globalThis.document;
  });
  const data = structuredClone(sample);
  data.entries[0].title = '\t=1;"x"';
  exportCsv(data, range);
  const bytes = new Uint8Array(await download.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = await download.text();
  assert.match(text, /"Łącznie";3;1;15,05;2,03;17,08;20,11;-3,03/);
  assert.ok(text.includes(`"' =1;""x"""`));
  assert.doesNotMatch(text, /Poufna|Poza/);
  exportCsv(data, range, "revenue");
  const grid = await download.text();
  assert.doesNotMatch(grid, /Poufna/);
  assert.ok(
    grid.includes('"Klient";"2027-12";"2028-01";"2028-02";"Cały okres"'),
  );
  assert.ok(grid.includes('"Próbka A";2,03;"";15,05;17,08'));
  assert.ok(grid.includes('"Próbka B";0,00;"";"";0,00'));
  exportCsv(data, range, "costs");
  const costsByMonth = await download.text();
  assert.ok(costsByMonth.includes('"Razem";20,11;0,00;0,00;20,11'));
  assert.ok(costsByMonth.includes('"Razem";0,00;0,00;0,00;0,00'));
  exportCsv(data, { ...range, clientId: 8 }, "count");
  const clientText = await download.text();
  assert.doesNotMatch(clientText, /20,11|Próbka B|Administracja/);
  assert.match(clientText, /"Wynik"/);
  assert.match(clientText, /"PA0001"/);
  exportCsv(withCosts(), range, "count");
  const full = await download.text();
  assert.match(
    full,
    /"29\.02\.2028";"TOOL";"Klient";"Próbka C";"—";"Licencja";"Miesięcznie";1,25/,
  );
  assert.match(full, /"MRK";"Zadanie";"Próbka A";"PA0001";"Projekt"/);
  assert.match(full, /"OFFICE";"Ogólny"/);
  assert.match(full, /"Próbka C";0;0;0,00;0,00;0,00;3,75;-3,75/);
  assert.doesNotMatch(full, /Poufna/);
});

test("print view escapes user-controlled HTML and handles popup blockers", (t) => {
  let output;
  let printed = false;
  globalThis.window = { open: () => null };
  t.after(() => {
    delete globalThis.window;
  });
  assert.throws(() => printReport(sample, range), /wyskakuj/);
  globalThis.window.open = () => ({
    document: {
      open() {},
      write(html) {
        output = html;
      },
      close() {},
    },
    focus() {},
    addEventListener() {},
    print() {
      printed = true;
    },
  });
  const data = structuredClone(sample);
  data.clients[0].name = "<script>x</script>";
  printReport(data, { ...range, clientId: 8 });
  assert.ok(printed);
  assert.match(output, /&lt;script&gt;x&lt;\/script&gt;/);
  assert.doesNotMatch(output, /<script>|Poufna|Próbka B|20,11/);
  printReport(data, { ...range, to: "2028-09-01", clientId: 8 }, "free");
  assert.equal(
    output.match(/Klienci · Liczba darmowych zadań miesiąc po miesiącu/g)
      .length,
    2,
  );
  assert.doesNotMatch(output, /<script>|Poufna|Próbka B/);
  const costs = withCosts();
  costs.costs[2].title = "<img onerror=alert()>";
  printReport(costs, range);
  assert.match(output, /&lt;img onerror=alert\(\)&gt;/);
  assert.match(output, />TOOL<\/td>/);
  assert.match(output, />PA0001<\/td>/);
  assert.match(output, />Próbka C<\/td>/);
  assert.doesNotMatch(output, /<img onerror|Poufna/);
});

import { ordered } from "../lib/sorting.ts";

test("sort numbers, dates and Polish labels without mutating the inputs, empty values last", () => {
  const numbers = [null, 2300, 100, 0, 500, undefined].map((value) => ({
    value,
  }));
  const sort = (items, dir) =>
    ordered(items, (x) => x.value, dir).map((x) => x.value);
  assert.deepEqual(sort(numbers, "ascending"), [
    0,
    100,
    500,
    2300,
    null,
    undefined,
  ]);
  assert.deepEqual(sort(numbers, "descending"), [
    2300,
    500,
    100,
    0,
    null,
    undefined,
  ]);
  assert.equal(numbers[0].value, null);
  assert.deepEqual(
    ordered(
      ["Żuk", "Zając", "Łódź", "Lato", "Firma 10", "Firma 2", ""],
      (s) => s,
      "ascending",
    ),
    ["Firma 2", "Firma 10", "Lato", "Łódź", "Zając", "Żuk", ""],
  );
  assert.deepEqual(
    ordered(["2028-01", "2027-12", "2028-02"], (s) => s, "ascending"),
    ["2027-12", "2028-01", "2028-02"],
  );
});

test("monthly values match the filtered totals, preserve empty months and distinguish free work", () => {
  for (const filter of [
    {},
    { kind: "free" },
    { clientId: 8 },
    { categoryId: 2 },
    { from: "2028-01-02" },
  ]) {
    const r = report(sample, { ...range, ...filter });
    for (const rows of [r.clients, r.categories]) {
      for (const k of ["revenue", "count", "paid", "free", "estimate"]) {
        for (const m of r.months)
          assert.equal(
            rows.reduce(
              (n, row) => n + (row.monthly.get(m.month)?.[k] ?? 0),
              0,
            ),
            m[k],
          );
        for (const row of rows)
          assert.equal(
            [...row.monthly.values()].reduce((n, m) => n + m[k], 0),
            row[k],
          );
      }
    }
  }
  const { clients, categories } = report(sample, range);
  assert.equal(clients[0].monthly.has("2028-01"), false);
  assert.equal(clients[1].monthly.get("2027-12").free, 1);
  assert.equal(clients[1].monthly.get("2027-12").revenue, 0);
  assert.equal(categories[0].monthly.get("2028-02").profit, 1505);
  assert.equal(categories[0].monthly.get("2027-12").profit, -2011);
  assert.equal(categories[0].profit, -506);
});
