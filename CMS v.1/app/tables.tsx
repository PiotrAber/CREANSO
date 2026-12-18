import { Grid, Mode, MonthlyGrid, MetricField, type Column } from "./grid";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Trash2,
  ChevronRight,
  StickyNote,
  Plus,
  Pencil,
  Contact,
  Download,
  Printer,
} from "lucide-react";
import { FixedCosts } from "./costs";
import { ClientIcon } from "./client-icon";
import { Badge, SearchBox } from "./controls";
import {
  paymentLabel,
  standardTerms,
  byName,
  datePL,
  kinds,
  money,
  norm,
  shortMonth,
  type Open,
  type Period,
} from "@/lib/format";
import {
  exportCsv,
  printReport,
  report,
  type Filters,
  type Totals,
  type Metric,
} from "@/lib/reports";
import type { Data, Client, Entry } from "@/lib/types";
type Result = ReturnType<typeof report>;
type Props = { data: Data; open: Open };
type Chooser = Omit<Filters, "from" | "to">;

function Empty({
  children = "Brak pozycji w tym okresie.",
}: {
  children?: React.ReactNode;
}) {
  return <div className="empty">{children}</div>;
}
function FiltersRow({
  data,
  filters,
  set,
  hideClient = false,
}: {
  data: Data;
  filters: Chooser;
  set: (v: Chooser) => void;
  hideClient?: boolean;
}) {
  return (
    <div className="filters">
      {!hideClient && (
        <select
          aria-label="Filtr klientów"
          value={filters.clientId || ""}
          onChange={(e) =>
            set({ ...filters, clientId: Number(e.target.value) || undefined })
          }
        >
          <option value="">Wszyscy klienci</option>
          {[...data.clients].sort(byName).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.archivedAt ? " (archiwum)" : ""}
            </option>
          ))}
        </select>
      )}
      <select
        aria-label="Filtr kategorii"
        value={filters.categoryId || ""}
        onChange={(e) =>
          set({ ...filters, categoryId: Number(e.target.value) || undefined })
        }
      >
        <option value="">Wszystkie kategorie</option>
        {data.categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.code} · {c.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Filtr typów"
        value={filters.kind || ""}
        onChange={(e) =>
          set({
            ...filters,
            kind: (e.target.value as Entry["kind"]) || undefined,
          })
        }
      >
        <option value="">Wszystkie typy</option>
        <option value="paid">Rozliczeniowe</option>
        <option value="estimate">Estymacje</option>
        <option value="free">Darmowe</option>
      </select>
    </div>
  );
}
function DashboardTotals({ rows }: { rows: Result["clients"] }) {
  if (!rows.length) return null;
  const sum = (field: "count" | "revenue" | "costs" | "profit") =>
    rows.reduce((total, row) => total + row[field], 0);
  const count = sum("count");
  const costs = money(sum("costs"));
  const profit = money(sum("profit"), true);
  return (
    <tfoot title="Suma widocznych klientów bez kosztów ogólnych firmy">
      <tr>
        <th scope="row">
          Razem
          <span className="mobile-only">Zadania</span>
          <span className="mobile-only">Koszty</span>
          <span className="medium-only">Wynik</span>
        </th>
        <td className="secondary" />
        <td className="secondary center">{count}</td>
        <td className="num">
          {money(sum("revenue"))}
          <span className="mobile-only">{count}</span>
          <span className="mobile-only">{costs}</span>
          <span className="medium-only">{profit}</span>
        </td>
        <td className="secondary num">{costs}</td>
        <td className="optional num">{profit}</td>
        <td className="end" />
      </tr>
    </tfoot>
  );
}

