import { useState, type FormEvent } from "react";
import {
  categoryColor,
  asCents,
  byName,
  datePL,
  kinds,
  money,
  today,
  type Modal,
  type Open,
  type Period,
} from "@/lib/format";
import type { Client, Data, Entry } from "@/lib/types";
import { CostFields, TaskCosts } from "./costs";
import { IconEditor } from "./client-icon";
import { Password, Popup } from "./controls";
import { Trash2, StickyNote } from "lucide-react";

function ClientFields({
  client: c,
  block,
}: {
  client?: Client;
  block: (pending: boolean) => void;
}) {
  const [name, rename] = useState(c?.name || "");
  return (
    <>
      <label>
        Nazwa klienta
        <input
          name="name"
          required
          maxLength={160}
          value={name}
          onChange={(e) => rename(e.target.value)}
          placeholder="Nazwa wyświetlana w CMS"
        />
      </label>
      <IconEditor client={c} name={name} block={block} />
      <h3>Kontakt</h3>
      <label>
        Osoba kontaktowa
        <input
          name="contactName"
          maxLength={160}
          defaultValue={c?.contactName}
        />
      </label>
      <div className="pair">
        <label>
          E-mail
          <input
            type="email"
            name="email"
            maxLength={254}
            defaultValue={c?.email}
          />
        </label>
        <label>
          Telefon
          <input
            type="tel"
            name="phone"
            maxLength={60}
            defaultValue={c?.phone}
          />
        </label>
      </div>
      <h3>Dane rozliczeniowe</h3>
      <div className="pair">
        <label>
          Pełna nazwa firmy
          <input name="company" maxLength={200} defaultValue={c?.company} />
        </label>
        <label>
          NIP / VAT ID
          <input name="taxId" maxLength={60} defaultValue={c?.taxId} />
        </label>
      </div>
      <label>
        Adres do faktury
        <textarea
          name="address"
          rows={2}
          maxLength={500}
          defaultValue={c?.address}
        />
      </label>
      <label>
        E-mail do faktur
        <input
          type="email"
          name="billingEmail"
          maxLength={254}
          defaultValue={c?.billingEmail}
        />
      </label>
      <label>
        Notatki wewnętrzne
        <textarea
          name="notes"
          rows={2}
          maxLength={5000}
          defaultValue={c?.notes}
        />
      </label>
    </>
  );
}

