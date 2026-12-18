import { Coins, Layers, TrendingUp } from "lucide-react";
import { categoryColor, money, months, shortMonth, topics } from "@/lib/format";
import type { report } from "@/lib/reports";
type Result = ReturnType<typeof report>;

function Bars({ rows }: { rows: Result["months"] }) {
  const max = Math.max(100, ...rows.flatMap((m) => [m.revenue, m.costs || 0]));
  const unit = Math.pow(10, Math.floor(Math.log10(max / 5)));
  const step = Math.ceil(max / 5 / unit) * unit;
  const scale = 5 * step;
  const short = rows.length > 4;
  return (
    <div className="plot-scroll">
      <div
        className="plot"
        style={{ minWidth: Math.min(rows.length, 120) * 56 + 56 }}
      >
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="rule" style={{ bottom: i * 20 + "%" }}>
            <span>
              {i * step >= 100000000
                ? new Intl.NumberFormat("pl", { notation: "compact" }).format(
                    (i * step) / 100,
                  ) + " zł"
                : money(i * step)}
            </span>
          </div>
        ))}
        <div className="groups">
          {rows.map((row) => {
            const title =
              shortMonth(row.month) +
              " · Przychód " +
              money(row.revenue) +
              " · Koszty " +
              money(row.costs);
            return (
              <div
                className="bars"
                key={row.month}
                title={title}
                aria-label={title}
                role="img"
              >
                {[row.revenue, row.costs || 0].map((v, i) => (
                  <div
                    key={i}
                    style={{ height: (v / scale) * 100 + "%" }}
                    className={i ? "expenditure" : "income"}
                  >
                    {!short && v > 0 && <b>{money(v).replace(" zł", "")}</b>}
                  </div>
                ))}
                <span>
                  {short
                    ? shortMonth(row.month).split(" ")[0]
                    : months[+row.month.slice(5, 7) - 1]}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
function Donut({ r }: { r: Result }) {
  let angle = 0;
  const parts: string[] = [];
  for (const c of r.categories.filter((c) => c.revenue > 0)) {
    const from = angle;
    angle += (360 * c.revenue) / r.totals.revenue;
    parts.push(categoryColor(c) + " " + from + "deg " + angle + "deg");
  }
  return (
    <div className="donut-wrap">
      <div
        className="donut"
        style={{
          background: parts.length
            ? "conic-gradient(" + parts.join(",") + ")"
            : "#eeece9",
        }}
      >
        <div>
          <strong>{r.totals.count}</strong>
          {topics(r.totals.count)}
        </div>
      </div>
      <div className="key-list">
        {r.categories.map((c) => (
          <div key={c.id} title={c.name}>
            <span className="dot" style={{ background: categoryColor(c) }} />
            <b>{c.code}</b>
            <span>{money(c.revenue)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
export function Overview({ r }: { r: Result }) {
  const a = r.totals;
  const gaps = r.months.filter((m) => m.revenue && !m.costs);
  return (
    <section className="panel overview">
      <div className="summary">
        <div>
          <span>
            <TrendingUp />
            Przychód
          </span>
          <strong>{money(a.revenue)}</strong>
          <small>W tym estymacje {money(a.estimate)}</small>
        </div>
        <div>
          <span>
            <Layers />
            Koszty
          </span>
          <strong>{money(a.costs)}</strong>
          <small>
            <a className="cost-link" href="#koszty">
              Zobacz podział kosztów →
            </a>
          </small>
        </div>
        <div>
          <span>
            <Coins />
            Wynik
          </span>
          <strong className={(a.profit || 0) < 0 ? "negative" : "positive"}>
            {money(a.profit, true)}
          </strong>
          <small>Przychód po odjęciu zapisanych kosztów</small>
        </div>
      </div>
      {gaps.length > 0 && (
        <p className="notice">
          Brak wpisanych kosztów za{" "}
          {gaps.map((m) => shortMonth(m.month)).join(", ")}. Wynik może być
          zawyżony.
        </p>
      )}
      <div className="charts">
        <div>
          <div className="chart-head">
            <h2>Przychody i koszty</h2>
            <div className="legend">
              <span>
                <i className="dot" />
                Przychody
              </span>
              <span>
                <i className="dot pale" />
                Koszty
              </span>
            </div>
          </div>
          <Bars rows={r.months} />
        </div>
        <div>
          <h2>Przychód wg kategorii</h2>
          <Donut r={r} />
        </div>
      </div>
    </section>
  );
}
