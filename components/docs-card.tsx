import { useState } from "react";
import { Markdown, useRpc } from "@bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { formatRelativeTime, useAsyncData } from "../hooks/useAsyncData";
import { Section, SectionAction } from "./section";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

const COLLAPSED_COUNT = 6;

export function ProjectDocs({
  projectId,
  onOpenDoc,
}: {
  projectId: string;
  onOpenDoc: (path: string) => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const [isExpanded, setIsExpanded] = useState(false);
  const { data, error, isLoading } = useAsyncData(
    () => rpc.call("docs", { projectId }),
    [projectId],
  );

  const docs = data?.docs ?? [];
  const visible = isExpanded ? docs : docs.slice(0, COLLAPSED_COUNT);

  return (
    <Section
      title="Project Docs"
      action={
        docs.length > COLLAPSED_COUNT ? (
          <SectionAction onClick={() => setIsExpanded((value) => !value)}>
            {isExpanded ? "Show less" : "View all"}
          </SectionAction>
        ) : undefined
      }
    >
      {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {error !== null && <p className="text-sm text-destructive">{error}</p>}
      {data?.message != null && (
        <p className="text-sm text-muted-foreground">{data.message}</p>
      )}
      {data !== null && docs.length === 0 && data.message === null && (
        <p className="text-sm text-muted-foreground">No markdown files.</p>
      )}

      <ul className="-mx-1">
        {visible.map((doc) => (
          <li key={doc.path}>
            <button
              type="button"
              onClick={() => onOpenDoc(doc.path)}
              title={doc.path}
              className="flex w-full items-center gap-2.5 rounded-md px-1 py-1.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
            >
              <Icon
                name="FileText"
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-sm">
                {doc.name}
              </span>
              {doc.modifiedAtMs !== null && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatRelativeTime(doc.modifiedAtMs)}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>

      {isExpanded && (data?.unscannedCount ?? 0) > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {data?.unscannedCount} older doc
          {data?.unscannedCount === 1 ? "" : "s"} listed without a timestamp.
        </p>
      )}
      {data?.truncated === true && (
        <p className="mt-1 text-xs text-muted-foreground">
          List capped — raise “Max docs listed” in plugin settings.
        </p>
      )}
    </Section>
  );
}

/** Full-body reader for one doc, replacing the sections while open. */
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
    <div className="space-y-4 px-4 py-4">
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
