import { useState } from "react";
import { Layers, Pencil, Plus, StickyNote } from "lucide-react";
import { Badge, SearchBox } from "./controls";
import { type Column, Grid, Mode } from "./grid";
import {
  byName,
  categoryColor,
  datePL,
  money,
  norm,
  type Open,
  type Period,
} from "@/lib/format";
import { report } from "@/lib/reports";
import type { Category, Client, Cost, Data, Entry } from "@/lib/types";

type Props = { data: Data; open: Open };
const costCategory = (c: Category) =>
  c.code === "TOOLS" ? { ...c, code: "TOOL" } : c;
const scope = (c: Cost) =>
  c.entryId ? "Zadania" : c.monthly ? "Stałe klienta" : "Ogólne";
const sum = (rows: Cost[]) => rows.reduce((a, r) => a + r.amount, 0);
const amount = (cost?: Cost) =>
  cost ? (cost.amount / 100).toFixed(2).replace(".", ",") : "";

function CostTable({
  data,
  open,
  rows,
  fixed = false,
  company = false,
  monthly = false,
}: Props & {
  rows: Cost[];
  fixed?: boolean;
  company?: boolean;
  monthly?: boolean;
}) {
  const categories = new Map(
    data.categories.map((c) => [c.id, costCategory(c)]),
  );
  const entries = new Map(data.entries.map((e) => [e.id, e]));
  const clients = new Map(data.clients.map((c) => [c.id, c.name]));
  const originals = new Map(data.costs.map((c) => [c.id, c]));
  const source = (c: Cost) =>
    [
      c.clientId && clients.get(c.clientId),
      c.entryId && entries.get(c.entryId)?.taskCode,
    ]
      .filter(Boolean)
      .join(" · ") || "Ogólne";
  const edit = (c: Cost) => open({ type: "cost", item: originals.get(c.id)! });
  const name = (c: Cost) => c.title || "Koszt ogólny";
  const columns: Column<Cost>[] = [
    {
      label: fixed ? "Od" : "Data",
      className: "secondary",
      get: (c) => c.date,
      render: (c) => datePL(c.date),
    },
    {
      label: "Pozycja",
      get: name,
      render: (c) => (
        <>
          {data.user.admin ? (
            <button
              type="button"
              className="text-button"
              onClick={(e) => {
                e.stopPropagation();
                edit(c);
              }}
            >
              {name(c)}
            </button>
          ) : (
            <b>{name(c)}</b>
          )}
          <small className="mobile-only">
            {datePL(c.date)}
            {fixed
              ? " – " + (c.endDate ? datePL(c.endDate) : "bez końca")
              : company
                ? c.author
                  ? " · " + c.author
                  : ""
                : " · " + source(c)}{" "}
            · {categories.get(c.categoryId)?.code}
          </small>
          {c.notes && (
            <small className="expense-note">
              <StickyNote size={13} />
              {c.notes}
            </small>
          )}
        </>
      ),
    },
    {
      label: "Kategoria",
      className: "secondary",
      get: (c) => categories.get(c.categoryId)?.code,
      render: (c) => <Badge cat={categories.get(c.categoryId)!} />,
    },
  ];
  if (fixed)
    columns.push({
      label: "Do",
      className: "secondary",
      get: (c) => c.endDate || "9999-12-31",
      render: (c) => (c.endDate ? datePL(c.endDate) : "Bez końca"),
    });
  else if (company)
    columns.push({
      label: "Autor",
      className: "secondary",
      get: (c) => c.author,
      render: (c) => c.author || "—",
    });
  else
    columns.push({
      label: "Przypisanie",
      className: "secondary",
      get: source,
      render: (c) => (
        <>
          {source(c)}
          {c.clientId && (
            <small>
              {c.entryId ? entries.get(c.entryId)?.title : "Stały · co miesiąc"}
            </small>
          )}
        </>
      ),
    });
  columns.push({
    label: fixed ? "Miesięcznie" : "Kwota",
    className: "num",
    get: (c) => c.amount,
    render: (c) => <b>{money(c.amount)}</b>,
    first: "descending",
  });
  return (
    <>
      <Grid
        label={fixed ? "Stałe koszty klienta" : "Pozycje kosztowe"}
        className="cost-ledger"
        columns={columns}
        data={rows}
        initial={{
          column: fixed ? "Od" : "Data",
          direction: monthly ? "ascending" : "descending",
        }}
        rowKey={(c) => c.id + "-" + c.date}
        onRow={data.user.admin ? edit : undefined}
        action={
          data.user.admin ? () => <Pencil size={16} aria-hidden /> : undefined
        }
        groupByMonth={
          monthly
            ? { date: (c) => c.date, amount: (c) => c.amount, costs: true }
            : undefined
        }
      />
      {!rows.length ? (
        <p className="empty">
          {fixed
            ? "Brak stałych kosztów klienta."
            : "Brak kosztów w tym okresie dla wybranych filtrów."}
        </p>
      ) : (
        !fixed && (
          <div className="sumline">
            Razem <b>{money(sum(rows))}</b>
          </div>
        )
      )}
    </>
  );
}

