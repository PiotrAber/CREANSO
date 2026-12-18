import {
  type Account,
  type Fields,
  CmsError,
  amount,
  categoryCode,
  changed,
  clientName,
  date,
  fields,
  id,
  requireAdmin,
  str,
} from "./common";

import { standardTerms } from "../format";
import type { Cost, Entry, EntryNote } from "../types";
import { confirmedCount, costDetails, costRecord } from "./costs";
import { newTaskCode } from "./task-codes";

// Legacy accounts only retained their lowercase login. Keep exact case for all new names.
function label(name: string) {
  return name.replace(/^./u, (initial) => initial.toLocaleUpperCase("pl-PL"));
}
function publicAccount(user: Account) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName ?? label(user.username),
    admin: !!user.admin,
    officeManager: !!user.officeManager,
    active: !!user.active,
  };
}

export async function summary(db: D1Database, actor: Account) {
  const [clients, categories, entries, costs, accounts, notes] = await db.batch(
    [
      db.prepare(
        "SELECT id,name,logo,icon_color AS iconColor,contact_name AS contactName,email,phone,company,tax_id AS taxId,address," +
          "billing_email AS billingEmail,payment_terms AS paymentTerms,archived_at AS archivedAt,notes FROM cms_clients ORDER BY name COLLATE NOCASE",
      ),
      db.prepare("SELECT id,code,name,color FROM cms_categories ORDER BY id"),
      db.prepare(
        "SELECT e.id,e.client_id AS clientId,e.category_id AS categoryId,e.title,e.date,e.amount,e.kind," +
          "t.prefix || printf('%04d',t.serial) AS taskCode,e.author_id AS authorId,u.username AS author,u.display_name AS authorDisplay " +
          "FROM cms_entries e JOIN cms_users u ON u.id=e.author_id JOIN cms_task_codes t ON t.entry_id=e.id ORDER BY e.date DESC,e.id DESC",
      ),
      db.prepare(
        "SELECT c.id,c.category_id AS categoryId,COALESCE(e.date,c.date) AS date,c.amount,c.title,c.notes,u.display_name AS authorDisplay,u.username AS author," +
          "COALESCE(e.client_id,c.client_id) AS clientId,c.entry_id AS entryId,c.monthly,c.end_date AS endDate " +
          "FROM cms_costs c LEFT JOIN cms_users u ON u.id=c.created_by LEFT JOIN cms_entries e ON e.id=c.entry_id ORDER BY date DESC,c.id DESC",
      ),
      db
        .prepare(
          "SELECT id,username,display_name AS displayName,admin,office_manager AS officeManager,active FROM cms_users WHERE ?=1 ORDER BY admin DESC,username",
        )
        .bind(actor.admin),
      db.prepare(`SELECT n.id,n.entry_id AS entryId,n.body,n.version,n.created_at AS createdAt,
      n.updated_at AS updatedAt,n.author_id AS authorId,author.username AS author,author.display_name AS authorDisplay,
      editor.username AS editor,editor.display_name AS editorDisplay
      FROM cms_entry_notes n JOIN cms_users author ON author.id=n.author_id
      LEFT JOIN cms_users editor ON editor.id=n.editor_id
      ORDER BY n.created_at DESC,n.id DESC`),
    ],
  );
  const byEntry = new Map<number, EntryNote[]>();
  type AuthorDisplay = { authorDisplay: string | null };
  for (const {
    authorDisplay,
    editorDisplay,
    ...note
  } of notes.results as (EntryNote &
    AuthorDisplay & { editorDisplay: string | null })[]) {
    const list = byEntry.get(note.entryId) ?? [];
    list.push({
      ...note,
      author: authorDisplay ?? label(note.author),
      editor: editorDisplay ?? (note.editor ? label(note.editor) : null),
    });
    byEntry.set(note.entryId, list);
  }
  return {
    user: publicAccount(actor),
    users: (accounts.results as Account[]).map(publicAccount),
    clients: clients.results,
    categories: categories.results,
    entries: (entries.results as (Omit<Entry, "notes"> & AuthorDisplay)[]).map(
      ({ authorDisplay, ...e }) => ({
        ...e,
        author: authorDisplay ?? label(e.author),
        notes: byEntry.get(Number(e.id)) ?? [],
      }),
    ),
    costs: (costs.results as (Cost & AuthorDisplay)[]).map(
      ({ authorDisplay, ...cost }) => ({
        ...cost,
        author: authorDisplay ?? (cost.author ? label(cost.author) : null),
        monthly: !!cost.monthly,
      }),
    ),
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

// Uploaded logos are small canvas-generated images. Linked images are opened
// by the browser only, never fetched by the application server.
function isLogo(value: string) {
  if (value.startsWith("data:")) {
    const match = /^data:image\/(png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      value,
    );
    if (!match || match[2].length % 4 !== 0) return false;
    const bytes = atob(match[2]);
    return match[1] === "png"
      ? bytes.startsWith("\x89PNG\r\n\x1a\n") && bytes.slice(12, 16) === "IHDR"
      : bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
  }
  if (value.length > 2048 || !/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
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
      if (body.iconColor !== undefined) {
        const color = str(body.iconColor, 7, "Kolor ikony", true);
        if (color && !/^#[0-9a-f]{6}$/i.test(color))
          throw new CmsError("Wybierz prawidłowy kolor ikony.");
        values.icon_color = color;
      }
      if (body.logo !== undefined) {
        const logo = str(body.logo, 80000, "Logo", true);
        if (logo && !isLogo(logo))
          throw new CmsError(
            "Wybierz plik graficzny lub podaj bezpośredni link HTTPS do logo.",
          );
        values.logo = logo;
      }
      if (body.id == null || values.payment_terms !== undefined)
        values.payment_terms ||= standardTerms;
      return save(db, "cms_clients", body.id, values);
    }
    case "archiveClient":
    case "restoreClient": {
      requireAdmin(actor);
      const clientId = id(body.id);
      const archive = body.action === "archiveClient";
      const result = await (
        archive
          ? db
              .prepare(
                "UPDATE cms_clients SET archived_at=? WHERE id=? AND archived_at IS NULL",
              )
              .bind(Date.now(), clientId)
          : db
              .prepare(
                "UPDATE cms_clients SET archived_at=NULL WHERE id=? AND archived_at IS NOT NULL",
              )
              .bind(clientId)
      ).run();
      if (!result.meta.changes)
        throw new CmsError(
          "Status klienta już się zmienił. Odśwież kartotekę.",
          409,
        );
      return clientId;
    }
    case "deleteClient": {
      requireAdmin(actor);
      const clientId = id(body.id);
      const confirmation = str(body.confirmation, 160, "Nazwa klienta");
      const { entryCount, noteCount } = body;
      const costs = confirmedCount(body.costCount);
      if (
        typeof entryCount !== "number" ||
        typeof noteCount !== "number" ||
        !Number.isSafeInteger(entryCount) ||
        !Number.isSafeInteger(noteCount) ||
        entryCount < 0 ||
        noteCount < 0
      )
        throw new CmsError("Potwierdź liczbę zadań i notatek.");
      // Check the whole client history in the same D1 write transaction.
      // Foreign keys cascade from tasks to notes/task costs, and from
      // clients to their recurring cost rules.
      const [, removed] = await db.batch([
        db
          .prepare(
            `DELETE FROM cms_entries WHERE client_id=?
          AND EXISTS (SELECT 1 FROM cms_clients WHERE id=? AND name=?)
          AND (SELECT COUNT(*) FROM cms_entries WHERE client_id=?)=?
          AND (SELECT COUNT(*) FROM cms_entry_notes n JOIN cms_entries e ON e.id=n.entry_id WHERE e.client_id=?)=?
          AND (SELECT COUNT(*) FROM cms_costs WHERE client_id=? OR entry_id IN
            (SELECT id FROM cms_entries WHERE client_id=?))=?`,
          )
          .bind(
            clientId,
            clientId,
            confirmation,
            clientId,
            entryCount,
            clientId,
            noteCount,
            clientId,
            clientId,
            costs,
          ),
        db
          .prepare(
            `DELETE FROM cms_clients WHERE id=? AND name=? AND changes()=?
          AND NOT EXISTS (SELECT 1 FROM cms_entries WHERE client_id=?)
          AND (? > 0 OR (?=0 AND (SELECT COUNT(*) FROM cms_costs WHERE client_id=?)=?))`,
          )
          .bind(
            clientId,
            confirmation,
            entryCount,
            clientId,
            entryCount,
            noteCount,
            clientId,
            costs,
          ),
      ]);
      if (!removed.meta.changes)
        throw new CmsError(
          "Nazwa lub liczba zadań, notatek i kosztów nie zgadza się z kartoteką. Odśwież dane i sprawdź nazwę.",
          409,
        );
      return clientId;
    }
    case "category": {
      requireAdmin(actor);
      const code = categoryCode(body.code);
      const name = str(body.name, 80, "Nazwa kategorii");
      const color = str(body.color, 7, "Kolor");
      if (!/^#[a-fA-F0-9]{6}$/.test(color))
        throw new CmsError("Wybierz prawidłowy kolor kategorii.");
      if (
        body.id != null &&
        code !== "OFFICE" &&
        (await db
          .prepare("SELECT 1 FROM cms_categories WHERE id=? AND code='OFFICE'")
          .bind(id(body.id))
          .first())
      ) {
        throw new CmsError(
          "Kod OFFICE jest stały. Możesz zmienić nazwę i kolor kategorii.",
        );
      }
      return save(db, "cms_categories", body.id, { code, name, color });
    }
    case "entry": {
      const { kind } = body;
      if (kind !== "free" && kind !== "paid" && kind !== "estimate") {
        throw new CmsError("Wybierz rodzaj rozliczenia.");
      }
      const record = {
        client_id: id(body.clientId),
        category_id: id(body.categoryId),
        title: str(body.title, 240, "Zadanie"),
        date: date(body.date),
        kind,
        amount: amount(body.amount, kind === "free"),
      };
      const target = await db
        .prepare("SELECT name,archived_at FROM cms_clients WHERE id=?")
        .bind(record.client_id)
        .first<{ name: string; archived_at: number | null }>();
      if (!target) throw new CmsError("Nie znaleziono klienta.");
      if (
        target.archived_at !== null &&
        (body.id == null ||
          !(await db
            .prepare("SELECT 1 FROM cms_entries WHERE id=? AND client_id=?")
            .bind(id(body.id), record.client_id)
            .first()))
      )
        throw new CmsError(
          "Klient jest w archiwum. Przywróć go przed dodaniem zadania.",
          409,
        );
      if (body.initialCost != null) {
        if (body.id != null)
          throw new CmsError("Do istniejącego zadania dodaj koszt osobno.");
      }
      if (body.id != null) {
        const taskId = id(body.id);
        const result = await db
          .prepare(
            "UPDATE cms_entries SET client_id=?,category_id=?,title=?,date=?,kind=?,amount=? WHERE id=? " +
              "AND (?=1 OR (client_id=? AND date=?) OR NOT EXISTS (SELECT 1 FROM cms_costs WHERE entry_id=?))",
          )
          .bind(
            record.client_id,
            record.category_id,
            record.title,
            record.date,
            record.kind,
            record.amount,
            taskId,
            actor.admin,
            record.client_id,
            record.date,
            taskId,
          )
          .run();
        if (!result.meta.changes) {
          if (
            !actor.admin &&
            (await db
              .prepare("SELECT 1 FROM cms_costs WHERE entry_id=?")
              .bind(taskId)
              .first())
          )
            throw new CmsError(
              "Tylko administrator może zmienić klienta lub datę zadania z kosztami.",
              403,
            );
          throw new CmsError("Nie znaleziono zadania.", 404);
        }
        return taskId;
      }
      // AUTOINCREMENT guarantees that the most recent task in this isolated
      // transaction is the newly created one, even after inserting notes.
      const writes = [
        db
          .prepare(
            "INSERT INTO cms_entries(client_id,category_id,author_id,title,date,kind,amount) VALUES(?,?,?,?,?,?,?)",
          )
          .bind(
            record.client_id,
            record.category_id,
            actor.id,
            record.title,
            record.date,
            record.kind,
            record.amount,
          ),
        newTaskCode(db, target.name),
      ];
      const note = str(body.initialNote ?? "", 5000, "Notatka", true);
      if (note)
        writes.push(
          db
            .prepare(
              "INSERT INTO cms_entry_notes(entry_id,author_id,body,created_at) VALUES((SELECT MAX(id) FROM cms_entries),?,?,?)",
            )
            .bind(actor.id, note, Date.now()),
        );
      if (body.initialCost != null) {
        const cost = costDetails(fields(body.initialCost));
        writes.push(
          db
            .prepare(
              "INSERT INTO cms_costs(entry_id,category_id,title,amount,notes,date,created_by) VALUES((SELECT MAX(id) FROM cms_entries),?,?,?,?,?,?)",
            )
            .bind(
              cost.category_id,
              cost.title,
              cost.amount,
              cost.notes,
              record.date,
              actor.id,
            ),
        );
      }
      const [insert] = await db.batch(writes);
      return insert.meta.last_row_id;
    }
    case "entryNote":
    case "deleteEntryNote": {
      const entryId = id(body.entryId);
      const deleting = body.action === "deleteEntryNote";
      const content = deleting ? "" : str(body.body, 5000, "Notatka");
      if (!deleting && body.id == null) {
        return save(db, "cms_entry_notes", undefined, {
          entry_id: entryId,
          author_id: actor.id,
          body: content,
          created_at: Date.now(),
        });
      }
      const noteId = id(body.id);
      const version = id(body.version);
      const result = await (
        deleting
          ? db
              .prepare(
                "DELETE FROM cms_entry_notes WHERE id=? AND entry_id=? AND version=? AND (author_id=? OR ?=1)",
              )
              .bind(noteId, entryId, version, actor.id, actor.admin)
          : db
              .prepare(
                "UPDATE cms_entry_notes SET body=?,editor_id=?,updated_at=?,version=version+1 WHERE id=? AND entry_id=? AND version=?",
              )
              .bind(content, actor.id, Date.now(), noteId, entryId, version)
      ).run();
      if (!result.meta.changes)
        throw new CmsError(
          "Nie zapisano zmian. Notatka została już zmieniona, usunięta lub nie masz dostępu. Skopiuj swój tekst i otwórz notatkę ponownie.",
          409,
        );
      return noteId;
    }
    case "cost": {
      // Only new unlinked expenses are delegated to the Office Manager.
      const companyExpense = actor.officeManager && body.clientId == null;
      if (
        body.id != null ||
        body.monthly ||
        (body.entryId == null && !companyExpense)
      )
        requireAdmin(actor);
      const values = await costRecord(db, body);
      return save(
        db,
        "cms_costs",
        body.id,
        body.id == null ? { ...values, created_by: actor.id } : values,
      );
    }
    case "deleteEntry": {
      const entryId = id(body.id);
      const count = confirmedCount(body.costCount);
      const result = await db
        .prepare(
          "DELETE FROM cms_entries WHERE id=? AND (author_id=? OR ?=1) " +
            "AND (?=1 OR ?=0) AND (SELECT COUNT(*) FROM cms_costs WHERE entry_id=?)=?",
        )
        .bind(
          entryId,
          actor.id,
          actor.admin,
          actor.admin,
          count,
          entryId,
          count,
        )
        .run();
      if (!result.meta.changes) {
        const task = await db
          .prepare("SELECT author_id FROM cms_entries WHERE id=?")
          .bind(entryId)
          .first<{ author_id: number }>();
        if (!task || (!actor.admin && task.author_id !== actor.id))
          throw new CmsError("Nie znaleziono zadania.", 404);
        if (!actor.admin)
          throw new CmsError(
            "Tylko administrator może usunąć zadanie z kosztami.",
            403,
          );
        throw new CmsError(
          "Liczba kosztów zadania uległa zmianie. Odśwież dane.",
          409,
        );
      }
      return;
    }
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
