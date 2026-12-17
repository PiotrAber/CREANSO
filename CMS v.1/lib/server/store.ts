import {
  type Account,
  type Fields,
  CmsError,
  amount,
  categoryCode,
  changed,
  clientName,
  date,
  id,
  requireAdmin,
  str,
} from "./common";

function publicAccount(user: Account) {
  return {
    id: user.id,
    username: user.username,
    admin: !!user.admin,
    active: !!user.active,
  };
}

export async function summary(db: D1Database, actor: Account) {
  const [clients, categories, entries, costs, accounts] = await db.batch([
    db.prepare(
      "SELECT id,name,contact_name AS contactName,email,phone,company,tax_id AS taxId,address," +
        "billing_email AS billingEmail,payment_terms AS paymentTerms,notes FROM cms_clients ORDER BY name COLLATE NOCASE",
    ),
    db.prepare("SELECT id,code,name,color FROM cms_categories ORDER BY id"),
    db.prepare(
      "SELECT e.id,e.client_id AS clientId,e.category_id AS categoryId,e.title,e.date,e.amount,e.kind," +
        "u.username AS author FROM cms_entries e JOIN cms_users u ON u.id=e.author_id ORDER BY e.date DESC,e.id DESC",
    ),
    db.prepare(
      "SELECT id,category_id AS categoryId,date,amount FROM cms_costs ORDER BY date DESC,id DESC",
    ),
    db
      .prepare(
        "SELECT id,username,admin,active FROM cms_users WHERE ?=1 ORDER BY admin DESC,username",
      )
      .bind(actor.admin),
  ]);
  return {
    user: publicAccount(actor),
    users: (accounts.results as Account[]).map(publicAccount),
    clients: clients.results,
    categories: categories.results,
    entries: entries.results,
    costs: costs.results,
  };
}

// The only table/column names passed to save() are hardcoded below.
async function save(
  db: D1Database,
  table: string,
  recordId: unknown,
  values: Fields,
) {
  const columns = Object.keys(values);
  const params = Object.values(values);
  if (recordId != null) {
    const rowId = id(recordId);
    const assignments = columns.map((key) => key + "=?").join(",");
    await changed(
      db
        .prepare("UPDATE " + table + " SET " + assignments + " WHERE id=?")
        .bind(...params, rowId),
    );
    return rowId;
  }
  const insert =
    "INSERT INTO " +
    table +
    " (" +
    columns.join(",") +
    ") VALUES (" +
    columns.map(() => "?").join(",") +
    ")";
  const result = await db
    .prepare(insert)
    .bind(...params)
    .run();
  return result.meta.last_row_id;
}

const clientFields: [string, string, number, string][] = [
  ["contactName", "contact_name", 160, "Osoba kontaktowa"],
  ["email", "email", 254, "E-mail"],
  ["phone", "phone", 60, "Telefon"],
  ["company", "company", 200, "Firma"],
  ["taxId", "tax_id", 60, "NIP"],
  ["address", "address", 500, "Adres"],
  ["billingEmail", "billing_email", 254, "E-mail do faktur"],
  ["paymentTerms", "payment_terms", 200, "Termin płatności"],
  ["notes", "notes", 5000, "Notatki"],
];

export async function mutate(db: D1Database, actor: Account, body: Fields) {
  switch (body.action) {
    case "client": {
      const { name, nameKey } = clientName(body.name);
      const values: Fields = { name, name_key: nameKey };
      for (const [key, column, max, label] of clientFields) {
        if (body[key] === undefined) continue;
        const value = str(body[key], max, label, true);
        if (
          (key === "email" || key === "billingEmail") &&
          value &&
          !/^[^\s@]+@[^\s@]+$/.test(value)
        ) {
          throw new CmsError("Sprawdź pole „" + label + "”.");
        }
        values[column] = value;
      }
      return save(db, "cms_clients", body.id, values);
    }
    case "category": {
      requireAdmin(actor);
      const code = categoryCode(body.code);
      const name = str(body.name, 80, "Nazwa kategorii");
      const color = str(body.color, 7, "Kolor");
      if (!/^#[a-fA-F0-9]{6}$/.test(color))
        throw new CmsError("Wybierz prawidłowy kolor kategorii.");
      return save(db, "cms_categories", body.id, { code, name, color });
    }
    case "entry": {
      const { kind } = body;
      if (kind !== "free" && kind !== "paid" && kind !== "estimate") {
        throw new CmsError("Wybierz rodzaj rozliczenia.");
      }
      return save(db, "cms_entries", body.id, {
        client_id: id(body.clientId),
        category_id: id(body.categoryId),
        title: str(body.title, 240, "Temat"),
        date: date(body.date),
        kind,
        amount: amount(body.amount, kind === "free"),
        ...(body.id == null ? { author_id: actor.id } : {}),
      });
    }
    case "cost":
      requireAdmin(actor);
      return save(db, "cms_costs", body.id, {
        category_id: id(body.categoryId),
        date: date(body.date),
        amount: amount(body.amount),
      });
    case "deleteEntry":
      if (actor.admin) {
        await changed(
          db.prepare("DELETE FROM cms_entries WHERE id=?").bind(id(body.id)),
        );
      } else {
        await changed(
          db
            .prepare("DELETE FROM cms_entries WHERE id=? AND author_id=?")
            .bind(id(body.id), actor.id),
        );
      }
      return;
    case "deleteCost":
      requireAdmin(actor);
      await changed(
        db.prepare("DELETE FROM cms_costs WHERE id=?").bind(id(body.id)),
      );
      return;
    default:
      throw new CmsError("Nieznana operacja.");
  }
}
