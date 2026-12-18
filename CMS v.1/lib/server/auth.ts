import { timingSafeEqual } from "node:crypto";
import {
  type Account,
  type Fields,
  CmsError,
  encode,
  hash,
  hex,
  id,
  requireAdmin,
  str,
} from "./common";

type PrivateAccount = Account & { password_hash: string };
const SESSION_SECONDS = 12 * 60 * 60;
const INVALID = "Nieprawidłowy login lub hasło.";
const HEX_HASH = /^[a-f0-9]{32}\.[a-f0-9]{64}$/;
const fromHex = (value: string) =>
  Uint8Array.from(value.match(/../g)!, (n) => parseInt(n, 16));

function username(value: unknown) {
  const name = str(value, 32, "Login").toLowerCase();
  if (!/^[\p{L}\d._-]{2,32}$/u.test(name)) {
    throw new CmsError(
      "Login powinien mieć 2–32 znaki. Użyj liter, cyfr, kropki, myślnika lub podkreślenia.",
    );
  }
  return name;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw",
    encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: 100_000,
    },
    material,
    256,
  );
  return new Uint8Array(bits);
}

async function passwordHash(value: unknown) {
  if (
    typeof value !== "string" ||
    value.trim().length < 8 ||
    value.length > 128
  ) {
    throw new CmsError("Hasło musi mieć od 8 do 128 znaków.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return hex(salt) + "." + hex(await derive(value, salt));
}

async function verify(value: unknown, stored: string) {
  if (typeof value !== "string" || value.length > 128 || !HEX_HASH.test(stored))
    return false;
  const [salt, digest] = stored.split(".");
  return timingSafeEqual(await derive(value, fromHex(salt)), fromHex(digest));
}

// Atomic counters also cover concurrent attempts. Never trust client-provided X-Forwarded-For.
async function throttle(db: D1Database, request: Request, login: string) {
  const now = Date.now();
  const ip = request.headers.get("cf-connecting-ip") || "shared";
  const keys = await Promise.all(
    ["ip:" + ip, "account:" + login, "pair:" + ip + ":" + login].map(hash),
  );
  const results = await db.batch<{ count: number }>([
    db.prepare("DELETE FROM cms_attempts WHERE expires <= ?").bind(now),
    ...keys.map((key) =>
      db
        .prepare(
          "INSERT INTO cms_attempts (key,count,expires) VALUES (?,1,?) " +
            "ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count",
        )
        .bind(key, now + 10 * 60_000),
    ),
  ]);
  if (
    results[1].results[0].count > 120 ||
    results[2].results[0].count > 40 ||
    results[3].results[0].count > 10
  ) {
    throw new CmsError(
      "Zbyt wiele prób logowania. Spróbuj ponownie za 10 minut.",
      429,
    );
  }
  return db
    .prepare("DELETE FROM cms_attempts WHERE key IN (?,?)")
    .bind(keys[1], keys[2]);
}

function secure(request: Request) {
  const url = new URL(request.url);
  return !(
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  );
}

function cookieName(request: Request) {
  return secure(request) ? "__Host-creanso" : "creanso-local";
}

function cookie(request: Request, token = "") {
  return (
    cookieName(request) +
    "=" +
    token +
    "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
    (token ? SESSION_SECONDS : 0) +
    (secure(request) ? "; Secure" : "")
  );
}

async function sessionDigest(request: Request) {
  const prefix = cookieName(request) + "=";
  const token = request.headers
    .get("cookie")
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix))
    ?.slice(prefix.length);
  return token && /^[a-f0-9]{64}$/.test(token) ? hash(token) : null;
}

export async function account(db: D1Database, request: Request) {
  const digest = await sessionDigest(request);
  if (!digest) return null;
  return db
    .prepare(
      "SELECT u.id,u.username,u.display_name AS displayName,u.admin,u.office_manager AS officeManager,u.active FROM cms_sessions s JOIN cms_users u ON u.id=s.user_id " +
        "WHERE s.digest=? AND s.expires>? AND u.active=1",
    )
    .bind(digest, Date.now())
    .first<Account>();
}