export function Editor({
  m,
  data,
  period,
  save,
  open,
  close,
}: {
  m: Exclude<Modal, { type: "notes" }>;
  data: Data;
  period: Period;
  save: (payload: Record<string, unknown>, message: string) => Promise<void>;
  open: Open;
  close: () => void;
}) {
  const [kind, pick] = useState<Entry["kind"]>(
    m.type === "entry" && m.item ? m.item.kind : "paid",
  );
  const account = m.type === "userSpelling" ? m.item : undefined;
  const initialRole = account?.admin
    ? "admin"
    : account?.officeManager
      ? "office"
      : "user";
  const [role, setRole] = useState<string>(initialRole);
  const fixedRole =
    account && (account.id === data.user.id || account.username === "boss");
  const [busy, wait] = useState(false);
  const [logoPending, blockLogo] = useState(false);
  const [error, warn] = useState("");
  const item = "item" in m ? m.item : undefined;
  const titles = {
    entry:
      m.type === "entry" && m.item
        ? "Edytuj zadanie · " + m.item.taskCode
        : "Dodaj zadanie",
    client: item ? "Edytuj kartotekę" : "Dodaj klienta",
    category: item ? "Edytuj kategorię" : "Dodaj kategorię",
    cost: item
      ? "Edytuj koszt"
      : m.type === "cost" && m.company
        ? "Dodaj koszt firmy"
        : m.type === "cost" && m.clientId
          ? "Dodaj koszt stały"
          : "Dodaj koszt",
    password: "Zmień hasło",
    user: "Dodaj użytkownika",
    userSpelling: "Edytuj konto",
    toggleUser:
      m.type === "toggleUser" && m.item.active
        ? "Wyłącz dostęp"
        : "Przywróć dostęp",
    archiveClient: "Przenieś do archiwum",
    restoreClient: "Przywróć klienta",
    deleteClient: "Usuń klienta",
    deleteEntry: "Usuń zadanie",
    deleteCost: "Usuń koszt",
  };
  const messages = {
    entry: "Zapisano zadanie",
    client: "Zapisano kartotekę klienta",
    category: "Zapisano kategorię",
    cost: "Zapisano koszt",
    user: "Dodano użytkownika",
    userSpelling: "Zapisano ustawienia konta",
    password: "Zmieniono hasło",
    toggleUser: "Zmieniono dostęp",
    archiveClient: "Przeniesiono klienta do archiwum",
    restoreClient: "Przywrócono klienta",
    deleteClient: "Usunięto klienta",
    deleteEntry: "Usunięto zadanie",
    deleteCost: "Usunięto koszt",
  };
  const confirm = [
    "deleteEntry",
    "deleteCost",
    "toggleUser",
    "archiveClient",
    "restoreClient",
    "deleteClient",
  ].includes(m.type);
  const choices =
    m.type === "entry"
      ? data.clients
          .filter((c) => !c.archivedAt || c.id === m.item?.clientId)
          .sort(byName)
      : [];
  const noClients = m.type === "entry" && !choices.length;
  const [confirmation, typeName] = useState("");
  const deleting = m.type === "deleteClient";
  const [history] = useState(() => {
    const entries =
      m.type === "deleteClient"
        ? data.entries.filter((e) => e.clientId === m.item.id)
        : [];
    return {
      entryCount: entries.length,
      noteCount: entries.reduce((sum, e) => sum + e.notes.length, 0),
    };
  });
  const costsLinked =
    m.type === "entry" || m.type === "deleteEntry"
      ? data.costs.filter((c) => c.entryId === m.item?.id).length
      : 0;
  const [costCount] = useState(() =>
    m.type === "deleteClient"
      ? data.costs.filter((c) => c.clientId === m.item.id).length
      : costsLinked,
  );
  const locked = !data.user.admin && costsLinked > 0;
  const mismatch =
    m.type === "deleteClient" &&
    confirmation.trim().normalize("NFC") !== m.item.name;
  const now = today();
  const defaultDate =
    now >= period.from && now <= period.to ? now : period.from;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || mismatch || logoPending) return;
    warn("");
    wait(true);
    try {
      const fields = Object.fromEntries(
        new FormData(event.currentTarget).entries(),
      );
      const payload: Record<string, unknown> = {
        ...fields,
        id: item?.id,
        action: m.type,
      };
      if (account && fields.role) payload.previousRole = initialRole;
      if (m.type === "entry" || m.type === "cost") {
        payload.categoryId = Number(fields.categoryId);
        if (m.type === "entry") {
          payload.kind = kind;
          payload.clientId = Number(fields.clientId);
          if (fields.costAmount) {
            payload.initialCost = {
              title: fields.costTitle,
              amount: asCents(String(fields.costAmount)),
              categoryId: Number(fields.costCategory || fields.categoryId),
              notes: fields.costNotes,
            };
            for (const k of [
              "costTitle",
              "costAmount",
              "costCategory",
              "costNotes",
            ])
              delete payload[k];
          }
        } else {
          payload.monthly = fields.monthly === "yes";
          payload.endDate = fields.endDate || null;
          payload.clientId = Number(fields.clientId) || null;
          payload.entryId = Number(fields.entryId) || null;
          if (payload.entryId) {
            const entry = data.entries.find((e) => e.id === payload.entryId);
            if (!entry) throw new Error("Nie znaleziono zadania.");
            payload.date = entry.date;
            payload.clientId = entry.clientId;
          }
        }
        payload.amount =
          payload.kind === "free" ? 0 : asCents(String(fields.amount));
      }
      if (
        (m.type === "user" || m.type === "password") &&
        fields.password !== fields.repeat
      )
        throw new Error("Wpisane hasła różnią się.");
      if (deleting) Object.assign(payload, history);
      if (deleting || m.type === "deleteEntry") payload.costCount = costCount;
      delete payload.repeat;
      await save(payload, messages[m.type]);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Nie udało się zapisać.");
      wait(false);
    }
  }
  return (
    <Popup
      title={titles[m.type]}
      close={close}
      busy={busy}
      wide={m.type === "client"}
    >
      {noClients ? (
        <div className="empty">
          <p>Najpierw dodaj klienta, któremu przypiszesz zadanie.</p>
          <button className="primary" onClick={() => open({ type: "client" })}>
            Dodaj klienta
          </button>
        </div>
      ) : (
        <form
          className={
            m.type === "entry" || m.type === "cost" ? "task-editor" : undefined
          }
          onSubmit={submit}
          autoComplete="off"
        >
          {m.type === "client" && (
            <ClientFields client={m.item} block={blockLogo} />
          )}
          {m.type === "entry" && (
            <>
              <label>
                Klient
                <select
                  name="clientId"
                  disabled={locked}
                  required
                  defaultValue={m.item?.clientId ?? m.clientId ?? ""}
                >
                  <option value="" disabled>
                    Wybierz klienta
                  </option>
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.archivedAt ? " (archiwum)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              {locked && (
                <>
                  <input
                    type="hidden"
                    name="clientId"
                    value={m.item!.clientId}
                  />
                  <p className="hint">
                    Zadanie ma koszty. Tylko administrator może zmienić klienta
                    lub datę i usunąć zadanie.
                  </p>
                </>
              )}
              <label>
                Zadanie
                <input
                  name="title"
                  placeholder="np. Kampania w Google Ads"
                  required
                  maxLength={240}
                  defaultValue={m.item?.title}
                />
              </label>
              <fieldset>
                <legend>Typ pozycji</legend>
                <div className="segments">
                  {(Object.keys(kinds) as Entry["kind"][]).map((k) => (
                    <button
                      type="button"
                      key={k}
                      aria-pressed={kind === k}
                      onClick={() => pick(k)}
                    >
                      {kinds[k]}
                    </button>
                  ))}
                </div>
              </fieldset>
            </>
          )}
          {m.type === "cost" && (
            <CostFields
              data={data}
              item={m.item}
              entryId={m.entryId}
              company={m.company}
              clientId={m.clientId}
              defaultDate={defaultDate}
            />
          )}
          {m.type === "entry" && (
            <>
              <label>
                Kategoria
                <select
                  name="categoryId"
                  defaultValue={m.item?.categoryId ?? ""}
                  required
                >
                  <option value="" disabled>
                    Wybierz kategorię
                  </option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pair">
                <label>
                  Data
                  <input
                    type="date"
                    name="date"
                    readOnly={locked}
                    defaultValue={m.item?.date || defaultDate}
                    min="1900-01-01"
                    max="9999-12-31"
                    required
                  />
                </label>
                <label>
                  Kwota (zł)
                  {kind === "free" ? (
                    <input key="zero" value="0,00" disabled />
                  ) : (
                    <input
                      key="money"
                      inputMode="decimal"
                      name="amount"
                      required
                      placeholder="0,00"
                      defaultValue={
                        m.item?.amount
                          ? (m.item.amount / 100).toFixed(2).replace(".", ",")
                          : ""
                      }
                    />
                  )}
                </label>
              </div>
              {m.type === "entry" && kind === "estimate" && (
                <p className="hint">
                  Po rozliczeniu zmień typ tej pozycji na „Rozliczeniowe”, żeby
                  nie liczyć kwoty dwukrotnie.
                </p>
              )}
              <TaskCosts data={data} open={open} item={m.item} />
            </>
          )}
          {m.type === "entry" &&
            (m.item ? (
              <button
                type="button"
                disabled={busy}
                className="outline"
                onClick={() => open({ type: "notes", item: m.item! })}
              >
                <StickyNote />
                Notatki do zadania (
                {data.entries.find((e) => e.id === m.item!.id)?.notes.length ??
                  0}
                )
              </button>
            ) : (
              <label>
                Notatka do zadania (opcjonalnie)
                <textarea
                  name="initialNote"
                  maxLength={5000}
                  rows={2}
                  placeholder="Wewnętrzne ustalenia zespołu"
                />
              </label>
            ))}
          {m.type === "category" && (
            <>
              <div className="pair">
                <label>
                  Kod
                  <input
                    name="code"
                    readOnly={m.item?.code === "OFFICE"}
                    required
                    placeholder="np. SEO"
                    maxLength={16}
                    defaultValue={m.item?.code}
                  />
                </label>
                <label>
                  Kolor
                  <input
                    type="color"
                    name="color"
                    defaultValue={m.item ? categoryColor(m.item) : "#CC7730"}
                  />
                </label>
              </div>
              <label>
                Nazwa kategorii
                <input
                  name="name"
                  required
                  maxLength={80}
                  defaultValue={m.item?.name}
                />
              </label>
            </>
          )}
          {m.type === "user" && (
            <>
              <p className="hint">
                Każde konto ma dostęp do klientów, danych rozliczeniowych,
                kosztów i raportów.
              </p>
              <label>
                Login
                <input
                  name="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  minLength={2}
                  maxLength={32}
                  required
                  autoComplete="off"
                />
                <small>
                  Wpisz login tak, jak ma się wyświetlać w panelu. Przy
                  logowaniu wielkość liter nie ma znaczenia.
                </small>
              </label>
            </>
          )}
          {m.type === "userSpelling" && (
            <>
              <label>
                Nazwa użytkownika
                <input
                  name="displayName"
                  required
                  minLength={2}
                  maxLength={32}
                  autoCapitalize="none"
                  spellCheck={false}
                  defaultValue={m.item.displayName}
                />
              </label>
              <p className="hint">
                Możesz zmienić wielkość liter. Nowa pisownia pojawi się także
                przy wcześniejszych zadaniach i notatkach. Logowanie pozostanie
                bez zmian.
              </p>
            </>
          )}
          {(m.type === "user" || account) && (
            <label>
              Rola
              <select
                name="role"
                aria-label="Rola"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                disabled={fixedRole}
              >
                <option value="user">Użytkownik</option>
                <option value="office">Office Manager</option>
                <option value="admin" disabled={account?.active === false}>
                  Administrator
                </option>
              </select>
              <small>
                {fixedRole
                  ? account.username === "boss"
                    ? "Konto główne zawsze ma uprawnienia administratora."
                    : "Nie możesz zmienić własnej roli."
                  : role === "admin"
                    ? "Administrator zarządza użytkownikami, rolami, kategoriami i kosztami. Może też usuwać klientów i zadania innych osób."
                    : role === "office"
                      ? "Office Manager może dodatkowo dodawać koszty firmy bez klienta i zadania."
                      : "Użytkownik może edytować klientów i zadania oraz dodawać koszty zadań."}
              </small>
              {account && !account.active && (
                <small>
                  Aby nadać uprawnienia administratora, najpierw włącz konto.
                </small>
              )}
              {account && account.admin !== (role === "admin") && (
                <small>
                  Po zapisaniu zmian użytkownik musi zalogować się ponownie na
                  wszystkich urządzeniach.
                </small>
              )}
            </label>
          )}
          {m.type === "password" && (
            <Password label="Obecne hasło" name="currentPassword" />
          )}
          {(m.type === "user" || m.type === "password") && (
            <>
              <Password label="Nowe hasło (min. 8 znaków)" fresh />
              <Password label="Powtórz hasło" name="repeat" fresh />
            </>
          )}
          {m.type === "toggleUser" && (
            <p>
              {m.item.active
                ? "Natychmiast wylogować i zablokować konto"
                : "Ponownie włączyć konto"}{" "}
              <b>{m.item.displayName}</b>?
            </p>
          )}
          {m.type === "archiveClient" && (
            <p>
              Przenieść <b>{m.item.name}</b> do archiwum? Klient zniknie z
              aktywnej listy. Stałe koszty będą nadal naliczane. Historia zadań,
              notatki i raporty pozostaną dostępne. W każdej chwili możesz go
              przywrócić.
            </p>
          )}
          {m.type === "restoreClient" && (
            <p>
              Przywrócić <b>{m.item.name}</b> na listę aktywnych klientów i
              umożliwić dodawanie nowych zadań?
            </p>
          )}
          {m.type === "deleteClient" && (
            <>
              <p>
                Trwale usunąć kartotekę klienta <b>{m.item.name}</b> wraz z
                danymi kontaktowymi i rozliczeniowymi?
              </p>
              <div className="notice">
                Wszystkie okresy · Zadania: <b>{history.entryCount}</b> ·
                Notatki do zadań: <b>{history.noteCount}</b>
              </div>
              <p>
                Usunięcie obejmie też powiązane koszty ({costCount}) i zmieni
                raporty. Tej operacji nie można cofnąć. Aby zachować historię,
                wybierz archiwizację.
              </p>
              <label>
                Wpisz nazwę klienta, aby potwierdzić
                <input
                  required
                  name="confirmation"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={confirmation}
                  onChange={(e) => typeName(e.target.value)}
                />
              </label>
            </>
          )}
          {m.type === "deleteEntry" && (
            <p>
              Trwale usunąć zadanie „{m.item.title}” z dnia{" "}
              {datePL(m.item.date)}? Usuniesz również powiązane notatki i koszty
              ({costCount}).
            </p>
          )}
          {m.type === "deleteCost" && (
            <p>
              Trwale usunąć koszt {money(m.item.amount)} z dnia{" "}
              {datePL(m.item.date)}?{" "}
              {m.item.monthly &&
                "Usuniesz całą serię, również z wcześniejszych raportów. Aby zachować historię, zamiast usuwać ustaw datę końcową."}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            {m.type === "entry" &&
              m.item &&
              !locked &&
              (data.user.admin || data.user.id === m.item.authorId) && (
                <button
                  type="button"
                  className="bare danger"
                  aria-label="Usuń zadanie"
                  disabled={busy}
                  onClick={() => open({ type: "deleteEntry", item: m.item! })}
                >
                  <Trash2 />
                </button>
              )}
            {m.type === "cost" && m.item && (
              <button
                type="button"
                className="bare danger"
                aria-label="Usuń koszt"
                disabled={busy}
                onClick={() => open({ type: "deleteCost", item: m.item! })}
              >
                <Trash2 />
              </button>
            )}
            <button type="button" onClick={close} disabled={busy}>
              Anuluj
            </button>
            <button
              className={
                m.type.startsWith("delete") ? "destructive" : "primary"
              }
              disabled={busy || mismatch || logoPending}
            >
              {busy
                ? "Zapisywanie…"
                : confirm
                  ? titles[m.type]
                  : item
                    ? "Zapisz zmiany"
                    : titles[m.type]}
            </button>
          </div>
        </form>
      )}
    </Popup>
  );
}
