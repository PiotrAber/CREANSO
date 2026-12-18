"use client";
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  ChevronDown,
  Plus,
  LogOut,
  KeyRound,
  CheckCircle2,
} from "lucide-react";
import { Brand, Password, RangeChooser } from "./controls";
import { Notes } from "./notes";
import { Costs } from "./costs";
import { Editor } from "./forms";
import { Directory, Entries, Profile, Reports, Settings } from "./tables";
import { Overview } from "./overview";
import { monthRange, type Modal, type Period } from "@/lib/format";
import type { Data } from "@/lib/types";
import { report } from "@/lib/reports";

const pages = {
  pulpit: "Pulpit",
  klienci: "Klienci",
  zadania: "Zadania",
  koszty: "Koszty",
  raporty: "Raporty",
  ustawienia: "Ustawienia",
};
const reason = (e: unknown) =>
  e instanceof Error ? e.message : "Brak połączenia z serwerem.";
class Expired extends Error {}
type Session = Data | { user: null };
type Mutation = { ok: true; id?: number };
async function api(): Promise<Session>;
async function api(payload: Record<string, unknown>): Promise<Mutation>;
async function api(
  payload?: Record<string, unknown>,
): Promise<Session | Mutation> {
  let res: Response;
  try {
    res = await fetch("/api/cms", {
      method: payload ? "POST" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: payload ? { "Content-Type": "application/json" } : {},
      body: payload ? JSON.stringify(payload) : undefined,
    });
  } catch {
    throw new Error("Nie udało się połączyć z serwerem. Sprawdź połączenie.");
  }
  const result = (await res.json().catch(() => null)) as
    | ((Session | Mutation) & { error?: string })
    | null;
  if (res.status === 401 && payload?.action !== "login")
    throw new Expired("Sesja wygasła. Zaloguj się ponownie.");
  if (!res.ok || !result)
    throw new Error(result?.error || "Serwer nie odpowiada. Spróbuj ponownie.");
  return result;
}
function OfficePhoto() {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = frame.current!;
    const img = host.querySelector("img")!;
    const canvas = host.querySelector("canvas")!;
    const motion = matchMedia(
      "(min-width: 761px) and (prefers-reduced-motion: no-preference)",
    );
    let generation = 0;
    let dispose: (() => void) | undefined;
    function update() {
      const id = ++generation;
      dispose?.();
      dispose = undefined;
      if (!motion.matches || document.hidden) return;
      Promise.all([img.decode(), import("./office-motion")])
        .then(([, module]) => {
          if (id === generation) dispose = module.animateOffice(canvas, img);
        })
        .catch(() => {
          /* The photograph remains visible without WebGL. */
        });
    }
    update();
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      ++generation;
      dispose?.();
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return (
    <div ref={frame} className="office-photo" aria-hidden="true">
      {/* The shader shares this exact texture with the static fallback. */}
      <picture>
        <source
          media="(min-width:761px)"
          srcSet="/ai-praca-biurowa-zadania-v72.jpg"
        />
        <img src="/favicon.svg" alt="" width="1152" height="864" />
      </picture>
      <canvas />
    </div>
  );
}
function Login({
  reload,
  message,
}: {
  reload: () => Promise<boolean>;
  message: string;
}) {
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    warn("");
    wait(true);
    try {
      const payload = Object.fromEntries(
        new FormData(e.currentTarget).entries(),
      );
      await api({ action: "login", ...payload });
      if (!(await reload()))
        throw new Error(
          "Nie udało się otworzyć sesji. Sprawdź obsługę plików cookie.",
        );
    } catch (e) {
      warn(reason(e));
      wait(false);
    }
  }
  return (
    <main className="signin">
      <div className="login-frame">
        <section className="login-box">
          <div className="login-title">
            <Brand />
            <span>CMS</span>
          </div>
          <h1>
            Zaloguj <span className="spectrum">się</span>
          </h1>
          <form onSubmit={submit}>
            <label>
              Login
              <input
                required
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={32}
              />
            </label>
            <Password />
            {(error || message) && <p role="alert">{error || message}</p>}
            <button className="primary" disabled={busy}>
              {busy ? "Logowanie…" : "Zaloguj się"}
            </button>
          </form>
        </section>
        <OfficePhoto />
      </div>
    </main>
  );
}

