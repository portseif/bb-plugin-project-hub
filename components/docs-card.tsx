import { Markdown, useRpc } from "@bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { useAsyncData } from "../hooks/useAsyncData";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const GROUP_LABEL: Record<string, string> = {
  root: "Top level",
  docs: "docs/",
  other: "Elsewhere",
};

export function ProjectDocs({
  projectId,
  onOpenDoc,
}: {
  projectId: string;
  onOpenDoc: (path: string) => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const { data, error, isLoading } = useAsyncData(
    () => rpc.call("docs", { projectId }),
    [projectId],
  );

  const groups = ["root", "docs", "other"].map((group) => ({
    group,
    docs: (data?.docs ?? []).filter((doc) => doc.group === group),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Project docs</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {error !== null && <p className="text-sm text-destructive">{error}</p>}
        {data?.message != null && (
          <p className="text-sm text-muted-foreground">{data.message}</p>
        )}
        {data !== null && data.docs.length === 0 && data.message === null && (
          <p className="text-sm text-muted-foreground">
            No markdown files in this project.
          </p>
        )}

        {groups.map(
          ({ group, docs }) =>
            docs.length > 0 && (
              <div key={group} className="space-y-1">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {GROUP_LABEL[group]}
                </p>
                <ul>
                  {docs.map((doc) => (
                    <li key={doc.path}>
                      <button
                        type="button"
                        className="w-full truncate rounded-md px-2 py-1 text-left font-mono text-xs hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                        onClick={() => onOpenDoc(doc.path)}
                      >
                        {doc.path}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ),
        )}

        {data?.truncated === true && (
          <p className="text-xs text-muted-foreground">
            The list is capped — raise “Max docs listed” in plugin settings to
            see more.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** Full-body reader for one doc, replacing the card stack while open. */
export function DocReader({
  projectId,
  path,
  onBack,
}: {
  projectId: string;
  path: string;
  onBack: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const { data, error, isLoading } = useAsyncData(
    () => rpc.call("readDoc", { projectId, path }),
    [projectId, path],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Button size="sm" variant="outline" onClick={onBack}>
          Back
        </Button>
        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
          {path}
        </span>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {error !== null && <p className="text-sm text-destructive">{error}</p>}
      {data?.message != null && (
        <p className="text-sm text-muted-foreground">{data.message}</p>
      )}
      {data?.content != null && <Markdown content={data.content} />}
    </div>
  );
}
