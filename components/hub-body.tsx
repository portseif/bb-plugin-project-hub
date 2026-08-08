import { useState } from "react";
import { ProjectActions } from "./actions-card";
import { DocReader, ProjectDocs } from "./docs-card";
import { ProjectNotes } from "./notes-card";
import { RepoOverview } from "./repo-cards";

/**
 * The hub itself. Doc reading is local state rather than a route, so this
 * renders the same inside a thread panel tab as it would anywhere else.
 */
export function HubBody({ projectId }: { projectId: string }) {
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
    <div className="space-y-4">
      <RepoOverview projectId={projectId} />
      <ProjectActions projectId={projectId} />
      <ProjectDocs projectId={projectId} onOpenDoc={setOpenDocPath} />
      <ProjectNotes projectId={projectId} />
    </div>
  );
}
