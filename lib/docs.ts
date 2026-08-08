// Pure selection + ranking for the "Project docs" card. No SDK access here so
// the ranking rules can be unit-tested directly.

export interface WorkspaceFile {
  path: string;
  name: string;
}

export interface ProjectDoc {
  path: string;
  name: string;
  /** Why this file ranked where it did — rendered as a group heading. */
  group: "root" | "docs" | "other";
}

const MARKDOWN_EXTENSIONS = [".md", ".mdx", ".markdown"];

/** Root-level files that are the project's front door, in display order. */
const PRIMARY_ROOT_NAMES = [
  "readme",
  "claude",
  "agents",
  "contributing",
  "changelog",
  "architecture",
];

function isMarkdown(path: string): boolean {
  const lower = path.toLowerCase();
  return MARKDOWN_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

function baseName(path: string): string {
  const withoutExtension = path.replace(/\.[^./]+$/, "");
  const segments = withoutExtension.split("/");
  return (segments[segments.length - 1] ?? "").toLowerCase();
}

function groupOf(path: string): ProjectDoc["group"] {
  if (!path.includes("/")) return "root";
  if (/^docs?\//i.test(path)) return "docs";
  return "other";
}

const GROUP_ORDER: Record<ProjectDoc["group"], number> = {
  root: 0,
  docs: 1,
  other: 2,
};

function rankWithinGroup(doc: ProjectDoc): number {
  if (doc.group === "root") {
    const index = PRIMARY_ROOT_NAMES.indexOf(baseName(doc.path));
    return index === -1 ? PRIMARY_ROOT_NAMES.length : index;
  }
  // Shallower paths first, so docs/index.md beats docs/deep/nested/note.md.
  return doc.path.split("/").length;
}

/**
 * Filter a workspace file listing down to markdown docs, ordered so the files
 * a human actually opens first come first.
 */
export function selectProjectDocs(
  files: readonly WorkspaceFile[],
  limit: number,
): ProjectDoc[] {
  const docs: ProjectDoc[] = files
    .filter((file) => isMarkdown(file.path))
    .map((file) => ({
      path: file.path,
      name: file.name,
      group: groupOf(file.path),
    }));

  docs.sort((left, right) => {
    const byGroup = GROUP_ORDER[left.group] - GROUP_ORDER[right.group];
    if (byGroup !== 0) return byGroup;
    const byRank = rankWithinGroup(left) - rankWithinGroup(right);
    if (byRank !== 0) return byRank;
    return left.path.localeCompare(right.path);
  });

  return docs.slice(0, limit);
}

/**
 * Guard for paths arriving from the frontend or the CLI. The host confines
 * reads to the project workspace, but rejecting traversal here keeps the
 * error message honest instead of leaning on the host to refuse.
 */
export function isSafeRelativePath(path: string): boolean {
  if (path.length === 0 || path.startsWith("/")) return false;
  if (path.includes("\\")) return false;
  return !path.split("/").includes("..");
}
