// bb-plugin-project-hub — frontend entry.
//
// One entry in the thread side panel's Actions launcher: opens a tab on the
// right showing the thread's project — folder, repo changes, latest commit,
// runnable actions, docs, and notes. React and @bb/plugin-sdk/app come from
// the host at load time and are never bundled, so BB must load this file.
import { definePluginApp, useRpc } from "@bb/plugin-sdk/app";
import type { PluginThreadPanelProps } from "@bb/plugin-sdk/app";
import { HubBody } from "./components/hub-body";
import { useAsyncData } from "./hooks/useAsyncData";
import type { rpcContract } from "./server";

/**
 * Panel tabs receive only a threadId, so resolve the project before rendering
 * the hub. `layout: "padded"` means the host owns padding and scrolling here.
 */
function ProjectHubPanel({ threadId }: PluginThreadPanelProps) {
  const rpc = useRpc<typeof rpcContract>();
  const { data, error, isLoading } = useAsyncData(
    () => rpc.call("threadProject", { threadId }),
    [threadId],
  );

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading project…</p>;
  }
  if (error !== null) {
    return <p className="text-sm text-destructive">{error}</p>;
  }
  if (data?.projectId == null) {
    return (
      <p className="text-sm text-muted-foreground">
        This thread has no project.
      </p>
    );
  }

  return <HubBody projectId={data.projectId} />;
}

export default definePluginApp((app) => {
  app.slots.threadPanelAction({
    id: "hub",
    title: "Project Hub",
    icon: "Compass",
    component: ProjectHubPanel,
    layout: "padded",
  });
});
