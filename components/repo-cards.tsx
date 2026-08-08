import { useRpc } from "@bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { formatRelativeTime, useAsyncData } from "../hooks/useAsyncData";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Single-letter git status → a readable label and a theme-token color. */
const FILE_STATUS: Record<string, { label: string; className: string }> = {
  M: { label: "modified", className: "text-foreground" },
  A: { label: "added", className: "text-foreground" },
  D: { label: "deleted", className: "text-destructive" },
  R: { label: "renamed", className: "text-foreground" },
  C: { label: "copied", className: "text-foreground" },
  U: { label: "conflicted", className: "text-destructive" },
  "??": { label: "untracked", className: "text-muted-foreground" },
  "?": { label: "untracked", className: "text-muted-foreground" },
};

const WORKING_TREE_LABEL: Record<string, string> = {
  clean: "Clean",
  untracked: "Untracked files only",
  dirty_uncommitted: "Uncommitted changes",
  committed_unmerged: "Committed, not merged",
  dirty_and_committed_unmerged: "Uncommitted + unmerged commits",
};

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="w-20 shrink-0 text-xs text-muted-foreground">
        {label}
      </span>
      <span className="min-w-0 break-all font-mono text-xs">{value}</span>
    </div>
  );
}

export function RepoOverview({ projectId }: { projectId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const { data, error, isLoading, reload } = useAsyncData(
    () => rpc.call("overview", { projectId }),
    [projectId],
  );

  if (isLoading && data === null) {
    return <p className="text-sm text-muted-foreground">Loading project…</p>;
  }
  if (error !== null) {
    return (
      <Card>
        <CardContent className="flex items-center justify-between gap-3 pt-6">
          <p className="text-sm text-destructive">{error}</p>
          <Button size="sm" variant="outline" onClick={reload}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (data === null) return null;

  const { folder, branch, repo } = data;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle>{folder.projectName}</CardTitle>
          <Button size="sm" variant="ghost" onClick={reload}>
            Refresh
          </Button>
        </CardHeader>
        <CardContent className="space-y-1.5">
          <Row label="Folder" value={folder.path ?? "—"} />
          <Row label="Host" value={folder.hostName ?? folder.hostId ?? "—"} />
          {folder.gitRemoteUrl !== null && (
            <Row label="Remote" value={folder.gitRemoteUrl} />
          )}
          <Row
            label="Branch"
            value={
              branch.currentBranch ??
              (branch.headSha === null ? "—" : "(detached)")
            }
          />
          {branch.defaultBranch !== null && (
            <Row label="Base" value={branch.defaultBranch} />
          )}
          {branch.headSha !== null && (
            <Row label="HEAD" value={branch.headSha.slice(0, 12)} />
          )}
          {folder.additionalSourceCount > 0 && (
            <p className="pt-1 text-xs text-muted-foreground">
              +{folder.additionalSourceCount} more source
              {folder.additionalSourceCount === 1 ? "" : "s"} in this project.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Repo changes</CardTitle>
        </CardHeader>
        <CardContent>
          {repo.status !== "available" ? (
            <p className="text-sm text-muted-foreground">
              {repo.message ?? "Working-tree status is unavailable."}
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span>
                  {WORKING_TREE_LABEL[repo.workingTreeState ?? ""] ??
                    repo.workingTreeState}
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  +{repo.insertions} / -{repo.deletions}
                </span>
                {repo.aheadCount !== null && repo.mergeBaseBranch !== null && (
                  <span className="text-xs text-muted-foreground">
                    {repo.aheadCount} ahead / {repo.behindCount} behind{" "}
                    {repo.mergeBaseBranch}
                  </span>
                )}
              </div>

              {repo.files.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No uncommitted changes.
                </p>
              ) : (
                <ul className="space-y-1">
                  {repo.files.map((file) => {
                    const status = FILE_STATUS[file.status] ?? {
                      label: file.status,
                      className: "text-muted-foreground",
                    };
                    return (
                      <li
                        key={file.path}
                        className="flex items-baseline justify-between gap-3 text-xs"
                      >
                        <span className="min-w-0 truncate font-mono">
                          {file.path}
                        </span>
                        <span className="flex shrink-0 items-baseline gap-2">
                          {(file.insertions !== null ||
                            file.deletions !== null) && (
                            <span className="font-mono text-muted-foreground">
                              +{file.insertions ?? 0}/-{file.deletions ?? 0}
                            </span>
                          )}
                          <span className={status.className}>
                            {status.label}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {repo.filesTruncated && (
                <p className="text-xs text-muted-foreground">
                  Only the first {repo.files.length} changed files are shown.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            {repo.mergeBaseBranch === null
              ? "Latest commit"
              : `Latest commit ahead of ${repo.mergeBaseBranch}`}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {repo.latestBranchCommit === null ? (
            <p className="text-sm text-muted-foreground">
              {repo.status === "available"
                ? "This branch has no commits ahead of its merge base."
                : (repo.message ?? "No commit information available.")}
            </p>
          ) : (
            <div className="space-y-1">
              <p className="text-sm">{repo.latestBranchCommit.subject}</p>
              <p className="text-xs text-muted-foreground">
                <span className="font-mono">
                  {repo.latestBranchCommit.shortSha}
                </span>
                {" · "}
                {repo.latestBranchCommit.authorName}
                {" · "}
                {formatRelativeTime(repo.latestBranchCommit.authoredAt)}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