export function Directory({
  r,
  open,
  home = false,
  archive = false,
  data,
  period,
}: Props & { r: Result; home?: boolean; archive?: boolean; period: Period }) {
  const [query, change] = useState("");
  const [monthly, toggle] = useState(false);
  const [metric, measure] = useState<Metric>("revenue");
  const [category, choose] = useState(0);
  const result =
    monthly && category ? report(data, { ...period, categoryId: category }) : r;
  const needle = norm(query);
  const archived = data.clients.filter((c) => c.archivedAt).length;
  const found = result.clients.filter(
    (c) =>
      (home
        ? !c.archivedAt || c.count > 0 || c.costs > 0
        : !!c.archivedAt === archive) &&
      (!monthly || !category || c.count || c.costs) &&
      [
        c.name,
        c.company,
        c.contactName,
        c.taxId,
        c.email,
        c.phone,
        c.billingEmail,
        paymentLabel(c),
      ].some((s) => norm(s).includes(needle)),
  );
  const label = home
    ? "Klienci"
    : archive
      ? "Archiwum klientów"
      : "Kartoteka klientów";
  type Row = Result["clients"][number];
  const first: Column<Row> = {
    label: "Klient",
    get: (c) => c.name,
    render: (c) => (
      <a href={"#klienci/" + c.id} className="entity">
        <ClientIcon name={c.name} logo={c.logo} iconColor={c.iconColor} />
        <span>
          {c.name}
          {home && c.archivedAt && <small>Archiwum</small>}
          {!home && !monthly && (
            <small className="medium-only">Termin: {paymentLabel(c)}</small>
          )}
        </span>
      </a>
    ),
  };
  const columns: Column<Row>[] = [first];
  if (!home)
    columns.push(
      {
        label: "Kontakt",
        className: "optional",
        get: (c) => c.contactName || c.email || c.phone,
        render: (c) => (
          <>
            {c.contactName || c.email || c.phone || "—"}
            {c.contactName && <small>{c.email || c.phone}</small>}
          </>
        ),
      },
      {
        label: "NIP / VAT ID",
        className: "optional",
        get: (c) => c.taxId,
        render: (c) => c.taxId || "—",
      },
      {
        label: "Termin płatności",
        className: "optional terms",
        get: (c) => c.paymentTerms || standardTerms,
        render: (c) => (
          <>
            {c.paymentTerms || standardTerms}
            {!c.paymentTerms && <small>domyślnie</small>}
          </>
        ),
      },
    );
  const categories = (row: Row) =>
    r.categories.filter((cat) => row.categoryIds.includes(cat.id));
  columns.push(
    {
      label: "Kategorie",
      className: "secondary",
      get: (c) =>
        categories(c)
          .map((cat) => cat.code)
          .join(" "),
      render: (c) => (
        <div className="badges">
          {categories(c).map((cat) => (
            <Badge key={cat.id} cat={cat} />
          ))}
          {!c.categoryIds.length && "—"}
        </div>
      ),
    },
    {
      label: "Zadania",
      className: "secondary center",
      get: (c) => c.count,
      first: "descending",
    },
  );
  if (!home)
    columns.push({
      label: "Darmowe",
      className: "optional center",
      get: (c) => c.free,
      first: "descending",
    });
  columns.push({
    label: "Przychód",
    className: "num",
    get: (c) => c.revenue,
    render: (c) => <b>{money(c.revenue)}</b>,
    first: "descending",
  });
  if (home)
    columns.push(
      {
        label: "Koszty",
        className: "secondary num",
        get: (c) => c.costs,
        render: (c) => money(c.costs),
        first: "descending",
      },
      {
        label: "Wynik",
        className: "optional num",
        get: (c) => c.profit,
        render: (c) => <b>{money(c.profit, true)}</b>,
        first: "descending",
      },
    );
  function details(c: Row) {
    location.hash = "klienci/" + c.id;
  }
  return (
    <section className="panel list">
      <div className="bar">
        <div className="bar-title">
          <h2>{label}</h2>
          <Mode monthly={monthly} set={toggle} />
        </div>
        <div className="tools">
          <SearchBox value={query} change={change} label="Szukaj klienta" />
          <button className="outline" onClick={() => open({ type: "client" })}>
            <Plus />
            Dodaj klienta
          </button>
        </div>
      </div>
      {!home && (
        <div
          role="navigation"
          className="client-tabs"
          aria-label="Status klientów"
        >
          <a href="#klienci" aria-current={!archive ? "page" : undefined}>
            Aktywni <span>{data.clients.length - archived}</span>
          </a>
          <a
            href="#klienci/archiwum"
            aria-current={archive ? "page" : undefined}
          >
            <Archive size={16} /> Archiwum <span>{archived}</span>
          </a>
        </div>
      )}
      {monthly ? (
        <>
          <div className="month-tools">
            <MetricField value={metric} set={measure} />
            <select
              aria-label="Kategoria w widoku miesięcznym"
              value={category}
              onChange={(e) => choose(Number(e.target.value))}
            >
              <option value="0">Wszystkie kategorie</option>
              {r.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </div>
          <MonthlyGrid
            label={label}
            months={result.months}
            rows={found}
            metric={metric}
            first={first}
            onRow={details}
            alphabetical={!home}
          />
        </>
      ) : (
        <Grid
          label={label}
          columns={columns}
          data={found}
          className="directory"
          footer={home ? <DashboardTotals rows={found} /> : undefined}
          onRow={details}
          rowKey={(c) => c.id}
          initial={
            home
              ? { column: "Przychód", direction: "descending" }
              : { column: "Klient", direction: "ascending" }
          }
          action={() => <ChevronRight aria-hidden size={18} />}
        />
      )}
      {!found.length && (
        <Empty>
          {query || (category && monthly)
            ? "Brak klientów pasujących do filtrów."
            : archive
              ? "Archiwum jest puste."
              : "Dodaj pierwszego klienta, aby przypisać mu zadania."}
        </Empty>
      )}
    </section>
  );
}

export function Profile({
  data,
  open,
  client: c,
  period,
}: Props & { client: Client; period: Period }) {
  const total = report(data, { ...period, clientId: c.id }).totals;
  const details = (title: string, items: [string, string][]) => (
    <div>
      <h3>{title}</h3>
      <dl>
        {items.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
  return (
    <>
      <section className="panel list">
        <div className="bar">
          <div className="profile-id">
            <button
              className="bare"
              aria-label="Edytuj logo i kolor klienta"
              title="Edytuj logo i kolor klienta"
              onClick={() => open({ type: "client", item: c })}
            >
              <ClientIcon name={c.name} logo={c.logo} iconColor={c.iconColor} />
            </button>
            <h2>Kartoteka klienta</h2>
          </div>
          <div className="profile-actions">
            <button
              className="outline"
              onClick={() => open({ type: "client", item: c })}
            >
              <Pencil />
              Edytuj kartotekę
            </button>
            {data.user.admin && !c.archivedAt && (
              <button
                className="outline"
                onClick={() => open({ type: "cost", clientId: c.id })}
              >
                <Plus />
                Dodaj koszt stały
              </button>
            )}
          </div>
        </div>
        {c.archivedAt && (
          <p className="notice">
            W archiwum od{" "}
            {new Date(c.archivedAt).toLocaleDateString("pl-PL", {
              timeZone: "Europe/Warsaw",
            })}
            . Historia pozostaje w raportach. Aby dodawać zadania, przywróć
            klienta.
          </p>
        )}
        <div className="details">
          {details("Kontakt", [
            ["Osoba kontaktowa", c.contactName],
            ["E-mail", c.email],
            ["Telefon", c.phone],
          ])}
          {details("Dane rozliczeniowe", [
            ["Nazwa firmy", c.company],
            ["NIP / VAT ID", c.taxId],
            ["Adres do faktury", c.address],
            ["E-mail do faktur", c.billingEmail],
            ["Termin płatności", paymentLabel(c)],
          ])}
        </div>
        {c.notes && (
          <p className="notes">
            <b>Notatki wewnętrzne</b>
            {c.notes}
          </p>
        )}
        <div className="subtotal">
          <span>
            Przychód <b>{money(total.revenue)}</b>
          </span>
          <span>
            Rozliczeniowe <b>{money(total.paid)}</b>
          </span>
          <span>
            Estymacje <b>{money(total.estimate)}</b>
          </span>
          <span>
            Darmowe <b>{total.free}</b>
          </span>
          <span>
            Koszty <b>{money(total.costs)}</b>
          </span>
          <span>
            Wynik <b>{money(total.profit, true)}</b>
          </span>
          <a href={"#raporty/" + c.id}>Raport klienta</a>
        </div>
        {data.user.admin && (
          <div className="client-actions">
            <button
              onClick={() =>
                open({
                  type: c.archivedAt ? "restoreClient" : "archiveClient",
                  item: c,
                })
              }
            >
              {c.archivedAt ? (
                <>
                  <ArchiveRestore />
                  Przywróć klienta
                </>
              ) : (
                <>
                  <Archive />
                  Przenieś do archiwum
                </>
              )}
            </button>
            <button
              className="bare danger"
              onClick={() => open({ type: "deleteClient", item: c })}
            >
              <Trash2 /> Usuń klienta
            </button>
          </div>
        )}
      </section>
      <FixedCosts data={data} client={c} open={open} />
      <Entries
        key={c.id}
        data={data}
        open={open}
        period={period}
        clientId={c.id}
      />
    </>
  );
}

export function Entries({
  data,
  open,
  period,
  clientId,
}: Props & { period: Period; clientId?: number }) {
  const [filters, set] = useState<Chooser>({ clientId });
  const [q, change] = useState("");
  const [monthly, toggle] = useState(false);
  const clients = new Map(data.clients.map((c) => [c.id, c.name]));
  const cats = new Map(data.categories.map((c) => [c.id, c]));
  const rows = report(data, { ...period, ...filters })
    .entries.reverse()
    .filter((e) =>
      norm(
        [
          e.title,
          e.taskCode,
          e.author,
          clients.get(e.clientId),
          ...e.notes.map((n) => n.body),
        ].join(" "),
      ).includes(norm(q)),
    );
  const expenses = new Map<number, number>();
  for (const cost of data.costs)
    if (cost.entryId)
      expenses.set(
        cost.entryId,
        (expenses.get(cost.entryId) || 0) + cost.amount,
      );
  const label = clientId ? "Zadania klienta" : "Lista zadań";
  const edit = (item: Entry) => open({ type: "entry", item });
  const columns: Column<Entry>[] = [
    {
      label: "Data",
      className: "secondary",
      get: (e) => e.date,
      render: (e) => datePL(e.date),
      first: "descending",
    },
    {
      label: "ID",
      className: "secondary task-code",
      get: (e) => e.taskCode,
    },
    {
      label: "Zadanie",
      get: (e) => e.title,
      render: (e) => (
        <>
          <button
            className="text-button"
            onClick={(ev) => {
              ev.stopPropagation();
              edit(e);
            }}
          >
            {e.title}
          </button>
          <small className="mobile-only">
            {e.taskCode} · {datePL(e.date)} · {cats.get(e.categoryId)?.code} ·{" "}
            {kinds[e.kind]}
          </small>
          {!!expenses.get(e.id) && (
            <small className="mobile-only">
              Koszty {money(expenses.get(e.id)!)}
            </small>
          )}
          {!clientId && (
            <small className="medium-only">{clients.get(e.clientId)}</small>
          )}
          <button
            type="button"
            className="task-cost-shortcut"
            aria-label={"Dodaj koszt do zadania " + e.taskCode}
            onClick={(event) => {
              event.stopPropagation();
              open({ type: "cost", entryId: e.id });
            }}
          >
            <Plus aria-hidden />
            Dodaj koszt
          </button>
        </>
      ),
    },
  ];
  if (!clientId)
    columns.push({
      label: "Klient",
      className: "optional",
      get: (e) => clients.get(e.clientId),
      render: (e) => (
        <a
          className="link"
          onClick={(ev) => ev.stopPropagation()}
          href={"#klienci/" + e.clientId}
        >
          {clients.get(e.clientId)}
        </a>
      ),
    });
  columns.push(
    {
      label: "Kategoria",
      className: "secondary",
      get: (e) => cats.get(e.categoryId)?.code,
      render: (e) => <Badge cat={cats.get(e.categoryId)!} />,
    },
    { label: "Typ", className: "secondary", get: (e) => kinds[e.kind] },
    { label: "Autor", className: "optional", get: (e) => e.author },
    {
      label: "Notatki",
      className: "note-column center",
      get: (e) => e.notes.length,
      first: "descending",
      render: (e) => (
        <button
          type="button"
          className={"note-link" + (e.notes.length ? " has-notes" : "")}
          aria-label={
            "Notatki do zadania " + e.title + " (" + e.notes.length + ")"
          }
          title={e.notes.length ? "Pokaż notatki" : "Dodaj notatkę"}
          onClick={(event) => {
            event.stopPropagation();
            open({ type: "notes", item: e });
          }}
        >
          <StickyNote />
          {e.notes.length || "+"}
        </button>
      ),
    },
    {
      label: "Koszty",
      className: "secondary num",
      get: (e) => expenses.get(e.id) || 0,
      render: (e) => (expenses.get(e.id) ? money(expenses.get(e.id)!) : "—"),
      first: "descending",
    },
    {
      label: "Kwota",
      className: "num",
      get: (e) => e.amount,
      render: (e) => <b>{money(e.amount)}</b>,
      first: "descending",
    },
  );
  return (
    <section className="panel list">
      <div className="bar">
        <div className="bar-title">
          <h2>
            {label} <small>{rows.length}</small>
          </h2>
          <Mode monthly={monthly} set={toggle} list />
        </div>
        <SearchBox
          label="Szukaj ID, zadania lub notatki"
          value={q}
          change={change}
        />
      </div>
      <FiltersRow
        data={data}
        filters={filters}
        set={set}
        hideClient={!!clientId}
      />
      <Grid
        key={monthly ? "months" : "list"}
        className="entries"
        label={label}
        data={rows}
        columns={columns}
        initial={{
          column: "Data",
          direction: monthly ? "ascending" : "descending",
        }}
        onRow={edit}
        rowKey={(e) => e.id}
        action={() => <Pencil size={16} aria-hidden />}
        groupByMonth={
          monthly ? { date: (e) => e.date, amount: (e) => e.amount } : undefined
        }
      />
      {!rows.length ? (
        <Empty>Brak zadań dla wybranego okresu i filtrów.</Empty>
      ) : (
        <div className="sumline">
          Razem <b>{money(rows.reduce((sum, e) => sum + e.amount, 0))}</b>
        </div>
      )}
    </section>
  );
}

function Financial({
  title,
  first,
  rows,
  costs,
  initial,
}: {
  title: string;
  first: Column<SummaryRow>;
  rows: SummaryRow[];
  costs: boolean;
  initial: OrderBy;
}) {
  const columns: Column<SummaryRow>[] = [
    first,
    { label: "Zadania", get: (r) => r.count, first: "descending" },
    { label: "Darmowe", get: (r) => r.free, first: "descending" },
    {
      label: "Rozliczeniowe",
      get: (r) => r.paid,
      render: (r) => money(r.paid),
      first: "descending",
    },
    {
      label: "Estymacje",
      get: (r) => r.estimate,
      render: (r) => money(r.estimate),
      first: "descending",
    },
    {
      label: "Przychód",
      get: (r) => r.revenue,
      render: (r) => <b>{money(r.revenue)}</b>,
      first: "descending",
    },
  ];
  if (costs)
    columns.push(
      {
        label: "Koszty",
        get: (r) => r.costs,
        render: (r) => money(r.costs),
        first: "descending",
      },
      {
        label: "Wynik",
        get: (r) => r.profit,
        render: (r) => money(r.profit, true),
        first: "descending",
      },
    );
  return (
    <>
      <Grid
        label={title}
        className="financial"
        data={rows}
        columns={columns}
        rowKey={(r) => r.label}
        initial={initial}
      />
      {!rows.length && <Empty />}
    </>
  );
}
type SummaryRow = Totals & { label: string };
type OrderBy = { column: string; direction: "ascending" | "descending" };

export function Reports({
  data,
  period,
  clientId,
}: {
  data: Data;
  period: Period;
  clientId?: number;
}) {
  const [f, set] = useState<Chooser>({ clientId });
  const [error, warn] = useState("");
  const filters = { ...period, ...f };
  const r = report(data, filters);
  const a = r.totals;
  const [monthly, toggle] = useState(false);
  const [metric, measure] = useState<Metric>("revenue");
  const cats = r.categories.filter((c) => c.count || c.costs);
  const clients = r.clients.filter((c) => c.count || c.costs);
  function download(print = false) {
    try {
      warn("");
      (print ? printReport : exportCsv)(
        data,
        filters,
        monthly ? metric : undefined,
      );
    } catch (e) {
      warn(e instanceof Error ? e.message : "Błąd eksportu.");
    }
  }
  return (
    <>
      <section className="panel list">
        <div className="bar">
          <div className="bar-title">
            <h2>Eksport raportu</h2>
            <Mode monthly={monthly} set={toggle} />
          </div>
          <div className="tools">
            <button onClick={() => download(true)}>
              <Printer />
              Drukuj / PDF
            </button>
            <button className="primary" onClick={() => download()}>
              <Download />
              Pobierz CSV
            </button>
          </div>
        </div>
        <FiltersRow data={data} filters={f} set={set} />
        {monthly && (
          <div className="month-tools">
            <MetricField value={metric} set={measure} />
            <span className="hint">
              Podział na miesiące obejmuje kategorie i klientów, również w
              eksporcie.
            </span>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="subtotal">
          <span>
            Przychód <b>{money(a.revenue)}</b>
          </span>
          <span>
            Zadania <b>{a.count}</b>
          </span>
          <span>
            Darmowe <b>{a.free}</b>
          </span>
          {r.includeCosts && (
            <>
              <span>
                Koszty <b>{money(a.costs)}</b>
              </span>
              <span>
                Wynik <b>{money(a.profit, true)}</b>
              </span>
            </>
          )}
        </div>
        <p className="hint">
          Eksport zawiera podsumowanie i szczegóły wszystkich wybranych pozycji.{" "}
          {!f.kind && "Przychód obejmuje estymacje i zadania rozliczeniowe. "}
          {f.kind
            ? "Koszty dotyczą tylko zadań wybranego typu."
            : f.clientId
              ? "Wynik uwzględnia koszty stałe klienta i koszty jego zadań."
              : "Koszty ogólne wchodzą do wyniku firmy. Nie rozdzielamy ich między klientów."}
        </p>
        {r.includeCosts && r.months.some((m) => m.revenue && !m.costs) && (
          <p className="notice">
            W części okresu nie wpisano kosztów. Wynik może być zawyżony.
          </p>
        )}
      </section>
      <section className="panel list">
        <div className="bar">
          <h2>Miesiące</h2>
        </div>
        <Financial
          title="Miesiące"
          first={{
            label: "Miesiąc",
            get: (r) => r.label,
            render: (r) => shortMonth(r.label),
          }}
          initial={{ column: "Miesiąc", direction: "ascending" }}
          rows={r.months.map((m) => ({ ...m, label: m.month }))}
          costs={r.includeCosts}
        />
      </section>
      <section className="panel list">
        <div className="bar">
          <h2>Kategorie</h2>
        </div>
        {monthly ? (
          <MonthlyGrid
            rows={cats}
            months={r.months}
            first={{
              label: "Kategoria",
              get: (c) => c.code,
              render: (c) => <Badge cat={c} />,
            }}
            metric={metric}
            label="Kategorie"
          />
        ) : (
          <Financial
            title="Kategorie"
            first={{ label: "Kategoria", get: (c) => c.label }}
            initial={{ column: "Kategoria", direction: "ascending" }}
            rows={cats.map((c) => ({ ...c, label: c.code }))}
            costs={r.includeCosts}
          />
        )}
        {monthly && !cats.length && <Empty />}
      </section>
      <section className="panel list">
        <div className="bar">
          <h2>Klienci</h2>
        </div>
        {monthly ? (
          <MonthlyGrid
            rows={clients}
            months={r.months}
            first={{
              label: "Klient",
              get: (c) => c.name,
              render: (c) => (
                <a href={"#klienci/" + c.id} className="link">
                  {c.name}
                </a>
              ),
            }}
            metric={metric}
            label="Klienci"
          />
        ) : (
          <Financial
            title="Klienci"
            first={{ label: "Klient", get: (c) => c.label }}
            initial={{ column: "Przychód", direction: "descending" }}
            rows={clients.map((c) => ({ ...c, label: c.name }))}
            costs={r.includeCosts}
          />
        )}
        {monthly && !clients.length && <Empty />}
      </section>
    </>
  );
}

export function Settings({ data, open }: Props) {
  const admin = data.user.admin;

  return (
    <>
      <div className="split">
        <section className="panel list">
          <div className="bar">
            <h2>Kategorie</h2>
            {admin && (
              <button
                className="outline"
                onClick={() => open({ type: "category" })}
              >
                <Plus />
                Dodaj kategorię
              </button>
            )}
          </div>
          {data.categories.map((c) => (
            <div className="record" key={c.id}>
              <Badge cat={c} />
              <span>{c.name}</span>
              {admin && (
                <button
                  className="bare"
                  aria-label={"Edytuj " + c.code}
                  onClick={() => open({ type: "category", item: c })}
                >
                  <Pencil />
                </button>
              )}
            </div>
          ))}
        </section>
        <section className="panel list">
          <div className="bar">
            <h2>{admin ? "Użytkownicy" : "Moje konto"}</h2>
            {admin && (
              <button
                className="outline"
                onClick={() => open({ type: "user" })}
              >
                <Plus />
                Dodaj użytkownika
              </button>
            )}
          </div>
          {(admin ? data.users : [data.user]).map((u) => (
            <div className="record" key={u.id}>
              <Contact />
              <span>
                <b>{u.displayName}</b>
                <small>
                  {u.admin
                    ? "Administrator"
                    : u.active
                      ? u.officeManager
                        ? "Office Manager"
                        : "Użytkownik"
                      : "Konto wyłączone"}
                </small>
              </span>
              {admin && (
                <button
                  className="bare"
                  title="Edytuj konto"
                  aria-label={"Edytuj konto " + u.displayName}
                  onClick={() => open({ type: "userSpelling", item: u })}
                >
                  <Pencil />
                </button>
              )}
              {u.id === data.user.id ? (
                <button onClick={() => open({ type: "password" })}>
                  Zmień hasło
                </button>
              ) : (
                admin && (
                  <button onClick={() => open({ type: "toggleUser", item: u })}>
                    {u.active ? "Wyłącz" : "Włącz"}
                  </button>
                )
              )}
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
