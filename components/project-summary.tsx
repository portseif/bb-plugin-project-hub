import { useRpc } from "@bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { formatRelativeTime, useAsyncData } from "../hooks/useAsyncData";
import { DetailRow } from "./section";
import { Icon } from "@/components/ui/icon";

const WORKING_TREE_LABEL: Record<string, string> = {
  clean: "Clean",
  untracked: "Untracked",
  dirty_uncommitted: "Uncommitted",
  committed_unmerged: "Unmerged",
  dirty_and_committed_unmerged: "Uncommitted + unmerged",
};

/** Header block: project identity plus folder, commit, and change summary. */
export function ProjectSummary({ projectId }: { projectId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const { data, error, isLoading } = useAsyncData(
    () => rpc.call("overview", { projectId }),
    [projectId],
  );

  if (isLoading && data === null) {
    return (
      <div className="px-4 py-4 text-sm text-muted-foreground">Loading…</div>
    );
  }
  if (error !== null) {
    return <div className="px-4 py-4 text-sm text-destructive">{error}</div>;
  }
  if (data === null) return null;

  const { folder, branch, repo } = data;
  const commit = repo.latestBranchCommit;
  const changedFileCount = repo.files.length;

  return (
    <div className="px-4 pb-3 pt-4">
      <div className="mb-3 flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon name="FolderGit" className="size-5" aria-hidden />
        </span>
        <h1 className="min-w-0 truncate text-lg font-semibold">
          {folder.projectName}
        </h1>
      </div>

      <DetailRow label="Folder">
        <span className="block truncate font-mono text-[13px]" title={folder.path ?? ""}>
          {folder.path ?? "—"}
        </span>
      </DetailRow>

      <DetailRow label="Commit">
        {commit === null ? (
          <span className="text-muted-foreground">
            {repo.status === "available" ? "No commits ahead of base" : "—"}
          </span>
        ) : (
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="shrink-0 text-muted-foreground">
              {formatRelativeTime(commit.authoredAt)}
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="min-w-0 truncate" title={commit.subject}>
              {commit.subject}
            </span>
          </span>
        )}
      </DetailRow>

      <DetailRow label="Changes">
        {repo.status !== "available" ? (
          <span className="text-muted-foreground">
            {repo.message ?? "Unavailable"}
          </span>
        ) : (
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-mono text-[13px] text-emerald-500">
              +{repo.insertions}
            </span>
            <span className="font-mono text-[13px] text-destructive">
              −{repo.deletions}
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="font-mono text-[13px] text-muted-foreground">
              {changedFileCount} file{changedFileCount === 1 ? "" : "s"}
            </span>
            <span className="text-muted-foreground">
              {WORKING_TREE_LABEL[repo.workingTreeState ?? ""] ??
                repo.workingTreeState}
            </span>
          </span>
        )}
      </DetailRow>

      {branch.currentBranch !== null && (
        <DetailRow label="Branch">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="truncate font-mono text-[13px]">
              {branch.currentBranch}
            </span>
            {repo.aheadCount !== null && repo.aheadCount > 0 && (
              <span className="shrink-0 text-muted-foreground">
                {repo.aheadCount} ahead
              </span>
            )}
          </span>
        </DetailRow>
      )}
    </div>
  );
}