export function Costs({
  data,
  open,
  period,
  company,
}: Props & { period: Period; company: boolean }) {
  const [category, choose] = useState(0);
  const [kind, pick] = useState("");
  const [q, change] = useState("");
  const [monthly, toggle] = useState(false);
  const all = report(data, period).costs.filter(
    (c) => !company || (!c.clientId && !c.entryId),
  );
  const categories = data.categories.map(costCategory);
  const tasks = new Map(
    data.entries.map((e) => [e.id, e.taskCode + " " + e.title]),
  );
  const clients = new Map(data.clients.map((c) => [c.id, c.name]));
  const rows = all.filter(
    (c) =>
      (!category || category === c.categoryId) &&
      (!kind || scope(c) === kind) &&
      norm(
        [
          c.title,
          c.notes,
          company && c.author,
          c.entryId && tasks.get(c.entryId),
          c.clientId && clients.get(c.clientId),
          scope(c),
          categories.find((cat) => cat.id === c.categoryId)?.code,
        ]
          .filter(Boolean)
          .join(" "),
      ).includes(norm(q)),
  );
  return (
    <>
      <div
        className="client-tabs cost-tabs"
        role="navigation"
        aria-label="Zakres kosztów"
      >
        <a href="#koszty" aria-current={!company ? "page" : undefined}>
          Wszystkie koszty
        </a>
        <a href="#koszty/firma" aria-current={company ? "page" : undefined}>
          Koszty firmy
        </a>
      </div>
      <section className="panel expense-summary">
        <div className="expense-total">
          <span>
            <Layers />
            {company ? "Koszty firmy" : "Koszty łącznie"}
          </span>
          <strong>{money(sum(all))}</strong>
        </div>
        <div className="expense-groups">
          {categories.map((c) => (
            <button
              key={c.id}
              aria-pressed={category === c.id}
              onClick={() => choose(category === c.id ? 0 : c.id)}
            >
              <span>
                <i style={{ background: categoryColor(c) }} />
                {c.code}
              </span>
              <b>{money(sum(all.filter((row) => row.categoryId === c.id)))}</b>
            </button>
          ))}
        </div>
      </section>
      <section className="panel list">
        <div className="bar">
          <div className="bar-title">
            <h2>
              Pozycje kosztowe <small>{rows.length}</small>
            </h2>
            <Mode monthly={monthly} set={toggle} list />
          </div>
          <SearchBox
            label={
              company
                ? "Szukaj kosztu lub autora"
                : "Szukaj kosztu, klienta lub ID"
            }
            value={q}
            change={change}
          />
        </div>
        {company && (
          <p className="hint">
            Wydatki bez przypisania do klienta lub zadania. Są wliczone w łączne
            koszty firmy.
          </p>
        )}
        {!data.user.admin && !data.user.officeManager && (
          <p className="hint">
            Koszt zadania dodasz w zakładce{" "}
            <a className="link" href="#zadania">
              Zadania
            </a>
            . Koszty firmy dodaje Office Manager lub administrator.
          </p>
        )}
        <div className="filters">
          {!company && (
            <select
              aria-label="Rodzaj kosztu"
              value={kind}
              onChange={(e) => pick(e.target.value)}
            >
              <option value="">Wszystkie rodzaje</option>
              {["Ogólne", "Stałe klienta", "Zadania"].map((k) => (
                <option key={k} value={k}>
                  {k} · {money(sum(all.filter((c) => scope(c) === k)))}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Kategoria kosztu"
            value={category}
            onChange={(e) => choose(Number(e.target.value))}
          >
            <option value={0}>Wszystkie kategorie</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
        </div>
        <CostTable
          key={String(monthly)}
          data={data}
          open={open}
          rows={rows}
          company={company}
          monthly={monthly}
        />
      </section>
    </>
  );
}

export function FixedCosts({ data, open, client }: Props & { client: Client }) {
  const rows = data.costs.filter((c) => c.clientId === client.id && c.monthly);
  return (
    <section className="panel list">
      <div className="bar">
        <h2>Stałe koszty klienta</h2>
        {data.user.admin && !client.archivedAt && (
          <button
            className="outline"
            onClick={() => open({ type: "cost", clientId: client.id })}
          >
            <Plus />
            Dodaj pozycję
          </button>
        )}
      </div>
      {!data.user.admin && (
        <p className="hint">
          Koszty stałe może dodawać i zmieniać tylko administrator.
        </p>
      )}
      <CostTable rows={rows} fixed data={data} open={open} />
    </section>
  );
}

function CostCategory({
  data,
  initial,
  inline = false,
}: {
  data: Data;
  initial?: number;
  inline?: boolean;
}) {
  return (
    <label>
      Kategoria kosztu
      <select
        name={inline ? "costCategory" : "categoryId"}
        defaultValue={initial || ""}
        required={!inline}
      >
        <option value="" disabled={!inline}>
          {inline ? "Jak w zadaniu" : "Wybierz kategorię"}
        </option>
        {data.categories.map(costCategory).map((c) => (
          <option value={c.id} key={c.id}>
            {c.code} · {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function CostFields({
  data,
  item,
  clientId,
  entryId,
  company,
  defaultDate,
}: {
  data: Data;
  item?: Cost;
  clientId?: number;
  entryId?: number;
  company?: boolean;
  defaultDate: string;
}) {
  const initialId = entryId || item?.entryId;
  const [type, set] = useState(
    initialId ? "task" : clientId || item?.monthly ? "fixed" : "general",
  );
  const [taskId, select] = useState(initialId || 0);
  const task = data.entries.find((e) => e.id === taskId);
  const [start, change] = useState(item?.date || defaultDate);
  const clients = data.clients
    .filter((c) => !c.archivedAt || c.id === item?.clientId)
    .sort(byName);
  const active = new Map(clients.map((c) => [c.id, c.name]));
  const tasks = data.entries
    .filter((e) => active.has(e.clientId))
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      {company ? (
        <p className="hint">
          Wydatek firmy bez przypisania do klienta lub zadania.
        </p>
      ) : item || entryId || clientId ? (
        <p className="hint">
          {type === "task"
            ? [
                active.get(task?.clientId || 0),
                task?.taskCode,
                task?.title,
                task && datePL(task.date),
              ].join(" · ")
            : type === "fixed"
              ? "Co miesiąc · " + active.get(clientId || item!.clientId!)
              : "Koszt ogólny"}
        </p>
      ) : (
        <fieldset>
          <legend>Rodzaj kosztu</legend>
          <div className="segments">
            <button
              type="button"
              aria-pressed={type === "general"}
              onClick={() => set("general")}
            >
              Ogólny
            </button>
            <button
              type="button"
              aria-pressed={type === "fixed"}
              onClick={() => set("fixed")}
            >
              Stały klienta
            </button>
            <button
              type="button"
              aria-pressed={type === "task"}
              onClick={() => set("task")}
            >
              Do zadania
            </button>
          </div>
          {type === "fixed" && !clients.length && (
            <p className="hint">
              Najpierw dodaj klienta lub przywróć go z archiwum.
            </p>
          )}
          {type === "task" && !tasks.length && (
            <p className="hint">Najpierw dodaj zadanie.</p>
          )}
        </fieldset>
      )}
      {type === "fixed" && (
        <>
          {item || clientId ? (
            <input
              type="hidden"
              name="clientId"
              value={clientId || item!.clientId!}
            />
          ) : (
            <label>
              Klient
              <select name="clientId" required defaultValue="">
                <option value="" disabled>
                  Wybierz klienta
                </option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <input type="hidden" name="monthly" value="yes" />
        </>
      )}
      {type === "task" &&
        (item || entryId ? (
          <input type="hidden" name="entryId" value={taskId} />
        ) : (
          <label>
            Zadanie
            <select
              name="entryId"
              required
              value={taskId || ""}
              onChange={(e) => select(Number(e.target.value))}
            >
              <option value="" disabled>
                Wybierz zadanie
              </option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.taskCode} · {active.get(t.clientId)} · {t.title} ·{" "}
                  {datePL(t.date)}
                </option>
              ))}
            </select>
          </label>
        ))}
      <label>
        Nazwa kosztu
        <input
          name="title"
          defaultValue={item ? item.title || "Koszt ogólny" : ""}
          placeholder={company ? "np. Materiały biurowe" : "np. Licencja"}
          required
          maxLength={240}
        />
      </label>
      <div className="pair">
        <CostCategory
          key={type + taskId}
          data={data}
          initial={
            item?.categoryId || (type === "task" ? task?.categoryId : undefined)
          }
        />
        <label>
          {type === "fixed" ? "Kwota miesięczna (zł)" : "Kwota (zł)"}
          <input
            name="amount"
            inputMode="decimal"
            defaultValue={amount(item)}
            placeholder="0,00"
            required
          />
        </label>
      </div>
      {type === "task" ? (
        <p className="hint">Koszt zostanie rozliczony w dniu zadania.</p>
      ) : (
        <div className="pair">
          <label>
            {type === "fixed" ? "Pierwsze naliczenie" : "Data"}
            <input
              type="date"
              name="date"
              required
              min="1900-01-01"
              max="9999-12-31"
              value={start}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          {type === "fixed" && (
            <label>
              Do (opcjonalnie)
              <input
                type="date"
                name="endDate"
                min={start}
                max="9999-12-31"
                defaultValue={item?.endDate || ""}
              />
            </label>
          )}
        </div>
      )}
      {type === "fixed" && (
        <p className="hint">
          Koszt naliczany co miesiąc, najpóźniej w ostatnim dniu miesiąca.{" "}
          {item &&
            "Zmiana obejmie całą serię. Aby zachować historię, ustaw datę końcową i dodaj nowy koszt."}
        </p>
      )}
      <label>
        Notatka do kosztu
        <textarea
          name="notes"
          rows={3}
          maxLength={5000}
          defaultValue={item?.notes}
        />
      </label>
    </>
  );
}

export function TaskCosts({ data, open, item }: Props & { item?: Entry }) {
  const [add, set] = useState(false);

  const rows = item ? data.costs.filter((c) => c.entryId === item.id) : [];
  return (
    <div className="task-costs">
      <div className="bar">
        <b>Koszty zadania{item && <> · {money(sum(rows))}</>}</b>
        <button
          type="button"
          className="outline"
          aria-expanded={item ? undefined : add}
          aria-haspopup={item ? "dialog" : undefined}
          onClick={() =>
            item ? open({ type: "cost", entryId: item.id }) : set(!add)
          }
        >
          {add ? (
            "Pomiń koszt"
          ) : (
            <>
              <Plus />
              Dodaj koszt
            </>
          )}
        </button>
      </div>
      {rows.map((c) => (
        <button
          key={c.id}
          className="cost-item"
          type="button"
          disabled={!data.user.admin}
          onClick={() => open({ type: "cost", item: c })}
        >
          <span>
            {c.title}
            <small>
              {
                costCategory(
                  data.categories.find((cat) => cat.id === c.categoryId)!,
                ).code
              }{" "}
              · {money(c.amount)}
            </small>
            {c.notes && <small>{c.notes}</small>}
          </span>
          {data.user.admin && <Pencil size={16} />}
        </button>
      ))}
      {add && (
        <>
          <label>
            Nazwa kosztu
            <input name="costTitle" maxLength={240} required />
          </label>
          <div className="pair">
            <CostCategory data={data} inline />
            <label>
              Koszt (zł)
              <input
                name="costAmount"
                inputMode="decimal"
                required
                placeholder="0,00"
              />
            </label>
          </div>
          <label>
            Notatka do kosztu
            <textarea name="costNotes" maxLength={5000} rows={2} />
          </label>
        </>
      )}
    </div>
  );
}
