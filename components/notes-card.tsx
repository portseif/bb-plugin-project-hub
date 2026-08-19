import { useCallback, useState } from "react";
import { useRealtime, useRpc } from "@bb/plugin-sdk/app";
import { toast } from "sonner";
import type { rpcContract } from "../server";
import { formatRelativeTime, useAsyncData } from "../hooks/useAsyncData";
import { Section, SectionAction } from "./section";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

const MAX_NOTE_LENGTH = 20_000;

export function ProjectNotes({ projectId }: { projectId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isComposing, setIsComposing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const { data, error, isLoading, reload } = useAsyncData(
    () => rpc.call("notes", { projectId }),
    [projectId],
  );

  // Notes also change from `bb project-hub note "…"`, so refetch on the
  // backend's signal rather than assuming this panel is the only writer.
  useRealtime(
    "notes-changed",
    useCallback(
      (payload: unknown) => {
        const signal = payload as { projectId?: string } | null;
        if (signal?.projectId === projectId) reload();
      },
      [projectId, reload],
    ),
  );

  const body = draft.trim();

  function resetDraft() {
    setDraft("");
    setEditingId(null);
    setIsComposing(false);
  }

  async function save() {
    if (body.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      await rpc.call("saveNote", { projectId, id: editingId, body });
      resetDraft();
      reload();
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Could not save the note.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function remove(id: string) {
    try {
      await rpc.call("deleteNote", { projectId, id });
      if (editingId === id) resetDraft();
      reload();
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Could not delete the note.",
      );
    }
  }

  const notes = data?.notes ?? [];

  return (
    <Section
      title="Project Notes"
      action={
        isComposing ? undefined : (
          <SectionAction onClick={() => setIsComposing(true)}>
            Add
          </SectionAction>
        )
      }
    >
      {isComposing && (
        <div className="mb-3 space-y-2">
          <textarea
            autoFocus
            value={draft}
            maxLength={MAX_NOTE_LENGTH}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") resetDraft();
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void save();
              }
            }}
            rows={3}
            placeholder="Note something about this project…"
            className="w-full resize-y rounded-md border border-border bg-background px-2.5 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              disabled={body.length === 0 || isSaving}
              onClick={() => void save()}
            >
              {editingId === null ? "Add note" : "Save"}
            </Button>
            <Button size="sm" variant="ghost" onClick={resetDraft}>
              Cancel
            </Button>
            <span className="ml-auto text-xs text-muted-foreground">⌘↵</span>
          </div>
        </div>
      )}

      {isLoading && data === null && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}
      {error !== null && <p className="text-sm text-destructive">{error}</p>}
      {data !== null && notes.length === 0 && !isComposing && (
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      )}

      <ul className="space-y-2">
        {notes.map((note) => (
          <li key={note.id} className="group">
            <p className="whitespace-pre-wrap text-sm">{note.body}</p>
            <div className="mt-0.5 flex items-center gap-1">
              <span className="text-xs text-muted-foreground">
                {formatRelativeTime(note.updatedAt)}
              </span>
              <button
                type="button"
                aria-label="Edit note"
                className="ml-auto rounded p-1 text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none group-hover:opacity-100"
                onClick={() => {
                  setEditingId(note.id);
                  setDraft(note.body);
                  setIsComposing(true);
                }}
              >
                <Icon name="Edit" className="size-3.5" aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Delete note"
                className="rounded p-1 text-muted-foreground opacity-0 hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none group-hover:opacity-100"
                onClick={() => void remove(note.id)}
              >
                <Icon name="Trash2" className="size-3.5" aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
