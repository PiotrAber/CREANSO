import { useState } from "react";
import {
  ChevronRight,
  Plus,
  Pencil,
  Contact,
  ReceiptText,
  Download,
  Printer,
} from "lucide-react";
import { Badge, Initials, SearchBox } from "./controls";
import {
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
export function Directory({
  r,
  open,
  home = false,
}: {
  r: Result;
  open: Open;
  home?: boolean;
}) {
  const [query, change] = useState("");
  const found = r.clients.filter((c) =>
    [
      c.name,
      c.company,
      c.contactName,
      c.taxId,
      c.email,
      c.phone,
      c.billingEmail,
    ].some((s) => norm(s).includes(norm(query))),
  );
  if (!home) found.sort(byName);
  return (
    <section className="panel list">
      <div className="bar">
        <h2>{home ? "Klienci" : "Kartoteka klientów"}</h2>
        <div className="tools">
          <SearchBox value={query} change={change} label="Szukaj klienta" />
          <button className="outline" onClick={() => open({ type: "client" })}>
            <Plus />
            Dodaj klienta
          </button>
        </div>
      </div>
      <div className="scroll">
        <table className="directory">
          <thead>
            <tr>
              <th>Klient</th>
              {!home && (
                <>
                  <th className="optional">Kontakt</th>
                  <th className="optional">NIP / VAT ID</th>
                </>
              )}
              <th className="secondary">Kategorie</th>
              <th className="secondary center">Tematy</th>
              <th className="optional center">Darmowe</th>
              <th className="num">Przychód</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {found.map((c) => (
              <tr
                key={c.id}
                className="clickable"
                onClick={() => {
                  location.hash = "klienci/" + c.id;
                }}
              >
                <td>
                  <a href={"#klienci/" + c.id} className="entity">
                    <Initials name={c.name} />
                    <span>{c.name}</span>
                  </a>
                </td>
                {!home && (
                  <>
                    <td className="optional">
                      {c.contactName || c.email || c.phone || "—"}
                      {c.contactName && <small>{c.email || c.phone}</small>}
                    </td>
                    <td className="optional">{c.taxId || "—"}</td>
                  </>
                )}
                <td className="secondary">
                  <div className="badges">
                    {r.categories
                      .filter((cat) => c.categoryIds.includes(cat.id))
                      .map((cat) => (
                        <Badge key={cat.id} cat={cat} />
                      ))}
                    {!c.categoryIds.length && "—"}
                  </div>
                </td>
                <td className="secondary center">{c.count}</td>
                <td className="optional center">{c.free}</td>
                <td className="num">
                  <b>{money(c.revenue)}</b>
                </td>
                <td className="end">
                  <ChevronRight aria-hidden size={18} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!found.length && (
        <Empty>
          {query
            ? "Brak klientów pasujących do wyszukiwania."
            : "Dodaj pierwszego klienta, aby przypisać mu tematy."}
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
          <h2>Kartoteka klienta</h2>
          <button
            className="outline"
            onClick={() => open({ type: "client", item: c })}
          >
            <Pencil />
            Edytuj kartotekę
          </button>
        </div>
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
            ["Termin płatności", c.paymentTerms],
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
          <a href={"#raporty/" + c.id}>Raport klienta</a>
        </div>
      </section>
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
  const clients = new Map(data.clients.map((c) => [c.id, c.name]));
  const rows = report(data, { ...period, ...filters })
    .entries.reverse()
    .filter((e) =>
      norm([e.title, e.author, clients.get(e.clientId)].join(" ")).includes(
        norm(q),
      ),
    );
  return (
    <section className="panel list">
      <div className="bar">
        <h2>
          {clientId ? "Tematy klienta" : "Lista tematów"}{" "}
          <small>{rows.length}</small>
        </h2>
        <SearchBox label="Szukaj tematu" value={q} change={change} />
      </div>
      <FiltersRow
        data={data}
        filters={filters}
        set={set}
        hideClient={!!clientId}
      />
      <div className="scroll">
        <table className="entries">
          <thead>
            <tr>
              <th className="secondary">Data</th>
              <th>Temat</th>
              {!clientId && <th className="optional">Klient</th>}
              <th className="secondary">Kategoria</th>
              <th className="secondary">Typ</th>
              <th className="optional">Autor</th>
              <th className="num">Kwota</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const cat = data.categories.find((c) => c.id === e.categoryId)!;
              return (
                <tr
                  key={e.id}
                  className="clickable"
                  onClick={() => open({ type: "entry", item: e })}
                >
                  <td className="secondary">{datePL(e.date)}</td>
                  <td>
                    <button
                      className="text-button"
                      onClick={() => open({ type: "entry", item: e })}
                    >
                      {e.title}
                    </button>
                    <small className="mobile-only">
                      {datePL(e.date)} · {cat.code} · {kinds[e.kind]}
                    </small>
                    {!clientId && (
                      <small className="medium-only">
                        {clients.get(e.clientId)}
                      </small>
                    )}
                  </td>
                  {!clientId && (
                    <td className="optional">
                      <a
                        className="link"
                        onClick={(ev) => ev.stopPropagation()}
                        href={"#klienci/" + e.clientId}
                      >
                        {clients.get(e.clientId)}
                      </a>
                    </td>
                  )}
                  <td className="secondary">
                    <Badge cat={cat} />
                  </td>
                  <td className="secondary">{kinds[e.kind]}</td>
                  <td className="optional">{e.author}</td>
                  <td className="num">
                    <b>{money(e.amount)}</b>
                  </td>
                  <td className="end">
                    <Pencil size={16} aria-hidden />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length ? (
        <Empty>Brak tematów dla wybranego okresu i filtrów.</Empty>
      ) : (
        <div className="sumline">
          Razem <b>{money(rows.reduce((sum, e) => sum + e.amount, 0))}</b>
        </div>
      )}
    </section>
  );
}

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
  function download(print = false) {
    try {
      warn("");
      (print ? printReport : exportCsv)(data, filters);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Błąd eksportu.");
    }
  }
  function section(
    title: string,
    heading: string,
    rows: [string, Totals][],
    costs = r.includeCosts,
  ) {
    return (
      <section className="panel list" key={title}>
        <div className="bar">
          <h2>{title}</h2>
        </div>
        <div className="scroll">
          <table className="financial">
            <thead>
              <tr>
                <th>{heading}</th>
                <th>Tematy</th>
                <th>Darmowe</th>
                <th>Rozliczeniowe</th>
                <th>Estymacje</th>
                <th>Przychód</th>
                {costs && (
                  <>
                    <th>Koszty</th>
                    <th>Wynik</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, t]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{t.count}</td>
                  <td>{t.free}</td>
                  <td>{money(t.paid)}</td>
                  <td>{money(t.estimate)}</td>
                  <td>
                    <b>{money(t.revenue)}</b>
                  </td>
                  {costs && (
                    <>
                      <td>{money(t.costs)}</td>
                      <td>{money(t.profit, true)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <Empty />}
      </section>
    );
  }
  return (
    <>
      <section className="panel list">
        <div className="bar">
          <h2>Eksport raportu</h2>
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
        {error && <p role="alert">{error}</p>}
        <div className="subtotal">
          <span>
            Przychód <b>{money(a.revenue)}</b>
          </span>
          <span>
            Tematy <b>{a.count}</b>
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
          {!f.kind && "Przychód obejmuje estymacje i tematy rozliczeniowe. "}
          {!r.includeCosts &&
            "Koszty i wynik są dostępne dla całych kategorii, bez filtra klienta ani typu."}
        </p>
        {r.includeCosts && r.months.some((m) => m.revenue && !m.costs) && (
          <p className="notice">
            W części okresu nie wpisano kosztów. Wynik może być zawyżony.
          </p>
        )}
      </section>
      {section(
        "Miesiące",
        "Miesiąc",
        r.months.map((m) => [shortMonth(m.month), m]),
      )}
      {section(
        "Kategorie",
        "Kategoria",
        r.categories.filter((c) => c.count || c.costs).map((c) => [c.code, c]),
      )}
      {section(
        "Klienci",
        "Klient",
        r.clients.filter((c) => c.count).map((c) => [c.name, c]),
        false,
      )}
    </>
  );
}

export function Settings({ data, open, period }: Props & { period: Period }) {
  const admin = data.user.admin;
  const costs = report(data, period).costs.reverse();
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
                <b>{u.username}</b>
                <small>
                  {u.admin
                    ? "Administrator"
                    : u.active
                      ? "Użytkownik"
                      : "Konto wyłączone"}
                </small>
              </span>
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
      <section className="panel list">
        <div className="bar">
          <h2>Koszty</h2>
          {admin && (
            <button className="outline" onClick={() => open({ type: "cost" })}>
              <Plus />
              Dodaj koszt
            </button>
          )}
        </div>
        {costs.map((c) => (
          <div key={c.id} className="record">
            <ReceiptText className="secondary" />
            <span>{datePL(c.date)}</span>
            <Badge cat={data.categories.find((v) => v.id === c.categoryId)!} />
            <b>{money(c.amount)}</b>
            {admin && (
              <button
                className="bare"
                aria-label={"Edytuj koszt " + datePL(c.date)}
                onClick={() => open({ type: "cost", item: c })}
              >
                <Pencil />
              </button>
            )}
          </div>
        ))}
        {!costs.length && <Empty />}
      </section>
    </>
  );
}
