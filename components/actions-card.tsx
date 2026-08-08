import { useState } from "react";
import { useBbNavigate, useRpc } from "@bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { useAsyncData } from "../hooks/useAsyncData";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const COLLAPSED_COUNT = 8;

/**
 * The project's runnable slash commands and skills. Selecting one drops the
 * user on the compose screen with the command already typed, so the composer
 * — not this panel — owns provider, environment, and permission choices.
 */
export function ProjectActions({ projectId }: { projectId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const [filter, setFilter] = useState("");
  const [isExpanded, setIsExpanded] = useState(false);
  const { data, error, isLoading } = useAsyncData(
    () => rpc.call("actions", { projectId }),
    [projectId],
  );

  const query = filter.trim().toLowerCase();
  const matches = (data?.commands ?? []).filter(
    (command) =>
      query.length === 0 ||
      command.name.toLowerCase().includes(query) ||
      (command.description ?? "").toLowerCase().includes(query),
  );
  const visible = isExpanded ? matches : matches.slice(0, COLLAPSED_COUNT);

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle>Project actions</CardTitle>
        {data?.provider != null && (
          <p className="text-xs text-muted-foreground">
            Commands and skills available to {data.provider}.
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {error !== null && <p className="text-sm text-destructive">{error}</p>}
        {data?.message != null && (
          <p className="text-sm text-muted-foreground">{data.message}</p>
        )}

        {data !== null && data.commands.length > 0 && (
          <>
            <Input
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filter actions"
              className="h-8"
            />
            {matches.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No action matches “{filter}”.
              </p>
            ) : (
              <ul className="space-y-1">
                {visible.map((command) => (
                  <li key={`${command.source}:${command.name}`}>
                    <button
                      type="button"
                      className="w-full rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                      onClick={() =>
                        navigate.toCompose({
                          initialPrompt: `/${command.name} `,
                          focusPrompt: true,
                        })
                      }
                    >
                      <span className="flex items-baseline gap-2">
                        <span className="font-mono text-xs">
                          /{command.name}
                        </span>
                        {command.argumentHint !== null && (
                          <span className="font-mono text-xs text-muted-foreground">
                            {command.argumentHint}
                          </span>
                        )}
                        <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground">
                          {command.origin}
                        </span>
                      </span>
                      {command.description !== null && (
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {command.description}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {matches.length > COLLAPSED_COUNT && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setIsExpanded((value) => !value)}
              >
                {isExpanded
                  ? "Show fewer"
                  : `Show all ${matches.length} actions`}
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
