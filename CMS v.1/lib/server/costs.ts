import { type Fields, CmsError, amount, date, id, str } from "./common";

export function costDetails(body: Fields) {
  return {
    category_id: id(body.categoryId),
    amount: amount(body.amount),
    title: str(body.title ?? "Koszt ogólny", 240, "Nazwa kosztu"),
    notes: str(body.notes ?? "", 5000, "Notatki do kosztu", true),
  };
}

export async function costRecord(db: D1Database, body: Fields) {
  const values = costDetails(body);
  const entryId = body.entryId == null ? null : id(body.entryId);
  const clientId = body.clientId == null ? null : id(body.clientId);
  const monthly = body.monthly ?? false;
  const endDate =
    body.endDate == null || body.endDate === "" ? null : date(body.endDate);
  if (typeof monthly !== "boolean" || (monthly && (entryId || !clientId))) {
    throw new CmsError(
      "Koszt miesięczny wymaga klienta i nie może być przypisany do zadania.",
    );
  }
  if (endDate && !monthly)
    throw new CmsError(
      "Datę końcową można ustawić tylko dla kosztu miesięcznego.",
    );
  if (entryId) {
    const task = await db
      .prepare("SELECT client_id,date FROM cms_entries WHERE id=?")
      .bind(entryId)
      .first<{ client_id: number; date: string }>();
    if (!task) throw new CmsError("Nie znaleziono zadania.", 404);
    if (clientId && task.client_id !== clientId) {
      throw new CmsError("Wybrane zadanie należy do innego klienta.", 409);
    }
    // A task is the single source of its client and date. The legacy date
    // column is mandatory, so store its initial date but read through the task.
    return {
      ...values,
      date: task.date,
      client_id: null,
      entry_id: entryId,
      monthly: 0,
      end_date: null,
    };
  }
  if (clientId && !monthly) {
    throw new CmsError(
      "Dla kosztu klienta wybierz cykl miesięczny lub powiąż koszt z zadaniem.",
    );
  }
  const start = date(body.date);
  if (endDate && endDate < start)
    throw new CmsError("Data końcowa nie może być wcześniejsza od początku.");
  if (clientId) {
    const client = await db
      .prepare("SELECT archived_at FROM cms_clients WHERE id=?")
      .bind(clientId)
      .first<{ archived_at: number | null }>();
    if (!client) throw new CmsError("Nie znaleziono klienta.", 404);
    if (
      client.archived_at !== null &&
      (body.id == null ||
        !(await db
          .prepare("SELECT 1 FROM cms_costs WHERE id=? AND client_id=?")
          .bind(id(body.id), clientId)
          .first()))
    ) {
      throw new CmsError(
        "Klient jest w archiwum. Przywróć go przed dodaniem kosztu.",
        409,
      );
    }
  }
  return {
    ...values,
    date: start,
    client_id: clientId,
    entry_id: null,
    monthly: Number(monthly),
    end_date: endDate,
  };
}

export function confirmedCount(value: unknown = 0) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new CmsError("Potwierdź liczbę kosztów.");
  }
  return value;
}
