// bb-plugin-project-hub — backend entry.
//
// Serves one project-scoped overview: workspace folder, repo changes, latest
// commit, runnable project actions, project docs, and durable project notes.
import { defineRpcContract, type BbPluginApi } from "@bb/plugin-sdk";
import { z } from "zod";
import { isSafeRelativePath, selectProjectDocs } from "./lib/docs";
import {
  deleteNote,
  listNotes,
  NOTE_MIGRATIONS,
  upsertNote,
} from "./lib/notes";
import {
  collectProjectScripts,
  detectPackageManager,
  type ProjectScript,
} from "./lib/scripts";

const DEFAULT_DOC_LIMIT = 40;
const WORKSPACE_FILE_SCAN_LIMIT = 2000;
const MAX_CHANGED_FILES = 100;
const MAX_DOC_BYTES = 512 * 1024;
/**
 * No listing API returns mtimes, so a timestamp costs one `files.read` per
 * doc. Bounded here, and the shortfall is reported rather than hidden.
 */
const MTIME_SCAN_LIMIT = 24;
const TERMINAL_COLS = 120;
const TERMINAL_ROWS = 30;

const projectInput = z.object({ projectId: z.string().min(1) }).strict();

const changedFileSchema = z.object({
  path: z.string(),
  status: z.string(),
  insertions: z.number().nullable(),
  deletions: z.number().nullable(),
});

const commitSchema = z.object({
  sha: z.string(),
  shortSha: z.string(),
  subject: z.string(),
  authorName: z.string(),
  authoredAt: z.number(),
});

const overviewSchema = z.object({
  folder: z.object({
    projectName: z.string(),
    path: z.string().nullable(),
    hostId: z.string().nullable(),
    hostName: z.string().nullable(),
    gitRemoteUrl: z.string().nullable(),
    additionalSourceCount: z.number().int(),
  }),
  branch: z.object({
    currentBranch: z.string().nullable(),
    defaultBranch: z.string().nullable(),
    headSha: z.string().nullable(),
  }),
  repo: z.object({
    // "no-environment" is a real answer, not an error: the project has no
    // thread whose environment we can inspect for a working tree yet.
    status: z.enum(["available", "unavailable", "no-environment"]),
    message: z.string().nullable(),
    environmentId: z.string().nullable(),
    workingTreeState: z.string().nullable(),
    insertions: z.number().int(),
    deletions: z.number().int(),
    files: z.array(changedFileSchema),
    filesTruncated: z.boolean(),
    aheadCount: z.number().int().nullable(),
    behindCount: z.number().int().nullable(),
    mergeBaseBranch: z.string().nullable(),
    // The newest commit on this branch ahead of its merge base. Null when the
    // branch is level with the base — that is NOT "the repo has no commits".
    latestBranchCommit: commitSchema.nullable(),
  }),
});

const noteSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  body: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const rpcContract = defineRpcContract({
  // The thread side panel hands components a threadId and nothing else, so the
  // project has to be resolved from it before anything else can load.
  threadProject: {
    input: z.object({ threadId: z.string().min(1) }).strict(),
    output: z.object({ projectId: z.string().nullable() }),
  },
  overview: { input: projectInput, output: overviewSchema },
  scripts: {
    input: projectInput,
    output: z.object({
      packageManager: z.string(),
      message: z.string().nullable(),
      scripts: z.array(
        z.object({
          name: z.string(),
          command: z.string(),
          runCommand: z.string(),
          source: z.enum(["package.json", "composer.json"]),
          port: z.number().int().nullable(),
        }),
      ),
    }),
  },
  runScript: {
    // The client names a script; the server resolves what actually runs from
    // the manifest, so no command text ever crosses the wire inbound.
    input: z
      .object({
        projectId: z.string().min(1),
        threadId: z.string().min(1),
        name: z.string().min(1),
        source: z.enum(["package.json", "composer.json"]),
      })
      .strict(),
    output: z.object({
      terminalId: z.string().nullable(),
      runCommand: z.string().nullable(),
      message: z.string().nullable(),
    }),
  },
  docs: {
    input: projectInput,
    output: z.object({
      docs: z.array(
        z.object({
          path: z.string(),
          name: z.string(),
          modifiedAtMs: z.number().nullable(),
        }),
      ),
      truncated: z.boolean(),
      /** Docs beyond the mtime scan window, so the cap is never silent. */
      unscannedCount: z.number().int(),
      message: z.string().nullable(),
    }),
  },
  readDoc: {
    input: z
      .object({ projectId: z.string().min(1), path: z.string().min(1) })
      .strict(),
    output: z.object({
      path: z.string(),
      content: z.string().nullable(),
      message: z.string().nullable(),
    }),
  },
  notes: {
    input: projectInput,
    output: z.object({ notes: z.array(noteSchema) }),
  },
  saveNote: {
    input: z
      .object({
        projectId: z.string().min(1),
        id: z.string().min(1).nullable(),
        body: z.string().min(1).max(20_000),
      })
      .strict(),
    output: z.object({ note: noteSchema }),
  },
  deleteNote: {
    input: z
      .object({ projectId: z.string().min(1), id: z.string().min(1) })
      .strict(),
    output: z.object({ deleted: z.boolean() }),
  },
});

