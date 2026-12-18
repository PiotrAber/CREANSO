import {
  type Account,
  type Fields,
  CmsError,
  amount,
  categoryCode,
  clientName,
  date,
  fields,
  hash,
  requireAdmin,
  str,
} from "./common";
import { bulkTaskCodes } from "./task-codes";

const conflict = () =>
  new CmsError(
    "Import początkowy wymaga pustej bazy klientów, zadań i kosztów.",
    409,
  );

export async function initialImport(
  db: D1Database,
  actor: Account,
  body: Fields,
) {
  requireAdmin(actor);
  if (
    !Array.isArray(body.clients) ||
    !body.clients.length ||
    !Array.isArray(body.entries) ||
    !Array.isArray(body.costs)
  ) {
    throw new CmsError("Nieprawidłowy format importu.");
  }
  const clients = body.clients.map(clientName);
  const names = new Set(clients.map((client) => client.nameKey));
  if (clients.length !== names.size)
    throw new CmsError("W imporcie powtarza się nazwa klienta.");
  const entries = body.entries.map((raw) => {
    const row = fields(raw);
    const client = clientName(row.client).nameKey;
    if (!names.has(client))
      throw new CmsError("W imporcie brakuje klienta dla jednego z zadań.");
    return {
      client,
      code: categoryCode(row.code),
      title: str(row.title, 240, "Zadanie"),
      date: date(row.date),
      amount: amount(row.amount),
    };
  });
  const costs = body.costs.map((raw) => {
    const row = fields(raw);
    return {
      code: categoryCode(row.code),
      date: date(row.date),
      amount: amount(row.amount),
    };
  });
  const digest = await hash(JSON.stringify({ clients, entries, costs }));
  const previous = await db
    .prepare("SELECT digest FROM cms_imports WHERE id=1")
    .first<string>("digest");
  if (previous === digest) return;
  if (previous) throw conflict();

  // All statements commit together. The marker's NOT NULL constraint aborts the
  // transaction if another writer added records. Scalar lookups also fail closed on
  // unknown categories, instead of silently omitting rows via an inner join.
  try {
    await db.batch([
      db
        .prepare(
          "INSERT INTO cms_imports(id,digest) SELECT 1, CASE WHEN NOT EXISTS(SELECT 1 FROM cms_clients) " +
            "AND NOT EXISTS(SELECT 1 FROM cms_entries) AND NOT EXISTS(SELECT 1 FROM cms_costs) THEN ? ELSE NULL END",
        )
        .bind(digest),
      db
        .prepare(
          "INSERT INTO cms_clients(name,name_key) " +
            "SELECT json_extract(value,'$.name'),json_extract(value,'$.nameKey') FROM json_each(?)",
        )
        .bind(JSON.stringify(clients)),
      db
        .prepare(
          "INSERT INTO cms_entries(client_id,category_id,author_id,title,date,amount,kind) SELECT " +
            "(SELECT id FROM cms_clients WHERE name_key=json_extract(r.value,'$.client')), " +
            "(SELECT id FROM cms_categories WHERE code=json_extract(r.value,'$.code')), ?, " +
            "json_extract(r.value,'$.title'),json_extract(r.value,'$.date'),json_extract(r.value,'$.amount')," +
            "'estimate' FROM json_each(?) AS r",
        )
        .bind(actor.id, JSON.stringify(entries)),
      bulkTaskCodes(db, clients),
      db
        .prepare(
          "INSERT INTO cms_costs(category_id,date,amount) SELECT " +
            "(SELECT id FROM cms_categories WHERE code=json_extract(r.value,'$.code')), " +
            "json_extract(r.value,'$.date'),json_extract(r.value,'$.amount') FROM json_each(?) AS r",
        )
        .bind(JSON.stringify(costs)),
    ]);
  } catch (error) {
    if (/constraint failed: cms_imports/i.test(String(error))) {
      const current = await db
        .prepare("SELECT digest FROM cms_imports WHERE id=1")
        .first<string>("digest");
      if (current === digest) return;
      throw conflict();
    }
    if (/NOT NULL constraint/i.test(String(error)))
      throw new CmsError("Nie znaleziono kategorii z importu.");
    throw error;
  }
}
