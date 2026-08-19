// Pure parsing for the "Project Actions" section: manifest scripts, the
// package manager that should run them, and any port the script text reveals.
// No SDK access, so all of this is directly unit-testable.

export interface ProjectScript {
  /** Script name as written in the manifest, e.g. "dev". */
  name: string;
  /** Raw script body, shown as the row's tooltip. */
  command: string;
  /** The command a terminal should actually run, e.g. "pnpm run dev". */
  runCommand: string;
  /** Manifest the script came from. */
  source: "package.json" | "composer.json";
  /** Port parsed out of the script text; null when it is not stated. */
  port: number | null;
}

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

/** Lockfile → package manager, checked in this order. */
const LOCKFILES: [file: string, manager: PackageManager][] = [
  ["bun.lockb", "bun"],
  ["bun.lock", "bun"],
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["package-lock.json", "npm"],
];

export function detectPackageManager(
  workspaceFiles: readonly string[],
): PackageManager {
  const rootFiles = new Set(
    workspaceFiles.filter((path) => !path.includes("/")),
  );
  for (const [file, manager] of LOCKFILES) {
    if (rootFiles.has(file)) return manager;
  }
  return "npm";
}

/**
 * Scripts people actually reach for, in the order they should appear. Anything
 * unlisted sorts alphabetically after these.
 */
const PRIORITY_SCRIPTS = [
  "dev",
  "start",
  "serve",
  "watch",
  "build",
  "test",
  "lint",
  "typecheck",
];

const PORT_PATTERNS = [
  /--port[= ]+(\d{2,5})\b/i,
  /\bPORT[= ](\d{2,5})\b/,
  /\s-p[= ]+(\d{2,5})\b/,
  /:(\d{4,5})\b/,
];

export function parsePort(command: string): number | null {
  for (const pattern of PORT_PATTERNS) {
    const match = pattern.exec(command);
    if (!match) continue;
    const port = Number.parseInt(match[1] ?? "", 10);
    if (Number.isInteger(port) && port > 0 && port <= 65535) return port;
  }
  return null;
}

function rank(name: string): number {
  const index = PRIORITY_SCRIPTS.indexOf(name);
  return index === -1 ? PRIORITY_SCRIPTS.length : index;
}

function readScriptMap(rawJson: string): Record<string, string> {
  const parsed: unknown = JSON.parse(rawJson);
  if (typeof parsed !== "object" || parsed === null) return {};
  const scripts = (parsed as { scripts?: unknown }).scripts;
  if (typeof scripts !== "object" || scripts === null) return {};

  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(scripts)) {
    // composer.json allows an array of sub-scripts; npm is always a string.
    if (typeof value === "string") result[name] = value;
    else if (Array.isArray(value))
      result[name] = value.filter((entry) => typeof entry === "string").join(" && ");
  }
  return result;
}

/**
 * Build the runnable action list. `packageJson` / `composerJson` are raw file
 * contents, or null when the manifest is absent. Malformed JSON yields no
 * scripts from that manifest rather than failing the whole panel.
 */
export function collectProjectScripts(args: {
  packageJson: string | null;
  composerJson: string | null;
  packageManager: PackageManager;
}): ProjectScript[] {
  const scripts: ProjectScript[] = [];

  const add = (
    rawJson: string | null,
    source: ProjectScript["source"],
    toRunCommand: (name: string) => string,
  ) => {
    if (rawJson === null) return;
    let entries: Record<string, string>;
    try {
      entries = readScriptMap(rawJson);
    } catch {
      return;
    }
    for (const [name, command] of Object.entries(entries)) {
      scripts.push({
        name,
        command,
        runCommand: toRunCommand(name),
        source,
        port: parsePort(command),
      });
    }
  };

  add(
    args.packageJson,
    "package.json",
    (name) => `${args.packageManager} run ${name}`,
  );
  add(args.composerJson, "composer.json", (name) => `composer run ${name}`);

  scripts.sort((left, right) => {
    const byRank = rank(left.name) - rank(right.name);
    if (byRank !== 0) return byRank;
    return left.name.localeCompare(right.name);
  });
  return scripts;
}
