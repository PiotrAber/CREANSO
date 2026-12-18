// Run with Node 24: node --test tests/api.test.mjs
// Exercise the real route with a fresh in-memory SQLite database per test.
// This checks SQL, API and access rules. Deployment checks still need real Workers and D1.
import assert from "node:assert/strict";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const migrations = new URL("drizzle/", root);
const server = new URL("lib/server/", root).href;
const route = new URL("app/api/cms/route.ts", root).href;
const mockEnv = "data:text/javascript,export const env = {}";
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers")
      return { shortCircuit: true, url: mockEnv };
    if (specifier.startsWith("@/lib/server/")) {
      return {
        shortCircuit: true,
        url: new URL(specifier.slice(2) + ".ts", root).href,
      };
    }
    if (context.parentURL?.startsWith(server) && specifier.startsWith("./")) {
      return {
        shortCircuit: true,
        url: new URL(specifier + ".ts", context.parentURL).href,
      };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url !== route && !url.startsWith(server)) return next(url, context);
    const { outputText } = ts.transpileModule(
      readFileSync(new URL(url), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ESNext,
        },
      },
    );
    return { shortCircuit: true, source: outputText, format: "module" };
  },
});
const { GET, POST } = await import(route);
const { env } = await import(mockEnv);
hooks.deregister();

class Statement {
  constructor(sql, text) {
    this.sql = sql;
    this.query = sql.prepare(text);
    this.params = [];
  }
  bind(...params) {
    this.params = params;
    return this;
  }
  run() {
    const results = this.query.all(...this.params);
    const meta = this.sql
      .prepare(
        "SELECT changes() AS changes, last_insert_rowid() AS last_row_id",
      )
      .get();
    return { results, meta };
  }
  first(key) {
    const row = this.query.get(...this.params);
    return (key ? row?.[key] : row) ?? null;
  }
}

