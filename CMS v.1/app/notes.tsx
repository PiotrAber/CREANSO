import { useState, type FormEvent } from "react";
import { Pencil, Trash2, Plus } from "lucide-react";
import type { Data, EntryNote } from "@/lib/types";
import { datePL } from "@/lib/format";
import { Popup } from "./controls";

const timestamp = new Intl.DateTimeFormat("pl-PL", {
  timeZone: "Europe/Warsaw",
  dateStyle: "short",
  timeStyle: "short",
});

export function Notes({
  data,
  entryId,
  close,
  save,
}: {
  data: Data;
  entryId: number;
  close: () => void;
  save: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const entry = data.entries.find((e) => e.id === entryId);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [editing, edit] = useState<EntryNote | null>(null);
  const [removing, remove] = useState<EntryNote | null>(null);
  const [draft, write] = useState("");
  const [revision, change] = useState("");
  const [message, tell] = useState("");
  async function commit(
    note: EntryNote | null,
    body: string,
    deleting = false,
  ) {
    if (busy) return;
    wait(true);
    warn("");
    tell("");
    try {
      await save({
        action: deleting ? "deleteEntryNote" : "entryNote",
        entryId,
        id: note?.id,
        version: note?.version,
        body,
      });
      if (!note) write("");
      edit(null);
      remove(null);
      change("");
      tell(
        deleting
          ? "Usunięto notatkę"
          : note
            ? "Zapisano zmiany"
            : "Dodano notatkę",
      );
    } catch (e) {
      warn(e instanceof Error ? e.message : "Nie udało się zapisać notatki.");
    } finally {
      wait(false);
    }
  }
  function formSubmit(e: FormEvent, n: EntryNote | null, text: string) {
    e.preventDefault();
    void commit(n, text);
  }
  function reset() {
    edit(null);
    remove(null);
    change("");
    warn("");
    tell("");
  }
  return (
    <Popup title="Notatki do zadania" busy={busy} wide close={close}>
      {!entry ? (
        <p className="empty">To zadanie zostało usunięte.</p>
      ) : (
        <div className="thread">
          <div className="thread-topic">
            <h3>
              {entry.taskCode} · {entry.title}
            </h3>
            <small>
              {data.clients.find((c) => c.id === entry.clientId)?.name} ·{" "}
              {datePL(entry.date)}
            </small>
          </div>
          {!editing && !removing && (
            <form onSubmit={(e) => formSubmit(e, null, draft)}>
              <label>
                Nowa notatka
                <textarea
                  name="note"
                  maxLength={5000}
                  rows={3}
                  value={draft}
                  required
                  placeholder="Wpisz ustalenia, postępy lub kolejne kroki…"
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <div className="note-actions">
                <small>Widoczna dla zespołu. Pomijana w raportach.</small>
                <button className="primary" disabled={busy || !draft.trim()}>
                  <Plus />
                  Dodaj notatkę
                </button>
              </div>
              {error && <p role="alert">{error}</p>}
            </form>
          )}
          {message && <p role="status">{message}</p>}
          {editing && !entry.notes.some((n) => n.id === editing.id) && (
            <div>
              <p role="alert">
                Ktoś usunął tę notatkę. Możesz skopiować swój tekst do nowej.
              </p>
              <textarea aria-label="Twoja wersja" readOnly value={revision} />
              <button onClick={reset}>Wróć</button>
            </div>
          )}
          {removing && !entry.notes.some((n) => n.id === removing.id) && (
            <button onClick={reset}>Notatka już usunięta. Wróć</button>
          )}
          {entry.notes.map((n) => (
            <article key={n.id}>
              <div className="note-actions">
                <div>
                  <b>{n.author}</b> <time>{timestamp.format(n.createdAt)}</time>
                  {n.updatedAt && (
                    <small>
                      Edytowano · {n.editor} · {timestamp.format(n.updatedAt)}
                    </small>
                  )}
                </div>
                {!editing && !removing && (
                  <div className="note-buttons">
                    <button
                      className="bare"
                      disabled={busy}
                      onClick={() => {
                        reset();
                        edit(n);
                        change(n.body);
                      }}
                    >
                      <Pencil />
                      Edytuj
                    </button>
                    {(data.user.admin || data.user.id === n.authorId) && (
                      <button
                        className="bare"
                        aria-label="Usuń notatkę"
                        title="Usuń notatkę"
                        disabled={busy}
                        onClick={() => {
                          reset();
                          remove(n);
                        }}
                      >
                        <Trash2 />
                      </button>
                    )}
                  </div>
                )}
              </div>
              {editing?.id === n.id ? (
                <form onSubmit={(e) => formSubmit(e, editing, revision)}>
                  <label>
                    Edytuj notatkę
                    <textarea
                      name="note"
                      required
                      maxLength={5000}
                      rows={5}
                      value={revision}
                      onChange={(e) => change(e.target.value)}
                    />
                  </label>
                  {error && <p role="alert">{error}</p>}
                  {editing.version !== n.version && (
                    <>
                      <small>Aktualna treść zapisana przez zespół</small>
                      <p className="note-body">{n.body}</p>
                    </>
                  )}
                  <div className="note-buttons">
                    <button type="button" disabled={busy} onClick={reset}>
                      Anuluj
                    </button>
                    <button
                      className="primary"
                      disabled={
                        busy ||
                        !revision.trim() ||
                        revision.trim() === editing.body ||
                        editing.version !== n.version
                      }
                    >
                      Zapisz zmiany
                    </button>
                  </div>
                </form>
              ) : (
                <p className="note-body">{n.body}</p>
              )}
              {removing?.id === n.id && (
                <>
                  <p>Usunąć tę notatkę?</p>
                  {error && <p role="alert">{error}</p>}
                  <div className="note-buttons">
                    <button disabled={busy} onClick={reset}>
                      Anuluj
                    </button>
                    <button
                      className="destructive"
                      disabled={busy}
                      onClick={() => commit(removing, "", true)}
                    >
                      Usuń notatkę
                    </button>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </Popup>
  );
}
