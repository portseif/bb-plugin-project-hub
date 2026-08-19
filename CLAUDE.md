# CLAUDE.md

Guidance for Claude Code (claude.ai/code) when working in this repository.

## Project Overview

**Project Hub** is a BB plugin that adds one project-scoped overview tab to the
thread side panel: workspace folder, repo changes, latest commit, runnable project
actions, project docs, and durable per-project notes.

- Plugin id: `project-hub` — manifest name "Project Hub", icon `FolderGit`
- `engines.bb`: `>=0.35` · `engines.bbPluginSdk`: `^0.4.1`
- Installed from this path (`bb plugin install .`), not from git or npm
- Git repo on `main` with **no remote**, and the working tree is dirty: the card
  split (`repo-cards.tsx` → `project-summary.tsx` + `section.tsx`) and the whole
  Actions feature (`lib/scripts.ts`) are uncommitted. Check `git status` before
  assuming anything here is durable.

## Architecture

```
server.ts     backend entry — the entire rpc contract, settings, SQLite notes, bb project-hub CLI
app.tsx       frontend entry — one threadPanelAction slot ("hub", layout "flush")
components/
  hub-body.tsx        composes the cards for a resolved projectId
  project-summary.tsx folder / branch / repo-changes / latest-commit summary
  actions-card.tsx    manifest scripts, run in a BB terminal
  docs-card.tsx       ranked markdown docs + inline reader
  notes-card.tsx      create / edit / delete project notes
  section.tsx         edge-to-edge section shell
  ui/                 vendored shadcn source — yours to edit, never updates on its own
lib/
  docs.ts     pure doc selection + ranking (root > docs/ > other; README/CLAUDE/AGENTS first)
  notes.ts    all notes SQL + row→DTO mapping
  scripts.ts  pure manifest parsing: scripts, package manager from lockfile, port sniffing
hooks/useAsyncData.ts
skills/project-notes/SKILL.md   auto-imported into agent threads
```

Everything in `lib/` is deliberately free of the plugin API so it can be unit-tested
without a running BB. Keep `bb.*` calls in `server.ts`.

## Frontend slot

`app.tsx` registers a single `threadPanelAction` (`id: "hub"`). Panel tabs receive
only a `threadId`, so the first call is always `threadProject` to resolve the project
before anything else can load. `layout: "flush"` is intentional — the section dividers
run edge to edge, so this component owns its own padding and scrolling.

## Backend rules worth knowing

- **The personal project 404s.** `bb.sdk.projects.get` does not resolve BB's singleton
  personal project; `loadProject()` falls back to
  `projects.list({ includePersonal: true })`. Use `loadProject`, never `projects.get`
  directly, or the panel breaks for personal-project threads.
- **`"no-environment"` is a valid repo status**, not an error. It means the project
  has no thread whose environment can be inspected for a working tree yet. The three
  states are `available | unavailable | no-environment`.
- **`latestBranchCommit` is null when the branch is level with its merge base.** That
  does *not* mean the repo has no commits — do not render it that way.
- **Commands never cross the wire inbound.** `runScript` takes a script *name* plus
  its source manifest; the server re-resolves the actual command from the manifest
  and opens a BB terminal. Keep it that way.
- **Caps are reported, not hidden.** `MTIME_SCAN_LIMIT` (24) bounds how many docs get
  a timestamp, because no listing API returns mtimes and each one costs a
  `files.read`; the shortfall comes back as `unscannedCount`. Same idea for
  `MAX_CHANGED_FILES` (100) → `filesTruncated`, and `WORKSPACE_FILE_SCAN_LIMIT` (2000).
- Note mutations publish the `notes-changed` realtime channel with the projectId.

## Storage

`lib/notes.ts` exports `NOTE_MIGRATIONS`, an **append-only** array where the statement
index *is* the migration id. Never reorder or edit a shipped statement; only push new
ones onto the end. Live data: `~/.bb/plugins/project-hub/data.db`.

Notes are project-scoped and outlive any single thread — that is the point of them,
and what the bundled `project-notes` skill tells agents.

## CLI

```sh
bb project-hub overview [--project <proj_id>]        # folder, branch, changes, latest commit
bb project-hub notes    [--project <proj_id>]
bb project-hub note "text" [--project <proj_id>]     # append a note
```

`--project` defaults to the project in CLI context; without either, the command exits 1.

## Settings

- `docLimit` (string, default `"40"`) — max docs listed
- `showUntracked` (boolean, default `true`) — include untracked files in repo changes

## Development

```sh
npm install                    # once, before any build
npx tsc --noEmit               # typecheck — currently clean
bb plugin build                # dist/server.js + app.js/app.css + *.meta.json
bb plugin reload project-hub   # after editing sources
bb plugin dev                  # watch + hot reload the frontend
bb plugin logs project-hub
```

React and the BB-shimmed packages (radix portal primitives, `sonner`, `vaul`) are
provided by the host at runtime and are never bundled.

`types/*.d.ts` are a vendored copy of the BB plugin API, mapped by `tsconfig.json`
paths. Refresh with `bb plugin types` (or `--check` in CI) after a BB upgrade;
`bb plugin build` and `bb plugin dev` refresh them for you.

`components.json` pins the BB component registry to a BB version tag
(`desktop-v0.35.1`). `npx shadcn add @bb/<name>` pulls version-matched components.
