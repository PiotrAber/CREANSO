// Two initials, including camel-case names. The serial is shared by clients
// with the same prefix. A task keeps the reservation even when deleted.
function prefix(name: string) {
  const words: string[] =
    name
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/Ł/g, "L")
      .replace(/ł/g, "l")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toUpperCase()
      .match(/[A-Z0-9]+/g) ?? [];
  if (words.length > 1) return words[0][0] + words[1][0];
  return (words[0] ?? "").slice(0, 2).padEnd(2, "X");
}

// Run directly after the task INSERT, in the same D1 write transaction.
export function newTaskCode(db: D1Database, name: string) {
  const key = prefix(name);
  return db
    .prepare(
      "INSERT INTO cms_task_codes(entry_id,prefix,serial) " +
        "SELECT (SELECT MAX(id) FROM cms_entries),?,COALESCE(MAX(serial),0)+1 FROM cms_task_codes WHERE prefix=?",
    )
    .bind(key, key);
}

// A single set-based allocation for imports and upgrades. Compare against
// the ledger inside the write statement to make simultaneous upgrades safe.
export function bulkTaskCodes(
  db: D1Database,
  clients: { name: string; nameKey: string }[],
) {
  const keys = clients.map(({ name, nameKey }) => [nameKey, prefix(name)]);
  return db
    .prepare(
      "INSERT INTO cms_task_codes(entry_id,prefix,serial) " +
        "SELECT x.id,x.prefix,COALESCE((SELECT MAX(serial) FROM cms_task_codes t WHERE t.prefix=x.prefix),0)" +
        " + ROW_NUMBER() OVER (PARTITION BY x.prefix ORDER BY x.id) FROM (" +
        "SELECT e.id, json_extract(j.value,'$[1]') AS prefix FROM json_each(?) j " +
        "JOIN cms_clients c ON c.name_key=json_extract(j.value,'$[0]') " +
        "JOIN cms_entries e ON e.client_id=c.id " +
        "WHERE NOT EXISTS(SELECT 1 FROM cms_task_codes k WHERE k.entry_id=e.id)) x",
    )
    .bind(JSON.stringify(keys));
}

// Hosted migrations are schema-only. Upgrade a live database before the first
// authenticated read or edit, without changing historical amounts or tasks.
export async function ensureTaskData(db: D1Database) {
  const [office, missing] = await db.batch([
    db.prepare("SELECT 1 FROM cms_categories WHERE code='OFFICE'"),
    db.prepare(
      "SELECT DISTINCT c.name,c.name_key AS nameKey FROM cms_entries e " +
        "JOIN cms_clients c ON c.id=e.client_id WHERE NOT EXISTS " +
        "(SELECT 1 FROM cms_task_codes t WHERE t.entry_id=e.id)",
    ),
  ]);
  const changes = [];
  if (!office.results.length)
    changes.push(
      db.prepare(
        "INSERT OR IGNORE INTO cms_categories(code,name,color) VALUES ('OFFICE','Biuro','#64748B')",
      ),
    );
  if (missing.results.length)
    changes.push(
      bulkTaskCodes(db, missing.results as { name: string; nameKey: string }[]),
    );
  if (changes.length) await db.batch(changes);
}