export async function logout(db: D1Database, request: Request) {
  const digest = await sessionDigest(request);
  if (digest)
    await db
      .prepare("DELETE FROM cms_sessions WHERE digest=?")
      .bind(digest)
      .run();
  return cookie(request);
}

async function issueSession(
  db: D1Database,
  request: Request,
  login: string,
  expectedHash: string,
  before: D1PreparedStatement[],
) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const old = await sessionDigest(request);
  const now = Date.now();
  const result = await db.batch([
    ...before,
    db
      .prepare("DELETE FROM cms_sessions WHERE expires<=? OR digest=?")
      .bind(now, old),
    db
      .prepare(
        "INSERT INTO cms_sessions (digest,user_id,expires) " +
          "SELECT ?,id,? FROM cms_users WHERE username=? AND password_hash=? AND active=1",
      )
      .bind(
        await hash(token),
        now + SESSION_SECONDS * 1000,
        login,
        expectedHash,
      ),
  ]);
  if (!result[result.length - 1].meta.changes) throw new CmsError(INVALID, 401);
  return cookie(request, token);
}

export async function login(
  db: D1Database,
  request: Request,
  body: Fields,
  initialHash?: string,
) {
  const name = username(body.username);
  const reset = await throttle(db, request, name);
  const existing = await db
    .prepare("SELECT * FROM cms_users WHERE username=?")
    .bind(name)
    .first<PrivateAccount>();
  const bootstrap = name === "boss" && !existing;
  if (bootstrap && (!initialHash || !HEX_HASH.test(initialHash))) {
    throw new CmsError("Konto administratora nie jest skonfigurowane.", 503);
  }

  // The initial secret only works before the first login. Unknown users incur the same hash cost.
  const stored =
    existing?.password_hash ??
    initialHash ??
    "0".repeat(32) + "." + "0".repeat(64);
  if (
    !(await verify(body.password, stored)) ||
    (!bootstrap && !existing?.active)
  ) {
    throw new CmsError(INVALID, 401);
  }
  const before = [reset];
  if (bootstrap) {
    before.push(
      db
        .prepare(
          "INSERT OR IGNORE INTO cms_users (username,password_hash,admin) VALUES ('boss',?,1)",
        )
        .bind(stored),
      db.prepare(
        "INSERT OR IGNORE INTO cms_categories (code,name,color) VALUES " +
          "('MRK','Marketing','#345BFF'),('DEV','Development','#8854E6'),('TOOLS','Narzędzia AI','#13B7A2')," +
          "('OFFICE','Biuro','#64748B')",
      ),
    );
  }
  return issueSession(db, request, name, stored, before);
}

export async function changePassword(
  db: D1Database,
  request: Request,
  actor: Account,
  body: Fields,
) {
  const reset = await throttle(db, request, actor.username);
  const old = await db
    .prepare("SELECT password_hash FROM cms_users WHERE id=? AND active=1")
    .bind(actor.id)
    .first<string>("password_hash");
  if (!old || !(await verify(body.currentPassword, old)))
    throw new CmsError("Obecne hasło jest nieprawidłowe.");
  const stored = await passwordHash(body.password);
  return issueSession(db, request, actor.username, stored, [
    reset,
    db
      .prepare(
        "UPDATE cms_users SET password_hash=? WHERE id=? AND password_hash=? AND active=1",
      )
      .bind(stored, actor.id, old),
    db.prepare("DELETE FROM cms_sessions WHERE user_id=?").bind(actor.id),
  ]);
}

