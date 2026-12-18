import { useState, useRef, useEffect, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Rows3,
} from "lucide-react";
import { ordered, type SortValue, type Direction } from "@/lib/sorting";
import { money, shortMonth, topics } from "@/lib/format";
import { metrics, isCount, type Breakdown, type Metric } from "@/lib/reports";

export type Column<Row> = {
  label: string;
  get: (row: Row) => SortValue;
  render?: (row: Row) => ReactNode;
  className?: string;
  first?: Direction;
};
type Order = { column: string; direction: Direction };
type GridProps<Row> = {
  label: string;
  className: string;
  data: Row[];
  columns: Column<Row>[];
  initial: Order;
  rowKey: (row: Row) => string | number;
  onRow?: (row: Row) => void;
  action?: (row: Row) => ReactNode;
  footer?: ReactNode;
  groupByMonth?: {
    costs?: boolean;
    date: (row: Row) => string;
    amount: (row: Row) => number;
  };
};

function TableViewport({
  children,
  monthly,
}: {
  children: ReactNode;
  monthly: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, mark] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!monthly || !el) return;
    function update() {
      if (!el) return;
      const right = el.scrollWidth - el.clientWidth - el.scrollLeft;
      mark((el.scrollLeft > 1 ? 1 : 0) + (right > 1 ? 2 : 0));
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    observer.observe(el.firstElementChild!);
    el.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [monthly]);
  function move(direction: number) {
    const el = ref.current;
    const width = el
      ?.querySelector("thead th:nth-child(2)")
      ?.getBoundingClientRect().width;
    if (el && width)
      el.scrollBy({
        left: width * direction,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  return (
    <>
      {monthly && edges !== 0 && (
        <div className="month-scroll">
          <span>Przewiń miesiące</span>
          <button
            type="button"
            disabled={!(edges & 1)}
            aria-label="Poprzedni miesiąc"
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <button
            type="button"
            disabled={!(edges & 2)}
            aria-label="Następny miesiąc"
            onClick={() => move(1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
      <div
        className={"scroll grid-scroll" + (monthly ? " monthly-scroll" : "")}
        ref={ref}
      >
        {children}
      </div>
    </>
  );
}

export function Grid<Row>({
  label,
  className,
  data,
  columns,
  initial,
  rowKey,
  onRow,
  action,
  footer,
  groupByMonth,
}: GridProps<Row>) {
  const [order, set] = useState(initial);
  // A different date range may remove the month currently selected for sorting.
  const active = columns.some((c) => c.label === order.column)
    ? order
    : initial;
  const current = columns.find((c) => c.label === active.column)!;
  const sorted = ordered(data, current.get, active.direction);
  const reverse = active.direction === "ascending" ? "descending" : "ascending";
  const select = (column: Column<Row>) =>
    set({
      column: column.label,
      direction: column === current ? reverse : column.first || "ascending",
    });
  const groups = new Map<string, Row[]>();
  if (groupByMonth) {
    for (const row of sorted) {
      const key = groupByMonth.date(row).slice(0, 7);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }
  } else groups.set("", sorted);
  const keys = [...groups.keys()].sort();
  if (
    groupByMonth &&
    active.column === "Data" &&
    active.direction === "descending"
  )
    keys.reverse();
  const icon = active.direction === "ascending" ? <ArrowUp /> : <ArrowDown />;
  return (
    <>
      {columns.some((c) => c.className?.match(/optional|secondary/)) && (
        <div className="compact-order">
          <span>Sortuj wg</span>
          <select
            aria-label={"Sortuj tabelę " + label}
            value={current.label}
            onChange={(e) =>
              select(columns.find((c) => c.label === e.target.value)!)
            }
          >
            {columns.map((c) => (
              <option key={c.label}>{c.label}</option>
            ))}
          </select>
          <button
            type="button"
            aria-label={
              reverse === "ascending" ? "Sortuj rosnąco" : "Sortuj malejąco"
            }
            onClick={() => select(current)}
          >
            {icon}
          </button>
        </div>
      )}
      <TableViewport monthly={className === "matrix"}>
        <table aria-label={label} className={className}>
          <thead>
            <tr>
              {columns.map((c) => {
                const selected = current === c;
                const next = selected ? reverse : c.first || "ascending";
                return (
                  <th
                    scope="col"
                    key={c.label}
                    className={c.className}
                    aria-sort={selected ? active.direction : undefined}
                  >
                    <button
                      type="button"
                      className="sort-header"
                      onClick={() => select(c)}
                      title={
                        next === "ascending"
                          ? "Sortuj rosnąco"
                          : "Sortuj malejąco"
                      }
                    >
                      {c.label}
                      {selected ? icon : <ArrowUpDown />}
                    </button>
                  </th>
                );
              })}
              {action && <th className="end" aria-label="Akcje" />}
            </tr>
          </thead>
          {keys.map((key) => {
            const rows = groups.get(key)!;
            return (
              <tbody key={key}>
                {groupByMonth && (
                  <tr className="group-row">
                    <th
                      colSpan={columns.length + Number(!!action)}
                      scope="rowgroup"
                    >
                      <div>
                        <b>{shortMonth(key)}</b>
                        <span>
                          {groupByMonth.costs
                            ? "Pozycji: " + rows.length
                            : rows.length + " " + topics(rows.length)}
                        </span>
                        <strong>
                          {money(
                            rows.reduce(
                              (s, row) => s + groupByMonth.amount(row),
                              0,
                            ),
                          )}
                        </strong>
                      </div>
                    </th>
                  </tr>
                )}
                {rows.map((row) => (
                  <tr
                    key={rowKey(row)}
                    className={onRow ? "clickable" : undefined}
                    onClick={onRow ? () => onRow(row) : undefined}
                  >
                    {columns.map((c) => (
                      <td className={c.className} key={c.label}>
                        {c.render ? c.render(row) : c.get(row)}
                      </td>
                    ))}
                    {action && <td className="end">{action(row)}</td>}
                  </tr>
                ))}
              </tbody>
            );
          })}
          {footer}
        </table>
      </TableViewport>
    </>
  );
}

export function Mode({
  monthly,
  set,
  list = false,
  monthlyFirst = false,
}: {
  monthly: boolean;
  set: (v: boolean) => void;
  list?: boolean;
  monthlyFirst?: boolean;
}) {
  const overview = (
    <button type="button" aria-pressed={!monthly} onClick={() => set(false)}>
      <Rows3 />
      {list ? "Lista" : "Łącznie"}
    </button>
  );
  const months = (
    <button type="button" aria-pressed={monthly} onClick={() => set(true)}>
      <CalendarDays />
      Miesiąc po miesiącu
    </button>
  );
  return (
    <div className="segments mode" role="group" aria-label="Widok tabeli">
      {monthlyFirst ? months : overview}
      {monthlyFirst ? overview : months}
    </div>
  );
}

export function MetricField({
  value,
  set,
}: {
  value: Metric;
  set: (m: Metric) => void;
}) {
  return (
    <select
      value={value}
      aria-label="Wartość w kolumnach miesięcznych"
      onChange={(e) => set(e.target.value as Metric)}
    >
      {Object.entries(metrics).map(([m, title]) => (
        <option key={m} value={m}>
          {title}
        </option>
      ))}
    </select>
  );
}

export function MonthlyGrid<Row extends Breakdown & { id: number }>({
  rows,
  months,
  metric,
  first,
  label,
  onRow,
  alphabetical = false,
}: {
  rows: Row[];
  months: { month: string }[];
  metric: Metric;
  first: Column<Row>;
  label: string;
  onRow?: (row: Row) => void;
  alphabetical?: boolean;
}) {
  const format = (n: number) => (isCount(metric) ? n : money(n));
  const columns: Column<Row>[] = [
    first,
    ...months.map(
      ({ month }): Column<Row> => ({
        label: shortMonth(month),
        get: (row) => row.monthly.get(month)?.[metric],
        first: "descending",
        className: "num",
        render: (row) => {
          const value = row.monthly.get(month)?.[metric];
          return value === undefined ? (
            <span className="no-data" aria-label="Brak wpisów">
              —
            </span>
          ) : (
            format(value)
          );
        },
      }),
    ),
    {
      label: "Razem",
      className: "num",
      get: (row) => row[metric],
      render: (row) => <b>{format(row[metric])}</b>,
      first: "descending",
    },
  ];
  const footer = rows.length ? (
    <tfoot>
      <tr>
        <th scope="row">Razem</th>
        {columns.slice(1).map((c) => (
          <td className="num" key={c.label}>
            {format(
              rows.reduce((sum, row) => sum + Number(c.get(row) ?? 0), 0),
            )}
          </td>
        ))}
      </tr>
    </tfoot>
  ) : null;
  return (
    <Grid
      data={rows}
      columns={columns}
      label={label + " · " + metrics[metric]}
      rowKey={(row) => row.id}
      className="matrix"
      footer={footer}
      onRow={onRow}
      initial={
        alphabetical
          ? { column: first.label, direction: "ascending" }
          : { column: "Razem", direction: "descending" }
      }
    />
  );
}