function database(sql) {
  return {
    prepare: (text) => new Statement(sql, text),
    batch(queries) {
      sql.exec("BEGIN");
      try {
        const results = queries.map((q) => q.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

const origin = "https://cms.example.invalid";
const random = () => randomBytes(20).toString("hex");
function setup(t, beforeUpgrade) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const file of readdirSync(migrations)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    if (file.startsWith("0005_")) beforeUpgrade?.(sql);
    sql.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  const salt = randomBytes(16);
  const password = random();
  env.DB = database(sql);
  env.BOSS_HASH =
    salt.toString("hex") +
    "." +
    pbkdf2Sync(password, salt, 100000, 32, "sha256").toString("hex");
  return { username: "boss", password };
}

function request(cookie, body, extra) {
  return new Request(origin + "/api/cms", {
    method: body ? "POST" : "GET",
    headers: { origin, cookie, "Content-Type": "application/json", ...extra },
    body: body && JSON.stringify(body),
  });
}

async function read(token = "") {
  const response = await GET(request(token));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  return response.json();
}

async function send(token, action, data = {}, status = 200, extra = {}) {
  const res = await POST(request(token, { action, ...data }, extra));
  assert.equal(
    res.status,
    status,
    action + " returned " + res.status + ", expected " + status,
  );
  const result = await res.json();
  if (status === 200) assert.equal(result.ok, true);
  else assert.equal(typeof result.error, "string");
  const cookie = res.headers.get("set-cookie");
  if (cookie) {
    assert.match(cookie, /^__Host-/);
    for (const flag of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) {
      assert.ok(cookie.includes(flag));
    }
  }
  return { ...result, token: cookie?.split(";")[0] };
}

async function signIn(credentials) {
  return (await send("", "login", credentials)).token;
}

async function twoAccounts(t) {
  const boss = await signIn(setup(t));
  const worker = { username: "pracownik", password: random() };
  await send(boss, "user", worker);
  const token = await signIn(worker);
  return { boss, worker, token };
}

test("anonymous access, origin checks, session cookie and logout", async (t) => {
  const credentials = setup(t);
  assert.deepEqual(await read(), { user: null });
  await send("", "login", credentials, 403, {
    origin: "https://other.invalid",
  });
  await send("", "login", credentials, 415, { "Content-Type": "text/plain" });
  await send("", "login", { username: "boss", password: random() }, 401);
  await send("", "client", { name: "Test" }, 401);
  const token = await signIn(credentials);
  const state = await read(token);
  assert.deepEqual(
    state.categories.map((c) => c.code),
    ["MRK", "DEV", "TOOLS", "OFFICE"],
  );
  assert.deepEqual(Object.keys(state.users[0]).sort(), [
    "active",
    "admin",
    "displayName",
    "id",
    "officeManager",
    "username",
  ]);
  assert.equal(state.user.admin, true);
  await send(token, "logout");
  assert.deepEqual(await read(token), { user: null });
});

test("import is atomic, retryable and limited to an empty database", async (t) => {
  const boss = await signIn(setup(t));
  const data = {
    clients: ["Alfa", "Beta"],
    entries: [
      {
        client: "Alfa",
        code: "MRK",
        title: "Test",
        date: "2027-01-01",
        amount: 12345,
      },
    ],
    costs: [{ code: "DEV", amount: 678, date: "2027-01-01" }],
  };
  await send(
    boss,
    "import",
    { ...data, entries: [{ ...data.entries[0], code: "QRS" }] },
    400,
  );
  assert.equal((await read(boss)).clients.length, 0);
  await send(boss, "import", data);
  await send(boss, "import", data);
  await send(boss, "import", { ...data, costs: [] }, 409);
  const state = await read(boss);
  assert.equal(state.costs.length, 1);
  assert.equal(state.clients.length, 2);
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].kind, "estimate");
  assert.equal(state.entries[0].taskCode, "AL0001");
  assert.equal(state.entries[0].amount, 12345);
});

test("manual client creation blocks an initial import", async (t) => {
  const boss = await signIn(setup(t));
  await send(boss, "client", { name: "Alfa" });
  await send(
    boss,
    "import",
    { clients: ["Beta"], entries: [], costs: [] },
    409,
  );
  assert.equal((await read(boss)).clients.length, 1);
});

test("team permissions, client details, categories, free and billable entries", async (t) => {
  const { boss, token, worker } = await twoAccounts(t);
  assert.deepEqual((await read(token)).users, []);
  for (const action of [
    "cost",
    "deleteCost",
    "category",
    "user",
    "toggleUser",
    "import",
  ]) {
    await send(token, action, {}, 403);
  }
  const { id: categoryId } = await send(boss, "category", {
    code: "RND",
    name: "Nowe",
    color: "#123456",
  });
  const details = {
    contactName: "Kontakt",
    email: "hello@example.invalid",
    phone: "000",
    company: "Firma",
    taxId: "1234",
    address: "Adres",
    billingEmail: "invoice@example.invalid",
    notes: "Notatka",
  };
  const { id: clientId } = await send(token, "client", {
    name: "Alfa",
    ...details,
  });
  await send(token, "client", { id: clientId, name: "Beta" });
  const person = (await read(boss)).clients.find((x) => x.id === clientId);
  assert.deepEqual(person, {
    id: clientId,
    name: "Beta",
    archivedAt: null,
    logo: "",
    iconColor: "",
    ...details,
  });
  await send(token, "client", { name: " BETA " }, 409);
  const item = {
    categoryId,
    clientId,
    date: "2028-02-29",
    kind: "free",
    amount: 0,
    title: "Akcja",
  };
  const { id } = await send(token, "entry", item);
  await send(token, "entry", { ...item, amount: 123 }, 400);
  await send(token, "entry", { ...item, clientId: 2000 }, 400);
  await send(token, "entry", { ...item, date: "2027-02-29" }, 400);
  await send(token, "entry", { ...item, kind: "paid", amount: 1.5 }, 400);
  await send(boss, "entry", { ...item, id, kind: "paid", amount: 123456 });
  const updated = (await read(token)).entries.find((e) => e.id === id);
  assert.equal(updated.author, worker.username);
  assert.equal(updated.amount, 123456);
  await send(token, "deleteEntry", { id });
  const own = await send(boss, "entry", item);
  await send(token, "deleteEntry", { id: own.id }, 404);
  await send(boss, "deleteEntry", { id: own.id });
  assert.equal((await read(token)).entries.length, 0);
});

test("password changes and account deactivation invalidate sessions", async (t) => {
  const { boss, token, worker } = await twoAccounts(t);
  const secondSession = await signIn(worker);
  const password = random();
  const fresh = await send(token, "password", {
    currentPassword: worker.password,
    password,
  });
  assert.equal((await read(token)).user, null);
  assert.equal((await read(secondSession)).user, null);
  await send("", "login", worker, 401);
  const who = (await read(fresh.token)).user;
  assert.equal(who.username, worker.username);
  await send(boss, "toggleUser", { id: who.id });
  assert.equal((await read(fresh.token)).user, null);
  await send("", "login", { username: worker.username, password }, 401);
});

test("changing the administrator password disables the original bootstrap password", async (t) => {
  const credentials = setup(t);
  const token = await signIn(credentials);
  await send(token, "password", {
    currentPassword: credentials.password,
    password: random(),
  });
  await send("", "login", credentials, 401);
});

test("repeated failed logins are throttled", async (t) => {
  setup(t);
  const bad = { username: "tester", password: random() };
  for (let i = 0; i < 10; i++) await send("", "login", bad, 401);
  await send("", "login", bad, 429);
});

test("task notes stay separate, preserve authors and reject stale edits", async (t) => {
  const { boss, token, worker } = await twoAccounts(t);
  const { id: clientId } = await send(boss, "client", {
    name: "Alfa",
    notes: "Kartoteka",
  });
  const item = {
    categoryId: 1,
    clientId,
    date: "2027-01-03",
    title: "Temat",
    amount: 12345,
    kind: "paid",
  };
  const { id: entryId } = await send(token, "entry", {
    ...item,
    initialNote: "Wstęp\nDrugi wiersz",
  });
  const other = await send(boss, "entry", item);
  await send("", "entryNote", { entryId, body: "test" }, 401);
  await send(token, "entryNote", { entryId, body: "  " }, 400);
  await send(token, "entryNote", { entryId, body: "x".repeat(5001) }, 400);
  const added = await send(boss, "entryNote", { entryId, body: "Kolejna" });
  const original = await read(token);
  const row = original.entries.find((e) => e.id === entryId);
  assert.equal(row.notes.length, 2);
  assert.equal(row.notes[1].body, "Wstęp\nDrugi wiersz");
  assert.equal(row.notes[1].author, worker.username);
  assert.equal(original.entries.find((e) => e.id === other.id).notes.length, 0);
  const update = { entryId, id: added.id, version: 1, body: "Korekta" };
  await send(token, "entryNote", { ...update, entryId: other.id }, 409);
  await send(token, "entryNote", update);
  await send(boss, "entryNote", { ...update, body: "Zbyt późno" }, 409);
  await send(token, "deleteEntryNote", { ...update, version: 2 }, 409);
  await send(boss, "entry", { ...item, id: entryId, amount: 900 });
  const state = await read(boss);
  const note = state.entries.find((e) => e.id === entryId).notes[0];
  assert.equal(note.author, "Boss");
  assert.equal(note.editor, worker.username);
  assert.equal(note.version, 2);
  assert.equal(note.body, "Korekta");
  assert.equal(state.clients[0].notes, "Kartoteka");
  await send(boss, "deleteEntryNote", { ...update, version: 2 });
  await send(token, "deleteEntry", { id: entryId });
  assert.equal(
    env.DB.prepare("SELECT COUNT(*) AS n FROM cms_entry_notes").first("n"),
    0,
  );
});

test("retired payment terms cannot be read or changed through the API", async (t) => {
  const boss = await signIn(setup(t));
  const { id } = await send(boss, "client", {
    name: "Alfa",
    paymentTerms: "7 dni",
  });
  const stored = () =>
    env.DB.prepare("SELECT payment_terms FROM cms_clients WHERE id=?")
      .bind(id)
      .first("payment_terms");
  assert.equal(stored(), "");
  env.DB.prepare("UPDATE cms_clients SET payment_terms=? WHERE id=?")
    .bind("30 dni", id)
    .run();
  await send(boss, "client", { id, name: "Beta", paymentTerms: "14 dni" });
  const client = (await read(boss)).clients.find((x) => x.id === id);
  assert.equal(client.name, "Beta");
  assert.equal("paymentTerms" in client, false);
  assert.equal("payment_terms" in client, false);
  assert.equal(stored(), "30 dni");
});

test("archive and restore preserve records and prevent assignment", async (t) => {
  const { boss, token } = await twoAccounts(t);
  const { id } = await send(token, "client", { name: "Alfa" });
  const other = await send(token, "client", { name: "Beta" });
  const entry = {
    title: "Kampania",
    clientId: id,
    categoryId: 1,
    date: "2027-01-03",
    kind: "paid",
    amount: 1234,
    initialNote: "Ważne",
  };
  await send(token, "entry", entry);
  const second = await send(token, "entry", { ...entry, clientId: other.id });
  const before = await read(token);
  for (const a of ["deleteClient", "restoreClient", "archiveClient"])
    await send(token, a, { id }, 403);
  await send(boss, "archiveClient", { id });
  const after = await read(token);
  assert(after.clients.find((c) => c.id === id).archivedAt > 0);
  assert.deepEqual(after.entries, before.entries);
  await send(boss, "archiveClient", { id }, 409);
  await send(boss, "entry", entry, 409);
  await send(token, "entry", { ...entry, id: second.id }, 409);
  await send(boss, "restoreClient", { id });
  assert.deepEqual((await read(token)).clients, before.clients);
  await send(token, "entry", entry);
});
test("delete requires the right name and counts across all periods, isolates other clients", async (t) => {
  const boss = await signIn(setup(t));
  const { id } = await send(boss, "client", { name: "Alfa" });
  const other = await send(boss, "client", { name: "Beta" });
  const entry = {
    title: "Test",
    clientId: id,
    categoryId: 1,
    date: "2027-01-01",
    kind: "paid",
    amount: 456,
    initialNote: "Ok",
  };
  await send(boss, "entry", entry);
  await send(boss, "entry", {
    ...entry,
    date: "2026-03-16",
    kind: "free",
    amount: 0,
  });
  await send(boss, "entry", { ...entry, clientId: other.id });
  await send(boss, "archiveClient", { id });
  const before = await read(boss);
  const confirm = { id, confirmation: "Alfa", entryCount: 2, noteCount: 2 };
  await send(boss, "deleteClient", { id }, 400);
  for (const change of [
    { confirmation: "Beta" },
    { noteCount: 1 },
    { entryCount: 1 },
  ]) {
    await send(boss, "deleteClient", { ...confirm, ...change }, 409);
    assert.deepEqual(await read(boss), before);
  }
  await send(boss, "deleteClient", confirm);
  const after = await read(boss);
  assert.equal(after.clients.length, 1);
  assert.equal(after.clients[0].id, other.id);
  assert.deepEqual(
    after.entries,
    before.entries.filter((e) => e.clientId === other.id),
  );
  assert.equal(
    env.DB.prepare("SELECT COUNT(*) AS n FROM cms_entry_notes").first("n"),
    1,
  );
  const empty = await send(boss, "client", { name: "Alfa" });
  await send(boss, "deleteClient", {
    id: empty.id,
    confirmation: "Alfa",
    entryCount: 0,
    noteCount: 0,
  });
});

test("display names keep their spelling across sign-in, historical entries and notes", async (t) => {
  const boss = await signIn(setup(t));
  const worker = { username: "ŁuKasz", password: random() };
  await send(boss, "user", worker);
  await send(boss, "user", { ...worker, username: "łukasz" }, 409);
  const token = await signIn({ ...worker, username: "ŁUKASZ" });
  const account = (await read(token)).user;
  assert.equal(account.displayName, "ŁuKasz");
  const { id: clientId } = await send(token, "client", { name: "Alfa" });
  const { id } = await send(token, "entry", {
    clientId,
    categoryId: 1,
    kind: "free",
    amount: 0,
    date: "2027-01-03",
    title: "Test",
    initialNote: "Wiadomość",
  });
  const first = (await read(boss)).entries[0];
  assert.equal(first.author, worker.username);
  assert.equal(first.notes[0].author, worker.username);
  await send(token, "entryNote", {
    entryId: id,
    id: first.notes[0].id,
    body: "Zmiana",
    version: 1,
  });
  await send(
    token,
    "userSpelling",
    { id: account.id, displayName: "Łukasz" },
    403,
  );
  await send(
    boss,
    "userSpelling",
    { id: account.id, displayName: "Boss" },
    400,
  );
  await send(boss, "userSpelling", { id: account.id, displayName: "Łukasz" });
  const updated = await read(token);
  assert.equal(updated.user.displayName, "Łukasz");
  assert.equal(updated.entries[0].author, "Łukasz");
  assert.equal(updated.entries[0].authorId, account.id);
  assert.equal(updated.entries[0].notes[0].author, "Łukasz");
  assert.equal(updated.entries[0].notes[0].editor, "Łukasz");
  assert.equal(updated.entries[0].notes[0].authorId, account.id);
  await send(token, "deleteEntry", { id });
  const legacy = { username: "piotrek", password: random() };
  await send(boss, "user", legacy);
  env.DB.prepare(
    "UPDATE cms_users SET display_name=NULL WHERE username='piotrek'",
  ).run();
  const piotrek = await signIn(legacy);
  assert.equal((await read(piotrek)).user.displayName, "Piotrek");
  assert.equal(
    (await read(boss)).users.find((u) => u.username === "piotrek").displayName,
    "Piotrek",
  );
});

test("client logos and colours are validated, preserved in partial edits and removable", async (t) => {
  const { boss, token } = await twoAccounts(t);
  const logo = "https://example.invalid/logo.png";
  const { id } = await send(token, "client", {
    name: "Alfa",
    iconColor: "#7320ab",
    logo,
  });
  const client = async () => (await read(boss)).clients[0];
  assert.equal((await client()).logo, logo);
  await send(boss, "client", { id, name: "Beta" });
  assert.equal((await client()).iconColor, "#7320ab");
  for (const bad of [
    "javascript:alert(1)",
    "https://user:pass@example.invalid/logo",
    "data:image/svg+xml;base64,YQ==",
    "data:image/png;base64,YQ==",
    "http://example.invalid/",
    "//example.invalid/",
  ]) {
    await send(token, "client", { id, name: "Beta", logo: bad }, 400);
  }
  await send(token, "client", { id, name: "Beta", iconColor: "red" }, 400);
  assert.equal((await client()).logo, logo);
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDv1mgAAAABJRU5ErkJggg==";
  await send(boss, "client", { id, name: "Beta", logo: png });
  assert.equal((await client()).logo, png);
  await send(boss, "client", { id, name: "Beta", logo: "", iconColor: "" });
  assert.equal((await client()).logo, "");
  assert.equal((await client()).iconColor, "");
});

const task = {
  categoryId: 1,
  title: "Test",
  kind: "paid",
  amount: 9876,
  date: "2027-01-03",
};
const expense = {
  categoryId: 4,
  title: "Opłata",
  amount: 125,
  notes: "Notatka",
  date: "2027-01-31",
};

test("a populated pre-upgrade database keeps costs, assigns stable codes and seeds OFFICE once", async (t) => {
  const boss = await signIn(
    setup(t, (sql) => {
      sql.exec(`
      INSERT INTO cms_users (username,password_hash) VALUES ('old','unavailable');
      INSERT INTO cms_clients(name,name_key) VALUES ('Maas Loop','maas loop'),('AdForce','adforce'),('M L','m l');
      INSERT INTO cms_categories(code,name,color) VALUES ('MRK','Marketing','#123456');
      INSERT INTO cms_entries(client_id,category_id,author_id,title,date,kind,amount) VALUES
        (1,1,1,'A','2027-04-02','estimate',1200),
        (2,1,1,'B','2027-04-01','estimate',3400),
        (1,1,1,'C','2027-02-01','estimate',5600),
        (3,1,1,'D','2027-03-01','estimate',7800);
      INSERT INTO cms_costs(category_id,date,amount) VALUES (1,'2027-01-01',4444);
    `);
    }),
  );
  // Simulate an existing user returning with an active session after migration.
  env.DB.prepare("DELETE FROM cms_categories WHERE code='OFFICE'").run();
  const state = await read(boss);
  assert.deepEqual(
    state.entries.sort((a, b) => a.id - b.id).map((e) => e.taskCode),
    ["ML0001", "AF0001", "ML0002", "ML0003"],
  );
  assert.deepEqual(state.costs, [
    {
      id: 1,
      categoryId: 1,
      amount: 4444,
      author: null,
      date: "2027-01-01",
      title: "Koszt ogólny",
      notes: "",
      entryId: null,
      clientId: null,
      monthly: false,
      endDate: null,
    },
  ]);
  await send(boss, "cost", {
    ...state.costs[0],
    title: "Nowa nazwa",
    notes: "Nowa notatka",
  });
  const [office] = state.categories.filter((c) => c.code === "OFFICE");
  assert(office);
  await send(boss, "category", { ...office, code: "OFF" }, 400);
  await send(boss, "category", { ...office, name: "Koszty biura" });
  const after = await read(boss);
  assert.equal(after.categories.filter((c) => c.code === "OFFICE").length, 1);
  assert.equal(after.costs[0].title, "Nowa nazwa");
  assert.equal(after.costs[0].notes, "Nowa notatka");
  assert.equal(after.costs[0].amount, 4444);
});

test("task codes are stable on client edits, unique across colliding prefixes and never reused", async (t) => {
  const boss = await signIn(setup(t));
  const { id: clientId } = await send(boss, "client", { name: "Maas Loop" });
  const other = await send(boss, "client", { name: "MAŁE LASY" });
  const code = async (id) =>
    (await read(boss)).entries.find((e) => e.id === id).taskCode;
  const [first, second] = await Promise.all([
    send(boss, "entry", { ...task, clientId }),
    send(boss, "entry", { ...task, clientId: other.id }),
  ]);
  const codes = [await code(first.id), await code(second.id)];
  assert.deepEqual([...codes].sort(), ["ML0001", "ML0002"]);
  await send(boss, "client", { id: clientId, name: "AdForce" });
  assert.equal(await code(first.id), codes[0]);
  const third = await send(boss, "entry", { ...task, clientId });
  assert.equal(await code(third.id), "AF0001");
  await send(boss, "deleteEntry", { id: second.id });
  const fourth = await send(boss, "entry", { ...task, clientId: other.id });
  assert.equal(await code(fourth.id), "ML0003");
  await send(boss, "deleteEntry", { id: fourth.id });
  await send(boss, "deleteClient", {
    id: other.id,
    confirmation: "MAŁE LASY",
    entryCount: 0,
    noteCount: 0,
  });
  const next = await send(boss, "client", { name: "Maas Loop" });
  const fifth = await send(boss, "entry", { ...task, clientId: next.id });
  assert.equal(await code(fifth.id), "ML0004");
});

test("task, note and first cost are atomic and multiple linked costs move with the task", async (t) => {
  const { boss, token } = await twoAccounts(t);
  const { id: clientId } = await send(token, "client", { name: "AdForce" });
  const other = await send(token, "client", { name: "Beta" });
  const entry = {
    ...task,
    clientId,
    initialCost: expense,
    initialNote: "Nowa notatka",
  };

  await send(
    boss,
    "entry",
    { ...entry, initialCost: { ...expense, categoryId: 99 } },
    400,
  );
  const empty = await read(boss);
  assert.equal(empty.entries.length, 0);
  assert.equal(empty.costs.length, 0);
  const { id: entryId } = await send(token, "entry", entry);
  const first = await read(boss);
  assert.equal(first.entries[0].taskCode, "AF0001");
  assert.equal(first.entries[0].notes[0].body, "Nowa notatka");
  assert.deepEqual(first.costs[0], {
    ...expense,
    author: "pracownik",
    id: 1,
    entryId,
    clientId,
    date: task.date,
    monthly: false,
    endDate: null,
  });
  const second = await send(boss, "cost", {
    ...expense,
    entryId,
    amount: 1589,
    notes: "Drugi",
  });
  await send(boss, "cost", { ...expense, entryId, clientId: other.id }, 409);
  await send(boss, "entry", {
    ...task,
    id: entryId,
    clientId: other.id,
    date: "2027-05-02",
  });
  const changed = await read(boss);
  assert.equal(changed.entries[0].taskCode, "AF0001");
  assert.equal(changed.costs.length, 2);
  assert(
    changed.costs.every(
      (c) => c.clientId === other.id && c.date === "2027-05-02",
    ),
  );
  await send(boss, "deleteClient", {
    id: clientId,
    confirmation: "AdForce",
    entryCount: 0,
    noteCount: 0,
    costCount: 0,
  });
  assert.equal((await read(boss)).costs.length, 2);
  await send(boss, "deleteEntry", { id: entryId, costCount: 1 }, 409);
  await send(boss, "deleteCost", { id: second.id });
  await send(boss, "deleteEntry", { id: entryId, costCount: 1 });
  assert.equal((await read(boss)).costs.length, 0);
});

test("team can add expenses to any task but cannot write overhead, recurring rules or edit expenses", async (t) => {
  const { boss, token } = await twoAccounts(t);
  const { id: clientId } = await send(boss, "client", { name: "Studio" });
  const { id: entryId } = await send(boss, "entry", { ...task, clientId });
  const base = { ...expense, date: task.date };
  const { id } = await send(token, "cost", {
    ...base,
    entryId,
    notes: "Studio",
  });
  const general = await send(boss, "cost", base);
  await send(token, "cost", base, 403);
  await send(token, "cost", { ...base, monthly: true, clientId }, 403);
  await send(token, "cost", { ...base, entryId, monthly: true, clientId }, 403);
  await send(token, "cost", { ...base, entryId, id }, 403);
  await send(token, "cost", { ...base, entryId, id: general.id }, 403);
  await send(token, "cost", { ...base, entryId: 999 }, 404);
  await send(token, "deleteCost", { id }, 403);
  const state = await read(token);
  assert.equal(state.costs.length, 2);
  assert.equal(state.costs.find((c) => c.id === id).notes, "Studio");
  assert.equal(state.costs.find((c) => c.id === general.id).entryId, null);
});

test("non-admin authors cannot move or delete a task with protected costs", async (t) => {
  const { boss, token } = await twoAccounts(t);
  const { id: clientId } = await send(token, "client", { name: "Test A" });
  const other = await send(token, "client", { name: "Test B" });
  const { id } = await send(token, "entry", { ...task, clientId });
  await send(boss, "cost", { ...expense, entryId: id });
  await send(token, "entry", { ...task, id, clientId, title: "Korekta" });
  await send(
    token,
    "entry",
    { ...task, id, clientId, date: "2027-02-03" },
    403,
  );
  await send(token, "entry", { ...task, id, clientId: other.id }, 403);
  await send(token, "deleteEntry", { id }, 403);
  await send(token, "deleteEntry", { id, costCount: 1 }, 403);
  const after = await read(boss);
  assert.equal(after.entries[0].title, "Korekta");
  assert.equal(after.costs[0].date, task.date);
  assert.equal(after.costs[0].clientId, clientId);
});

test("monthly rules validate dates, retain notes, and require explicit cost counts before cascade", async (t) => {
  const boss = await signIn(setup(t));
  const { id: clientId } = await send(boss, "client", { name: "Alfa" });
  const monthly = {
    ...expense,
    clientId,
    monthly: true,
    endDate: "2027-01-31",
  };
  const general = await send(boss, "cost", expense);
  const { id } = await send(boss, "cost", monthly);
  const original = (await read(boss)).costs.find((c) => c.id === id);
  assert.deepEqual(original, { ...monthly, id, entryId: null, author: "Boss" });
  await send(boss, "cost", {
    ...monthly,
    id,
    endDate: null,
    notes: "Zmienione",
  });
  const updated = (await read(boss)).costs.find((c) => c.id === id);
  assert.equal(updated.notes, "Zmienione");
  assert.equal(updated.endDate, null);
  for (const change of [
    { endDate: "2027-01-30" },
    { endDate: "2027-02-29" },
    { clientId: null },
    { monthly: false },
    { entryId: 1 },
    { monthly: "yes" },
    { amount: 0 },
    { notes: "x".repeat(5001) },
    { title: " " },
  ])
    await send(boss, "cost", { ...monthly, ...change }, 400);
  await send(boss, "cost", { ...expense, entryId: 68 }, 404);
  const confirm = {
    id: clientId,
    confirmation: "Alfa",
    entryCount: 0,
    noteCount: 0,
  };
  await send(boss, "deleteClient", confirm, 409);
  await send(boss, "entry", {
    ...task,
    clientId,
    initialNote: "Ok",
    initialCost: expense,
  });
  const withTask = { ...confirm, entryCount: 1, noteCount: 1 };
  const before = await read(boss);
  await send(boss, "deleteClient", { ...withTask, costCount: 1 }, 409);
  assert.deepEqual(await read(boss), before);
  await send(boss, "deleteClient", { ...withTask, costCount: 2 });
  const after = await read(boss);
  assert.equal(after.entries.length, 0);
  assert.equal(after.clients.length, 0);
  assert.deepEqual(
    after.costs.map((c) => c.id),
    [general.id],
  );
});

test("office manager creates unlinked expenses, without wider administrative access", async (t) => {
  const boss = await signIn(setup(t));
  const worker = { username: "Biuro", password: random() };
  await send(boss, "user", { ...worker, officeManager: true });
  const token = await signIn(worker);
  const { user } = await read(token);
  assert.equal(user.officeManager, true);
  assert.equal(user.admin, false);
  const { id: costId } = await send(token, "cost", {
    ...expense,
    created_by: 1,
    author: "Boss",
  });
  const row = (await read(boss)).costs[0];
  assert.equal(row.author, "Biuro");
  assert.equal(row.entryId, null);
  assert.equal(row.clientId, null);
  assert.equal(row.monthly, false);
  const { id: clientId } = await send(boss, "client", { name: "Studio" });
  await send(token, "cost", { ...expense, clientId, monthly: true }, 403);
  await send(token, "cost", { ...expense, id: costId }, 403);
  await send(token, "deleteCost", { id: costId }, 403);
  await send(token, "user", { username: "Inny", password: random() }, 403);
  await send(
    token,
    "userSpelling",
    { id: user.id, displayName: "Biuro", officeManager: true },
    403,
  );
  await send(boss, "cost", { ...expense, id: costId, amount: 900 });
  assert.equal((await read(token)).costs[0].author, "Biuro");
  await send(boss, "userSpelling", {
    id: user.id,
    displayName: "Biuro",
    officeManager: false,
  });
  assert.equal((await read(token)).user.officeManager, false);
  await send(token, "cost", expense, 403);
  await send(boss, "userSpelling", {
    id: user.id,
    displayName: "Biuro",
    officeManager: true,
  });
  await send(token, "cost", expense);
  await send(
    boss,
    "userSpelling",
    { id: user.id, displayName: "Biuro", officeManager: "true" },
    400,
  );
});

test("administrator access changes end target sessions and preserve the original account", async (t) => {
  const { boss, worker, token } = await twoAccounts(t);
  const old = await signIn(worker);
  const { user } = await read(token);
  const profile = { id: user.id, displayName: "Pracownik" };
  const promote = { ...profile, role: "admin", previousRole: "user" };
  await send(token, "userSpelling", promote, 403);
  await send(
    token,
    "user",
    { username: "Nowy", password: random(), role: "admin" },
    403,
  );
  await send(boss, "userSpelling", promote);
  for (const expired of [token, old])
    assert.equal((await read(expired)).user, null);
  const promoted = await signIn(worker);
  const state = await read(promoted);
  assert.equal(state.user.admin, true);
  assert.equal(state.user.officeManager, false);
  assert.equal(state.user.displayName, "Pracownik");
  assert.equal(state.users.length, 2);
  await send(promoted, "category", {
    code: "PROM",
    name: "Nowa",
    color: "#FF7700",
  });
  await send(promoted, "userSpelling", { ...profile, role: "user" }, 403);
  const owner = (await read(boss)).user;
  await send(
    promoted,
    "userSpelling",
    { id: owner.id, displayName: owner.displayName, role: "office" },
    403,
  );
  await send(
    boss,
    "userSpelling",
    { id: owner.id, displayName: owner.displayName, role: "user" },
    403,
  );
  await send(promoted, "toggleUser", { id: owner.id }, 404);
  await send(boss, "toggleUser", { id: user.id }, 404);
  await send(boss, "userSpelling", { ...profile, officeManager: false }, 409);
  await send(
    boss,
    "userSpelling",
    { ...profile, role: "office", previousRole: "user" },
    409,
  );
  await send(boss, "userSpelling", {
    ...profile,
    role: "admin",
    previousRole: "admin",
  });
  assert.equal((await read(promoted)).user.admin, true);
  await send(boss, "userSpelling", {
    ...profile,
    role: "office",
    previousRole: "admin",
  });
  assert.equal((await read(promoted)).user, null);
  const office = await signIn(worker);
  const changed = await read(office);
  assert.equal(changed.user.admin, false);
  assert.equal(changed.user.officeManager, true);
  assert.deepEqual(changed.users, []);
  await send(office, "userSpelling", { ...profile, role: "admin" }, 403);
  await send(boss, "userSpelling", { ...profile, role: "admin" });
  const again = await signIn(worker);
  assert.equal((await read(again)).user.officeManager, false);
  await send(boss, "userSpelling", { ...profile, role: "user" });
  assert.equal((await read(again)).user, null);
  assert.equal((await read(boss)).user.admin, true);
});

test("create administrators directly, validate roles and block inactive promotions", async (t) => {
  const boss = await signIn(setup(t));
  const person = { username: "Drugi", password: random() };
  for (const role of ["owner", true, null, "", 1])
    await send(boss, "user", { ...person, role }, 400);
  await send(
    boss,
    "user",
    { ...person, role: "admin", officeManager: true },
    400,
  );
  await send(boss, "user", { ...person, role: "admin" });
  const other = await signIn(person);
  assert.equal((await read(other)).user.admin, true);
  const member = { username: "Zespół", password: random() };
  await send(other, "user", { ...member, role: "office" });
  const { user } = await read(await signIn(member));
  assert.equal(user.officeManager, true);
  await send(boss, "toggleUser", { id: user.id });
  const update = { id: user.id, displayName: user.displayName, role: "admin" };
  await send(other, "userSpelling", update, 400);
  await send(boss, "toggleUser", { id: user.id });
  assert.equal((await read(await signIn(member))).user.admin, false);
});