export async function manageUser(db: D1Database, actor: Account, body: Fields) {
  requireAdmin(actor);
  // Older clients sent only officeManager and must never overwrite an admin role.
  const legacy = body.officeManager;
  const role = body.role;
  if (
    (legacy !== undefined &&
      (typeof legacy !== "boolean" || role !== undefined)) ||
    (role !== undefined &&
      role !== "user" &&
      role !== "office" &&
      role !== "admin")
  )
    throw new CmsError("Nieprawidłowa rola konta.");
  const requested =
    role ?? (legacy === undefined ? undefined : legacy ? "office" : "user");
  const authorized =
    "EXISTS (SELECT 1 FROM cms_users WHERE id=? AND active=1 AND admin=1)";
  if (body.action === "user") {
    const displayName = str(body.username, 32, "Login");
    const result = await db
      .prepare(
        "INSERT INTO cms_users (username,display_name,password_hash,admin,office_manager) " +
          "SELECT ?,?,?,?,? WHERE " +
          authorized,
      )
      .bind(
        username(displayName),
        displayName,
        await passwordHash(body.password),
        Number(requested === "admin"),
        Number(requested === "office"),
        actor.id,
      )
      .run();
    if (!result.meta.changes)
      throw new CmsError("Brak uprawnień administratora.", 403);
    return;
  }
  const target = id(body.id);
  if (body.action === "userSpelling") {
    const displayName = str(body.displayName, 32, "Nazwa użytkownika");
    const current = await db
      .prepare(
        "SELECT username,admin,office_manager AS officeManager,active FROM cms_users WHERE id=?",
      )
      .bind(target)
      .first<
        Pick<Account, "username" | "admin" | "officeManager" | "active">
      >();
    if (!current) throw new CmsError("Nie znaleziono konta.", 404);
    if (username(displayName) !== current.username)
      throw new CmsError(
        "Możesz zmienić tylko wielkość liter w nazwie użytkownika.",
      );
    const before = current.admin
      ? "admin"
      : current.officeManager
        ? "office"
        : "user";
    const next = requested ?? before;
    const stale = new CmsError(
      "Rola lub stan konta zmieniły się. Odśwież stronę.",
      409,
    );
    if (
      (body.previousRole !== undefined && body.previousRole !== before) ||
      (current.admin && legacy !== undefined)
    )
      throw stale;
    if (next !== before && (target === actor.id || current.username === "boss"))
      throw new CmsError(
        "Nie można zmienić własnej roli ani roli konta głównego.",
        403,
      );
    if (next === "admin" && !current.active)
      throw new CmsError("Najpierw włącz konto użytkownika.");
    const admin = Number(next === "admin");
    const update = db
      .prepare(
        "UPDATE cms_users SET display_name=?,admin=?,office_manager=? " +
          "WHERE id=? AND admin=? AND office_manager=? AND active=? AND " +
          authorized,
      )
      .bind(
        displayName,
        admin,
        Number(next === "office"),
        target,
        current.admin,
        current.officeManager,
        current.active,
        actor.id,
      );
    // End all target sessions in the same transaction when admin access changes.
    const writes = [update];
    if (admin !== current.admin)
      writes.push(
        db
          .prepare("DELETE FROM cms_sessions WHERE user_id=? AND changes()=1")
          .bind(target),
      );
    const [result] = await db.batch(writes);
    if (!result.meta.changes) throw stale;
    return;
  }
  if (target === actor.id)
    throw new CmsError("Nie można wyłączyć własnego konta.");
  const [result] = await db.batch([
    db
      .prepare(
        "UPDATE cms_users SET active=1-active WHERE id=? AND admin=0 AND " +
          authorized,
      )
      .bind(target, actor.id),
    db
      .prepare(
        "DELETE FROM cms_sessions WHERE user_id=? AND user_id IN (SELECT id FROM cms_users WHERE active=0)",
      )
      .bind(target),
  ]);
  if (!result.meta.changes)
    throw new CmsError(
      "Nie można przełączyć dostępu. Sprawdź konto i jego rolę.",
      404,
    );
}