function Workspace({
  data,
  reload,
  signOut,
  expire,
}: {
  data: Data;
  reload: () => Promise<boolean>;
  signOut: () => Promise<void>;
  expire: () => void;
}) {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  const [period, setPeriod] = useState<Period>(() => monthRange(2027, 1, 12));
  const [modal, show] = useState<Exclude<Modal, { type: "notes" }> | null>(
    null,
  );
  const [expense, editCost] = useState<Extract<
    Modal,
    { type: "cost" | "deleteCost" }
  > | null>(null);
  const [noteId, thread] = useState<number | null>(null);
  function open(next: Modal | null) {
    if (next?.type === "cost" || next?.type === "deleteCost")
      return editCost(next);
    editCost(null);
    if (next?.type === "notes") thread(next.item.id);
    else {
      thread(null);
      show(next);
    }
  }
  async function saveNote(payload: Record<string, unknown>) {
    try {
      await api(payload);
    } catch (e) {
      if (e instanceof Expired) expire();
      else await reload().catch(() => {});
      throw e;
    }
    try {
      if (!(await reload())) expire();
    } catch {
      throw new Error("Zapisano notatkę. Odśwież stronę, aby wczytać zmiany.");
    }
  }
  const [menu, toggle] = useState(false);
  const [message, tell] = useState("");
  const [error, warn] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [path, key] = hash.split("/");
  const slug = path === "tematy" ? "zadania" : path;
  const page = Object.hasOwn(pages, slug)
    ? (slug as keyof typeof pages)
    : "pulpit";
  const companyCosts = page === "koszty" && key === "firma";
  const client =
    page === "klienci" || page === "raporty"
      ? data.clients.find((c) => c.id === Number(key))
      : undefined;
  const detail = page === "klienci" ? client : undefined;
  const r = report(data, period);
  function notify(s: string) {
    clearTimeout(timer.current);
    tell(s);
    timer.current = setTimeout(() => tell(""), 3300);
  }
  useEffect(() => {
    function navigate() {
      setHash(location.hash.slice(1));
      toggle(false);
      open(null);
      window.scrollTo(0, 0);
    }
    function outside(e: MouseEvent) {
      if (!panel.current?.contains(e.target as Node)) toggle(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") toggle(false);
    }
    window.addEventListener("hashchange", navigate);
    document.addEventListener("click", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("hashchange", navigate);
      document.removeEventListener("click", outside);
      document.removeEventListener("keydown", escape);
      clearTimeout(timer.current);
    };
  }, []);
  async function save(payload: Record<string, unknown>, msg: string) {
    let result;
    try {
      result = await api(payload);
    } catch (e) {
      if (e instanceof Expired) expire();
      throw e;
    }
    if (expense) editCost(null);
    else open(null);
    warn("");
    try {
      if (!(await reload())) {
        expire();
        return;
      }
      if (payload.action === "deleteClient")
        location.hash = detail?.archivedAt ? "klienci/archiwum" : "klienci";
      if (payload.action === "client" && !payload.id)
        location.hash = "klienci/" + result.id;
      if (
        !payload.monthly &&
        !payload.entryId &&
        typeof payload.date === "string" &&
        (payload.date < period.from || payload.date > period.to)
      ) {
        setPeriod(
          monthRange(+payload.date.slice(0, 4), +payload.date.slice(5, 7)),
        );
        msg += " · Zmieniono widok na miesiąc wpisu";
      }
      notify(msg);
    } catch {
      warn("Zapisano dane. Odśwież stronę, aby wczytać zmiany.");
    }
  }
  return (
    <>
      <header className="header">
        <div className="wrap">
          <a href="#pulpit" aria-label="Creanso – pulpit">
            <Brand />
          </a>
          <nav>
            {Object.entries(pages).map(([id, title]) => (
              <a
                href={
                  id === "koszty" && data.user.officeManager
                    ? "#koszty/firma"
                    : "#" + id
                }
                key={id}
                aria-current={page === id ? "page" : undefined}
              >
                {title}
              </a>
            ))}
          </nav>
          <div className="account" ref={panel}>
            <button
              className="bare"
              aria-expanded={menu}
              onClick={() => toggle(!menu)}
            >
              <span className="avatar">
                {Array.from(data.user.displayName)[0].toLocaleUpperCase(
                  "pl-PL",
                )}
              </span>
              <span title={data.user.displayName}>{data.user.displayName}</span>
              <ChevronDown size={18} />
            </button>
            {menu && (
              <div className="menu">
                <button
                  onClick={() => {
                    toggle(false);
                    open({ type: "password" });
                  }}
                >
                  <KeyRound />
                  Zmień hasło
                </button>
                <button
                  onClick={() => {
                    toggle(false);
                    signOut().catch((e) => warn(reason(e)));
                  }}
                >
                  <LogOut />
                  Wyloguj się
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="wrap workspace" key={hash}>
        {error && <p role="alert">{error}</p>}
        {detail && (
          <a
            href={detail.archivedAt ? "#klienci/archiwum" : "#klienci"}
            className="back"
          >
            <ArrowLeft size={16} />
            {detail.archivedAt ? "Archiwum klientów" : "Aktywni klienci"}
          </a>
        )}
        <div className="title-row">
          <h1>{detail?.name || pages[page]}</h1>
          <div className="tools">
            <RangeChooser value={period} set={setPeriod} />
            {page === "koszty" &&
              (data.user.admin || data.user.officeManager) && (
                <button
                  className="primary"
                  onClick={() =>
                    open({
                      type: "cost",
                      company: companyCosts || data.user.officeManager,
                    })
                  }
                >
                  <Plus />
                  Dodaj koszt
                </button>
              )}
            {page !== "koszty" &&
              page !== "raporty" &&
              page !== "ustawienia" &&
              !detail?.archivedAt &&
              key !== "archiwum" && (
                <button
                  className="primary"
                  onClick={() => open({ type: "entry", clientId: detail?.id })}
                >
                  <Plus />
                  Dodaj zadanie
                </button>
              )}
          </div>
        </div>
        {page === "pulpit" && (
          <>
            <Overview r={r} />
            <Directory data={data} period={period} r={r} open={open} home />
          </>
        )}
        {page === "klienci" &&
          (detail ? (
            <Profile data={data} client={detail} open={open} period={period} />
          ) : (
            <Directory
              data={data}
              period={period}
              r={r}
              open={open}
              archive={key === "archiwum"}
            />
          ))}
        {page === "zadania" && (
          <Entries data={data} open={open} period={period} />
        )}
        {page === "koszty" && (
          <Costs
            data={data}
            open={open}
            period={period}
            company={companyCosts}
          />
        )}
        {page === "raporty" && (
          <Reports
            key={client?.id || 0}
            data={data}
            period={period}
            clientId={client?.id}
          />
        )}
        {page === "ustawienia" && <Settings data={data} open={open} />}
      </main>
      <footer className="version">v. 261217 2000</footer>
      {message && (
        <div role="status" className="toast">
          <CheckCircle2 />
          {message}
        </div>
      )}
      {noteId !== null && (
        <Notes
          entryId={noteId}
          data={data}
          close={() => thread(null)}
          save={saveNote}
        />
      )}
      {expense && (
        <Editor
          key={expense.type}
          m={expense}
          open={open}
          close={() => editCost(null)}
          data={data}
          period={period}
          save={save}
        />
      )}
      {modal && (
        <Editor
          key={modal.type}
          m={modal}
          open={open}
          close={() => open(null)}
          data={data}
          period={period}
          save={save}
        />
      )}
    </>
  );
}
export default function Home() {
  const [data, set] = useState<Data | null>();
  const [message, warn] = useState("");
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const id = ++generation.current;
    const d = await api();
    if (id === generation.current) {
      set(d.user ? d : null);
      warn("");
    }
    return !!d.user;
  }, []);
  const expire = () => {
    generation.current++;
    set(null);
    warn("Sesja wygasła. Zaloguj się ponownie.");
  };
  const logged = !!data;
  useEffect(() => {
    reload().catch((e) => {
      set(null);
      warn(reason(e));
    });
  }, [reload]);
  useEffect(() => {
    if (!logged) return;
    const sync = () => {
      if (!document.hidden)
        reload().catch(() =>
          warn("Brak połączenia. Wyświetlone dane mogą być nieaktualne."),
        );
    };
    const interval = setInterval(sync, 60000);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("focus", sync);
      clearInterval(interval);
    };
  }, [logged, reload]);
  async function signOut() {
    await api({ action: "logout" });
    generation.current++;
    set(null);
    warn("");
    history.replaceState(null, "", location.pathname);
  }
  if (data === undefined)
    return (
      <main className="signin">
        <Brand />
      </main>
    );
  if (!data) return <Login reload={reload} message={message} />;
  return (
    <>
      {message && <p role="alert">{message}</p>}
      <Workspace
        key={data.user.id}
        data={data}
        reload={reload}
        signOut={signOut}
        expire={expire}
      />
    </>
  );
}
