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
    if (specifier === "../format" && context.parentURL?.startsWith(server))
      return { shortCircuit: true, url: new URL("lib/format.ts", root).href };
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
function setup(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const file of readdirSync(migrations)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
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
    ["MRK", "DEV", "TOOLS"],
  );
  assert.deepEqual(Object.keys(state.users[0]).sort(), [
    "active",
    "admin",
    "displayName",
    "id",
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
    paymentTerms: "7 dni",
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

test("standard and custom terms survive edits", async (t) => {
  const boss = await signIn(setup(t));
  const { id } = await send(boss, "client", {
    name: "Alfa",
    paymentTerms: "  ",
  });
  const term = async () =>
    (await read(boss)).clients.find((x) => x.id === id).paymentTerms;
  assert.equal(await term(), "14 dni");
  await send(boss, "client", { id, name: "Alfa", paymentTerms: "30 dni" });
  await send(boss, "client", { id, name: "Alfa 2" });
  assert.equal(await term(), "30 dni");
  await send(boss, "client", { id, name: "Alfa 2", paymentTerms: "" });
  assert.equal(await term(), "14 dni");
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
