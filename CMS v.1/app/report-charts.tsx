import { useState } from "react";
import {
  categoryColor,
  money,
  periodLabel,
  shortMonth,
  type Period,
} from "@/lib/format";
import type { report } from "@/lib/reports";

type Result = ReturnType<typeof report>;
const measures = { revenue: "Przychód", costs: "Koszty", count: "Zadania" };
type Measure = keyof typeof measures;

const percent = new Intl.NumberFormat("pl-PL", {
  style: "percent",
  maximumFractionDigits: 1,
});

function value(amount: number, metric: Measure) {
  return metric === "count" ? amount.toLocaleString("pl-PL") : money(amount);
}

function ChartHeader({
  title,
  metric,
  set,
}: {
  title: string;
  metric: Measure;
  set: (m: Measure) => void;
}) {
  return (
    <div className="bar">
      <h2>{title}</h2>
      <select
        aria-label={"Miara wykresu „" + title + "”"}
        value={metric}
        onChange={(e) => set(e.target.value as Measure)}
      >
        {Object.entries(measures).map(([m, label]) => (
          <option value={m} key={m}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

function MonthlyProfit({ r, period }: { r: Result; period: Period }) {
  // All bars share one scale. Empty months and recorded zero results differ.
  const high = r.months.reduce((n, m) => Math.max(n, m.profit), 0);
  const low = r.months.reduce((n, m) => Math.min(n, m.profit), 0);
  const span = high - low || 1;
  const zero = (-low / span) * 100;
  const sameYear = period.from.slice(0, 4) === period.to.slice(0, 4);
  const gaps = r.months.some((m) => m.revenue && !m.costs);
  return (
    <section className="panel list report-plot">
      <div className="bar">
        <h2>Wynik miesięczny</h2>
        <div className="profit-total">
          {periodLabel(period)}
          <strong className={r.totals.profit < 0 ? "loss" : ""}>
            {money(r.totals.profit, true)}
          </strong>
        </div>
      </div>
      <div className="profit-scroll">
        <ol
          className="profit-series"
          aria-label="Wynik miesięczny"
          style={{ "--zero": zero + "%" } as React.CSSProperties}
        >
          {r.months.map((m) => {
            const active = m.count > 0 || m.costs > 0;
            const size = (Math.abs(m.profit) / span) * 100;
            const label = shortMonth(m.month);
            return (
              <li
                key={m.month}
                className={m.profit < 0 ? "loss" : active ? "" : "vacant"}
              >
                <time dateTime={m.month}>
                  {sameYear ? label.slice(0, 3) : label}
                </time>
                <span className="profit-track" aria-hidden="true">
                  <i style={{ "--size": size + "%" } as React.CSSProperties} />
                </span>
                <b aria-label={active ? undefined : "Brak wpisów"}>
                  {active ? money(m.profit, true) : "—"}
                </b>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="hint">
        Przychód z estymacjami pomniejszony o zapisane koszty. Kreska oznacza
        brak wpisów.
        {gaps && " W miesiącach bez wpisanych kosztów wynik może być zawyżony."}
      </p>
    </section>
  );
}

function CategoryShare({ r }: { r: Result }) {
  const [selected, set] = useState<Measure | null>(null);
  const metric =
    selected ??
    (r.totals.costs ? "costs" : r.totals.revenue ? "revenue" : "count");
  const rows = r.categories
    .filter((c) => c[metric] > 0)
    .sort((a, b) => b[metric] - a[metric]);
  const total = r.totals[metric];
  let sum = 0;
  const stops: string[] = [];
  for (const c of rows) {
    const start = sum;
    sum += c[metric];
    stops.push(
      categoryColor(c) +
        " " +
        (start / total) * 100 +
        "% " +
        (sum / total) * 100 +
        "%",
    );
  }
  return (
    <section className="panel list report-plot">
      <ChartHeader title="Udział kategorii" metric={metric} set={set} />
      {rows.length ? (
        <>
          <div className="share-body">
            <div
              className="donut"
              aria-hidden="true"
              style={{ background: "conic-gradient(" + stops.join(",") + ")" }}
            >
              <div>
                <strong>{percent.format(rows[0][metric] / total)}</strong>
                {rows[0].code}
              </div>
            </div>
            <div className="key-list">
              {rows.map((c) => (
                <div key={c.id} title={c.name}>
                  <span
                    className="dot"
                    style={{ background: categoryColor(c) }}
                  />
                  <b>{c.code}</b>
                  <small>{percent.format(c[metric] / total)}</small>
                  <span>{value(c[metric], metric)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="sumline">
            Razem <b>{value(total, metric)}</b>
          </div>
        </>
      ) : (
        <p className="empty">Brak wartości dla tej miary.</p>
      )}
    </section>
  );
}

function ClientRanking({ r }: { r: Result }) {
  const [selected, set] = useState<Measure | null>(null);
  const [all, expand] = useState(false);
  const metric =
    selected ??
    (r.totals.revenue ? "revenue" : r.totals.count ? "count" : "costs");
  const rows = r.clients
    .filter((c) => c[metric] > 0)
    .sort(
      (a, b) => b[metric] - a[metric] || a.name.localeCompare(b.name, "pl"),
    );
  return (
    <section className="panel list report-plot">
      <ChartHeader title="Ranking klientów" metric={metric} set={set} />
      {rows.length ? (
        <ol className="rank-list">
          {(all ? rows : rows.slice(0, 5)).map((c) => (
            <li key={c.id}>
              <a className="link" href={"#klienci/" + c.id}>
                {c.name}
              </a>
              <b>{value(c[metric], metric)}</b>
              <span aria-hidden="true">
                <i
                  className="income"
                  style={{ width: (c[metric] / rows[0][metric]) * 100 + "%" }}
                />
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty">Brak wartości dla tej miary.</p>
      )}
      {metric === "costs" && (
        <p className="hint">
          Koszty klientów i ich zadań, bez kosztów ogólnych.
        </p>
      )}
      {rows.length > 5 && (
        <button
          className="text-button"
          aria-expanded={all}
          onClick={() => expand(!all)}
        >
          {all
            ? "Pokaż pierwszą piątkę"
            : "Pokaż wszystkich (" + rows.length + ")"}
        </button>
      )}
    </section>
  );
}

export function ReportCharts({ r, period }: { r: Result; period: Period }) {
  if (!r.totals.count && !r.costs.length)
    return (
      <section className="panel list report-plot">
        <h2>Wykresy</h2>
        <p className="empty">Brak danych dla wybranego okresu i filtrów.</p>
      </section>
    );
  return (
    <>
      <MonthlyProfit r={r} period={period} />
      <div className="split report-breakdown">
        <CategoryShare r={r} />
        <ClientRanking r={r} />
      </div>
    </>
  );
}
