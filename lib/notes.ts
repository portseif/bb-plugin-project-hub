// Project notes storage. Kept separate from server.ts so the SQL and the
// row-to-DTO mapping stay unit-testable without a plugin host.
import type BetterSqlite3 from "better-sqlite3";

export interface Note {
  id: string;
  projectId: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

interface NoteRow {
  id: string;
  project_id: string;
  body: string;
  created_at: number;
  updated_at: number;
}

// Append-only: never reorder or edit a shipped statement, only push new ones.
// The statement index IS the migration id.
export const NOTE_MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS notes (
     id TEXT PRIMARY KEY,
     project_id TEXT NOT NULL,
     body TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS notes_project_updated_idx
     ON notes (project_id, updated_at DESC)`,
];

function toNote(row: NoteRow): Note {
  return {
    id: row.id,
    projectId: row.project_id,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listNotes(
  database: BetterSqlite3.Database,
  projectId: string,
): Note[] {
  const rows = database
    .prepare(
      `SELECT id, project_id, body, created_at, updated_at
         FROM notes WHERE project_id = ? ORDER BY updated_at DESC`,
    )
    .all(projectId) as NoteRow[];
  return rows.map(toNote);
}

export function upsertNote(
  database: BetterSqlite3.Database,
  args: { id: string | null; projectId: string; body: string; now: number },
): Note {
  if (args.id === null) {
    const note: Note = {
      id: crypto.randomUUID(),
      projectId: args.projectId,
      body: args.body,
      createdAt: args.now,
      updatedAt: args.now,
    };
    database
      .prepare(
        `INSERT INTO notes (id, project_id, body, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
      )
      .run(note.id, note.projectId, note.body, note.createdAt, note.updatedAt);
    return note;
  }

  // Scoped by project so a stale id from another project cannot overwrite.
  const updated = database
    .prepare(
      `UPDATE notes SET body = ?, updated_at = ?
         WHERE id = ? AND project_id = ?`,
    )
    .run(args.body, args.now, args.id, args.projectId);
  if (updated.changes === 0) {
    throw new Error(`No note ${args.id} in project ${args.projectId}`);
  }

  const row = database
    .prepare(
      `SELECT id, project_id, body, created_at, updated_at
         FROM notes WHERE id = ?`,
    )
    .get(args.id) as NoteRow;
  return toNote(row);
}

export function deleteNote(
  database: BetterSqlite3.Database,
  args: { id: string; projectId: string },
): boolean {
  const result = database
    .prepare(`DELETE FROM notes WHERE id = ? AND project_id = ?`)
    .run(args.id, args.projectId);
  return result.changes > 0;
}
