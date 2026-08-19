import { useState } from "react";
import { useRpc } from "@bb/plugin-sdk/app";
import { toast } from "sonner";
import type { rpcContract } from "../server";
import { useAsyncData } from "../hooks/useAsyncData";
import { Section, SectionAction } from "./section";
import { Icon } from "@/components/ui/icon";

const COLLAPSED_COUNT = 5;

type ScriptSource = "package.json" | "composer.json";

/**
 * Runnable manifest scripts. Activating one opens a terminal in this thread
 * running it — the server resolves the actual command from the manifest, so
 * only the script's name travels.
 */
export function ProjectActions({
  projectId,
  threadId,
}: {
  projectId: string;
  threadId: string;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const [isExpanded, setIsExpanded] = useState(false);
  const [runningName, setRunningName] = useState<string | null>(null);
  const { data, error, isLoading } = useAsyncData(
    () => rpc.call("scripts", { projectId }),
    [projectId],
  );

  const scripts = data?.scripts ?? [];
  const visible = isExpanded ? scripts : scripts.slice(0, COLLAPSED_COUNT);

  async function run(name: string, source: ScriptSource) {
    if (runningName !== null) return;
    setRunningName(name);
    try {
      const result = await rpc.call("runScript", {
        projectId,
        threadId,
        name,
        source,
      });
      if (result.message !== null) toast.error(result.message);
      else toast.success(`Running ${result.runCommand}`);
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Could not start the script.",
      );
    } finally {
      setRunningName(null);
    }
  }

  return (
    <Section
      title="Project Actions"
      action={
        scripts.length > COLLAPSED_COUNT ? (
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

      <ul className="-mx-1">
        {visible.map((script) => {
          const isRunning = runningName === script.name;
          return (
            <li key={`${script.source}:${script.name}`}>
              <div className="group flex items-center gap-2 rounded-md px-1 py-1.5 hover:bg-accent">
                <button
                  type="button"
                  disabled={runningName !== null}
                  onClick={() => void run(script.name, script.source)}
                  title={script.command}
                  aria-label={`Run ${script.runCommand}`}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:opacity-60 focus-visible:outline-none"
                >
                  <Icon
                    name={isRunning ? "Loading" : "Play"}
                    className={`size-4 shrink-0 text-emerald-500 ${isRunning ? "animate-spin" : ""}`}
                    aria-hidden
                  />
                  <span className="min-w-0 truncate text-sm">
                    {script.name}
                  </span>
                </button>

                {script.port !== null && (
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                    :{script.port}
                  </span>
                )}
                <span
                  className="shrink-0 text-muted-foreground"
                  title={script.runCommand}
                >
                  <Icon name="Terminal" className="size-4" aria-hidden />
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