export default async function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    docLimit: {
      type: "string",
      label: "Max docs listed",
      default: String(DEFAULT_DOC_LIMIT),
    },
    showUntracked: {
      type: "boolean",
      label: "Include untracked files in repo changes",
      default: true,
    },
  });

  const database = bb.storage.database();
  bb.storage.migrate(database, NOTE_MIGRATIONS);

  /**
   * `projects.get` 404s on the singleton personal project, which is only
   * reachable through an opt-in list. Fall back to that rather than making the
   * whole panel unusable for a personal-project thread.
   */
  async function loadProject(projectId: string) {
    try {
      return await bb.sdk.projects.get({ projectId });
    } catch (error) {
      const projects = await bb.sdk.projects.list({ includePersonal: true });
      const match = projects.find((project) => project.id === projectId);
      if (!match) throw error;
      return match;
    }
  }

  /** The project's default workspace source — its folder on a host. */
  async function primarySource(projectId: string) {
    const project = await loadProject(projectId);
    const sources = project.sources;
    const source = sources.find((entry) => entry.isDefault) ?? sources[0];
    return { project, source: source ?? null, sourceCount: sources.length };
  }

  function joinPath(root: string, relativePath: string): string {
    return `${root.replace(/\/+$/, "")}/${relativePath}`;
  }

  /** Read a workspace file, returning null when it simply is not there. */
  async function readOptionalFile(
    projectId: string,
    hostId: string,
    path: string,
  ): Promise<string | null> {
    try {
      const file = await bb.sdk.projects.fileContent({
        projectId,
        hostId,
        path,
      });
      return file.contentEncoding === "utf8" ? file.content : null;
    } catch {
      return null;
    }
  }

  /** Manifest scripts for the project, plus the package manager to run them. */
  async function loadProjectScripts(projectId: string): Promise<{
    scripts: ProjectScript[];
    packageManager: string;
    message: string | null;
  }> {
    const { source } = await primarySource(projectId);
    if (!source) {
      return {
        scripts: [],
        packageManager: "npm",
        message: "Project has no folder.",
      };
    }

    const listing = await bb.sdk.projects.files({
      projectId,
      hostId: source.hostId,
      limit: String(WORKSPACE_FILE_SCAN_LIMIT),
    });
    const packageManager = detectPackageManager(
      listing.files.map((file) => file.path),
    );

    const [packageJson, composerJson] = await Promise.all([
      readOptionalFile(projectId, source.hostId, "package.json"),
      readOptionalFile(projectId, source.hostId, "composer.json"),
    ]);

    const scripts = collectProjectScripts({
      packageJson,
      composerJson,
      packageManager,
    });
    return {
      scripts,
      packageManager,
      message:
        scripts.length === 0
          ? "No scripts in package.json or composer.json."
          : null,
    };
  }

  /**
   * Working-tree status needs an environment, and only threads carry one, so
   * resolve the most recently touched thread that has one. A project with no
   * threads yet legitimately has no working tree to report on.
   */
  async function resolveEnvironmentId(
    projectId: string,
  ): Promise<string | null> {
    const threads = await bb.sdk.threads.list({
      projectId,
      archived: false,
      includeHidden: false,
      limit: 50,
    });
    const withEnvironment = threads.filter(
      (thread) => thread.environmentId !== null,
    );
    return withEnvironment[0]?.environmentId ?? null;
  }

  bb.rpc.register(rpcContract, {
    async threadProject({ threadId }) {
      const thread = await bb.sdk.threads.get({ threadId });
      return { projectId: thread.projectId ?? null };
    },

    async overview({ projectId }) {
      const { showUntracked } = await settings.get();
      const { project, source, sourceCount } = await primarySource(projectId);

      let hostName: string | null = null;
      if (source) {
        try {
          hostName = (await bb.sdk.hosts.get({ hostId: source.hostId })).name;
        } catch (error) {
          bb.log.warn(`host lookup failed: ${String(error)}`);
        }
      }

      // Branch + HEAD come from the project folder itself, so they resolve
      // even for a project that has never had a thread.
      let currentBranch: string | null = null;
      let headSha: string | null = null;
      if (source) {
        try {
          const branches = await bb.sdk.projects.branches({
            projectId,
            hostId: source.hostId,
          });
          const { checkout } = branches;
          if (checkout.kind === "branch") {
            currentBranch = checkout.branchName;
            headSha = checkout.headSha;
          } else if (checkout.kind === "detached") {
            headSha = checkout.headSha;
          } else if (checkout.kind === "unborn") {
            currentBranch = checkout.branchName;
          }
        } catch (error) {
          bb.log.warn(`branch lookup failed: ${String(error)}`);
        }
      }

      const environmentId = await resolveEnvironmentId(projectId);
      const repo: z.infer<typeof overviewSchema>["repo"] = {
        status: "no-environment",
        message:
          "Start a thread in this project to see working-tree changes here.",
        environmentId: null,
        workingTreeState: null,
        insertions: 0,
        deletions: 0,
        files: [],
        filesTruncated: false,
        aheadCount: null,
        behindCount: null,
        mergeBaseBranch: null,
        latestBranchCommit: null,
      };
      let defaultBranch: string | null = null;

      if (environmentId !== null) {
        repo.environmentId = environmentId;
        const status = await bb.sdk.environments.status({ environmentId });
        if (status.outcome === "available") {
          const { workingTree, branch, mergeBase } = status.workspace;
          const visibleFiles = workingTree.files.filter((file) =>
            showUntracked ? true : file.status !== "??" && file.status !== "?",
          );
          repo.status = "available";
          repo.message = null;
          repo.workingTreeState = workingTree.state;
          repo.insertions = workingTree.insertions;
          repo.deletions = workingTree.deletions;
          repo.files = visibleFiles.slice(0, MAX_CHANGED_FILES);
          repo.filesTruncated = visibleFiles.length > MAX_CHANGED_FILES;
          repo.aheadCount = mergeBase?.aheadCount ?? null;
          repo.behindCount = mergeBase?.behindCount ?? null;
          repo.mergeBaseBranch = mergeBase?.mergeBaseBranch ?? null;
          repo.latestBranchCommit = mergeBase?.commits[0] ?? null;
          defaultBranch = branch.defaultBranch;
          currentBranch = branch.currentBranch ?? currentBranch;
        } else if (status.outcome === "not_applicable") {
          repo.status = "unavailable";
          repo.message = status.message;
        } else {
          repo.status = "unavailable";
          repo.message = status.failure.message;
        }
      }

      return {
        folder: {
          projectName: project.name,
          path: source?.path ?? null,
          hostId: source?.hostId ?? null,
          hostName,
          gitRemoteUrl: project.gitRemoteUrl,
          additionalSourceCount: Math.max(0, sourceCount - 1),
        },
        branch: { currentBranch, defaultBranch, headSha },
        repo,
      };
    },

    async scripts({ projectId }) {
      const { scripts, packageManager, message } =
        await loadProjectScripts(projectId);
      return { packageManager, message, scripts };
    },

    async runScript({ projectId, threadId, name, source }) {
      // Re-read the manifest and match by name: the terminal only ever runs a
      // command this server derived, never one the client supplied.
      const { scripts } = await loadProjectScripts(projectId);
      const script = scripts.find(
        (entry) => entry.name === name && entry.source === source,
      );
      if (!script) {
        return {
          terminalId: null,
          runCommand: null,
          message: `No "${name}" script in ${source}.`,
        };
      }

      const terminal = await bb.sdk.terminals.create({
        cols: TERMINAL_COLS,
        rows: TERMINAL_ROWS,
        scope: { kind: "thread", threadId },
        start: { mode: "command", command: script.runCommand },
        title: script.name,
      });
      bb.log.info(`ran ${script.runCommand} in terminal ${terminal.id}`);
      return {
        terminalId: terminal.id,
        runCommand: script.runCommand,
        message: null,
      };
    },

    async docs({ projectId }) {
      const { docLimit } = await settings.get();
      const parsedLimit = Number.parseInt(docLimit, 10);
      const limit =
        Number.isFinite(parsedLimit) && parsedLimit > 0
          ? parsedLimit
          : DEFAULT_DOC_LIMIT;

      const { source } = await primarySource(projectId);
      if (!source) {
        return {
          docs: [],
          truncated: false,
          unscannedCount: 0,
          message: "Project has no folder.",
        };
      }

      const listing = await bb.sdk.projects.files({
        projectId,
        hostId: source.hostId,
        limit: String(WORKSPACE_FILE_SCAN_LIMIT),
      });
      const selected = selectProjectDocs(listing.files, limit);

      // Timestamps require a read each, so scan a bounded prefix of the
      // ranked list and leave the rest without one.
      const scanned = selected.slice(0, MTIME_SCAN_LIMIT);
      const withTimes = await Promise.all(
        scanned.map(async (doc) => {
          try {
            const file = await bb.sdk.files.read({
              hostId: source.hostId,
              path: joinPath(source.path, doc.path),
            });
            return { ...doc, modifiedAtMs: file.modifiedAtMs ?? null };
          } catch {
            return { ...doc, modifiedAtMs: null };
          }
        }),
      );

      // Newest first once we know the times; unscanned docs keep rank order
      // behind them.
      withTimes.sort(
        (left, right) => (right.modifiedAtMs ?? 0) - (left.modifiedAtMs ?? 0),
      );
      const rest = selected
        .slice(MTIME_SCAN_LIMIT)
        .map((doc) => ({ ...doc, modifiedAtMs: null }));

      return {
        docs: [...withTimes, ...rest].map(({ path, name, modifiedAtMs }) => ({
          path,
          name,
          modifiedAtMs,
        })),
        truncated: listing.truncated || selected.length === limit,
        unscannedCount: rest.length,
        message: null,
      };
    },

    async readDoc({ projectId, path }) {
      if (!isSafeRelativePath(path)) {
        return { path, content: null, message: "Invalid document path." };
      }
      const { source } = await primarySource(projectId);
      if (!source) {
        return { path, content: null, message: "Project has no folder." };
      }

      const file = await bb.sdk.projects.fileContent({
        projectId,
        hostId: source.hostId,
        path,
      });
      if (file.contentEncoding !== "utf8") {
        return { path, content: null, message: "Not a text document." };
      }
      if (file.sizeBytes > MAX_DOC_BYTES) {
        return {
          path,
          content: null,
          message: `Document is too large to preview (${Math.round(file.sizeBytes / 1024)} KB).`,
        };
      }
      return { path, content: file.content, message: null };
    },

    notes({ projectId }) {
      return { notes: listNotes(database, projectId) };
    },

    saveNote({ projectId, id, body }) {
      const note = upsertNote(database, {
        id,
        projectId,
        body,
        now: Date.now(),
      });
      bb.realtime.publish("notes-changed", { projectId });
      return { note };
    },

    deleteNote({ projectId, id }) {
      const deleted = deleteNote(database, { id, projectId });
      if (deleted) bb.realtime.publish("notes-changed", { projectId });
      return { deleted };
    },
  });

  // Agent- and human-facing CLI. `run` executes on the SERVER, so everything
  // here goes through bb.sdk rather than node:fs — a path on the invoking
  // machine is not a path on this one.
  bb.cli.register({
    name: "project-hub",
    summary: "Project overview, docs, and notes",
    commands: [
      {
        name: "overview",
        summary: "Folder, branch, repo changes, and latest commit",
        usage: "bb project-hub overview [--project <proj_id>]",
      },
      {
        name: "notes",
        summary: "List this project's notes",
        usage: "bb project-hub notes [--project <proj_id>]",
      },
      {
        name: "note",
        summary: "Append a project note",
        usage: 'bb project-hub note "text" [--project <proj_id>]',
      },
    ],
    async run(argv, ctx) {
      const flagIndex = argv.indexOf("--project");
      const projectId =
        flagIndex === -1 ? ctx.projectId : argv[flagIndex + 1];
      if (!projectId) {
        return {
          exitCode: 1,
          stderr: "No project in context; pass --project <proj_id>.",
        };
      }
      const positional =
        flagIndex === -1
          ? argv
          : argv.filter(
              (_argument, index) =>
                index !== flagIndex && index !== flagIndex + 1,
            );
      const [subcommand, ...rest] = positional;

      if (subcommand === "notes") {
        const notes = listNotes(database, projectId);
        if (notes.length === 0) return { exitCode: 0, stdout: "No notes." };
        return {
          exitCode: 0,
          stdout: notes
            .map(
              (note) =>
                `- [${note.id.slice(0, 8)}] ${new Date(note.updatedAt).toISOString()}\n  ${note.body.replace(/\n/g, "\n  ")}`,
            )
            .join("\n"),
        };
      }

      if (subcommand === "note") {
        const body = rest.join(" ").trim();
        if (body.length === 0) {
          return { exitCode: 1, stderr: "Provide note text." };
        }
        const note = upsertNote(database, {
          id: null,
          projectId,
          body,
          now: Date.now(),
        });
        bb.realtime.publish("notes-changed", { projectId });
        return { exitCode: 0, stdout: `Saved note ${note.id.slice(0, 8)}.` };
      }

      if (subcommand === "overview" || subcommand === undefined) {
        const { project, source } = await primarySource(projectId);
        const environmentId = await resolveEnvironmentId(projectId);
        const lines = [
          `Project: ${project.name}`,
          `Folder:  ${source?.path ?? "(none)"}`,
        ];
        if (environmentId === null) {
          lines.push("Repo:    no environment yet (start a thread)");
        } else {
          const status = await bb.sdk.environments.status({ environmentId });
          if (status.outcome === "available") {
            const { workingTree, branch, mergeBase } = status.workspace;
            lines.push(
              `Branch:  ${branch.currentBranch ?? "(detached)"} (base ${branch.defaultBranch})`,
              `Changes: ${workingTree.state}, ${workingTree.files.length} files, +${workingTree.insertions}/-${workingTree.deletions}`,
            );
            const commit = mergeBase?.commits[0];
            if (commit) {
              lines.push(
                `Commit:  ${commit.shortSha} ${commit.subject} — ${commit.authorName}`,
              );
            }
          } else {
            const detail =
              status.outcome === "not_applicable"
                ? status.message
                : status.failure.message;
            lines.push(`Repo:    unavailable (${detail})`);
          }
        }
        return { exitCode: 0, stdout: lines.join("\n") };
      }

      return {
        exitCode: 1,
        stderr: `Unknown subcommand "${subcommand}". Try: overview, notes, note.`,
      };
    },
  });

  bb.onDispose(() => {
    bb.log.info("project-hub disposed");
  });
}
