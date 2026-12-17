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
    { id: 1, date: range.from, categoryId: 1, amount: 2011 },
    { id: 2, date: "2028-03-01", categoryId: 2, amount: 301 },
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
      [8, 1708, null],
      [9, 0, null],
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

test("cost allocation only where category and date determine costs", () => {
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
    assert.equal(r.includeCosts, false);
    assert.equal(r.costs.length, 0);
    for (const group of [
      r.totals,
      ...r.months,
      ...r.categories,
      ...r.clients,
    ]) {
      assert.equal(group.costs, null);
      assert.equal(group.profit, null);
    }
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
  exportCsv(data, { ...range, clientId: 8 }, "count");
  assert.doesNotMatch(await download.text(), /20,11|Próbka B|"Wynik"/);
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
    output.match(/Klienci · Liczba darmowych tematów miesiąc po miesiącu/g)
      .length,
    2,
  );
  assert.doesNotMatch(output, /<script>|Poufna|Próbka B/);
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
