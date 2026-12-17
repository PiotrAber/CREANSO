import { useId, useState, useRef, useEffect, type ReactNode } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  adjacentPeriod,
  categoryColor,
  monthRange,
  months,
  periodLabel,
  quarters,
  today,
  type Period,
} from "@/lib/format";
import type { Category } from "@/lib/types";

export function Brand() {
  return <span className="brand" role="img" aria-label="Creanso" />;
}
export function Badge({ cat }: { cat: Category }) {
  return (
    <span
      className="badge"
      style={{ "--cat": categoryColor(cat) } as React.CSSProperties}
      title={cat.name}
    >
      {cat.code}
    </span>
  );
}
export function SearchBox({
  value,
  change,
  label,
}: {
  value: string;
  change: (v: string) => void;
  label: string;
}) {
  return (
    <label className="search">
      <Search size={18} />
      <input
        aria-label={label}
        type="search"
        placeholder={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
export function Password({
  label = "Hasło",
  name = "password",
  fresh = false,
}: {
  label?: string;
  name?: string;
  fresh?: boolean;
}) {
  const [visible, toggle] = useState(false);
  return (
    <label>
      {label}
      <span className="password">
        <input
          type={visible ? "text" : "password"}
          name={name}
          required
          minLength={fresh ? 8 : 1}
          maxLength={128}
          autoComplete={fresh ? "new-password" : "current-password"}
        />
        <button
          type="button"
          className="bare"
          aria-label={visible ? "Ukryj hasło" : "Pokaż hasło"}
          onClick={() => toggle(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </span>
    </label>
  );
}
export function Popup({
  title,
  children,
  close,
  busy = false,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      className={wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="pop-title">
        <h2 id={headingId}>{title}</h2>
        <button
          className="bare"
          aria-label="Zamknij"
          disabled={busy}
          onClick={close}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function RangeChooser({
  value,
  set,
}: {
  value: Period;
  set: (v: Period) => void;
}) {
  const [draft, edit] = useState<Period | null>(null);
  const [year, jump] = useState(2027);
  const active = (p: Period) =>
    p.from === draft?.from && p.to === draft.to ? "chosen" : "";
  function pick(p: Period) {
    set(p);
    edit(null);
  }
  const now = today();
  const previous = adjacentPeriod(value, -1);
  const next = adjacentPeriod(value, 1);
  const label = periodLabel(value);
  return (
    <>
      <div className="period-nav" role="group" aria-label="Wybór okresu">
        <button
          className="period-shift"
          aria-label="Poprzedni okres"
          disabled={!previous}
          title={previous ? periodLabel(previous) : undefined}
          onClick={() => previous && set(previous)}
        >
          <ChevronLeft />
        </button>
        <button
          className="control date-button"
          onClick={() => {
            edit(value);
            jump(+value.from.slice(0, 4));
          }}
        >
          <Calendar /> <span aria-live="polite">{label}</span>{" "}
          <ChevronDown size={17} />
        </button>
        <button
          className="period-shift"
          aria-label="Następny okres"
          disabled={!next}
          title={next ? periodLabel(next) : undefined}
          onClick={() => next && set(next)}
        >
          <ChevronRight />
        </button>
      </div>
      {draft && (
        <Popup title="Zakres dat" close={() => edit(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              pick({ from: draft.from, to: draft.to });
            }}
          >
            <div className="quick">
              <button
                type="button"
                onClick={() =>
                  pick(monthRange(+now.slice(0, 4), +now.slice(5, 7)))
                }
              >
                Ten miesiąc
              </button>
              <button
                type="button"
                onClick={() => pick(monthRange(+now.slice(0, 4), 1, 12))}
              >
                Ten rok
              </button>
            </div>
            <div className="year">
              <button
                type="button"
                className="bare"
                disabled={year <= 1900}
                aria-label="Poprzedni rok"
                onClick={() => jump(year - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                type="button"
                className={active(monthRange(year, 1, 12))}
                onClick={() => pick(monthRange(year, 1, 12))}
              >
                Cały rok {year}
              </button>
              <button
                className="bare"
                type="button"
                disabled={year >= 9999}
                aria-label="Następny rok"
                onClick={() => jump(year + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            <div className="quarter">
              {quarters.map((q, i) => (
                <button
                  type="button"
                  key={q}
                  className={active(monthRange(year, i * 3 + 1, 3))}
                  onClick={() => pick(monthRange(year, i * 3 + 1, 3))}
                >
                  {q} kw.
                </button>
              ))}
            </div>
            <div className="month">
              {months.map((m, i) => (
                <button
                  type="button"
                  key={m}
                  className={active(monthRange(year, i + 1))}
                  onClick={() => pick(monthRange(year, i + 1))}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="pair">
              <label>
                Od
                <input
                  type="date"
                  min="1900-01-01"
                  max="9999-12-31"
                  required
                  value={draft.from}
                  onChange={(e) => edit({ ...draft, from: e.target.value })}
                />
              </label>
              <label>
                Do
                <input
                  type="date"
                  required
                  min={draft.from || "1900-01-01"}
                  max="9999-12-31"
                  value={draft.to}
                  onChange={(e) => edit({ ...draft, to: e.target.value })}
                />
              </label>
            </div>
            {draft.from > draft.to && (
              <p role="alert">
                Data końcowa musi przypadać w dniu rozpoczęcia lub później.
              </p>
            )}
            <button className="primary">Zastosuj zakres</button>
          </form>
        </Popup>
      )}
    </>
  );
}
