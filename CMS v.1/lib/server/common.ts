export type Fields = Record<string, unknown>;
export type Account = {
  id: number;
  username: string;
  displayName: string | null;
  admin: number;
  officeManager: number;
  active: number;
};

export class CmsError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export function requireAdmin(account: Account) {
  if (!account.admin)
    throw new CmsError("Ta operacja wymaga uprawnień administratora.", 403);
}

export function fields(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CmsError("Nieprawidłowy format danych.");
  }
  return value as Fields;
}

export function str(
  value: unknown,
  max: number,
  label: string,
  optional = false,
) {
  const clean =
    typeof value === "string" ? value.trim().normalize("NFC") : null;
  if (
    clean === null ||
    (!optional && !clean) ||
    clean.length > max ||
    clean.includes("\0")
  ) {
    throw new CmsError("Sprawdź pole „" + label + "” (do " + max + " znaków).");
  }
  return clean;
}

export function id(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new CmsError("Wybierz prawidłowy rekord.");
  }
  return value;
}

export function amount(value: unknown, free = false) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value > 999_999_999_99 ||
    (free ? value !== 0 : value <= 0)
  ) {
    throw new CmsError(
      free
        ? "Darmowe zadanie musi mieć kwotę 0 zł."
        : "Wpisz poprawną kwotę większą od zera.",
    );
  }
  return value;
}

export function date(value: unknown) {
  if (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    value >= "0001-01-01"
  ) {
    const parsed = new Date(value + "T00:00:00Z");
    if (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().startsWith(value)
    )
      return value;
  }
  throw new CmsError("Wpisz poprawną datę.");
}

export function categoryCode(value: unknown) {
  const code = str(value, 16, "Kod kategorii").toUpperCase();
  if (!/^[\p{L}\d_-]{1,16}$/u.test(code)) {
    throw new CmsError(
      "Kod może zawierać tylko litery, cyfry, myślnik i podkreślenie.",
    );
  }
  return code;
}

export function clientName(value: unknown) {
  const name = str(value, 160, "Nazwa klienta");
  return { name, nameKey: name.toLowerCase().replace(/\s+/g, " ") };
}

export async function changed(query: D1PreparedStatement) {
  if (!(await query.run()).meta.changes) {
    throw new CmsError(
      "Rekord już nie istnieje lub nie masz do niego dostępu.",
      404,
    );
  }
}

export const encode = (value: string) => new TextEncoder().encode(value);
export const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");

export async function hash(value: string) {
  return hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", encode(value))),
  );
}
