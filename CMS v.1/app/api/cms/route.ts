import { env } from "cloudflare:workers";
import {
  account,
  changePassword,
  login,
  logout,
  manageUser,
} from "@/lib/server/auth";
import { CmsError, fields } from "@/lib/server/common";
import { initialImport } from "@/lib/server/import";
import { mutate, summary } from "@/lib/server/store";
import { ensureTaskData } from "@/lib/server/task-codes";

export const dynamic = "force-dynamic";

function database() {
  if (!env.DB) throw new CmsError("Baza danych jest niedostępna.", 503);
  return env.DB;
}

function json(data: unknown, status = 200, cookie?: string) {
  const headers = new Headers({
    "Cache-Control": "private, no-store, max-age=0",
    Vary: "Cookie",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
  });
  if (cookie) headers.set("Set-Cookie", cookie);
  return Response.json(data, { status, headers });
}

function failure(error: unknown) {
  if (error instanceof CmsError)
    return json({ error: error.message }, error.status);
  const message = String(error);
  if (/UNIQUE constraint/i.test(message)) {
    return json({ error: "Taka nazwa, login lub kod już istnieje." }, 409);
  }
  if (/FOREIGN KEY constraint/i.test(message)) {
    return json({ error: "Wybierz istniejącego klienta i kategorię." }, 400);
  }
  return json(
    { error: "Nie udało się wykonać operacji. Spróbuj ponownie." },
    500,
  );
}

async function parseRequest(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    throw new CmsError("Niedozwolone źródło żądania.", 403);
  }
  const type = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (type !== "application/json" || !request.body)
    throw new CmsError("Wymagany jest format JSON.", 415);

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let input = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 128 * 1024) {
      await reader.cancel();
      throw new CmsError("Zbyt dużo danych w jednym żądaniu.", 413);
    }
    input += decoder.decode(value, { stream: true });
  }
  try {
    return fields(JSON.parse(input + decoder.decode()));
  } catch {
    throw new CmsError("Nieprawidłowy format danych.");
  }
}

export async function GET(request: Request) {
  try {
    const db = database();
    const actor = await account(db, request);
    if (actor) await ensureTaskData(db);
    return json(actor ? await summary(db, actor) : { user: null });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseRequest(request);
    const db = database();
    if (body.action === "login") {
      const initialHash = (env as Cloudflare.Env & { BOSS_HASH?: string })
        .BOSS_HASH;
      return json(
        { ok: true },
        200,
        await login(db, request, body, initialHash),
      );
    }
    if (body.action === "logout")
      return json({ ok: true }, 200, await logout(db, request));

    const actor = await account(db, request);
    if (!actor) throw new CmsError("Zaloguj się ponownie.", 401);
    if (body.action === "entry" || body.action === "client")
      await ensureTaskData(db);
    switch (body.action) {
      case "password":
        return json(
          { ok: true },
          200,
          await changePassword(db, request, actor, body),
        );
      case "user":
      case "userSpelling":
      case "toggleUser":
        await manageUser(db, actor, body);
        break;
      case "import":
        await initialImport(db, actor, body);
        break;
      default:
        return json({ ok: true, id: await mutate(db, actor, body) });
    }
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
