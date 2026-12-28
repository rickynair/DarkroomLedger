"use client";
import { createContext, useContext, useEffect, useRef, useState, useTransition } from "react";
import { useToast } from "@/components/ui/Toast";
import type { SectionResult } from "../../bookings/actions";

type Page = { open: string | null; show: (id: string) => void; hide: () => void; touch: () => void; mayLeave: () => boolean };
const PageCtx = createContext<Page>({ open: null, show: () => {}, hide: () => {}, touch: () => {}, mayLeave: () => true });
type Editor = { cancel: () => void; saved: (note: string) => void };
const EditorCtx = createContext<Editor>({ cancel: () => {}, saved: () => {} });

/** Only one section of the job page is in edit mode at a time. */
export function Sections({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const dirty = useRef(false);
  const page: Page = {
    open,
    show: (id) => {
      if (open && dirty.current && !confirm("Discard the changes you haven't saved?")) return;
      dirty.current = false;
      setOpen(id);
    },
    hide: () => { dirty.current = false; setOpen(null); },
    touch: () => { dirty.current = true; },
    mayLeave: () => !dirty.current || confirm("Close without saving? What you typed will be lost."),
  };
  return <PageCtx value={page}>{children}</PageCtx>;
}

export function EditableSection({ id, title, heading: H = "h2", view, form }: { id: string; title: string; heading?: "h2" | "h3"; view: React.ReactNode; form: React.ReactNode }) {
  const page = useContext(PageCtx);
  const editing = page.open === id;
  const [note, setNote] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const back = useRef(false);

  // Focus moves into the form, and back to Edit after Save or Cancel.
  useEffect(() => {
    if (editing) body.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    else if (back.current) { back.current = false; button.current?.focus(); }
  }, [editing]);

  const editor: Editor = {
    cancel: () => { if (!page.mayLeave()) return; back.current = true; page.hide(); },
    saved: (n) => { back.current = true; setNote(n); page.hide(); },
  };

  return (
    <section className="card grid gap-3 min-w-0 content-start" aria-labelledby={`sec-${id}`} data-testid={`section-${id}`}>
      <div className="flex items-center justify-between gap-3 min-h-11">
        <H id={`sec-${id}`} className="text-base font-semibold">{title}</H>
        {!editing && (
          <button ref={button} type="button" className="btn btn-ghost min-w-11" aria-label={`Edit ${title}`} data-testid={`section-edit-${id}`}
            onClick={() => { setNote(""); page.show(id); }}>Edit</button>
        )}
      </div>
      {editing ? (
        <div ref={body} data-section-editing onInput={page.touch}
          // Buttons that change the fields (add or remove a day) fire no input event.
          onClick={(e) => { if ((e.target as HTMLElement).closest("[data-dirty]")) page.touch(); }}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); editor.cancel(); } }}>
          <EditorCtx value={editor}>{form}</EditorCtx>
        </div>
      ) : (
        <>
          {view}
          {note && <p role="status" className="text-ok text-sm" data-testid={`${id}-saved`}>{note}</p>}
        </>
      )}
    </section>
  );
}

/** Save / Cancel around one section's fields. `save` returns the server's answer. */
export function SectionForm({ id, save, children }: { id: string; save: (fd: FormData) => Promise<SectionResult>; children: React.ReactNode }) {
  const editor = useContext(EditorCtx);
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <form className="grid gap-3" noValidate data-testid={`form-${id}`}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError("");
        start(async () => {
          try {
            const r = await save(fd);
            if (r.error) return setError(r.error);
            if (r.cal === "failed") toast({ message: "Saved, but the calendar entry failed. Try updating it under Google Calendar.", tone: "bad" });
            editor.saved(r.cal === "updated" ? "Saved and calendar updated." : "Saved.");
          } catch {
            setError("Couldn't save. What you typed is still here; check your connection and try again.");
          }
        });
      }}>
      {children}
      {error && <p role="alert" className="text-badtext text-sm" data-testid={`${id}-error`}>{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn" disabled={pending} data-testid={`${id}-save`}>{pending ? "Saving…" : "Save"}</button>
        <button type="button" className="btn btn-ghost" onClick={editor.cancel} data-testid={`${id}-cancel`}>Cancel</button>
      </div>
    </form>
  );
}
