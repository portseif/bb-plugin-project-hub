import { useCallback, useState } from "react";
import { useRealtime, useRpc } from "@bb/plugin-sdk/app";
import { toast } from "sonner";
import type { rpcContract } from "../server";
import { formatRelativeTime, useAsyncData } from "../hooks/useAsyncData";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const MAX_NOTE_LENGTH = 20_000;

export function ProjectNotes({ projectId }: { projectId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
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

  async function save() {
    if (body.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      await rpc.call("saveNote", { projectId, id: editingId, body });
      setDraft("");
      setEditingId(null);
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
      if (editingId === id) {
        setEditingId(null);
        setDraft("");
      }
      reload();
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Could not delete the note.",
      );
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Project notes</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <textarea
          value={draft}
          maxLength={MAX_NOTE_LENGTH}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void save();
            }
          }}
          rows={3}
          placeholder={
            editingId === null
              ? "Note something about this project…"
              : "Editing an existing note…"
          }
          className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        <div className="flex items-center gap-2">
          <Button size="sm" disabled={body.length === 0 || isSaving} onClick={() => void save()}>
            {editingId === null ? "Add note" : "Save changes"}
          </Button>
          {editingId !== null && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditingId(null);
                setDraft("");
              }}
            >
              Cancel
            </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground">⌘↵</span>
        </div>

        {isLoading && data === null && (
          <p className="text-sm text-muted-foreground">Loading notes…</p>
        )}
        {error !== null && <p className="text-sm text-destructive">{error}</p>}

        {data !== null && data.notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notes yet.</p>
        ) : (
          <ul className="space-y-2">
            {(data?.notes ?? []).map((note) => (
              <li
                key={note.id}
                className="rounded-md border border-border px-3 py-2"
              >
                <p className="whitespace-pre-wrap text-sm">{note.body}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {formatRelativeTime(note.updatedAt)}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto h-6 px-2 text-xs"
                    onClick={() => {
                      setEditingId(note.id);
                      setDraft(note.body);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs text-destructive"
                    onClick={() => void remove(note.id)}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
