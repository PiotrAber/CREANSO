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

import { standardTerms } from "../format";
import type { Entry, EntryNote } from "../types";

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
          "e.author_id AS authorId,u.username AS author,u.display_name AS authorDisplay FROM cms_entries e JOIN cms_users u ON u.id=e.author_id ORDER BY e.date DESC,e.id DESC",
      ),
      db.prepare(
        "SELECT id,category_id AS categoryId,date,amount FROM cms_costs ORDER BY date DESC,id DESC",
      ),
      db
        .prepare(
          "SELECT id,username,display_name AS displayName,admin,active FROM cms_users WHERE ?=1 ORDER BY admin DESC,username",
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
      if (
        typeof entryCount !== "number" ||
        typeof noteCount !== "number" ||
        !Number.isSafeInteger(entryCount) ||
        !Number.isSafeInteger(noteCount) ||
        entryCount < 0 ||
        noteCount < 0
      )
        throw new CmsError("Potwierdź liczbę tematów i notatek.");
      // D1 executes both statements in one transaction. Check the full history,
      // including entries outside the current report, before removing any rows.
      const [, removed] = await db.batch([
        db
          .prepare(
            `DELETE FROM cms_entries WHERE client_id=?
          AND EXISTS (SELECT 1 FROM cms_clients WHERE id=? AND name=?)
          AND (SELECT COUNT(*) FROM cms_entries WHERE client_id=?)=?
          AND (SELECT COUNT(*) FROM cms_entry_notes n JOIN cms_entries e ON e.id=n.entry_id WHERE e.client_id=?)=?`,
          )
          .bind(
            clientId,
            clientId,
            confirmation,
            clientId,
            entryCount,
            clientId,
            noteCount,
          ),
        db
          .prepare(
            `DELETE FROM cms_clients WHERE id=? AND name=?
          AND NOT EXISTS (SELECT 1 FROM cms_entries WHERE client_id=?)`,
          )
          .bind(clientId, confirmation, clientId),
      ]);
      if (!removed.meta.changes)
        throw new CmsError(
          "Nazwa lub liczba wpisów nie zgadza się z kartoteką. Odśwież dane i sprawdź nazwę.",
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
        title: str(body.title, 240, "Temat"),
        date: date(body.date),
        kind,
        amount: amount(body.amount, kind === "free"),
        ...(body.id == null ? { author_id: actor.id } : {}),
      };
      const target = await db
        .prepare("SELECT archived_at FROM cms_clients WHERE id=?")
        .bind(record.client_id)
        .first<{ archived_at: number | null }>();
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
          "Klient jest w archiwum. Przywróć go przed dodaniem tematu.",
          409,
        );
      if (body.id == null && body.initialNote !== undefined) {
        const note = str(body.initialNote, 5000, "Notatka", true);
        if (note) {
          // A single batch keeps the new topic and its initial note in the same transaction.
          const [insert] = await db.batch([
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
            db
              .prepare(
                "INSERT INTO cms_entry_notes(entry_id,author_id,body,created_at) VALUES(last_insert_rowid(),?,?,?)",
              )
              .bind(actor.id, note, Date.now()),
          ]);
          return insert.meta.last_row_id;
        }
      }
      return save(db, "cms_entries", body.id, record);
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
