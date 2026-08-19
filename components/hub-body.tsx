import { useState } from "react";
import { ProjectActions } from "./actions-card";
import { DocReader, ProjectDocs } from "./docs-card";
import { ProjectNotes } from "./notes-card";
import { ProjectSummary } from "./project-summary";

/**
 * The hub itself: a summary header followed by divider-separated sections.
 * Doc reading is local state rather than a route, so this renders the same
 * inside a panel tab as it would anywhere else.
 */
export function HubBody({
  projectId,
  threadId,
}: {
  projectId: string;
  threadId: string;
}) {
  const [openDocPath, setOpenDocPath] = useState<string | null>(null);

  if (openDocPath !== null) {
    return (
      <DocReader
        projectId={projectId}
        path={openDocPath}
        onBack={() => setOpenDocPath(null)}
      />
    );
  }

  return (
    <div className="pb-4">
      <ProjectSummary projectId={projectId} />
      <ProjectActions projectId={projectId} threadId={threadId} />
      <ProjectDocs projectId={projectId} onOpenDoc={setOpenDocPath} />
      <ProjectNotes projectId={projectId} />
    </div>
  );
}
